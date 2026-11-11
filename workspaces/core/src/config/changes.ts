import { DeveloperError } from '../errors/base.error.ts';
import { container as globalContainer, type Container } from '../di/container.ts';
import { resolveKey } from '../di/token.ts';
import { resolveForward } from '../registry/forward.ts';
import type { AnyClass } from '../registry/registry.ts';
import { changeHooksOf, onConfigChangeDefinition } from './decorators.ts';

/** The changed fields of a section, each with its value before and after the change. */
export type ConfigChanges = Readonly<
  Record<string, { readonly previous: unknown; readonly next: unknown }>
>;

/** Listens to a section: takes every field the change changed. */
export type ConfigSectionListener = (changes: ConfigChanges) => void | Promise<void>;

/** Listens to one field: takes its new and its old value. */
export type ConfigFieldListener = (next: unknown, previous: unknown) => void | Promise<void>;

/** A field a change may name: its key in a change, and the markers that keep it as it is. */
export interface ChangeField {
  /** The field of the section. */
  readonly field: string;
  /** Its key in a change: the `@ConfigKey` of a config field, the field's name in settings. */
  readonly key: string;
  readonly isSealed: boolean;
  readonly isSecret: boolean;
}

/** A section a change may name. */
export interface ChangeSection {
  readonly cls: AnyClass;
  /** Its name in a change: the path of a config section, the FQN of settings. */
  readonly name: string;
  readonly fqn: string;
  readonly fields: readonly ChangeField[];
}

/** A listener of a section, from `onChange` or from an `@OnConfigChange` method. */
export interface ChangeHandler {
  /** The field it listens to; `undefined` for the whole section. */
  readonly field: string | undefined;
  /** Calls the listener with the changes (a field listener takes its own field). */
  run(changes: ConfigChanges): Promise<void>;
}

/** Values built for a change and checked, not yet in use. */
export interface ChangeStage {
  /** The sections the change touches, before and after it. */
  readonly sections: readonly {
    readonly cls: AnyClass;
    readonly previous: object;
    readonly next: object;
  }[];
  /** Puts the values in use; returns what puts the values before it back. */
  commit(): () => void;
}

/**
 * What a config package uses to change values while running (`config.$leyyo.useChanges()`,
 * `settings.$leyyo.useChanges()`). Without such a package, values stay as they were loaded.
 */
export interface ChangeAccess {
  /** The sections a change may name, with their fields. */
  sections(): readonly ChangeSection[];
  /**
   * The fields of a section that may change: the fields someone listens to, and every field
   * that is neither sealed nor secret when someone listens to the section.
   */
  openFields(cls: AnyClass, container?: Container): ReadonlySet<string>;
  /** The listeners of a section: field listeners first, then section listeners, each in order. */
  handlers(cls: AnyClass, container?: Container): readonly ChangeHandler[];
  /**
   * Checks every listener at the start: `@OnConfigChange` methods of the container name a
   * section and a field that may change.
   * @throws {DeveloperError} `leyyo.core.config.listen-*`.
   */
  check(container?: Container): void;
  /**
   * Builds the sections named by `values` with them in the layer `layer` (above the sources),
   * checked with their types, rules and validators; nothing changes until `commit`. Values are
   * by section name and key: `{ "mrp.work-orders": { "timeout": 40 } }`.
   * @throws {ConfigLoadError} when a value does not fit.
   */
  stage(
    layer: string,
    values: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  ): ChangeStage;
}

/** One registration of `onChange`. */
interface Registration {
  readonly field: string | undefined;
  readonly listener: ConfigSectionListener | ConfigFieldListener | undefined;
}

/**
 * The listeners of the sections of one engine: who opens which field, and whom a change calls.
 * @internal
 */
export class ChangeRegistrations {
  private readonly _entries = new Map<AnyClass, Registration[]>();

  /**
   * @param _describe The section of a class, or `undefined` when it is not a section of the engine.
   * @param _kind `config` or `settings`, for the errors.
   */
  constructor(
    private readonly _describe: (cls: AnyClass) => ChangeSection | undefined,
    private readonly _kind: string,
  ) {}

  /** Adds a listener after checking it; returns what removes it. */
  add(
    cls: AnyClass,
    field: string | undefined,
    listener: ConfigSectionListener | ConfigFieldListener | undefined,
  ): () => void {
    const target = resolveForward(cls);
    this._check(target, field, `${this._kind}.onChange`);
    const entry: Registration = { field, listener };
    this._entries.set(target, [...(this._entries.get(target) ?? []), entry]);
    return () => {
      this._entries.set(
        target,
        (this._entries.get(target) ?? []).filter((e) => e !== entry),
      );
    };
  }

  /** Checks the `@OnConfigChange` methods of the container that name a section of the engine. */
  check(container: Container = globalContainer): void {
    for (const hook of this._hooks(container)) {
      this._check(hook.cls, hook.field, `@OnConfigChange of ${hook.host.name}.${hook.member}`);
    }
  }

  /**
   *
   */
  openFields(cls: AnyClass, container: Container = globalContainer): ReadonlySet<string> {
    const target = resolveForward(cls);
    const section = this._describe(target);
    if (section === undefined) {
      return new Set();
    }
    const fields = [
      ...(this._entries.get(target) ?? []).map((e) => e.field),
      ...this._hooks(container)
        .filter((h) => h.cls === target)
        .map((h) => h.field),
    ];
    const open = new Set<string>();
    for (const field of fields) {
      if (field !== undefined) {
        open.add(field);
        continue;
      }
      for (const f of section.fields) {
        if (!f.isSealed && !f.isSecret) {
          open.add(f.field);
        }
      }
    }
    return open;
  }

  /**
   *
   */
  handlers(cls: AnyClass, container: Container = globalContainer): readonly ChangeHandler[] {
    const target = resolveForward(cls);
    const fromHooks = this._hooks(container)
      .filter((h) => h.cls === target)
      .map((h) => ({
        field: h.field,
        call: (changes: ConfigChanges): unknown => {
          const instance = container.get(h.host) as Record<string, unknown>;
          const method = instance[h.member] as (...args: unknown[]) => unknown;
          return h.field === undefined
            ? method.call(instance, changes)
            : method.call(instance, changes[h.field]?.next, changes[h.field]?.previous);
        },
      }));
    const fromCode = (this._entries.get(target) ?? []).flatMap((e) => {
      const listener = e.listener;
      if (listener === undefined) {
        return [];
      }
      return [
        {
          field: e.field,
          call: (changes: ConfigChanges): unknown =>
            e.field === undefined
              ? (listener as ConfigSectionListener)(changes)
              : (listener as ConfigFieldListener)(
                  changes[e.field]?.next,
                  changes[e.field]?.previous,
                ),
        },
      ];
    });
    const all = [...fromHooks, ...fromCode];
    return [
      ...all.filter((h) => h.field !== undefined),
      ...all.filter((h) => h.field === undefined),
    ].map((h) => ({
      field: h.field,
      run: async (changes: ConfigChanges): Promise<void> => {
        await h.call(changes);
      },
    }));
  }

  /** Forgets every listener added by `add`. */
  clear(): void {
    this._entries.clear();
  }

  /** The `@OnConfigChange` methods of the container that listen to a section of the engine. */
  private _hooks(container: Container): {
    readonly host: AnyClass;
    readonly member: string;
    readonly cls: AnyClass;
    readonly field: string | undefined;
  }[] {
    return container
      .order(container.classesBy(onConfigChangeDefinition))
      .flatMap((host) =>
        changeHooksOf(host).map((h) => ({
          host,
          member: h.member,
          cls: resolveForward(resolveKey(h.section) as AnyClass),
          field: h.field,
        })),
      )
      .filter((h) => this._describe(h.cls) !== undefined);
  }

  /** A listener names a section of the engine and, when it names a field, one that may change. */
  private _check(cls: AnyClass, field: string | undefined, where: string): void {
    const section = this._describe(cls);
    if (section === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.listen-no-section',
        `${where} listens to ${cls.name}, which no change can name`,
        {
          target: cls.name,
          hint:
            this._kind === 'config'
              ? 'A change names a config section by its path, so only @Config classes with a path can change while running.'
              : 'settings.onChange listens only to @Settings classes.',
          fix:
            this._kind === 'config'
              ? `Give ${cls.name} a path: @Config(FQN.of(...), { prefix: '...', path: 'my-area.my-section' }).`
              : `Mark ${cls.name} with @Settings(FQN.of('${cls.name}')), or listen with config.onChange.`,
        },
      );
    }
    if (field === undefined) {
      return;
    }
    const found = section.fields.find((f) => f.field === field);
    if (found === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.listen-unknown-field',
        `${where} listens to ${section.fqn}.${field}, which no change can name`,
        {
          section: section.fqn,
          field,
          hint:
            this._kind === 'config'
              ? 'A change names a field of a config section by its @ConfigKey; a field without it is read only at the start.'
              : 'A change names a field of settings by its name.',
          fix:
            this._kind === 'config'
              ? `Mark ${field} with @ConfigKey(), or check its name.`
              : `Check the name ${field} against the fields of ${section.fqn}.`,
        },
      );
    }
    if (found.isSealed || found.isSecret) {
      const marker = found.isSealed ? 'sealed' : 'a secret';
      throw new DeveloperError(
        'leyyo.core.config.listen-locked-field',
        `${where} listens to ${section.fqn}.${field}, which is ${marker} and never changes while running`,
        {
          section: section.fqn,
          field,
          hint: 'Sealed fields and secrets keep their value from the start; a change that names them is dropped, so a listener would never run.',
          fix: `Listen to another field, or to the whole section (it leaves ${field} out); remove @${found.isSealed ? 'Sealed' : 'Secret'} only if ${field} may really change.`,
        },
      );
    }
  }
}

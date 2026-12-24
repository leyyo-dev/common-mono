import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { parseInput } from '../pipeline/input.ts';
import { ValidationError } from '../pipeline/validation.error.ts';
import { fieldsOf } from '../pipeline/rules.ts';
import { builtin } from '../registry/builtins.ts';
import { classFqnOf, peekFqn, setFqn, type Namespace } from '../registry/fqn.ts';
import { resolveForward } from '../registry/forward.ts';
import { packageAssets } from '../registry/package-assets.ts';
import { registry, type AnyClass, type UniversalDecorator } from '../registry/registry.ts';
import {
  ChangeRegistrations,
  type ChangeAccess,
  type ChangeSection,
  type ChangeStage,
  type ConfigFieldListener,
  type ConfigSectionListener,
} from './changes.ts';
import { fieldMarks, type ConfigClass } from './decorators.ts';
import { ConfigLoadError } from './config-load.error.ts';
import { ConfigValueError } from './config-value.error.ts';

/** Values by settings FQN and field: `{ "leyyo.entity.WorkerSettings": { "batchSize": 500 } }`. */
export type SettingsValues = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/**
 * The members of `SettingsEngine` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface SettingsLeyyo {
  /**
   * Gives a config package what it needs to change settings while running (`@leyyo/app-config`).
   * Nothing calls it in the core: without such a package, settings stay as they were loaded.
   */
  useChanges(): ChangeAccess;
}

const settingsDef = builtin('leyyo.core.Settings', () =>
  registry.define({
    fqn: 'leyyo.core.Settings',
    targets: ['class'],
    inherit: 'none',
    tags: ['settings'],
    stereotype: 'settings',
  }),
);

/**
 * Declares settings: tuning values that do not depend on the environment (timeouts, retries,
 * batch sizes), e.g. `@Settings(FQN) class WorkerSettings { @Field('leyyo.core.Integer')
 * batchSize = 500 }`. Unlike `@Config` they are never read from the environment and hold no
 * secrets; every field has its default in code. Layers, later wins: the default in code, the
 * packages' `assets/settings/default.json`, the application's, values given to `settings.load`,
 * then the layers of a config package (a settings server, changes while running). A file holds
 * them by FQN: `{ "<fqn>": { "batchSize": 200 } }`. Read them with `settings.get(Cls)`.
 */
export const Settings = settingsDef.factory(
  (fqn: string | Namespace): UniversalDecorator<'class'> =>
    (value, context) => {
      settingsDef.decorate()(value, context);
      const name = classFqnOf(fqn, context.name, '@Settings');
      context.addInitializer(function (this: unknown) {
        setFqn(this as object, name);
      });
    },
);

/** A layer of values: the files of one folder, the values of the load, or a config package's. */
interface Layer {
  readonly name: string;
  readonly values: SettingsValues;
}

/** The state that builds the settings; a change replaces one part of it. */
interface State {
  readonly files: readonly Layer[];
  /** Values given to `load`, then the layers of a config package by name, later wins. */
  readonly layers: readonly Layer[];
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** Objects are merged key by key; anything else (lists too) replaces. */
function merge(base: unknown, over: unknown): unknown {
  if (!isObject(base) || !isObject(over)) {
    return over;
  }
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = merge(out[k], v);
  }
  return out;
}

/**
 * The settings of the process (`@Settings` classes): built from their layers, checked with their
 * types and validators, frozen and swapped as a whole; one problem and nothing changes. They stay
 * as loaded unless a config package changes them while running. See `settings`.
 */
export class SettingsEngine {
  private _state: State = { files: [], layers: [] };
  private _instances = new Map<AnyClass, object>();
  private _isLoaded = false;
  private _unmatched: readonly string[] = [];
  private readonly _changes = new ChangeRegistrations(
    (cls) => this._changeSection(cls),
    'settings',
  );
  private _view: SettingsLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): SettingsLeyyo {
    this._view ??= {
      useChanges: () => ({
        sections: () =>
          this._classes().flatMap((cls) => {
            const section = this._changeSection(cls);
            return section === undefined ? [] : [section];
          }),
        openFields: (cls, container) => this._changes.openFields(cls, container),
        handlers: (cls, container) => this._changes.handlers(cls, container),
        check: (container) => {
          this._changes.check(container);
        },
        stage: (layer, values) => this._stage(layer, values),
      }),
    };
    return this._view;
  }

  /** Whether `load` has run. */
  get isLoaded(): boolean {
    return this._isLoaded;
  }

  /** Warnings of the last load: FQNs in the files or the values of the load that no `@Settings` class has. */
  get warnings(): readonly string[] {
    return this._unmatched.map((fqn) => `settings ${fqn} matches no @Settings class`);
  }

  /**
   * The FQNs of the last load that no `@Settings` class has, found in the files or the values of
   * the load; the lifecycle warns about each (`leyyo.core.settings.unmatched`).
   */
  get unmatched(): readonly string[] {
    return this._unmatched;
  }

  /**
   * Reads the asset files and builds every section, all or nothing; returns the warnings. `values`
   * (by FQN and field) come above the files, e.g. the settings of a test.
   * @throws {ConfigLoadError} with one error per problem; {DeveloperError}
   * `leyyo.core.assets.invalid-file`, `leyyo.core.settings.no-default`, `leyyo.core.settings.secret`.
   */
  load(options: { readonly values?: SettingsValues } = {}): readonly string[] {
    const state: State = {
      files: this._readFiles(),
      layers:
        options.values === undefined
          ? this._state.layers
          : [
              { name: 'load', values: options.values },
              ...this._state.layers.filter((l) => l.name !== 'load'),
            ],
    };
    this._instances = this._buildAll(state);
    this._state = state;
    this._isLoaded = true;
    this._unmatched = this._unknown(state);
    return this.warnings;
  }

  /**
   * The current values of a section; read it where it is needed instead of keeping it, so changes
   * are seen. Loads the files on first use.
   * @throws {DeveloperError} `leyyo.core.settings.not-section`; {ConfigLoadError}.
   */
  get<T>(cls: ConfigClass<T>): T {
    const target = resolveForward(cls as AnyClass);
    if (!this._isLoaded) {
      this.load();
    }
    const found = this._instances.get(target);
    if (found !== undefined) {
      return found as T;
    }
    if (registry.decoratorsOf(target, { def: settingsDef }).length === 0) {
      throw new DeveloperError(
        'leyyo.core.settings.not-section',
        `${target.name} is not a @Settings class`,
        {
          target: target.name,
          hint: 'settings.get(...) reads only classes marked with @Settings; config sections are read with config.get(...).',
          fix: `Mark ${target.name} with @Settings(FQN.of('${target.name}')), or read a @Config class with config.get(${target.name}).`,
        },
      );
    }
    // Defined after the load (a lazy unit): built from the same layers.
    const instance = this._build(target, this._state);
    this._instances.set(target, instance);
    return instance as T;
  }

  /**
   * Listens to settings while running and lets every field that is not sealed change; the
   * listener (optional) takes the changed fields, `{ batchSize: { previous: 500, next: 300 } }`,
   * after the field listeners. Only a config package (`@leyyo/app-config`) applies changes;
   * without one, settings stay as loaded. Returns a function that stops listening.
   * @throws {DeveloperError} `leyyo.core.config.listen-no-section` for a class without `@Settings`.
   */
  onChange<T>(cls: ConfigClass<T>, listener?: ConfigSectionListener): () => void;
  /**
   * Listens to one field while running and lets it change; the listener (optional) takes
   * `(next, previous)`.
   * @throws {DeveloperError} `leyyo.core.config.listen-unknown-field`,
   * `leyyo.core.config.listen-locked-field`.
   */
  onChange<T>(
    cls: ConfigClass<T>,
    field: keyof T & string,
    listener?: ConfigFieldListener,
  ): () => void;
  onChange(
    cls: ConfigClass,
    a?: string | ConfigSectionListener,
    b?: ConfigFieldListener,
  ): () => void {
    return typeof a === 'string'
      ? this._changes.add(cls, a, b)
      : this._changes.add(cls, undefined, a);
  }

  /**
   * Sets a section's values in a test, bypassing the layers and rules. Only for tests. It loads
   * the files first when nothing has, so the first `get` does not load over the values set.
   */
  $testSet<T>(cls: ConfigClass<T>, values: Partial<T>): void {
    if (!this._isLoaded) {
      this.load();
    }
    const instance = Object.assign(new cls() as object, values);
    this._instances.set(resolveForward(cls as AnyClass), Object.freeze(instance));
  }

  /** Forgets every value, layer and listener. Only for tests. */
  $testReset(): void {
    this._state = { files: [], layers: [] };
    this._instances = new Map();
    this._isLoaded = false;
    this._unmatched = [];
    this._changes.clear();
  }

  private _classes(): readonly AnyClass[] {
    return registry.classesBy(settingsDef);
  }

  private _readFiles(): readonly Layer[] {
    return packageAssets.read('settings', 'default.json').map((f) => {
      if (!isObject(f.value) || !Object.values(f.value).every(isObject)) {
        throw new DeveloperError(
          'leyyo.core.assets.invalid-file',
          `Settings file ${f.path} must be an object of settings by FQN`,
          {
            origin: f.origin,
            path: f.path,
            hint: 'A settings file holds the values of each @Settings class under its FQN, so every top-level value is an object.',
            fix: `Write ${f.path} as { "<settings FQN>": { "<field>": <value> } }, e.g. { "leyyo.entity.WorkerSettings": { "batchSize": 200 } }.`,
          },
        );
      }
      return { name: f.origin, values: f.value as SettingsValues };
    });
  }

  private _unknown(state: State): readonly string[] {
    const fqns = new Set(this._classes().map((c) => peekFqn(c)));
    return [
      ...new Set([...state.files, ...state.layers].flatMap((l) => Object.keys(l.values))),
    ].filter((fqn) => !fqns.has(fqn));
  }

  private _buildAll(state: State, classes = this._classes()): Map<AnyClass, object> {
    const out = new Map<AnyClass, object>();
    const problems: unknown[] = [];
    for (const cls of classes) {
      try {
        out.set(cls, this._build(cls, state));
      } catch (e) {
        if (e instanceof DeveloperError) {
          throw e;
        }
        problems.push(...(e instanceof MultipleError ? e.items : [e]));
      }
    }
    if (problems.length > 0) {
      const keys = problems.map((p) => {
        const key = BaseError.cast(p).params['key'];
        return typeof key === 'string' ? key : BaseError.cast(p).message;
      });
      throw ConfigLoadError.of(problems, {
        count: problems.length,
        hint: 'Every @Settings class is built at once and checked as a whole, so one run lists every value that does not fit.',
        fix: `Correct these values in the settings files or the settings server, or remove them for the defaults in code:\n${keys.join('\n')}`,
      });
    }
    return out;
  }

  private _build(cls: AnyClass, state: State): object {
    const fqn = peekFqn(cls) ?? cls.name;
    const defaults = new (cls as unknown as new () => Record<string, unknown>)();
    let raw: unknown = {};
    for (const field of fieldsOf(cls)) {
      if (fieldMarks(cls, field.name).isSecret) {
        throw new DeveloperError(
          'leyyo.core.settings.secret',
          `${fqn}.${field.name} is a secret; secrets belong to @Config`,
          {
            section: fqn,
            field: field.name,
            hint: 'Settings are tuning values shared by every environment and kept in files; secrets come only from @Config.',
            fix: `Remove @Secret from ${fqn}.${field.name}, or move the field into a @Config section.`,
          },
        );
      }
      if (defaults[field.name] === undefined) {
        throw new DeveloperError(
          'leyyo.core.settings.no-default',
          `${fqn}.${field.name} has no default; every settings field has one in code`,
          {
            section: fqn,
            field: field.name,
            hint: 'Settings never depend on the environment, so every field starts from its default in code.',
            fix: `Give the field its default: ${field.name} = <default>; in ${fqn}.`,
          },
        );
      }
      raw = merge(raw, { [field.name]: merge({}, defaults[field.name]) });
    }
    for (const layer of [...state.files, ...state.layers]) {
      const values = layer.values[fqn];
      if (values !== undefined) {
        raw = merge(raw, values);
      }
    }
    try {
      return Object.freeze(parseInput<object>(raw, cls));
    } catch (e) {
      const items = e instanceof ValidationError ? e.items : [BaseError.cast(e)];
      throw MultipleError.of(
        items.map((item) => {
          const path = item.params['path'];
          const key = typeof path === 'string' ? `${fqn}${path.replace(/^\$/, '')}` : fqn;
          return new ConfigValueError({
            key,
            problem: item.message,
            section: fqn,
            hint: 'The layers of settings (code, files, settings servers, changes while running) are merged and checked against the field types.',
            fix: `Correct the value of ${key} in the settings files or the settings server, or remove it for the default in code.`,
          });
        }),
      );
    }
  }

  /** A section a change may name: every `@Settings` class, by its FQN, with its fields. */
  private _changeSection(cls: AnyClass): ChangeSection | undefined {
    if (registry.decoratorsOf(cls, { def: settingsDef }).length === 0) {
      return undefined;
    }
    return {
      cls,
      name: peekFqn(cls) ?? cls.name,
      fqn: peekFqn(cls) ?? cls.name,
      fields: fieldsOf(cls).map((f) => ({
        field: f.name,
        key: f.name,
        isSealed: fieldMarks(cls, f.name).isSealed,
        isSecret: false,
      })),
    };
  }

  /**
   * Builds the sections named by `values` (by FQN and field) with them in `layer`; a field
   * replaces the layer's value of that field. Nothing changes until `commit`.
   */
  private _stage(layer: string, values: SettingsValues): ChangeStage {
    if (!this._isLoaded) {
      this.load();
    }
    const known = this._classes();
    const targets = known.filter((c) => Object.hasOwn(values, peekFqn(c) ?? ''));
    const withValues = (base: readonly Layer[]): Layer[] => {
      const found = base.find((l) => l.name === layer);
      const merged: Record<string, Record<string, unknown>> = Object.fromEntries(
        Object.entries(found?.values ?? {}).map(([k, v]) => [k, { ...v }]),
      );
      for (const [fqn, fields] of Object.entries(values)) {
        merged[fqn] = { ...merged[fqn], ...fields };
      }
      const next = { name: layer, values: merged };
      return found === undefined ? [...base, next] : base.map((l) => (l.name === layer ? next : l));
    };
    const built = this._buildAll(
      { ...this._state, layers: withValues(this._state.layers) },
      targets,
    );
    // A section defined after the load and not read yet is built first, like `get` does, so its
    // change is compared with what it holds now instead of being dropped as unchanged.
    const sections = [...built].map(([cls, next]) => ({
      cls,
      previous: this.get(cls as ConfigClass<object>),
      next,
    }));
    return {
      sections,
      commit: () => {
        // Only the fields of this change: another section may have changed the layer meanwhile.
        const before = this._state;
        this._state = { ...before, layers: withValues(before.layers) };
        const previous = new Map(sections.map((s) => [s.cls, s.previous] as const));
        for (const [cls, next] of built) {
          this._instances.set(cls, next);
        }
        return () => {
          const now = this._state.layers.find((l) => l.name === layer);
          const old = before.layers.find((l) => l.name === layer);
          const restored: Record<string, Record<string, unknown>> = Object.fromEntries(
            Object.entries(now?.values ?? {}).map(([k, v]) => [k, { ...v }]),
          );
          for (const [fqn, fields] of Object.entries(values)) {
            const kept: Record<string, unknown> = { ...restored[fqn] };
            for (const field of Object.keys(fields)) {
              const oldValues = old?.values[fqn];
              if (oldValues !== undefined && Object.hasOwn(oldValues, field)) {
                kept[field] = oldValues[field];
              } else {
                Reflect.deleteProperty(kept, field);
              }
            }
            restored[fqn] = kept;
          }
          this._state = {
            ...this._state,
            layers: this._state.layers.map((l) =>
              l.name === layer ? { name: layer, values: restored } : l,
            ),
          };
          for (const [cls, instance] of previous) {
            this._instances.set(cls, instance);
          }
        };
      },
    };
  }
}

/** The settings of the process: `settings.get(WorkerSettings).batchSize`. */
export const settings: SettingsEngine = new SettingsEngine();

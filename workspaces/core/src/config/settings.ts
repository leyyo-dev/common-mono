import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { callScope, runInScope } from '../handler/scope.ts';
import { logger } from '../log/logger.ts';
import { parseInput, ValidationError } from '../pipeline/input.ts';
import { fieldsOf } from '../pipeline/rules.ts';
import { builtin } from '../registry/builtins.ts';
import { peekFqn, setFqn } from '../registry/fqn.ts';
import { resolveForward } from '../registry/forward.ts';
import { packageAssets } from '../registry/package-assets.ts';
import { registry, type AnyClass, type UniversalDecorator } from '../registry/registry.ts';
import { fieldMarks, type ConfigClass } from './decorators.ts';
import {
  ConfigLoadError,
  ConfigValueError,
  OtaRejectedError,
  OtaRolledBackError,
  type ConfigAuditEntry,
  type ConfigListener,
} from './engine.ts';

/** Values by settings FQN and field: `{ "leyyo.entity.WorkerSettings": { "batchSize": 500 } }`. */
export type SettingsValues = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** An asynchronous source of settings (a settings server), loaded at bootstrap. */
export interface RemoteSettingsSource {
  /** Shown in the audit and in errors. */
  readonly name: string;
  /** The values, by settings FQN and field. */
  load(): Promise<SettingsValues>;
}

/** Who changes settings while running, and why. */
export interface SettingsChangeOptions {
  /** Who made the change, e.g. a user or a system. */
  readonly actor: string;
  readonly reason?: string;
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
 * batch sizes), e.g. `@Settings(FQN.of('WorkerSettings')) class WorkerSettings { @Field('integer')
 * batchSize = 500 }`. Unlike `@Config` they are never read from the environment and hold no
 * secrets; every field has its default in code. Layers, later wins: the default in code, the
 * packages' `assets/settings/default.json`, the application's, a settings server, OTA. A file
 * holds them by FQN: `{ "<fqn>": { "batchSize": 200 } }`. Read them with `settings.get(Cls)`.
 */
export const Settings = settingsDef.factory(
  (fqn: string): UniversalDecorator =>
    (value, context) => {
      settingsDef.decorate()(value, context);
      context.addInitializer(function (this: unknown) {
        setFqn(this as object, fqn);
      });
    },
);

/** A layer of values: the files of one folder, a settings server, or OTA. */
interface Layer {
  readonly name: string;
  readonly values: SettingsValues;
}

/** The state that builds the settings; a change replaces one part of it. */
interface State {
  readonly files: readonly Layer[];
  readonly remote: readonly Layer[];
  readonly ota: SettingsValues;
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

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const log = logger.named('leyyo.core.Settings');

/**
 * The settings of the process (`@Settings` classes): built from their layers, checked with their
 * types and validators, frozen and swapped as a whole. A change (a file, a settings server, OTA)
 * is all or nothing: one problem and nothing changes; listeners see every section that changed, and
 * a failing listener rolls the change back. See `settings`.
 */
export class SettingsEngine {
  #state: State = { files: [], remote: [], ota: {} };
  #remotes: readonly RemoteSettingsSource[] = [];
  #instances = new Map<AnyClass, object>();
  #isLoaded = false;
  #warnings: readonly string[] = [];
  readonly #listeners = new Map<AnyClass, ConfigListener[]>();
  readonly #audit: ConfigAuditEntry[] = [];
  #queue: Promise<unknown> = Promise.resolve();

  /** Whether `load` has run. */
  get isLoaded(): boolean {
    return this.#isLoaded;
  }

  /** Warnings of the last load: FQNs in the files that no `@Settings` class has. */
  get warnings(): readonly string[] {
    return this.#warnings;
  }

  /** The changes made while running (files, settings servers, OTA), oldest first. */
  get audit(): readonly ConfigAuditEntry[] {
    return this.#audit;
  }

  /**
   * Reads the asset files and builds every section, all or nothing; returns the warnings.
   * @throws {ConfigLoadError} with one error per problem; {DeveloperError}
   * `leyyo.core.assets.invalid-file`, `leyyo.core.settings.no-default`, `leyyo.core.settings.secret`.
   */
  load(): readonly string[] {
    const state = { ...this.#state, files: this.#readFiles() };
    this.#instances = this.#buildAll(state);
    this.#state = state;
    this.#isLoaded = true;
    this.#warnings = this.#unknown(state);
    return this.#warnings;
  }

  /** Adds a settings server, loaded by `loadRemote`. */
  useRemote(source: RemoteSettingsSource): this {
    this.#remotes = [...this.#remotes, source];
    return this;
  }

  /**
   * Loads the settings servers and applies their values, all or nothing.
   * @throws {ConfigLoadError} when a server or a value fails.
   */
  async loadRemote(): Promise<void> {
    if (this.#remotes.length === 0) {
      return;
    }
    const results = await Promise.allSettled(
      this.#remotes.map(async (r) => ({ name: r.name, values: await r.load() })),
    );
    const failed = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    if (failed.length > 0) {
      throw ConfigLoadError.of(failed, 'Remote settings could not be loaded');
    }
    const remote = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    await this.#change((s) => ({ ...s, remote }), { actor: 'remote' }, false);
  }

  /**
   * The current values of a section; read it where it is needed instead of keeping it, so changes
   * are seen. Loads the files on first use.
   * @throws {DeveloperError} `leyyo.core.settings.not-section`; {ConfigLoadError}.
   */
  get<T>(cls: ConfigClass<T>): T {
    const target = resolveForward(cls as AnyClass);
    if (!this.#isLoaded) {
      this.load();
    }
    const found = this.#instances.get(target);
    if (found !== undefined) {
      return found as T;
    }
    if (registry.decoratorsOf(target, { def: settingsDef }).length === 0) {
      throw new DeveloperError(
        'leyyo.core.settings.not-section',
        `${target.name} is not a @Settings class`,
        { target: target.name },
      );
    }
    // Defined after the load (a lazy unit): built from the same layers.
    const instance = this.#build(target, this.#state);
    this.#instances.set(target, instance);
    return instance as T;
  }

  /**
   * Listens to changes of a section: `(next, previous)`. A listener that throws rolls the change
   * back. Returns a function that stops listening.
   */
  onChange(cls: AnyClass, listener: ConfigListener): () => void {
    const target = resolveForward(cls);
    this.#listeners.set(target, [...(this.#listeners.get(target) ?? []), listener]);
    return () => {
      this.#listeners.set(
        target,
        (this.#listeners.get(target) ?? []).filter((l) => l !== listener),
      );
    };
  }

  /** Changes while running. */
  readonly ota = {
    /**
     * Applies a change by FQN and field: `settings.ota.apply({ '<fqn>': { batchSize: 200 } },
     * { actor })`. Fields of objects are merged; a later OTA of the same field wins. One change at
     * a time, in an `ota` context, with an audit entry.
     * @throws {OtaRejectedError} 422 for an unknown section or field, or a value that does not
     * fit; nothing changed. {OtaRolledBackError} when a listener failed and it was rolled back.
     */
    apply: (changes: SettingsValues, options: SettingsChangeOptions): Promise<void> =>
      this.#change(
        (s) => {
          const known = this.#classes();
          for (const [fqn, fields] of Object.entries(changes)) {
            const cls = known.find((c) => peekFqn(c) === fqn);
            if (cls === undefined) {
              throw new OtaRejectedError({ section: fqn, reason: 'unknown section' });
            }
            const names = fieldsOf(cls).map((f) => f.name);
            const unknown = Object.keys(fields).find((k) => !names.includes(k));
            if (unknown !== undefined) {
              throw new OtaRejectedError({ section: fqn, reason: `unknown key ${unknown}` });
            }
          }
          return { ...s, ota: merge(s.ota, changes) as SettingsValues };
        },
        options,
        true,
      ),
  };

  /**
   * Applies the asset files again whenever one changes (e.g. a Kubernetes ConfigMap update), like
   * an OTA change by `file`; a file that fails is logged and the settings stay as they are.
   * Returns a function that stops watching.
   */
  watch(): () => void {
    return packageAssets.watch('settings', () => {
      this.#change((s) => ({ ...s, files: this.#readFiles() }), { actor: 'file' }, false).catch(
        (e: unknown) => {
          log.error('settings files could not be applied', BaseError.cast(e));
        },
      );
    });
  }

  /** Sets a section's values in a test, bypassing the layers and rules. Only for tests. */
  $testSet<T>(cls: ConfigClass<T>, values: Partial<T>): void {
    const instance = Object.assign(new cls() as object, values);
    this.#instances.set(resolveForward(cls as AnyClass), Object.freeze(instance));
  }

  /** Forgets every value, server, listener and audit entry. Only for tests. */
  $testReset(): void {
    this.#state = { files: [], remote: [], ota: {} };
    this.#remotes = [];
    this.#instances = new Map();
    this.#isLoaded = false;
    this.#warnings = [];
    this.#listeners.clear();
    this.#audit.length = 0;
    this.#queue = Promise.resolve();
  }

  #classes(): readonly AnyClass[] {
    return registry.classesBy(settingsDef);
  }

  #readFiles(): readonly Layer[] {
    return packageAssets.read('settings', 'default.json').map((f) => {
      if (!isObject(f.value) || !Object.values(f.value).every(isObject)) {
        throw new DeveloperError(
          'leyyo.core.assets.invalid-file',
          `Settings file ${f.path} must be an object of settings by FQN`,
          { origin: f.origin, path: f.path },
        );
      }
      return { name: f.origin, values: f.value as SettingsValues };
    });
  }

  #unknown(state: State): readonly string[] {
    const fqns = new Set(this.#classes().map((c) => peekFqn(c)));
    return [...new Set(state.files.flatMap((l) => Object.keys(l.values)))]
      .filter((fqn) => !fqns.has(fqn))
      .map((fqn) => `settings ${fqn} matches no @Settings class`);
  }

  #buildAll(state: State, classes = this.#classes()): Map<AnyClass, object> {
    const out = new Map<AnyClass, object>();
    const problems: unknown[] = [];
    for (const cls of classes) {
      try {
        out.set(cls, this.#build(cls, state));
      } catch (e) {
        if (e instanceof DeveloperError) {
          throw e;
        }
        problems.push(...(e instanceof MultipleError ? e.items : [e]));
      }
    }
    if (problems.length > 0) {
      throw ConfigLoadError.of(problems, { count: problems.length });
    }
    return out;
  }

  #build(cls: AnyClass, state: State): object {
    const fqn = peekFqn(cls) ?? cls.name;
    const defaults = new (cls as unknown as new () => Record<string, unknown>)();
    let raw: unknown = {};
    for (const field of fieldsOf(cls)) {
      if (fieldMarks(cls, field.name).isSecret) {
        throw new DeveloperError(
          'leyyo.core.settings.secret',
          `${fqn}.${field.name} is a secret; secrets belong to @Config`,
          { section: fqn, field: field.name },
        );
      }
      if (defaults[field.name] === undefined) {
        throw new DeveloperError(
          'leyyo.core.settings.no-default',
          `${fqn}.${field.name} has no default; every settings field has one in code`,
          { section: fqn, field: field.name },
        );
      }
      raw = merge(raw, { [field.name]: merge({}, defaults[field.name]) });
    }
    for (const layer of [...state.files, ...state.remote, { name: 'ota', values: state.ota }]) {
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
          return new ConfigValueError({
            key: typeof path === 'string' ? `${fqn}${path.replace(/^\$/, '')}` : fqn,
            problem: item.message,
            section: fqn,
          });
        }),
      );
    }
  }

  /**
   * Builds every section from the next state, swaps the ones that changed and tells their
   * listeners; a failing listener restores the previous state. One change at a time. A value of
   * an OTA change that does not fit is the caller's mistake (`OtaRejectedError`).
   */
  #change(
    next: (state: State) => State,
    options: SettingsChangeOptions,
    isOta: boolean,
  ): Promise<void> {
    const run = this.#queue.then(() => runInScope('ota', () => this.#apply(next, options, isOta)));
    this.#queue = run.catch(() => undefined);
    return run;
  }

  async #apply(
    next: (state: State) => State,
    options: SettingsChangeOptions,
    isOta: boolean,
  ): Promise<void> {
    const previousState = this.#state;
    let state: State;
    let built: Map<AnyClass, object>;
    try {
      state = next(previousState);
      built = this.#buildAll(state);
    } catch (e) {
      throw !isOta || e instanceof OtaRejectedError || e instanceof DeveloperError
        ? e
        : OtaRejectedError.from(e, { section: '', reason: 'invalid value' });
    }
    const previous = this.#instances;
    const changed = [...built].flatMap(([cls, instance]) => {
      const before = previous.get(cls) as Record<string, unknown> | undefined;
      const after = instance as Record<string, unknown>;
      if (before === undefined) {
        return [];
      }
      const diff = Object.fromEntries(
        Object.keys(after)
          .filter((k) => !same(before[k], after[k]))
          .map((k) => [k, { from: before[k], to: after[k] }]),
      );
      return Object.keys(diff).length === 0 ? [] : [{ cls, before, after, diff }];
    });
    this.#state = state;
    this.#instances = built;
    const audit = (outcome: ConfigAuditEntry['outcome']): void => {
      for (const c of changed) {
        const section = peekFqn(c.cls) ?? c.cls.name;
        this.#audit.push({
          at: new Date(),
          actor: options.actor,
          reason: options.reason,
          section,
          changes: c.diff,
          outcome,
          correlationId: callScope()?.correlationId,
        });
        const fields = { section, actor: options.actor, reason: options.reason, changes: c.diff };
        if (outcome === 'applied') {
          log.info('settings changed', fields);
        } else {
          log.warn('settings change rolled back', fields);
        }
      }
    };
    const notified: (() => Promise<void>)[] = [];
    let section = '';
    try {
      for (const c of changed) {
        section = peekFqn(c.cls) ?? c.cls.name;
        for (const listener of this.#listeners.get(c.cls) ?? []) {
          await listener(c.after, c.before);
          notified.push(async () => {
            await listener(c.before, c.after);
          });
        }
      }
    } catch (e) {
      this.#state = previousState;
      this.#instances = previous;
      for (const undo of notified.reverse()) {
        await undo().catch(() => undefined);
      }
      audit('rolled-back');
      throw OtaRolledBackError.from(e, { section });
    }
    audit('applied');
  }
}

/** The settings of the process: `settings.get(WorkerSettings).batchSize`. */
export const settings: SettingsEngine = new SettingsEngine();

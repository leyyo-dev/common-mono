import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { container as globalContainer, type Container } from '../di/container.ts';
import { resolveKey } from '../di/token.ts';
import { runInScope, callScope } from '../handler/scope.ts';
import { parseInput, ValidationError } from '../pipeline/input.ts';
import { fieldsOf, type FieldSpec } from '../pipeline/rules.ts';
import { peekFqn } from '../registry/fqn.ts';
import { resolveForward } from '../registry/forward.ts';
import type { AnyClass } from '../registry/registry.ts';
import type { TypeNode } from '../types/node.ts';
import { classOfNode } from '../types/type-registry.ts';
import { logger } from '../log/logger.ts';
import {
  changeHooksOf,
  configClasses,
  configOptionsOf,
  fieldMarks,
  onConfigChangeDefinition,
  type ClearEnvCheck,
  type ConfigClass,
} from './decorators.ts';

/**
 * A synchronous source of raw config values by key (`DB_HOST`), e.g. the environment or files.
 * Sources given later win.
 */
export interface ConfigSource {
  /** Shown in the report, e.g. `env`, `file`. */
  readonly name: string;
  /** Every key the source has. */
  keys(): Iterable<string>;
  /** The raw value of a key, or `undefined`. */
  get(key: string): unknown;
  /** Removes keys after a successful load (`@ClearEnv`, secrets); optional. */
  clear?(keys: readonly string[]): void;
}

/** An asynchronous source (Vault, a parameter store, a config server), loaded at bootstrap. */
export interface RemoteConfigSource {
  readonly name: string;
  /** Raw values by key. */
  load(): Promise<Readonly<Record<string, unknown>>>;
}

/** How a key got its value. */
export type ConfigKeyStatus = 'filled' | 'default' | 'empty' | 'off' | 'removed';

/** One line of `config.report()`; never contains values. */
export interface ConfigKeyReport {
  readonly key: string;
  /** FQN of the section. */
  readonly section: string;
  readonly status: ConfigKeyStatus;
  /** The source that gave the value (`env`, `file`, a remote source, `ota`), when filled. */
  readonly source?: string;
}

/** One OTA change, kept in `config.audit`. */
export interface ConfigAuditEntry {
  readonly at: Date;
  readonly actor: string;
  readonly reason: string | undefined;
  readonly section: string;
  /** Changed fields; secrets masked. */
  readonly changes: Readonly<Record<string, { readonly from: unknown; readonly to: unknown }>>;
  readonly outcome: 'applied' | 'rolled-back';
  readonly correlationId: string | undefined;
}

/** Options of `config.ota.apply`. */
export interface OtaOptions {
  /** Who made the change, e.g. a user or a system. */
  readonly actor: string;
  readonly reason?: string;
  /** A rotation (e.g. of a password) may change secrets; plain OTA may not. */
  readonly isRotation?: boolean;
  /** Where `@OnConfigChange` classes come from; the global container by default. */
  readonly container?: Container;
}

/** A change listener: `(next, previous)` of a section, or `(value, previous)` of a field. */
export type ConfigListener = (next: unknown, previous: unknown) => void | Promise<void>;

/** Config could not be loaded; `items` holds one error per problem, by key. */
@ErrorDef({
  code: 'leyyo.core.config.load-failed',
  message: 'Config could not be loaded',
  fqn: 'leyyo.core.ConfigLoadError',
  // A configuration mistake: the deployment has to be fixed.
  group: 'developer',
})
export class ConfigLoadError extends MultipleError {}

/** One key has a value that does not fit. Its value is never shown: it may be a secret. */
@ErrorDef({
  code: 'leyyo.core.config.invalid-value',
  message: '{{key}}: {{problem}}',
  fqn: 'leyyo.core.ConfigValueError',
  group: 'developer',
})
export class ConfigValueError extends BaseError {}

/**
 * An OTA change was refused because its data is wrong: an unknown section or field, a field
 * that cannot change at run time, an invalid value. Nothing was changed. Values never appear.
 */
@ErrorDef({
  code: 'leyyo.core.config.ota-rejected',
  message: 'OTA change of {{section}} was rejected: {{reason}}',
  status: 422,
  group: 'validation',
  fqn: 'leyyo.core.OtaRejectedError',
})
export class OtaRejectedError extends BaseError {}

/**
 * An OTA change was valid, but a listener failed while it was applied; every value was put back
 * and the listeners were notified again. The listener's error is the cause.
 */
@ErrorDef({
  code: 'leyyo.core.config.ota-rolled-back',
  message: 'OTA change of {{section}} was rolled back: a listener failed',
  fqn: 'leyyo.core.OtaRolledBackError',
})
export class OtaRolledBackError extends BaseError {}

/** A key with the field it fills. */
interface KeyPlan {
  readonly key: string;
  /** Path in the section object, e.g. `['pool', 'max']`. */
  readonly path: readonly string[];
  readonly field: FieldSpec;
  readonly owner: AnyClass;
  /** The field's initializer value, used when no source has the key. */
  readonly fallback: unknown;
}

interface Section {
  readonly cls: AnyClass;
  readonly fqn: string;
  readonly prefix: string;
  readonly switchable: boolean;
  readonly keys: readonly KeyPlan[];
}

interface Built {
  readonly instance: object | undefined;
  readonly isOff: boolean;
  readonly report: readonly ConfigKeyReport[];
  readonly clear: ReadonlyMap<ConfigSource, string[]>;
  /** Values of the cleared keys, kept so later rebuilds (OTA, remote) still have them. */
  readonly captured: ReadonlyMap<string, { readonly value: unknown; readonly source: string }>;
}

const toSnake = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .toUpperCase();

function refName(node: TypeNode): string | undefined {
  if (node.kind === 'ref') {
    return node.name;
  }
  if (node.kind === 'array') {
    return 'Array';
  }
  if (node.kind === 'union') {
    const real = node.items.filter(
      (i) => !(i.kind === 'ref' && ['undefined', 'null'].includes(i.name)),
    );
    return real.length === 1 && real[0] !== undefined ? refName(real[0]) : undefined;
  }
  return undefined;
}

function dtoOf(node: TypeNode): AnyClass | undefined {
  const real =
    node.kind === 'union'
      ? node.items.find((i) => !(i.kind === 'ref' && ['undefined', 'null'].includes(i.name)))
      : node;
  if (real?.kind !== 'ref' || real.args.length > 0) {
    return undefined;
  }
  const cls = classOfNode(real);
  return cls !== undefined && fieldsOf(cls).length > 0 ? cls : undefined;
}

/** Numbers as text: `_` between digit groups is allowed, leading zeros are not. */
function normalizeNumber(text: string, key: string): string {
  const trimmed = text.trim();
  if (/^[+-]?0\d/.test(trimmed)) {
    throw new ConfigValueError({ key, problem: 'leading zeros are not allowed' });
  }
  return /^[+-]?\d{1,3}(_\d{3})+(\.\d+)?$/.test(trimmed) ? trimmed.replaceAll('_', '') : trimmed;
}

/** The name of the n-th type argument of a collection node, e.g. `integer` of `List<integer>`. */
function argName(node: TypeNode, index: number): string | undefined {
  const real =
    node.kind === 'union'
      ? node.items.find((i) => !(i.kind === 'ref' && ['undefined', 'null'].includes(i.name)))
      : node;
  if (real?.kind === 'array') {
    return index === 0 ? refName(real.item) : undefined;
  }
  const arg = real?.kind === 'ref' ? real.args[index] : undefined;
  return arg === undefined ? undefined : refName(arg);
}

const isNumeric = (name: string | undefined): boolean => name === 'integer' || name === 'number';

/** Turns a raw string into what the field's type expects: lists, maps, numbers with `_`. */
function prepare(raw: unknown, field: FieldSpec, key: string): unknown {
  if (typeof raw !== 'string') {
    return raw;
  }
  const name = refName(field.node);
  if (name !== undefined && ['Array', 'List', 'Set'].includes(name)) {
    const items = raw === '' ? [] : raw.split(';').map((item) => item.trim());
    return isNumeric(argName(field.node, 0))
      ? items.map((item, i) => normalizeNumber(item, `${key}[${String(i)}]`))
      : items;
  }
  if (name === 'Map' || name === 'Record') {
    const entries = raw
      .split(';')
      .map((item) => item.trim())
      .filter((item) => item !== '')
      .map((item) => {
        const at = item.indexOf('=');
        if (at <= 0) {
          // The item itself is not shown: the value may be a secret.
          throw new ConfigValueError({ key, problem: 'an item is not key=value' });
        }
        return [item.slice(0, at).trim(), item.slice(at + 1).trim()] as const;
      });
    const isNumber = isNumeric(argName(field.node, 1));
    return Object.fromEntries(
      entries.map(([k, v]) => [k, isNumber ? normalizeNumber(v, `${key}[${k}]`) : v]),
    );
  }
  if (isNumeric(name)) {
    return normalizeNumber(raw, key);
  }
  return raw;
}

/**
 * The config engine: sections (`@Config` DTOs) are read from layered sources (field defaults <
 * sources in order < remote sources < OTA), checked with their types and validators, frozen and
 * swapped as a whole. Loading is atomic: one problem and nothing changes. See `config`.
 */
export class ConfigEngine {
  #sources: readonly ConfigSource[] = [];
  #remotes: readonly RemoteConfigSource[] = [];
  #remoteValues: readonly {
    readonly name: string;
    readonly values: Readonly<Record<string, unknown>>;
  }[] = [];
  readonly #ota = new Map<string, unknown>();
  /** Values of keys removed from their source after a load. */
  readonly #captured = new Map<string, { readonly value: unknown; readonly source: string }>();
  readonly #instances = new Map<AnyClass, object>();
  readonly #off = new Set<AnyClass>();
  #report: ConfigKeyReport[] = [];
  #isLoaded = false;
  #warnings: readonly string[] = [];
  readonly #listeners = new Map<AnyClass, { field: string | undefined; fn: ConfigListener }[]>();
  readonly #audit: ConfigAuditEntry[] = [];
  #queue: Promise<unknown> = Promise.resolve();

  /** Sets the sources used by `load` when it gets none; later sources win. */
  useSources(...sources: ConfigSource[]): this {
    this.#sources = sources;
    return this;
  }

  /** Whether sources were set (`@leyyo/node` sets the environment and files by default). */
  get hasSources(): boolean {
    return this.#sources.length > 0;
  }

  /** Adds an asynchronous source, loaded by `loadRemote` at bootstrap. */
  useRemote(source: RemoteConfigSource): this {
    this.#remotes = [...this.#remotes, source];
    return this;
  }

  /** Whether `load` has run. */
  get isLoaded(): boolean {
    return this.#isLoaded;
  }

  /**
   * Loads every section from the sources, all or nothing. Returns warnings: keys with a
   * section's prefix that no field reads (likely typos), names only.
   * @throws {ConfigLoadError} with one error per problem.
   * @throws {DeveloperError} `leyyo.core.config.duplicate-prefix`, `leyyo.core.config.duplicate-key`.
   */
  load(options: { readonly sources?: readonly ConfigSource[] } = {}): readonly string[] {
    if (options.sources !== undefined) {
      this.#sources = options.sources;
    }
    const sections = this.#sections();
    const built = this.#buildAll(sections);
    this.#commit(built);
    for (const b of built.values()) {
      for (const [key, found] of b.captured) {
        this.#captured.set(key, found);
      }
      for (const [source, keys] of b.clear) {
        source.clear?.(keys);
      }
    }
    this.#isLoaded = true;
    this.#warnings = this.#unknownKeys(sections);
    return this.#warnings;
  }

  /** Warnings of the last `load`: keys with a section's prefix that no field reads. */
  get warnings(): readonly string[] {
    return this.#warnings;
  }

  /**
   * Loads the remote sources and rebuilds every section with their values, all or nothing.
   * @throws {ConfigLoadError} when a remote source or a value fails.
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
      throw ConfigLoadError.of(failed, 'Remote config could not be loaded');
    }
    const previous = this.#remoteValues;
    this.#remoteValues = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    try {
      this.#commit(this.#buildAll(this.#sections()));
    } catch (e) {
      this.#remoteValues = previous;
      throw e;
    }
  }

  /**
   * The current values of a section; read it where it is needed instead of keeping it, so OTA
   * changes are seen. A section defined after the load (a lazy unit) is loaded on first use.
   * @throws {DeveloperError} `leyyo.core.config.not-section`, `leyyo.core.config.not-loaded`,
   * `leyyo.core.config.off`.
   */
  get<T>(cls: ConfigClass<T>): T {
    const target = resolveForward(cls as AnyClass);
    const loaded = this.#instances.get(target);
    if (loaded !== undefined) {
      return loaded as T;
    }
    const section = this.#sectionOf(target);
    const instance = this.#loadLate(section);
    if (instance === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.off',
        `Config section ${section.fqn} is switched off (${section.prefix}=off)`,
        { section: section.fqn },
      );
    }
    return instance as T;
  }

  /** Whether a section is on (not switched off). */
  isEnabled(cls: AnyClass): boolean {
    const section = this.#sectionOf(resolveForward(cls));
    if (!this.#instances.has(section.cls) && !this.#off.has(section.cls)) {
      this.#loadLate(section);
    }
    return !this.#off.has(section.cls);
  }

  /** Where every key's value came from; never values, safe to log. */
  report(): readonly ConfigKeyReport[] {
    return this.#report;
  }

  /** The OTA changes made so far, oldest first. */
  get audit(): readonly ConfigAuditEntry[] {
    return this.#audit;
  }

  /**
   * Listens to changes of a section (or of one field): `(next, previous)`. A listener that
   * throws rolls the change back. Returns a function that stops listening.
   */
  onChange(cls: AnyClass, listener: ConfigListener): () => void;
  onChange(cls: AnyClass, field: string, listener: ConfigListener): () => void;
  onChange(cls: AnyClass, a: string | ConfigListener, b?: ConfigListener): () => void {
    const target = resolveForward(cls);
    const entry =
      typeof a === 'string'
        ? { field: a as string | undefined, fn: b ?? (() => undefined) }
        : { field: undefined, fn: a };
    this.#listeners.set(target, [...(this.#listeners.get(target) ?? []), entry]);
    return () => {
      this.#listeners.set(
        target,
        (this.#listeners.get(target) ?? []).filter((l) => l !== entry),
      );
    };
  }

  /** Changes while running (see `ota.apply`). */
  readonly ota = {
    /**
     * Applies a change: validate every section (only `@Ota` fields; secrets only in a rotation;
     * types and validators; one problem and nothing changes) → swap the sections → notify `@OnConfigChange` methods and listeners; a failing
     * listener rolls it back and notifies again with the old values. One change at a time;
     * each runs in an `ota` context and leaves an audit entry.
     * @throws {OtaRejectedError} 422 when the data of the change is wrong; nothing changed.
     * @throws {OtaRolledBackError} when a listener failed and the change was rolled back.
     */
    apply: (
      changes: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
      options: OtaOptions,
    ): Promise<void> => {
      const next = this.#queue.then(() =>
        runInScope('ota', () => this.#applyOta(changes, options)),
      );
      this.#queue = next.catch(() => undefined);
      return next;
    },
  };

  /** Sets a section's values in a test, bypassing sources and rules. Only for tests. */
  $testSet<T>(cls: ConfigClass<T>, values: Partial<T>): void {
    const instance = Object.assign(new cls() as object, values);
    this.#instances.set(resolveForward(cls as AnyClass), Object.freeze(instance));
    this.#off.delete(resolveForward(cls as AnyClass));
  }

  /** Forgets every value, source, listener and audit entry. Only for tests. */
  $testReset(): void {
    this.#sources = [];
    this.#remotes = [];
    this.#remoteValues = [];
    this.#ota.clear();
    this.#captured.clear();
    this.#instances.clear();
    this.#off.clear();
    this.#report = [];
    this.#isLoaded = false;
    this.#warnings = [];
    this.#listeners.clear();
    this.#audit.length = 0;
    this.#queue = Promise.resolve();
  }

  #sections(): Section[] {
    const sections = configClasses().map((cls) => this.#describe(cls));
    const byPrefix = new Map<string, Section>();
    const byKey = new Map<string, Section>();
    for (const section of sections) {
      const other = byPrefix.get(section.prefix);
      if (other !== undefined && section.prefix !== '') {
        throw new DeveloperError(
          'leyyo.core.config.duplicate-prefix',
          `Prefix ${section.prefix} is used by ${other.fqn} and ${section.fqn}`,
          { prefix: section.prefix, sections: [other.fqn, section.fqn] },
        );
      }
      byPrefix.set(section.prefix, section);
      for (const plan of section.keys) {
        const owner = byKey.get(plan.key);
        if (owner !== undefined) {
          throw new DeveloperError(
            'leyyo.core.config.duplicate-key',
            `${plan.key} is defined by ${owner.fqn} and ${section.fqn}; move it to a section of its own`,
            { key: plan.key, sections: [owner.fqn, section.fqn] },
          );
        }
        byKey.set(plan.key, section);
      }
    }
    return sections;
  }

  #describe(cls: AnyClass): Section {
    const options = configOptionsOf(cls);
    if (options === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.not-section',
        `${cls.name} is not a @Config class`,
        {
          target: cls.name,
        },
      );
    }
    const keys: KeyPlan[] = [];
    const walk = (owner: AnyClass, prefix: string, path: readonly string[]): void => {
      const defaults = new (owner as unknown as new () => Record<string, unknown>)();
      for (const field of fieldsOf(owner)) {
        const key = prefix === '' ? toSnake(field.name) : `${prefix}_${toSnake(field.name)}`;
        const nested = dtoOf(field.node);
        if (nested === undefined) {
          keys.push({
            key,
            path: [...path, field.name],
            field,
            owner,
            fallback: defaults[field.name],
          });
        } else {
          walk(nested, key, [...path, field.name]);
        }
      }
    };
    walk(cls, options.prefix, []);
    return {
      cls,
      fqn: peekFqn(cls) ?? cls.name,
      prefix: options.prefix,
      switchable: options.switchable === true,
      keys,
    };
  }

  #sectionOf(cls: AnyClass): Section {
    return this.#describe(cls);
  }

  /** Layers: sources in order, then remote values, then OTA; the last one that has the key wins. */
  #lookup(key: string): { readonly value: unknown; readonly source: string } | undefined {
    if (this.#ota.has(key)) {
      return { value: this.#ota.get(key), source: 'ota' };
    }
    for (const remote of [...this.#remoteValues].reverse()) {
      if (Object.hasOwn(remote.values, key)) {
        return { value: remote.values[key], source: remote.name };
      }
    }
    for (const source of [...this.#sources].reverse()) {
      const value = source.get(key);
      if (value !== undefined) {
        return { value, source: source.name };
      }
    }
    return this.#captured.get(key);
  }

  #sourceOf(name: string): ConfigSource | undefined {
    return this.#sources.find((s) => s.name === name);
  }

  #buildAll(sections: readonly Section[]): Map<AnyClass, Built> {
    const built = new Map<AnyClass, Built>();
    const problems: unknown[] = [];
    for (const section of sections) {
      try {
        built.set(section.cls, this.#build(section));
      } catch (e) {
        problems.push(...(e instanceof MultipleError ? e.items : [e]));
      }
    }
    if (problems.length > 0) {
      throw ConfigLoadError.of(problems, { count: problems.length });
    }
    return built;
  }

  #build(section: Section): Built {
    if (section.switchable) {
      const flag = section.prefix === '' ? undefined : this.#lookup(section.prefix)?.value;
      const text = typeof flag === 'string' ? flag.trim().toLowerCase() : flag;
      if (text === 'off') {
        return {
          instance: undefined,
          isOff: true,
          report: section.keys.map((k) => ({ key: k.key, section: section.fqn, status: 'off' })),
          clear: new Map(),
          captured: new Map(),
        };
      }
      if (text !== undefined && text !== 'on') {
        throw new ConfigValueError({ key: section.prefix, problem: 'must be on or off' });
      }
    }
    const raw: Record<string, unknown> = {};
    const report: ConfigKeyReport[] = [];
    const clear = new Map<ConfigSource, string[]>();
    const captured = new Map<string, { readonly value: unknown; readonly source: string }>();
    const problems: BaseError[] = [];
    const pathKey = new Map<string, string>();
    // Nested sections always exist, so their field defaults apply even when no key is given.
    for (const plan of section.keys) {
      let target = raw;
      for (const p of plan.path.slice(0, -1)) {
        target = (target[p] ??= {}) as Record<string, unknown>;
      }
    }
    for (const plan of section.keys) {
      pathKey.set(`$.${plan.path.join('.')}`, plan.key);
      const found = this.#lookup(plan.key);
      const given =
        typeof found?.value === 'string' && found.value.trim() === '' ? undefined : found;
      if (given === undefined) {
        report.push({
          key: plan.key,
          section: section.fqn,
          status: plan.fallback === undefined ? 'empty' : 'default',
        });
        continue;
      }
      let value: unknown;
      try {
        value = prepare(given.value, plan.field, plan.key);
      } catch (e) {
        problems.push(BaseError.cast(e));
        continue;
      }
      let target = raw;
      for (const p of plan.path.slice(0, -1)) {
        target = (target[p] ??= {}) as Record<string, unknown>;
      }
      target[plan.path[plan.path.length - 1] ?? plan.key] = value;
      const marks = fieldMarks(plan.owner, plan.field.name);
      const shouldClear =
        typeof marks.clearEnv === 'function' ? safeCheck(marks.clearEnv, value) : marks.clearEnv;
      const source = this.#sourceOf(given.source);
      if (shouldClear && source?.clear !== undefined) {
        clear.set(source, [...(clear.get(source) ?? []), plan.key]);
        captured.set(plan.key, given);
      }
      report.push({
        key: plan.key,
        section: section.fqn,
        status: shouldClear ? 'removed' : 'filled',
        source: given.source,
      });
    }
    let instance: object | undefined;
    try {
      instance = parseInput<object>(raw, section.cls);
    } catch (e) {
      const items = e instanceof ValidationError ? e.items : [BaseError.cast(e)];
      for (const item of items) {
        const path = item.params['path'];
        const key = typeof path === 'string' ? keyOfPath(path, pathKey) : section.fqn;
        problems.push(new ConfigValueError({ key, problem: item.message, section: section.fqn }));
      }
    }
    if (problems.length > 0 || instance === undefined) {
      throw MultipleError.of(problems);
    }
    return { instance: deepFreeze(instance), isOff: false, report, clear, captured };
  }

  #commit(built: ReadonlyMap<AnyClass, Built>): void {
    const report: ConfigKeyReport[] = this.#report.filter((r) =>
      [...built.values()].every((b) => !b.report.some((x) => x.key === r.key)),
    );
    for (const [cls, b] of built) {
      if (b.instance === undefined) {
        this.#instances.delete(cls);
        this.#off.add(cls);
      } else {
        this.#instances.set(cls, b.instance);
        this.#off.delete(cls);
      }
      report.push(...b.report);
    }
    this.#report = report;
  }

  #loadLate(section: Section): object | undefined {
    if (!this.#isLoaded) {
      throw new DeveloperError(
        'leyyo.core.config.not-loaded',
        `Config is read before it is loaded (${section.fqn}); load runs at the config stage`,
        { section: section.fqn },
      );
    }
    const b = this.#build(section);
    this.#commit(new Map([[section.cls, b]]));
    return b.instance;
  }

  #unknownKeys(sections: readonly Section[]): string[] {
    const known = new Set(sections.flatMap((s) => [s.prefix, ...s.keys.map((k) => k.key)]));
    const prefixes = sections.filter((s) => s.prefix !== '').map((s) => `${s.prefix}_`);
    const warnings: string[] = [];
    for (const source of this.#sources) {
      for (const key of source.keys()) {
        if (!known.has(key) && prefixes.some((p) => key.startsWith(p))) {
          warnings.push(`${key} (${source.name}) matches no config field`);
        }
      }
    }
    return warnings;
  }

  async #applyOta(
    changes: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
    options: OtaOptions,
  ): Promise<void> {
    // Every section is checked and built before anything changes: one refused field or invalid
    // value and no section changes, and nothing is left behind for later rebuilds.
    const previousOta = new Map(this.#ota);
    const staged: {
      readonly section: Section;
      readonly fields: readonly string[];
      readonly previous: Record<string, unknown>;
      readonly built: Built;
    }[] = [];
    let fqn = '';
    // A broken setup (two sections with one prefix) is not a problem of the OTA data.
    const sections = this.#sections();
    try {
      const pending: { section: Section; fields: string[]; previous: Record<string, unknown> }[] =
        [];
      for (const [name, fields] of Object.entries(changes)) {
        fqn = name;
        const section = sections.find((s) => s.fqn === name);
        if (section === undefined) {
          throw new OtaRejectedError({ section: name, reason: 'unknown section' });
        }
        const previous = this.get(section.cls as ConfigClass) as Record<string, unknown>;
        for (const [field, value] of Object.entries(fields)) {
          const plan = section.keys.find((k) => k.path.length === 1 && k.path[0] === field);
          if (plan === undefined) {
            throw new OtaRejectedError({ section: name, reason: `unknown field ${field}` });
          }
          const marks = fieldMarks(plan.owner, field);
          if (!marks.isOta && !(marks.isSecret && options.isRotation === true)) {
            throw new OtaRejectedError({
              section: name,
              reason: `${field} cannot change at run time`,
            });
          }
          this.#ota.set(plan.key, value);
        }
        pending.push({ section, fields: Object.keys(fields), previous });
      }
      for (const p of pending) {
        fqn = p.section.fqn;
        staged.push({ ...p, built: this.#build(p.section) });
      }
    } catch (e) {
      this.#restoreOta(previousOta);
      throw e instanceof OtaRejectedError || e instanceof DeveloperError
        ? e
        : OtaRejectedError.from(e, { section: fqn, reason: 'invalid value' });
    }
    this.#commit(new Map(staged.map((s) => [s.section.cls, s.built])));
    const applied = staged.flatMap((s) => {
      const next = s.built.instance as Record<string, unknown>;
      const diff = Object.fromEntries(
        s.fields
          .filter((name) => !Object.is(s.previous[name], next[name]))
          .map((name) => {
            const isSecret = fieldMarks(s.section.cls, name).isSecret;
            return [
              name,
              { from: isSecret ? '***' : s.previous[name], to: isSecret ? '***' : next[name] },
            ];
          }),
      );
      return Object.keys(diff).length === 0 ? [] : [{ ...s, next, diff }];
    });
    const audit = (outcome: ConfigAuditEntry['outcome']): void => {
      for (const a of applied) {
        this.#audit.push({
          at: new Date(),
          actor: options.actor,
          reason: options.reason,
          section: a.section.fqn,
          changes: a.diff,
          outcome,
          correlationId: callScope()?.correlationId,
        });
        const fields = {
          section: a.section.fqn,
          actor: options.actor,
          reason: options.reason,
          changes: a.diff,
        };
        if (outcome === 'applied') {
          logger.named('leyyo.core.Config').info('config changed', fields);
        } else {
          logger.named('leyyo.core.Config').warn('config change rolled back', fields);
        }
      }
    };
    const notified: (() => Promise<void>)[] = [];
    try {
      for (const a of applied) {
        fqn = a.section.fqn;
        for (const call of this.#calls(a.section.cls, Object.keys(a.diff), options)) {
          await call(a.next, a.previous);
          notified.push(() => call(a.previous, a.next));
        }
      }
    } catch (e) {
      this.#restoreOta(previousOta);
      this.#commit(new Map(staged.map((s) => [s.section.cls, this.#build(s.section)])));
      for (const undo of notified.reverse()) {
        await undo().catch(() => undefined);
      }
      audit('rolled-back');
      throw OtaRolledBackError.from(e, { section: fqn });
    }
    audit('applied');
  }

  #restoreOta(previous: ReadonlyMap<string, unknown>): void {
    this.#ota.clear();
    for (const [k, v] of previous) {
      this.#ota.set(k, v);
    }
  }

  /** Hook methods first (container order), then listeners in the order they were added. */
  #calls(
    cls: AnyClass,
    changed: readonly string[],
    options: OtaOptions,
  ): ((next: Record<string, unknown>, previous: Record<string, unknown>) => Promise<void>)[] {
    const container = options.container ?? globalContainer;
    const hooks = container.order(container.classesBy(onConfigChangeDefinition)).flatMap((host) =>
      changeHooksOf(host)
        .filter((h) => resolveForward(resolveKey(h.section) as AnyClass) === cls)
        .map((h) => async (next: Record<string, unknown>, previous: Record<string, unknown>) => {
          const instance = container.get(host) as Record<string, unknown>;
          await (instance[h.member] as ConfigListener).call(instance, next, previous);
        }),
    );
    const listeners = (this.#listeners.get(cls) ?? [])
      .filter((l) => l.field === undefined || changed.includes(l.field))
      .map((l) => async (next: Record<string, unknown>, previous: Record<string, unknown>) => {
        await (l.field === undefined
          ? l.fn(next, previous)
          : l.fn(next[l.field], previous[l.field]));
      });
    return [...hooks, ...listeners];
  }
}

/** The key of a path, or of its nearest parent plus the rest: `$.limits.read` → `DB_LIMITS.read`. */
function keyOfPath(path: string, pathKey: ReadonlyMap<string, string>): string {
  for (
    let p = path;
    p.length > 1;
    p = p.slice(0, Math.max(p.lastIndexOf('.'), p.lastIndexOf('[')))
  ) {
    const key = pathKey.get(p);
    if (key !== undefined) {
      return `${key}${path.slice(p.length)}`;
    }
  }
  return path;
}

function safeCheck(check: ClearEnvCheck, value: unknown): boolean {
  try {
    return check(value);
  } catch {
    return false;
  }
}

function deepFreeze<T extends object>(value: T): T {
  for (const item of Object.values(value)) {
    if (typeof item === 'object' && item !== null && !Object.isFrozen(item)) {
      deepFreeze(item as object);
    }
  }
  return Object.freeze(value);
}

const CONFIG_KEY = Symbol.for('leyyo.core.config');

/** The config of the process; a second copy of the same version of the package shares it. */
export const config: ConfigEngine = ((globalThis as Record<symbol, ConfigEngine | undefined>)[
  CONFIG_KEY
] ??= new ConfigEngine());

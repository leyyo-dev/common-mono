import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { configCommits } from './commit-signal.ts';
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
  keyOfName,
  onConfigChangeDefinition,
  type ClearEnvCheck,
  type ConfigClass,
  type ConfigKeyCase,
  type ConfigKeyOptions,
  type ConfigRef,
} from './decorators.ts';

/**
 * A synchronous source of raw config values by key, e.g. the environment or files. Keys are
 * environment keys (`DB_HOST`) or keys of a section's path (`mrp.work-orders.timeout`, what
 * `{ "mrp.work-orders": { "timeout": 34 } }` gives). Sources given later win.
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

/** An asynchronous source (a config server, Vault, a parameter store), loaded at bootstrap. */
export interface RemoteConfigSource {
  readonly name: string;
  /**
   * Values by section path and key, as a config server sends them:
   * `{ "mrp.work-orders": { "timeout": 34 } }`. A flat value (`{ "DB_PASSWORD": "..." }`) is an
   * environment key.
   */
  load(): Promise<Readonly<Record<string, unknown>>>;
}

/**
 * Flattens values by section path and key into keys: `{ "mrp.work-orders": { "timeout": 34 } }`
 * gives `mrp.work-orders.timeout`; a value that is not an object keeps its key.
 */
export function flattenConfig(values: Readonly<Record<string, unknown>>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [root, value] of Object.entries(values)) {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      for (const [key, item] of Object.entries(value)) {
        out.set(`${root}.${key}`, item);
      }
    } else {
      out.set(root, value);
    }
  }
  return out;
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
  /** The `@Alias` key that gave the value, when the key itself was not set. */
  readonly alias?: string;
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
  message: 'Config could not be loaded',
  fqn: 'leyyo.core.ConfigLoadError',
  // A configuration mistake: the deployment has to be fixed.
  group: 'developer',
})
export class ConfigLoadError extends MultipleError {}

/** One key has a value that does not fit. Its value is never shown: it may be a secret. */
@ErrorDef({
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
  /** `@Alias` keys, read in order when the key is not set. */
  readonly aliases: readonly string[];
  readonly isSecret: boolean;
}

/** A field of a section with a `@ConfigKey`: read under the section's path, changed by OTA. */
interface KeyField {
  /** The field of the section (its own, not a nested one). */
  readonly field: string;
  /** The key below the section's path. */
  readonly key: string;
  /** `<path>.<key>`, e.g. `mrp.work-orders.timeout`. */
  readonly pathKey: string;
  readonly options: ConfigKeyOptions;
}

interface Section {
  readonly cls: AnyClass;
  readonly fqn: string;
  readonly prefix: string;
  readonly path: string | undefined;
  readonly switchable: boolean;
  /** Skipped by `load`; built when it is first read. */
  readonly onDemand: boolean;
  readonly keys: readonly KeyPlan[];
  readonly keyFields: readonly KeyField[];
}

/** A value found by a lookup, with the rank of its layer (higher wins). */
interface Found {
  readonly value: unknown;
  readonly source: string;
  readonly rank: number;
}

/** Ranks of the layers: sources in order, then remote sources, then OTA. */
const REMOTE_RANK = 1_000;
const OTA_RANK = 2_000;

interface Built {
  readonly instance: object | undefined;
  readonly isOff: boolean;
  readonly report: readonly ConfigKeyReport[];
  readonly clear: ReadonlyMap<ConfigSource, string[]>;
  /** Values of the cleared keys, kept so later rebuilds (OTA, remote) still have them. */
  readonly captured: ReadonlyMap<string, { readonly value: unknown; readonly source: string }>;
  /** Names only, never values: a key and its alias that both have a value, and differ. */
  readonly warnings: readonly string[];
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
    throw new ConfigValueError({
      key,
      problem: 'leading zeros are not allowed',
      hint: 'A number with a leading zero is ambiguous (octal or a typo), so config numbers never have one.',
      fix: `Write ${key} without leading zeros; group digits with _ if needed (1_000).`,
    });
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
          throw new ConfigValueError({
            key,
            problem: 'an item is not key=value',
            hint: 'A map is read from text as key=value items separated by ;.',
            fix: `Write ${key} as a=1;b=2, each item with a key before its =.`,
          });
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
  private _sources: readonly ConfigSource[] = [];
  private _remotes: readonly RemoteConfigSource[] = [];
  private _remoteValues: readonly {
    readonly name: string;
    readonly values: ReadonlyMap<string, unknown>;
  }[] = [];
  private _keyCase: ConfigKeyCase = 'as-is';
  private readonly _ota = new Map<string, unknown>();
  /** Values of keys removed from their source after a load. */
  private readonly _captured = new Map<
    string,
    { readonly value: unknown; readonly source: string }
  >();
  private readonly _instances = new Map<AnyClass, object>();
  private readonly _off = new Set<AnyClass>();
  private _report: ConfigKeyReport[] = [];
  private _isLoaded = false;
  private _warnings: readonly string[] = [];
  private readonly _listeners = new Map<
    AnyClass,
    { field: string | undefined; fn: ConfigListener }[]
  >();
  private readonly _audit: ConfigAuditEntry[] = [];
  private _queue: Promise<unknown> = Promise.resolve();

  /** Settings for every section: `keyCase` of `@ConfigKey()` without a name. */
  configure(settings: { readonly keyCase?: ConfigKeyCase }): this {
    if (settings.keyCase !== undefined) {
      this._keyCase = settings.keyCase;
    }
    return this;
  }

  /** Sets the sources used by `load` when it gets none; later sources win. */
  useSources(...sources: ConfigSource[]): this {
    this._sources = sources;
    return this;
  }

  /** Whether sources were set (the environment and files by default). */
  get hasSources(): boolean {
    return this._sources.length > 0;
  }

  /** Adds an asynchronous source, loaded by `loadRemote` at bootstrap. */
  useRemote(source: RemoteConfigSource): this {
    this._remotes = [...this._remotes, source];
    return this;
  }

  /** Whether `load` has run. */
  get isLoaded(): boolean {
    return this._isLoaded;
  }

  /**
   * Loads every section from the sources, all or nothing. Returns warnings: keys with a
   * section's prefix that no field reads (likely typos), names only.
   * @throws {ConfigLoadError} with one error per problem.
   * @throws {DeveloperError} `leyyo.core.config.duplicate-prefix`, `leyyo.core.config.duplicate-key`.
   */
  load(options: { readonly sources?: readonly ConfigSource[] } = {}): readonly string[] {
    if (options.sources !== undefined) {
      this._sources = options.sources;
    }
    const sections = this._sections();
    const built = this._buildAll(sections.filter((s) => this._isActive(s)));
    this._commit(built);
    this._clear(built.values());
    this._isLoaded = true;
    this._warnings = [
      ...[...built.values()].flatMap((b) => b.warnings),
      ...this._unknownKeys(sections),
    ];
    return this._warnings;
  }

  /** Warnings of the last `load`: keys with a section's prefix that no field reads. */
  get warnings(): readonly string[] {
    return this._warnings;
  }

  /**
   * Loads the remote sources and rebuilds every section with their values, all or nothing.
   * @throws {ConfigLoadError} when a remote source or a value fails.
   */
  async loadRemote(): Promise<void> {
    if (this._remotes.length === 0) {
      return;
    }
    const results = await Promise.allSettled(
      this._remotes.map(async (r) => ({ name: r.name, values: flattenConfig(await r.load()) })),
    );
    const failed = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    if (failed.length > 0) {
      throw ConfigLoadError.of(failed, 'Remote config could not be loaded');
    }
    const previous = this._remoteValues;
    this._remoteValues = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    try {
      this._commit(this._buildAll(this._sections().filter((s) => this._isActive(s))));
    } catch (e) {
      this._remoteValues = previous;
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
    const loaded = this._instances.get(target);
    if (loaded !== undefined) {
      return loaded as T;
    }
    const section = this._sectionOf(target);
    const instance = this._loadLate(section);
    if (instance === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.off',
        `Config section ${section.fqn} is switched off (${section.prefix}=off)`,
        {
          section: section.fqn,
          hint: 'A section switched off is never read, so it has no values to return.',
          fix: `Check config.isEnabled(...) before config.get(...) for ${section.fqn}, or unset ${section.prefix} (or set ${section.prefix}=on).`,
        },
      );
    }
    return instance as T;
  }

  /**
   * The section class a reference names: the class with that FQN, the class itself, or the class
   * an arrow returns. Reads no value, so it works before the load.
   * @throws {DeveloperError} `leyyo.core.config.unknown-ref` when the reference is no section.
   */
  classOf<T>(ref: ConfigRef<T>): ConfigClass<T> {
    let found: AnyClass | undefined;
    if (typeof ref === 'string') {
      found = configClasses().find((cls) => peekFqn(cls) === ref);
    } else if (configOptionsOf(ref as AnyClass) !== undefined) {
      found = ref as AnyClass;
    } else {
      const returned: unknown = (ref as () => unknown)();
      found =
        typeof returned === 'function' && configOptionsOf(returned as AnyClass) !== undefined
          ? (returned as AnyClass)
          : undefined;
    }
    if (found === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.unknown-ref',
        typeof ref === 'string'
          ? `No config section has the FQN ${ref}`
          : 'The reference gives no @Config class',
        {
          ...(typeof ref === 'string' ? { ref } : {}),
          hint: 'A config reference is the FQN of a @Config class, the class itself, or an arrow that returns it.',
          fix:
            typeof ref === 'string'
              ? `Check the FQN ${ref} against @Config(FQN.of(...)) of the section, and that its module is imported.`
              : 'Pass a class marked with @Config, or () => TheConfig for an import cycle.',
        },
      );
    }
    return found as unknown as ConfigClass<T>;
  }

  /** Whether a section is on (not switched off). */
  isEnabled(cls: AnyClass): boolean {
    const section = this._sectionOf(resolveForward(cls));
    if (!this._instances.has(section.cls) && !this._off.has(section.cls)) {
      this._loadLate(section);
    }
    return !this._off.has(section.cls);
  }

  /** Where every key's value came from; never values, safe to log. */
  report(): readonly ConfigKeyReport[] {
    return this._report;
  }

  /** The OTA changes made so far, oldest first. */
  get audit(): readonly ConfigAuditEntry[] {
    return this._audit;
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
    this._listeners.set(target, [...(this._listeners.get(target) ?? []), entry]);
    return () => {
      this._listeners.set(
        target,
        (this._listeners.get(target) ?? []).filter((l) => l !== entry),
      );
    };
  }

  /** Changes while running (see `ota.apply`). */
  readonly ota = {
    /**
     * Applies a change in the config server's shape, by section path and key:
     * `config.ota.apply({ 'mrp.work-orders': { timeout: 40 } }, { actor })`. Validate every
     * section (only `@ConfigKey` fields without `ota: false`; secrets only in a rotation; each
     * field's `otaTransform`, then types and validators; one problem and nothing changes) → swap
     * the sections → notify `@OnConfigChange` methods and listeners; a failing listener rolls it
     * back and notifies again with the old values. One change at a time; each runs in an `ota`
     * context and leaves an audit entry.
     * @throws {OtaRejectedError} 422 when the data of the change is wrong; nothing changed.
     * @throws {OtaRolledBackError} when a listener failed and the change was rolled back.
     */
    apply: (
      changes: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
      options: OtaOptions,
    ): Promise<void> => {
      const next = this._queue.then(() =>
        runInScope('ota', () => this._applyOta(changes, options)),
      );
      this._queue = next.catch(() => undefined);
      return next;
    },
  };

  /** Sets a section's values in a test, bypassing sources and rules. Only for tests. */
  $testSet<T>(cls: ConfigClass<T>, values: Partial<T>): void {
    const instance = Object.assign(new cls() as object, values);
    this._instances.set(resolveForward(cls as AnyClass), Object.freeze(instance));
    this._off.delete(resolveForward(cls as AnyClass));
  }

  /** Forgets every value, source, listener and audit entry. Only for tests. */
  $testReset(): void {
    this._sources = [];
    this._remotes = [];
    this._remoteValues = [];
    this._keyCase = 'as-is';
    this._ota.clear();
    this._captured.clear();
    this._instances.clear();
    this._off.clear();
    this._report = [];
    this._isLoaded = false;
    this._warnings = [];
    this._listeners.clear();
    this._audit.length = 0;
    this._queue = Promise.resolve();
    configCommits.fire();
  }

  /** Whether a load builds the section: always, or once it was read when it is on demand. */
  private _isActive(section: Section): boolean {
    return !section.onDemand || this._instances.has(section.cls) || this._off.has(section.cls);
  }

  /** Removes the cleared keys from their sources and keeps their values inside the engine. */
  private _clear(built: Iterable<Built>): void {
    for (const b of built) {
      for (const [key, found] of b.captured) {
        this._captured.set(key, found);
      }
      for (const [source, keys] of b.clear) {
        source.clear?.(keys);
      }
    }
  }

  private _sections(): Section[] {
    const sections = configClasses().map((cls) => this._describe(cls));
    const byPrefix = new Map<string, Section>();
    const byKey = new Map<string, Section>();
    const secretKeys = new Map<string, Section>();
    const byPath = new Map<string, Section>();
    for (const section of sections) {
      const samePath = section.path === undefined ? undefined : byPath.get(section.path);
      if (samePath !== undefined && section.path !== undefined) {
        throw new DeveloperError(
          'leyyo.core.config.duplicate-path',
          `Config path ${section.path} is used by ${samePath.fqn} and ${section.fqn}`,
          {
            path: section.path,
            sections: [samePath.fqn, section.fqn],
            hint: 'The path is the root key of a section in a config server and in JSON files; two sections would read the same values.',
            fix: `Give ${section.fqn} or ${samePath.fqn} a path of its own in @Config({ path: ... }).`,
          },
        );
      }
      if (section.path !== undefined) {
        byPath.set(section.path, section);
      }
      const other = byPrefix.get(section.prefix);
      if (other !== undefined && section.prefix !== '') {
        throw new DeveloperError(
          'leyyo.core.config.duplicate-prefix',
          `Prefix ${section.prefix} is used by ${other.fqn} and ${section.fqn}`,
          {
            prefix: section.prefix,
            sections: [other.fqn, section.fqn],
            hint: 'The prefix starts every environment key of a section; two sections with one prefix would share their keys.',
            fix: `Give ${section.fqn} or ${other.fqn} a prefix of its own, or use forkConfig(...) for a second copy of a section.`,
          },
        );
      }
      byPrefix.set(section.prefix, section);
      for (const plan of section.keys) {
        const owner = byKey.get(plan.key);
        if (owner !== undefined) {
          throw new DeveloperError(
            'leyyo.core.config.duplicate-key',
            `${plan.key} is defined by ${owner.fqn} and ${section.fqn}; move it to a section of its own`,
            {
              key: plan.key,
              sections: [owner.fqn, section.fqn],
              hint: 'Every environment key belongs to one section, so its value has one type and one owner.',
              fix: `Rename the field in ${owner.fqn} or ${section.fqn}, or move ${plan.key} to a section of its own; another section may read it through @Alias('${plan.key}').`,
            },
          );
        }
        byKey.set(plan.key, section);
        if (plan.isSecret) {
          secretKeys.set(plan.key, section);
        }
      }
    }
    // Secrets never move through aliases: no alias names the key of a secret field.
    for (const section of sections) {
      for (const plan of section.keys) {
        const alias = plan.aliases.find((a) => secretKeys.has(a));
        const owner = alias === undefined ? undefined : secretKeys.get(alias);
        if (alias !== undefined && owner !== undefined) {
          throw new DeveloperError(
            'leyyo.core.config.alias-to-secret',
            `${plan.key} of ${section.fqn} has the alias ${alias}, the key of a secret of ${owner.fqn}`,
            {
              key: plan.key,
              alias,
              sections: [section.fqn, owner.fqn],
              hint: 'Secrets never move through aliases, so no field reads the key of a secret field.',
              fix: `Remove ${alias} from the @Alias of ${plan.key} in ${section.fqn}; read the secret from ${owner.fqn} instead.`,
            },
          );
        }
      }
    }
    return sections;
  }

  private _describe(cls: AnyClass): Section {
    const options = configOptionsOf(cls);
    if (options === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.not-section',
        `${cls.name} is not a @Config class`,
        {
          target: cls.name,
          hint: 'The config reads only classes marked with @Config; settings are read with settings.get(...).',
          fix: `Mark ${cls.name} with @Config(FQN.of('${cls.name}'), { prefix: '...' }), or read a @Settings class with settings.get(${cls.name}).`,
        },
      );
    }
    const keys: KeyPlan[] = [];
    const walk = (
      owner: AnyClass,
      prefix: string,
      fallback: string | undefined,
      path: readonly string[],
    ): void => {
      const defaults = new (owner as unknown as new () => Record<string, unknown>)();
      for (const field of fieldsOf(owner)) {
        const key = prefix === '' ? toSnake(field.name) : `${prefix}_${toSnake(field.name)}`;
        const fallbackKey =
          fallback === undefined ? undefined : `${fallback}_${toSnake(field.name)}`;
        const nested = dtoOf(field.node);
        if (nested === undefined) {
          const marks = fieldMarks(owner, field.name);
          if (marks.isSecret && marks.aliases.length > 0) {
            throw new DeveloperError(
              'leyyo.core.config.secret-alias',
              `${key} is a secret and cannot have aliases (${marks.aliases.join(', ')})`,
              {
                key,
                aliases: marks.aliases,
                hint: 'A secret is read only from its own key, so it never comes from a key shared with other fields.',
                fix: `Remove @Alias from the field of ${key}, or remove @Secret if the value is not a secret.`,
              },
            );
          }
          keys.push({
            key,
            path: [...path, field.name],
            field,
            owner,
            fallback: defaults[field.name],
            // The fallback prefix comes last and never reaches a secret.
            aliases:
              fallbackKey === undefined || marks.isSecret || marks.aliases.includes(fallbackKey)
                ? marks.aliases
                : [...marks.aliases, fallbackKey],
            isSecret: marks.isSecret,
          });
        } else {
          walk(nested, key, fallbackKey, [...path, field.name]);
        }
      }
    };
    walk(cls, options.prefix, options.fallback, []);
    const fqn = peekFqn(cls) ?? cls.name;
    const keyCase = options.keyCase ?? this._keyCase;
    const keyFields: KeyField[] = [];
    for (const field of fieldsOf(cls)) {
      const marked = fieldMarks(cls, field.name).configKey;
      if (marked === undefined) {
        continue;
      }
      if (options.path === undefined) {
        throw new DeveloperError(
          'leyyo.core.config.no-path',
          `${fqn}.${field.name} has @ConfigKey, but the section has no path; give @Config a path`,
          {
            section: fqn,
            field: field.name,
            hint: '@ConfigKey reads the field under the section path in a config server and JSON files; without a path it has no place.',
            fix: `Give the section a path: @Config(FQN.of(...), { prefix: '...', path: 'my-area.my-section' }), or remove @ConfigKey from ${field.name}.`,
          },
        );
      }
      const key = marked.name ?? keyOfName(field.name, keyCase);
      const other = keyFields.find((k) => k.key === key);
      if (other !== undefined) {
        throw new DeveloperError(
          'leyyo.core.config.duplicate-config-key',
          `${fqn}.${other.field} and ${fqn}.${field.name} have the same config key ${key}`,
          {
            section: fqn,
            key,
            fields: [other.field, field.name],
            hint: 'A config key names one field below the section path; two fields would take the same value.',
            fix: `Give one of them its own name: @ConfigKey('other-name') on ${field.name}.`,
          },
        );
      }
      keyFields.push({
        field: field.name,
        key,
        pathKey: `${options.path}.${key}`,
        options: marked,
      });
    }
    return {
      cls,
      fqn,
      prefix: options.prefix,
      path: options.path,
      switchable: options.switchable === true,
      onDemand: options.onDemand === true,
      keys,
      keyFields,
    };
  }

  private _sectionOf(cls: AnyClass): Section {
    return this._describe(cls);
  }

  /**
   * Layers: sources in order, then remote values, then OTA; the last one that has the key wins.
   * Environment keys and path keys never look alike, so both live in the same layers.
   */
  private _lookup(key: string): Found | undefined {
    if (this._ota.has(key)) {
      return { value: this._ota.get(key), source: 'ota', rank: OTA_RANK };
    }
    for (let index = this._remoteValues.length - 1; index >= 0; index -= 1) {
      const remote = this._remoteValues[index];
      if (remote?.values.has(key) === true) {
        return { value: remote.values.get(key), source: remote.name, rank: REMOTE_RANK + index };
      }
    }
    for (let index = this._sources.length - 1; index >= 0; index -= 1) {
      const source = this._sources[index];
      const value = source?.get(key);
      if (source !== undefined && value !== undefined) {
        return { value, source: source.name, rank: index };
      }
    }
    const captured = this._captured.get(key);
    return captured === undefined ? undefined : { ...captured, rank: -1 };
  }

  private _sourceOf(name: string): ConfigSource | undefined {
    return this._sources.find((s) => s.name === name);
  }

  private _buildAll(sections: readonly Section[]): Map<AnyClass, Built> {
    const built = new Map<AnyClass, Built>();
    const problems: unknown[] = [];
    for (const section of sections) {
      try {
        built.set(section.cls, this._build(section));
      } catch (e) {
        problems.push(...(e instanceof MultipleError ? e.items : [e]));
      }
    }
    if (problems.length > 0) {
      // Keys and problems only: a value may be a secret.
      const lines = problems.map((p) => {
        const error = BaseError.cast(p);
        const key = error.params['key'];
        const problem = error.params['problem'];
        return typeof key === 'string'
          ? `${key}: ${typeof problem === 'string' ? problem : error.message}`
          : error.message;
      });
      throw ConfigLoadError.of(problems, {
        count: problems.length,
        hint: 'The config is checked as a whole at start; every key that does not fit is listed, so one run shows them all.',
        fix: `Correct these keys (environment, .env or the config files), or unset them for their defaults:\n${lines.join('\n')}`,
      });
    }
    return built;
  }

  private _build(section: Section): Built {
    if (section.switchable) {
      const flag = section.prefix === '' ? undefined : this._lookup(section.prefix)?.value;
      const text = typeof flag === 'string' ? flag.trim().toLowerCase() : flag;
      if (text === 'off') {
        return {
          instance: undefined,
          isOff: true,
          report: section.keys.map((k) => ({ key: k.key, section: section.fqn, status: 'off' })),
          clear: new Map(),
          captured: new Map(),
          warnings: [],
        };
      }
      if (text !== undefined && text !== 'on') {
        throw new ConfigValueError({
          key: section.prefix,
          problem: 'must be on or off',
          hint: `${section.prefix} switches the whole section; it takes only on or off.`,
          fix: `Set ${section.prefix}=on or ${section.prefix}=off, or unset it (on).`,
        });
      }
    }
    const raw: Record<string, unknown> = {};
    const report: ConfigKeyReport[] = [];
    const clear = new Map<ConfigSource, string[]>();
    const captured = new Map<string, { readonly value: unknown; readonly source: string }>();
    const problems: BaseError[] = [];
    const warnings: string[] = [];
    const pathKey = new Map<string, string>();
    // Nested sections always exist, so their field defaults apply even when no key is given.
    for (const plan of section.keys) {
      let target = raw;
      for (const p of plan.path.slice(0, -1)) {
        target = (target[p] ??= {}) as Record<string, unknown>;
      }
    }
    // A field's value under the section's path wins over its environment keys when its layer is
    // higher (a config server over the environment, the environment over the files).
    const fromPath = new Map<string, Found>();
    for (const keyField of section.keyFields) {
      const found = this._lookup(keyField.pathKey);
      if (found === undefined || (typeof found.value === 'string' && found.value.trim() === '')) {
        continue;
      }
      const ranks = section.keys
        .filter((k) => k.path[0] === keyField.field)
        .map((k) => this._lookupPlan(k).found?.rank ?? -2);
      if (found.rank > Math.max(-2, ...ranks)) {
        fromPath.set(keyField.field, found);
      }
    }
    for (const [field, found] of fromPath) {
      const keyField = section.keyFields.find((k) => k.field === field);
      const plan = section.keys.find((k) => k.path.length === 1 && k.path[0] === field);
      const pathKeyOfField = keyField?.pathKey ?? field;
      pathKey.set(`$.${field}`, pathKeyOfField);
      try {
        raw[field] =
          plan === undefined ? found.value : prepare(found.value, plan.field, pathKeyOfField);
      } catch (e) {
        problems.push(BaseError.cast(e));
        continue;
      }
      report.push({
        key: pathKeyOfField,
        section: section.fqn,
        status: 'filled',
        source: found.source,
      });
    }
    for (const plan of section.keys) {
      if (plan.path[0] !== undefined && fromPath.has(plan.path[0])) {
        continue;
      }
      pathKey.set(`$.${plan.path.join('.')}`, plan.key);
      const { found: given, alias, shadowed } = this._lookupPlan(plan);
      if (shadowed !== undefined) {
        warnings.push(`${plan.key} and its alias ${shadowed} differ; ${plan.key} is used`);
      }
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
      const source = this._sourceOf(given.source);
      // The key that gave the value is cleared; an alias shared by other fields keeps its value
      // inside the engine, so they still find it.
      const usedKey = alias ?? plan.key;
      if (shouldClear && source?.clear !== undefined) {
        clear.set(source, [...(clear.get(source) ?? []), usedKey]);
        captured.set(usedKey, given);
      }
      report.push({
        key: plan.key,
        section: section.fqn,
        status: shouldClear ? 'removed' : 'filled',
        source: given.source,
        ...(alias === undefined ? {} : { alias }),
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
        const expected = item.params['expected'];
        problems.push(
          new ConfigValueError({
            key,
            problem: item.message,
            section: section.fqn,
            hint: 'Config values are read as text (environment, files) and cast to the type of their field once, at start.',
            fix:
              typeof expected === 'string'
                ? `Set ${key} to a value of ${expected}, or leave it unset for the field's default.`
                : `Correct ${key}, or leave it unset for the field's default.`,
          }),
        );
      }
    }
    if (problems.length > 0 || instance === undefined) {
      throw MultipleError.of(problems);
    }
    return { instance: deepFreeze(instance), isOff: false, report, clear, captured, warnings };
  }

  /**
   * The value of a field's key; when the key has none (or a blank one), the first of its aliases
   * that has one. `shadowed` names an alias whose value differs from the key's own.
   */
  private _lookupPlan(plan: KeyPlan): {
    readonly found: Found | undefined;
    readonly alias: string | undefined;
    readonly shadowed: string | undefined;
  } {
    const given = (key: string): Found | undefined => {
      const found = this._lookup(key);
      return typeof found?.value === 'string' && found.value.trim() === '' ? undefined : found;
    };
    const own = given(plan.key);
    if (own !== undefined) {
      const shadowed = plan.aliases.find((a) => {
        const other = given(a);
        return other !== undefined && !Object.is(other.value, own.value);
      });
      return { found: own, alias: undefined, shadowed };
    }
    for (const alias of plan.aliases) {
      const found = given(alias);
      if (found !== undefined) {
        return { found, alias, shadowed: undefined };
      }
    }
    return { found: undefined, alias: undefined, shadowed: undefined };
  }

  private _commit(built: ReadonlyMap<AnyClass, Built>): void {
    const report: ConfigKeyReport[] = this._report.filter((r) =>
      [...built.values()].every((b) => !b.report.some((x) => x.key === r.key)),
    );
    for (const [cls, b] of built) {
      if (b.instance === undefined) {
        this._instances.delete(cls);
        this._off.add(cls);
      } else {
        this._instances.set(cls, b.instance);
        this._off.delete(cls);
      }
      report.push(...b.report);
    }
    this._report = report;
    configCommits.fire();
  }

  private _loadLate(section: Section): object | undefined {
    if (!this._isLoaded) {
      throw new DeveloperError(
        'leyyo.core.config.not-loaded',
        `Config is read before it is loaded (${section.fqn}); load runs at the config stage`,
        {
          section: section.fqn,
          hint: 'The lifecycle loads the config at its config stage; values read earlier (e.g. at import) do not exist yet.',
          fix: `Read ${section.fqn} with config.get(...) after the config stage, e.g. in an @OnBootstrap hook or a handler, never at module load.`,
        },
      );
    }
    const b = this._buildAll([section]).get(section.cls);
    if (b === undefined) {
      throw new DeveloperError('leyyo.core.config.not-built', `${section.fqn} was not built`, {
        section: section.fqn,
        hint: 'A section that loads without problems is always built; an application cannot reach this.',
        fix: 'This is a bug of leyyo; report it with the stack.',
      });
    }
    this._commit(new Map([[section.cls, b]]));
    this._clear([b]);
    if (b.warnings.length > 0) {
      // The lifecycle logs the warnings of the load once; a later section logs its own.
      this._warnings = [...this._warnings, ...b.warnings];
      for (const warning of b.warnings) {
        logger.named('leyyo.core.Config').warn(warning, { section: section.fqn });
      }
    }
    return b.instance;
  }

  private _unknownKeys(sections: readonly Section[]): string[] {
    const known = new Set(
      sections.flatMap((s) => [
        s.prefix,
        ...s.keys.flatMap((k) => [k.key, ...k.aliases]),
        ...s.keyFields.map((k) => k.pathKey),
      ]),
    );
    const prefixes = [
      ...sections.filter((s) => s.prefix !== '').map((s) => `${s.prefix}_`),
      ...sections.flatMap((s) => (s.path === undefined ? [] : [`${s.path}.`])),
    ];
    const warnings: string[] = [];
    for (const source of this._sources) {
      for (const key of source.keys()) {
        if (!known.has(key) && prefixes.some((p) => key.startsWith(p))) {
          warnings.push(`${key} (${source.name}) matches no config field`);
        }
      }
    }
    return warnings;
  }

  private async _applyOta(
    changes: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
    options: OtaOptions,
  ): Promise<void> {
    // Every section is checked and built before anything changes: one refused field or invalid
    // value and no section changes, and nothing is left behind for later rebuilds.
    const previousOta = new Map(this._ota);
    const staged: {
      readonly section: Section;
      readonly fields: readonly string[];
      readonly previous: Record<string, unknown>;
      readonly built: Built;
    }[] = [];
    let fqn = '';
    // A broken setup (two sections with one prefix) is not a problem of the OTA data.
    const sections = this._sections();
    try {
      const pending: { section: Section; fields: string[]; previous: Record<string, unknown> }[] =
        [];
      for (const [path, keys] of Object.entries(changes)) {
        fqn = path;
        const section = sections.find((s) => s.path === path);
        if (section === undefined) {
          throw new OtaRejectedError({ section: path, reason: 'unknown section' });
        }
        const previous = this.get(section.cls as ConfigClass) as Record<string, unknown>;
        const fields: string[] = [];
        for (const [key, value] of Object.entries(keys)) {
          const keyField = section.keyFields.find((k) => k.key === key);
          if (keyField === undefined) {
            throw new OtaRejectedError({ section: path, reason: `unknown key ${key}` });
          }
          const isSecret = fieldMarks(section.cls, keyField.field).isSecret;
          const isAllowed = isSecret ? options.isRotation === true : keyField.options.ota !== false;
          if (!isAllowed) {
            throw new OtaRejectedError({
              section: path,
              reason: `${key} cannot change at run time`,
            });
          }
          const transform = keyField.options.otaTransform;
          this._ota.set(
            keyField.pathKey,
            transform === undefined ? value : transform(value, previous[keyField.field]),
          );
          fields.push(keyField.field);
        }
        pending.push({ section, fields, previous });
      }
      for (const p of pending) {
        fqn = p.section.path ?? p.section.fqn;
        staged.push({ ...p, built: this._build(p.section) });
      }
    } catch (e) {
      this._restoreOta(previousOta);
      throw e instanceof OtaRejectedError || e instanceof DeveloperError
        ? e
        : OtaRejectedError.from(e, { section: fqn, reason: 'invalid value' });
    }
    this._commit(new Map(staged.map((s) => [s.section.cls, s.built])));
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
        this._audit.push({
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
        fqn = a.section.path ?? a.section.fqn;
        for (const call of this._calls(a.section.cls, Object.keys(a.diff), options)) {
          await call(a.next, a.previous);
          notified.push(() => call(a.previous, a.next));
        }
      }
    } catch (e) {
      this._restoreOta(previousOta);
      this._commit(new Map(staged.map((s) => [s.section.cls, this._build(s.section)])));
      for (const undo of notified.reverse()) {
        await undo().catch(() => undefined);
      }
      audit('rolled-back');
      throw OtaRolledBackError.from(e, { section: fqn });
    }
    audit('applied');
  }

  private _restoreOta(previous: ReadonlyMap<string, unknown>): void {
    this._ota.clear();
    for (const [k, v] of previous) {
      this._ota.set(k, v);
    }
  }

  /** Hook methods first (container order), then listeners in the order they were added. */
  private _calls(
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
    const listeners = (this._listeners.get(cls) ?? [])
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

/** The config of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const config: ConfigEngine = ((globalThis as Record<symbol, ConfigEngine | undefined>)[
  CONFIG_KEY
] ??= new ConfigEngine());

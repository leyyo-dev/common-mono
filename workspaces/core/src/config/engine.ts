import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { configCommits } from './commit-signal.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { parseInput } from '../pipeline/input.ts';
import { ValidationError } from '../pipeline/validation.error.ts';
import { fieldsOf, type FieldSpec } from '../pipeline/rules.ts';
import { deprecationMarks, type DeprecatedOptions } from '../registry/deprecation-marks.ts';
import { peekFqn } from '../registry/fqn.ts';
import { resolveForward } from '../registry/forward.ts';
import type { AnyClass } from '../registry/registry.ts';
import type { TypeNode } from '../types/node.ts';
import { classOfNode } from '../types/type-registry.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import type { Container } from '../di/container.ts';
import {
  ChangeRegistrations,
  type ChangeAccess,
  type ChangeSection,
  type ChangeStage,
  type ConfigFieldListener,
  type ConfigSectionListener,
} from './changes.ts';
import {
  configClasses,
  configOptionsOf,
  fieldMarks,
  type ClearEnvCheck,
  type ConfigClass,
  type ConfigKeyOptions,
  type ConfigRef,
} from './decorators.ts';
import { keyOfName } from './key-name.ts';
import type { ConfigKeyCase } from './config-key-case.ts';
import { ConfigLoadError } from './config-load.error.ts';
import { ConfigValueError } from './config-value.error.ts';

/** A type the parser names as a union of literals (`'EUR' | 'TRY'`). */
const LITERAL_UNION = /^'[^']*'(?: \| '[^']*')*$/;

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
  /** The source that gave the value (`env`, `file`, a layer of a config package), when filled. */
  readonly source?: string;
  /** The `@Alias` key that gave the value, when the key itself was not set. */
  readonly alias?: string;
}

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
  /** The `@Alias` keys that are old names of the key, with their deprecation. */
  readonly deprecatedAliases: ReadonlyMap<string, DeprecatedOptions>;
  readonly isSecret: boolean;
}

/** A field of a section with a `@ConfigKey`: read under the section's path, changed by a change. */
interface KeyField {
  /** The field of the section (its own, not a nested one). */
  readonly field: string;
  /** The key below the section's path. */
  readonly key: string;
  /** `<path>.<key>`, e.g. `mrp.work-orders.timeout`. */
  readonly pathKey: string;
  readonly options: ConfigKeyOptions;
}

/** The field an environment key fills (`config.$leyyo.keyOwner`). */
export interface ConfigKeyOwner {
  /** The section: its path when it has one, else its FQN. */
  readonly section: string;
  readonly cls: AnyClass;
  /** The field of the section, dotted below it: `password`, `pool.max`. */
  readonly field: string;
  /** Its key below the section's path, for a field marked `@ConfigKey`. */
  readonly configKey: string | undefined;
  readonly isSecret: boolean;
  /** Whether the field, or the one that holds it, is `@Sealed`. */
  readonly isSealed: boolean;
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

/**
 * Logs a warning of the config load as a `DeveloperWarning`, about its config class when known.
 * The key is forwarded as the warning's maker wrote it: a literal at each `ConfigWarning` of
 * `load` (`leyyo.core.config.unmatched`, `leyyo.core.config.alias.differs`), where the message,
 * `hint` and `fix` are written too, so the site's catalog of keys finds them there.
 * @internal
 */
export function emitConfigWarning(warning: ConfigWarning): void {
  developerWarnings.warn(
    // eslint-disable-next-line leyyo/developer-warning-key -- forwarded; each ConfigWarning of load writes it as a literal
    warning.key,
    warning.message,
    warning.params,
    warning.cls === undefined ? undefined : { cls: warning.cls },
  );
}

/** A value found by a lookup, with the rank of its layer (higher wins). */
interface Found {
  readonly value: unknown;
  readonly source: string;
  readonly rank: number;
}

/** Rank of the first layer of a config package; sources rank below it, in their order. */
const LAYER_RANK = 1_000;

/** Values of a layer of a config package, by key (path keys or environment keys). */
type LayerValues = Map<string, unknown>;

/**
 * The members of `ConfigEngine` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface ConfigLeyyo {
  /**
   * Gives a config package what it needs to change values while running (`@leyyo/app-config`).
   * Nothing calls it in the core: without such a package, values stay as they were loaded.
   */
  useChanges(): ChangeAccess;
  /**
   * The warnings of the last `load` with their `DeveloperWarning` keys and the section they are
   * about; the lifecycle logs them once, so `@Suppress` on a config class silences them.
   */
  warnings(): readonly ConfigWarning[];
  /**
   * Marks an on-demand section that will be read when the application starts (the section of a
   * driver given a config reference with `.configure(...)`, the leyyo `dsr` rule), so the start
   * builds it before the first driver opens: `loadForStart` checks it with every other section
   * and reports the problems of all of them in one `ConfigLoadError`. `config.load()` alone never
   * builds it, as an imported driver never makes its keys required.
   */
  demand(cls: AnyClass): void;
  /**
   * Loads the config of a start: every section `load` builds and every demanded one, all checked
   * in one pass. When the config was loaded before, only the demanded sections not built yet are
   * built, again in one pass.
   * @throws {ConfigLoadError} with one error per problem, of every section.
   */
  loadForStart(): void;
  /**
   * Names environment keys that a remote source fills at the bootstrap stage
   * (`secretSources.use` of `@leyyo/app-config`). A section that misses only such keys does not
   * fail the load: it waits, unread, for the source, while every other problem is still reported
   * at once. `endLate` checks what is left.
   */
  expectLate(keys: Iterable<string>): void;
  /**
   * The remote sources are loaded: the sections still waiting are built, all in one pass, and
   * from now on a missing key fails as any other.
   * @throws {ConfigLoadError} with one error per key no source gave.
   */
  endLate(): void;
  /**
   * The field of an environment key (`SQL_POSTGRES_PASSWORD`), also of an on-demand section and
   * of the fork of a named connection; `undefined` for a key of no field and for an alias.
   */
  keyOwner(key: string): ConfigKeyOwner | undefined;
  /**
   * The values of a section as the sources give them now, built without loading: nothing is
   * kept, no key is cleared from its source, no warning is logged. `undefined` when the section
   * has a problem or is switched off. For what is needed before the config loads or after it
   * failed to load: the log format of the lines of a failed start (`LOG_FORMAT`, `IS_LOCAL`).
   */
  peek<T>(cls: ConfigClass<T>): T | undefined;
  /**
   * What an isolated worker of this process reads its config from (`isolated` of the core): the
   * value of every key below the layers as the sources give it now (the secrets removed from the
   * environment included), and the layers of a config package. Plain values, handed over memory to
   * memory, never through the environment.
   */
  handover(): ConfigHandover;
  /**
   * Takes the config of the main thread in an isolated worker: its only source is the values of
   * `handover` (`parent`), its layers those of the main thread. From then on the config is
   * read-only: sources, presets and changes are the main thread's (`isReadOnly`).
   */
  adopt(handover: ConfigHandover): void;
  /** Whether the config is read-only: taken from the main thread by an isolated worker (`adopt`). */
  readonly isReadOnly: boolean;
  /**
   * Takes the layers of the main thread after a change there (an isolated worker): rebuilds the
   * sections, then runs the listeners of the changed fields in `container` (`@OnConfigChange`).
   * The main thread has applied and checked the change already, so nothing is refused here.
   * @returns The FQNs of the sections that changed.
   * @throws {MultipleError} of the listeners that failed, after all of them ran.
   */
  relayer(layers: ConfigHandover['layers'], container?: Container): Promise<readonly string[]>;
}

/** The config an isolated worker takes from the main thread (`config.$leyyo.handover()`). */
export interface ConfigHandover {
  /** The value of every key below the layers, the winner of each. */
  readonly values: readonly (readonly [string, unknown])[];
  /** The layers of a config package, in their order, with their values by key. */
  readonly layers: readonly (readonly [string, readonly (readonly [string, unknown])[]])[];
  /**
   * The keys that never go back into the environment of a worker: the keys of the secret fields
   * and the keys removed from their source after the load (`@Secret`, `@ClearEnv`).
   */
  readonly hidden: readonly string[];
}

/** A warning of the config load: a key that likely is a typo, an alias that differs. */
export interface ConfigWarning {
  /** The `DeveloperWarning` key: `leyyo.core.config.unmatched`, `leyyo.core.config.alias.differs`. */
  readonly key: string;
  /** Names only, never values. */
  readonly message: string;
  /** Why it is a warning and how to fix it, as the warning carries them. */
  readonly params: { readonly hint: string; readonly fix: string };
  /** The config class it is about, when one is known. */
  readonly cls?: AnyClass;
}

interface Built {
  readonly instance: object | undefined;
  readonly isOff: boolean;
  readonly report: readonly ConfigKeyReport[];
  readonly clear: ReadonlyMap<ConfigSource, string[]>;
  /** Values of the cleared keys, kept so later rebuilds (changes while running) still have them. */
  readonly captured: ReadonlyMap<string, { readonly value: unknown; readonly source: string }>;
  /** Names only, never values: a key and its alias that both have a value, and differ. */
  readonly warnings: readonly ConfigWarning[];
}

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

/** The name of the n-th type argument of a collection node, e.g. `leyyo.core.Integer` of `List<leyyo.core.Integer>`. */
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

const isNumeric = (name: string | undefined): boolean =>
  name === 'leyyo.core.Integer' || name === 'number';

/** Turns a raw string into what the field's type expects: lists, maps, numbers with `_`. */
function prepare(raw: unknown, field: FieldSpec, key: string): unknown {
  if (typeof raw !== 'string') {
    return raw;
  }
  const name = refName(field.node);
  if (name !== undefined && ['Array', 'List', 'Set'].includes(name)) {
    // Empty items (`80;443;`, `a;;b`) are left out, like the items of a map.
    const items = raw
      .split(';')
      .map((item) => item.trim())
      .filter((item) => item !== '');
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

/** The variables a config is loaded from: the environment, or the bindings of a Worker. */
export type ConfigEnv = Readonly<Record<string, string | undefined>>;

/** Options of `config.load`. */
export interface ConfigLoadOptions {
  /** The sources to load from, instead of those set before; later sources win. */
  readonly sources?: readonly ConfigSource[];
  /**
   * The variables of the default sources instead of `process.env`: the files of `config/` with
   * `${VAR}` and `DEPLOY_ENV` / `NODE_ENV` taken from them, then the variables themselves. For a
   * runtime that gives them with the first request (the `env` bindings of Cloudflare Workers).
   * Never with `sources`, nor after own sources were set (`useSources`).
   */
  readonly env?: ConfigEnv;
}

/**
 * The config engine: sections (`@Config` DTOs) are read from layered sources (field defaults <
 * sources in order < layers of a config package), checked with their types and validators, frozen
 * and swapped as a whole. Loading is atomic: one problem and nothing changes. See `config`.
 */
export class ConfigEngine {
  private _sources: readonly ConfigSource[] = [];
  /** Builds the default sources from variables (`useDefaultSources`). */
  private _defaults: ((env: ConfigEnv) => readonly ConfigSource[]) | undefined;
  /** Whether the sources are the default ones, so `load({ env })` may build them again. */
  private _isDefault = false;
  /** Layers of a config package (remote values, changes while running), later wins. */
  private _layers = new Map<string, LayerValues>();
  private _keyCase: ConfigKeyCase = 'as-is';
  /**
   * Values of keys removed from their source after a load; each keeps the place of its source, so a
   * file that has the key too does not win at the next load.
   */
  private readonly _captured = new Map<
    string,
    { readonly value: unknown; readonly source: string }
  >();
  /** Values given in code with `preset`: under the sources, or over them when fixed. */
  private readonly _presets = new Map<string, unknown>();
  private readonly _fixed = new Map<string, unknown>();
  private readonly _instances = new Map<AnyClass, object>();
  private readonly _off = new Set<AnyClass>();
  /** Sections a test put aside (`$testStage`): out of the load, its checks and every read. */
  private readonly _staged = new Set<AnyClass>();
  private _report: ConfigKeyReport[] = [];
  private _isLoaded = false;
  private _warnings: readonly ConfigWarning[] = [];
  private readonly _changes = new ChangeRegistrations((cls) => this._changeSection(cls), 'config');
  private _view: ConfigLeyyo | undefined;
  /** On-demand sections read at start (`$leyyo.demand`), built with the others by `loadForStart`. */
  private readonly _demanded = new Set<AnyClass>();
  /** Keys a remote source fills later (`$leyyo.expectLate`), until `$leyyo.endLate`. */
  private readonly _late = new Set<string>();
  /** Sections that miss only late keys: not built, no instance, until their source loaded. */
  private readonly _waiting = new Set<AnyClass>();
  /** Whether the config was taken from the main thread (`$leyyo.adopt`): no own sources or changes. */
  private _isReadOnly = false;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): ConfigLeyyo {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the getter of the view reads the engine
    const engine = this;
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
        stage: (layer, values) => {
          this._refuseReadOnly('a change');
          return this._stage(layer, values);
        },
      }),
      warnings: () => this._warnings,
      demand: (cls) => {
        this._demanded.add(resolveForward(cls));
      },
      loadForStart: () => {
        if (this._isLoaded) {
          this._loadDemanded();
        } else {
          this._load({}, true);
        }
      },
      expectLate: (keys) => {
        for (const key of keys) {
          this._late.add(key);
        }
      },
      endLate: () => {
        this._endLate();
      },
      keyOwner: (key) => this._keyOwner(key),
      peek: <T>(cls: ConfigClass<T>): T | undefined => {
        try {
          return this._build(this._sectionOf(resolveForward(cls as AnyClass))).instance as
            T | undefined;
        } catch {
          return undefined;
        }
      },
      handover: () => this._handover(),
      adopt: (handover) => {
        this._adopt(handover);
      },
      get isReadOnly(): boolean {
        return engine._isReadOnly;
      },
      relayer: (layers, container) => this._relayer(layers, container),
    };
    return this._view;
  }

  /** Settings for every section: `keyCase` of `@ConfigKey()` without a name. */
  configure(settings: { readonly keyCase?: ConfigKeyCase }): this {
    if (settings.keyCase !== undefined) {
      this._keyCase = settings.keyCase;
    }
    return this;
  }

  /**
   * Values of keys given in code, as the environment would give them (`'10.0.12.0/24;loopback'`,
   * `'20'`, `'on'`): for the settings a company always uses the same way. A company library calls
   * it once and every project that installs the library has them, so no project and no deployment
   * has to set them. They are read and checked like the environment's. By default they stand under every
   * source (the environment and the files win, so a deployment can still change them); with
   * `isFixed` they stand over the sources, and only a config package's layers win over them.
   * Call it while the modules load, before `load`; later calls add to earlier ones.
   * @example
   * config.preset({ CALLER_GATEWAY_HEADER: 'X-Caller-Info' });
   * config.preset({ CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24' }, { isFixed: true });
   */
  preset(
    values: Readonly<Record<string, string | number | boolean>>,
    options: { readonly isFixed?: boolean } = {},
  ): this {
    if (this._isReadOnly) {
      // An isolated worker has the presets of the main thread in its values already.
      return this;
    }
    const target = options.isFixed === true ? this._fixed : this._presets;
    for (const [key, value] of Object.entries(values)) {
      target.set(key, typeof value === 'string' ? value : String(value));
    }
    return this;
  }

  /** Sets the sources used by `load` when it gets none; later sources win. */
  useSources(...sources: ConfigSource[]): this {
    this._refuseReadOnly('useSources');
    this._sources = sources;
    this._isDefault = false;
    return this;
  }

  /**
   * Sets how the default sources are built from variables, and builds them from `process.env`
   * when no sources are set. `@leyyo/core` calls it when it loads (the files of `config/`, then
   * the environment); `load({ env })` builds them again from the variables it gets.
   */
  useDefaultSources(build: (env: ConfigEnv) => readonly ConfigSource[]): this {
    this._defaults = build;
    if (this._sources.length === 0) {
      this._sources = build(process.env);
      this._isDefault = true;
    }
    return this;
  }

  /** Whether sources were set (the environment and files by default). */
  get hasSources(): boolean {
    return this._sources.length > 0;
  }

  /** Whether `load` has run. */
  get isLoaded(): boolean {
    return this._isLoaded;
  }

  /**
   * Loads every section from the sources, all or nothing. Returns warnings: keys with a
   * section's prefix that no field reads (likely typos), names only.
   * @throws {ConfigLoadError} with one error per problem.
   * @throws {DeveloperError} `leyyo.core.config.duplicate-prefix`, `leyyo.core.config.duplicate-key`,
   * `leyyo.core.config.env-with-sources` for `env` with own sources.
   */
  load(options: ConfigLoadOptions = {}): readonly string[] {
    return this._load(options, false);
  }

  /** `load`, with the demanded on-demand sections too when `withDemanded`. */
  private _load(options: ConfigLoadOptions, withDemanded: boolean): readonly string[] {
    if (options.env !== undefined || options.sources !== undefined) {
      this._refuseReadOnly('config.load with sources');
    }
    if (options.env !== undefined) {
      this._sources = this._defaultsOf(options.env, options.sources !== undefined);
      this._isDefault = true;
    } else if (options.sources !== undefined) {
      this._sources = options.sources;
      this._isDefault = false;
    }
    const sections = this._sections();
    const built = this._buildAll(
      sections.filter((s) => this._isActive(s) || (withDemanded && this._demanded.has(s.cls))),
      true,
    );
    this._commit(built);
    this._clear(built.values());
    this._isLoaded = true;
    this._warnings = [
      ...[...built.values()].flatMap((b) => b.warnings),
      ...this._unknownKeys(sections),
    ];
    return this.warnings;
  }

  /** Warnings of the last `load`: keys with a section's prefix that no field reads. */
  get warnings(): readonly string[] {
    return this._warnings.map((w) => w.message);
  }

  /**
   * The current values of a section; read it where it is needed instead of keeping it, so
   * changes while running are seen. A section defined after the load (a lazy unit) is loaded on first use.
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
    // A section switched off stays off until the next load; it is not built again on every read.
    const instance = this._off.has(section.cls) ? undefined : this._loadLate(section);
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
      found = this._classes().find((cls) => peekFqn(cls) === ref);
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
    const target = resolveForward(cls);
    // Read on every request (the correlation header): a loaded or switched-off section answers
    // without describing its class again (server-532).
    if (this._instances.has(target)) {
      return true;
    }
    if (this._off.has(target)) {
      return false;
    }
    const section = this._sectionOf(target);
    if (!this._instances.has(section.cls) && !this._off.has(section.cls)) {
      this._loadLate(section);
    }
    return !this._off.has(section.cls);
  }

  /** Where every key's value came from; never values, safe to log. */
  report(): readonly ConfigKeyReport[] {
    return this._report;
  }

  /**
   * Listens to a section while running and lets its fields change: every field that is neither
   * sealed nor secret. The listener (optional) takes the changed fields,
   * `{ poolSize: { previous: 10, next: 20 } }`, once per change, after the field listeners; a throw
   * rolls the change back. Only a config package (`@leyyo/app-config`) applies changes; without
   * one, values stay as loaded. Returns a function that stops listening.
   * @throws {DeveloperError} `leyyo.core.config.listen-no-section` when the section has no path.
   */
  onChange<T>(cls: ConfigClass<T>, listener?: ConfigSectionListener): () => void;
  /**
   * Listens to one field while running and lets it change; the listener (optional, e.g. for a
   * field read on every use) takes `(next, previous)`.
   * @throws {DeveloperError} `leyyo.core.config.listen-unknown-field` for a field without
   * `@ConfigKey`, `leyyo.core.config.listen-locked-field` for a sealed or secret one.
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

  /** Sets a section's values in a test, bypassing sources and rules. Only for tests. */
  $testSet<T>(cls: ConfigClass<T>, values: Partial<T>): void {
    const instance = Object.assign(new cls() as object, values);
    this._instances.set(resolveForward(cls as AnyClass), Object.freeze(instance));
    this._off.delete(resolveForward(cls as AnyClass));
  }

  /**
   * The default sources built from `env`.
   * @throws {DeveloperError} `leyyo.core.config.env-with-sources` when own sources are given or set.
   */
  private _defaultsOf(env: ConfigEnv, hasSources: boolean): readonly ConfigSource[] {
    if (
      hasSources ||
      this._defaults === undefined ||
      (this._sources.length > 0 && !this._isDefault)
    ) {
      throw new DeveloperError(
        'leyyo.core.config.env-with-sources',
        'config.load({ env }) builds the default sources, but own sources are set',
        {
          hint: 'The variables of load({ env }) feed the default sources (the files of config/ and the environment); sources set with useSources or load({ sources }) do not take them.',
          fix: 'Pass the variables to your own source instead: config.load({ sources: [fileSource({ env }), envSource({ env })] }), or drop useSources.',
        },
      );
    }
    return this._defaults(env);
  }

  /**
   * Puts a section aside, only for tests: the load, its prefix, key and path checks and every read
   * no longer see it, and its built instance is dropped, so another section may take its prefix.
   * The class stays registered; `$testUnstage` puts it back. `$testReset` keeps staged sections.
   */
  $testStage(cls: AnyClass): void {
    const target = resolveForward(cls);
    this._staged.add(target);
    this._instances.delete(target);
    this._off.delete(target);
    this._demanded.delete(target);
    this._waiting.delete(target);
  }

  /** Puts back a section `$testStage` put aside, only for tests; the next read builds it again. */
  $testUnstage(cls: AnyClass): void {
    this._staged.delete(resolveForward(cls));
  }

  /** Forgets every value, source, layer and listener. Only for tests. */
  $testReset(): void {
    this._sources = [];
    this._isDefault = false;
    this._layers = new Map();
    this._keyCase = 'as-is';
    this._captured.clear();
    this._presets.clear();
    this._fixed.clear();
    this._instances.clear();
    this._off.clear();
    this._report = [];
    this._isLoaded = false;
    this._warnings = [];
    this._changes.clear();
    this._demanded.clear();
    this._late.clear();
    this._waiting.clear();
    this._isReadOnly = false;
    configCommits.fire();
  }

  /**
   * Refuses what would change the config of an isolated worker from inside it.
   * @throws {DeveloperError} `leyyo.core.config.read-only` when the config is read-only.
   */
  private _refuseReadOnly(what: string): void {
    if (!this._isReadOnly) {
      return;
    }
    throw new DeveloperError(
      'leyyo.core.config.read-only',
      `The config of an isolated worker is read-only (${what})`,
      {
        what,
        hint: 'An isolated worker reads the config the main thread handed over; a change made in the worker would make the two drift, so changes are made on the main thread and forwarded.',
        fix: 'Change the value on the main thread (configChanges.apply of @leyyo/app-config); the worker takes it with its listeners (@OnConfigChange).',
      },
    );
  }

  /** The values and layers an isolated worker takes (`$leyyo.handover`). */
  private _handover(): ConfigHandover {
    const keys = new Set<string>([
      ...this._presets.keys(),
      ...this._captured.keys(),
      ...this._fixed.keys(),
    ]);
    for (const source of this._sources) {
      for (const key of source.keys()) {
        keys.add(key);
      }
    }
    const values: (readonly [string, unknown])[] = [];
    for (const key of keys) {
      const found = this._lookupBelowLayers(key);
      if (found !== undefined) {
        values.push([key, found.value]);
      }
    }
    const hidden = new Set<string>(this._captured.keys());
    for (const cls of this._classes()) {
      try {
        for (const plan of this._describe(cls).keys) {
          if (plan.isSecret) {
            hidden.add(plan.key);
          }
        }
      } catch {
        // A section that cannot be described fails the load on its own; it hides nothing here.
      }
    }
    return {
      values,
      layers: [...this._layers].map(([name, layer]) => [name, [...layer]] as const),
      hidden: [...hidden],
    };
  }

  /** Takes the config of the main thread (`$leyyo.adopt`). */
  private _adopt(handover: ConfigHandover): void {
    const values = new Map(handover.values);
    this._sources = [{ name: 'parent', keys: () => values.keys(), get: (key) => values.get(key) }];
    this._isDefault = false;
    this._layers = new Map(handover.layers.map(([name, layer]) => [name, new Map(layer)]));
    this._isReadOnly = true;
  }

  /** Takes the layers of the main thread and tells the listeners (`$leyyo.relayer`). */
  private async _relayer(
    layers: ConfigHandover['layers'],
    container?: Container,
  ): Promise<readonly string[]> {
    const sections = this._sections().filter((s) => this._isActive(s));
    const saved = this._layers;
    this._layers = new Map(layers.map(([name, layer]) => [name, new Map(layer)]));
    let built: Map<AnyClass, Built>;
    try {
      built = this._buildAll(sections);
    } catch (e) {
      this._layers = saved;
      throw e;
    }
    const previous = new Map(this._instances);
    this._commit(built);
    const changed: string[] = [];
    const failures: unknown[] = [];
    for (const [cls, b] of built) {
      const before = previous.get(cls) as Record<string, unknown> | undefined;
      const after = b.instance as Record<string, unknown> | undefined;
      if (before === undefined || after === undefined) {
        continue;
      }
      const changes: Record<string, { previous: unknown; next: unknown }> = {};
      for (const field of fieldsOf(cls)) {
        if (JSON.stringify(before[field.name]) !== JSON.stringify(after[field.name])) {
          changes[field.name] = { previous: before[field.name], next: after[field.name] };
        }
      }
      if (Object.keys(changes).length === 0) {
        continue;
      }
      changed.push(peekFqn(cls) ?? cls.name);
      const handlers = this._changes
        .handlers(cls, container)
        .filter((h) => h.field === undefined || Object.hasOwn(changes, h.field));
      for (const handler of handlers) {
        try {
          await handler.run(changes);
        } catch (e) {
          failures.push(e);
        }
      }
    }
    if (failures.length > 0) {
      throw MultipleError.of(failures, 'Listeners of a forwarded config change failed', {
        sections: changed,
      });
    }
    return changed;
  }

  /**
   * Builds the demanded sections that are not built yet in one pass, after a load: one
   * `ConfigLoadError` holds the problems of all of them.
   */
  private _loadDemanded(): void {
    const pending = this._sections().filter(
      (s) => this._demanded.has(s.cls) && !this._instances.has(s.cls) && !this._off.has(s.cls),
    );
    if (pending.length === 0) {
      return;
    }
    this._buildPending(pending, true);
  }

  /** Builds what waits for the remote sources, strictly: they are loaded (`$leyyo.endLate`). */
  private _endLate(): void {
    this._late.clear();
    const waiting = this._sections().filter((s) => this._waiting.has(s.cls));
    if (waiting.length > 0) {
      this._buildPending(waiting, false);
    }
  }

  /** Builds sections after the load, commits them and logs their warnings. */
  private _buildPending(sections: readonly Section[], canWait: boolean): void {
    const built = this._buildAll(sections, canWait);
    this._commit(built);
    this._clear(built.values());
    const warnings = [...built.values()].flatMap((b) => b.warnings);
    if (warnings.length > 0) {
      // The lifecycle logged the warnings of the earlier load; these are logged here, once.
      this._warnings = [...this._warnings, ...warnings];
      for (const warning of warnings) {
        emitConfigWarning(warning);
      }
    }
  }

  /** The field of an environment key (`$leyyo.keyOwner`). */
  private _keyOwner(key: string): ConfigKeyOwner | undefined {
    for (const section of this._classes().map((cls) => this._describe(cls))) {
      const plan = section.keys.find((k) => k.key === key);
      if (plan === undefined) {
        continue;
      }
      const root = plan.path[0] ?? '';
      return {
        section: section.path ?? section.fqn,
        cls: section.cls,
        field: plan.path.join('.'),
        configKey: section.keyFields.find((k) => k.field === root)?.key,
        isSecret: plan.isSecret || fieldMarks(section.cls, root).isSecret,
        isSealed:
          fieldMarks(plan.owner, plan.field.name).isSealed ||
          fieldMarks(section.cls, root).isSealed,
      };
    }
    return undefined;
  }

  /** Whether a load builds the section: always, or once it was read when it is on demand. */
  private _isActive(section: Section): boolean {
    return (
      !section.onDemand ||
      this._waiting.has(section.cls) ||
      this._instances.has(section.cls) ||
      this._off.has(section.cls)
    );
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
    const sections = this._classes().map((cls) => this._describe(cls));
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
        const key =
          prefix === ''
            ? keyOfName(field.name, 'upper-snake')
            : `${prefix}_${keyOfName(field.name, 'upper-snake')}`;
        const fallbackKey =
          fallback === undefined
            ? undefined
            : `${fallback}_${keyOfName(field.name, 'upper-snake')}`;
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
            deprecatedAliases: this._deprecatedAliases(marks.aliases, marks.aliasDeprecation),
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
    if (this._staged.has(cls)) {
      throw new DeveloperError('leyyo.core.config.staged', 'A staged config section is read', {
        section: peekFqn(cls) ?? cls.name,
        hint: 'A test put the section aside with config.$testStage; it is out of the config until it is put back.',
        fix: `Call config.$testUnstage(${cls.name}) before reading it.`,
      });
    }
    return this._describe(cls);
  }

  /** The section classes the config sees: every `@Config` class but the staged ones. */
  private _classes(): readonly AnyClass[] {
    return configClasses().filter((cls) => !this._staged.has(cls));
  }

  /**
   * Layers: the values of `preset`, the sources in order, the fixed values of `preset`, then the
   * layers of a config package; the last one that has the key wins. Environment keys and path
   * keys never look alike, so both live in the same layers.
   */
  private _lookup(key: string): Found | undefined {
    const layers = [...this._layers];
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const [name, values] = layers[index] ?? ['', new Map()];
      if (values.has(key)) {
        return { value: values.get(key), source: name, rank: LAYER_RANK + index };
      }
    }
    return this._lookupBelowLayers(key);
  }

  /** `_lookup` without the layers of a config package: presets, sources and removed keys. */
  private _lookupBelowLayers(key: string): Found | undefined {
    if (this._fixed.has(key)) {
      return { value: this._fixed.get(key), source: 'preset (fixed)', rank: this._sources.length };
    }
    const captured = this._captured.get(key);
    for (let index = this._sources.length - 1; index >= 0; index -= 1) {
      const source = this._sources[index];
      const value = source?.get(key);
      if (source !== undefined && value !== undefined) {
        return { value, source: source.name, rank: index };
      }
      if (captured !== undefined && source?.name === captured.source) {
        return { ...captured, rank: index };
      }
    }
    // Its source is gone (`load({ sources })`).
    if (captured !== undefined) {
      return { ...captured, rank: -1 };
    }
    return this._presets.has(key)
      ? { value: this._presets.get(key), source: 'preset', rank: -2 }
      : undefined;
  }

  private _sourceOf(name: string): ConfigSource | undefined {
    return this._sources.find((s) => s.name === name);
  }

  /**
   * The late keys a section still misses (`$leyyo.expectLate`); none once it has an instance, so
   * a change while running is never put off.
   */
  private _missingLate(section: Section): ReadonlySet<string> {
    if (this._late.size === 0 || this._instances.has(section.cls)) {
      return new Set();
    }
    return new Set(
      section.keys
        .filter((k) => this._late.has(k.key) && this._lookupPlan(k).found === undefined)
        .map((k) => k.key),
    );
  }

  /**
   * Builds sections, all or nothing.
   * @param sections The sections to build.
   * @param canWait Whether a section that misses only late keys waits instead of failing: it is
   * left out of the result and marked as waiting.
   * @throws {ConfigLoadError} with one error per problem.
   */
  private _buildAll(sections: readonly Section[], canWait = false): Map<AnyClass, Built> {
    const built = new Map<AnyClass, Built>();
    const problems: unknown[] = [];
    for (const section of sections) {
      try {
        built.set(section.cls, this._build(section));
      } catch (e) {
        const items: readonly unknown[] = e instanceof MultipleError ? e.items : [e];
        const missing = canWait ? this._missingLate(section) : new Set<string>();
        if (missing.size === 0) {
          problems.push(...items);
          continue;
        }
        // The checks of the section as a whole need the missing values too, so they wait as well.
        const whole = [section.path ?? section.prefix, section.fqn];
        const others = items.filter((item) => {
          const key = BaseError.cast(item).params['key'];
          return typeof key !== 'string' || !(missing.has(key) || whole.includes(key));
        });
        problems.push(...others);
        if (others.length === 0) {
          this._waiting.add(section.cls);
        }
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
      const keys = problems
        .map((p) => BaseError.cast(p).params['key'])
        .filter((key): key is string => typeof key === 'string');
      const unread = this._unreadEnvFileKeys(keys);
      throw ConfigLoadError.of(problems, {
        count: problems.length,
        hint: 'The config is checked as a whole at start; every key that does not fit is listed, so one run shows them all.',
        fix: `${
          unread.length === 0
            ? ''
            : `.env of ${process.cwd()} has ${unread.join(', ')}, but this process did not read the file: Node.js reads it only when started with --env-file (node --env-file-if-exists=.env, as npm start and npm run dev of leyyo new do). `
        }Correct these keys (the environment, a .env file read with --env-file, or the config files); the fix of each says whether it may be left unset:\n${lines.join('\n')}`,
        ...(unread.length === 0 ? {} : { unreadEnvFileKeys: unread }),
      });
    }
    return built;
  }

  /**
   * The keys among `keys` that `.env` of the working folder sets while the environment has none of
   * them: the file is there but the process was started without `--env-file` (nvl-1034). Read only
   * when the config fails; a file that cannot be read gives none.
   */
  private _unreadEnvFileKeys(keys: readonly string[]): string[] {
    if (keys.length === 0) {
      return [];
    }
    let parsed: NodeJS.Dict<string>;
    try {
      parsed = parseEnv(fs.readFileSync(path.join(process.cwd(), '.env'), 'utf8'));
    } catch {
      return [];
    }
    return keys.filter((key) => key in parsed && process.env[key] === undefined);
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
      // A blank switch (`DB=`) is unset: the section is on.
      if (text !== undefined && text !== '' && text !== 'on') {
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
    const warnings: ConfigWarning[] = [];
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
      this._warnDeprecatedKey(section.cls, field, pathKeyOfField);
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
      const { found: given, alias, shadowed } = this._lookupPlan(plan);
      // An error names the key that gave the value: the alias the user set, not the field's key.
      pathKey.set(`$.${plan.path.join('.')}`, alias ?? plan.key);
      // Two keys that are each other's alias stand in for each other when one is missing; set
      // both, they may differ on purpose (NODE_ENV and DEPLOY_ENV), so that is no warning.
      const isMutual = section.keys.some(
        (other) => other.key === shadowed && other.aliases.includes(plan.key),
      );
      if (shadowed !== undefined && !isMutual) {
        warnings.push({
          key: 'leyyo.core.config.alias.differs',
          message: `${plan.key} and its alias ${shadowed} differ; ${plan.key} is used`,
          params: {
            hint: 'A key and its alias both have a value and they differ; only the key is read, so the alias is likely left over.',
            fix: `Remove ${shadowed} from the environment, or give ${plan.key} and ${shadowed} the same value.`,
          },
          cls: section.cls,
        });
      }
      if (given === undefined) {
        report.push({
          key: plan.key,
          section: section.fqn,
          status: plan.fallback === undefined ? 'empty' : 'default',
        });
        continue;
      }
      // A deprecated field or an old key is still read, with the warning (once each).
      this._warnDeprecatedKey(plan.owner, plan.field.name, alias ?? plan.key);
      const aliasDeprecation = alias === undefined ? undefined : plan.deprecatedAliases.get(alias);
      if (alias !== undefined && aliasDeprecation !== undefined) {
        deprecationMarks.warnAlias(plan.owner, plan.field.name, alias, plan.key, aliasDeprecation);
      }
      let value: unknown;
      try {
        value = prepare(given.value, plan.field, alias ?? plan.key);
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
        const field = typeof path === 'string' ? /^\$\.([^.[]+)$/.exec(path)?.[1] : undefined;
        // A required key that was never set says so, as Joi's "is required" does; a key of the
        // section that was set and does not fit says what it must be, as Joi's "must be one of":
        // every value of a config is text, so the parser's "got string" says nothing, and the
        // value itself stays out (it may be a secret). A nested path keeps the parser's message
        // (nvl-1034).
        const isUnset = field !== undefined && raw[field] === undefined;
        const problem =
          typeof expected !== 'string' || field === undefined
            ? item.message
            : isUnset
              ? `required, not set (a value of ${expected})`
              : LITERAL_UNION.test(expected)
                ? `must be one of ${expected}`
                : `must be a value of ${expected}`;
        problems.push(
          new ConfigValueError({
            key,
            problem,
            section: section.fqn,
            hint:
              isUnset && this._waiting.has(section.cls)
                ? 'A remote source is bound to this key (secretSources.use) and loads at the bootstrap stage, before the first hook; the section was read before that, or no source gave the value.'
                : 'Config values are read as text (environment, files) and cast to the type of their field once, at start.',
            fix: `${typeof expected === 'string' ? `Set ${key} to a value of ${expected}` : `Correct ${key}`}${
              typeof path === 'string' && this._hasDefault(section, /^\$\.([^.[]+)/.exec(path)?.[1])
                ? ", or leave it unset for the field's default"
                : ''
            }.`,
          }),
        );
      }
    }
    if (instance !== undefined && problems.length === 0) {
      problems.push(...this._validate(section, instance as Record<string, unknown>));
    }
    if (problems.length > 0 || instance === undefined) {
      throw MultipleError.of(problems);
    }
    return { instance: deepFreeze(instance), isOff: false, report, clear, captured, warnings };
  }

  /** The `@Alias` keys with their deprecation, when they are old names of the field's key. */
  private _deprecatedAliases(
    aliases: readonly string[],
    deprecation: DeprecatedOptions | undefined,
  ): ReadonlyMap<string, DeprecatedOptions> {
    return new Map(deprecation === undefined ? [] : aliases.map((a) => [a, deprecation]));
  }

  /** Warns once that `key` sets the field `member` of `owner` when the field is `@Deprecated`. */
  private _warnDeprecatedKey(owner: AnyClass, member: string, key: string): void {
    const deprecation = deprecationMarks.ofMember(owner, member);
    if (deprecation !== undefined) {
      deprecationMarks.warnKey(owner, member, key, deprecation);
    }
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
      this._waiting.delete(cls);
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
        emitConfigWarning(warning);
      }
    }
    return b.instance;
  }

  private _unknownKeys(sections: readonly Section[]): ConfigWarning[] {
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
    const sectionOf = (key: string): AnyClass | undefined =>
      sections.find(
        (s) =>
          (s.prefix !== '' && key.startsWith(`${s.prefix}_`)) ||
          (s.path !== undefined && key.startsWith(`${s.path}.`)),
      )?.cls;
    const warnings: ConfigWarning[] = [];
    for (const source of this._sources) {
      for (const key of source.keys()) {
        if (
          !known.has(key) &&
          prefixes.some((p) => key.startsWith(p)) &&
          !this._isOfOtherDriver(key, sections)
        ) {
          const cls = sectionOf(key);
          warnings.push({
            key: 'leyyo.core.config.unmatched',
            message: `${key} (${source.name}) matches no config field`,
            params: {
              hint: 'A key with the prefix of a loaded config section that no field reads is most likely a typo, or a key of a driver or package this service does not load (an environment or ConfigMap shared with another service); its value is ignored.',
              fix: `Correct ${key} to the key of its field, or remove it from this service's environment; on purpose (a shared environment), put @Suppress('leyyo.core.config.unmatched', reason) on the config class.`,
            },
            ...(cls === undefined ? {} : { cls }),
          });
        }
      }
    }
    // A key given in code is meant for a field; one that matches none is a typo.
    for (const key of [...this._presets.keys(), ...this._fixed.keys()]) {
      if (!known.has(key)) {
        const cls = sectionOf(key);
        warnings.push({
          key: 'leyyo.core.config.unmatched',
          message: `${key} (preset) matches no config field`,
          params: {
            hint: 'A key given in code (a preset or a fixed value) is meant for a config field; one that matches none is most likely a typo, and its value is ignored.',
            fix: `Correct ${key} to the key of its field, or remove it from the presets; on purpose, put @Suppress('leyyo.core.config.unmatched', reason) on the config class.`,
          },
          ...(cls === undefined ? {} : { cls }),
        });
      }
    }
    return warnings;
  }

  /**
   * Whether a key belongs to a driver of an area that this process does not load: the key is
   * `{AREA}_{DRIVER}_*` (`QUEUE_BULLMQ_URL`), the area's section has drivers of its own (on-demand
   * sections one part below, `QUEUE_PGBOSS`), and `{DRIVER}` starts no key of the area's section
   * nor the prefix of a loaded driver. A shared environment (a namespace, a `.env` of several
   * services) holds such keys; a typo inside a known key still warns.
   */
  private _isOfOtherDriver(key: string, sections: readonly Section[]): boolean {
    const area = sections
      .filter((s) => s.prefix !== '' && key.startsWith(`${s.prefix}_`))
      .sort((left, right) => right.prefix.length - left.prefix.length)[0];
    if (area === undefined) {
      return false;
    }
    const parts = key.slice(area.prefix.length + 1).split('_');
    const driver = parts[0] ?? '';
    if (parts.length < 2 || driver === '') {
      return false;
    }
    const below = `${area.prefix}_`;
    const hasDrivers = sections.some(
      (s) =>
        s.onDemand && s.prefix.startsWith(below) && !s.prefix.slice(below.length).includes('_'),
    );
    const isOwn = area.keys
      .flatMap((k) => [k.key, ...k.aliases])
      .some((k) => k === `${below}${driver}` || k.startsWith(`${below}${driver}_`));
    return hasDrivers && !isOwn;
  }

  /**
   * Whether a field of a section has a default (a value its class gives it), so a fix may say
   * "leave it unset"; `false` when the class cannot be made without arguments.
   */
  private _hasDefault(section: Section, field: string | undefined): boolean {
    if (field === undefined) {
      return false;
    }
    try {
      const blank = new (section.cls as new () => Record<string, unknown>)();
      return blank[field] !== undefined;
    } catch {
      return false;
    }
  }

  /** The `validate` of each `@ConfigKey` field, then the section's; a throw is a refusal. */
  private _validate(section: Section, instance: Record<string, unknown>): ConfigValueError[] {
    const problems: ConfigValueError[] = [];
    for (const keyField of section.keyFields) {
      const check = keyField.options.validate;
      if (check !== undefined && !safeCheck(check, instance[keyField.field])) {
        problems.push(
          new ConfigValueError({
            key: keyField.pathKey,
            problem: 'refused by the validate of its @ConfigKey',
            section: section.fqn,
            hint: 'The author of the section checks this value with the validate of @ConfigKey, at the load and before a change while running.',
            fix: `Give ${keyField.pathKey} a value its validate accepts${
              this._hasDefault(section, keyField.field)
                ? ", or leave it unset for the field's default"
                : ''
            }.`,
          }),
        );
      }
    }
    const check = configOptionsOf(section.cls)?.validate;
    if (problems.length === 0 && check !== undefined && !safeCheck(check, instance)) {
      problems.push(
        new ConfigValueError({
          key: section.path ?? section.prefix,
          problem: 'refused by the validate of its section',
          section: section.fqn,
          hint: 'The author of the section checks its values together with the validate of @Config, at the load and before a change while running.',
          fix: `Give the fields of ${section.fqn} values its validate accepts together.`,
        }),
      );
    }
    return problems;
  }

  /** A section a change may name: one with a path, with its `@ConfigKey` fields. */
  private _changeSection(cls: AnyClass): ChangeSection | undefined {
    if (configOptionsOf(cls) === undefined) {
      return undefined;
    }
    const section = this._describe(cls);
    if (section.path === undefined) {
      return undefined;
    }
    return {
      cls: section.cls,
      name: section.path,
      fqn: section.fqn,
      fields: section.keyFields.map((k) => {
        const marks = fieldMarks(section.cls, k.field);
        return { field: k.field, key: k.key, isSealed: marks.isSealed, isSecret: marks.isSecret };
      }),
    };
  }

  /**
   * Builds the sections that `values` names with them in `layer`; a key that is no section path
   * (an environment key) rebuilds every active section. Nothing changes until `commit`.
   */
  private _stage(
    layer: string,
    values: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  ): ChangeStage {
    const flat = flattenConfig(values);
    const sections = this._sections().filter((s) => this._isActive(s));
    const roots = Object.keys(values);
    const targets = roots.every((r) => sections.some((s) => s.path === r))
      ? sections.filter((s) => s.path !== undefined && roots.includes(s.path))
      : sections;
    const next = new Map(this._layers);
    next.set(layer, new Map([...(this._layers.get(layer) ?? []), ...flat]));
    const saved = this._layers;
    let built: Map<AnyClass, Built>;
    this._layers = next;
    try {
      // Another source may still give the late keys that are missing (`endLate` checks).
      built = this._buildAll(targets, true);
    } finally {
      this._layers = saved;
    }
    const staged = [...built].flatMap(([cls, b]) => {
      // A section defined after the load and not read yet is built first, like `get` does, so its
      // change is compared with what it holds now instead of being dropped as unchanged. One that
      // waited for its source has nothing before it.
      const previous =
        this._instances.get(cls) ??
        (b.instance === undefined || this._waiting.has(cls)
          ? undefined
          : this.get(cls as ConfigClass<object>));
      return previous === undefined || b.instance === undefined
        ? []
        : [{ cls, previous, next: b.instance }];
    });
    return {
      sections: staged,
      commit: () => {
        // Only the keys of this change: another section may have changed the layer meanwhile.
        const current = new Map(this._layers.get(layer) ?? []);
        const before = new Map([...flat.keys()].map((k) => [k, current.get(k)] as const));
        const had = new Set([...flat.keys()].filter((k) => current.has(k)));
        for (const [k, v] of flat) {
          current.set(k, v);
        }
        this._layers.set(layer, current);
        this._commit(built);
        return () => {
          const now = new Map(this._layers.get(layer) ?? []);
          for (const [k, v] of before) {
            if (had.has(k)) {
              now.set(k, v);
            } else {
              now.delete(k);
            }
          }
          this._layers.set(layer, now);
          this._commit(this._buildAll(targets, true));
        };
      },
    };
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

function safeCheck<V>(check: ((value: V) => boolean) | ClearEnvCheck, value: V): boolean {
  try {
    // A promise of an async check is truthy too, and says nothing.
    const answer: unknown = check(value);
    return answer === true;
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

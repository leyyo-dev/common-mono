import { CommonConfig } from '../config/common.ts';
import { configCommits } from '../config/commit-signal.ts';
import { config } from '../config/engine.ts';
import { DeveloperError } from '../errors/base.error.ts';
import type { DurationKind } from '../handler/duration.ts';
import { callScope } from '../handler/scope.ts';
import { callAttributes } from '../asl/call-attributes.ts';
import { tracing } from '../asl/tracing.ts';
import { provider } from '../provider/pool.ts';
import { nameOf } from '../registry/fqn.ts';
import { LogConfig } from '../config/log.config.ts';
import { isLevelOn, LogLevelItems, type LineLevel, type LogLevel } from './level.ts';
import { lineToJson, LogWriterProvider, type LogLine } from './provider.ts';
import type { LogContext, LogFormat, LogRecord } from './record.ts';
import { leyyoObject, LogSchemaProvider, type ContextReader } from './schema.ts';
import { StackShortener } from './stack.ts';
import { renderText } from './text.ts';
import {
  BUILTIN_PII_KEYS,
  DEFAULT_LOG_LIMITS,
  REDACTED,
  toLogFields,
  toLoggedError,
  toLogValue,
  type LogLimits,
  type LogValueOptions,
  type LogValueTrack,
} from './value.ts';

/** Fields of a log line: small values (ids, counts, flags). */
export type LogFields = Readonly<Record<string, unknown>>;

/** Fields, or a function that gives them only when the line is really written. */
export type LazyFields = LogFields | (() => LogFields);

/** What a named logger is named after: a name, or a class, function or object (its FQN or name). */
export type LoggerTarget = string | object;

/** Where a level rule comes from; later ones win: default < env < code < OTA. */
export type LevelSource = 'default' | 'env' | 'code' | 'ota';

/** One level rule, e.g. `com.acme.orders.*` → `debug` from OTA. */
export interface LevelRule {
  /** `*`, a name, or a prefix ending with `.*`. */
  readonly key: string;
  readonly level: LogLevel;
  readonly source: LevelSource;
}

/** The level a logger name gets, and the rule it comes from. */
export interface LevelMatch {
  readonly level: LogLevel;
  /** The key of the rule; `*` for the general level. */
  readonly matchedBy: string;
  readonly source: LevelSource;
}

/** A level patch: a level sets a rule, `null` removes the rule of this layer. */
export type LevelPatch = Readonly<Record<string, LogLevel | null>>;

/** Who changes the levels through OTA, written to the log line of the change. */
export interface OtaChange {
  readonly actor: string;
  readonly reason?: string;
}

/** A PII key patch: `true` adds a key, `null` removes a key OTA added. */
export type PiiKeyPatch = Readonly<Record<string, true | null>>;

/** Where a PII key comes from. */
export type PiiKeySource = 'builtin' | 'env' | 'code' | 'ota';

/** One PII key and where it comes from. */
export interface PiiKey {
  readonly key: string;
  readonly source: PiiKeySource;
}

/** What the logger has done so far. */
export interface LogStatus {
  /** Lines handed to the providers. */
  readonly lines: number;
}

/** What lines are written to: an attached writer, the console, or the records of a test. */
type LineWriter = Pick<LogWriterProvider, 'label' | 'formats' | 'supports' | '$leyyo' | 'flush'>;

/** What JSON lines are built with: an attached schema, or the core's own `leyyo` shape. */
type LineSchema = Pick<LogSchemaProvider, 'tech' | 'toObject' | '$leyyo'>;

interface LogState {
  /** The one log writer; without one, lines go to the console. */
  writer: LineWriter | undefined;
  /** The one schema; without one, JSON lines have the core's own `leyyo` shape. */
  schema: LogSchemaProvider | undefined;
  format: LogFormat | undefined;
  readonly codeLevels: Map<string, LogLevel>;
  readonly otaLevels: Map<string, LogLevel>;
  /** Raised on every change of the rules; the cache below is valid for one version. */
  version: number;
  cache: { version: number; settings: LogConfig | undefined; rules: Map<string, LevelRule> };
  /** The level switch of every logger name; rebuilt after every change of the rules. */
  readonly switches: Map<string, LevelSwitch>;
  /** Lines kept back while the application starts (see `hold`). */
  held: LogRecord[] | undefined;
  readonly warned: Set<string>;
  lines: number;
  readonly codePiiKeys: Set<string>;
  readonly otaPiiKeys: Set<string>;
  limits: Partial<LogLimits> | undefined;
  /** Letter → npm scope without `@`. */
  readonly shortcuts: Map<string, string>;
  readonly stackPrefixes: string[];
  stackCompact: boolean | undefined;
  stackStripDirs: readonly string[] | undefined;
  valueCache: { version: number; settings: LogConfig | undefined; values: ValueSetup } | undefined;
}

/** How values of a line are built, for the settings of one version. */
interface ValueSetup {
  readonly options: LogValueOptions;
  readonly shortener: StackShortener;
}

const NO_ERROR = Symbol('no-error');
const MAX_HELD = 1000;
const LEVEL_KEY = /^(\*|[^*\s]+\.\*|[^*\s]+)$/;
const SHORTCUT_LETTER = /^[a-z]$/;
const SCOPE_NAME = /^[a-z0-9][a-z0-9._-]*$/;
const LIMIT_KEYS = ['maxString', 'maxItems', 'maxKeys', 'maxDepth', 'maxLine'] as const;

const DURATION_LEVELS: Readonly<Record<DurationKind, LineLevel>> = {
  expected: 'debug',
  info: 'info',
  warn: 'warn',
  error: 'error',
};

/** A log method as a logger name's switch holds it: the writer of a level, or nothing. */
type LineWrite = (this: Logger, message: string, ...args: unknown[]) => void;

/** A log method as callers see it: a message, then fields, or an error and fields. */
export interface LogMethod {
  (message: string, fields?: LazyFields): void;
  (message: string, error: unknown, fields?: LazyFields): void;
}

/**
 * What every level of one logger name does now: the writer of the level when it is on, `NOOP`
 * when it is off. A disabled line costs one call of an empty function; no level is checked per
 * line. After a change of the rules every switch holds the resolvers, which build it once.
 */
interface LevelSwitch {
  readonly name: string;
  fns: Readonly<Record<LineLevel, LineWrite>>;
  isBuilt: boolean;
}

/** The method of a level that is off. */
const NOOP: LineWrite = () => undefined;

/** The writer of every level, what a switch holds when the level is on; set by `Logger`. */
let WRITERS: Readonly<Record<LineLevel, LineWrite>>;
/** What a switch holds after a change of the rules: it builds the switch, then writes or not. */
let RESOLVERS: Readonly<Record<LineLevel, LineWrite>>;

const LINE_LEVELS: readonly LineLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];

/** Raises the version of the state and rebuilds the switches on their next use. */
function bump(state: LogState): void {
  state.version += 1;
  invalidate(state);
}

/** Sets every switch to the resolvers, which build it with the rules in effect on its next call. */
function invalidate(state: LogState): void {
  for (const sw of state.switches.values()) {
    sw.fns = RESOLVERS;
    sw.isBuilt = false;
  }
}

/** Builds a switch from the rules in effect. */
function build(state: LogState, sw: LevelSwitch): void {
  const threshold = matchRule(sw.name, currentRules(state)).level;
  const fns = {} as Record<LineLevel, LineWrite>;
  for (const level of LINE_LEVELS) {
    fns[level] = isLevelOn(level, threshold) ? WRITERS[level] : NOOP;
  }
  sw.fns = fns;
  sw.isBuilt = true;
}

/** The switch of a logger name, made unbuilt the first time. */
function switchOf(state: LogState, name: string): LevelSwitch {
  let sw = state.switches.get(name);
  if (sw === undefined) {
    sw = { name, fns: RESOLVERS, isBuilt: false };
    state.switches.set(name, sw);
  }
  return sw;
}

/**
 * Writes log lines: `log.info('order created', { orderId })`,
 * `log.error('save failed', err, { orderId })`. The message is always a fixed text; fields may
 * be a function that runs only when the line is written. Every line is built once and masked
 * (`@Pii`, `@Secret`, sensitive keys), then handed to every provider that takes it. Get one with
 * `logger.named(...)`.
 */
export class Logger {
  private readonly _state: LogState;
  private readonly _target: LoggerTarget | undefined;
  private readonly _fields: LogFields;
  private readonly _tags: readonly string[];
  private _sw: LevelSwitch | undefined;

  /** @internal */
  constructor(
    state: LogState,
    target: LoggerTarget | undefined,
    fields: LogFields,
    tags: readonly string[],
  ) {
    this._state = state;
    this._target = target;
    this._fields = fields;
    this._tags = tags;
  }

  /** The name of the logger, read when it is needed (FQNs are never cached). */
  get name(): string | undefined {
    const target = this._target;
    if (target === undefined) {
      return undefined;
    }
    return typeof target === 'string' ? target : nameOf(target);
  }

  /** A logger named after a class, a function, an object or a plain name; it keeps fields and tags. */
  named(target: LoggerTarget): Logger {
    return new Logger(this._state, target, this._fields, this._tags);
  }

  /** A logger that adds fixed fields to every line, e.g. `{ module: 'billing' }`; never per-call values. */
  child(fields: LogFields): Logger {
    return new Logger(this._state, this._target, { ...this._fields, ...fields }, this._tags);
  }

  /** A logger whose lines carry tags, e.g. `audit`; providers can take or leave them by tag. */
  tagged(...tags: string[]): Logger {
    return new Logger(this._state, this._target, this._fields, [...this._tags, ...tags]);
  }

  /** Whether a line of the level is written; check it before preparing several lines. */
  isEnabled(level: LineLevel): boolean {
    const sw = this._switch();
    if (!sw.isBuilt) {
      build(this._state, sw);
    }
    return sw.fns[level] !== NOOP;
  }

  /** Writes at `trace`: very detailed flow; never on in production. Nothing when it is off. */
  get trace(): LogMethod {
    return this._switch().fns.trace;
  }

  /** Writes at `debug`: details for troubleshooting; off in production. */
  get debug(): LogMethod {
    return this._switch().fns.debug;
  }

  /** Writes at `info`: important business and lifecycle events. */
  get info(): LogMethod {
    return this._switch().fns.info;
  }

  /** Writes at `warn`: something unexpected that was handled. */
  get warn(): LogMethod {
    return this._switch().fns.warn;
  }

  /** Writes at `error`: a unit of work failed and needs attention; with the error that made it fail. */
  get error(): LogMethod {
    return this._switch().fns.error;
  }

  /** Writes at `fatal`: the process cannot go on; with the error that ends it. */
  get fatal(): LogMethod {
    return this._switch().fns.fatal;
  }

  /**
   * Writes a duration at the level of its kind: `expected` at `debug`, `info`, `warn` and
   * `error` at their own level.
   */
  duration(message: string, durationMs: number, kind: DurationKind, fields?: LazyFields): void {
    this._write(DURATION_LEVELS[kind], message, fields === undefined ? [] : [fields], durationMs);
  }

  /** The switch of this logger's name, found once and kept. */
  private _switch(): LevelSwitch {
    this._sw ??= switchOf(this._state, this.name ?? '');
    return this._sw;
  }

  /** Writes a line of a level that is on; the writers of the switches call it. */
  private _line(level: LineLevel, message: string, args: readonly unknown[]): void {
    emit(this._state, this._build(level, message, args, undefined));
  }

  static {
    // The writers and resolvers of the switches, made here so they may call `_line`.
    WRITERS = Object.fromEntries(
      LINE_LEVELS.map((level): [LineLevel, LineWrite] => [
        level,
        function write(this: Logger, message: string, ...args: unknown[]): void {
          this._line(level, message, args);
        },
      ]),
    ) as Record<LineLevel, LineWrite>;
    RESOLVERS = Object.fromEntries(
      LINE_LEVELS.map((level): [LineLevel, LineWrite] => [
        level,
        function resolve(this: Logger, message: string, ...args: unknown[]): void {
          if (this.isEnabled(level)) {
            this._line(level, message, args);
          }
        },
      ]),
    ) as Record<LineLevel, LineWrite>;
  }

  private _write(
    level: LineLevel,
    message: string,
    args: readonly unknown[],
    durationMs?: number,
  ): void {
    if (!this.isEnabled(level)) {
      return;
    }
    emit(this._state, this._build(level, message, args, durationMs));
  }

  private _build(
    level: LineLevel,
    message: string,
    args: readonly unknown[],
    durationMs: number | undefined,
  ): LogRecord {
    let error: unknown = NO_ERROR;
    let fields: unknown;
    if (args.length >= 2) {
      [error, fields] = args;
    } else if (args.length === 1) {
      const [arg] = args;
      // Objects and functions are fields; an error or a thrown value of another kind is the error.
      const isFields =
        typeof arg === 'function' ||
        (typeof arg === 'object' && arg !== null && !(arg instanceof Error));
      if (isFields) {
        fields = arg;
      } else {
        error = arg;
      }
    }
    const problems: string[] = [];
    const { options } = valueSetup(this._state);
    const track: LogValueTrack = { isTruncated: false };
    if (typeof fields === 'function') {
      try {
        fields = (fields as () => unknown)();
      } catch (e) {
        problems.push(`fields: ${e instanceof Error ? e.message : String(e)}`);
        fields = undefined;
      }
    }
    const merged =
      typeof fields === 'object' && fields !== null
        ? toLogFields({ ...this._fields, ...(fields as LogFields) }, options, track)
        : toLogFields(this._fields, options, track);
    const name = this.name;
    const context = readContext();
    let mapped: Readonly<Record<string, unknown>> | undefined;
    if (context !== undefined) {
      const result = effectiveSchema(this._state).$leyyo.mapRecord(contextReader(), (value) =>
        toLogValue(value, options, track),
      );
      mapped = result.values;
      if (result.problem !== undefined) {
        problems.push(`mapContext: ${result.problem}`);
      }
    }
    const attributes = context === undefined ? undefined : callAttributes.read();
    return {
      level,
      time: new Date(),
      ...(name === undefined ? {} : { logger: name }),
      message,
      ...(merged === undefined ? {} : { fields: merged }),
      ...(error === NO_ERROR ? {} : { error: toLoggedError(error, name, options, track) }),
      ...(durationMs === undefined ? {} : { durationMs }),
      ...(context === undefined ? {} : { context }),
      ...(mapped === undefined ? {} : { mapped }),
      ...(attributes === undefined || Object.keys(attributes).length === 0 ? {} : { attributes }),
      ...(this._tags.length === 0 ? {} : { tags: this._tags }),
      ...(track.isTruncated ? { truncated: true as const } : {}),
      ...(problems.length === 0 ? {} : { problems }),
    };
  }
}

/** The context of the active call scope, if any. */
function readContext(): LogContext | undefined {
  const scope = callScope();
  if (!scope?.isActive) {
    return undefined;
  }
  const path = scope.contextPath;
  const trace = tracing.activeIds();
  return Object.fromEntries(
    Object.entries({
      kind: scope.kind,
      contextId: scope.contextId,
      // The path of a context without parents only repeats its id.
      contextPath: path !== undefined && path.length > 1 ? path : undefined,
      correlationId: scope.correlationId,
      traceId: trace?.traceId,
      spanId: trace?.spanId,
    }).filter(([, value]) => value !== undefined),
  );
}

/**
 * Reads context values for `mapContext`; personal data comes back masked. A call field that names
 * an attribute is written by the logger itself under that name, so mapping it again is refused.
 */
function contextReader(): ContextReader {
  return (key) => {
    const attribute = callAttributes.attributeOf(key);
    if (attribute !== undefined) {
      throw new DeveloperError(
        'leyyo.core.log.attribute-mapped',
        `${key.fqn} is written to every line as "${attribute}" already; leave it out of mapContext`,
        {
          key: key.fqn,
          attribute,
          hint: 'Call fields that name an attribute are written to every line by the logger, so a value never has two names.',
          fix: `Remove ${key.fqn} from the mapContext of the log schema; the line already carries it as "${attribute}".`,
        },
      );
    }
    const scope = callScope();
    if (scope?.isPii?.(key) === true) {
      return scope.has(key) ? REDACTED : undefined;
    }
    return scope?.find(key);
  };
}

function logSettings(): LogConfig | undefined {
  try {
    return config.isLoaded ? config.get(LogConfig) : undefined;
  } catch {
    return undefined;
  }
}

function isLocal(): boolean {
  try {
    return config.isLoaded && config.get(CommonConfig).isLocal;
  } catch {
    return false;
  }
}

function effectiveFormat(state: LogState): LogFormat {
  return state.format ?? logSettings()?.format ?? (isLocal() ? 'text' : 'json');
}

function effectiveSchema(state: LogState): LineSchema {
  return state.schema ?? LEYYO_SHAPE;
}

/**
 * The console, written to when no writer is attached (and for lines a writer cannot write): no
 * provider, part of the logger itself.
 */
const CONSOLE_OUTPUT: LineWriter = {
  label: 'console',
  formats: ['json', 'text'],
  supports: () => true,
  $leyyo: {
    accept(line, format) {
      const text = format === 'json' ? lineToJson(line) : line.text();
      const level = line.record.level;
      if (level === 'error' || level === 'fatal') {
        console.error(text);
      } else if (level === 'warn') {
        console.warn(text);
      } else {
        console.log(text);
      }
    },
  },
  flush: () => Promise.resolve(),
};

/** The core's own JSON shape, used when no schema is attached; it maps no context values. */
const LEYYO_SHAPE: LineSchema = {
  tech: 'leyyo',
  toObject: leyyoObject,
  $leyyo: { mapRecord: () => ({ values: undefined }) },
};

/** Collects the records of a test instead of writing them. */
function captureWriter(records: LogRecord[]): LineWriter {
  return {
    label: 'capture',
    formats: ['json', 'text'],
    supports: () => true,
    $leyyo: {
      accept(line) {
        records.push(line.record);
      },
    },
    flush: () => Promise.resolve(),
  };
}

/** The PII keys, limits and stack shortening of the current settings; built once per version. */
function valueSetup(state: LogState): ValueSetup {
  const settings = logSettings();
  const cached = state.valueCache;
  if (cached?.version === state.version && cached.settings === settings) {
    return cached.values;
  }
  const keys = new Set(
    [
      ...BUILTIN_PII_KEYS,
      ...(settings?.piiKeys ?? []),
      ...state.codePiiKeys,
      ...state.otaPiiKeys,
    ].map((key) => key.toLowerCase()),
  );
  const limits: Record<string, number> = { ...DEFAULT_LOG_LIMITS };
  for (const key of LIMIT_KEYS) {
    const value = state.limits?.[key] ?? settings?.[key];
    if (value !== undefined && value > 0) {
      limits[key] = value;
    }
  }
  const letters = new Map<string, string>(Object.entries(settings?.shortcuts ?? {}));
  for (const [letter, scope] of state.shortcuts) {
    letters.set(letter, scope);
  }
  const scopes = new Map<string, string>();
  for (const [letter, scope] of letters) {
    if (SHORTCUT_LETTER.test(letter) && SCOPE_NAME.test(scope) && scope !== 'leyyo') {
      scopes.set(`@${scope}`, `#${letter}`);
    }
  }
  scopes.set('@leyyo', '#_');
  const prefixes = [...(settings?.stackPrefixes ?? []), ...state.stackPrefixes]
    .map((prefix) => (prefix.endsWith('/') ? prefix : `${prefix}/`))
    .sort((a, b) => b.length - a.length);
  const shortener = new StackShortener({
    prefixes,
    isCompact: state.stackCompact ?? settings?.stackCompact ?? true,
    scopes,
    stripDirs: state.stackStripDirs ?? settings?.stackStripDirs ?? ['dist', 'src'],
  });
  const values: ValueSetup = {
    options: {
      isPiiKey: (key) => keys.has(key),
      limits: limits as unknown as LogLimits,
      shortenStack: (stack) => shortener.shorten(stack),
    },
    shortener,
  };
  state.valueCache = { version: state.version, settings, values };
  return values;
}

/** The level rules of every layer, the later layer winning on the same key. */
function currentRules(state: LogState): Map<string, LevelRule> {
  const settings = logSettings();
  if (state.cache.version === state.version && state.cache.settings === settings) {
    return state.cache.rules;
  }
  const rules = new Map<string, LevelRule>();
  rules.set('*', {
    key: '*',
    level: settings?.level ?? 'info',
    source: settings === undefined ? 'default' : 'env',
  });
  for (const [key, level] of Object.entries(settings?.levels ?? {})) {
    if (LEVEL_KEY.test(key)) {
      rules.set(key, { key, level, source: 'env' });
    }
  }
  for (const [layer, levels] of [
    ['code', state.codeLevels],
    ['ota', state.otaLevels],
  ] as const) {
    for (const [key, level] of levels) {
      rules.set(key, { key, level, source: layer });
    }
  }
  state.cache = { version: state.version, settings, rules };
  return rules;
}

/** The longest rule that matches a name: the name itself, a `prefix.*`, then `*`. */
function matchRule(name: string, rules: ReadonlyMap<string, LevelRule>): LevelRule {
  let best: LevelRule = rules.get('*') ?? { key: '*', level: 'info', source: 'default' };
  let bestLength = -1;
  for (const rule of rules.values()) {
    const key = rule.key;
    let length = -1;
    if (key === name) {
      length = key.length + 1;
    } else if (key.endsWith('.*')) {
      const base = key.slice(0, -2);
      if (name === base || name.startsWith(`${base}.`)) {
        length = base.length;
      }
    }
    if (length > bestLength) {
      best = rule;
      bestLength = length;
    }
  }
  return best;
}

/** Applies a patch to one layer; returns the rejected keys. */
function patchLevels(state: LogState, layer: Map<string, LogLevel>, patch: LevelPatch): string[] {
  const rejected: string[] = [];
  for (const [key, level] of Object.entries(patch)) {
    const isValid =
      LEVEL_KEY.test(key) &&
      (level === null || (LogLevelItems as readonly string[]).includes(level));
    if (!isValid) {
      rejected.push(key);
    } else if (level === null) {
      layer.delete(key);
    } else {
      layer.set(key, level);
    }
  }
  bump(state);
  return rejected;
}

/** A line of a record: its JSON and text forms are built once, when a provider asks. */
function toLine(record: LogRecord, schema: LineSchema): LogLine {
  let json: Readonly<Record<string, unknown>> | undefined;
  let text: string | undefined;
  return {
    record,
    json: () => (json ??= schema.toObject(record)),
    text: () => (text ??= renderText(record)),
  };
}

/** Hands a record to the writer, or keeps it back while the application starts. */
function emit(state: LogState, record: LogRecord): void {
  if (state.held !== undefined) {
    state.held.push(record);
    if (state.held.length > MAX_HELD) {
      state.held.shift();
    }
    return;
  }
  deliver(state, record);
}

function deliver(state: LogState, record: LogRecord): void {
  const format = effectiveFormat(state);
  const schema = effectiveSchema(state);
  const line = toLine(record, schema);
  const writer = state.writer ?? CONSOLE_OUTPUT;
  try {
    if (writer.supports(format, schema.tech)) {
      writer.$leyyo.accept(line, format);
    } else if (writer.formats.includes('text')) {
      warnOnce(state, writer, format, schema);
      writer.$leyyo.accept(line, 'text');
    } else {
      // The writer cannot write anything readable here: the line goes to the console.
      warnOnce(state, writer, format, schema);
      CONSOLE_OUTPUT.$leyyo.accept(line, 'text');
    }
  } catch {
    // A broken writer must not break the caller.
  }
  state.lines += 1;
}

function warnOnce(
  state: LogState,
  provider: LineWriter,
  format: LogFormat,
  schema: LineSchema,
): void {
  const key = `${provider.label}/${format}/${schema.tech}`;
  if (state.warned.has(key)) {
    return;
  }
  state.warned.add(key);
  const record: LogRecord = {
    level: 'warn',
    time: new Date(),
    logger: 'leyyo.core.Logger',
    message: 'log writer cannot write the format; text is written instead',
    fields: { writer: provider.label, format, schema: schema.tech },
  };
  CONSOLE_OUTPUT.$leyyo.accept(toLine(record, schema), 'text');
}

/**
 * The members of `RootLogger` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface RootLoggerLeyyo {
  /** Puts the log writer to work; the `log-writer` area calls it when a writer is attached. */
  attachWriter(writer: LogWriterProvider): void;
  /** Puts the schema to work; the `log-schema` area calls it when a schema is attached. */
  attachSchema(schema: LogSchemaProvider): void;
  /** Keeps lines back until the config is loaded and the writer attached; the lifecycle does it. */
  hold(): void;
  /** Writes the lines kept back by `hold`, now with the writer and format set up. */
  release(): void;
}

/**
 * The logger of the process (`logger.named(OrderService)` for a class's own logger) and the
 * place its format, levels and limits are set; its writer and schema are providers. Without
 * them, lines go to the console in the core's own `leyyo` shape.
 */
export class RootLogger extends Logger {
  private _view: RootLoggerLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): RootLoggerLeyyo {
    this._view ??= {
      attachWriter: (writer) => {
        this._attachWriter(writer);
      },
      attachSchema: (schema) => {
        this._attachSchema(schema);
      },
      hold: () => {
        this._hold();
      },
      release: () => {
        this._release();
      },
    };
    return this._view;
  }

  private readonly _rootState: LogState;

  /** Changes made over the air: they win over the environment and the code. */
  readonly ota = {
    /**
     * Applies level rules key by key: a level sets the rule, `null` removes the OTA rule (the
     * code or environment rule applies again). Invalid keys or levels are skipped and logged;
     * the change itself is logged with its actor. Returns the rejected keys.
     */
    setLevels: (patch: LevelPatch, change: OtaChange): readonly string[] => {
      const rejected = patchLevels(this._rootState, this._rootState.otaLevels, patch);
      this._logChange('ota', patch, rejected, change);
      return rejected;
    },
    /**
     * Adds PII keys (`true`) or removes keys OTA added before (`null`); keys of the environment,
     * the code or the built-in list cannot be removed, so OTA only widens the masking. Invalid
     * entries are skipped and logged; the change is logged with its actor. Returns the rejected
     * keys.
     */
    setPiiKeys: (patch: PiiKeyPatch, change: OtaChange): readonly string[] => {
      const state = this._rootState;
      const rejected: string[] = [];
      // OTA data comes from outside: the values are checked, whatever the type says.
      for (const [key, value] of Object.entries(patch as Readonly<Record<string, unknown>>)) {
        const name = key.trim().toLowerCase();
        if (name === '' || (value !== true && value !== null)) {
          rejected.push(key);
        } else if (value) {
          state.otaPiiKeys.add(name);
        } else {
          state.otaPiiKeys.delete(name);
        }
      }
      bump(state);
      const log = this.named('leyyo.core.Logger');
      if (rejected.length > 0) {
        log.error('invalid PII keys skipped', { rejected });
      }
      log.info('log PII keys changed', {
        actor: change.actor,
        reason: change.reason,
        changes: Object.fromEntries(
          Object.entries(patch).filter(([key]) => !rejected.includes(key)),
        ),
      });
      return rejected;
    },
  };

  /** @internal */
  constructor(state: LogState) {
    super(state, undefined, {}, []);
    this._rootState = state;
    // A change of the config values (LOG_LEVEL, LOG_LEVELS) rebuilds the switches on their next use.
    configCommits.on(() => {
      invalidate(state);
    });
  }

  /** The attached writer every line goes to; `undefined` while lines go to the console. */
  get writer(): LogWriterProvider | undefined {
    const writer = this._rootState.writer;
    return writer instanceof LogWriterProvider ? writer : undefined;
  }

  /**
   * The format lines are written in: code, else `LOG_FORMAT`, else `text` on a developer
   * machine and `json` elsewhere.
   */
  get format(): LogFormat {
    return effectiveFormat(this._rootState);
  }

  /** The attached schema of JSON lines; `undefined` while they have the core's own `leyyo` shape. */
  get schema(): LogSchemaProvider | undefined {
    return this._rootState.schema;
  }

  /**
   * Puts the log writer to work; `provider.define` calls it after its checks.
   * @internal
   */
  private _attachWriter(writer: LogWriterProvider): void {
    this._rootState.writer = writer;
  }

  /**
   * Puts the schema to work; `provider.define` calls it after its checks.
   * @internal
   */
  private _attachSchema(schema: LogSchemaProvider): void {
    this._rootState.schema = schema;
  }

  /**
   * Sets the format in code, once; it wins over `LOG_FORMAT`.
   * @throws {DeveloperError} `leyyo.core.log.already-set`.
   */
  setFormat(format: LogFormat): this {
    if (this._rootState.format !== undefined) {
      throw alreadySet('format', 'setFormat');
    }
    this._rootState.format = format;
    return this;
  }

  /**
   * Sets level rules in code, key by key (`*` for the general level, `prefix.*`, a name; `null`
   * removes a code rule); they win over the environment, OTA wins over them. Invalid keys or
   * levels are skipped and logged. Returns the rejected keys.
   */
  setLevels(patch: LevelPatch): readonly string[] {
    const rejected = patchLevels(this._rootState, this._rootState.codeLevels, patch);
    if (rejected.length > 0) {
      this._logChange('code', patch, rejected, undefined);
    }
    return rejected;
  }

  /** Removes every rule of a layer; the layers below apply again. */
  resetLevels(layer: 'code' | 'ota'): this {
    (layer === 'code' ? this._rootState.codeLevels : this._rootState.otaLevels).clear();
    bump(this._rootState);
    return this;
  }

  /** Adds keys masked everywhere (compared without case); they join the built-in list and `LOG_PII_KEYS`. */
  addPiiKeys(keys: readonly string[]): this {
    for (const key of keys) {
      if (key.trim() !== '') {
        this._rootState.codePiiKeys.add(key.trim().toLowerCase());
      }
    }
    bump(this._rootState);
    return this;
  }

  /** Every key masked everywhere, with where it comes from. */
  piiKeys(): readonly PiiKey[] {
    const state = this._rootState;
    const out = new Map<string, PiiKeySource>();
    const add = (keys: Iterable<string>, source: PiiKeySource) => {
      for (const key of keys) {
        const name = key.toLowerCase();
        if (!out.has(name)) {
          out.set(name, source);
        }
      }
    };
    add(BUILTIN_PII_KEYS, 'builtin');
    add(logSettings()?.piiKeys ?? [], 'env');
    add(state.codePiiKeys, 'code');
    add(state.otaPiiKeys, 'ota');
    return [...out].map(([key, source]) => ({ key, source }));
  }

  /**
   * Sets the size limits in code, once; the ones left out keep `LOG_MAX_*` or the default.
   * @throws {DeveloperError} `leyyo.core.log.already-set`, `leyyo.core.log.invalid-limit`.
   */
  setLimits(limits: Partial<LogLimits>): this {
    if (this._rootState.limits !== undefined) {
      throw alreadySet('limits', 'setLimits');
    }
    for (const [key, value] of Object.entries(limits)) {
      if (!Number.isInteger(value) || value <= 0) {
        throw new DeveloperError(
          'leyyo.core.log.invalid-limit',
          `Log limit ${key} must be a positive integer`,
          {
            key,
            hint: 'Log size limits count characters, items or levels, so only whole numbers above zero cut anything.',
            fix: `Give ${key} a positive integer in logger.setLimits({ ${key}: ... }), or leave it out for LOG_MAX_* or the default.`,
          },
        );
      }
    }
    this._rootState.limits = limits;
    bump(this._rootState);
    return this;
  }

  /**
   * Writes an npm scope as a letter in stacks: `addShortcut('m', 'mercedes')` writes
   * `@mercedes/` as `#m/`; `@leyyo` is always `#_`.
   * @throws {DeveloperError} `leyyo.core.log.invalid-shortcut`, `leyyo.core.log.duplicate-shortcut`.
   */
  addShortcut(letter: string, scope: string): this {
    const name = scope.startsWith('@') ? scope.slice(1) : scope;
    if (!SHORTCUT_LETTER.test(letter) || !SCOPE_NAME.test(name) || name === 'leyyo') {
      throw new DeveloperError(
        'leyyo.core.log.invalid-shortcut',
        'A stack shortcut is one letter a-z for an npm scope other than leyyo',
        {
          letter,
          scope,
          hint: 'Stacks write a scope as #<letter>/; #_ is kept for @leyyo, and longer marks would not be short.',
          fix: "Give one lowercase letter and a scope name: logger.addShortcut('m', 'mercedes').",
        },
      );
    }
    const shortcuts = this._rootState.shortcuts;
    const taken = [...shortcuts].find(([l, s]) => l === letter || s === name);
    if (taken !== undefined) {
      throw new DeveloperError(
        'leyyo.core.log.duplicate-shortcut',
        `#${taken[0]} already stands for @${taken[1]}`,
        {
          letter,
          scope: name,
          hint: 'A shortcut stands for one scope and a scope has one shortcut, so stacks read back without doubt.',
          fix: `Keep the shortcut #${taken[0]} for @${taken[1]}, or give @${name} a letter no other scope has.`,
        },
      );
    }
    shortcuts.set(letter, name);
    bump(this._rootState);
    return this;
  }

  /** Adds a path prefix of the project, written as `~/` in stacks (the working directory is added by default). */
  addStackPrefix(prefix: string): this {
    if (prefix !== '' && !this._rootState.stackPrefixes.includes(prefix)) {
      this._rootState.stackPrefixes.push(prefix);
      bump(this._rootState);
    }
    return this;
  }

  /**
   * Sets in code, once, whether `node_modules/` is written as `$/` (true by default).
   * @throws {DeveloperError} `leyyo.core.log.already-set`.
   */
  setStackCompact(isCompact: boolean): this {
    if (this._rootState.stackCompact !== undefined) {
      throw alreadySet('stack compact setting', 'setStackCompact');
    }
    this._rootState.stackCompact = isCompact;
    bump(this._rootState);
    return this;
  }

  /**
   * Sets in code, once, the folders dropped at the start of the project's and the scoped
   * packages' stack paths (`dist` and `src` by default; never `bin`).
   * @throws {DeveloperError} `leyyo.core.log.already-set`.
   */
  setStackStripDirs(dirs: readonly string[]): this {
    if (this._rootState.stackStripDirs !== undefined) {
      throw alreadySet('stack strip folders', 'setStackStripDirs');
    }
    this._rootState.stackStripDirs = [...dirs];
    bump(this._rootState);
    return this;
  }

  /** What the stack shortcuts stand for: `~=/srv/app/, $=node_modules, #m=@mercedes, #_=@leyyo`. */
  stackLegend(): string {
    return valueSetup(this._rootState).shortener.legend();
  }

  /** The names of the loggers used so far, sorted; the hub declares them. */
  names(): readonly string[] {
    return [...this._rootState.switches.keys()].filter((n) => n !== '').sort();
  }

  /** The rules in effect, one per key, with the layer each comes from. */
  levels(): readonly LevelRule[] {
    return [...currentRules(this._rootState).values()];
  }

  /** The level of a logger name and the rule it comes from. */
  levelOf(name: string): LevelMatch {
    const rule = matchRule(name, currentRules(this._rootState));
    return { level: rule.level, matchedBy: rule.key, source: rule.source };
  }

  /**
   * Checks that the writer can write the format and schema in effect and that the log settings
   * are valid. The lifecycle calls it once the config is loaded. On a developer machine the
   * problems are only logged (the writer writes text instead).
   * @throws {DeveloperError} `leyyo.core.log.unsupported` elsewhere.
   */
  verify(): void {
    const state = this._rootState;
    const problems: string[] = [];
    const settings = logSettings();
    const format = effectiveFormat(state);
    const schema = effectiveSchema(state);
    const writer = state.writer ?? CONSOLE_OUTPUT;
    if (!writer.supports(format, schema.tech)) {
      const what = format === 'json' ? `json in schema "${schema.tech}"` : format;
      problems.push(`log writer "${writer.label}" cannot write ${what}`);
    }
    for (const key of Object.keys(settings?.levels ?? {})) {
      if (!LEVEL_KEY.test(key)) {
        problems.push(`LOG_LEVELS key "${key}" is not *, a name or a prefix ending with .*`);
      }
    }
    for (const [letter, scope] of Object.entries(settings?.shortcuts ?? {})) {
      if (!SHORTCUT_LETTER.test(letter) || !SCOPE_NAME.test(scope) || scope === 'leyyo') {
        problems.push(`LOG_SHORTCUTS entry "${letter}=${scope}" is not a letter a-z for a scope`);
      }
    }
    this.named('leyyo.core.Logger').info('log stack shortcuts', { legend: this.stackLegend() });
    if (problems.length === 0) {
      return;
    }
    if (!isLocal()) {
      throw new DeveloperError('leyyo.core.log.unsupported', problems.join('; '), {
        problems,
        hint: 'The log setup is checked once the config is loaded; on a server a writer that cannot write the format would lose lines.',
        fix: 'Pick a format and schema the writer supports (setFormat, LOG_FORMAT, the log schema), and correct the LOG_LEVELS and LOG_SHORTCUTS entries named in the message.',
      });
    }
    const log = this.named('leyyo.core.Logger');
    for (const problem of problems) {
      log.warn('log setup problem', { problem });
    }
  }

  /** Waits until the writer has written the lines handed over so far. */
  async flush(): Promise<void> {
    await this._rootState.writer?.flush().catch(() => undefined);
  }

  /** What the logger has done so far. */
  status(): LogStatus {
    return { lines: this._rootState.lines };
  }

  /**
   * Keeps lines back until `release`, so lines written while the application starts are
   * written by the writer and in the format it sets up. The lifecycle does it; at most 1000
   * lines are kept, the oldest are dropped.
   * @internal
   */
  private _hold(): void {
    this._rootState.held ??= [];
  }

  /**
   * Writes the lines kept back by `hold`, now with the writer and format set up.
   * @internal
   */
  private _release(): void {
    const held = this._rootState.held;
    this._rootState.held = undefined;
    for (const record of held ?? []) {
      deliver(this._rootState, record);
    }
  }

  /** Collects every line in the returned array instead of writing it. Only for tests. */
  $testCapture(): LogRecord[] {
    const records: LogRecord[] = [];
    this._rootState.writer = captureWriter(records);
    provider.$testClear('log-writer');
    this._rootState.held = undefined;
    return records;
  }

  /**
   * Back to the console and the `leyyo` shape (no writer, no schema), the default format, no code
   * or OTA levels.
   * Only for tests.
   */
  $testReset(): void {
    const state = this._rootState;
    state.writer = undefined;
    state.schema = undefined;
    provider.$testClear('log-writer');
    provider.$testClear('log-schema');
    state.format = undefined;
    state.codeLevels.clear();
    state.otaLevels.clear();
    bump(state);
    state.held = undefined;
    state.warned.clear();
    state.lines = 0;
    state.codePiiKeys.clear();
    state.otaPiiKeys.clear();
    state.limits = undefined;
    state.shortcuts.clear();
    state.stackPrefixes.length = 0;
    state.stackCompact = undefined;
    state.stackStripDirs = undefined;
    state.valueCache = undefined;
  }

  private _logChange(
    source: 'code' | 'ota',
    patch: LevelPatch,
    rejected: readonly string[],
    change: OtaChange | undefined,
  ): void {
    const log = this.named('leyyo.core.Logger');
    if (rejected.length > 0) {
      log.error('invalid log level rules skipped', {
        source,
        rejected: Object.fromEntries(rejected.map((key) => [key, String(patch[key])])),
      });
    }
    if (change !== undefined) {
      log.info('log levels changed', {
        source,
        actor: change.actor,
        reason: change.reason,
        changes: Object.fromEntries(
          Object.entries(patch).filter(([key]) => !rejected.includes(key)),
        ),
      });
    }
  }
}

function alreadySet(what: string, method: string): DeveloperError {
  return new DeveloperError('leyyo.core.log.already-set', `The log ${what} can be set only once`, {
    setting: what,
    hint: 'Log settings in code are set once, at the start, so a second call never silently replaces the first.',
    fix: `Call logger.${method}(...) once, at the start of the application, and remove the other call.`,
  });
}

const LOGGER_KEY = Symbol.for('leyyo.core.logger');

/** A fresh logger state: no writer and no schema, so lines go to the console. */
function createState(): LogState {
  return {
    writer: undefined,
    schema: undefined,
    format: undefined,
    codeLevels: new Map(),
    otaLevels: new Map(),
    version: 0,
    cache: { version: -1, settings: undefined, rules: new Map() },
    switches: new Map(),
    held: undefined,
    warned: new Set(),
    lines: 0,
    codePiiKeys: new Set(),
    otaPiiKeys: new Set(),
    limits: undefined,
    shortcuts: new Map(),
    stackPrefixes: [],
    stackCompact: undefined,
    stackStripDirs: undefined,
    valueCache: undefined,
  };
}

/** The logger of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const logger: RootLogger = ((globalThis as Record<symbol, RootLogger | undefined>)[
  LOGGER_KEY
] ??= new RootLogger(createState()));

provider.defineArea<LogWriterProvider>({
  area: 'log-writer',
  base: LogWriterProvider,
  onAttach: (writer) => {
    logger.$leyyo.attachWriter(writer);
  },
});

provider.defineArea<LogSchemaProvider>({
  area: 'log-schema',
  base: LogSchemaProvider,
  onAttach: (schema) => {
    logger.$leyyo.attachSchema(schema);
  },
});

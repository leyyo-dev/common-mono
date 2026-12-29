import { CommonConfig } from '../config/common.config.ts';
import { configCommits } from '../config/commit-signal.ts';
import { config } from '../config/engine.ts';
import { DeveloperError, setPublicParamsMasker } from '../errors/base.error.ts';
import { errorOrigin } from '../errors/error-origin.ts';
import type { DurationKind } from '../handler/duration.ts';
import { callScope } from '../handler/scope.ts';
import { callAttributes } from '../asl/call-attributes.ts';
import { tracing } from '../asl/tracing.ts';
import { provider } from '../provider/pool.ts';
import { nameOf } from '../registry/fqn.ts';
import { LogConfig } from '../config/log.config.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import { developerSink } from './developer-sink.ts';
import { setOwn } from '../errors/param-tool.ts';
import { isLevelOn, type LineLevel } from './level.ts';
import type { LogFormat } from './log-format.ts';
import type { LogLevel } from './log-level.ts';
import { lineToJson, LogWriterProvider, type LogLine } from './provider.ts';
import type { LogContext, LogRecord } from './record.ts';
import { leyyoObject, LogSchemaProvider, type LogContextReader } from './schema.ts';
import { renderText } from './text.ts';
import {
  BUILTIN_PII_KEYS,
  DEFAULT_LOG_LIMITS,
  isPiiKeyName,
  REDACTED,
  toLogFields,
  toLoggedError,
  toLogValue,
  type LoggedError,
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

/**
 * Rules a log package adds to the logger: levels per logger name and more PII keys. Without them
 * every logger has the general level (`LOG_LEVEL`) and the PII keys are the built-in list,
 * `LOG_PII_KEYS` and `addPiiKeys`.
 */
export interface LogRules {
  /** The level of a logger name; `undefined` leaves it to the general level. */
  levelOf(name: string): LogLevel | undefined;
  /** More keys masked in every line. */
  piiKeys(): readonly string[];
  /**
   * Whether levels per call exist (log-69): only then does a level that is off for a logger ask
   * `callLevelOf` on its lines; without them a line takes no extra step.
   */
  hasCallRules?(): boolean;
  /**
   * The level the running call gives a logger name (log-69): more verbose than its own only;
   * `undefined` outside a call, for a call no rule matches, and for the audit loggers.
   */
  callLevelOf?(name: string): LogLevel | undefined;
}

/** Where a PII key comes from. */
export type PiiKeySource = 'builtin' | 'env' | 'code' | 'rules';

/** One PII key and where it comes from. */
export interface PiiKey {
  readonly key: string;
  readonly source: PiiKeySource;
}

/** What the logger has done so far. */
export interface LogStatus {
  /** Lines the writer took. */
  readonly lines: number;
  /** Lines the writer threw on; they went to the console instead. */
  readonly failed: number;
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
  /**
   * The format the sources give before the config loads (`LOG_FORMAT`, `IS_LOCAL`), read once:
   * forgotten when the config commits, when the start holds or releases its lines, and on reset.
   */
  peekedFormat: LogFormat | undefined;
  /** The rules of a log package; without them every logger has the general level. */
  rules: LogRules | undefined;
  /** Raised on every change of the settings in code; the value cache is valid for one version. */
  version: number;
  /** The level switch of every logger name; rebuilt after every change of the rules. */
  readonly switches: Map<string, LevelSwitch>;
  /** Lines kept back while the application starts (see `hold`). */
  held: LogRecord[] | undefined;
  readonly warned: Set<string>;
  lines: number;
  /** Lines the writer threw on (written to the console instead). */
  failed: number;
  readonly codePiiKeys: Set<string>;
  limits: Partial<LogLimits> | undefined;
  /** Letter → npm scope without `@`. */
  /** Shapes the stacks of errors in lines (a stack package); without it they stay as they are. */
  stackShaper: ((stack: string) => string) | undefined;
  valueCache: { version: number; settings: LogConfig | undefined; values: ValueSetup } | undefined;
}

/** How values of a line are built, for the settings of one version. */
interface ValueSetup {
  readonly options: LogValueOptions;
}

const NO_ERROR = Symbol('no-error');
/** The message of a line whose first argument is no text (`promise.catch(log.error)`). */
const NO_MESSAGE = 'an error without a message was logged';
const MAX_HELD = 1000;
/** The most loggers one logger keeps by name (`named`); more names get a new logger per call. */
const MAX_NAMED = 1000;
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
/** What a switch holds for a level that is off while levels per call exist: asks the call. */
let GATES: Readonly<Record<LineLevel, LineWrite>>;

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
  const threshold = state.rules?.levelOf(sw.name) ?? logSettings()?.level ?? 'info';
  const off = state.rules?.hasCallRules?.() === true ? GATES : undefined;
  const fns = {} as Record<LineLevel, LineWrite>;
  for (const level of LINE_LEVELS) {
    fns[level] = isLevelOn(level, threshold) ? WRITERS[level] : (off?.[level] ?? NOOP);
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
  /**
   * The fixed fields of `child`, one entry per call, merged when a line is built: a DTO given to
   * `child` keeps its class, so its masks (a spread would drop them).
   */
  private readonly _fields: readonly LogFields[];
  private readonly _tags: readonly string[];
  private _sw: LevelSwitch | undefined;
  /** The methods of the levels bound to this logger, for the switch functions they were made of. */
  private _bound: { fns: LevelSwitch['fns']; methods: Record<LineLevel, LogMethod> } | undefined;
  /** The loggers made by `named` with a plain name, one per name. */
  private _namedByName: Map<string, Logger> | undefined;
  /** The loggers made by `named` with a class, a function or an object, one per target. */
  private _namedByTarget: WeakMap<object, Logger> | undefined;

  /** @internal */
  constructor(
    state: LogState,
    target: LoggerTarget | undefined,
    fields: readonly LogFields[],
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

  /**
   * A logger named after a plain name (`'leyyo.billing.InvoiceService'`), or a class, a function or
   * an object (its FQN or name, read when it is needed); it keeps fields and tags. The same target
   * gives the same logger on every call, so a write never makes one.
   */
  named(target: LoggerTarget): Logger {
    if (typeof target !== 'string') {
      // Kept as long as the target lives; the name is still read when it is needed.
      const byTarget = (this._namedByTarget ??= new WeakMap<object, Logger>());
      let log = byTarget.get(target);
      if (log === undefined) {
        log = new Logger(this._state, target, this._fields, this._tags);
        byTarget.set(target, log);
      }
      return log;
    }
    const byName = (this._namedByName ??= new Map<string, Logger>());
    let log = byName.get(target);
    if (log === undefined) {
      log = new Logger(this._state, target, this._fields, this._tags);
      // Names are fixed texts of the code, a small set like the level switches kept per name; the
      // limit only guards against a name built per call, which then gets a logger of its own.
      if (byName.size < MAX_NAMED) {
        byName.set(target, log);
      }
    }
    return log;
  }

  /** A logger that adds fixed fields to every line, e.g. `{ module: 'billing' }`; never per-call values. */
  child(fields: LogFields): Logger {
    return new Logger(this._state, this._target, [...this._fields, snapshotOf(fields)], this._tags);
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
    const fn = sw.fns[level];
    return fn === GATES[level] ? this._isOnForCall(level) : fn !== NOOP;
  }

  /** Whether the running call's level (log-69) turns on a level that is off for this logger. */
  private _isOnForCall(level: LineLevel): boolean {
    const callLevel = this._state.rules?.callLevelOf?.(this.name ?? '');
    return callLevel !== undefined && isLevelOn(level, callLevel);
  }

  /** Writes at `trace`: very detailed flow; never on in production. Nothing when it is off. */
  get trace(): LogMethod {
    return this._method('trace');
  }

  /** Writes at `debug`: details for troubleshooting; off in production. */
  get debug(): LogMethod {
    return this._method('debug');
  }

  /** Writes at `info`: important business and lifecycle events. */
  get info(): LogMethod {
    return this._method('info');
  }

  /** Writes at `warn`: something unexpected that was handled. */
  get warn(): LogMethod {
    return this._method('warn');
  }

  /** Writes at `error`: a unit of work failed and needs attention; with the error that made it fail. */
  get error(): LogMethod {
    return this._method('error');
  }

  /** Writes at `fatal`: the process cannot go on; with the error that ends it. */
  get fatal(): LogMethod {
    return this._method('fatal');
  }

  /**
   * Writes a duration at the level of its kind: `expected` at `debug`, `info`, `warn` and
   * `error` at their own level.
   */
  duration(message: string, durationMs: number, kind: DurationKind, fields?: LazyFields): void {
    const level = DURATION_LEVELS[kind];
    // Checked before the list of the fields is made: a call's line is off in most runs.
    if (this.isEnabled(level)) {
      emit(
        this._state,
        this._safeBuild(level, message, fields === undefined ? [] : [fields], durationMs),
      );
    }
  }

  /**
   * The method of a level bound to this logger, so it may be passed on (`promise.catch(log.error)`: the
   * line says `NO_MESSAGE` and holds the error);
   * the bound methods are made once per state of the switch.
   */
  private _method(level: LineLevel): LogMethod {
    const fns = this._switch().fns;
    if (this._bound?.fns !== fns) {
      const methods = {} as Record<LineLevel, LogMethod>;
      for (const item of LINE_LEVELS) {
        const fn = fns[item];
        methods[item] = fn === NOOP ? NOOP : fn.bind(this);
      }
      this._bound = { fns, methods };
    }
    return this._bound.methods[level];
  }

  /** The switch of this logger's name, found once and kept. */
  private _switch(): LevelSwitch {
    this._sw ??= switchOf(this._state, this.name ?? '');
    return this._sw;
  }

  /** Writes a line of a level that is on; the writers of the switches call it. */
  private _line(level: LineLevel, message: string, args: readonly unknown[]): void {
    emit(this._state, this._safeBuild(level, message, args, undefined));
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
    GATES = Object.fromEntries(
      LINE_LEVELS.map((level): [LineLevel, LineWrite] => [
        level,
        function gate(this: Logger, message: string, ...args: unknown[]): void {
          if (this._isOnForCall(level)) {
            this._line(level, message, args);
          }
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

  /**
   * `_build`, never throwing: a value that throws while it is read (a getter, a Proxy, the stack
   * shaper, the message of an error) gives a minimal line with the problem, so a log call never
   * breaks its caller.
   */
  private _safeBuild(
    level: LineLevel,
    message: string,
    args: readonly unknown[],
    durationMs: number | undefined,
  ): LogRecord {
    if (typeof message !== 'string') {
      // `promise.catch(log.error)`: what was thrown stands where the message belongs.
      const [fields] = args;
      const isFields = typeof fields === 'object' && !(fields instanceof Error);
      return this._safeBuild(
        level,
        NO_MESSAGE,
        isFields ? [message, fields] : [message, undefined],
        durationMs,
      );
    }
    try {
      return this._build(level, message, args, durationMs);
    } catch (e) {
      let name: string | undefined;
      try {
        name = this.name;
      } catch {
        name = undefined;
      }
      return {
        level,
        time: new Date(),
        ...(name === undefined ? {} : { logger: name }),
        message,
        ...(durationMs === undefined ? {} : { durationMs }),
        problems: [`build: ${describeThrown(e)}`],
      };
    }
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
    } else if (args.length === 1 && args[0] !== undefined) {
      // An explicit `undefined` (`log.info('msg', maybeFields)`) is no fields and no error.
      const [arg] = args;
      // Objects and functions are fields; an error, a developer warning or a thrown value of
      // another kind is the error.
      const isFields =
        typeof arg === 'function' ||
        (typeof arg === 'object' &&
          arg !== null &&
          !(arg instanceof Error) &&
          !(arg instanceof DeveloperWarning));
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
        problems.push(`fields: ${describeThrown(e)}`);
        fields = undefined;
      }
    }
    // The fields stay as they were given: a DTO is masked by its class, never spread first.
    const merged = toLogFields(
      typeof fields === 'object' && fields !== null ? [...this._fields, fields] : this._fields,
      options,
      track,
    );
    const name = this.name;
    const context = readContext();
    let mapped: Readonly<Record<string, unknown>> | undefined;
    if (context !== undefined) {
      const clearValues = new Set<unknown>();
      const result = effectiveSchema(this._state).$leyyo.mapRecord(
        contextReader(clearValues),
        (value) =>
          toLogValue(value, clearValues.size === 0 ? options : { ...options, clearValues }, track),
      );
      mapped = result.values;
      if (result.problem !== undefined) {
        problems.push(`mapContext: ${result.problem}`);
      }
    }
    const own = merged === undefined ? undefined : callAttributes.take(merged);
    const attributes = {
      ...(context === undefined ? undefined : callAttributes.read()),
      ...own?.attributes,
    };
    if (error !== NO_ERROR) {
      // A developer error or warning on a line goes to the developer's to-dos too (common-1719).
      developerSink.offer(error);
    }
    return {
      level,
      time: new Date(),
      ...(name === undefined ? {} : { logger: name }),
      message,
      ...(own === undefined ? {} : { fields: own.fields }),
      ...(error === NO_ERROR
        ? {}
        : { error: withOrigin(toLoggedError(error, name, options, track), error, context) }),
      ...(durationMs === undefined ? {} : { durationMs }),
      ...(context === undefined ? {} : { context }),
      ...(mapped === undefined ? {} : { mapped }),
      ...(Object.keys(attributes).length === 0 ? {} : { attributes }),
      ...(this._tags.length === 0 ? {} : { tags: this._tags }),
      ...(track.isTruncated ? { truncated: true as const } : {}),
      ...(problems.length === 0 ? {} : { problems }),
    };
  }
}

/**
 * The own fields of an object as they are now, in an object of the same class: the fixed fields of
 * `child` do not change with their source, and a DTO keeps its class, so its masks.
 */
function snapshotOf(fields: LogFields): LogFields {
  const copy = Object.create(Object.getPrototypeOf(fields) as object | null) as Record<
    string,
    unknown
  >;
  for (const key of Object.keys(fields)) {
    setOwn(copy, key, fields[key]);
  }
  return copy;
}

/**
 * The logged error with the call it was created in, when that is not the call of the line. The
 * contexts of one flow share its correlation id, so an error of a forked context is not elsewhere.
 */
function withOrigin(
  logged: LoggedError,
  error: unknown,
  context: LogContext | undefined,
): LoggedError {
  const origin = errorOrigin.find(error);
  if (
    origin === undefined ||
    (context !== undefined &&
      (origin.contextId === context.contextId || origin.correlationId === context.correlationId))
  ) {
    return logged;
  }
  return { ...logged, origin };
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
 * Reads context values for `mapContext`; personal data comes back masked unless read clear, and a
 * value read clear is kept in `clearValues`, so the copy of the mapping leaves it unmasked. A call field that names
 * an attribute is written by the logger itself under that name, so mapping it again is refused.
 */
function contextReader(clearValues: Set<unknown>): LogContextReader {
  return (key, readOptions) => {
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
    if (
      scope?.isSecret?.(key) === true ||
      (scope?.isPii?.(key) === true && readOptions?.isClear !== true)
    ) {
      return scope.has(key) ? REDACTED : undefined;
    }
    const value = scope?.find(key);
    if (readOptions?.isClear === true && value !== undefined) {
      clearValues.add(value);
    }
    return value;
  };
}

function logSettings(): LogConfig | undefined {
  try {
    return config.isLoaded ? config.get(LogConfig) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `LOG_PII_KEYS` of the process, for the lines built before the config loads: a start-up line is
 * masked with the keys the application asked for, not only the built-in ones. Split as
 * `piiKeysOf` splits the loaded list, so every key takes effect before and after the config loads.
 */
function envPiiKeys(): string[] {
  const given = process.env['LOG_PII_KEYS'];
  return given === undefined ? [] : piiKeysOf([given]);
}

/**
 * The keys of `LOG_PII_KEYS`. The config reads a list with `;` between its items
 * (`iban;taxNo`); a `,` separates keys too (`iban,taxNo`, `iban, taxNo`), so a list written either
 * way never becomes one key that matches nothing. A key never holds either character.
 */
function piiKeysOf(items: readonly string[]): string[] {
  return items
    .flatMap((item) => item.split(/[;,]/))
    .map((k) => k.trim())
    .filter((k) => k !== '');
}

function isLocal(): boolean {
  try {
    return config.isLoaded && config.get(CommonConfig).isLocal;
  } catch {
    return false;
  }
}

/**
 * The format in effect: code, else `LOG_FORMAT`, else `text` on a developer machine (`IS_LOCAL`)
 * and `json` elsewhere. Before the config loads, or when it failed to load (the lines of a start
 * that failed on config), `LOG_FORMAT` and `IS_LOCAL` are read from the sources as they are now,
 * so those lines come in the format the developer asked for, not in JSON.
 */
function effectiveFormat(state: LogState): LogFormat {
  if (state.format !== undefined) {
    return state.format;
  }
  if (config.isLoaded) {
    return logSettings()?.format ?? (isLocal() ? 'text' : 'json');
  }
  state.peekedFormat ??=
    config.$leyyo.peek(LogConfig)?.format ??
    (config.$leyyo.peek(CommonConfig)?.isLocal === true ? 'text' : 'json');
  return state.peekedFormat;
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
      // Before the config loads (the lines held for the start), the process's own variable.
      ...(settings === undefined ? envPiiKeys() : piiKeysOf(settings.piiKeys)),
      ...state.codePiiKeys,
      ...(state.rules?.piiKeys() ?? []),
    ].map((key) => key.toLowerCase()),
  );
  const limits: Record<string, number> = { ...DEFAULT_LOG_LIMITS };
  for (const key of LIMIT_KEYS) {
    const value = state.limits?.[key] ?? settings?.[key];
    if (value !== undefined && value > 0) {
      limits[key] = value;
    }
  }
  const values: ValueSetup = {
    options: {
      isPiiKey: (key) => keys.has(key) || isPiiKeyName(key),
      limits: limits as unknown as LogLimits,
      shortenStack: state.stackShaper ?? ((stack) => stack),
    },
  };
  state.valueCache = { version: state.version, settings, values };
  return values;
}

/**
 * A line of a record: its JSON and text forms are built once, when a provider asks. A class, so a
 * line makes no closures (the bundle would name two on every line, server-532).
 */
class RecordLine implements LogLine {
  private _json: Readonly<Record<string, unknown>> | undefined;
  private _text: string | undefined;

  constructor(
    readonly record: LogRecord,
    private readonly _schema: LineSchema,
  ) {}

  json(): Readonly<Record<string, unknown>> {
    this._json ??= this._schema.toObject(this.record);
    return this._json;
  }

  text(): string {
    this._text ??= renderText(this.record);
    return this._text;
  }
}

/** A line of a record. */
function toLine(record: LogRecord, schema: LineSchema): LogLine {
  return new RecordLine(record, schema);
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
    state.lines += 1;
  } catch (e) {
    // A broken writer must not break the caller, nor lose the line: it goes to the console.
    state.failed += 1;
    writerFailed(state, writer, line, e);
  }
}

/** Writes a line the writer threw on to the console; warns once per writer. */
function writerFailed(state: LogState, writer: LineWriter, line: LogLine, error: unknown): void {
  try {
    const key = `failed/${writer.label}`;
    if (!state.warned.has(key)) {
      state.warned.add(key);
      const record: LogRecord = {
        level: 'warn',
        time: new Date(),
        logger: 'leyyo.core.Logger',
        message: 'log writer failed; its lines are written to the console',
        fields: { writer: writer.label, error: describeThrown(error) },
      };
      CONSOLE_OUTPUT.$leyyo.accept(toLine(record, LEYYO_SHAPE), 'text');
    }
    if (writer !== CONSOLE_OUTPUT) {
      CONSOLE_OUTPUT.$leyyo.accept(line, 'text');
    }
  } catch {
    // The console itself failed; nothing is left to write to.
  }
}

/** The message of a thrown value, never throwing itself. */
function describeThrown(e: unknown): string {
  try {
    return e instanceof Error ? e.message : String(e);
  } catch {
    return 'unreadable error';
  }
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
  /**
   * Writes a line built elsewhere, already masked and checked against its level: a line of an
   * isolated worker, so the process has one writer.
   */
  accept(record: LogRecord): void;
}

/**
 * The logger of the process (`logger.named('leyyo.billing.OrderService')` for a class's own logger, made once) and the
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
      accept: (record) => {
        emit(this._rootState, record);
      },
    };
    return this._view;
  }

  private readonly _rootState: LogState;

  /** @internal */
  constructor(state: LogState) {
    super(state, undefined, [], []);
    this._rootState = state;
    // A change of the config values (LOG_LEVEL) rebuilds the switches on their next use.
    configCommits.on(() => {
      invalidate(state);
      state.peekedFormat = undefined;
    });
  }

  /** The attached writer every line goes to; `undefined` while lines go to the console. */
  get writer(): LogWriterProvider | undefined {
    const writer = this._rootState.writer;
    return writer instanceof LogWriterProvider ? writer : undefined;
  }

  /**
   * The format lines are written in: code, else `LOG_FORMAT`, else `text` on a developer
   * machine (`IS_LOCAL`) and `json` elsewhere. Before the config loads, or when it failed to load,
   * `LOG_FORMAT` and `IS_LOCAL` are read from the config sources as they are.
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
   * Takes the rules of a log package (levels per logger name, more PII keys), once at startup.
   * @throws {DeveloperError} `leyyo.core.log.already-set` when rules are set.
   */
  useRules(rules: LogRules): this {
    if (this._rootState.rules !== undefined) {
      throw alreadySet('rules', 'useRules');
    }
    this._rootState.rules = rules;
    bump(this._rootState);
    return this;
  }

  /** Rebuilds the levels and the masking after the rules of `useRules` changed. */
  rulesChanged(): this {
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

  /**
   * The value as a log line holds it, without the size limits of a line: `@Pii` and `@Secret`
   * fields masked, values under the keys of `piiKeys()` and credentials written as text
   * `[Redacted]`, values seen in a `@Pii` field or a `pii` context field in the last 10 minutes
   * `[Redacted]` too. E-mail addresses and international phone numbers are masked by their shape
   * under any key (`a***@mail.example`, `*********4567`), as are the values under contact keys
   * (`email`, `customerEmail`, `phone`, `phoneNumber`). Never throws. The params of an error leave
   * the service through it (`toPublicJSON`), on every transport.
   */
  mask(value: unknown): unknown {
    const { options } = valueSetup(this._rootState);
    const unlimited: LogValueOptions = {
      ...options,
      limits: Object.fromEntries(
        LIMIT_KEYS.map((key) => [key, Number.MAX_SAFE_INTEGER]),
      ) as unknown as LogLimits,
    };
    try {
      return toLogValue(value, unlimited, { isTruncated: false });
    } catch {
      return '[Redacted]';
    }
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
    const settings = logSettings();
    add(settings === undefined ? envPiiKeys() : piiKeysOf(settings.piiKeys), 'env');
    add(state.codePiiKeys, 'code');
    add(state.rules?.piiKeys() ?? [], 'rules');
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
   * Takes what shapes the stacks of errors in lines (a stack package: shorter paths, no internal
   * frames), once at startup; without it stacks are written as they are.
   * @throws {DeveloperError} `leyyo.core.log.already-set` when one is set.
   */
  useStackShaper(shaper: (stack: string) => string): this {
    if (this._rootState.stackShaper !== undefined) {
      throw alreadySet('stack shaper', 'useStackShaper');
    }
    this._rootState.stackShaper = shaper;
    bump(this._rootState);
    return this;
  }

  /** The names of the loggers used so far, sorted; the hub declares them. */
  names(): readonly string[] {
    return [...this._rootState.switches.keys()].filter((n) => n !== '').sort();
  }

  /** The level of a logger name: the rules' answer, else the general level. */
  levelOf(name: string): LogLevel {
    return this._rootState.rules?.levelOf(name) ?? logSettings()?.level ?? 'info';
  }

  /**
   * Checks that the writer can write the format and schema in effect and that the log settings
   * are valid. The lifecycle calls it once the config is loaded. On a developer machine the
   * problems are only logged (the writer writes text instead).
   * @throws {DeveloperError} `leyyo.core.log.unsupported` elsewhere.
   */
  verify(): void {
    const state = this._rootState;
    const format = effectiveFormat(state);
    const schema = effectiveSchema(state);
    const writer = state.writer ?? CONSOLE_OUTPUT;
    if (writer.supports(format, schema.tech)) {
      return;
    }
    const what = format === 'json' ? `json in schema "${schema.tech}"` : format;
    if (!isLocal()) {
      throw new DeveloperError(
        'leyyo.core.log.unsupported',
        `log writer "${writer.label}" cannot write ${what}`,
        {
          writer: writer.label,
          format,
          schema: schema.tech,
          problems: [`log writer "${writer.label}" cannot write ${what}`],
          hint: 'The log setup is checked once the config is loaded; on a server a writer that cannot write the format would lose lines.',
          fix: `Pick a format and schema that ${writer.label} supports (logger.setFormat(...), LOG_FORMAT, the log schema), or attach a log writer that writes ${what}.`,
        },
      );
    }
    this.named('leyyo.core.Logger').warn('log setup problem', {
      problem: `log writer "${writer.label}" cannot write ${what}`,
    });
  }

  /** Waits until the writer has written the lines handed over so far. */
  async flush(): Promise<void> {
    await this._rootState.writer?.flush().catch(() => undefined);
  }

  /** What the logger has done so far. */
  status(): LogStatus {
    return { lines: this._rootState.lines, failed: this._rootState.failed };
  }

  /**
   * Keeps lines back until `release`, so lines written while the application starts are
   * written by the writer and in the format it sets up. The lifecycle does it; at most 1000
   * lines are kept, the oldest are dropped.
   * @internal
   */
  private _hold(): void {
    this._rootState.peekedFormat = undefined;
    this._rootState.held ??= [];
  }

  /**
   * Writes the lines kept back by `hold`, now with the writer and format set up.
   * @internal
   */
  private _release(): void {
    const held = this._rootState.held;
    this._rootState.held = undefined;
    // The sources as they are now: a start that failed on config writes in LOG_FORMAT all the same.
    this._rootState.peekedFormat = undefined;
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
    state.peekedFormat = undefined;
    state.rules = undefined;
    bump(state);
    state.held = undefined;
    state.warned.clear();
    state.lines = 0;
    state.failed = 0;
    state.codePiiKeys.clear();
    state.limits = undefined;
    state.stackShaper = undefined;
    state.valueCache = undefined;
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
    peekedFormat: undefined,
    rules: undefined,
    version: 0,
    switches: new Map(),
    held: undefined,
    warned: new Set(),
    lines: 0,
    failed: 0,
    codePiiKeys: new Set(),
    limits: undefined,
    stackShaper: undefined,
    valueCache: undefined,
  };
}

/** The logger of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const logger: RootLogger = ((globalThis as Record<symbol, RootLogger | undefined>)[
  LOGGER_KEY
] ??= new RootLogger(createState()));

// The params of an error leave the service masked as a log line masks them.
setPublicParamsMasker((value) => logger.mask(value));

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

import { config } from '../config/engine.ts';
import type { Token } from '../di/token.ts';
import type { DurationKind } from '../handler/duration.ts';
import { callScope } from '../handler/scope.ts';
import { nameOf } from '../registry/fqn.ts';
import { LogConfig } from './config.ts';
import { isLevelOn, type LineLevel, type LogLevel } from './level.ts';
import { REDACTED, toLogFields, toLoggedError, toLogValue, type LoggedError } from './value.ts';

/** Fields of a log line: small, scalar values (ids, counts, flags). */
export type LogFields = Readonly<Record<string, unknown>>;

/** What a named logger is named after: a name, or a class, function or object (its FQN or name). */
export type LoggerTarget = string | object;

/** The context of a line: read from the call scope, plus the values of `setFromContext`. */
export interface LogContext {
  /** Kind of the context: `http`, `event`, `app`... */
  readonly kind?: string;
  /** Id of the context, like a thread id. */
  readonly contextId?: string | number;
  /** Ids of the enclosing contexts followed by the active one; only for a forked context. */
  readonly contextPath?: readonly (string | number)[];
  readonly correlationId?: string;
  /** Values of the `setFromContext` callback, masked. */
  readonly values?: Readonly<Record<string, unknown>>;
  /** Message of the error the `setFromContext` callback threw; the line is written anyway. */
  readonly fromContextError?: string;
}

/** One log line, as the sinks get it: masked, plain, ready to be written. */
export interface LogRecord {
  readonly level: LineLevel;
  readonly time: Date;
  /** The name given to `named`: an FQN, a class name or a plain name. */
  readonly logger?: string;
  readonly message: string;
  /** Fields of the call and of `child`, masked. */
  readonly fields?: Readonly<Record<string, unknown>>;
  readonly error?: LoggedError;
  /** Duration given to `duration`, in milliseconds. */
  readonly durationMs?: number;
  /** Set when the line is written inside a context. */
  readonly context?: LogContext;
}

/** Where lines go: the console, a JSON stream, pino... A sink must not throw; if it does, the line goes to the others. */
export interface LogSink {
  write(record: LogRecord): void;
}

/**
 * Reads a context value for `setFromContext`; a value the call scope marks as personal data
 * comes back masked.
 */
export type ContextReader = <T>(key: Token<T>) => T | typeof REDACTED | undefined;

/** Picks context values for every line, e.g. `(read) => ({ tenant: read(ctx.tokens.tenantId) })`. */
export type FromContext = (read: ContextReader) => Record<string, unknown>;

interface LogState {
  sinks: readonly LogSink[];
  fromContext: FromContext | undefined;
  /** The `LogConfig` instance the thresholds below were computed for. */
  configInstance: object | undefined;
  readonly thresholds: Map<string, LogLevel>;
}

const NO_ERROR = Symbol('no-error');

const DURATION_LEVELS: Readonly<Record<DurationKind, LineLevel>> = {
  expected: 'debug',
  info: 'info',
  warn: 'warn',
  error: 'error',
};

/**
 * Writes log lines. Every line passes its level, then is built once: its fields masked
 * (`@Pii`, `@Secret`, sensitive keys), its error serialized without sensitive values, the
 * context added; then every sink writes it. Get one with `logger.named(...)`.
 */
export class Logger {
  readonly #state: LogState;
  readonly #target: LoggerTarget | undefined;
  readonly #fields: LogFields;

  /** @internal */
  constructor(state: LogState, target: LoggerTarget | undefined, fields: LogFields) {
    this.#state = state;
    this.#target = target;
    this.#fields = fields;
  }

  /** The name of the logger, read when it is needed (FQNs are never cached). */
  get name(): string | undefined {
    const target = this.#target;
    if (target === undefined) {
      return undefined;
    }
    return typeof target === 'string' ? target : nameOf(target);
  }

  /** A logger named after a class, a function, an object or a plain name; it keeps the fields. */
  named(target: LoggerTarget): Logger {
    return new Logger(this.#state, target, this.#fields);
  }

  /** A logger that adds fixed fields to every line, e.g. `{ module: 'billing' }`; never per-call values. */
  child(fields: LogFields): Logger {
    return new Logger(this.#state, this.#target, { ...this.#fields, ...fields });
  }

  /** Whether a line of the level is written; check it before preparing expensive fields. */
  isEnabled(level: LineLevel): boolean {
    return isLevelOn(level, this.#threshold());
  }

  /** Writes at `trace`: very detailed flow; never on in production. */
  trace(message: string, fields?: LogFields): void;
  /** Writes at `trace` with an error. */
  trace(message: string, error: unknown, fields?: LogFields): void;
  trace(message: string, ...args: unknown[]): void {
    this.#write('trace', message, args);
  }

  /** Writes at `debug`: details for troubleshooting; off in production. */
  debug(message: string, fields?: LogFields): void;
  /** Writes at `debug` with an error. */
  debug(message: string, error: unknown, fields?: LogFields): void;
  debug(message: string, ...args: unknown[]): void {
    this.#write('debug', message, args);
  }

  /** Writes at `info`: important business and lifecycle events. */
  info(message: string, fields?: LogFields): void;
  /** Writes at `info` with an error. */
  info(message: string, error: unknown, fields?: LogFields): void;
  info(message: string, ...args: unknown[]): void {
    this.#write('info', message, args);
  }

  /** Writes at `warn`: something unexpected that was handled. */
  warn(message: string, fields?: LogFields): void;
  /** Writes at `warn` with an error. */
  warn(message: string, error: unknown, fields?: LogFields): void;
  warn(message: string, ...args: unknown[]): void {
    this.#write('warn', message, args);
  }

  /** Writes at `error`: a unit of work failed and needs attention. */
  error(message: string, fields?: LogFields): void;
  /** Writes at `error` with the error that made it fail. */
  error(message: string, error: unknown, fields?: LogFields): void;
  error(message: string, ...args: unknown[]): void {
    this.#write('error', message, args);
  }

  /** Writes at `fatal`: the process cannot go on. */
  fatal(message: string, fields?: LogFields): void;
  /** Writes at `fatal` with the error that ends the process. */
  fatal(message: string, error: unknown, fields?: LogFields): void;
  fatal(message: string, ...args: unknown[]): void {
    this.#write('fatal', message, args);
  }

  /**
   * Writes a duration at the level of its kind: `expected` at `debug`, `info`, `warn` and
   * `error` at their own level.
   */
  duration(message: string, durationMs: number, kind: DurationKind, fields?: LogFields): void {
    this.#write(DURATION_LEVELS[kind], message, fields === undefined ? [] : [fields], durationMs);
  }

  #threshold(): LogLevel {
    const state = this.#state;
    let settings: LogConfig | undefined;
    try {
      settings = config.isLoaded ? config.get(LogConfig) : undefined;
    } catch {
      settings = undefined;
    }
    if (settings !== state.configInstance) {
      // A new load or an OTA change: the thresholds are computed again.
      state.configInstance = settings;
      state.thresholds.clear();
    }
    const name = this.name ?? '';
    let threshold = state.thresholds.get(name);
    if (threshold === undefined) {
      threshold = matchLevel(name, settings);
      state.thresholds.set(name, threshold);
    }
    return threshold;
  }

  #write(level: LineLevel, message: string, args: readonly unknown[], durationMs?: number): void {
    if (!this.isEnabled(level)) {
      return;
    }
    const record = this.#build(level, message, args, durationMs);
    for (const sink of this.#state.sinks) {
      try {
        sink.write(record);
      } catch {
        // A broken sink must not break the caller or the other sinks.
      }
    }
  }

  #build(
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
      // Objects are fields; an error or a thrown value of another kind is the error.
      if (typeof arg === 'object' && arg !== null && !(arg instanceof Error)) {
        fields = arg;
      } else {
        error = arg;
      }
    }
    const merged =
      typeof fields === 'object' && fields !== null
        ? toLogFields({ ...this.#fields, ...(fields as LogFields) })
        : toLogFields(this.#fields);
    const name = this.name;
    const context = this.#context();
    return {
      level,
      time: new Date(),
      ...(name === undefined ? {} : { logger: name }),
      message,
      ...(merged === undefined ? {} : { fields: merged }),
      ...(error === NO_ERROR ? {} : { error: toLoggedError(error) }),
      ...(durationMs === undefined ? {} : { durationMs }),
      ...(context === undefined ? {} : { context }),
    };
  }

  #context(): LogContext | undefined {
    const scope = callScope();
    if (!scope?.isActive) {
      return undefined;
    }
    const path = scope.contextPath;
    const context: Record<string, unknown> = {
      kind: scope.kind,
      contextId: scope.contextId,
      // The path of a context without parents only repeats its id.
      contextPath: path !== undefined && path.length > 1 ? path : undefined,
      correlationId: scope.correlationId,
    };
    const fromContext = this.#state.fromContext;
    if (fromContext !== undefined) {
      const read: ContextReader = (key) => {
        if (scope.isPii?.(key) === true) {
          return scope.has(key) ? REDACTED : undefined;
        }
        return scope.find(key);
      };
      try {
        const values = toLogValue(fromContext(read));
        if (typeof values === 'object' && values !== null && Object.keys(values).length > 0) {
          context['values'] = values;
        }
      } catch (e) {
        context['fromContextError'] = e instanceof Error ? e.message : String(e);
      }
    }
    return Object.fromEntries(Object.entries(context).filter(([, value]) => value !== undefined));
  }
}

/** The level of a logger name: the longest matching `LOG_LEVELS` key, else `LOG_LEVEL`. */
function matchLevel(name: string, settings: LogConfig | undefined): LogLevel {
  if (settings === undefined) {
    return 'info';
  }
  let best: string | undefined;
  for (const key of Object.keys(settings.levels)) {
    const isMatch = key.endsWith('*') ? name.startsWith(key.slice(0, -1)) : key === name;
    if (isMatch && (best === undefined || key.length > best.length)) {
      best = key;
    }
  }
  return best === undefined ? settings.level : (settings.levels[best] ?? settings.level);
}

/**
 * The logger of the process (`logger.named(OrderService)` for a class's own logger) and the
 * place its sinks and its context callback are set.
 */
export class RootLogger extends Logger {
  readonly #state: LogState;

  /** @internal */
  constructor(state: LogState) {
    super(state, undefined, {});
    this.#state = state;
  }

  /** The sinks every line goes to. */
  get sinks(): readonly LogSink[] {
    return this.#state.sinks;
  }

  /** Replaces the sinks; `@leyyo/node` sets its own when it is imported. No sink writes nothing. */
  useSinks(...sinks: LogSink[]): this {
    this.#state.sinks = sinks;
    return this;
  }

  /**
   * Adds context values to every line written inside a context, e.g.
   * `logger.setFromContext((read) => ({ tenant: read(ctx.tokens.tenantId) }))`. It runs once
   * per line; values marked as personal data come back masked, the result is masked like the
   * fields; when it throws, the line is written with the error noted. `undefined` removes it.
   */
  setFromContext(fn: FromContext | undefined): this {
    this.#state.fromContext = fn;
    return this;
  }

  /** Collects every line in the returned array instead of writing it. Only for tests. */
  $testCapture(): LogRecord[] {
    const records: LogRecord[] = [];
    this.#state.sinks = [{ write: (record) => records.push(record) }];
    return records;
  }

  /** Back to the console sink, without a context callback. Only for tests. */
  $testReset(): void {
    this.#state.sinks = [consoleSink()];
    this.#state.fromContext = undefined;
    this.#state.configInstance = undefined;
    this.#state.thresholds.clear();
  }
}

/** Options of `consoleSink`. */
export interface ConsoleSinkOptions {
  /** The console to write to; the global one by default. */
  readonly console?: Pick<Console, 'debug' | 'info' | 'warn' | 'error'>;
}

/**
 * Writes lines to the console, the default sink of `@leyyo/core` (browsers included): the
 * message with its logger name, then the fields, the error and the context as an object.
 */
export function consoleSink(options: ConsoleSinkOptions = {}): LogSink {
  return {
    write(record) {
      const target = options.console ?? globalThis.console;
      const write =
        record.level === 'error' || record.level === 'fatal'
          ? target.error
          : record.level === 'warn'
            ? target.warn
            : record.level === 'info'
              ? target.info
              : target.debug;
      const head = `${record.level.toUpperCase()}${record.logger === undefined ? '' : ` [${record.logger}]`} ${record.message}`;
      const details = {
        ...record.fields,
        ...(record.error === undefined ? {} : { error: record.error }),
        ...(record.durationMs === undefined ? {} : { durationMs: record.durationMs }),
        ...(record.context === undefined ? {} : { context: record.context }),
      };
      if (Object.keys(details).length === 0) {
        write.call(target, head);
      } else {
        write.call(target, head, details);
      }
    },
  };
}

const LOGGER_KEY = Symbol.for('leyyo.core.logger');

/** The logger of the process; a second copy of the same version of the package shares it. */
export const logger: RootLogger = ((globalThis as Record<symbol, RootLogger | undefined>)[
  LOGGER_KEY
] ??= new RootLogger({
  sinks: [consoleSink()],
  fromContext: undefined,
  configInstance: undefined,
  thresholds: new Map(),
}));

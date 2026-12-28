import type { Token } from '../di/token.ts';
import { Provider } from '../provider/provider.ts';
import { ProviderSetup } from '../provider/setup.ts';
import type { LogRecord } from './record.ts';
import type { REDACTED } from './value.ts';

/**
 * Reads a context value for `mapContext`; a value the call scope marks as personal data comes
 * back masked, unless the mapping asks for it clear: `read(caller.tokens.userId, { isClear: true })`
 * gives the value, and the line writes it where the mapping puts it, so an id stays filterable
 * (log-67). Ask for it only for a value fit for every reader of the logs (an opaque id, never an
 * email or a name); elsewhere on the line the value stays masked.
 */
export type LogContextReader = <T>(
  key: Token<T>,
  options?: LogContextReadOptions,
) => T | typeof REDACTED | undefined;

/** How `LogContextReader` reads a value. */
export interface LogContextReadOptions {
  /**
   * The value clear, also when the call scope marks it as personal data; a secret (rule `secret`)
   * stays masked.
   */
  readonly isClear?: boolean;
}

/**
 * What `mapContext` produced for one line.
 * @internal
 */
export interface MappedContext {
  readonly values: Readonly<Record<string, unknown>> | undefined;
  /** Message of the error the mapping threw; the line is written anyway. */
  readonly problem?: string;
}

/** Leyyo options of every log schema (`.schema(...)`); `T` is the schema's targets. */
export interface LogSchemaOptions<T = unknown> {
  /**
   * Picks the context values of every line written inside a context and says where each goes,
   * e.g. `(read, to) => to.label('tenant', read(ctx.tokens.tenantId))`. It runs once per line;
   * `read` masks personal data; a value of `undefined` is left out; when it throws, the line is
   * written with the error noted.
   */
  readonly context?: (read: LogContextReader, to: T) => void;
}

/** Options a log schema setup collects, by setup method. */
export interface LogSchemaSetupOptions<T = unknown> {
  readonly schema?: LogSchemaOptions<T>;
}

/** The setup of a log schema: `.schema(...)`, the schema's own method, `.attach()`. */
export class LogSchemaSetup<
  P extends LogSchemaProvider,
  T = unknown,
  O extends LogSchemaSetupOptions<T> = LogSchemaSetupOptions<T>,
> extends ProviderSetup<P, O> {
  /** The options every log schema takes. */
  schema(options: LogSchemaOptions<T>): this {
    return this.set('schema', options);
  }
}

/**
 * The members of `LogSchemaProvider` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface LogSchemaLeyyo {
  /** Runs the `context` mapping for one line. */
  mapRecord(read: LogContextReader, convert: (value: unknown) => unknown): MappedContext;
}

/**
 * The shape of a JSON line: field names and where context values go, e.g. ECS for Elastic or
 * OpenTelemetry. Each schema gives its own targets to the `context` mapping, so the developer says
 * per value where it goes: `EcsSchemaProvider.create().schema({ context: (read, to) => ... })`.
 */
export abstract class LogSchemaProvider<T = unknown> extends Provider<undefined> {
  private _view: LogSchemaLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): LogSchemaLeyyo {
    this._view ??= {
      mapRecord: (read, convert) => this._mapRecord(read, convert),
    };
    return this._view;
  }

  readonly area = 'log-schema';
  /** A schema has no library underneath. */
  readonly native = undefined;
  // Kept without its target type, so a schema of any target fits `LogSchemaProvider` where it is stored.
  private readonly _mapper: ((read: LogContextReader, to: unknown) => void) | undefined;

  /** Takes the technology, the name and the options every log schema shares. */
  protected constructor(tech: string, name: string | undefined, options: LogSchemaOptions<T> = {}) {
    super(tech, name);
    this._mapper = options.context as ((read: LogContextReader, to: unknown) => void) | undefined;
  }

  /**
   * Runs the `context` mapping for one line.
   * @internal
   */
  private _mapRecord(read: LogContextReader, convert: (value: unknown) => unknown): MappedContext {
    const mapper = this._mapper;
    if (mapper === undefined) {
      return { values: undefined };
    }
    const out: Record<string, unknown> = {};
    try {
      mapper(read, this.createTarget(out));
    } catch (e) {
      return { values: undefined, problem: e instanceof Error ? e.message : String(e) };
    }
    const values = convert(out);
    return {
      values:
        typeof values === 'object' && values !== null && Object.keys(values).length > 0
          ? (values as Record<string, unknown>)
          : undefined,
    };
  }

  /** The record as a JSON object of this schema. */
  abstract toObject(record: LogRecord): Record<string, unknown>;

  /** The targets `mapContext` gets; each one writes into `out` in the schema's shape. */
  protected abstract createTarget(out: Record<string, unknown>): T;
}

/**
 * The record in the core's own shape (`leyyo`), used when no schema provider is attached: the
 * record's own names (`time`, `level`, `logger`, `message`, `fields`, `error`, `durationMs`,
 * `context`), without the empty ones.
 * @internal
 */
export function leyyoObject(record: LogRecord): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({
      time: record.time.toISOString(),
      level: record.level,
      logger: record.logger,
      message: record.message,
      fields: record.fields,
      error: record.error,
      durationMs: record.durationMs,
      context: record.context,
      values: record.mapped,
      attributes: record.attributes,
      truncated: record.truncated,
      problems: record.problems,
    }).filter(([, value]) => value !== undefined),
  );
}

import type { Token } from '../di/token.ts';
import { Provider, ProviderSetup, type ProviderFactory } from '../provider/pool.ts';
import type { LogRecord } from './record.ts';
import type { REDACTED } from './value.ts';

/**
 * Reads a context value for `mapContext`; a value the call scope marks as personal data comes
 * back masked.
 */
export type ContextReader = <T>(key: Token<T>) => T | typeof REDACTED | undefined;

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
  readonly context?: (read: ContextReader, to: T) => void;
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
 * The shape of a JSON line: field names and where context values go, e.g. ECS for Elastic or
 * OpenTelemetry. Each schema gives its own targets to the `context` mapping, so the developer says
 * per value where it goes: `EcsSchemaProvider.create().schema({ context: (read, to) => ... })`.
 */
export abstract class LogSchemaProvider<T = unknown> extends Provider<undefined> {
  readonly area = 'log-schema';
  /** A schema has no library underneath. */
  readonly native = undefined;
  // Kept without its target type, so a schema of any target fits `LogSchemaProvider` where it is stored.
  readonly #mapper: ((read: ContextReader, to: unknown) => void) | undefined;

  /** Takes the technology, the name and the options every log schema shares. */
  protected constructor(tech: string, name: string | undefined, options: LogSchemaOptions<T> = {}) {
    super(tech, name);
    this.#mapper = options.context as ((read: ContextReader, to: unknown) => void) | undefined;
  }

  /**
   * Runs the `context` mapping for one line.
   * @internal
   */
  mapRecord(read: ContextReader, convert: (value: unknown) => unknown): MappedContext {
    const mapper = this.#mapper;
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

/** Targets of the `context` mapping of `LeyyoSchemaProvider`. */
export interface LeyyoTarget {
  /** A context value under its own name. */
  value(name: string, value: unknown): void;
}

/**
 * The default schema: the record's own names (`time`, `level`, `logger`, `message`, `fields`,
 * `error`, `durationMs`, `context`), with the mapped context values under `values`.
 */
export class LeyyoSchemaProvider extends LogSchemaProvider<LeyyoTarget> {
  /** The setup of the `leyyo` schema: `.schema(...)`, `.attach()`. */
  static create(name?: string): LogSchemaSetup<LeyyoSchemaProvider, LeyyoTarget> {
    const factory: ProviderFactory<LeyyoSchemaProvider, LogSchemaSetupOptions<LeyyoTarget>> = (
      o,
      n,
    ) => new LeyyoSchemaProvider(n, o.schema);
    return new LogSchemaSetup(name, factory);
  }

  /** The schema named `leyyo`. */
  protected constructor(name: string | undefined, options?: LogSchemaOptions<LeyyoTarget>) {
    super('leyyo', name, options);
  }

  /** The record under its own names, without the empty ones. */
  toObject(record: LogRecord): Record<string, unknown> {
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
        truncated: record.truncated,
        problems: record.problems,
      }).filter(([, value]) => value !== undefined),
    );
  }

  protected createTarget(out: Record<string, unknown>): LeyyoTarget {
    return {
      value: (name, value) => {
        if (value !== undefined) {
          out[name] = value;
        }
      },
    };
  }
}

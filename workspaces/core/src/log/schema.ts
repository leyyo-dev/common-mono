import type { Token } from '../di/token.ts';
import { Provider } from '../provider/pool.ts';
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

/**
 * The shape of a JSON line: field names and where context values go, e.g. ECS for Elastic or
 * OpenTelemetry. Each schema gives its own targets to `mapContext`, so the developer says per
 * value where it goes: `ecs.mapContext((read, to) => to.label('tenant', read(ctx.tokens.tenantId)))`.
 * Register one with `provider.define(new EcsSchemaProvider(...))`.
 */
export abstract class LogSchemaProvider<T = unknown> extends Provider<undefined> {
  readonly area = 'log-schema';
  /** A schema has no library underneath. */
  readonly native = undefined;
  // Kept without its target type, so a schema of any target fits `LogSchemaProvider` where it is stored.
  #mapper: ((read: ContextReader, to: unknown) => void) | undefined;

  /**
   * Picks the context values of every line written inside a context and says where each goes.
   * It runs once per line; `read` masks personal data; a value of `undefined` is left out; when
   * it throws, the line is written with the error noted.
   */
  mapContext(fn: (read: ContextReader, to: T) => void): this {
    this.#mapper = fn as (read: ContextReader, to: unknown) => void;
    return this;
  }

  /**
   * Runs the mapping of `mapContext` for one line.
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

/** Targets of `LeyyoSchemaProvider.mapContext`. */
export interface LeyyoTarget {
  /** A context value under its own name. */
  value(name: string, value: unknown): void;
}

/**
 * The default schema: the record's own names (`time`, `level`, `logger`, `message`, `fields`,
 * `error`, `durationMs`, `context`), with the mapped context values under `values`.
 */
export class LeyyoSchemaProvider extends LogSchemaProvider<LeyyoTarget> {
  /** The schema named `leyyo`. */
  constructor() {
    super('leyyo');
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

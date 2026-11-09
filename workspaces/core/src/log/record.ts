import { defineLiteral } from '../types/type-registry.ts';
import type { LineLevel } from './level.ts';
import type { LoggedError } from './value.ts';

/** How a line is written: `json` for machines, `text` for people. The values of `LOG_FORMAT`. */
export const LogFormatItems = ['json', 'text'] as const;
/** One of `LogFormatItems`. */
export type LogFormat = (typeof LogFormatItems)[number];
defineLiteral([...LogFormatItems], 'leyyo.core.LogFormat');

/** The context of a line, read from the call scope. */
export interface LogContext {
  /** Kind of the context: `http`, `event`, `app`... */
  readonly kind?: string;
  /** Id of the context, like a thread id. */
  readonly contextId?: string | number;
  /** Ids of the enclosing contexts followed by the active one; only for a forked context. */
  readonly contextPath?: readonly (string | number)[];
  readonly correlationId?: string;
  /** The trace of the active span, when a tracer is plugged in (`tracing` of the core). */
  readonly traceId?: string;
  /** The active span. */
  readonly spanId?: string;
}

/** One log line, built once and masked, then written by every provider. */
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
  /**
   * Context values picked by the schema's `mapContext`, in the schema's own shape (e.g.
   * `{ 'user.id': '42', labels: { tenant: 't1' } }` for ECS), masked.
   */
  readonly mapped?: Readonly<Record<string, unknown>>;
  /**
   * The call fields under their OpenTelemetry names (`callAttributes`), e.g. `{ 'http.route':
   * '/orders/:id' }`: the same names the span of the call carries.
   */
  readonly attributes?: Readonly<Record<string, unknown>>;
  /** Tags of the logger that wrote it, e.g. `audit`; providers can filter on them. */
  readonly tags?: readonly string[];
  /** Set when a value was cut to the size limits. */
  readonly truncated?: true;
  /** What went wrong while the line was built (a throwing field function or context mapping); the line is written anyway. */
  readonly problems?: readonly string[];
}

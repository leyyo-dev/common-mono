import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import { BUILTIN_CONTEXTS, registry } from '../registry/registry.ts';
import type { HandlerContext } from './context.ts';
import { defineInterceptor } from './middleware.ts';
import { HandlerTimeoutError } from './handler-timeout.error.ts';
import { MAX_TIMER_MS } from '../constants.ts';

/**
 * Time limits of a handler or an outgoing call, all optional and ascending: above `expectedMs`
 * a call is `info`, above `warnMs` `warn`, above `errorMs` `error`. Shared by the server pipeline
 * and the HTTP client.
 */
export interface DurationLimits {
  readonly expectedMs?: number;
  readonly warnMs?: number;
  readonly errorMs?: number;
}

/** How a duration compares to its limits; the names match the log levels. */
export type DurationKind = 'expected' | 'info' | 'warn' | 'error';

/** One measured call, given to `onDuration`. */
export interface DurationReport {
  readonly context: string;
  /** FQN or name of the host class and the method, e.g. `OrderController.create`. */
  readonly target: string;
  readonly durationMs: number;
  readonly kind: DurationKind;
  readonly limits: DurationLimits;
}

const KEYS = ['expectedMs', 'warnMs', 'errorMs'] as const;
/** Classifies, merges and checks duration limits. */
export interface DurationLimitTool {
  /** The kind of a duration: the highest limit it exceeds; `expected` without limits. */
  classify(durationMs: number, limits: DurationLimits): DurationKind;
  /** Merges limits key by key, later ones winning (app → class → method). */
  merge(...list: readonly (DurationLimits | undefined)[]): DurationLimits;
  /**
   * Checks that the given limits are positive numbers in ascending order.
   * @throws {DeveloperError} `leyyo.core.duration.invalid-limits`.
   */
  validate(limits: DurationLimits): void;
}

class DurationLimitToolImpl implements DurationLimitTool {
  classify(durationMs: number, limits: DurationLimits): DurationKind {
    if (limits.errorMs !== undefined && durationMs > limits.errorMs) {
      return 'error';
    }
    if (limits.warnMs !== undefined && durationMs > limits.warnMs) {
      return 'warn';
    }
    if (limits.expectedMs !== undefined && durationMs > limits.expectedMs) {
      return 'info';
    }
    return 'expected';
  }

  merge(...list: readonly (DurationLimits | undefined)[]): DurationLimits {
    const merged: Record<string, number> = {};
    for (const limits of list) {
      for (const key of KEYS) {
        const value = limits?.[key];
        if (value !== undefined) {
          merged[key] = value;
        }
      }
    }
    return merged;
  }

  validate(limits: DurationLimits): void {
    const values = KEYS.map((key) => limits[key]).filter((v): v is number => v !== undefined);
    const isValid =
      values.every((v) => Number.isFinite(v) && v > 0) &&
      values.every((v, i) => i === 0 || v > (values[i - 1] ?? 0));
    if (!isValid) {
      throw new DeveloperError(
        'leyyo.core.duration.invalid-limits',
        'Duration limits must be positive and ascending: expectedMs < warnMs < errorMs',
        {
          ...limits,
          hint: 'A duration is classed by the highest limit it exceeds, so the limits must grow: expected, then warn, then error.',
          fix: 'Give positive milliseconds in ascending order, e.g.\n@Duration({ expectedMs: 200, warnMs: 1000, errorMs: 5000 })',
        },
      );
    }
  }
}

/** Duration limit helpers. */
export const durationLimits: DurationLimitTool = new DurationLimitToolImpl();

const durationDef = builtin('leyyo.core.Duration', () =>
  registry.define<DurationLimits, 'class' | 'method'>({
    fqn: 'leyyo.core.Duration',
    targets: ['class', 'method'],
    tags: ['duration'],
    validate: (limits) => {
      durationLimits.validate(limits);
    },
  }),
);

/**
 * Time limits of the handlers of a class or of one method; they override the app's limits key
 * by key. Every call is measured from end to end, errors included. On an outgoing client
 * (`@Remote` of `@leyyo/http`) they grade its calls, over the limits of the client.
 */
export const Duration = durationDef.factory((limits: DurationLimits) =>
  durationDef.decorate(limits),
);

/** The longest delay a timer of Node waits (2^31-1 ms); a longer one fires after 1 ms. */

const timeoutDef = builtin('leyyo.core.Timeout', () =>
  defineInterceptor<number>({
    fqn: 'leyyo.core.Timeout',
    contexts: BUILTIN_CONTEXTS,
    // The nearest timeout wins (common-1752): one on the method replaces the class's and the
    // app's, so a long report is not cut by the app's shorter limit.
    scope: 'nearest',
    validate: (ms) => {
      // Above 2^31-1 ms Node turns the delay of a timer into 1 ms: every call would fail at once.
      if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_TIMER_MS) {
        throw new DeveloperError(
          'leyyo.core.timeout.invalid',
          `@Timeout needs a positive time up to 2147483647 ms`,
          {
            timeoutMs: ms,
            hint: `@Timeout fails a call that runs longer than its milliseconds; zero, a negative, a non-finite time or one above 2147483647 ms (about 24.8 days, the longest timer of Node) cannot be waited.`,
            fix: 'Give a positive number of milliseconds, e.g. @Timeout(5000), or remove @Timeout for no limit.',
          },
        );
      }
    },
    callback: async (ctx: HandlerContext, ms: number, call: () => Promise<unknown>) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          const error = new HandlerTimeoutError({ timeoutMs: ms });
          // The handler is told to stop (ctx.signal) before the call answers 504.
          ctx.$leyyo.abort(error);
          reject(error);
        }, ms);
        // Node keeps the process alive for a pending timer; browsers have no unref.
        (timer as { unref?: () => void } | undefined)?.unref?.();
      });
      try {
        return await Promise.race([call(), timeout]);
      } finally {
        clearTimeout(timer);
      }
    },
  }),
);

/**
 * Ends the call with a 504 when the handler (and what runs inside it) takes longer than `ms`, and
 * aborts `ctx.signal`. JavaScript cannot cancel a running promise: the handler stops when it
 * passes the signal on. The call-scoped instances of the call get `fail` and `release` only once
 * the handler has ended (at most a second later), so a handler that goes on never uses a released
 * transaction.
 *
 * Only the nearest use runs (`scope: 'nearest'`, common-1752): `@Timeout` on a method replaces
 * the class's and the app's (`pipeline.use(registry.get(Timeout), 5_000)`), one on a class the
 * app's.
 *
 * On an outgoing client (`@Remote` of `@leyyo/http`) no interceptor runs: the value is the time
 * limit of its calls, over the client's, and a call that is too slow throws the client's own error.
 */
export const Timeout = timeoutDef.factory((ms: number) => timeoutDef.decorate(ms));

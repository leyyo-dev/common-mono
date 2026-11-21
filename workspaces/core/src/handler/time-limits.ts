/**
 * The time rules every messaging area shares (broker, MQTT, pub/sub, queue): the grace of a
 * handler that ran out of time, and whether a piece of work outlasts a limit.
 */
export interface TimeLimits {
  /**
   * The grace of a handler that ran out of `timeoutMs` without `handlerGraceMs` of its own: 5 % of
   * the timeout, at least one second. It may still end in it before it is given up.
   */
  graceOf(timeoutMs: number): number;
  /**
   * Whether `work` is still running after `ms`: `true` when the time ran out first, `false` when
   * it settled, fulfilled or rejected (its error is the caller's to read). The timer is cleared
   * either way.
   */
  outlasts(work: Promise<unknown>, ms: number): Promise<boolean>;
}

class TimeLimitsImpl implements TimeLimits {
  graceOf(timeoutMs: number): number {
    return Math.max(1000, Math.ceil(timeoutMs / 20));
  }

  async outlasts(work: Promise<unknown>, ms: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        work.then(
          () => false,
          () => false,
        ),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => {
            resolve(true);
          }, ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The time rules of the messaging areas. */
export const timeLimits: TimeLimits = new TimeLimitsImpl();

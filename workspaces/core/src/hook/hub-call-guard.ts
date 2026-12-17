import { BaseError } from '../errors/base.error.ts';
import { logger } from '../log/logger.ts';
import { hubCallTimeoutMs } from './call-timeout.ts';
import { HubTimeoutError } from './hub-timeout.error.ts';

const log = logger.named('leyyo.core.Hub');

/** What a call of the hub to its transport or topic source was for, in its logs and timeout error. */
interface HubCallParams {
  /** `consume`, `request`, `send`, `subscribe` or `stop`. */
  readonly step: string;
  readonly [key: string]: unknown;
}

/**
 * Keeps the calls of the hub to its transports and topic sources within `HUB_CALL_TIMEOUT_MS`.
 * @internal
 */
export interface HubCallGuard {
  /**
   * Waits for a call to the transport or the topic source at most `HUB_CALL_TIMEOUT_MS`; a call
   * that takes longer rejects with a `HubTimeoutError` carrying `params`, so a transport that
   * never answers cannot hold the start. A value that comes after the time limit goes to `onLate`
   * (what it opened is stopped there); a late failure is ignored, it was reported as the timeout.
   */
  bounded<T>(work: Promise<T>, params: HubCallParams, onLate?: (value: T) => void): Promise<T>;
  /** Stops what a call opened after its time limit (a consumer, a subscription); logs both. */
  stopLate(stop: () => Promise<void>, params: HubCallParams): void;
}

class HubCallGuardImpl implements HubCallGuard {
  bounded<T>(work: Promise<T>, params: HubCallParams, onLate?: (value: T) => void): Promise<T> {
    const timeoutMs = hubCallTimeoutMs();
    // A transport that returns no promise is treated like one that answered at once.
    const answer = Promise.resolve(work);
    if (timeoutMs === 0) {
      return answer;
    }
    return new Promise<T>((resolve, reject) => {
      let isLate = false;
      const timer = setTimeout(() => {
        isLate = true;
        reject(new HubTimeoutError({ ...params, timeoutMs }));
      }, timeoutMs);
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void }).unref?.();
      answer.then(
        (value) => {
          if (isLate) {
            onLate?.(value);
            return;
          }
          clearTimeout(timer);
          resolve(value);
        },
        (e: unknown) => {
          if (!isLate) {
            clearTimeout(timer);
            reject(BaseError.cast(e));
          }
        },
      );
    });
  }

  stopLate(stop: () => Promise<void>, params: HubCallParams): void {
    log.warn('a hub call answered after its time limit; what it opened is stopped', params);
    void Promise.resolve()
      .then(stop)
      .catch((e: unknown) => {
        log.warn('a hub channel could not be stopped', BaseError.cast(e), params);
      });
  }
}

/** @internal */
export const hubCallGuard: HubCallGuard = new HubCallGuardImpl();

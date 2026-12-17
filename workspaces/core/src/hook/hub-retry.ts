import { backgroundWork, type StopWork } from '../lifecycle/background-work.ts';
import { RetryBackoff } from '../provider/retry-backoff.ts';

/**
 * Plans the next try of what failed (the subscriptions of the topics, the channels of the areas)
 * with a growing, jittered wait (`RetryBackoff`): one timer at a time, which never keeps the
 * process alive.
 * @internal
 */
export class HubRetry {
  private _cancel: StopWork | undefined;
  private readonly _backoff = new RetryBackoff();

  constructor(private readonly _run: () => void) {}

  /** Plans a try, unless one is planned already. */
  schedule(): void {
    if (this._cancel !== undefined) {
      return;
    }
    this._cancel = backgroundWork.retryLater('leyyo.core.Hub.retry', this._backoff.next(), () => {
      this._cancel = undefined;
      this._run();
    });
  }

  /** Drops the planned try and starts the waits from the first again. */
  clear(): void {
    this._cancel?.();
    this._cancel = undefined;
    this._backoff.reset();
  }
}

/** The first wait before something that failed is tried again; it doubles up to `MAX_RETRY_MS`. */
const FIRST_RETRY_MS = 1000;
/** The longest wait between two tries. */
const MAX_RETRY_MS = 30_000;

/**
 * The waits between the background tries of the core (a down connection, a hub channel or
 * subscription that failed): 1 s doubling up to 30 s, with equal jitter, so each wait is a random
 * value between half of the step and the step (0.5-1 s, 1-2 s, ... 15-30 s). Without the jitter,
 * every pod that lost a broker or a database at the same moment would try again at the same
 * moments and hit it together when it comes back. Equal jitter, unlike full jitter, keeps half of
 * each step, so a try never follows the last one at once. One instance per thing that is tried.
 */
export class RetryBackoff {
  private _stepMs = FIRST_RETRY_MS;

  /**
   * @param _random A random number in `[0, 1)`; tests pass their own.
   * @param _maxStepMs The largest step, 30 s by default; the start tries of a connection keep it
   *   short (`CONNECTIONS_START_MAX_WAIT_MS`), so a server that comes up is found soon.
   */
  constructor(
    private readonly _random: () => number = Math.random,
    private readonly _maxStepMs: number = MAX_RETRY_MS,
  ) {
    this._stepMs = Math.min(FIRST_RETRY_MS, _maxStepMs);
  }

  /** The wait before the next try; the step after it doubles, up to the largest step. */
  next(): number {
    const stepMs = this._stepMs;
    this._stepMs = Math.min(stepMs * 2, this._maxStepMs);
    const half = stepMs / 2;
    return Math.round(half + this._random() * half);
  }

  /** Starts the waits from the first step again, after a success or a restart of the tries. */
  reset(): void {
    this._stepMs = Math.min(FIRST_RETRY_MS, this._maxStepMs);
  }
}

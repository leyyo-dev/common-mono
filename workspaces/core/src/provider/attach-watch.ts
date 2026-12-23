import { testResets } from '../registry/test-resets.ts';

/**
 * Tells the hosts of an area of what is attached after they took their list (inside a hook that
 * runs after theirs, or while the application runs), and keeps the work such an attach begins
 * until the start waited for it (record-39). Every area has its own: the pool of a data-source
 * area makes one (`pool.$leyyo.watch`), a provider area makes its own with `createAttachWatch` and
 * calls `added` from its `onAttach`. What a host does with a late one (open it, mount it, refuse
 * it) is the host's.
 * @internal
 */
export interface AttachWatch<T> {
  /**
   * Adds who is told of everything attached from now on; a host, once it took its list. Several
   * may watch (an area with a host per format, a second package that only warns); the same
   * function twice counts once, so a host that starts again is told once.
   */
  watch(listener: (item: T) => void): void;
  /**
   * Ends the watch of `listener`; its host as it stops. Without one it ends every watch and
   * forgets the late work, for the one host of an area.
   */
  unwatch(listener?: (item: T) => void): void;
  /**
   * Tells the listeners of an attached item, in the order they began to watch; the area calls it
   * (`onAdd`, `onAttach`). Nothing without a listener. What a listener throws is thrown on, to the
   * caller of `attach()`, and the listeners after it are not told: a host refuses a late attach
   * this way.
   */
  added(item: T): void;
  /** A start begins: the late work of an earlier one is forgotten, and `late` collects again. */
  begin(): void;
  /** Whether a start began and has not ended (`settle` has not run for the last time). */
  readonly isStarting: boolean;
  /**
   * Takes the work a late attach began (an open, a listen). During the start it is kept for
   * `settle`, which fails the start with its error; after the start, or without one, its error
   * goes to `report`, where the host logs it. Never an unhandled rejection either way.
   */
  late(work: Promise<unknown>, report: (e: unknown) => void): void;
  /**
   * Waits for the late work collected so far, and for what is collected while it waits; the host
   * in a hook after the others of the start (`ready`, `verify`).
   * `isLast` (the default) ends the start, failed or not: late work goes to its `report` from
   * then on. A host that waits at several stages gives `false` at all but the last.
   * @throws {unknown} the error of the first failed work of a round, as it is.
   */
  settle(isLast?: boolean): Promise<void>;
  /**
   * The late work that has not ended yet, during the start or after it, resolved once all of it
   * ended, failed or not; `undefined` without any. For what must not run beside it: a connection
   * that needs the late listen, a shutdown that would close in the middle of it.
   */
  pending(): Promise<void> | undefined;
  /** Ends every watch and the start, and forgets the late work. Only for tests. */
  $testReset(): void;
}

class AttachWatchImpl<T> implements AttachWatch<T> {
  private _listeners: ((item: T) => void)[] = [];
  /** The late work of the start, not waited for yet. */
  private _late: Promise<unknown>[] = [];
  /** The late work that has not ended, each resolved at its end. */
  private readonly _running = new Set<Promise<void>>();
  private _isStarting = false;

  get isStarting(): boolean {
    return this._isStarting;
  }

  watch(listener: (item: T) => void): void {
    if (!this._listeners.includes(listener)) {
      this._listeners.push(listener);
    }
  }

  unwatch(listener?: (item: T) => void): void {
    if (listener !== undefined) {
      this._listeners = this._listeners.filter((l) => l !== listener);
      return;
    }
    this._listeners = [];
    this._late = [];
    this._running.clear();
  }

  added(item: T): void {
    // A copy: a listener that ends its watch while it is told does not skip the next one.
    for (const listener of [...this._listeners]) {
      listener(item);
    }
  }

  begin(): void {
    this._late = [];
    this._isStarting = true;
  }

  late(work: Promise<unknown>, report: (e: unknown) => void): void {
    const ended: Promise<void> = work.then(
      () => undefined,
      () => undefined,
    );
    this._running.add(ended);
    void ended.then(() => this._running.delete(ended));
    if (this._isStarting) {
      // `settle` reads the error; `ended` keeps one nobody waits for from being unhandled.
      this._late.push(work);
      return;
    }
    work.catch(report);
  }

  async settle(isLast = true): Promise<void> {
    try {
      while (this._late.length > 0) {
        const batch = this._late;
        this._late = [];
        const failed = (await Promise.allSettled(batch)).find((r) => r.status === 'rejected');
        if (failed !== undefined) {
          throw failed.reason;
        }
      }
    } finally {
      if (isLast) {
        this._isStarting = false;
      }
    }
  }

  pending(): Promise<void> | undefined {
    if (this._running.size === 0) {
      return undefined;
    }
    return Promise.all(this._running).then(() => undefined);
  }

  $testReset(): void {
    this.unwatch();
    this._isStarting = false;
  }
}

/**
 * A new watch with its own listeners and late work; every area makes one, once. With `resetKey`
 * (`leyyo.grpc.server-attach-watch`) it registers in `testResets`, so `testResets.$testRun()` puts
 * it back: a host of an earlier test is never told of what a later one attaches.
 * @internal
 */
export function createAttachWatch<T>(resetKey?: string): AttachWatch<T> {
  const watch = new AttachWatchImpl<T>();
  if (resetKey !== undefined) {
    testResets.register(resetKey, () => {
      watch.$testReset();
    });
  }
  return watch;
}

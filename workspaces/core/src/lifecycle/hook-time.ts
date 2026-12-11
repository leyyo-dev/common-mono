import { AsyncLocalStorage } from 'node:async_hooks';

/** The time of the running lifecycle hook, which work inside it may extend. */
interface HookClock {
  /** Moves the hook's time limit to at least `ms` from now; never earlier. */
  extend(ms: number): void;
}

/**
 * The time limit of the lifecycle hook a piece of work runs in. A hook's limit (`hookTimeoutMs`,
 * 10 s, or its own `timeoutMs`) bounds its own work; work that waits on purpose inside it, such as
 * the start tries of a required connection (`CONNECTIONS_START_TRIES`), extends it by each wait,
 * so the tries the configuration asks for all happen and the last failure comes out as the cause
 * (vs-nestjs, 2026-12-11: the fifth and sixth try never ran, a database up at 6 s was missed).
 * @internal
 */
class HookTime {
  private readonly _store = new AsyncLocalStorage<HookClock>();

  /** Runs `work` with `clock` as the clock of its hook. */
  run<T>(clock: HookClock, work: () => T): T {
    return this._store.run(clock, work);
  }

  /** Extends the limit of the running hook to at least `ms` from now; nothing outside a hook. */
  extend(ms: number): void {
    this._store.getStore()?.extend(ms);
  }
}

/** @internal */
export const hookTime: HookTime = new HookTime();

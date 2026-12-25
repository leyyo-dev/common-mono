import { MAX_TIMER_MS } from '../constants.ts';
import { callScope } from '../handler/scope.ts';
import { metricFactory, type MetricSpec } from '../infra/metric-factory.ts';

/** The gauge of the deferred work not yet settled. */
const PENDING_METRIC: MetricSpec = {
  name: 'background_work_pending',
  help: 'Work handed to backgroundWork.defer (asl.defer) that has not settled yet',
  labelNames: [],
};

/** Stops a loop of `every` or cancels a planned `retryLater`; calling it again does nothing. */
export type StopWork = () => void;

/** Options of a loop or a planned try of `backgroundWork`. */
export interface BackgroundRunOptions {
  /**
   * Whether a run counts in `pending` while it runs, so the stop waits for it (a sweep deleting,
   * a round writing) before the shutdown hooks close its store; `false` by default, as a wait
   * that is idle or about to be closed (a poll, a reconnect) must not hold the stop.
   */
  readonly isPending?: boolean;
}

/**
 * Where work that is not part of an answer runs: the loops, the planned retries and the work a
 * call leaves behind. On Node.js (`nodeBackgroundWorkHost`) they are timers that never keep the
 * process alive; on an edge runtime (`isolateBackgroundWorkHost`) an isolate runs only while it
 * answers, so the loops and retries wait until `runDue` (the next call, the scheduled entry point)
 * and a call's work goes to the platform's `waitUntil`. `backgroundWork` hands work to the host in
 * use; the work it gives a host never rejects.
 */
export interface BackgroundWorkHost {
  /** The name of the host, for reports: `node`, `isolate`. */
  readonly name: string;
  /**
   * Keeps `work` going outside a call (a call's own work goes to its `waitUntil` instead). Node.js
   * runs it on the event loop as it is; an isolate has nothing to keep it alive with.
   */
  defer(work: Promise<void>): void;
  /** Runs `run` every `intervalMs` until the returned function is called. */
  every(intervalMs: number, run: () => Promise<void>): StopWork;
  /** Runs `run` once after `delayMs`, unless the returned function is called before. */
  retryLater(delayMs: number, run: () => Promise<void>): StopWork;
  /**
   * Runs the loops and retries due at `at`; resolves when they ended. Node.js runs them on its
   * timers, so it does nothing there.
   */
  runDue(at: Date): Promise<void>;
}

/** A timer of Node.js has `unref`; Deno and Workers return a number. */
function unrefTimer(timer: unknown): void {
  (timer as { unref?: () => void } | undefined)?.unref?.();
}

/** Timers of Node.js (and of Bun and Deno) that never keep the process alive. */
class NodeBackgroundWorkHostImpl implements BackgroundWorkHost {
  readonly name = 'node';

  defer(): void {
    // The event loop runs the work as it is.
  }

  every(intervalMs: number, run: () => Promise<void>): StopWork {
    const timer = setInterval(
      () => {
        void run();
        // A longer timer of Node.js fires after 1 ms.
      },
      Math.min(intervalMs, MAX_TIMER_MS),
    );
    unrefTimer(timer);
    return () => {
      clearInterval(timer);
    };
  }

  retryLater(delayMs: number, run: () => Promise<void>): StopWork {
    const timer = setTimeout(
      () => {
        void run();
      },
      Math.min(delayMs, MAX_TIMER_MS),
    );
    unrefTimer(timer);
    return () => {
      clearTimeout(timer);
    };
  }

  runDue(): Promise<void> {
    return Promise.resolve();
  }
}

/** The timers of Node.js, which never keep the process alive: the default host. */
export const nodeBackgroundWorkHost: BackgroundWorkHost = new NodeBackgroundWorkHostImpl();

/** A loop or a retry waiting in an isolate. */
interface DueEntry {
  /** When it is due next, in epoch milliseconds. */
  at: number;
  /** The interval of a loop; `undefined` for a retry, which runs once. */
  readonly intervalMs: number | undefined;
  readonly run: () => Promise<void>;
}

/** The work of an isolate: no timers between calls, so everything waits for `runDue`. */
class IsolateBackgroundWorkHostImpl implements BackgroundWorkHost {
  readonly name = 'isolate';
  private readonly _entries = new Set<DueEntry>();

  defer(): void {
    // Outside a call there is no `waitUntil`; the work runs as long as the isolate does.
  }

  every(intervalMs: number, run: () => Promise<void>): StopWork {
    return this._add({ at: Date.now() + intervalMs, intervalMs, run });
  }

  retryLater(delayMs: number, run: () => Promise<void>): StopWork {
    return this._add({ at: Date.now() + delayMs, intervalMs: undefined, run });
  }

  async runDue(at: Date): Promise<void> {
    const now = at.getTime();
    const runs: Promise<void>[] = [];
    for (const entry of [...this._entries]) {
      if (entry.at > now) {
        continue;
      }
      if (entry.intervalMs === undefined) {
        this._entries.delete(entry);
      } else {
        // A loop missed while the isolate slept runs once, then keeps its interval from now.
        entry.at = now + entry.intervalMs;
      }
      runs.push(entry.run());
    }
    await Promise.all(runs);
  }

  /** Forgets every loop and retry. Only for tests. */
  $testReset(): void {
    this._entries.clear();
  }

  private _add(entry: DueEntry): StopWork {
    this._entries.add(entry);
    return () => {
      this._entries.delete(entry);
    };
  }
}

const isolateHost = new IsolateBackgroundWorkHostImpl();

/**
 * The work of an isolate of an edge runtime (Cloudflare Workers, Vercel Edge, Deno Deploy): no
 * timers between calls, so loops and retries run when `backgroundWork.runDue(at)` is called (by
 * the edge provider at a call, by `scheduledRounds.run` at a platform cron), and a call's work goes
 * to the `waitUntil` its context was opened with. `backgroundWork.use(isolateBackgroundWorkHost)`
 * before the application starts.
 */
export const isolateBackgroundWorkHost: BackgroundWorkHost = isolateHost;

/**
 * Work after the answer and the loops of the application: `backgroundWork.defer(promise)` keeps
 * work going after the call answered, `every` runs a loop, `retryLater` plans a try. Failures are
 * logged, never thrown and never unhandled rejections; a loop whose last run has not ended skips
 * its turn. The host decides how it runs (`nodeBackgroundWorkHost` by default).
 */
export interface BackgroundWork {
  /** The host in use; `nodeBackgroundWorkHost` by default. */
  readonly host: BackgroundWorkHost;
  /**
   * Uses `host` from now on: `isolateBackgroundWorkHost` on an edge runtime, before the
   * application starts (loops and retries planned before stay on the host they were given to).
   */
  use(host: BackgroundWorkHost): void;
  /**
   * Keeps `work` going after the answer: inside a call opened with a `waitUntil` (an edge call,
   * `asl.run(kind, fn, { waitUntil })`) the platform keeps it, else the host. A failure is logged
   * as `deferred work failed`. `asl.defer(work)` is the same.
   */
  defer(work: Promise<unknown>): void;
  /**
   * How many works handed to `defer` (`asl.defer`) have not settled yet, wherever they run: on the
   * host or in a call's `waitUntil`. The gauge `background_work_pending` follows it (through
   * `metricFactory`, once a metrics package is plugged in); `/infra/info` can read it.
   */
  readonly pending: number;
  /**
   * Resolves once no deferred work is pending, also the work deferred while waiting; at once when
   * none is. Never rejects (deferred work never does). `lifecycle.stop()` waits for it within its
   * deadline.
   */
  settle(): Promise<void>;
  /**
   * `settle()` within `limitMs`: whether no deferred work is pending by then (at once `true` when
   * none is, `false` for a limit of `0` or less with work pending). The work left keeps running.
   * The entry of a platform that freezes the process after its answer (AWS Lambda, Azure
   * Functions) waits so for the work its call deferred.
   */
  settleWithin(limitMs: number): Promise<boolean>;
  /**
   * Runs `run` every `intervalMs` until the returned function is called; a failure is logged with
   * `name`, and a run that has not ended when the next is due makes that one skip.
   * @param name What the loop does, for the log: `leyyo.core.EndpointMemory.refresh`.
   * @param intervalMs The time between runs.
   * @param run The work of one run.
   * @param options `isPending`: a run that is running counts in `pending`, so the stop
   * (`settle`) waits for its I/O before the shutdown hooks close what it uses (common-1567).
   */
  every(
    name: string,
    intervalMs: number,
    run: () => unknown,
    options?: BackgroundRunOptions,
  ): StopWork;
  /**
   * Runs `run` once after `delayMs` (the next try of what failed), unless the returned function
   * is called before; a failure is logged with `name`.
   * @param name What the try does, for the log: `leyyo.core.Connections.try`.
   * @param delayMs The wait before the try.
   * @param run The work of the try.
   * @param options `isPending`: the try counts in `pending` while it runs, as for `every`.
   */
  retryLater(
    name: string,
    delayMs: number,
    run: () => unknown,
    options?: BackgroundRunOptions,
  ): StopWork;
  /**
   * Runs the loops and retries due at `at` (now by default) and resolves when they ended; only
   * an isolate has any, Node.js runs them on its timers.
   */
  runDue(at?: Date): Promise<void>;
  /**
   * Back to `nodeBackgroundWorkHost`, with the loops of the isolate host and the pending work
   * forgotten (work still running is no longer counted). Only for tests.
   */
  $testReset(): void;
}

class BackgroundWorkImpl implements BackgroundWork {
  private _host: BackgroundWorkHost = nodeBackgroundWorkHost;
  /** The deferred work not yet settled; a set, so a reset forgets it and a late settle is a no-op. */
  private _pending = new Set<Promise<void>>();
  /** What `settle` waits on: resolved when the pending set becomes empty. */
  private _idle: { readonly promise: Promise<void>; readonly resolve: () => void } | undefined;

  get pending(): number {
    return this._pending.size;
  }

  get host(): BackgroundWorkHost {
    return this._host;
  }

  use(host: BackgroundWorkHost): void {
    this._host = host;
  }

  defer(work: Promise<unknown>): void {
    const guarded: Promise<void> = Promise.resolve(work)
      .then(
        () => undefined,
        (e: unknown) => this._fail('deferred work failed', e, undefined),
      )
      .finally(() => {
        this._settled(guarded);
      });
    this._pending.add(guarded);
    this._gauge().inc({});
    const waitUntil = callScope()?.waitUntil;
    if (waitUntil === undefined) {
      this._host.defer(guarded);
      return;
    }
    try {
      waitUntil(guarded);
    } catch (e) {
      // A platform that refuses (the call has ended) leaves the work to the host.
      this._host.defer(guarded);
      void this._fail('the waitUntil of the call refused deferred work', e, undefined);
    }
  }

  settle(): Promise<void> {
    if (this._pending.size === 0) {
      return Promise.resolve();
    }
    if (this._idle === undefined) {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => {
        resolve = r;
      });
      this._idle = { promise, resolve };
    }
    return this._idle.promise;
  }

  async settleWithin(limitMs: number): Promise<boolean> {
    if (this._pending.size === 0) {
      return true;
    }
    if (limitMs <= 0) {
      return false;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const isSettled = await Promise.race([
      this.settle().then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => {
          resolve(false);
        }, limitMs);
      }),
    ]);
    clearTimeout(timer);
    return isSettled;
  }

  every(
    name: string,
    intervalMs: number,
    run: () => unknown,
    options: BackgroundRunOptions = {},
  ): StopWork {
    const guarded = this._counted(this._guard(name, 'background loop failed', run), options);
    let running: Promise<void> | undefined;
    return this._host.every(intervalMs, () => {
      running ??= guarded().finally(() => {
        running = undefined;
      });
      return running;
    });
  }

  retryLater(
    name: string,
    delayMs: number,
    run: () => unknown,
    options: BackgroundRunOptions = {},
  ): StopWork {
    return this._host.retryLater(
      delayMs,
      this._counted(this._guard(name, 'planned retry failed', run), options),
    );
  }

  /** `run` with its running promise deferred, when `isPending` asks for it. */
  private _counted(run: () => Promise<void>, options: BackgroundRunOptions): () => Promise<void> {
    if (options.isPending !== true) {
      return run;
    }
    return () => {
      const running = run();
      this.defer(running);
      return running;
    };
  }

  runDue(at: Date = new Date()): Promise<void> {
    return this._host.runDue(at);
  }

  $testReset(): void {
    this._host = nodeBackgroundWorkHost;
    isolateHost.$testReset();
    this._pending = new Set();
    this._idle?.resolve();
    this._idle = undefined;
  }

  /** Takes a settled work off the pending ones; the last one wakes `settle`. */
  private _settled(work: Promise<void>): void {
    if (!this._pending.delete(work)) {
      // Forgotten by a reset of a test.
      return;
    }
    this._gauge().dec({});
    if (this._pending.size === 0 && this._idle !== undefined) {
      const idle = this._idle;
      this._idle = undefined;
      idle.resolve();
    }
  }

  /**
   * The gauge of the pending work, asked of `metricFactory` each time (a map lookup): created on
   * first use, and again after a test reset the metrics.
   */
  private _gauge(): ReturnType<typeof metricFactory.$leyyo.obtain> {
    return metricFactory.$leyyo.obtain('gauge', PENDING_METRIC);
  }

  /**
   * `run` as work that never rejects: a throw or a rejection is logged with `name`. It starts at
   * once, in the turn of the timer (or of `runDue`), as a timer callback of its own would.
   */
  private _guard(name: string, message: string, run: () => unknown): () => Promise<void> {
    return () => {
      let result: unknown;
      try {
        result = run();
      } catch (e) {
        return this._fail(message, e, name);
      }
      return Promise.resolve(result).then(
        () => undefined,
        (e: unknown) => this._fail(message, e, name),
      );
    };
  }

  /** Logs a failure; the logger is loaded then, as it imports modules that use this one. */
  private _fail(message: string, e: unknown, name: string | undefined): Promise<void> {
    return import('../log/logger.ts')
      .then(({ logger }) => {
        logger
          .named('leyyo.core.BackgroundWork')
          .error(message, e, name === undefined ? {} : { name });
      })
      .catch(() => undefined);
  }
}

/**
 * Work after the answer and the loops of the application: `backgroundWork.defer(promise)`,
 * `backgroundWork.every(name, ms, run)`, `backgroundWork.retryLater(name, ms, run)`;
 * `backgroundWork.use(isolateBackgroundWorkHost)` on an edge runtime.
 */
export const backgroundWork: BackgroundWork = new BackgroundWorkImpl();

import { callScope } from '../handler/scope.ts';

/** Stops a loop of `every` or cancels a planned `retryLater`; calling it again does nothing. */
export type StopWork = () => void;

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
    const timer = setInterval(() => {
      void run();
    }, intervalMs);
    unrefTimer(timer);
    return () => {
      clearInterval(timer);
    };
  }

  retryLater(delayMs: number, run: () => Promise<void>): StopWork {
    const timer = setTimeout(() => {
      void run();
    }, delayMs);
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
   * Runs `run` every `intervalMs` until the returned function is called; a failure is logged with
   * `name`, and a run that has not ended when the next is due makes that one skip.
   * @param name What the loop does, for the log: `leyyo.core.EndpointMemory.refresh`.
   */
  every(name: string, intervalMs: number, run: () => unknown): StopWork;
  /**
   * Runs `run` once after `delayMs` (the next try of what failed), unless the returned function
   * is called before; a failure is logged with `name`.
   * @param name What the try does, for the log: `leyyo.core.Connections.try`.
   */
  retryLater(name: string, delayMs: number, run: () => unknown): StopWork;
  /**
   * Runs the loops and retries due at `at` (now by default) and resolves when they ended; only
   * an isolate has any, Node.js runs them on its timers.
   */
  runDue(at?: Date): Promise<void>;
  /** Back to `nodeBackgroundWorkHost`, with the loops of the isolate host forgotten. Only for tests. */
  $testReset(): void;
}

class BackgroundWorkImpl implements BackgroundWork {
  private _host: BackgroundWorkHost = nodeBackgroundWorkHost;

  get host(): BackgroundWorkHost {
    return this._host;
  }

  use(host: BackgroundWorkHost): void {
    this._host = host;
  }

  defer(work: Promise<unknown>): void {
    const guarded = Promise.resolve(work).then(
      () => undefined,
      (e: unknown) => this._fail('deferred work failed', e, undefined),
    );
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

  every(name: string, intervalMs: number, run: () => unknown): StopWork {
    const guarded = this._guard(name, 'background loop failed', run);
    let running: Promise<void> | undefined;
    return this._host.every(intervalMs, () => {
      running ??= guarded().finally(() => {
        running = undefined;
      });
      return running;
    });
  }

  retryLater(name: string, delayMs: number, run: () => unknown): StopWork {
    return this._host.retryLater(delayMs, this._guard(name, 'planned retry failed', run));
  }

  runDue(at: Date = new Date()): Promise<void> {
    return this._host.runDue(at);
  }

  $testReset(): void {
    this._host = nodeBackgroundWorkHost;
    isolateHost.$testReset();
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

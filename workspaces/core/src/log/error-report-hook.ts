import type { BaseError } from '../errors/base.error.ts';
import { testResets } from '../registry/test-resets.ts';
import { logger } from './logger.ts';

const log = logger.named('leyyo.core.ErrorReportHook');

/**
 * One error the core hands to the error reporters (`errorReportHook`): the error that ended a
 * call, a fatal error of the process, or the error of a failed start.
 */
export interface ErrorReportEvent {
  /**
   * Where it came from: the end of a handler call (`call`), an uncaught exception or an unhandled
   * rejection of the process, or a failed `lifecycle.start` (`start`).
   */
  readonly source: 'call' | 'uncaught-exception' | 'unhandled-rejection' | 'start';
  /** What was thrown, before any error mapper (`pipeline.mapError`) and cast. */
  readonly error: unknown;
  /**
   * For a call: the error it was answered with, after the error mappers and the cast; the same
   * object as `error` when nothing changed it.
   */
  readonly answered?: BaseError;
  /**
   * The status the call was answered with (400-599), as the core records it: a failure after the
   * caller went away is that leaving's 4xx. 500 for the fatal errors and a failed start.
   */
  readonly status: number;
  /** For a call: its context kind (`http`, `event`, `queue`...). */
  readonly context?: string;
  /** For a call: its handler, `Class.member`. */
  readonly target?: string;
}

/** A reporter of errors (`@leyyo/error`): what every error tracker of a service goes through. */
export interface ErrorReportListener {
  /** The name in the log line of its failure. */
  readonly name: string;
  /**
   * Takes one error. Runs where the error ended: inside the call's context and trace span for a
   * call, so the context and the trace ids can be read. Must not block; sending is its own
   * background work. A throw is logged once per listener and swallowed.
   */
  report(event: ErrorReportEvent): void;
  /**
   * Sends what was handed over, at most `timeoutMs`; the core waits for it before the process
   * ends on a fatal error, beside the flush of the log writer. Optional.
   */
  flush?(timeoutMs: number): Promise<unknown>;
}

/**
 * Where the errors of the process reach the error reporters (common-1961), with any number of
 * listeners: the error that ends every handler call (also one of an enricher, a check, the input
 * pipeline, an interceptor or a failing `complete`), before and after the error mappers, an
 * uncaught exception, an unhandled rejection and a failed start. An interceptor sees only the
 * errors of what it wraps; this sees every one. Every error is handed over whatever its status:
 * the listener chooses. Nothing is done without a listener.
 */
export interface ErrorReportHook {
  /** Whether a listener is registered. */
  readonly isOn: boolean;
  /**
   * Adds a listener; the same listener added again is kept once. Returns the function that takes
   * it off.
   */
  listen(listener: ErrorReportListener): () => void;
  /**
   * Hands an error to every listener, in the order they were added. Never throws: a listener that
   * fails is logged once (per listener) and the others still get it. The core calls it; a package
   * calls it only for an error that ends work the core does not run.
   */
  report(event: ErrorReportEvent): void;
  /**
   * Waits for the `flush` of every listener, at most `timeoutMs`; never rejects. The fatal handler
   * (`handleUncaught`) calls it before the process ends.
   */
  flush(timeoutMs: number): Promise<void>;
  /** Back to no listeners. Only for tests. */
  $testReset(): void;
}

class ErrorReportHookImpl implements ErrorReportHook {
  private readonly _listeners: ErrorReportListener[] = [];
  /** The listeners whose failure was logged already, so a broken one is told once. */
  private _failed = new WeakSet<ErrorReportListener>();

  get isOn(): boolean {
    return this._listeners.length > 0;
  }

  listen(listener: ErrorReportListener): () => void {
    if (!this._listeners.includes(listener)) {
      this._listeners.push(listener);
    }
    return () => {
      const index = this._listeners.indexOf(listener);
      if (index >= 0) {
        this._listeners.splice(index, 1);
      }
    };
  }

  report(event: ErrorReportEvent): void {
    for (const listener of [...this._listeners]) {
      try {
        listener.report(event);
      } catch (e) {
        this._fail(listener, e);
      }
    }
  }

  async flush(timeoutMs: number): Promise<void> {
    const flushes: Promise<unknown>[] = [];
    for (const listener of this._listeners) {
      if (listener.flush === undefined) {
        continue;
      }
      try {
        flushes.push(
          Promise.resolve(listener.flush(timeoutMs)).catch((e: unknown) => {
            this._fail(listener, e);
          }),
        );
      } catch (e) {
        this._fail(listener, e);
      }
    }
    if (flushes.length === 0) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
      // Where timers are objects (Node.js), the wait never keeps the process alive.
      (timer as { unref?: () => void }).unref?.();
    });
    try {
      await Promise.race([Promise.all(flushes), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  $testReset(): void {
    this._listeners.length = 0;
    this._failed = new WeakSet();
  }

  /** Logs a failure of a listener once; the error being reported goes on as it is. */
  private _fail(listener: ErrorReportListener, e: unknown): void {
    if (this._failed.has(listener)) {
      return;
    }
    this._failed.add(listener);
    try {
      log.warn('an error reporter failed', e, { listener: listener.name });
    } catch {
      // Nothing is left to report on.
    }
  }
}

/** The one error-report hook of the process; `@leyyo/error` listens to it. */
export const errorReportHook: ErrorReportHook = new ErrorReportHookImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.error-report-hook', () => {
  errorReportHook.$testReset();
});

import { processHost } from '../lifecycle/process-host.ts';
import { errorReportHook } from './error-report-hook.ts';
import { logger } from './logger.ts';

const log = logger.named('leyyo.core.Process');

/** Options of `handleUncaught`. */
export interface UncaughtOptions {
  /** Exit code of the process; 1 by default. */
  readonly exitCode?: number;
  /** How long the log writer may take to write its last lines; 2 seconds by default. */
  readonly flushTimeoutMs?: number;
  /** Ends the process; `processHost.exit` by default (tests pass their own). */
  readonly exit?: (code: number) => void;
}

const INSTALLED = Symbol.for('leyyo.core.uncaught');

/** Errors their owner logged already (a failed start): the fatal handler adds no second line. */
const reported = new WeakSet<object>();

/** Whether `handleUncaught` was called in this process. */
function isInstalled(): boolean {
  return (globalThis as Record<symbol, boolean | undefined>)[INSTALLED] === true;
}

/**
 * What happens to an uncaught exception or an unhandled rejection: a `fatal` line, the error
 * handed to the error reporters (`errorReportHook`), the writer and the reporters flushed (within
 * the time limit), then the process ends.
 * @internal
 */
export function $leyyoUncaughtHandler(
  options: UncaughtOptions = {},
): (kind: 'exception' | 'rejection', error: unknown) => Promise<void> {
  const exit =
    options.exit ??
    ((code: number) => {
      processHost.exit(code);
    });
  return async (kind, error) => {
    // The process ends whatever the writer does: a line or a flush that throws must not reject
    // this handler, or its rejection would run it again, line after line, and never exit.
    try {
      const flushTimeoutMs = options.flushTimeoutMs ?? 2000;
      if (typeof error !== 'object' || error === null || !reported.has(error)) {
        log.fatal(kind === 'exception' ? 'uncaught exception' : 'unhandled rejection', error);
        // The error reporters get it too (common-1961); the hook never throws.
        errorReportHook.report({
          source: kind === 'exception' ? 'uncaught-exception' : 'unhandled-rejection',
          error,
          status: 500,
        });
      }
      const timeout = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, flushTimeoutMs);
        // Where timers are objects (Node.js), the wait never keeps the process alive.
        (timer as { unref?: () => void }).unref?.();
      });
      // The log writer and the error reporters send what they hold, side by side.
      await Promise.race([
        Promise.all([
          Promise.resolve().then(() => logger.flush()),
          errorReportHook.flush(flushTimeoutMs),
        ]),
        timeout,
      ]);
    } catch {
      // Nothing is left to report it to.
    } finally {
      exit(options.exitCode ?? 1);
    }
  };
}

/**
 * Ends the process on an uncaught exception or an unhandled rejection, after a `fatal` line and
 * a flush of the log writer; call it once in the application's entry point. Calling it again
 * does nothing. The errors and the exit come from `processHost`: on an isolate the line is
 * written and flushed, and the platform decides about the isolate.
 */
export function handleUncaught(options: UncaughtOptions = {}): void {
  if (isInstalled()) {
    return;
  }
  (globalThis as Record<symbol, boolean | undefined>)[INSTALLED] = true;
  const handle = $leyyoUncaughtHandler(options);
  // Through the process host: `process` events on Node.js, the global error events of an isolate.
  processHost.onFatal((kind, e) => {
    void handle(kind, e);
  });
}

/**
 * Ends the process with `exitCode` (1 by default) when `error`, logged already by its owner (a failed start of
 * the lifecycle), is rethrown and nothing catches it: the rejection of `await lifecycle.start()` in
 * an entry point. Without it Node.js would print the error a second time, as an uncaught trace. A
 * caller that catches it keeps the process; the watch ends on the next turn of the event loop, by
 * when Node.js has reported a rejection nobody handles. Another fatal error in that turn is
 * handled as `handleUncaught` does, unless `handleUncaught` was called (it handles it then).
 * @internal
 */
export function $leyyoExitWhenUncaught(
  error: unknown,
  options: UncaughtOptions = {},
  exitCode = options.exitCode ?? 1,
): void {
  if (typeof error === 'object' && error !== null) {
    reported.add(error);
  }
  const exit =
    options.exit ??
    ((code: number) => {
      processHost.exit(code);
    });
  const stop = processHost.onFatal((kind, fatal) => {
    stop();
    if (fatal === error) {
      exit(exitCode);
    } else if (!isInstalled()) {
      void $leyyoUncaughtHandler(options)(kind, fatal);
    }
  });
  const timer = setTimeout(stop, 0);
  // Where timers are objects (Node.js), the watch never keeps the process alive.
  (timer as { unref?: () => void }).unref?.();
}

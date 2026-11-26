import { processHost } from '../lifecycle/process-host.ts';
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

/**
 * What happens to an uncaught exception or an unhandled rejection: a `fatal` line, the writer
 * flushed (within the time limit), then the process ends.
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
      log.fatal(kind === 'exception' ? 'uncaught exception' : 'unhandled rejection', error);
      const timeout = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, options.flushTimeoutMs ?? 2000);
        // Where timers are objects (Node.js), the wait never keeps the process alive.
        (timer as { unref?: () => void }).unref?.();
      });
      await Promise.race([Promise.resolve().then(() => logger.flush()), timeout]);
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
  const slot = globalThis as Record<symbol, boolean | undefined>;
  if (slot[INSTALLED] === true) {
    return;
  }
  slot[INSTALLED] = true;
  const handle = $leyyoUncaughtHandler(options);
  // Through the process host: `process` events on Node.js, the global error events of an isolate.
  processHost.onFatal((kind, e) => {
    void handle(kind, e);
  });
}

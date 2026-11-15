import { logger } from './logger.ts';

/** Options of `handleUncaught`. */
export interface UncaughtOptions {
  /** Exit code of the process; 1 by default. */
  readonly exitCode?: number;
  /** How long the log writer may take to write its last lines; 2 seconds by default. */
  readonly flushTimeoutMs?: number;
  /** Ends the process; `process.exit` by default (tests pass their own). */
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
  const exit = options.exit ?? ((code: number) => process.exit(code));
  return async (kind, error) => {
    // The process ends whatever the writer does: a line or a flush that throws must not reject
    // this handler, or its rejection would run it again, line after line, and never exit.
    try {
      logger
        .named('leyyo.core.Process')
        .fatal(kind === 'exception' ? 'uncaught exception' : 'unhandled rejection', error);
      const timeout = new Promise<void>((resolve) => {
        setTimeout(resolve, options.flushTimeoutMs ?? 2000).unref();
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
 * does nothing.
 */
export function handleUncaught(options: UncaughtOptions = {}): void {
  const slot = globalThis as Record<symbol, boolean | undefined>;
  if (slot[INSTALLED] === true) {
    return;
  }
  slot[INSTALLED] = true;
  const handle = $leyyoUncaughtHandler(options);
  process.on('uncaughtException', (e) => {
    void handle('exception', e);
  });
  process.on('unhandledRejection', (reason) => {
    void handle('rejection', reason);
  });
}

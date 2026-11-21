import { logger } from '../log/logger.ts';

const log = logger.named('leyyo.core.Closing');

/**
 * Closing a client of a library (a pool, a driver, a session) when its failure must not stop the
 * caller: a stop that goes on with the next client, a connection given up after a failed open.
 * The failure is logged as `warn`, never swallowed.
 */
export interface Closing {
  /**
   * Runs `close`; a throw or a rejection is logged as `warn` with `about` (the area, the name of
   * the connection, what was closed) and never reaches the caller.
   */
  quietly(close: () => unknown, about: Readonly<Record<string, unknown>>): Promise<void>;
}

class ClosingImpl implements Closing {
  async quietly(close: () => unknown, about: Readonly<Record<string, unknown>>): Promise<void> {
    try {
      await close();
    } catch (e) {
      log.warn('a client did not close cleanly', e, about);
    }
  }
}

/** Closing library clients without hiding their failures. */
export const closing: Closing = new ClosingImpl();

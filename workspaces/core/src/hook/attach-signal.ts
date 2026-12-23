import { BaseError } from '../errors/base.error.ts';
import { logger } from '../log/logger.ts';

const log = logger.named('leyyo.core.AttachSignal');

/**
 * Tells that something that takes reports was attached or removed: a transport of the hub, a hook
 * of a hook set. Code on a hot path (the marker of an endpoint, called with every call or message)
 * compares `epoch` with the one it saw last, one number read, instead of asking for a transport or
 * a hook every time; the endpoint tools listen, to notice a consumer that came late.
 * @internal
 */
export interface AttachSignal {
  /** Goes up with every attach and every reset; never down. */
  readonly epoch: number;
  /** Counts a change and tells the listeners; what one throws is logged and never reaches the one attaching. */
  changed(): void;
  /** Calls `listener` after every change, for the life of the process. */
  onChange(listener: () => void): void;
}

class AttachSignalImpl implements AttachSignal {
  epoch = 0;
  private readonly _listeners: (() => void)[] = [];

  changed(): void {
    this.epoch += 1;
    for (const listener of this._listeners) {
      try {
        listener();
      } catch (e) {
        // A listener only looks; an attach never fails for it.
        log.warn('a listener of an attach failed', BaseError.cast(e));
      }
    }
  }

  onChange(listener: () => void): void {
    this._listeners.push(listener);
  }
}

/** The signal of every attach of a hub transport or a hook. */
export const attachSignal: AttachSignal = new AttachSignalImpl();

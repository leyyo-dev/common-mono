import { token } from '../di/token.ts';
import { asl } from './asl.ts';

/** Has the signal of a call; read only when the signal is asked for. */
interface SignalSource {
  readonly signal: AbortSignal;
}

/**
 * The signal of the active call, or the source that makes it when it is first asked for (the
 * handler context): forks share it, so work started by the call stops with it.
 */
const SIGNAL = token<AbortSignal | SignalSource>('leyyo.core.CallSignal', { snapshot: 'omit' });

/**
 * The signal of the call a piece of code runs in: the handler's `ctx.signal`, aborted when the call
 * should stop (`@Timeout` answered 504, the caller went away). A handler sets it when it starts;
 * an outgoing call that is given no signal of its own takes it (http-324), so work for a caller
 * that left is canceled without the handler passing `ctx.signal` on by hand.
 */
export interface CallSignal {
  /** The signal of the active call; `undefined` outside a handler. */
  readonly signal: AbortSignal | undefined;
  /** Gives the active context the signal of its call; nothing outside a context. */
  set(signal: AbortSignal): void;
  /**
   * Gives the active context the source of its call's signal, read only when `signal` is asked
   * for, so a call that never asks makes no signal (server-562); nothing outside a context.
   * @internal
   */
  setSource(source: { readonly signal: AbortSignal }): void;
}

class CallSignalImpl implements CallSignal {
  get signal(): AbortSignal | undefined {
    const found = asl.find(SIGNAL);
    return found === undefined || found instanceof AbortSignal ? found : found.signal;
  }

  set(signal: AbortSignal): void {
    this._write(signal);
  }

  setSource(source: SignalSource): void {
    this._write(source);
  }

  private _write(value: AbortSignal | SignalSource): void {
    // One read of the storage: every handler call writes its signal (server-532).
    const storage = asl.$leyyo;
    const frame = storage.active();
    if (frame !== undefined) {
      storage.writeIn(frame, SIGNAL, value, false);
    }
  }
}

/** The signal of the active call: `callSignal.signal`. */
export const callSignal: CallSignal = new CallSignalImpl();

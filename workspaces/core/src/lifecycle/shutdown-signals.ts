import { processHost } from './process-host.ts';

/** The signals a running application drains on: Kubernetes sends `SIGTERM`, a terminal `SIGINT`. */
const SIGNALS: readonly NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];

/** What the signals stop: a lifecycle that starts, runs or runs a task. */
interface Stoppable {
  stop(): Promise<readonly { readonly error?: unknown }[]>;
}

/**
 * The default answer to the shutdown signals: without it Node.js ends the process at once on
 * `SIGTERM`, so a consumer never commits its offset or leaves its group and a running job is cut.
 * From the start of the application on, while nothing else listens to `SIGTERM` or `SIGINT` (no
 * `@leyyo/app-infra`, whose `InfraHost` takes them with its drain delay and force exit, and no
 * handler of the application's own), the first signal stops every lifecycle (its drain
 * and shutdown hooks, within `LIFECYCLE_STOP_TIMEOUT_MS`) and exits with 0, or 1 when a hook
 * failed; a second signal starts nothing new. A lifecycle that still starts gives its start up and
 * closes what it opened; a task of `leyyo run` that does not end in time exits with 143.
 */
export interface ShutdownSignals {
  /**
   * Called by the lifecycle when it starts, and again when it runs: listens to the signals for it, unless something else
   * listens to them already.
   */
  take(lifecycle: Stoppable, onSignal?: (signal: NodeJS.Signals) => void): void;
  /** Called by the lifecycle when it stops: the signals are let go once no lifecycle runs. */
  release(lifecycle: Stoppable): void;
  /** Whether core listens to the signals now. */
  readonly isListening: boolean;
  /** Only for tests: lets the signals go and forgets the lifecycles and a stop begun. */
  $testReset(): void;
}

class ShutdownSignalsImpl implements ShutdownSignals {
  private readonly _running = new Set<Stoppable>();
  /** The function that stops each listener of a signal. */
  private readonly _listeners = new Map<NodeJS.Signals, () => void>();
  private _isStopping = false;
  /** Tells the signal (the lifecycle logs it; this module imports no log, which imports the lifecycle). */
  private _onSignal: ((signal: NodeJS.Signals) => void) | undefined;

  get isListening(): boolean {
    return this._listeners.size > 0;
  }

  take(lifecycle: Stoppable, onSignal?: (signal: NodeJS.Signals) => void): void {
    this._onSignal ??= onSignal;
    if (!this.isListening && SIGNALS.some((s) => processHost.hasSignalListener(s))) {
      // Another owner (app-infra, the application) answers them.
      return;
    }
    this._running.add(lifecycle);
    if (this.isListening) {
      return;
    }
    for (const signal of SIGNALS) {
      this._listeners.set(
        signal,
        processHost.onSignal(signal, () => {
          this._stop(signal);
        }),
      );
    }
  }

  release(lifecycle: Stoppable): void {
    this._running.delete(lifecycle);
    if (this._running.size > 0 || this._isStopping) {
      return;
    }
    for (const stop of this._listeners.values()) {
      stop();
    }
    this._listeners.clear();
  }

  $testReset(): void {
    this._isStopping = false;
    this._running.clear();
    this._onSignal = undefined;
    for (const stop of this._listeners.values()) {
      stop();
    }
    this._listeners.clear();
  }

  /** Stops every running lifecycle once, then ends the process with what the stops gave. */
  private _stop(signal: NodeJS.Signals): void {
    if (this._isStopping) {
      return;
    }
    this._isStopping = true;
    this._onSignal?.(signal);
    const stops = [...this._running].map((l) => l.stop());
    void Promise.allSettled(stops).then((results) => {
      const isFailed = results.some(
        (r) => r.status === 'rejected' || r.value.some((h) => h.error !== undefined),
      );
      processHost.exit(isFailed ? 1 : 0);
    });
  }
}

/** The default answer of the process to `SIGTERM` and `SIGINT`. */
export const shutdownSignals: ShutdownSignals = new ShutdownSignalsImpl();

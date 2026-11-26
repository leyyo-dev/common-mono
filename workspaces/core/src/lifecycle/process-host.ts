/** A signal that asks the process to stop: Kubernetes sends `SIGTERM`, a terminal `SIGINT`. */
export type ProcessSignal = NodeJS.Signals;

/** What ended the process abnormally: an uncaught exception or an unhandled rejection. */
export type ProcessFatalKind = 'exception' | 'rejection';

/**
 * What the runtime that runs the application offers of a process: its signals, its end, its fatal
 * errors and its age. On Node.js (`nodeProcessHost`) it is the `process` object; an edge runtime
 * (`isolateProcessHost`) has no signals and no exit, as the platform owns the isolate. Core and
 * the leyyo packages (the shutdown signals, `handleUncaught`, `@leyyo/app-infra`) use it instead
 * of `process`, so they run on both.
 */
export interface ProcessHost {
  /** The name of the host, for reports: `node`, `isolate`. */
  readonly name: string;
  /** Whether the runtime sends signals; an isolate gets none. */
  readonly hasSignals: boolean;
  /** Listens to a signal; returns a function that stops listening. Does nothing without signals. */
  onSignal(signal: ProcessSignal, listener: () => void): () => void;
  /** Whether anything listens to a signal already (the application, another package). */
  hasSignalListener(signal: ProcessSignal): boolean;
  /** Ends the process with `code`; an isolate is ended by its platform, so it does nothing there. */
  exit(code: number): void;
  /**
   * Listens to the errors nothing caught: uncaught exceptions and unhandled rejections. Returns a
   * function that stops listening.
   */
  onFatal(listener: (kind: ProcessFatalKind, error: unknown) => void): () => void;
  /** How long the process (or the isolate) has run, in seconds. */
  uptimeSeconds(): number;
}

/** The process of Node.js (and of Bun and Deno, which give the same `process` object). */
class NodeProcessHostImpl implements ProcessHost {
  readonly name = 'node';
  readonly hasSignals = true;

  onSignal(signal: ProcessSignal, listener: () => void): () => void {
    process.on(signal, listener);
    return () => {
      process.off(signal, listener);
    };
  }

  hasSignalListener(signal: ProcessSignal): boolean {
    return process.listenerCount(signal) > 0;
  }

  exit(code: number): void {
    process.exit(code);
  }

  onFatal(listener: (kind: ProcessFatalKind, error: unknown) => void): () => void {
    const onException = (e: unknown): void => {
      listener('exception', e);
    };
    const onRejection = (reason: unknown): void => {
      listener('rejection', reason);
    };
    process.on('uncaughtException', onException);
    process.on('unhandledRejection', onRejection);
    return () => {
      process.off('uncaughtException', onException);
      process.off('unhandledRejection', onRejection);
    };
  }

  uptimeSeconds(): number {
    return process.uptime();
  }
}

/** The `process` object of Node.js: signals, `process.exit`, its fatal events, `process.uptime()`. */
export const nodeProcessHost: ProcessHost = new NodeProcessHostImpl();

/** The global scope of an isolate, where it has event listeners (Workers, Deno). */
interface IsolateScope {
  addEventListener?: (type: string, listener: (event: IsolateErrorEvent) => void) => void;
  removeEventListener?: (type: string, listener: (event: IsolateErrorEvent) => void) => void;
}

/** The fields of an `error` or `unhandledrejection` event that are read. */
interface IsolateErrorEvent {
  readonly error?: unknown;
  readonly reason?: unknown;
}

/** An isolate of an edge runtime: no signals, no exit, the global error events. */
class IsolateProcessHostImpl implements ProcessHost {
  readonly name = 'isolate';
  readonly hasSignals = false;

  onSignal(): () => void {
    return () => undefined;
  }

  hasSignalListener(): boolean {
    return false;
  }

  exit(): void {
    // The platform ends the isolate; the application only stops answering.
  }

  onFatal(listener: (kind: ProcessFatalKind, error: unknown) => void): () => void {
    const scope = globalThis as IsolateScope;
    const onError = (event: IsolateErrorEvent): void => {
      listener('exception', event.error);
    };
    const onRejection = (event: IsolateErrorEvent): void => {
      listener('rejection', event.reason);
    };
    scope.addEventListener?.('error', onError);
    scope.addEventListener?.('unhandledrejection', onRejection);
    return () => {
      scope.removeEventListener?.('error', onError);
      scope.removeEventListener?.('unhandledrejection', onRejection);
    };
  }

  uptimeSeconds(): number {
    // `performance.now()` counts from the start of the isolate.
    return performance.now() / 1000;
  }
}

/**
 * An isolate of an edge runtime (Cloudflare Workers, Vercel Edge, Deno Deploy): no signals, an
 * exit that does nothing, the global `error` and `unhandledrejection` events, the age of the
 * isolate. `processHost.use(isolateProcessHost)` before the application starts.
 */
export const isolateProcessHost: ProcessHost = new IsolateProcessHostImpl();

/** The host core uses, and the means to set it. */
export interface CurrentProcessHost extends ProcessHost {
  /** The host in use; `nodeProcessHost` by default. */
  readonly current: ProcessHost;
  /**
   * Uses `host` from now on: `isolateProcessHost` on an edge runtime, before the application
   * starts (listeners taken before stay on the host they were given to).
   */
  use(host: ProcessHost): void;
  /** Back to `nodeProcessHost`. Only for tests. */
  $testReset(): void;
}

class CurrentProcessHostImpl implements CurrentProcessHost {
  private _host: ProcessHost = nodeProcessHost;

  get current(): ProcessHost {
    return this._host;
  }

  get name(): string {
    return this._host.name;
  }

  get hasSignals(): boolean {
    return this._host.hasSignals;
  }

  use(host: ProcessHost): void {
    this._host = host;
  }

  onSignal(signal: ProcessSignal, listener: () => void): () => void {
    return this._host.onSignal(signal, listener);
  }

  hasSignalListener(signal: ProcessSignal): boolean {
    return this._host.hasSignalListener(signal);
  }

  exit(code: number): void {
    this._host.exit(code);
  }

  onFatal(listener: (kind: ProcessFatalKind, error: unknown) => void): () => void {
    return this._host.onFatal(listener);
  }

  uptimeSeconds(): number {
    return this._host.uptimeSeconds();
  }

  $testReset(): void {
    this._host = nodeProcessHost;
  }
}

/**
 * The process host of the application: `processHost.onSignal('SIGTERM', stop)`,
 * `processHost.exit(1)`, `processHost.uptimeSeconds()`; `processHost.use(isolateProcessHost)` on
 * an edge runtime.
 */
export const processHost: CurrentProcessHost = new CurrentProcessHostImpl();

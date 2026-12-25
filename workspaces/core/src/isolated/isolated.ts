import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, type ResourceLimits } from 'node:worker_threads';
import { lazyMode } from '../catalog/lazy.ts';
import { configCommits } from '../config/commit-signal.ts';
import { config } from '../config/engine.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { metricFactory } from '../infra/metric-factory.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { logger } from '../log/logger.ts';
import { builtin } from '../registry/builtins.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { testResets } from '../registry/test-resets.ts';
import { isolatedCodec } from './codec.ts';
import { IsolatedAbortedError } from './isolated-aborted.error.ts';
import { IsolatedTimeoutError } from './isolated-timeout.error.ts';
import { IsolatedWorkerError } from './isolated-worker.error.ts';
import type {
  FromWorkerMessage,
  IsolatedCall,
  IsolatedMeasurement,
  ToWorkerMessage,
} from './messages.ts';
import { isolatedRelay, type IsolatedRelay } from './relay.ts';
import {
  ISOLATED_MARKER,
  isolatedWorkerMode,
  type IsolatedTarget,
  type IsolatedWorkerData,
} from './worker-mode.ts';

export type { IsolatedTarget } from './worker-mode.ts';
export type {
  IsolatedRelay,
  IsolatedRelayCallOptions,
  IsolatedRelayHandler,
  IsolatedRelayLeyyo,
} from './relay.ts';

/** The definition of `@Isolated`. */
const isolatedDef = builtin('leyyo.core.Isolated', () =>
  registry.$leyyo.defineSystem({
    fqn: 'leyyo.core.Isolated',
    targets: ['class'],
    inherit: 'none',
    onDecorate(_options, context) {
      // Defined on the main thread, its modules stay loaded there: what isolation was for is lost.
      if (!isolatedWorkerMode.isActive && !lazyMode.isOff) {
        const name = String(context.name ?? 'an anonymous class');
        developerWarnings.warn(
          'leyyo.core.isolated.loaded.in.main',
          `${name} is @Isolated, yet it is loaded on the main thread`,
          {
            target: name,
            hint: 'An isolated class runs in a worker that is terminated after its call, so what it imports is freed; imported on the main thread, it and its imports stay in memory for good.',
            fix: `Import ${name} only with import type where it is called, and run it with isolated.entry<${name}>(fqn, new URL('./its-file.ts', import.meta.url)).run(...). Tests that call it directly set LEYYO_LAZY=off.`,
          },
        );
      }
    },
  }),
);

/**
 * Marks a class whose methods run in a worker thread of their own (`isolated.run`): the worker
 * imports the class's module, runs one call and is terminated, so everything the call loaded is
 * freed again. For rarely used code with heavy imports (a report, an export, a migration): a
 * module imported in the main thread can never be unloaded. Only a class marked so runs isolated.
 * ```ts
 * @Isolated()
 * @Fqn(FQN)
 * export class MonthlyReport {
 *   async build(month: string): Promise<ReportSummary> { ... }
 * }
 * ```
 */
export const Isolated = isolatedDef.factory(() => isolatedDef.decorate());

/** The names of the methods of `T`. */
export type IsolatedMethod<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => unknown ? K : never;
}[keyof T] &
  string;

/** The arguments of the method `M` of `T`. */
export type IsolatedArgs<T, M extends keyof T> = T[M] extends (...args: infer A) => unknown
  ? A
  : never;

/** The result of the method `M` of `T`, awaited. */
export type IsolatedResult<T, M extends keyof T> = T[M] extends (...args: never[]) => infer R
  ? Awaited<R>
  : never;

/** Options of an isolated call. */
export interface IsolatedRunOptions {
  /** Aborts the call: the worker's own signal (`isolated.signal`) aborts, then it is terminated. */
  readonly signal?: AbortSignal;
  /**
   * Tells the worker that the caller stops (a deploy) without ending the call: the worker's
   * `isolated.signal` aborts, so its method may finish early, but the call goes on to its answer,
   * nothing is terminated, and the calls the method makes (`callSignal`) are not cut. How long it
   * may still take is the caller's: `signal`, the deadline, or the end of the process.
   */
  readonly stopSignal?: AbortSignal;
  /** The time the call has, in milliseconds; a deadline from now. */
  readonly timeoutMs?: number;
  /** When the call must end, UTC epoch milliseconds; wins over `timeoutMs`. */
  readonly deadline?: number;
  /**
   * How long the worker may take to end after an abort or the deadline before it is terminated;
   * 1000 ms by default.
   */
  readonly abortGraceMs?: number;
  /**
   * How long the worker may take to stop (its shutdown hooks, the last log lines) after it
   * answered, before it is terminated; 10000 ms by default.
   */
  readonly stopTimeoutMs?: number;
  /**
   * Node.js options of the worker. Without it the worker inherits those of this process (Node's
   * default), so a worker of `tsx` or `--conditions` loads its modules as the process does, and
   * process-wide options such as `--expose-gc` are accepted. Given, it replaces them and must hold
   * only options Node allows in a worker; a process-wide one fails the call
   * (`ERR_WORKER_INVALID_EXEC_ARGV`).
   */
  readonly execArgv?: readonly string[];
  /** The memory limits of the worker's isolate (`maxOldGenerationSizeMb`, ...). */
  readonly resourceLimits?: ResourceLimits;
  /**
   * Takes what the worker sends with `isolated.notify` while the call runs (progress, items done),
   * on the main thread, in the order sent; a DTO arrives as its class. Notices after the call
   * settled (its answer, an abort, the deadline) are dropped. A throw is logged, never fails the
   * call.
   */
  readonly onNotice?: (value: unknown) => void;
  /**
   * The name of the invoker the worker runs the call through, instead of calling `method` on an
   * instance of the class: an area that runs its own handlers in workers (a route of a controller,
   * a job of a queue worker) defines it in the worker, where the module of the class imports the
   * area's package (`isolated.$leyyo.defineInvoker`). The invoker gets the class, `method` and the
   * arguments, and its result is the answer. A name no module of the worker defined fails the call
   * (`leyyo.core.isolated.unknown-invoker`).
   */
  readonly invoker?: string;
}

/**
 * Runs a call in an isolated worker for an area: gets the class the worker loaded, the method the
 * caller named (for an area, any name it agrees on with its caller, e.g. the key of a route) and
 * the arguments, in the context of the call, after the worker's lifecycle started.
 */
export type IsolatedInvoker = (cls: AnyClass, method: string, args: readonly unknown[]) => unknown;

/** A typed handle on an isolated class: names it once, then runs its methods in workers. */
export interface IsolatedEntry<T> {
  /** The FQN of the class. */
  readonly fqn: string;
  /** The URL of its module. */
  readonly url: string;
  /**
   * Runs `method` with `args` in a worker of its own and returns its result (`isolated.run`).
   * @throws {BaseError} as `isolated.run`.
   */
  run<M extends IsolatedMethod<T>>(
    method: M,
    args: IsolatedArgs<T, M>,
    options?: IsolatedRunOptions,
  ): Promise<IsolatedResult<T, M>>;
}

/**
 * Runs methods of `@Isolated` classes in worker threads: each call starts a worker, which imports
 * the class's module, starts a lifecycle of its own (its own container, config and logger) and
 * runs the call in a context rebuilt from the caller's; then the worker stops and is terminated,
 * and what it imported is freed. The config is handed over memory to memory and changes on the
 * main thread are forwarded; log lines and metrics come back to the main thread; arguments and
 * results cross as structured clones (DTOs rebuilt as their classes) and errors as leyyo's error
 * envelope, revived by FQN. Starting a worker costs tens of milliseconds plus the imports.
 */
export interface IsolatedRunner {
  /**
   * Runs `method` of the class `target` names with `args` in a worker of its own.
   * @throws {BaseError} The error of the call, revived as its class; `IsolatedAbortedError` when
   * `signal` aborted; `IsolatedTimeoutError` at the deadline; `IsolatedWorkerError`
   * when the worker ended without an answer; `DeveloperError`
   * `leyyo.core.isolated.not-isolated` (the class is not `@Isolated`),
   * `leyyo.core.isolated.unknown-target` (no class of the FQN in the module),
   * `leyyo.core.isolated.wrong-module` (the module does not export the class of the FQN),
   * `leyyo.core.isolated.unknown-method`.
   */
  run(
    target: IsolatedTarget,
    method: string,
    args: readonly unknown[],
    options?: IsolatedRunOptions,
  ): Promise<unknown>;
  /**
   * A typed handle on the class of `fqn` in the module at `url`:
   * `isolated.entry<MonthlyReport>('velo.shop.MonthlyReport', new URL('./monthly-report.ts',
   * import.meta.url))`. Take the class with `import type`, so the main thread never loads it. A
   * `.ts` URL whose file is missing is read as the `.js` beside it (a built application).
   */
  entry<T>(fqn: string, url: string | URL): IsolatedEntry<T>;
  /** Whether this thread is an isolated worker. */
  readonly isWorker: boolean;
  /**
   * The abort signal of the call this worker runs: aborted when the caller aborts or stops
   * (`stopSignal`) or the deadline passes. `undefined` on the main thread.
   */
  readonly signal: AbortSignal | undefined;
  /**
   * Sends `value` to the caller's `onNotice` while the call of this worker runs, e.g. its progress;
   * a structured clone, a DTO rebuilt as its class. On the main thread it does nothing.
   */
  notify(value: unknown): void;
  /**
   * The channel from a worker to the main thread for work that stays on the main thread's open
   * connections: the main thread registers a handler by name (`relay.register`), a worker calls it
   * (`relay.call`) and gets its answer or its error, in the call's context. The messaging areas
   * relay their producers through it (a broker's publish, a queue's add), so a worker opens no
   * connection of its own.
   */
  readonly relay: IsolatedRelay;
  /** The workers alive now. */
  readonly running: number;
  /**
   * Terminates every worker alive; the lifecycle's stop calls it after the drain hooks, so a call
   * still going when the application stops never outlives it.
   */
  terminateAll(): Promise<void>;
  /**
   * Members only leyyo packages use.
   * @internal
   */
  readonly $leyyo: IsolatedRunnerLeyyo;
  /** Only for tests: terminates the workers and forgets the options of `$testUseExecArgv`. */
  $testReset(): Promise<void>;
  /**
   * Only for tests: the Node.js options of the workers of calls that give none (`execArgv`), e.g.
   * `['--import', 'tsx']` for a test of an area whose calls the area makes. A worker inherits the
   * options the process started with, never a change of `process.execArgv`, and the test process
   * of Vitest has no loader of TypeScript.
   */
  $testUseExecArgv(execArgv: readonly string[] | undefined): void;
}

/**
 * The members of `IsolatedRunner` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface IsolatedRunnerLeyyo {
  /** Sets the signal of the call of this worker; the worker's start does it. */
  useSignal(signal: AbortSignal): void;
  /** Sets what sends the notices of this worker to the main thread; the worker's start does it. */
  useNotifier(send: (value: unknown) => void): void;
  /**
   * Defines an invoker by name (`IsolatedRunOptions.invoker`): the package of an area calls it at
   * its import, so it exists in every worker whose class imports that package. The same function
   * may be defined again (a module loaded twice).
   * @throws {DeveloperError} `leyyo.core.isolated.invoker-taken` for another function of the name.
   */
  defineInvoker(name: string, invoker: IsolatedInvoker): void;
  /** The invoker of the name; `undefined` when no module of this thread defined it. */
  invokerOf(name: string): IsolatedInvoker | undefined;
  /**
   * Defines what an area of the main thread hands its side in every worker it starts, by name:
   * `make` runs at each start and its answer (plain data, a structured clone) is read in the
   * worker with `handoverOf`. For what the worker cannot know by itself and that is no config,
   * e.g. which answers the security provider of the main thread gives itself. An answer that
   * cannot be cloned is left out with an error line. A worker that starts a worker hands on what
   * it was handed, unless it defined the name itself. The same function may be defined again.
   * @throws {DeveloperError} `leyyo.core.isolated.handover-taken` for another function of the name.
   */
  defineHandover(name: string, make: () => unknown): void;
  /**
   * What the main thread handed this worker under `name`; `undefined` on the main thread or when
   * the main thread defined no handover of the name.
   */
  handoverOf(name: string): unknown;
}

const log = logger.named('leyyo.core.IsolatedRunner');

/** The default time a worker has to end after an abort. */
const ABORT_GRACE_MS = 1_000;
/** The default time a worker has to stop after its answer. */
const STOP_TIMEOUT_MS = 10_000;
/** The environment keys of a `leyyo run` task: a worker never runs the task again. */
const TASK_KEYS = new Set(['LEYYO_TASK', 'LEYYO_TASK_ARGS']);

/** A worker alive and the layers of the config it has. */
interface Running {
  readonly worker: Worker;
  layers: string;
}

class IsolatedEntryImpl<T> implements IsolatedEntry<T> {
  constructor(
    readonly fqn: string,
    readonly url: string,
    private readonly _runner: IsolatedRunner,
  ) {}

  async run<M extends IsolatedMethod<T>>(
    method: M,
    args: IsolatedArgs<T, M>,
    options?: IsolatedRunOptions,
  ): Promise<IsolatedResult<T, M>> {
    // The worker ran the method of `T` the handle names; its result is the method's.
    return (await this._runner.run(
      { fqn: this.fqn, url: this.url },
      method,
      args,
      options,
    )) as IsolatedResult<T, M>;
  }
}

class IsolatedRunnerImpl implements IsolatedRunner {
  private readonly _running = new Set<Running>();
  private _signal: AbortSignal | undefined;
  private _notifier: ((value: unknown) => void) | undefined;
  /** The invokers of the areas, by name; kept by a test reset, as the modules that defined them. */
  private readonly _invokers = new Map<string, IsolatedInvoker>();
  /** The handovers of the areas, by name; kept by a test reset, as the modules that defined them. */
  private readonly _handovers = new Map<string, () => unknown>();
  /** The options of the workers of calls that give none, set by a test. */
  private _testExecArgv: readonly string[] | undefined;

  constructor() {
    // A change of the config on the main thread reaches the workers alive.
    configCommits.on(() => {
      this._forwardConfig();
    });
  }

  get isWorker(): boolean {
    return isolatedWorkerMode.isActive;
  }

  get signal(): AbortSignal | undefined {
    return this._signal;
  }

  get relay(): IsolatedRelay {
    return isolatedRelay;
  }

  get running(): number {
    return this._running.size;
  }

  readonly $leyyo: IsolatedRunnerLeyyo = {
    useSignal: (signal) => {
      this._signal = signal;
    },
    useNotifier: (send) => {
      this._notifier = send;
    },
    defineInvoker: (name, invoker) => {
      const given = this._invokers.get(name);
      if (given !== undefined && given !== invoker) {
        throw new DeveloperError(
          'leyyo.core.isolated.invoker-taken',
          `Another invoker of isolated calls is defined as ${name}`,
          {
            name,
            hint: 'An area runs its calls in workers through the one invoker of its name; two of one name would run the calls of two areas alike.',
            fix: `Give the invoker a name of its own area (leyyo.http.route, leyyo.queue.job), defined once by the module of the area.`,
          },
        );
      }
      this._invokers.set(name, invoker);
    },
    invokerOf: (name) => this._invokers.get(name),
    defineHandover: (name, make) => {
      const given = this._handovers.get(name);
      if (given !== undefined && given !== make) {
        throw new DeveloperError(
          'leyyo.core.isolated.handover-taken',
          `Another handover of isolated workers is defined as ${name}`,
          {
            name,
            hint: 'An area hands its side in a worker one value of its name; two of one name would overwrite each other.',
            fix: 'Give the handover the name of its own area (leyyo.security), defined once by the module of the area.',
          },
        );
      }
      this._handovers.set(name, make);
    },
    handoverOf: (name) => isolatedWorkerMode.data?.handovers?.[name],
  };

  notify(value: unknown): void {
    this._notifier?.(value);
  }

  /** What the areas hand a worker: those this worker was handed, then the defined ones, made now. */
  private _handoversOf(): Readonly<Record<string, unknown>> {
    const handovers = new Map(Object.entries(isolatedWorkerMode.data?.handovers ?? {}));
    for (const [name, make] of this._handovers) {
      try {
        handovers.set(name, structuredClone(make()));
      } catch (e) {
        // The worker reads no handover of the name; its area fails closed there.
        handovers.delete(name);
        log.error('a handover of an isolated worker was left out', e, { name });
      }
    }
    return Object.fromEntries(handovers);
  }

  entry<T>(fqn: string, url: string | URL): IsolatedEntry<T> {
    return new IsolatedEntryImpl<T>(fqn, this._resolve(url), this);
  }

  run(
    target: IsolatedTarget,
    method: string,
    args: readonly unknown[],
    options: IsolatedRunOptions = {},
  ): Promise<unknown> {
    const params = { target: target.fqn, method };
    if (options.signal?.aborted === true) {
      return Promise.reject(new IsolatedAbortedError(params));
    }
    const deadline =
      options.deadline ??
      (options.timeoutMs === undefined ? undefined : Date.now() + options.timeoutMs);
    const handover = config.$leyyo.handover();
    const call: IsolatedCall = {
      ...(options.invoker === undefined ? {} : { invoker: options.invoker }),
      method,
      args: args.map((a) => isolatedCodec.encodeValue(a)),
      context: isolatedCodec.captureContext(deadline),
    };
    const data: IsolatedWorkerData = {
      config: { values: handover.values, layers: handover.layers, hidden: [] },
      target: { fqn: target.fqn, url: this._resolve(target.url) },
      call,
      handovers: this._handoversOf(),
    };
    const execArgv = options.execArgv ?? this._testExecArgv;
    const worker = new Worker(this._workerUrl(), {
      workerData: { [ISOLATED_MARKER]: data },
      env: this._envOf(handover.hidden),
      // Only when the caller sets it: Node refuses process-wide options (`--expose-gc`) given to a
      // worker explicitly, while a worker without the option inherits them all, loaders included.
      ...(execArgv === undefined ? {} : { execArgv: [...execArgv] }),
      ...(options.resourceLimits === undefined ? {} : { resourceLimits: options.resourceLimits }),
    });
    const running: Running = { worker, layers: JSON.stringify(handover.layers) };
    this._running.add(running);
    const where = `${target.fqn}.${method}`;
    const grace = options.abortGraceMs ?? ABORT_GRACE_MS;
    return new Promise<unknown>((resolve, reject) => {
      let isSettled = false;
      let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
      const terminateAfter = (ms: number): void => {
        worker.unref();
        setTimeout(() => {
          void worker.terminate();
        }, ms).unref();
      };
      const settle = (fn: () => void): void => {
        if (isSettled) {
          return;
        }
        isSettled = true;
        clearTimeout(deadlineTimer);
        options.signal?.removeEventListener('abort', onAbort);
        options.stopSignal?.removeEventListener('abort', onStop);
        fn();
      };
      const stop = (reason: 'aborted' | 'timeout'): void => {
        this._post(worker, { type: 'abort', reason });
        terminateAfter(grace);
      };
      const onTimeout = (): void => {
        settle(() => {
          reject(new IsolatedTimeoutError({ ...params, deadline }));
        });
        stop('timeout');
      };
      // The worker aborts its own signal at the deadline too: an answer after it is late.
      const isLate = (): boolean => deadline !== undefined && Date.now() >= deadline;
      const onAbort = (): void => {
        settle(() => {
          reject(new IsolatedAbortedError(params));
        });
        stop('aborted');
      };
      options.signal?.addEventListener('abort', onAbort, { once: true });
      const onStop = (): void => {
        this._post(worker, { type: 'stop' });
      };
      if (options.stopSignal?.aborted === true) {
        onStop();
      } else {
        options.stopSignal?.addEventListener('abort', onStop, { once: true });
      }
      if (deadline !== undefined) {
        deadlineTimer = setTimeout(onTimeout, Math.max(0, deadline - Date.now()));
      }
      worker.on('message', (message: FromWorkerMessage) => {
        switch (message.type) {
          case 'log':
            logger.$leyyo.accept(message.record);
            break;
          case 'metrics':
            for (const item of message.items) {
              try {
                this._measure(item);
              } catch (e) {
                log.error('a metric of an isolated call could not be measured', e, params);
              }
            }
            break;
          case 'notice':
            if (!isSettled && options.onNotice !== undefined) {
              try {
                options.onNotice(isolatedCodec.decodeValue(message.value));
              } catch (e) {
                log.error('a notice of an isolated call failed', e, params);
              }
            }
            break;
          case 'result':
            if (isLate()) {
              onTimeout();
              break;
            }
            settle(() => {
              // A value that does not fit its DTO fails the call, never the process.
              try {
                resolve(isolatedCodec.decodeValue(message.value));
              } catch (e) {
                reject(IsolatedWorkerError.from(e, params));
              }
            });
            terminateAfter(options.stopTimeoutMs ?? STOP_TIMEOUT_MS);
            break;
          case 'failure':
            if (isLate()) {
              onTimeout();
              break;
            }
            settle(() => {
              reject(isolatedCodec.decodeError(message.error, where));
            });
            terminateAfter(options.stopTimeoutMs ?? STOP_TIMEOUT_MS);
            break;
          case 'done':
            void worker.terminate();
            break;
          case 'relay':
          case 'relay-abort':
            // Also after the call settled: a stop hook of the worker may still publish.
            isolatedRelay.$leyyo.accept(
              message,
              (answer) => {
                worker.postMessage(answer);
              },
              worker,
            );
            break;
        }
      });
      worker.on('error', (e: unknown) => {
        settle(() => {
          reject(IsolatedWorkerError.from(e, params));
        });
      });
      worker.on('exit', (exitCode) => {
        this._running.delete(running);
        isolatedRelay.$leyyo.release(worker);
        settle(() => {
          reject(new IsolatedWorkerError({ ...params, exitCode }));
        });
      });
    });
  }

  async terminateAll(): Promise<void> {
    await Promise.all([...this._running].map((r) => r.worker.terminate()));
    this._running.clear();
  }

  async $testReset(): Promise<void> {
    await this.terminateAll();
    this._signal = undefined;
    this._notifier = undefined;
    this._testExecArgv = undefined;
    isolatedRelay.$testReset();
  }

  $testUseExecArgv(execArgv: readonly string[] | undefined): void {
    this._testExecArgv = execArgv;
  }

  /** Measures a metric of a worker in the metrics of this process. */
  private _measure(message: IsolatedMeasurement): void {
    const metric = metricFactory.$leyyo.obtain(message.kind, message.spec);
    if (message.op === 'observe') {
      metric.observe(message.labels, message.value ?? 0);
    } else if (message.op === 'dec') {
      metric.dec(message.labels, message.value);
    } else {
      metric.inc(message.labels, message.value);
    }
  }

  /** Sends the layers of the config to the workers whose layers differ. */
  private _forwardConfig(): void {
    if (this._running.size === 0 || isolatedWorkerMode.isActive) {
      return;
    }
    const layers = config.$leyyo.handover().layers;
    const text = JSON.stringify(layers);
    for (const running of this._running) {
      if (running.layers !== text) {
        running.layers = text;
        this._post(running.worker, { type: 'config', layers });
      }
    }
  }

  /** Posts a message to a worker; one that ended already drops it. */
  private _post(worker: Worker, message: ToWorkerMessage): void {
    try {
      worker.postMessage(message);
    } catch {
      // The worker has ended; nothing is left to tell.
    }
  }

  /**
   * The environment of a worker: this process's, without the keys of secrets and the keys the
   * config removed (they reach the worker only through its config), and without a task request.
   */
  private _envOf(hidden: readonly string[]): Record<string, string> {
    const drop = new Set([...hidden, ...TASK_KEYS]);
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined && !drop.has(key)) {
        env[key] = value;
      }
    }
    return env;
  }

  /**
   * The URL of a module as a worker imports it: a `.ts` file that is missing is read as the `.js`
   * beside it, so one URL serves the sources and the build.
   * @throws {DeveloperError} `leyyo.core.isolated.invalid-url` for a URL that is not absolute.
   */
  private _resolve(url: string | URL): string {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new DeveloperError(
        'leyyo.core.isolated.invalid-url',
        `The module of an isolated class is no absolute URL: ${String(url)}`,
        {
          url: String(url),
          hint: 'A worker imports the module by itself, so it needs a URL that does not depend on the caller; a relative path or a function to import it cannot cross into a worker.',
          fix: "Give the URL beside the caller: new URL('./monthly-report.ts', import.meta.url).",
        },
      );
    }
    if (parsed.protocol === 'file:' && parsed.pathname.endsWith('.ts')) {
      const path = fileURLToPath(parsed);
      const built = `${path.slice(0, -3)}.js`;
      if (!existsSync(path) && existsSync(built)) {
        return pathToFileURL(built).href;
      }
    }
    return parsed.href;
  }

  /**
   * The script every isolated worker starts with, beside this module (sources or build). Read at
   * the start of a worker, never at load: a bundle on a runtime without module URLs (Cloudflare
   * Workers) has no `import.meta.url` and starts no worker.
   */
  private _workerUrl(): URL {
    const url = import.meta.url;
    return new URL(url.endsWith('.ts') ? './worker-main.ts' : './worker-main.js', url);
  }
}

/**
 * Whether a class is marked `@Isolated`.
 * @internal
 */
export function isIsolatedClass(cls: AnyClass): boolean {
  return registry.decoratorsOf(cls, { def: isolatedDef }).length > 0;
}

/** The isolated runner of the process: `isolated.entry<T>(fqn, url).run(method, args)`. */
export const isolated: IsolatedRunner = new IsolatedRunnerImpl();

testResets.register('leyyo.core.isolated', () => isolated.$testReset());

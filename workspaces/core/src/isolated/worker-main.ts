// The core comes first: its polyfill, and its config taking the main thread's (`install.ts`).
import '../index.ts';
import { parentPort, type MessagePort } from 'node:worker_threads';
import { container } from '../di/container.ts';
import type { ConcreteType } from '../di/token.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { config } from '../config/engine.ts';
import { lifecycle } from '../lifecycle/lifecycle.ts';
import { logger } from '../log/logger.ts';
import { findByFqn } from '../registry/fqn.ts';
import type { AnyClass } from '../registry/registry.ts';
import { isolatedCodec } from './codec.ts';
import { callSignal } from '../asl/call-signal.ts';
import { tracing } from '../asl/tracing.ts';
import { IsolatedAbortedError } from './isolated-aborted.error.ts';
import { IsolatedTimeoutError } from './isolated-timeout.error.ts';
import { isIsolatedClass, isolated, type IsolatedInvoker } from './isolated.ts';
import type { IsolatedCall, ToWorkerMessage } from './messages.ts';
import { isolatedRelay } from './relay.ts';
import { isolatedWorkerBridge } from './worker-bridge.ts';
import { isolatedWorkerMode, type IsolatedWorkerData } from './worker-mode.ts';

const log = logger.named('leyyo.core.IsolatedWorker');

/**
 * The start of an isolated worker (`isolated.run`): ties it to the main thread, imports the
 * module of the class, starts a lifecycle of its own, runs the one call in the caller's context,
 * sends the answer, stops and says so; the main thread terminates it then.
 */
class IsolatedWorkerMain {
  /** `isolated.signal`: the call should end (an abort, the deadline, a stop of the caller). */
  private readonly _controller = new AbortController();
  /** What the calls the method makes follow (`callSignal`): an abort or the deadline, never a stop. */
  private readonly _cut = new AbortController();

  constructor(
    private readonly _port: MessagePort,
    private readonly _data: IsolatedWorkerData,
  ) {}

  async run(): Promise<void> {
    isolatedWorkerBridge.attach(this._port);
    isolated.$leyyo.useSignal(this._controller.signal);
    isolated.$leyyo.useNotifier((value) => {
      isolatedWorkerBridge.send(this._port, {
        type: 'notice',
        value: isolatedCodec.encodeValue(value),
      });
    });
    // The call is the main thread's own encoding of `IsolatedCall`.
    const call = this._data.call as IsolatedCall;
    const where = { target: this._data.target.fqn, method: call.method };
    const { deadline } = call.context;
    // Relayed calls go to the main thread unguarded: a payload that cannot be cloned must throw.
    isolatedRelay.$leyyo.useWorker(
      (message) => {
        this._port.postMessage(message);
      },
      this._cut.signal,
      deadline,
    );
    if (deadline !== undefined) {
      setTimeout(
        () => {
          this._abort(new IsolatedTimeoutError({ ...where, deadline }));
        },
        Math.max(0, deadline - Date.now()),
      ).unref();
    }
    this._port.on('message', (message: ToWorkerMessage) => {
      this._receive(message, where);
    });
    try {
      const cls = await this._load();
      if (!container.has(cls)) {
        // The class is the worker's to create; it needs no @Injectable for it.
        container.provide(cls, { useClass: cls as ConcreteType });
      }
      await lifecycle.start();
      const args = call.args.map((a) => isolatedCodec.decodeValue(a));
      if (call.invoker !== undefined) {
        const invoker = this._invokerOf(call.invoker);
        const answer: unknown = await isolatedCodec.runInContext(call.context, (): unknown => {
          callSignal.set(this._cut.signal);
          return invoker(cls, call.method, args);
        });
        isolatedWorkerBridge.send(this._port, {
          type: 'result',
          value: isolatedCodec.encodeValue(answer),
        });
        return;
      }
      const instance = container.get(cls) as Record<string, unknown>;
      const method = instance[call.method];
      if (typeof method !== 'function') {
        throw new DeveloperError(
          'leyyo.core.isolated.unknown-method',
          `${this._data.target.fqn} has no method ${call.method}`,
          {
            ...where,
            hint: 'An isolated call names a method of the class; the worker found none of that name.',
            fix: `Call a method ${this._data.target.fqn} defines, or add ${call.method} to it.`,
          },
        );
      }
      // In a span of its own, a child of the caller's trace, so its relayed calls carry it.
      const result: unknown = await isolatedCodec.runInContext(call.context, (): unknown => {
        callSignal.set(this._cut.signal);
        return tracing.run(`isolated ${this._data.target.fqn}.${call.method}`, (): unknown =>
          Reflect.apply(method, instance, args),
        );
      });
      isolatedWorkerBridge.send(this._port, {
        type: 'result',
        value: isolatedCodec.encodeValue(result),
      });
    } catch (e) {
      // The main thread rethrows it to the caller, who logs it once.
      isolatedWorkerBridge.send(this._port, {
        type: 'failure',
        error: isolatedCodec.encodeError(e),
      });
    } finally {
      await this._stop();
    }
  }

  /**
   * The invoker of an area the call names, which a module the class imports defined.
   * @throws {DeveloperError} `leyyo.core.isolated.unknown-invoker`.
   */
  private _invokerOf(name: string): IsolatedInvoker {
    const invoker = isolated.$leyyo.invokerOf(name);
    if (invoker === undefined) {
      throw new DeveloperError(
        'leyyo.core.isolated.unknown-invoker',
        `No module of the isolated worker of ${this._data.target.fqn} defines the invoker ${name}`,
        {
          fqn: this._data.target.fqn,
          invoker: name,
          hint: 'An area runs its isolated calls through an invoker its package defines when it is imported; the worker imports only the module of the class, which did not import that package (or one too old to define it).',
          fix: `Import the decorators of the area from its package in the module of ${this._data.target.fqn}, and update the package.`,
        },
      );
    }
    return invoker;
  }

  /** Ends the call: its method is told, and the calls it makes are cut. */
  private _abort(reason: IsolatedAbortedError | IsolatedTimeoutError): void {
    this._cut.abort(reason);
    this._controller.abort(reason);
  }

  /** Takes a message of the main thread: an abort, a stop, a change of the config, a relayed answer. */
  private _receive(
    message: ToWorkerMessage,
    where: { readonly target: string; readonly method: string },
  ): void {
    if (message.type === 'relay-result' || message.type === 'relay-failure') {
      isolatedRelay.$leyyo.answer(message);
      return;
    }
    if (message.type === 'abort') {
      this._abort(
        message.reason === 'timeout'
          ? new IsolatedTimeoutError(where)
          : new IsolatedAbortedError(where),
      );
      return;
    }
    if (message.type === 'stop') {
      this._controller.abort(new IsolatedAbortedError(where));
      return;
    }
    config.$leyyo.relayer(message.layers, container).catch((e: unknown) => {
      log.error('a forwarded config change failed in the worker', e, where);
    });
  }

  /**
   * Imports the module of the class and finds it.
   * @throws {DeveloperError} `leyyo.core.isolated.unknown-target`,
   * `leyyo.core.isolated.wrong-module` (the module does not export the class),
   * `leyyo.core.isolated.not-isolated`.
   */
  private async _load(): Promise<AnyClass> {
    const { fqn, url } = this._data.target;
    const exported = (await import(url)) as Record<string, unknown>;
    const target = findByFqn(fqn);
    if (typeof target !== 'function') {
      throw new DeveloperError(
        'leyyo.core.isolated.unknown-target',
        `The module ${url} defines no class ${fqn}`,
        {
          fqn,
          url,
          hint: 'The worker imports the module of the URL and finds the class by its FQN; the module defined nothing under it.',
          fix: `Check the URL and the FQN of the class: @Fqn(FQN) on it, and new URL('./its-file.ts', import.meta.url) beside the caller.`,
        },
      );
    }
    const cls = target as AnyClass;
    if (!Object.values(exported).includes(cls)) {
      // A record that names a file the class moved out of, or a URL of a module that only imports
      // it: the worker would run what the caller did not name.
      throw new DeveloperError(
        'leyyo.core.isolated.wrong-module',
        `The module ${url} does not export ${fqn}`,
        {
          fqn,
          url,
          hint: 'An isolated class is imported by the URL of its own module, which exports it; the class of the FQN was found, yet another module defines or exports it (the class moved, or the record of leyyo extract is stale).',
          fix: `Point the URL at the file that exports ${fqn}, or run leyyo extract again so its record names the file of the class.`,
        },
      );
    }
    if (!isIsolatedClass(cls)) {
      throw new DeveloperError('leyyo.core.isolated.not-isolated', `${fqn} is not @Isolated`, {
        fqn,
        hint: 'Only a class marked to run in a worker runs there, so a class is never isolated by mistake (its connections, its state).',
        fix: `Mark ${fqn} with @Isolated().`,
      });
    }
    return cls;
  }

  /** Stops the worker's lifecycle and writes its last lines, then tells the main thread. */
  private async _stop(): Promise<void> {
    try {
      if (lifecycle.state === 'running') {
        await lifecycle.stop();
      }
      await logger.flush();
    } catch (e) {
      log.error('the isolated worker failed to stop', e);
    } finally {
      isolatedWorkerBridge.send(this._port, { type: 'done' });
    }
  }
}

const data = isolatedWorkerMode.data;
if (parentPort === null || data === undefined) {
  throw new DeveloperError(
    'leyyo.core.isolated.not-a-worker',
    'The isolated worker script runs only in a worker started by isolated.run',
    {
      hint: 'The script takes its config, class and call from the data isolated.run hands its worker.',
      fix: 'Run the class with isolated.run(...) or isolated.entry(...).run(...); never start the script yourself.',
    },
  );
}
await new IsolatedWorkerMain(parentPort, data).run();

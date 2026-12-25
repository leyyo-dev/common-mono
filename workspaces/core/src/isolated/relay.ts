import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { kindTool } from '../errors/kind.ts';
import { tracing } from '../asl/tracing.ts';
import { isolatedCodec, type CarriedContext, type CarriedValue } from './codec.ts';
import { IsolatedAbortedError } from './isolated-aborted.error.ts';
import type { FromWorkerMessage, RelayAnswerMessage, RelayCallMessage } from './messages.ts';

/**
 * What the main thread does for a relayed call of a worker: takes its payload (a structured
 * clone, a DTO rebuilt as its class) and the signal of the call, runs in the call's context
 * (correlation id, trace, caller, propagated fields) and answers the result or throws.
 */
export type IsolatedRelayHandler = (payload: unknown, signal: AbortSignal) => unknown;

/** Options of a relayed call. */
export interface IsolatedRelayCallOptions {
  /**
   * Aborts the call: the main thread's handler sees its signal aborted and the call rejects at
   * once. The signal of the worker's own call (`isolated.signal`) aborts it too.
   */
  readonly signal?: AbortSignal;
}

/**
 * A request and answer channel from an isolated worker to the main thread, for the areas whose
 * work must stay on the main thread's open connections (a broker's publish, a queue's add): the
 * main thread registers a handler under a name at start, a worker calls it by that name and gets
 * its answer or its error, as if it ran there. The call's context goes along, so what the handler
 * writes (headers, logs) carries the worker's correlation id, trace and caller. Handlers start in
 * the order the worker made the calls.
 */
export interface IsolatedRelay {
  /**
   * Registers the main thread's handler of `name` (`leyyo.broker.publish`) and answers what
   * removes it. The same handler registered again is counted, so two applications of a process
   * may each register it; it stays until each removed it.
   * @throws {DeveloperError} `leyyo.core.isolated.relay.taken` when another handler has the name.
   */
  register(name: string, handler: IsolatedRelayHandler): () => void;
  /** Whether a handler of `name` is registered on this thread. */
  has(name: string): boolean;
  /**
   * Sends a call to the main thread's handler of `name` and answers its result; only in an
   * isolated worker. The payload and the result cross as structured clones (DTOs rebuilt as their
   * classes), an error of the handler is revived as its class.
   * @throws {BaseError} The error of the handler; `DeveloperError`
   * `leyyo.core.isolated.relay.unknown` when the main thread has no handler of `name`,
   * `leyyo.core.isolated.relay.not-a-worker` on the main thread,
   * `leyyo.core.isolated.relay.not-cloneable` for a payload that cannot cross; the reason of the
   * worker's call signal or `IsolatedAbortedError` when the call is aborted.
   */
  call(name: string, payload: unknown, options?: IsolatedRelayCallOptions): Promise<unknown>;
  /**
   * Members only the isolated runner uses.
   * @internal
   */
  readonly $leyyo: IsolatedRelayLeyyo;
  /** Only for tests: removes the handlers and forgets the calls. */
  $testReset(): void;
}

/**
 * The members of `IsolatedRelay` only the isolated runner uses: its `$leyyo` view.
 * @internal
 */
export interface IsolatedRelayLeyyo {
  /**
   * Ties the relay of a worker to its main thread: what sends a message there (it throws for a
   * value that cannot be cloned), the signal and the deadline of the worker's call.
   */
  useWorker(
    send: (message: FromWorkerMessage) => void,
    signal: AbortSignal,
    deadline: number | undefined,
  ): void;
  /** Takes the main thread's answer of a call of this worker. */
  answer(message: RelayAnswerMessage): void;
  /**
   * Takes a relayed call, or the abort of one, of the worker `owner` on the main thread; `reply`
   * posts the answer to that worker (it throws for a value that cannot be cloned). In a worker it
   * takes those of a worker it started (a nested run) and relays them on to the main thread.
   */
  accept(
    message: RelayCallMessage,
    reply: (message: RelayAnswerMessage) => void,
    owner: object,
  ): void;
  /** The worker `owner` ended: aborts the handlers still running for it. */
  release(owner: object): void;
}

/** A handler and how many registered it. */
interface Registered {
  readonly handler: IsolatedRelayHandler;
  count: number;
}

/** A call of the worker waiting for its answer. */
interface Waiting {
  readonly name: string;
  /** Answered with the message as it came (a call passed on for a nested worker). */
  readonly isCarried: boolean;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: unknown) => void;
  readonly cleanup: () => void;
}

/** A call of a worker its handler runs on the main thread. */
interface Running {
  readonly name: string;
  readonly controller: AbortController;
}

class IsolatedRelayImpl implements IsolatedRelay {
  private readonly _handlers = new Map<string, Registered>();
  private readonly _waiting = new Map<number, Waiting>();
  private readonly _running = new Map<object, Map<number, Running>>();
  private _next = 0;
  private _send: ((message: FromWorkerMessage) => void) | undefined;
  private _signal: AbortSignal | undefined;
  private _deadline: number | undefined;

  readonly $leyyo: IsolatedRelayLeyyo = {
    useWorker: (send, signal, deadline) => {
      this._send = send;
      this._signal = signal;
      this._deadline = deadline;
    },
    answer: (message) => {
      this._answer(message);
    },
    accept: (message, reply, owner) => {
      this._accept(message, reply, owner);
    },
    release: (owner) => {
      this._release(owner);
    },
  };

  register(name: string, handler: IsolatedRelayHandler): () => void {
    const given = this._handlers.get(name);
    if (given !== undefined && given.handler !== handler) {
      throw new DeveloperError(
        'leyyo.core.isolated.relay.taken',
        `Another handler of the isolated relay ${name} is registered`,
        {
          name,
          hint: 'A relayed call of a worker goes to the one handler of its name on the main thread; two handlers would split the calls of one area.',
          fix: `Register one handler of ${name} per process, as a function of the module (the same function may register again), or remove the first with the function register answered.`,
        },
      );
    }
    if (given === undefined) {
      this._handlers.set(name, { handler, count: 1 });
    } else {
      given.count++;
    }
    let isRemoved = false;
    return () => {
      if (isRemoved) {
        return;
      }
      isRemoved = true;
      const registered = this._handlers.get(name);
      if (registered?.handler === handler && --registered.count === 0) {
        this._handlers.delete(name);
      }
    };
  }

  has(name: string): boolean {
    return this._handlers.has(name);
  }

  call(name: string, payload: unknown, options: IsolatedRelayCallOptions = {}): Promise<unknown> {
    const send = this._send;
    if (send === undefined) {
      return Promise.reject(
        new DeveloperError(
          'leyyo.core.isolated.relay.not-a-worker',
          `The isolated relay ${name} is called outside an isolated worker`,
          {
            name,
            hint: 'A relayed call goes from an isolated worker to the main thread, which does the work on its open connections; the main thread does the work itself.',
            fix: 'Call the relay only when isolated.isWorker is true, else do the work directly.',
          },
        ),
      );
    }
    return this._post(
      send,
      name,
      isolatedCodec.encodeValue(payload),
      isolatedCodec.captureContext(this._deadline),
      [options.signal],
      false,
    );
  }

  $testReset(): void {
    this._handlers.clear();
    for (const waiting of this._waiting.values()) {
      waiting.cleanup();
    }
    this._waiting.clear();
    for (const owner of [...this._running.keys()]) {
      this._release(owner);
    }
  }

  /**
   * Posts a relayed call to the main thread and waits for its answer: decoded, or the answer
   * message as it came when `isCarried` (a call passed on for a nested worker).
   */
  private _post(
    send: (message: FromWorkerMessage) => void,
    name: string,
    payload: CarriedValue,
    context: CarriedContext,
    given: readonly (AbortSignal | undefined)[],
    isCarried: boolean,
  ): Promise<unknown> {
    const signals = [...given, this._signal].filter((s) => s !== undefined);
    const aborted = signals.find((s) => s.aborted);
    if (aborted !== undefined) {
      return Promise.reject(this._abortReason(aborted, name));
    }
    const id = ++this._next;
    return new Promise<unknown>((resolve, reject) => {
      const onAbort = (event: Event): void => {
        const waiting = this._waiting.get(id);
        if (waiting === undefined) {
          return;
        }
        this._waiting.delete(id);
        waiting.cleanup();
        try {
          send({ type: 'relay-abort', id });
        } catch {
          // The main thread terminates the worker; nothing is left to tell.
        }
        reject(this._abortReason(event.target as AbortSignal, name));
      };
      const cleanup = (): void => {
        signals.forEach((s) => {
          s.removeEventListener('abort', onAbort);
        });
      };
      signals.forEach((s) => {
        s.addEventListener('abort', onAbort, { once: true });
      });
      this._waiting.set(id, { name, isCarried, resolve, reject, cleanup });
      try {
        send({
          type: 'relay',
          id,
          name,
          payload,
          context,
        });
      } catch (e) {
        this._waiting.delete(id);
        cleanup();
        reject(
          new DeveloperError(
            'leyyo.core.isolated.relay.not-cloneable',
            `The payload of the isolated relay ${name} cannot cross to the main thread`,
            {
              name,
              reason: e instanceof Error ? e.message : String(e),
              hint: 'A relayed call crosses as a structured clone: functions, class instances with private state, sockets and streams cannot cross.',
              fix: 'Pass plain data (objects, arrays, strings, numbers, bytes, DTOs) in the payload.',
            },
          ),
        );
      }
    });
  }

  /** Settles the waiting call of an answer; an answer of a call aborted meanwhile is dropped. */
  private _answer(message: RelayAnswerMessage): void {
    const waiting = this._waiting.get(message.id);
    if (waiting === undefined) {
      return;
    }
    this._waiting.delete(message.id);
    waiting.cleanup();
    if (waiting.isCarried) {
      waiting.resolve(message);
      return;
    }
    if (message.type === 'relay-result') {
      // Thrown here, it would end the worker and leave the caller waiting.
      try {
        waiting.resolve(isolatedCodec.decodeValue(message.value));
      } catch (e) {
        waiting.reject(BaseError.cast(e));
      }
      return;
    }
    waiting.reject(
      isolatedCodec.decodeError(message.error, `relay ${waiting.name}`, 'isolated main thread'),
    );
  }

  /**
   * Runs the handler of a relayed call at once, in the order the calls came, in the call's
   * context; answers its result or its error. Aborts the handler of an aborted call.
   */
  private _accept(
    message: RelayCallMessage,
    reply: (message: RelayAnswerMessage) => void,
    owner: object,
  ): void {
    let calls = this._running.get(owner);
    if (message.type === 'relay-abort') {
      const running = calls?.get(message.id);
      calls?.delete(message.id);
      running?.controller.abort(
        new IsolatedAbortedError({ target: 'isolated.relay', method: running.name }),
      );
      return;
    }
    const { id, name } = message;
    // In a worker, the call of a worker it started (a nested `isolated.run`) goes on to the main
    // thread, unless this worker handles the name itself.
    const handler = this._handlers.get(name)?.handler;
    const send = this._send;
    if (handler === undefined && send === undefined) {
      this._reply(reply, id, {
        error: new DeveloperError(
          'leyyo.core.isolated.relay.unknown',
          `The main thread has no handler of the isolated relay ${name}`,
          {
            name,
            hint: 'A worker relays a call to the handler the main thread registered under its name at start (the area of the call registers it when its host starts); none is registered here.',
            fix: `Import the package of ${name} on the main thread and start the application there (lifecycle.start), so its host registers the handler.`,
          },
        ),
      });
      return;
    }
    const controller = new AbortController();
    if (calls === undefined) {
      calls = new Map();
      this._running.set(owner, calls);
    }
    calls.set(id, { name, controller });
    const done = (
      answer: { value: unknown } | { error: unknown } | { carried: RelayAnswerMessage },
    ): void => {
      const running = this._running.get(owner);
      running?.delete(id);
      if (running?.size === 0) {
        this._running.delete(owner);
      }
      // An aborted call was rejected in the worker already.
      if (!controller.signal.aborted) {
        this._reply(reply, id, answer);
      }
    };
    if (handler === undefined) {
      // Passed on as it came, so a DTO this worker does not know keeps its class both ways (`send`
      // is set: without a handler and outside a worker the call was refused above).
      if (send !== undefined) {
        this._post(send, name, message.payload, message.context, [controller.signal], true).then(
          (answer) => {
            done({ carried: answer as RelayAnswerMessage });
          },
          (e: unknown) => {
            done({ error: e });
          },
        );
      }
      return;
    }
    let result: unknown;
    try {
      const payload = isolatedCodec.decodeValue(message.payload);
      // In a span of its own, a child of the worker's trace, so what it sends carries it.
      result = isolatedCodec.runInContext(message.context, () =>
        tracing.run(`relay ${name}`, () => handler(payload, controller.signal)),
      );
    } catch (e) {
      done({ error: e });
      return;
    }
    Promise.resolve(result).then(
      (value) => {
        done({ value });
      },
      (e: unknown) => {
        done({ error: e });
      },
    );
  }

  /** Posts an answer; a result that cannot cross is answered as its error. */
  private _reply(
    reply: (message: RelayAnswerMessage) => void,
    id: number,
    answer: { value: unknown } | { error: unknown } | { carried: RelayAnswerMessage },
  ): void {
    if ('carried' in answer) {
      try {
        reply({ ...answer.carried, id });
      } catch {
        // The worker has ended; nothing is left to tell.
      }
      return;
    }
    try {
      reply(
        'value' in answer
          ? { type: 'relay-result', id, value: isolatedCodec.encodeValue(answer.value) }
          : { type: 'relay-failure', id, error: isolatedCodec.encodeError(answer.error) },
      );
    } catch (e) {
      if ('error' in answer) {
        // The worker has ended; nothing is left to tell.
        return;
      }
      this._reply(reply, id, {
        error: new DeveloperError(
          'leyyo.core.isolated.relay.not-cloneable',
          'The result of an isolated relay cannot cross to the worker',
          {
            reason: e instanceof Error ? e.message : String(e),
            hint: 'A relayed answer crosses as a structured clone: functions, class instances with private state, sockets and streams cannot cross.',
            fix: 'Answer plain data (objects, arrays, strings, numbers, bytes, DTOs) from the handler.',
          },
        ),
      });
    }
  }

  /** Aborts the handlers still running for a worker that ended. */
  private _release(owner: object): void {
    const calls = this._running.get(owner);
    this._running.delete(owner);
    for (const running of calls?.values() ?? []) {
      running.controller.abort(
        new IsolatedAbortedError({ target: 'isolated.relay', method: running.name }),
      );
    }
  }

  /** The error of an aborted call: the reason of the signal when it is leyyo's, else an abort. */
  private _abortReason(signal: AbortSignal, name: string): BaseError {
    const reason: unknown = signal.reason;
    return kindTool.isBase(reason)
      ? reason
      : new IsolatedAbortedError({ target: 'isolated.relay', method: name });
  }
}

/**
 * The relay of this thread: the handlers on the main thread, the calls in a worker.
 * @internal
 */
export const isolatedRelay: IsolatedRelay = new IsolatedRelayImpl();

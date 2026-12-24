import {
  Container,
  DeveloperError,
  Lifecycle,
  registry,
  type AnyClass,
  type Registry,
  type ConfigSource,
  type HookConsumeOptions,
  type HookTransport,
  type LifecycleOptions,
} from '../index.ts';
import { RecordingInfraImpl, type RecordingInfra } from './recording-infra.ts';

/** A config source of `testTool.source(...)`: the raw values and the keys it was asked to clear. */
export interface TestConfigSource extends ConfigSource {
  /** Keys removed by `clear` (`@ClearEnv`, secrets), in the order they were cleared. */
  readonly cleared: readonly string[];
}

/** One event a recording transport was sent. */
export interface SentEvent {
  /** The channel it was sent to. */
  readonly channel: string;
  /** The event itself. */
  readonly data: object;
}

/**
 * A hook transport in memory (`testTool.transport()`): it keeps what it is sent, what it is
 * asked and the channels listened to; `deliver` plays the other side of a consumed channel.
 */
export interface RecordingTransport extends HookTransport {
  /** Every event sent, in order. */
  readonly sent: SentEvent[];
  /** The channels asked with `request`, in order. */
  readonly asked: string[];
  /** The handler of each consumed channel; removed when the consumer stops. */
  readonly handlers: Map<string, (data: unknown) => Promise<void>>;
  /** The mode each channel was consumed with (`undefined`: the transport's default). */
  readonly modes: Map<string, HookConsumeOptions['mode']>;
  /** What `request` answers: the value as it is (`undefined` by default), a rejection when it is an `Error`. */
  answer: unknown;
  /**
   * Gives `data` to the handler of `channel`, as the other side would.
   * @throws {DeveloperError} `leyyo.core.testing.not-consumed` when nobody consumes the channel.
   */
  deliver(channel: string, data: unknown): Promise<void>;
}

/** Test helpers without a test runner: they work under Vitest, `node:test` or any other. */
/** Options of `testTool.until`. */
export interface UntilOptions {
  /** How long to wait in all; 5000 ms by default. */
  readonly timeoutMs?: number;
  /** How long to wait between two checks; 10 ms by default. */
  readonly intervalMs?: number;
}

/**
 *
 */
export interface TestTool {
  /**
   * A config source of raw values by key, named `test` by default
   * (`config.load({ sources: [...] })`). It reads `values` live, so a test may change them
   * between loads; `clear` deletes keys from `values`, as `envSource` does from the environment,
   * and records them in `cleared`. Without values it is an empty source: every key falls back to
   * its default.
   */
  source(values?: Record<string, unknown>, name?: string): TestConfigSource;
  /** What `work` throws, or `undefined` when it returns. */
  errorOf(work: () => unknown): unknown;
  /**
   * What a promise rejects with, or what `work` throws or its promise rejects with; `undefined`
   * when it fulfils.
   */
  rejectionOf(work: Promise<unknown> | (() => unknown)): Promise<unknown>;
  /**
   * The key (`code`) of the `DeveloperError` that `work` throws; `undefined` when it returns.
   * Another error gives `not-developer-error: <the error>`, so an assertion shows what it was.
   */
  codeOf(work: () => unknown): string | undefined;
  /** `codeOf` of what a promise or `work` rejects with. */
  rejectionCodeOf(work: Promise<unknown> | (() => unknown)): Promise<string | undefined>;
  /** Resolves after `ms` milliseconds (`0` by default: after the timers queued so far). */
  settle(ms?: number): Promise<void>;
  /** Resolves after the I/O callbacks and promise jobs queued so far (`setImmediate`). */
  flush(): Promise<void>;
  /**
   * Waits until `check` returns a truthy value (it may be async; a throw counts as not yet), asking
   * every `intervalMs` (10 by default) on real timers, so tests write no loops of their own.
   * Resolves with that value.
   * @throws {DeveloperError} `leyyo.core.testing.until-timed-out` after `timeoutMs` (5000 by
   * default), with the last error of `check` as `cause`.
   */
  until<T>(check: () => T | Promise<T>, options?: UntilOptions): Promise<NonNullable<T>>;
  /**
   * A new hook transport in memory. A list given as `sent` receives the sent events too, so a
   * test may keep its own list.
   */
  transport(sent?: SentEvent[]): RecordingTransport;
  /**
   * Health, metrics and drain needs in memory, plugged into `healthChecks`, `metricFactory` and
   * `drainNeeds` of the core in place of `@leyyo/app-infra`; what was registered, created or told
   * before is handed to it at once. Reset the core after the test (`testResets.$testRun()`).
   * @throws {DeveloperError} the `taken` keys of the three when a backend is plugged in already.
   */
  infra(): RecordingInfra;
  /**
   * A lifecycle over a container that sees only `classes`; other options (`hookTimeoutMs`,
   * `config`, ...) are passed on. It checks the process's registry at its lock, like the
   * application's lifecycle (common-150), so a decorator used wrongly fails the test's start; the
   * registry is not locked, as the other tests of the file still define and assign. A test that
   * wants a registry of its own passes `registry`.
   */
  lifecycle(
    classes?: readonly AnyClass[],
    options?: Omit<LifecycleOptions, 'container'> & {
      /** A strict container (`ContainerOptions.strict`): a dependency not given fails the start. */
      readonly strict?: boolean;
    },
  ): Lifecycle;
  /**
   * The non-empty variables that start with `<prefix>_`, keyed by the rest of the name in
   * camelCase (`LLM_OPENAI_EMBEDDING_MODEL` -> `embeddingModel`); the values stay texts. A suite
   * that needs a server runs when its keys are there: `testTool.envOf('GRAPHDB_NEO4J').url`.
   * Reads `process.env` unless `env` is given.
   */
  envOf(
    prefix: string,
    env?: Readonly<Record<string, string | undefined>>,
  ): Readonly<Record<string, string>>;
}

class RecordingTransportImpl implements RecordingTransport {
  readonly sent: SentEvent[] = [];
  readonly asked: string[] = [];
  readonly handlers = new Map<string, (data: unknown) => Promise<void>>();
  readonly modes = new Map<string, HookConsumeOptions['mode']>();
  answer: unknown = undefined;

  constructor(private readonly _also: SentEvent[] | undefined) {}

  send(channel: string, data: object): Promise<void> {
    this.sent.push({ channel, data });
    this._also?.push({ channel, data });
    return Promise.resolve();
  }

  request<R>(channel: string): Promise<R> {
    this.asked.push(channel);
    return this.answer instanceof Error
      ? Promise.reject(this.answer)
      : Promise.resolve(this.answer as R);
  }

  consume(
    channel: string,
    handler: (data: unknown) => Promise<void>,
    options?: HookConsumeOptions,
  ): Promise<() => Promise<void>> {
    this.handlers.set(channel, handler);
    this.modes.set(channel, options?.mode);
    return Promise.resolve(() => {
      if (this.handlers.get(channel) === handler) {
        this.handlers.delete(channel);
      }
      return Promise.resolve();
    });
  }

  deliver(channel: string, data: unknown): Promise<void> {
    const handler = this.handlers.get(channel);
    if (handler === undefined) {
      return Promise.reject(
        new DeveloperError('leyyo.core.testing.not-consumed', 'Nobody consumes the channel', {
          channel,
          hint: 'The recording transport of testTool hands a delivered message to the handler consumed on its channel; with none, the message would be lost silently.',
          fix: `Start the code that consumes ${channel} (its hook on this transport) before deliver(...), or deliver to a channel it consumes; transport.handlers lists the consumed channels.`,
        }),
      );
    }
    return handler(data);
  }
}

class TestToolImpl implements TestTool {
  source(values: Record<string, unknown> = {}, name = 'test'): TestConfigSource {
    const cleared: string[] = [];
    return {
      name,
      cleared,
      keys: () => Object.keys(values),
      get: (key) => (Object.hasOwn(values, key) ? values[key] : undefined),
      clear: (keys) => {
        for (const key of keys) {
          cleared.push(key);
          Reflect.deleteProperty(values, key);
        }
      },
    };
  }

  errorOf(work: () => unknown): unknown {
    try {
      work();
    } catch (e) {
      return e;
    }
    return undefined;
  }

  async rejectionOf(work: Promise<unknown> | (() => unknown)): Promise<unknown> {
    try {
      await (typeof work === 'function' ? work() : work);
    } catch (e) {
      return e;
    }
    return undefined;
  }

  codeOf(work: () => unknown): string | undefined {
    return this._codeOfError(this.errorOf(work));
  }

  async rejectionCodeOf(work: Promise<unknown> | (() => unknown)): Promise<string | undefined> {
    return this._codeOfError(await this.rejectionOf(work));
  }

  settle(ms = 0): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  flush(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
  }

  async until<T>(check: () => T | Promise<T>, options: UntilOptions = {}): Promise<NonNullable<T>> {
    const timeoutMs = options.timeoutMs ?? 5000;
    const intervalMs = options.intervalMs ?? 10;
    const end = Date.now() + timeoutMs;
    let lastError: unknown;
    for (;;) {
      try {
        const value: unknown = await check();
        if (value) {
          return value as NonNullable<T>;
        }
      } catch (e) {
        lastError = e;
      }
      if (Date.now() >= end) {
        throw new DeveloperError(
          'leyyo.core.testing.until-timed-out',
          `The condition was not met within ${String(timeoutMs)} ms`,
          {
            timeoutMs,
            ...(lastError === undefined ? {} : { cause: lastError }),
            hint: 'testTool.until asks the condition on real timers until it returns a truthy value; under fake timers it waits for nothing.',
            fix: 'Check that the awaited work happens, give it a longer timeoutMs, or advance fake timers instead.',
          },
        );
      }
      await this.settle(intervalMs);
    }
  }

  transport(sent?: SentEvent[]): RecordingTransport {
    return new RecordingTransportImpl(sent);
  }

  infra(): RecordingInfra {
    return new RecordingInfraImpl().plug();
  }

  lifecycle(
    classes: readonly AnyClass[] = [],
    options: Omit<LifecycleOptions, 'container'> & { readonly strict?: boolean } = {},
  ): Lifecycle {
    const { strict, ...rest } = options;
    return new Lifecycle({
      ...rest,
      container: new Container({ classes, ...(strict === undefined ? {} : { strict }) }),
      registry: rest.registry ?? checkingRegistry(),
    });
  }

  envOf(
    prefix: string,
    env: Readonly<Record<string, string | undefined>> = process.env,
  ): Readonly<Record<string, string>> {
    const start = `${prefix}_`;
    const found: Record<string, string> = {};
    for (const [key, value] of Object.entries(env)) {
      if (key.startsWith(start) && value !== undefined && value !== '') {
        found[this._camel(key.slice(start.length))] = value;
      }
    }
    return found;
  }

  /** The key of a developer error; a marker naming any other thrown value. */
  private _codeOfError(error: unknown): string | undefined {
    if (error === undefined || error instanceof DeveloperError) {
      return error?.code;
    }
    const text = error instanceof Error ? error.toString() : JSON.stringify(error);
    return `not-developer-error: ${text}`;
  }

  /** `EMBEDDING_MODEL` -> `embeddingModel`. */
  private _camel(key: string): string {
    return key.toLowerCase().replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
  }
}

/**
 * Test helpers of `@leyyo/core/testing`, with no test runner behind them: config sources, what a
 * call throws, waiting for queued work, a recording hook transport, a lifecycle of its own and
 * the keys of a server suite.
 */
export const testTool: TestTool = new TestToolImpl();

/**
 * The process's registry as a test lifecycle sees it: its `lock()` checks every known class, as
 * the application's does, but leaves the registry open for the other tests of the file.
 */
function checkingRegistry(): Registry {
  const view = Object.create(registry) as Registry;
  Object.defineProperty(view, 'lock', {
    value: (): void => {
      registry.check();
    },
  });
  return view;
}

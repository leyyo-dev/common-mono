import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { DeveloperError } from '../errors/base.error.ts';
import { knownPii } from '../pipeline/known-pii.ts';
import { setCallScope, type CallScope } from '../handler/scope.ts';
import type { Token } from '../di/token.ts';

/** Kinds of contexts: the handler contexts (`http`, `event`...), `app` for startup and `test`. */
export type AslKind = string;

/** Id of a context, like a thread id. */
export type ContextId = string | number;

/** One context: its kind, ids and values. */
interface Frame {
  readonly kind: AslKind;
  contextId: ContextId;
  readonly parentIds: readonly ContextId[] | undefined;
  correlationId: string;
  readonly values: Map<Token<unknown>, unknown>;
  readonly memo: Map<Token<unknown>, unknown>;
  readonly frozen: Set<Token<unknown>>;
}

/** Options of `asl.run`. */
export interface RunOptions {
  /** The correlation id of the flow, e.g. read from a header; a new one when left out. */
  readonly correlationId?: string;
  /** Values the context starts with. */
  readonly values?: readonly (readonly [Token<unknown>, unknown])[];
}

/** Options of `asl.$test`. */
export interface TestContextOptions extends RunOptions {
  /** `test` by default. */
  readonly kind?: AslKind;
}

let counter = 0;
const nextNumber = (): number => {
  counter = counter >= Number.MAX_SAFE_INTEGER ? 1 : counter + 1;
  return counter;
};

/**
 * The members of `Asl` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface AslLeyyo {
  /** Marks a key as personal data; `defineAslRules` does it for fields with the rule `pii`. */
  markPii(key: Token<unknown>): void;
  /** Freezes a key of the active context: later `set`s throw. */
  freeze(key: Token<unknown>): void;
  /** Whether a key of the active context is frozen; `false` outside a context. */
  isFrozen(key: Token<unknown>): boolean;
}

/**
 * Async local storage of Leyyo: every unit of work (an HTTP request, an event, a cron run, the
 * startup) runs in its own context, and anything below it reads the context's values without
 * passing them along. Values are kept under typed tokens with FQNs, so packages never collide;
 * `defineAslRules` gives them a typed, checked facade. Handler calls and the lifecycle run in a
 * context by themselves once this package is imported.
 */
export class Asl implements CallScope {
  #view: AslLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): AslLeyyo {
    if (this.#view === undefined) {
      this.#view = {
        markPii: (key) => {
          this.#markPii(key);
        },
        freeze: (key) => {
          this.#freeze(key);
        },
        isFrozen: (key) => this.#storage.getStore()?.frozen.has(key) ?? false,
      };
    }
    return this.#view;
  }

  readonly #storage = new AsyncLocalStorage<Frame>();
  #nextContextId: () => ContextId = nextNumber;
  #nextCorrelationId: () => string = randomUUID;
  /** Keys whose values are personal data (rule `pii` of `defineAslRules`). */
  readonly #piiKeys = new Set<Token<unknown>>();

  /** Whether a context is active. */
  get isActive(): boolean {
    return this.#storage.getStore() !== undefined;
  }

  /** The kind of the active context (`http`, `event`, `app`, `test`...). */
  get kind(): AslKind | undefined {
    return this.#storage.getStore()?.kind;
  }

  /** Whether the active context is of the kind, e.g. `asl.is('http')`. */
  is(kind: AslKind): boolean {
    return this.kind === kind;
  }

  /** Id of the active context; every `run` and `fork` gets a new one (1, 2, 3... by default). */
  get contextId(): ContextId | undefined {
    return this.#storage.getStore()?.contextId;
  }

  /** Ids of the enclosing contexts, outermost first; `undefined` for a context opened by `run`. */
  get parentIds(): readonly ContextId[] | undefined {
    return this.#storage.getStore()?.parentIds;
  }

  /** `parentIds` followed by `contextId`, e.g. `[1, 4, 9]`. */
  get contextPath(): readonly ContextId[] | undefined {
    const frame = this.#storage.getStore();
    if (frame === undefined) {
      return undefined;
    }
    return Object.freeze([...(frame.parentIds ?? []), frame.contextId]);
  }

  /** The correlation id of the flow, carried across contexts and (by transports) services. */
  get correlationId(): string | undefined {
    return this.#storage.getStore()?.correlationId;
  }

  /**
   * Replaces the id of the active context, e.g. with one received from outside.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  setContextId(id: ContextId): void {
    this.#frame('setContextId').contextId = id;
  }

  /**
   * Replaces the correlation id of the active context, e.g. with the one of an incoming request.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  setCorrelationId(id: string): void {
    this.#frame('setCorrelationId').correlationId = id;
  }

  /** Sets how context ids are made; a function without parameters (a counter by default). */
  setContextIdGenerator(generate: () => ContextId): void {
    this.#nextContextId = generate;
  }

  /** Sets how correlation ids are made; a function without parameters (a UUID by default). */
  setCorrelationIdGenerator(generate: () => string): void {
    this.#nextCorrelationId = generate;
  }

  /** Runs `fn` in a new context of the kind; it lives as long as `fn` and the work it starts. */
  run<R>(kind: AslKind, fn: () => R, options: RunOptions = {}): R {
    const frame: Frame = {
      kind,
      contextId: this.#nextContextId(),
      parentIds: undefined,
      correlationId: options.correlationId ?? this.#nextCorrelationId(),
      values: new Map(options.values),
      memo: new Map(),
      frozen: new Set(),
    };
    for (const [key, value] of frame.values) {
      this.#learn(key, value);
    }
    return this.#storage.run(frame, fn);
  }

  /**
   * Runs `fn` in a context that starts with a copy of the active one's values and correlation id,
   * with its own kind and id; the active context becomes its parent. Values set inside never reach
   * the parent. Outside any context it is like `run`.
   */
  fork<R>(kind: AslKind, fn: () => R): R {
    const parent = this.#storage.getStore();
    if (parent === undefined) {
      return this.run(kind, fn);
    }
    const frame: Frame = {
      kind,
      contextId: this.#nextContextId(),
      parentIds: Object.freeze([...(parent.parentIds ?? []), parent.contextId]),
      correlationId: parent.correlationId,
      values: new Map(parent.values),
      memo: new Map(),
      frozen: new Set(parent.frozen),
    };
    return this.#storage.run(frame, fn);
  }

  /** Ties a callback to the active context, for libraries that would lose it (event emitters...). */
  bind<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    return AsyncLocalStorage.bind(fn);
  }

  /**
   * Stores a value in the active context.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context;
   * `leyyo.core.asl.set-once` when the key was frozen with `freeze`.
   */
  set<T>(key: Token<T>, value: T): void {
    const frame = this.#frame(`set ${key.fqn}`);
    if (frame.frozen.has(key)) {
      throw new DeveloperError(
        'leyyo.core.asl.set-once',
        `${key.fqn} can be set only once in a context`,
        { key: key.fqn },
      );
    }
    frame.values.set(key, value);
    this.#learn(key, value);
  }

  /** Whether a key holds personal data: its value is masked wherever context values leave (logs). */
  isPii(key: Token<unknown>): boolean {
    return this.#piiKeys.has(key);
  }

  /**
   * Marks a key as personal data; `defineAslRules` does it for fields with the rule `pii`.
   * @internal
   */
  #markPii(key: Token<unknown>): void {
    this.#piiKeys.add(key);
  }

  /** A personal data value is remembered, so the log masks it also where it shows up bare. */
  #learn(key: Token<unknown>, value: unknown): void {
    if (this.#piiKeys.has(key)) {
      knownPii.add(value);
    }
  }

  /**
   * Freezes a key of the active context: later `set`s throw (e.g. the user id after
   * authentication).
   * @internal
   */
  #freeze(key: Token<unknown>): void {
    this.#frame(`freeze ${key.fqn}`).frozen.add(key);
  }

  /** The value of the active context, or `undefined` (also outside any context). */
  find<T>(key: Token<T>): T | undefined {
    return this.#storage.getStore()?.values.get(key) as T | undefined;
  }

  /** Whether the active context holds the key. */
  has(key: Token<unknown>): boolean {
    return this.#storage.getStore()?.values.has(key) ?? false;
  }

  /**
   * The value of the active context.
   * @throws {DeveloperError} `leyyo.core.asl.no-context`, `leyyo.core.asl.missing-value`.
   */
  get<T>(key: Token<T>): T {
    const frame = this.#frame(`get ${key.fqn}`);
    if (!frame.values.has(key)) {
      throw new DeveloperError('leyyo.core.asl.missing-value', `${key.fqn} is not set`, {
        key: key.fqn,
      });
    }
    return frame.values.get(key) as T;
  }

  /**
   * Computes a value once per context and keeps it there (also a pending promise, so parallel
   * callers share it), e.g. the permissions of the caller.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  memo<T>(key: Token<T>, compute: () => T): T {
    const frame = this.#frame(`memo ${key.fqn}`);
    if (!frame.memo.has(key)) {
      frame.memo.set(key, compute());
    }
    return frame.memo.get(key) as T;
  }

  /** A plain copy of the active context: kind, ids and the values by their FQNs. For logs and tests. */
  snapshot(): Readonly<Record<string, unknown>> {
    const frame = this.#storage.getStore();
    if (frame === undefined) {
      return {};
    }
    return Object.freeze({
      kind: frame.kind,
      contextId: frame.contextId,
      contextPath: this.contextPath,
      correlationId: frame.correlationId,
      values: Object.fromEntries([...frame.values].map(([k, v]) => [k.fqn, v])),
    });
  }

  /**
   * Runs `fn` in a test context: `test` kind unless given, with the given values and correlation
   * id, so handlers and services are tested without a server. Only for tests.
   */
  $test<R>(options: TestContextOptions, fn: () => R): R {
    return this.run(options.kind ?? 'test', fn, options);
  }

  /** Back to the default id generators and counter. Only for tests. */
  $testReset(): void {
    counter = 0;
    this.#nextContextId = nextNumber;
    this.#nextCorrelationId = randomUUID;
  }

  #frame(action: string): Frame {
    const frame = this.#storage.getStore();
    if (frame === undefined) {
      throw new DeveloperError(
        'leyyo.core.asl.no-context',
        `${action} needs an active context (asl.run)`,
        { action },
      );
    }
    return frame;
  }
}

const ASL_KEY = Symbol.for('leyyo.core.asl');

/** The async local storage of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const asl: Asl = ((globalThis as Record<symbol, Asl | undefined>)[ASL_KEY] ??= new Asl());

setCallScope(asl);

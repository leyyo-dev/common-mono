import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { DeveloperError } from '../errors/base.error.ts';
import { knownPii, PiiValues } from '../pipeline/known-pii.ts';
import { setCallScope, type CallOrigin, type CallScope } from '../handler/scope.ts';
import { backgroundWork } from '../lifecycle/background-work.ts';
import type { Token } from '../di/token.ts';
import { ContextValues } from './context-values.ts';
import { noContextError } from './no-context.ts';

/** Kinds of contexts: the handler contexts (`http`, `event`...), `app` for startup and `test`. */
export type AslKind = string;

/** Id of a context, like a thread id. */
export type ContextId = string | number;

/** One context: its kind, ids and values. */
interface Frame {
  readonly kind: AslKind;
  contextId: ContextId;
  readonly parentIds: readonly ContextId[] | undefined;
  /** Given, or made when it is first read (`_correlationIdOf`). */
  correlationId: string | undefined;
  /** Values set in this service (`asl.set`, a rule set); they win over `inbound`. */
  readonly values: ContextValues;
  /** Values suggested by the caller (`propagation.fromHeaders`); read only where no local one is. */
  inbound: Map<Token<unknown>, unknown> | undefined;
  /** `memo`'s values; made at the first one, as `inbound` and `frozen` are (common-1892). */
  memo: Map<Token<unknown>, unknown> | undefined;
  frozen: Set<Token<unknown>> | undefined;
  /**
   * The values seen as personal data in this call, shared with the contexts it forks, so they
   * mask its logs only and go with it (`knownPii`); made on the first one.
   */
  readonly pii: { values: PiiValues | undefined };
  /** The platform's `waitUntil` the context was opened with; shared with the contexts it forks. */
  readonly waitUntil: ((work: Promise<unknown>) => void) | undefined;
  /** What `run` or `fork` answered when it is a promise: the call ends when it settles. */
  ended: Promise<unknown> | undefined;
  /** Its ids for the errors created in it; made at the first one, so other calls never pay. */
  origin: CallOrigin | undefined;
}

/** The kind of the startup and shutdown context, whose personal data values belong to the process. */
const PROCESS_KIND = 'app';

/**
 * The async context of another library that work run through `asl.capture` keeps: an
 * OpenTelemetry context manager, an application's own `AsyncLocalStorage`. `capture` reads its
 * value in the active context; `run` runs work with that value later.
 */
export interface AslCarrier<V = unknown> {
  /** The library's value in the active context. */
  capture(): V;
  /** Runs `work` with a value `capture` gave. */
  run<R>(value: V, work: () => R): R;
}

/** Runs work as it is: what `capture` gives where no context is active and nothing is carried. */
const RUN_AS_IS = <R>(work: () => R): R => work();

/** Options of `asl.run`. */
export interface RunOptions {
  /** The correlation id of the flow, e.g. read from a header; a new one when left out. */
  readonly correlationId?: string;
  /** Values the context starts with. */
  readonly values?: readonly (readonly [Token<unknown>, unknown])[];
  /**
   * The platform's `waitUntil` of the call (an edge runtime: `ctx.waitUntil.bind(ctx)`): the work
   * the call defers (`asl.defer`, `backgroundWork.defer`) is handed to it, so it outlives the
   * answer. Left out on Node.js, where the event loop runs it. When left out, a context opened
   * inside another keeps that one's: the handler of a call opens its own context inside the one
   * the platform's entry opened, and still belongs to the same invocation.
   */
  readonly waitUntil?: (work: Promise<unknown>) => void;
}

/** Options of `asl.$test`. */
export interface TestContextOptions extends RunOptions {
  /** `test` by default. */
  readonly kind?: AslKind;
}

/**
 * The active context as one read gave it (`AslLeyyo.active`): a rule set checks and writes a field
 * with it, without reading the storage again for every question.
 * @internal
 */
export interface AslFrame {
  readonly kind: AslKind;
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
  /**
   * Marks a key as a secret, masked also where a log schema reads it clear; `defineAslRules` does
   * it for fields with the rule `secret` (and marks them `pii` too).
   */
  markSecret(key: Token<unknown>): void;
  /** Freezes a key of the active context: later `set`s throw. */
  freeze(key: Token<unknown>): void;
  /** Whether a key of the active context is frozen; `false` outside a context. */
  isFrozen(key: Token<unknown>): boolean;
  /**
   * Stores a value suggested by the caller (inbound baggage) in the inbound layer of the active
   * context: read only while no local value is set, never frozen, replaced by the first local set.
   */
  suggest(key: Token<unknown>, value: unknown): void;
  /**
   * The personal data values of the active call (`knownPii`), made when `create` is set;
   * `undefined` outside a context and in the startup's `app` context.
   */
  callPii(create: boolean): PiiValues | undefined;
  /** The active context, read once; `undefined` outside a context. */
  active(): AslFrame | undefined;
  /**
   * The promise the run of the context answered: the call ends when it settles. `undefined` when
   * the run answered no promise, or did not answer yet (its first synchronous part runs).
   */
  endOf(frame: AslFrame): Promise<unknown> | undefined;
  /** Whether a key of the context `active` gave is frozen. */
  isFrozenIn(frame: AslFrame, key: Token<unknown>): boolean;
  /**
   * `set` in the context `active` gave, then `freeze` when asked.
   * @throws {DeveloperError} `leyyo.core.asl.set-once` when the key was frozen.
   */
  writeIn(frame: AslFrame, key: Token<unknown>, value: unknown, freeze: boolean): void;
  /**
   * The value of a key in the active context, or `fallback` when the context does not hold the
   * key (or none is active): `has` and `find` in one read.
   */
  valueOr(key: Token<unknown>, fallback: unknown): unknown;
}

/**
 * Async local storage of Leyyo: every unit of work (an HTTP request, an event, a cron run, the
 * startup) runs in its own context, and anything below it reads the context's values without
 * passing them along. Values are kept under typed tokens with FQNs, so packages never collide;
 * `defineAslRules` gives them a typed, checked facade. Handler calls and the lifecycle run in a
 * context by themselves once this package is imported.
 */
export class Asl implements CallScope {
  private _view: AslLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): AslLeyyo {
    this._view ??= {
      markPii: (key) => {
        this._markPii(key);
      },
      markSecret: (key) => {
        this._secretKeys.add(key);
      },
      freeze: (key) => {
        this._freeze(key);
      },
      isFrozen: (key) => this._storage.getStore()?.frozen?.has(key) ?? false,
      suggest: (key, value) => {
        (this._frame('suggest', key).inbound ??= new Map()).set(key, value);
        this._learn(key, value);
      },
      callPii: (create) => this._callPii(create),
      active: () => this._storage.getStore(),
      endOf: (frame) => (frame as Frame).ended,
      isFrozenIn: (frame, key) => (frame as Frame).frozen?.has(key) ?? false,
      writeIn: (frame, key, value, freeze) => {
        this._write(frame as Frame, key, value);
        if (freeze) {
          ((frame as Frame).frozen ??= new Set()).add(key);
        }
      },
      valueOr: (key, fallback) => {
        const frame = this._storage.getStore();
        if (frame === undefined) {
          return fallback;
        }
        if (frame.values.has(key)) {
          return frame.values.get(key);
        }
        return frame.inbound?.has(key) === true ? frame.inbound.get(key) : fallback;
      },
    };
    return this._view;
  }

  private readonly _storage = new AsyncLocalStorage<Frame>();
  /** The contexts of other libraries that `capture` keeps (`carry`); replaced, never changed. */
  private _carriers: readonly AslCarrier[] = [];
  private _nextContextId: () => ContextId = nextNumber;
  private _nextCorrelationId: () => string = randomUUID;
  /** Keys whose values are personal data (rule `pii` of `defineAslRules`). */
  private readonly _piiKeys = new Set<Token<unknown>>();
  /** Keys whose values are secrets (rule `secret`): masked even where a read asks for them clear. */
  private readonly _secretKeys = new Set<Token<unknown>>();

  /** Whether a context is active. */
  get isActive(): boolean {
    return this._storage.getStore() !== undefined;
  }

  /** The kind of the active context (`http`, `event`, `app`, `test`...). */
  get kind(): AslKind | undefined {
    return this._storage.getStore()?.kind;
  }

  /** Whether the active context is of the kind, e.g. `asl.is('http')`. */
  is(kind: AslKind): boolean {
    return this.kind === kind;
  }

  /** Id of the active context; every `run` and `fork` gets a new one (1, 2, 3... by default). */
  get contextId(): ContextId | undefined {
    return this._storage.getStore()?.contextId;
  }

  /** Ids of the enclosing contexts, outermost first; `undefined` for a context opened by `run`. */
  get parentIds(): readonly ContextId[] | undefined {
    return this._storage.getStore()?.parentIds;
  }

  /** `parentIds` followed by `contextId`, e.g. `[1, 4, 9]`. */
  get contextPath(): readonly ContextId[] | undefined {
    const frame = this._storage.getStore();
    if (frame === undefined) {
      return undefined;
    }
    return Object.freeze([...(frame.parentIds ?? []), frame.contextId]);
  }

  /**
   * The ids of the active context for the errors created in it (`errorOrigin`): one object per
   * context, which never makes a correlation id nobody asked for.
   * @internal
   */
  get origin(): CallOrigin | undefined {
    const frame = this._storage.getStore();
    if (frame === undefined) {
      return undefined;
    }
    frame.origin ??= {
      kind: frame.kind,
      contextId: frame.contextId,
      contextPath: frame.parentIds === undefined ? undefined : this.contextPath,
      correlationId: frame.correlationId,
    };
    return frame.origin;
  }

  /** The correlation id of the flow, carried across contexts and (by transports) services. */
  get correlationId(): string | undefined {
    const frame = this._storage.getStore();
    return frame === undefined ? undefined : this._correlationIdOf(frame);
  }

  /**
   * Replaces the id of the active context, e.g. with one received from outside.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  setContextId(id: ContextId): void {
    const frame = this._frame('setContextId');
    frame.contextId = id;
    if (frame.origin !== undefined) {
      frame.origin.contextId = id;
      frame.origin.contextPath = frame.parentIds === undefined ? undefined : this.contextPath;
    }
  }

  /**
   * Replaces the correlation id of the active context, e.g. with the one of an incoming request.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  setCorrelationId(id: string): void {
    const frame = this._frame('setCorrelationId');
    frame.correlationId = id;
    if (frame.origin !== undefined) {
      frame.origin.correlationId = id;
    }
  }

  /** Sets how context ids are made; a function without parameters (a counter by default). */
  setContextIdGenerator(generate: () => ContextId): void {
    this._nextContextId = generate;
  }

  /**
   * Sets how correlation ids are made; a function without parameters (a UUID by default). It runs
   * when a context without a given id is asked for it the first time.
   */
  setCorrelationIdGenerator(generate: () => string): void {
    this._nextCorrelationId = generate;
  }

  /** Runs `fn` in a new context of the kind; it lives as long as `fn` and the work it starts. */
  run<R>(kind: AslKind, fn: () => R, options?: RunOptions): R {
    const frame: Frame = {
      kind,
      contextId: this._nextContextId(),
      parentIds: undefined,
      correlationId: options?.correlationId,
      values:
        options?.values === undefined ? new ContextValues() : ContextValues.from(options.values),
      inbound: undefined,
      memo: undefined,
      frozen: undefined,
      pii: { values: undefined },
      waitUntil: options?.waitUntil ?? this._storage.getStore()?.waitUntil,
      ended: undefined,
      origin: undefined,
    };
    if (options?.values === undefined) {
      // Nothing to learn: no closure and no iterator a run (common-1892).
      return this._ended(frame, this._storage.run(frame, fn));
    }
    const result = this._storage.run(frame, () => {
      // Learned inside the new context, so its personal data values belong to it.
      for (const [key, value] of frame.values) {
        this._learn(key, value);
      }
      return fn();
    });
    return this._ended(frame, result);
  }

  /**
   * Runs `fn` in a context that starts with a copy of the active one's values and correlation id,
   * with its own kind and id; the active context becomes its parent. Values set inside never reach
   * the parent. Outside any context it is like `run`.
   */
  fork<R>(kind: AslKind, fn: () => R): R {
    const parent = this._storage.getStore();
    if (parent === undefined) {
      return this.run(kind, fn);
    }
    const frame: Frame = {
      kind,
      contextId: this._nextContextId(),
      parentIds: Object.freeze([...(parent.parentIds ?? []), parent.contextId]),
      correlationId: this._correlationIdOf(parent),
      values: ContextValues.from(parent.values),
      inbound: parent.inbound === undefined ? undefined : new Map(parent.inbound),
      memo: undefined,
      frozen: parent.frozen === undefined ? undefined : new Set(parent.frozen),
      pii: parent.pii,
      waitUntil: parent.waitUntil,
      ended: undefined,
      origin: undefined,
    };
    return this._ended(frame, this._storage.run(frame, fn));
  }

  /** Keeps what a run answered as the end of its context; an assignment, no promise of its own. */
  private _ended<R>(frame: Frame, result: R): R {
    if (result instanceof Promise) {
      frame.ended = result;
    }
    return result;
  }

  /** The platform's `waitUntil` the active context was opened with (`RunOptions.waitUntil`). */
  get waitUntil(): ((work: Promise<unknown>) => void) | undefined {
    return this._storage.getStore()?.waitUntil;
  }

  /**
   * Keeps `work` going after the answer of the active call: to the `waitUntil` the context was
   * opened with, else to the host of `backgroundWork`; a failure is logged, never thrown. Use it
   * for work the answer need not wait for: `asl.defer(audit.write(entry))`.
   */
  defer(work: Promise<unknown>): void {
    backgroundWork.defer(work);
  }

  /**
   * Captures the active context once: the returned function runs work in it, wherever it is
   * called later. Cheaper than `bind` when one call needs several callbacks in its context: one
   * capture for all of them (about a quarter of the memory and the time of nine `bind`s), each
   * callback a plain closure that runs through it.
   */
  capture(): <R>(work: () => R) => R {
    const frame = this._storage.getStore();
    const storage = this._storage;
    const carriers = this._carriers;
    // The core's own store alone, without `AsyncLocalStorage.snapshot` (an `AsyncResource` a
    // capture): 0.03 against 0.59 µs and 180 against 610 bytes (common-1892, 2026-12-14). Other
    // libraries' contexts go along only through `carry`.
    if (carriers.length === 0) {
      return frame === undefined ? RUN_AS_IS : (work) => storage.run(frame, work);
    }
    const values = carriers.map((c) => c.capture());
    return <R>(work: () => R): R => {
      const run = carriers.reduceRight<() => R>(
        (inner, carrier, index) => () => carrier.run(values[index], inner),
        work,
      );
      return frame === undefined ? storage.exit(run) : storage.run(frame, run);
    };
  }

  /**
   * Makes the work run through `capture` keep the context of another library too (an
   * OpenTelemetry context manager does it in `@leyyo/app-otel`); the returned function removes
   * it. The core's own context goes along without it.
   */
  carry<V>(carrier: AslCarrier<V>): () => void {
    const added = carrier as AslCarrier;
    this._carriers = [...this._carriers, added];
    return () => {
      this._carriers = this._carriers.filter((c) => c !== added);
    };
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
    this._write(this._frame('set', key), key, value);
  }

  /** `set` in a frame already read. */
  private _write(frame: Frame, key: Token<unknown>, value: unknown): void {
    if (frame.frozen?.has(key) === true) {
      throw new DeveloperError(
        'leyyo.core.asl.set-once',
        `${key.fqn} can be set only once in a context`,
        {
          key: key.fqn,
          hint: 'The key was frozen after its first write, so later code can trust the value (e.g. the caller identity).',
          fix: `Set ${key.fqn} once, where the call starts; a fork keeps it, so work that needs another value starts a context of its own: asl.run(kind, () => ..., { correlationId: asl.correlationId }).`,
        },
      );
    }
    frame.values.set(key, value);
    this._learn(key, value);
  }

  /** Whether a key holds personal data: its value is masked wherever context values leave (logs). */
  isPii(key: Token<unknown>): boolean {
    return this._piiKeys.has(key);
  }

  /** Whether a key holds a secret (rule `secret`): masked wherever context values leave, always. */
  isSecret(key: Token<unknown>): boolean {
    return this._secretKeys.has(key);
  }

  /**
   * Marks a key as personal data; `defineAslRules` does it for fields with the rule `pii`.
   * @internal
   */
  private _markPii(key: Token<unknown>): void {
    this._piiKeys.add(key);
  }

  /**
   * A personal data value is remembered in the active call (`knownPii`), so its log masks the
   * value also where it shows up bare.
   */
  private _learn(key: Token<unknown>, value: unknown): void {
    if (this._piiKeys.has(key)) {
      knownPii.add(value);
    }
  }

  /**
   * The personal data values of the active call, made when `create` is set; `undefined` outside
   * a context and in the startup's context, whose values belong to the process.
   */
  private _callPii(create: boolean): PiiValues | undefined {
    const frame = this._storage.getStore();
    if (frame === undefined || frame.kind === PROCESS_KIND) {
      return undefined;
    }
    if (create) {
      frame.pii.values ??= new PiiValues();
    }
    return frame.pii.values;
  }

  /**
   * Freezes a key of the active context: later `set`s throw (e.g. the user id after
   * authentication).
   * @internal
   */
  private _freeze(key: Token<unknown>): void {
    (this._frame('freeze', key).frozen ??= new Set()).add(key);
  }

  /**
   * The value of the active context, or `undefined` (also outside any context): the local value
   * when one was set, else the one the caller suggested (inbound baggage).
   */
  find<T>(key: Token<T>): T | undefined {
    const frame = this._storage.getStore();
    if (frame === undefined) {
      return undefined;
    }
    return (frame.values.has(key) ? frame.values.get(key) : frame.inbound?.get(key)) as
      T | undefined;
  }

  /** Whether the active context holds the key, set locally or suggested by the caller. */
  has(key: Token<unknown>): boolean {
    const frame = this._storage.getStore();
    return frame !== undefined && (frame.values.has(key) || frame.inbound?.has(key) === true);
  }

  /**
   * The value of the active context.
   * @throws {DeveloperError} `leyyo.core.asl.no-context`, `leyyo.core.asl.missing-value`.
   */
  get<T>(key: Token<T>): T {
    const frame = this._frame('get', key);
    if (!frame.values.has(key) && frame.inbound?.has(key) !== true) {
      throw new DeveloperError('leyyo.core.asl.missing-value', `${key.fqn} is not set`, {
        key: key.fqn,
        hint: 'asl.get(...) needs the value; nothing set it in the active context or in a parent one.',
        fix: `Use asl.find(${key.fqn}) when it may be missing, or set it earlier in the call: asl.set(token, value).`,
      });
    }
    return (frame.values.has(key) ? frame.values.get(key) : frame.inbound?.get(key)) as T;
  }

  /**
   * Computes a value once per context and keeps it there (also a pending promise, so parallel
   * callers share it), e.g. the permissions of the caller. A promise that rejects is dropped, so
   * the next call computes it again.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  memo<T>(key: Token<T>, compute: () => T): T {
    const frame = this._frame('memo', key);
    const memo = (frame.memo ??= new Map());
    if (!memo.has(key)) {
      const value = compute();
      memo.set(key, value);
      if (value instanceof Promise) {
        value.catch(() => {
          // Only the failed promise is forgotten, never a later one.
          if (memo.get(key) === value) {
            memo.delete(key);
          }
        });
      }
    }
    return memo.get(key) as T;
  }

  /**
   * A plain copy of the active context: kind, ids and the values by their FQNs. For logs and
   * tests. A token marked `omit` (internal values such as the call's instances) is left out, one
   * marked `mask` (the caller's credential) shows `***`.
   */
  snapshot(): Readonly<Record<string, unknown>> {
    const frame = this._storage.getStore();
    if (frame === undefined) {
      return {};
    }
    const values = [...(frame.inbound ?? []), ...frame.values]
      .filter(([k]) => k.snapshot !== 'omit')
      .map(([k, v]): [string, unknown] => [k.fqn, k.snapshot === 'mask' ? '***' : v]);
    return Object.freeze({
      kind: frame.kind,
      contextId: frame.contextId,
      contextPath: this.contextPath,
      correlationId: this._correlationIdOf(frame),
      values: Object.fromEntries(values),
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
    this._nextContextId = nextNumber;
    this._nextCorrelationId = randomUUID;
  }

  /**
   * The correlation id of a context, made at its first read: a request that brings its own id
   * (`setCorrelationId`) never pays for one that is thrown away (common-1892).
   */
  private _correlationIdOf(frame: Frame): string {
    if (frame.correlationId === undefined) {
      frame.correlationId = this._nextCorrelationId();
      if (frame.origin !== undefined) {
        frame.origin.correlationId = frame.correlationId;
      }
    }
    return frame.correlationId;
  }

  private _frame(action: string, key?: Token<unknown>): Frame {
    const frame = this._storage.getStore();
    if (frame === undefined) {
      // The text only when it is thrown: `set` and `get` run many times a call (common-1892).
      throw noContextError(key === undefined ? action : `${action} ${key.fqn}`);
    }
    return frame;
  }
}

const ASL_KEY = Symbol.for('leyyo.core.asl');

/** The async local storage of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const asl: Asl = ((globalThis as Record<symbol, Asl | undefined>)[ASL_KEY] ??= new Asl());

setCallScope(asl);
knownPii.setCallFinder((create) => asl.$leyyo.callPii(create));

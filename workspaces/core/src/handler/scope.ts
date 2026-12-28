import type { Token } from '../di/token.ts';

/**
 * The ids of a call without its values: what an error keeps of the call it was created in. One
 * object per context, made at its first error; an id made or changed later is written to it too.
 */
export interface CallOrigin {
  kind: string;
  contextId: string | number;
  /** The ids of the enclosing contexts followed by its own; only for a forked context. */
  contextPath: readonly (string | number)[] | undefined;
  /** Missing until something asks the context for it. */
  correlationId: string | undefined;
}

/**
 * Where the values of a call live and how a call runs in them. The core works without one (each
 * handler call keeps its values in its own `HandlerContext`); `asl` plugs in async local
 * storage, so the values of a call can be read anywhere below it without passing them along.
 */
export interface CallScope {
  /** Whether a context is active right now. */
  readonly isActive: boolean;
  /** The correlation id of the active context, if any. */
  readonly correlationId: string | undefined;
  /** The kind of the active context (`http`, `event`, `app`...), if the scope tracks it. */
  readonly kind?: string | undefined;
  /** The id of the active context, like a thread id, if the scope tracks it. */
  readonly contextId?: string | number | undefined;
  /** The ids of the enclosing contexts followed by the active one, if the scope tracks them. */
  readonly contextPath?: readonly (string | number)[] | undefined;
  /** The ids of the active context, for the errors created in it, if the scope tracks them. */
  readonly origin?: CallOrigin | undefined;
  /**
   * Whether a key holds personal data, which is masked wherever context values leave (logs).
   * @see GDPR
   */
  isPii?(key: Token<unknown>): boolean;
  /**
   * Whether a key holds a secret: masked wherever context values leave, also where a read asks for
   * the value clear.
   */
  isSecret?(key: Token<unknown>): boolean;
  /** Runs `fn` in a new context of the kind (`http`, `event`, `app`...). */
  run<R>(kind: string, fn: () => R): R;
  /**
   * Runs `fn` in a context of the kind that starts with a copy of the active one's values; values
   * set inside never reach it. Outside any context it is like `run`.
   */
  fork?<R>(kind: string, fn: () => R): R;
  /** Stores a value in the active context. */
  set<T>(key: Token<T>, value: T): void;
  /** The value of the active context, or `undefined`. */
  find<T>(key: Token<T>): T | undefined;
  /** Whether the active context holds the key. */
  has(key: Token<unknown>): boolean;
  /** Binds `fn` to the active context, so it runs in it whenever it is called. */
  bind?<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R;
  /**
   * The platform's `waitUntil` of the active call, given when its context was opened (an edge
   * call, a platform cron): the work handed to it outlives the answer. `undefined` on Node.js.
   */
  readonly waitUntil?: ((work: Promise<unknown>) => void) | undefined;
  /**
   * Keeps `work` going after the answer of the active call: to its `waitUntil`, else to
   * `backgroundWork`; a failure is logged, never thrown.
   */
  defer?(work: Promise<unknown>): void;
}

const SCOPE_KEY = Symbol.for('leyyo.core.call-scope');
const slot = globalThis as Record<symbol, CallScope | undefined>;

/** Plugs in the call scope; `asl` does it when it is loaded. */
export function setCallScope(scope: CallScope | undefined): void {
  slot[SCOPE_KEY] = scope;
}

/** The plugged-in call scope, if any. */
export function callScope(): CallScope | undefined {
  return slot[SCOPE_KEY];
}

/** Runs `fn` in a new context when a call scope is plugged in, else as it is. */
export function runInScope<R>(kind: string, fn: () => R): R {
  const scope = callScope();
  return scope === undefined ? fn() : scope.run(kind, fn);
}

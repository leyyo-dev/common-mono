import { DeveloperError } from '../errors/base.error.ts';
import type { Token } from '../di/token.ts';
import type { AnyClass } from '../registry/registry.ts';
import { callScope, type CallScope } from './scope.ts';

function activeScope(): CallScope | undefined {
  const scope = callScope();
  return scope?.isActive === true ? scope : undefined;
}

/** Where a handler call comes from: its context, host class, method and raw input. */
export interface HandlerCall {
  /** E.g. `http`, `event`, `cron`. */
  readonly context: string;
  readonly host: AnyClass;
  readonly member: string;
  /** The input as the transport received it (body, message, args...). */
  readonly raw: unknown;
}

/**
 * The members of `HandlerContext` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface HandlerContextLeyyo {
  /** Stores the input after the input pipeline. */
  setInput(value: unknown): void;
}

/**
 * State of one handler call, shared by its middleware, the handler and the output pipeline.
 * Transports and middleware keep their own data in it under typed tokens, e.g. the claims of a
 * token or the locale of the request.
 */
export class HandlerContext implements HandlerCall {
  #view: HandlerContextLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): HandlerContextLeyyo {
    if (this.#view === undefined) {
      this.#view = {
        setInput: (value) => {
          this.#setInput(value);
        },
      };
    }
    return this.#view;
  }

  readonly context: string;
  readonly host: AnyClass;
  readonly member: string;
  readonly raw: unknown;
  /** `performance.now()` when the call started. */
  readonly startedAt: number;
  readonly #values = new Map<Token<unknown>, unknown>();
  /** Values kept only in this handler context (`setLocal`). */
  readonly #locals = new Map<Token<unknown>, unknown>();
  #input: unknown;
  #hasInput = false;

  /** Creates the context of a call; `compileHandler` does it. */
  constructor(call: HandlerCall) {
    this.context = call.context;
    this.host = call.host;
    this.member = call.member;
    this.raw = call.raw;
    this.startedAt = performance.now();
  }

  /**
   * Stores a value under a token, e.g. `ctx.set(LOCALE, 'tr')`. With a call scope (async local
   * storage of `asl`) the value goes into the active context, so code below the handler
   * reads it too.
   */
  set<T>(key: Token<T>, value: T): void {
    const scope = activeScope();
    if (scope === undefined) {
      this.#values.set(key, value);
    } else {
      scope.set(key, value);
    }
  }

  /**
   * Stores a value only in this handler context, never in the call scope: big objects of the
   * transport (the request, the message, the connection) that the middleware and the handler
   * read through `ctx`, but that must not sit in the async local storage, where only small
   * values belong. A later `set` of the same token does not hide it.
   */
  setLocal<T>(key: Token<T>, value: T): void {
    this.#locals.set(key, value);
  }

  /** The value under a token (a `setLocal` one first), or `undefined`. */
  find<T>(key: Token<T>): T | undefined {
    if (this.#locals.has(key)) {
      return this.#locals.get(key) as T;
    }
    const scope = activeScope();
    return scope === undefined ? (this.#values.get(key) as T | undefined) : scope.find(key);
  }

  /**
   * The value under a token.
   * @throws {DeveloperError} `leyyo.core.handler.missing-value` when it was not set.
   */
  get<T>(key: Token<T>): T {
    const scope = activeScope();
    const isSet =
      this.#locals.has(key) || (scope === undefined ? this.#values.has(key) : scope.has(key));
    if (!isSet) {
      throw new DeveloperError(
        'leyyo.core.handler.missing-value',
        `${key.toString()} is not set in the handler context`,
        { key: key.fqn },
      );
    }
    return this.find(key) as T;
  }

  /**
   * The input after the input pipeline (the DTO); `undefined` before it ran. Checks of the
   * `input` stage and interceptors read it.
   */
  get input(): unknown {
    return this.#input;
  }

  /** Whether the input pipeline has run. */
  get hasInput(): boolean {
    return this.#hasInput;
  }

  /**
   * Stores the input after the input pipeline.
   * @internal
   */
  #setInput(value: unknown): void {
    this.#input = value;
    this.#hasInput = true;
  }

  /** Milliseconds since the call started. */
  get elapsedMs(): number {
    return performance.now() - this.startedAt;
  }
}

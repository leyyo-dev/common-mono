import { BaseError, DeveloperError } from '../errors/base.error.ts';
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
  /**
   * Aborts `signal` with `reason` (a timeout, a reader that went away); a second call does
   * nothing.
   */
  abort(reason: BaseError): void;
  /**
   * Aborts `signal` when `source` aborts, with its reason (cast to a `BaseError`): the signal of
   * the transport, e.g. a client that closed its connection.
   */
  follow(source: AbortSignal): void;
  /**
   * Makes the call one that only checks (`HandlerContext.isValidateOnly`); the transport calls it
   * in `prepare` of `invoke`.
   */
  validateOnly(): void;
  /**
   * Names the media type of the call's input (`ctx.inputMediaType`), which picks the type of
   * `@InputFor` the input pipeline checks it with; the transport calls it in `prepare` of
   * `invoke`, with the type without its parameters, in lower case (`application/json-patch+json`).
   */
  setInputMediaType(mediaType: string | undefined): void;
  /**
   * The running handler of the call, so an interceptor that answered early (a `@Timeout`) can be
   * followed by waiting for it; `undefined` before the handler started.
   */
  readonly running: Promise<unknown> | undefined;
  /** Notes the handler as started. */
  setRunning(running: Promise<unknown>): void;
}

/**
 * State of one handler call, shared by its middleware, the handler and the output pipeline.
 * Transports and middleware keep their own data in it under typed tokens, e.g. the claims of a
 * token or the locale of the request.
 */
export class HandlerContext implements HandlerCall {
  private _view: HandlerContextLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): HandlerContextLeyyo {
    // One object with shared methods, not three arrows per call, which the bundle (esbuild
    // `keepNames`) would name with a `defineProperty` each (common-1893).
    this._view ??= new HandlerContext._View(this);
    return this._view;
  }

  /** The `$leyyo` view of a context; inside the class, so it reaches its private members. */
  private static readonly _View = class implements HandlerContextLeyyo {
    constructor(private readonly _context: HandlerContext) {}

    setInput(value: unknown): void {
      this._context._setInput(value);
    }

    abort(reason: BaseError): void {
      this._context._abort(reason);
    }

    follow(source: AbortSignal): void {
      this._context._follow(source);
    }

    validateOnly(): void {
      this._context._isValidateOnly = true;
    }

    setInputMediaType(mediaType: string | undefined): void {
      this._context._inputMediaType = mediaType;
    }

    get running(): Promise<unknown> | undefined {
      return this._context._running;
    }

    setRunning(running: Promise<unknown>): void {
      this._context._running = running;
    }
  };

  readonly context: string;
  readonly host: AnyClass;
  readonly member: string;
  readonly raw: unknown;
  /** `performance.now()` when the call started. */
  readonly startedAt: number;
  /** The values of a call without a call scope; made at the first `set` (common-1892). */
  private _values: Map<Token<unknown>, unknown> | undefined;
  /** Values kept only in this handler context (`setLocal`). */
  private readonly _locals = new Map<Token<unknown>, unknown>();
  private _input: unknown;
  private _hasInput = false;
  private _isValidateOnly = false;
  private _inputMediaType: string | undefined;
  /**
   * Kept here, never in a `WeakMap` by context: V8 keeps the values of a map in the old generation
   * through a young collection, so each call outlived one or two of them (common-1892).
   */
  private _running: Promise<unknown> | undefined;
  /**
   * Made at the first read of `signal` or the first abort, never per call: an `AbortController`
   * and an `abort` listener per call made V8 tier up the `AbortSignal` and `EventTarget` path of
   * Node.js on every service, about 1 MB of RSS more each (server-562).
   */
  private _controller: AbortController | undefined;
  /** Sources `follow` was given before `signal` was read; a list only for a second one. */
  private _sources: AbortSignal | AbortSignal[] | undefined;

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
      (this._values ??= new Map()).set(key, value);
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
    this._locals.set(key, value);
  }

  /** The value under a token (a `setLocal` one first), or `undefined`. */
  find<T>(key: Token<T>): T | undefined {
    if (this._locals.has(key)) {
      return this._locals.get(key) as T;
    }
    // The values of the context itself exist only after a `set` without a call scope: with none,
    // the scope answers in one read, active or not (server-532).
    if (this._values === undefined) {
      return callScope()?.find(key);
    }
    const scope = activeScope();
    return scope === undefined ? (this._values.get(key) as T | undefined) : scope.find(key);
  }

  /**
   * The value under a token.
   * @throws {DeveloperError} `leyyo.core.handler.missing-value` when it was not set.
   */
  get<T>(key: Token<T>): T {
    const scope = activeScope();
    const isSet =
      this._locals.has(key) ||
      (scope === undefined ? this._values?.has(key) === true : scope.has(key));
    if (!isSet) {
      throw new DeveloperError(
        'leyyo.core.handler.missing-value',
        `${key.toString()} is not set in the handler context`,
        {
          key: key.fqn,
          hint: 'ctx.get(...) needs the value; it was set neither by ctx.setLocal(...) nor in the call context.',
          fix: `Use ctx.find(${key.fqn}) when it may be missing, or set it earlier in the call (an enricher, or the transport with ctx.setLocal(...)).`,
        },
      );
    }
    return this.find(key) as T;
  }

  /**
   * The input after the input pipeline (the DTO); `undefined` before it ran. Checks of the
   * `input` stage and interceptors read it.
   */
  get input(): unknown {
    return this._input;
  }

  /**
   * The media type of the call's input as the transport named it, without its parameters, in lower
   * case: the `Content-Type` of an HTTP body (`application/merge-patch+json`); `undefined` when the
   * transport names none (no body, a transport without media types). A handler with `@InputFor`
   * reads it to tell which type its input has: the type of the `@InputFor` of this media type,
   * else the main input type.
   */
  get inputMediaType(): string | undefined {
    return this._inputMediaType;
  }

  /** Whether the input pipeline has run. */
  get hasInput(): boolean {
    return this._hasInput;
  }

  /**
   * Whether the call only checks (a front end asks while a form is filled, rule-8): the request
   * checks, the input pipeline and the input checks run as in a real call, then the call ends
   * without its handler and with no answer. Middleware that keeps something of a call (a stored
   * answer, a counter of work done) reads it.
   */
  get isValidateOnly(): boolean {
    return this._isValidateOnly;
  }

  /**
   * Stores the input after the input pipeline.
   * @internal
   */
  private _setInput(value: unknown): void {
    this._input = value;
    this._hasInput = true;
  }

  /**
   * Aborted when the call should stop: `@Timeout` answered 504, the reader of a stream went away,
   * or the transport's own signal aborted (`$leyyo.follow`). JavaScript cannot stop a running
   * promise, so a handler that runs long passes it on (`fetch(url, { signal: ctx.signal })`, a
   * query, a loop that checks `ctx.signal.aborted`); its `reason` is the `BaseError` that ended
   * the call.
   */
  get signal(): AbortSignal {
    if (this._controller !== undefined) {
      return this._controller.signal;
    }
    const controller = new AbortController();
    this._controller = controller;
    const sources = this._sources;
    this._sources = undefined;
    if (sources !== undefined) {
      if (Array.isArray(sources)) {
        for (const source of sources) {
          this._listen(source);
        }
      } else {
        this._listen(sources);
      }
    }
    return controller.signal;
  }

  private _abort(reason: BaseError): void {
    // An abort before `signal` was read needs no listener of its sources: the signal is aborted.
    if (this._controller === undefined) {
      this._sources = undefined;
      this._controller = new AbortController();
    }
    if (!this._controller.signal.aborted) {
      this._controller.abort(reason);
    }
  }

  private _follow(source: AbortSignal): void {
    if (this._controller !== undefined) {
      this._listen(source);
      return;
    }
    // Kept until `signal` is read: a source that aborts before that is found aborted then, with
    // its reason (server-562).
    const sources = this._sources;
    if (sources === undefined) {
      this._sources = source;
    } else if (Array.isArray(sources)) {
      sources.push(source);
    } else {
      this._sources = [sources, source];
    }
  }

  private _listen(source: AbortSignal): void {
    if (source.aborted) {
      this._abort(BaseError.cast(source.reason));
      return;
    }
    // No `signal` option to drop the listener when the call ends first: it costs ~2.4 µs per call,
    // and the sources (the request's signal, the call's deadline) live no longer than the call;
    // a late abort finds the signal aborted and does nothing (server-532).
    source.addEventListener(
      'abort',
      () => {
        this._abort(BaseError.cast(source.reason));
      },
      { once: true },
    );
  }

  /** Milliseconds since the call started. */
  get elapsedMs(): number {
    return performance.now() - this.startedAt;
  }
}

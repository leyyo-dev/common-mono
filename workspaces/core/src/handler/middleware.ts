import { stereotypes } from '../registry/stereotype.ts';
import { DeveloperError, type BaseError } from '../errors/base.error.ts';
import { ForbiddenError } from '../errors/http.errors.ts';
import type { ErrorParams } from '../errors/types.ts';
import {
  DecoratorDef,
  registry,
  type DecoratorDefLeyyo,
  type DecoratorFactory,
  type DecoratorSpec,
  type DecoratorTarget,
  type Registry,
  type AnyClass,
} from '../registry/registry.ts';
import { builtin } from '../registry/builtins.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import type { HandlerContext } from './context.ts';
import { kindOf } from '../types/walk.ts';

/**
 * Kinds of middleware: an `enricher` writes data into the context (who is calling, the locale),
 * a `check` says yes or no (permissions, quotas), an `interceptor` wraps the handler (timeouts,
 * caching). None of them gets a `next()`, and none of them writes the response.
 */
export type MiddlewareKind = 'enricher' | 'check' | 'interceptor';

/**
 * When a check or an enricher runs: before the input pipeline (`request`, the default: what it
 * reads depends on the context, the caller or the tenant) or after it, seeing the DTO (`input`:
 * what it reads depends on the input, ids or a coupon code). At `input` it may report field errors
 * into the call's `FIELD_ISSUES`, thrown as one 422 after every input check (common-1429).
 */
export type CheckStage = 'request' | 'input';

/**
 * What an interceptor wraps: the handler only (`handler`, the default: it sees the checked input
 * and the handler's errors), or the whole call after the enrichers (`call`: the request checks,
 * the input pipeline and the input checks too, so it sees their errors: a 401, a 422).
 */
export type InterceptorScope = 'handler' | 'call';

/**
 * Where a use of a middleware was put: on the application (`pipeline.use`), on a class or on a
 * handler, with the handler it runs for (common-1805). A counter keys by it (`target.cls`,
 * `target.member`); `level` is the default of an option that says the behaviour (`per`).
 */
export interface MiddlewareUse {
  readonly level: MiddlewareLevel;
  /** The handler the chain is for. */
  readonly target: { readonly cls: AnyClass; readonly member: string };
}

/** The level a use of a middleware was put on. */
export type MiddlewareLevel = 'app' | 'class' | 'method';

/**
 * How the uses of one middleware on the levels of a handler combine (common-1752): `add` (the
 * default) runs every use, the app's, the class's and the method's; `nearest` runs only the uses
 * of the nearest level that has one (the method's, else the class's, else the app's), so
 * `@Timeout(60_000)` on a report replaces the app's `@Timeout(5_000)` instead of adding a second
 * timer, as `@Public` drops the security of the levels above.
 */
export type MiddlewareScope = 'add' | 'nearest';

/** Callback of an enricher: writes into the context; a thrown error ends the call. */
export type EnrichCallback<O> = (
  ctx: HandlerContext,
  options: O,
  use: MiddlewareUse,
) => void | Promise<void>;

/**
 * Callback of a check: only `true` lets the call go on. `false` ends it with the check's error, and
 * so does any other value, also a truthy one (an object, a text): a forgotten comparison never opens
 * a route. The developer reads why in the log (`leyyo.core.check.answer`).
 */
export type CheckCallback<O> = (
  ctx: HandlerContext,
  options: O,
  use: MiddlewareUse,
) => boolean | Promise<boolean>;

/** Callback of an interceptor: calls `call` (the handler and what is inside it) or not. */
export type InterceptCallback<O> = (
  ctx: HandlerContext,
  options: O,
  call: () => Promise<unknown>,
  use: MiddlewareUse,
) => Promise<unknown>;

/** The callback type of a middleware kind. */
export type MiddlewareCallback<K extends MiddlewareKind, O> = K extends 'enricher'
  ? EnrichCallback<O>
  : K extends 'check'
    ? CheckCallback<O>
    : InterceptCallback<O>;

/**
 * The error a failing check throws: a class with its status, message and group as defaults
 * (`ForbiddenError`, `UnauthorizedError`, `TooManyRequestsError` or a subclass of one).
 */
export type CheckFailure = new (params?: ErrorParams) => BaseError;

/**
 * The tag of a middleware that only a class or a handler may carry, never the whole application:
 * `pipeline.use` refuses it (`leyyo.core.middleware.route-only`, common-1752). Its options belong
 * to one route: a redirect, a download, a signed link, a webhook's connection. A tag rather than an
 * option, so a package may set it while an older core ignores it. A middleware whose `targets`
 * leave out `class` is route-only without it.
 */
export const ROUTE_ONLY_TAG = 'route-only';

/** Specification shared by every kind of middleware. */
export interface MiddlewareSpec<O> {
  readonly fqn: string;
  /** Contexts it takes part in, e.g. `['http', 'ws']`. */
  readonly contexts: readonly string[];
  /** Class and method by default. */
  readonly targets?: readonly DecoratorTarget[];
  readonly repeat?: 'once' | 'multiple';
  /**
   * How it is inherited by subclasses; `inherit` by default, so the scopes add up, and `override`
   * by default with `scope: 'nearest'`, so a subclass's use replaces its parent's.
   */
  readonly inherit?: 'override' | 'inherit' | 'none';
  /** How its uses on the app, the class and the method combine; `add` by default. */
  readonly scope?: MiddlewareScope;

  readonly tags?: readonly string[];
  /** Middleware of the same kind it runs after, whatever the scopes say. */
  readonly after?: readonly DecoratorFactory<unknown>[];
  readonly validate?: (options: O) => void;
  /** A callback built into the definition (e.g. `@Timeout`); others are set with `setCallback`. */
  readonly callback?: unknown;
  /**
   * A default callback that `setCallback` may replace once, e.g. the comparison of
   * `@HasPermission`; a middleware with only a default is ready to run.
   */
  readonly defaultCallback?: unknown;
}

/**
 * The members of a middleware definition only leyyo packages use: `def.$leyyo`.
 * @internal
 */
export interface MiddlewareDefLeyyo<O> extends DecoratorDefLeyyo<O> {
  /**
   * Runs a check and turns `false` into its error. `undefined` when the check answered at once
   * (a callback that is not async): it passed, or the error was thrown (common-1892).
   */
  enforce(ctx: HandlerContext, options: O, use?: MiddlewareUse): Promise<void> | undefined;
}

/**
 * Definition of a middleware decorator. Its behaviour is a callback set once, centrally, before
 * the lock: `registry.get(Authenticate).setCallback(async (ctx) => { ... })`. A middleware used
 * by an endpoint without a callback fails `compileHandler`.
 */
export class MiddlewareDef<O, K extends MiddlewareKind> extends DecoratorDef<O> {
  // Built in the constructor: the definition is frozen, so it cannot be set later.
  private readonly _middlewareView: MiddlewareDefLeyyo<O>;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  override get $leyyo(): MiddlewareDefLeyyo<O> {
    return this._middlewareView;
  }

  readonly middlewareKind: K;
  /** Checks and enrichers; `undefined` for interceptors. */
  readonly stage: CheckStage | undefined;
  /** Checks only. */
  readonly failure: CheckFailure | undefined;
  /** Interceptors only: what it wraps; `handler` when it was not given. */
  readonly wraps: InterceptorScope | undefined;
  readonly after: readonly DecoratorFactory<unknown>[];
  /** How its uses on the app, the class and the method combine (common-1752). */
  readonly scope: MiddlewareScope;
  /**
   * Whether only a class or a handler may carry it, never `pipeline.use` (common-1752): tagged
   * `ROUTE_ONLY_TAG`, or its `targets` leave out `class`.
   */
  readonly isRouteOnly: boolean;
  private readonly _owner: Registry;
  // The definition is frozen; the callback, set later, lives in an object of its own.
  private readonly _binding: {
    callback: MiddlewareCallback<K, O> | undefined;
    isDefault: boolean;
  };

  /**
   * Created by `defineEnricher`, `defineCheck` and `defineInterceptor`.
   * @internal
   */
  constructor(
    owner: Registry,
    spec: DecoratorSpec<O>,
    kind: K,
    extra: {
      readonly stage?: CheckStage;
      readonly failure?: CheckFailure;
      readonly wraps?: InterceptorScope;
      readonly after?: readonly DecoratorFactory<unknown>[];
      readonly scope?: MiddlewareScope;
      readonly callback?: MiddlewareCallback<K, O>;
      readonly defaultCallback?: MiddlewareCallback<K, O>;
    },
  ) {
    super(owner, spec);
    this._owner = owner;
    this.middlewareKind = kind;
    this.stage = extra.stage;
    this.failure = extra.failure;
    this.wraps = extra.wraps;
    this.after = Object.freeze([...(extra.after ?? [])]);
    this.scope = extra.scope ?? 'add';
    this.isRouteOnly = this.tags.includes(ROUTE_ONLY_TAG) || !this.targets.includes('class');
    this._binding = {
      callback: extra.callback ?? extra.defaultCallback,
      isDefault: extra.callback === undefined && extra.defaultCallback !== undefined,
    };
    this._middlewareView = {
      ...super.$leyyo,
      enforce: (ctx, options, use) => this._enforce(ctx, options, use),
    };
    Object.freeze(this);
  }

  /** Whether a callback is set. */
  get hasCallback(): boolean {
    return this._binding.callback !== undefined;
  }

  /**
   * Sets the behaviour of the middleware, once, before the lock.
   * @throws {DeveloperError} `leyyo.core.middleware.locked` after the lock;
   * `leyyo.core.middleware.callback-set` when it already has one (a default may be replaced).
   */
  setCallback(callback: MiddlewareCallback<K, O>): void {
    if (this._owner.isLocked) {
      throw new DeveloperError(
        'leyyo.core.middleware.locked',
        `The callback of @${this.fqn} cannot be set after the lock`,
        {
          middleware: this.fqn,
          hint: 'The handlers are compiled with their middleware at the lock of the start; a callback set later would never run.',
          fix: `Set it at startup, before lifecycle.start() (e.g. where the application imports its packages):\nregistry.get(${this.fqn.split('.').pop() ?? this.fqn}).setCallback((ctx, options) => { ... });`,
        },
      );
    }
    if (this._binding.callback !== undefined && !this._binding.isDefault) {
      throw new DeveloperError(
        'leyyo.core.middleware.callback-set',
        `@${this.fqn} already has a callback`,
        {
          middleware: this.fqn,
          hint: 'A middleware has one callback; only a default one may be replaced, so two places setting it would fight.',
          fix: `Keep one setCallback(...) of @${this.fqn}: remove the second call, or let the package that sets it give a defaultCallback instead.`,
        },
      );
    }
    this._binding.callback = callback;
    this._binding.isDefault = false;
  }

  /**
   * Runs the middleware's logic directly, e.g. a check in an `if`: an enricher writes into the
   * context, a check returns its answer (`true` only when it answered `true`), an interceptor wraps
   * `call`. Never throws on a `false`.
   * @throws {DeveloperError} `leyyo.core.middleware.no-callback` when no callback is set.
   */
  async invoke(
    ctx: HandlerContext,
    options: O,
    call?: () => Promise<unknown>,
    use: MiddlewareUse = DIRECT_USE,
  ): Promise<K extends 'check' ? boolean : unknown> {
    const callback = this._binding.callback;
    if (callback === undefined) {
      throw noCallback(this.fqn);
    }
    switch (this.middlewareKind) {
      case 'enricher':
        await (callback as EnrichCallback<O>)(ctx, options, use);
        return undefined as never;
      case 'check':
        return this._isPassed(await (callback as CheckCallback<O>)(ctx, options, use));
      case 'interceptor':
        return (await (callback as InterceptCallback<O>)(
          ctx,
          options,
          call ?? (() => Promise.resolve(undefined)),
          use,
        )) as never;
    }
  }

  /**
   * Runs a check and turns every answer but `true` into its error; without a promise when the callback answers
   * at once, as most do (common-1892: three promises a check before).
   * @internal
   */
  private _enforce(
    ctx: HandlerContext,
    options: O,
    use?: MiddlewareUse,
  ): Promise<void> | undefined {
    const callback = this._binding.callback;
    if (callback === undefined || this.middlewareKind !== 'check') {
      return this._enforceLate(ctx, options, use);
    }
    const answer: unknown = (callback as CheckCallback<O>)(ctx, options, use ?? DIRECT_USE);
    if (isThenable(answer)) {
      return Promise.resolve(answer).then((late) => {
        this._pass(late);
      });
    }
    this._pass(answer);
    return undefined;
  }

  /** `_enforce` through `invoke`, which refuses a missing callback. */
  private async _enforceLate(ctx: HandlerContext, options: O, use?: MiddlewareUse): Promise<void> {
    this._pass(await this.invoke(ctx, options, undefined, use));
  }

  /** Throws the failure of the check when it did not pass. */
  private _pass(answer: unknown): void {
    if (!this._isPassed(answer)) {
      // Every check has a failure (`defineCheck` requires it); the fallback only satisfies types.
      const Failure = this.failure ?? ForbiddenError;
      throw new Failure({ middleware: this.fqn });
    }
  }

  /** Whether a check passed: with `true` only; an answer that is no boolean is told to the developer. */
  private _isPassed(answer: unknown): boolean {
    if (typeof answer !== 'boolean') {
      // The kind only: the value may be the caller's record or token.
      developerWarnings.warn(
        'leyyo.core.check.answer',
        `The check @${this.fqn} answered ${kindOf(answer)}, not a boolean, so it refuses the call`,
        {
          middleware: this.fqn,
          answer: kindOf(answer),
          hint: 'Only true lets a call pass: a truthy value (a found user, a result object) says nothing about whether the caller may go on.',
          fix: `Answer a boolean from the callback of @${this.fqn}: compare the value (return user !== undefined; return result.allowed === true), and return on every path.`,
        },
      );
    }
    return answer === true;
  }

  /** Replaces the callback in a test, also after the lock. Only for tests. */
  $testSetCallback(callback: MiddlewareCallback<K, O> | undefined): void {
    this._binding.callback = callback;
    this._binding.isDefault = false;
  }
}

/** The options of `@Skip`: the middleware left out. */
export interface SkipOptions {
  readonly middleware: readonly DecoratorFactory<unknown>[];
}

const skipDef = builtin('leyyo.core.Skip', () =>
  registry.define<SkipOptions, 'class' | 'method'>({
    fqn: 'leyyo.core.Skip',
    targets: ['class', 'method'],
    repeat: 'multiple',
  }),
);

/**
 * Leaves middleware of the levels above out of a handler's chain, as `@Public` leaves security
 * (common-1805): on a handler the app's and the class's uses, on a class the app's. A use of its
 * own then sets its value: `@Skip(Timeout) @Timeout(60_000)` for a report. Decided when the chain
 * is planned, never while a call runs. Middleware tagged `security` cannot be skipped
 * (`leyyo.core.middleware.skip-security`, when the chain is planned); only `@Public` opens a route,
 * and it drops the rules that ask for a caller, never one tagged `secures-itself` (a signature of
 * the sender), which stays on the route whatever level it was put on.
 */
export const Skip = skipDef.factory((...middleware: DecoratorFactory<unknown>[]) =>
  skipDef.decorate({ middleware }),
);

/**
 * The `@Skip` definition, for the planner.
 * @internal
 */
export const SKIP_DEF = skipDef;

/** The use of a middleware run directly (`invoke` in an `if`), outside a planned chain. */
const DIRECT_USE: MiddlewareUse = { level: 'method', target: { cls: Object, member: '' } };

/** Whether a check answers later: a promise, also one of another realm or a query that is a thenable. */
function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { readonly then?: unknown }).then === 'function'
  );
}

function noCallback(fqn: string): DeveloperError {
  return new DeveloperError(
    'leyyo.core.middleware.no-callback',
    `@${fqn} has no callback; set it with registry.get(...).setCallback(...)`,
    {
      middleware: fqn,
      hint: 'A middleware is defined first and gets its callback separately, so the package that defines it may leave the work to the application; this one never got one.',
      fix: `Set the callback once at startup, before the calls start:\nregistry.get(${fqn.split('.').pop() ?? fqn}).setCallback((ctx, options) => { ... });\nor import the package that sets it.`,
    },
  );
}

/**
 * Fails when a middleware has no callback.
 * @internal
 */
export function requireCallback(def: MiddlewareDef<unknown, MiddlewareKind>): void {
  if (!def.hasCallback) {
    throw noCallback(def.fqn);
  }
}

function define<O, K extends MiddlewareKind>(
  spec: MiddlewareSpec<O>,
  kind: K,
  extra: {
    readonly stage?: CheckStage;
    readonly failure?: CheckFailure;
    readonly wraps?: InterceptorScope;
  },
): MiddlewareDef<O, K> {
  const def = registry.$leyyo.defineAs<O, MiddlewareDef<O, K>>(
    {
      fqn: spec.fqn,
      targets: spec.targets ?? ['class', 'method'],
      category: 'middleware',
      contexts: spec.contexts,
      repeat: spec.repeat ?? 'once',
      inherit: spec.inherit ?? (spec.scope === 'nearest' ? 'override' : 'inherit'),
      tags: [...(spec.tags ?? []), kind],
      ...(spec.validate === undefined ? {} : { validate: spec.validate }),
    },
    (owner, decoratorSpec) =>
      new MiddlewareDef<O, K>(owner, decoratorSpec, kind, {
        ...extra,
        ...(spec.after === undefined ? {} : { after: spec.after }),
        ...(spec.scope === undefined ? {} : { scope: spec.scope }),
        ...(spec.callback === undefined
          ? {}
          : { callback: spec.callback as MiddlewareCallback<K, O> }),
        ...(spec.defaultCallback === undefined
          ? {}
          : { defaultCallback: spec.defaultCallback as MiddlewareCallback<K, O> }),
      }),
  );
  stereotypes.$leyyo.mark(def, kind);
  return def;
}

/**
 * Defines an enricher: middleware that writes data into the handler context. It runs before the
 * input pipeline unless `stage` is `input` (common-1429): then after it, before the input checks,
 * so it fetches by the checked input once (`ctx.input.lines.map((l) => l.productId)` in one call,
 * not one per line).
 */
export function defineEnricher<O = undefined>(
  spec: MiddlewareSpec<O> & { readonly stage?: CheckStage },
): MiddlewareDef<O, 'enricher'> {
  return define(spec, 'enricher', { stage: spec.stage ?? 'request' });
}

/**
 * Defines a check: middleware that answers yes or no; every answer but `true` ends the call with
 * `failure`.
 * It runs before the input pipeline unless `stage` is `input`. A check that says who may call gets
 * `tags: ['security']`: a route without a middleware of that tag (and without `@Public`) counts as
 * unsecured, and the server closes it in production and staging.
 */
export function defineCheck<O = undefined>(
  spec: MiddlewareSpec<O> & { readonly failure: CheckFailure; readonly stage?: CheckStage },
): MiddlewareDef<O, 'check'> {
  return define(spec, 'check', { failure: spec.failure, stage: spec.stage ?? 'request' });
}

/**
 * Defines an interceptor: middleware that wraps the handler, or with `wraps: 'call'` the whole
 * call after the enrichers (its checks and its input pipeline too).
 */
export function defineInterceptor<O = undefined>(
  spec: MiddlewareSpec<O> & { readonly wraps?: InterceptorScope },
): MiddlewareDef<O, 'interceptor'> {
  return define(spec, 'interceptor', spec.wraps === undefined ? {} : { wraps: spec.wraps });
}

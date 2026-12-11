import type { DurationLimits, DurationReport } from './duration.ts';
import { durationLimits } from './duration.ts';
import { DeveloperError } from '../errors/base.error.ts';
import type { MiddlewareDef, MiddlewareKind } from './middleware.ts';
import type { HandlerContext } from './context.ts';

/** A class of thrown values: an error class of Leyyo, of a library or a native one. */
export type ThrownClass<E> = abstract new (...args: never[]) => E;

/**
 * Turns an error of a class into the error the call answers with (common-149, like the exception
 * filters of NestJS): e.g. a `UniqueViolationError` of a driver into a `ConflictError` with the
 * field. It returns the error to answer with; returning the error itself keeps it.
 */
export type ErrorMapper<E> = (error: E, ctx: HandlerContext) => unknown;

/** A middleware added for the whole application, with its options. */
export interface AppMiddleware {
  readonly def: MiddlewareDef<unknown, MiddlewareKind>;
  readonly options: unknown;
}

/** Settings of `PipelineSettings.configure`. */
export interface PipelineConfig {
  /** Default time limits of every handler; classes and methods override them with `@Duration`. */
  readonly durationLimits?: DurationLimits;
  /**
   * Called after every handler call with its duration, instead of the default: a log line at the
   * level of the duration's kind (`expected` at `debug`).
   */
  readonly onDuration?: (report: DurationReport) => void;
}

/**
 * Application-wide parts of the handler pipeline: middleware for every handler (each joins only
 * the contexts it lists) and the duration settings. Set at startup, before handlers are compiled.
 */
export class PipelineSettings {
  private readonly _middleware: AppMiddleware[] = [];
  private _durationLimits: DurationLimits = {};
  private _onDuration: ((report: DurationReport) => void) | undefined;
  private readonly _mappers = new Map<ThrownClass<unknown>, ErrorMapper<unknown>>();

  /**
   * Adds a middleware for every handler of the contexts it lists, e.g.
   * `pipeline.use(registry.get(Authenticate))` (`@Authenticate` of `@leyyo/security`). App middleware runs before class and method ones.
   * Only middleware meant for every call may be added here (authentication, the caller's
   * language, rate limits, timeouts); one tagged `ROUTE_ONLY_TAG` (a redirect, a download, a
   * webhook's connection) is refused at once, at startup (common-1752). There is no app-wide
   * `@Public`: security is for the whole application, `@Public()` opens the routes meant to be open.
   * @throws {DeveloperError} `leyyo.core.middleware.route-only` for a route-only middleware.
   */
  use<O>(
    def: MiddlewareDef<O, MiddlewareKind>,
    ...args: undefined extends O ? [options?: O] : [options: O]
  ): this {
    if (def.isRouteOnly) {
      const name = def.fqn.split('.').pop() ?? def.fqn;
      throw new DeveloperError(
        'leyyo.core.middleware.route-only',
        `@${def.fqn} belongs on a route or a controller, not on the whole application`,
        {
          middleware: def.fqn,
          hint: 'Its definition says it is route-only (the tag route-only, or targets without class): its options belong to one route, so on every handler of the application it would be wrong.',
          fix: `Remove pipeline.use(...) of @${def.fqn} and put @${name}(...) on the routes or controllers that need it.`,
        },
      );
    }
    this._middleware.push({
      def: def as MiddlewareDef<unknown, MiddlewareKind>,
      options: def.resolveOptions(args[0]),
    });
    return this;
  }

  /**
   * Maps the errors of a class (and its subclasses) that end a handler call, in every context,
   * before the answer is made: the mapper of the nearest class of the thrown value wins. A second
   * mapper of one class replaces the first. It sees every error of the call: a failed check, the
   * input pipeline's `ValidationError`, the handler's, a failing `complete` of a call-scoped
   * instance, the error of a stream's item.
   */
  mapError<E>(cls: ThrownClass<E>, mapper: ErrorMapper<E>): this {
    this._mappers.set(cls, mapper as ErrorMapper<unknown>);
    return this;
  }

  /**
   * The error to answer with: what the mapper of the nearest class of `thrown` returns, else
   * `thrown`. A mapper that throws leaves `thrown` as it was; its failure goes to `onFailure`.
   */
  mapErrorOf(thrown: unknown, ctx: HandlerContext, onFailure: (failure: unknown) => void): unknown {
    if (this._mappers.size === 0 || typeof thrown !== 'object' || thrown === null) {
      return thrown;
    }
    for (
      let cls: unknown = thrown.constructor;
      typeof cls === 'function' && cls !== Function.prototype;
      cls = Object.getPrototypeOf(cls)
    ) {
      const mapper = this._mappers.get(cls as ThrownClass<unknown>);
      if (mapper !== undefined) {
        try {
          return mapper(thrown, ctx);
        } catch (e) {
          onFailure(e);
          return thrown;
        }
      }
    }
    return thrown;
  }

  /** Sets the duration defaults and the duration hook. */
  configure(config: PipelineConfig): this {
    if (config.durationLimits !== undefined) {
      durationLimits.validate(config.durationLimits);
      this._durationLimits = config.durationLimits;
    }
    if (config.onDuration !== undefined) {
      this._onDuration = config.onDuration;
    }
    return this;
  }

  /** The application-wide middleware, in the order they were added. */
  get middleware(): readonly AppMiddleware[] {
    return this._middleware;
  }

  /** The default time limits. */
  get durationLimits(): DurationLimits {
    return this._durationLimits;
  }

  /** The duration hook, if any. */
  get onDuration(): ((report: DurationReport) => void) | undefined {
    return this._onDuration;
  }

  /** Forgets every setting. Only for tests. */
  $testReset(): void {
    this._middleware.length = 0;
    this._durationLimits = {};
    this._onDuration = undefined;
    this._mappers.clear();
  }
}

const PIPELINE_KEY = Symbol.for('leyyo.core.pipeline');

/** The application's pipeline settings; kept on globalThis, so a module reloaded in a test finds them again. */
export const pipeline: PipelineSettings = ((
  globalThis as Record<symbol, PipelineSettings | undefined>
)[PIPELINE_KEY] ??= new PipelineSettings());

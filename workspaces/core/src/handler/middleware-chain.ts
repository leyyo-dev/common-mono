import { FIELD_ISSUES, FieldIssueList } from '../pipeline/field-issues.ts';
import { keyLabel } from '../di/container.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { chain, planMiddleware, type PlannedMiddleware } from './compile.ts';
import { HandlerContext } from './context.ts';
import { Timeout } from './duration.ts';
import type { MiddlewareKind } from './middleware.ts';
import { pipeline as globalPipeline, type PipelineSettings } from './pipeline.ts';

/**
 * The middleware of one outgoing call (a method of an `@Remote` client), planned once: the
 * enrichers, checks and interceptors of its context, of the application (`pipeline.use`), of its
 * class and of its method, in the order a handler runs them. The client side has no input
 * pipeline and no answer to shape: the work itself is the call.
 */
export interface MiddlewareChain {
  /** The planned middleware, in running order; empty when nothing runs. */
  readonly middleware: readonly PlannedMiddleware[];
  /**
   * Runs `call` inside the chain: the request enrichers, then around the interceptors that wrap
   * the call the request checks and the input-stage enrichers and checks (with the field issues
   * thrown as one error), then the interceptors of the handler around `call`. `input` is the
   * input of the call (`ctx.input`, `ctx.raw`). Errors are thrown, not turned into a result.
   * Without middleware `call` runs at once, with no context (`undefined`).
   */
  run(
    input: unknown,
    call: (ctx: HandlerContext | undefined) => Promise<unknown>,
  ): Promise<unknown>;
}

/** Plans the middleware chains of outgoing calls (`@Remote` of `@leyyo/http`, http-8). */
export interface MiddlewareChains {
  /**
   * The chain of a method of a class in `context` (`http-client`); `pipeline.use` of the
   * application by default. `@Timeout` is never in it, wherever it was put: the client of the call
   * reads it from the class and the method as its own time limit, and answers with its own error.
   * @throws {DeveloperError} as `compileHandler` plans middleware:
   * `leyyo.core.middleware.wrong-context`, `leyyo.core.middleware.per-too-wide`,
   * `leyyo.core.middleware.skip-security`, `leyyo.core.middleware.invalid`,
   * `leyyo.core.middleware.no-callback`.
   */
  compile(
    cls: AnyClass,
    member: string,
    context: string,
    settings?: PipelineSettings,
  ): MiddlewareChain;
}

class MiddlewareChainImpl implements MiddlewareChain {
  private readonly _enrichers: readonly PlannedMiddleware[];
  private readonly _requestChecks: readonly PlannedMiddleware[];
  private readonly _inputEnrichers: readonly PlannedMiddleware[];
  private readonly _inputChecks: readonly PlannedMiddleware[];
  private readonly _callInterceptors: readonly PlannedMiddleware[];
  private readonly _handlerInterceptors: readonly PlannedMiddleware[];

  constructor(
    private readonly _cls: AnyClass,
    private readonly _member: string,
    private readonly _context: string,
    readonly middleware: readonly PlannedMiddleware[],
  ) {
    const ofKind = (kind: MiddlewareKind, stage?: string): PlannedMiddleware[] =>
      middleware.filter(
        (m) => m.def.middlewareKind === kind && (stage === undefined || m.def.stage === stage),
      );
    this._enrichers = ofKind('enricher', 'request');
    this._requestChecks = ofKind('check', 'request');
    this._inputEnrichers = ofKind('enricher', 'input');
    this._inputChecks = ofKind('check', 'input');
    const interceptors = ofKind('interceptor');
    this._callInterceptors = interceptors.filter((m) => m.def.wraps === 'call');
    this._handlerInterceptors = interceptors.filter((m) => m.def.wraps !== 'call');
  }

  async run(
    input: unknown,
    call: (ctx: HandlerContext | undefined) => Promise<unknown>,
  ): Promise<unknown> {
    if (this.middleware.length === 0) {
      return call(undefined);
    }
    const ctx = new HandlerContext({
      context: this._context,
      host: this._cls,
      member: this._member,
      raw: input,
    });
    ctx.$leyyo.setInput(input);
    for (const m of this._enrichers) {
      await m.def.invoke(ctx, m.options, undefined, m.use);
    }
    return chain(this._callInterceptors, ctx, async (): Promise<unknown> => {
      for (const m of this._requestChecks) {
        await m.def.$leyyo.enforce(ctx, m.options, m.use);
      }
      if (this._inputEnrichers.length > 0 || this._inputChecks.length > 0) {
        const issues = new FieldIssueList();
        ctx.setLocal(FIELD_ISSUES, issues);
        for (const m of this._inputEnrichers) {
          await m.def.invoke(ctx, m.options, undefined, m.use);
        }
        for (const m of this._inputChecks) {
          await m.def.$leyyo.enforce(ctx, m.options, m.use);
        }
        issues.throwIfAny(() => ({}));
      }
      return chain(this._handlerInterceptors, ctx, () => call(ctx))();
    })();
  }
}

class MiddlewareChainsImpl implements MiddlewareChains {
  compile(
    cls: AnyClass,
    member: string,
    context: string,
    settings: PipelineSettings = globalPipeline,
  ): MiddlewareChain {
    const where = `${keyLabel(cls)}.${member}`;
    // The client ends a slow call itself, so a second timer around it would hide its error.
    const timeoutDef: unknown = registry.get(Timeout);
    const planned = planMiddleware(cls, member, context, settings, where);
    return new MiddlewareChainImpl(
      cls,
      member,
      context,
      planned.filter((m) => m.def !== timeoutDef),
    );
  }
}

/** The middleware chains of outgoing calls. */
export const middlewareChains: MiddlewareChains = new MiddlewareChainsImpl();

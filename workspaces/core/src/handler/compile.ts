import { callHandler } from '../asl/call.ctx.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { container as globalContainer, keyLabel, type Container } from '../di/container.ts';
import { parseInput } from '../pipeline/input.ts';
import { transform } from '../pipeline/output.ts';
import { stableTopologicalSort, type OrderConstraint } from '../registry/order.ts';
import { registry, type AnyClass, type DecoratorEntry } from '../registry/registry.ts';
import { cast, toNode } from '../types/cast.ts';
import type { TypeNode } from '../types/node.ts';
import { HandlerContext } from './context.ts';
import {
  Duration,
  durationLimits as durationTool,
  type DurationKind,
  type DurationLimits,
} from './duration.ts';
import { contextOf, endpointOf, VIEW, type IoOptions } from './endpoint.ts';
import { ruleSets, type RuleSet } from '../pipeline/rule-set.ts';
import { MiddlewareDef, requireCallback, type MiddlewareKind } from './middleware.ts';
import { pipeline as globalPipeline, type PipelineSettings } from './pipeline.ts';
import { serialize, toErrorResult, type HandlerResult } from './result.ts';
import { callScope, runInScope } from './scope.ts';
import { logger } from '../log/logger.ts';
import { GROUPS, PERMISSIONS, ROLES } from '../security/security.ts';

/** Options of `compileHandler`. */
export interface CompileOptions {
  /** Where the host instance comes from; the global container by default. */
  readonly container?: Container;
  /** Application-wide middleware and duration settings; the global `pipeline` by default. */
  readonly pipeline?: PipelineSettings;
  /**
   * Runs a call in the active context when one of the handler's context kind is open, instead of
   * a new one: the resolvers of one GraphQL operation share its context (its values, correlation
   * id and memo). Without an open context of that kind, the call opens its own as usual.
   */
  readonly joinScope?: boolean;
}

/** A middleware of a plan with its options. */
export interface PlannedMiddleware {
  readonly def: MiddlewareDef<unknown, MiddlewareKind>;
  readonly options: unknown;
  readonly scope: 'app' | 'class' | 'method';
}

/** The result of a call with its duration. */
export type InvokeResult = HandlerResult & {
  readonly durationMs: number;
  readonly durationKind: DurationKind;
};

/** What `compileHandler` worked out for one endpoint, once, at startup. */
export interface HandlerPlan {
  readonly context: string;
  readonly host: AnyClass;
  readonly member: string;
  /** The endpoint decorators of the method (e.g. its routes), with their options. */
  readonly endpoints: readonly DecoratorEntry[];
  readonly input: TypeNode | undefined;
  readonly output: TypeNode | undefined;
  /** Middleware in running order: enrichers, request checks, input checks, interceptors. */
  readonly middleware: readonly PlannedMiddleware[];
  /** Time limits merged from the app, the class and the method. */
  readonly durationLimits: DurationLimits;
  /**
   * Runs one call: enrichers → request checks → input pipeline → input checks → interceptors
   * around the handler → output cast → response pipes → serialization. Never throws: errors
   * become an error result. `prepare` lets the transport put its own data into the context.
   */
  invoke(raw: unknown, prepare?: (ctx: HandlerContext) => void): Promise<InvokeResult>;
}

type Handler = (input: unknown, ctx: HandlerContext) => unknown;

/**
 * Works out everything about an endpoint once, at startup, so that no reflection happens while
 * requests run: its context (from the host class), its endpoint decorators, its input and output
 * types, its middleware (app → class → method, each in written order, only those of its context)
 * and its time limits.
 * @throws {DeveloperError} `leyyo.core.handler.not-a-method`, `leyyo.core.handler.no-endpoint`,
 * `leyyo.core.handler.no-host`, `leyyo.core.handler.wrong-host`,
 * `leyyo.core.middleware.wrong-context`, `leyyo.core.middleware.no-callback`.
 */
export function compileHandler(
  cls: AnyClass,
  member: string,
  options: CompileOptions = {},
): HandlerPlan {
  const where = `${keyLabel(cls)}.${member}`;
  const method: unknown = (cls.prototype as Record<string, unknown>)[member];
  if (typeof method !== 'function') {
    throw new DeveloperError('leyyo.core.handler.not-a-method', `${where} is not a method`, {
      target: where,
    });
  }
  const { endpoints, input, output } = endpointOf(cls, member);
  if (endpoints.length === 0) {
    throw new DeveloperError(
      'leyyo.core.handler.no-endpoint',
      `${where} has no endpoint decorator (e.g. @Get, @OnEvent)`,
      { target: where },
    );
  }
  const context = contextOf(cls, where);
  const foreign = endpoints.filter((e) => !(e.def.contexts ?? []).includes(context));
  if (foreign.length > 0) {
    throw new DeveloperError(
      'leyyo.core.handler.wrong-host',
      `${foreign.map((e) => `@${e.def.fqn}`).join(', ')} cannot run in a ${context} host: ${where}`,
      { target: where, context, decorators: foreign.map((e) => e.def.fqn) },
    );
  }
  const settings = options.pipeline ?? globalPipeline;
  const middleware = planMiddleware(cls, member, context, settings, where);
  const limits = planLimits(cls, member, settings);
  const inputNode = input === undefined ? undefined : toNode(input.type);
  const outputNode = output === undefined ? undefined : toNode(output.type);
  const groups = input?.groups;
  if (groups !== undefined) {
    ruleSets.resolve('group', input?.groupSet ?? true, where)?.check(groups, where);
  }
  const viewSet = output === undefined ? undefined : resolveViewSet(output, where);
  if (output?.view !== undefined) {
    viewSet?.check([output.view], where);
  }
  const container = options.container ?? globalContainer;
  const ofKind = (kind: MiddlewareKind, stage?: string): PlannedMiddleware[] =>
    middleware.filter(
      (m) => m.def.middlewareKind === kind && (stage === undefined || m.def.stage === stage),
    );
  const enrichers = ofKind('enricher');
  const requestChecks = ofKind('check', 'request');
  const inputChecks = ofKind('check', 'input');
  const interceptors = ofKind('interceptor');

  const run = async (ctx: HandlerContext): Promise<HandlerResult> => {
    for (const m of enrichers) {
      await m.def.invoke(ctx, m.options);
    }
    for (const m of requestChecks) {
      await m.def.$leyyo.enforce(ctx, m.options);
    }
    ctx.$leyyo.setInput(
      inputNode === undefined
        ? ctx.raw
        : parseInput(ctx.raw, inputNode, groups === undefined ? {} : { groups }),
    );
    for (const m of inputChecks) {
      await m.def.$leyyo.enforce(ctx, m.options);
    }
    const instance = container.get(cls) as Record<string, unknown>;
    const handler = instance[member] as Handler;
    const call = interceptors.reduceRight<() => Promise<unknown>>(
      (next, m) => () => m.def.invoke(ctx, m.options, next),
      () => Promise.resolve().then(() => handler.call(instance, ctx.input, ctx)),
    );
    const result = await call();
    const shaped = outputNode === undefined ? result : shapeOutput(result, outputNode, where);
    const view = ctx.find(VIEW) ?? output?.view;
    if (view !== undefined) {
      viewSet?.check([view], where);
    }
    const viewOptions = {
      ...(view === undefined ? {} : { view }),
      ...(viewSet === undefined ? {} : { viewSet }),
      caller: {
        permissions: ctx.find(PERMISSIONS),
        roles: ctx.find(ROLES),
        groups: ctx.find(GROUPS),
      },
    };
    return { ok: true, body: serialize(transform(shaped, 'response', viewOptions)) };
  };

  return {
    context,
    host: cls,
    member,
    endpoints,
    input: inputNode,
    output: outputNode,
    middleware,
    durationLimits: limits,
    invoke(raw, prepare) {
      // With a call scope (async local storage), the whole call runs in its own context, or in
      // the open one of its kind with `joinScope`.
      const scope = callScope();
      const isJoining =
        options.joinScope === true && scope?.isActive === true && scope.kind === context;
      const inScope = <R>(fn: () => R): R => (isJoining ? fn() : runInScope(context, fn));
      return inScope(async () => {
        const ctx = new HandlerContext({ context, host: cls, member, raw });
        if (callScope()?.isActive === true) {
          callHandler.set('name', where);
        }
        let result: HandlerResult;
        try {
          prepare?.(ctx);
          result = await run(ctx);
        } catch (e) {
          result = toErrorResult(e, callScope()?.correlationId);
        }
        if (callScope()?.isActive === true) {
          callHandler.setAll(
            result.ok
              ? { isOk: true }
              : { isOk: false, errorType: result.error.name, errorStatus: result.status },
          );
        }
        const durationMs = ctx.elapsedMs;
        const durationKind = durationTool.classify(durationMs, limits);
        const log = logger.named(cls);
        if (!result.ok) {
          // Logged once, here where the call ends; client errors (4xx) only at debug.
          const fields = { context, target: where, status: result.status };
          if (result.status >= 500) {
            log.error('handler failed', result.error, fields);
          } else {
            log.debug('handler refused the call', result.error, fields);
          }
        }
        const report = { context, target: where, durationMs, kind: durationKind, limits };
        if (settings.onDuration === undefined) {
          log.duration('handler finished', durationMs, durationKind, { context, target: where });
        } else {
          settings.onDuration(report);
        }
        return { ...result, durationMs, durationKind };
      });
    },
  };
}

/** Middleware of the handler: app ones of its context, then class and method ones, ordered. */
function planMiddleware(
  cls: AnyClass,
  member: string,
  context: string,
  settings: PipelineSettings,
  where: string,
): PlannedMiddleware[] {
  const scoped = registry
    .decoratorsOf(cls, { category: 'middleware' })
    .filter((e) => e.member === undefined || e.member === member);
  for (const entry of scoped) {
    if (!(entry.def.contexts ?? []).includes(context)) {
      throw new DeveloperError(
        'leyyo.core.middleware.wrong-context',
        `@${entry.def.fqn} does not run in ${context}: ${where}`,
        { middleware: entry.def.fqn, context, target: where },
      );
    }
  }
  // TC39 applies the decorators of one target bottom-up; reversing gives the written order.
  const fromEntries = (entries: DecoratorEntry[], scope: 'class' | 'method'): PlannedMiddleware[] =>
    entries.reverse().map((e) => ({
      def: e.def.root as unknown as MiddlewareDef<unknown, MiddlewareKind>,
      options: e.options,
      scope,
    }));
  // `@Public` (security package) on the method drops the app's and the class's security
  // middleware; on the class, the app's.
  const publicDef = registry.find('leyyo.core.Public');
  const publicAt = publicDef === undefined ? [] : registry.decoratorsOf(cls, { def: publicDef });
  const isPublicMethod = publicAt.some((e) => e.member === member);
  const isPublicClass = publicAt.some((e) => e.member === undefined);
  const keep = (dropSecurity: boolean) => (m: PlannedMiddleware) =>
    !dropSecurity || !m.def.tags.includes('security');
  const list: PlannedMiddleware[] = [
    ...settings.middleware
      .filter((m) => (m.def.contexts ?? []).includes(context))
      .map((m) => ({ ...m, scope: 'app' as const }))
      .filter(keep(isPublicMethod || isPublicClass)),
    ...fromEntries(
      scoped.filter((e) => e.member === undefined),
      'class',
    ).filter(keep(isPublicMethod)),
    ...fromEntries(
      scoped.filter((e) => e.member === member),
      'method',
    ),
  ];
  for (const m of list) {
    if (!(m.def instanceof MiddlewareDef)) {
      throw new DeveloperError(
        'leyyo.core.middleware.invalid',
        `@${(m.def as { fqn: string }).fqn} is in the middleware category but was not defined with defineEnricher, defineCheck or defineInterceptor`,
        { target: where },
      );
    }
    requireCallback(m.def);
  }
  const constraints: OrderConstraint<PlannedMiddleware>[] = list.flatMap((m) =>
    m.def.after.flatMap((ref) => {
      const before = registry.find(ref);
      return list
        .filter((other) => other.def === before)
        .map((other) => ({ before: other, after: m, source: `@${m.def.fqn} after` }));
    }),
  );
  return stableTopologicalSort(list, constraints);
}

/** Time limits: the app's, then `@Duration` of the class, then of the method. */
function planLimits(cls: AnyClass, member: string, settings: PipelineSettings): DurationLimits {
  const entries = registry.decoratorsOf(cls, { def: registry.get(Duration) });
  const of = (m: string | undefined): DurationLimits | undefined =>
    entries.findLast((e) => e.member === m)?.options as DurationLimits | undefined;
  return durationTool.merge(settings.durationLimits, of(undefined), of(member));
}

/**
 * The view set of an output: the given one, the default when a view is named, else the default
 * if there is one (so a view picked at run time can be checked), else none.
 */
function resolveViewSet(output: IoOptions, where: string): RuleSet | undefined {
  if (output.viewSet !== undefined || output.view !== undefined) {
    return ruleSets.resolve('view', output.viewSet ?? true, where);
  }
  try {
    return ruleSets.resolve('view', true, where);
  } catch {
    return undefined;
  }
}

/** Casts the result to the declared output type; a mismatch is a bug of the handler (500). */
function shapeOutput(result: unknown, node: TypeNode, where: string): unknown {
  try {
    return cast(result, node);
  } catch (e) {
    throw DeveloperError.from(e, `${where} returned a value that does not match its @Output`, {
      $code: 'leyyo.core.handler.invalid-output',
      // The wrapped TypeCheckError is a 422; a wrong output is the server's fault.
      $status: 500,
    });
  }
}

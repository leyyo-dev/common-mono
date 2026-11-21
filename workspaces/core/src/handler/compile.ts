import { callHandler } from '../asl/call.ctx.ts';
import { tracing, type TraceSpan } from '../asl/tracing.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { CALL_INSTANCES, CallInstances } from '../di/call-instances.ts';
import { container as globalContainer, keyLabel, type Container } from '../di/container.ts';
import { parseInput } from '../pipeline/input.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { transform } from '../pipeline/output.ts';
import { stableTopologicalSort, type OrderConstraint } from '../registry/order.ts';
import { registry, type AnyClass, type DecoratorEntry } from '../registry/registry.ts';
import { cast, toNode } from '../types/cast.ts';
import { TypeCheckError } from '../types/type-check.error.ts';
import type { TypeNode } from '../types/node.ts';
import { HandlerContext } from './context.ts';
import { Duration, durationLimits, type DurationKind, type DurationLimits } from './duration.ts';
import { contextOf, endpointOf, VIEW, type IoOptions } from './endpoint.ts';
import { ruleSets, type RuleSet } from '../pipeline/rule-set.ts';
import { MiddlewareDef, requireCallback, type MiddlewareKind } from './middleware.ts';
import { pipeline as globalPipeline, type PipelineSettings } from './pipeline.ts';
import { serialize, toErrorResult, type HandlerResult } from './result.ts';
import { callScope, runInScope } from './scope.ts';
import { logger, type Logger } from '../log/logger.ts';
import { GROUPS, PERMISSIONS, ROLES } from '../auth/auth.ts';
import { StreamStoppedError } from './stream-stopped.error.ts';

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
  /**
   * The transport ends the call's call-scoped instances itself: it calls `release()` of the result
   * once the answer is sent (or the stream read). Without it a call releases them when it ends.
   */
  readonly deferRelease?: boolean;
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
  /**
   * With `deferRelease`: runs `release` of the call's call-scoped instances; the transport calls
   * it once the answer is sent or the stream read. Never throws; failures are logged.
   */
  readonly release?: () => Promise<void>;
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
      hint: 'A handler is a method of its host class; the member given to compileHandler is missing or not a function.',
      fix: `Pass the name of a method of ${keyLabel(cls)} (check the spelling), or make ${member} a method instead of a field or an arrow function.`,
    });
  }
  const { endpoints, input, output } = endpointOf(cls, member);
  if (endpoints.length === 0) {
    throw new DeveloperError(
      'leyyo.core.handler.no-endpoint',
      `${where} has no endpoint decorator (e.g. @Get, @OnEvent)`,
      {
        target: where,
        hint: 'The endpoint decorator says how a handler is reached (route, event, ...); without one nothing calls it.',
        fix: `Put an endpoint decorator of the host's transport on ${where}, e.g. @Get('/orders/:orderId') in a @Controller, or don't compile it as a handler.`,
      },
    );
  }
  const context = contextOf(cls, where);
  const foreign = endpoints.filter((e) => !(e.def.contexts ?? []).includes(context));
  if (foreign.length > 0) {
    throw new DeveloperError(
      'leyyo.core.handler.wrong-host',
      `${foreign.map((e) => `@${e.def.fqn}`).join(', ')} cannot run in a ${context} host: ${where}`,
      {
        target: where,
        context,
        decorators: foreign.map((e) => e.def.fqn),
        hint: 'An endpoint decorator belongs to one transport; its host class decides the context its handlers run in.',
        fix: `Use an endpoint decorator of the ${context} context on ${where}, or move the method into a host class of the transport its decorator belongs to.`,
      },
    );
  }
  const settings = options.pipeline ?? globalPipeline;
  const middleware = planMiddleware(cls, member, context, settings, where);
  const limits = planLimits(cls, member, settings);
  // Without @Input / @Output the types come from the handler's signature in types.json (leyyo
  // gen), read at the first call, so a plain interface can be the input of a handler.
  // The record of a contract's method serves the controller that extends it.
  const fromRecord = (part: 'input' | 'output'): TypeNode | undefined => {
    const expression = typeRecords.signatureOf(cls, member)?.[part];
    return expression === undefined ? undefined : toNode(expression);
  };
  let inputCache: TypeNode | null | undefined = input === undefined ? null : toNode(input.type);
  let outputCache: TypeNode | null | undefined = output === undefined ? null : toNode(output.type);
  const inputNodeOf = (): TypeNode | undefined =>
    inputCache === null ? (inputCache = fromRecord('input')) : inputCache;
  const outputNodeOf = (): TypeNode | undefined =>
    outputCache === null ? (outputCache = fromRecord('output')) : outputCache;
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
    const inputNode = inputNodeOf();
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
    const outputNode = outputNodeOf();
    const toBody = (value: unknown): unknown =>
      serialize(
        transform(
          outputNode === undefined
            ? value
            : shapeOutput(
                value,
                outputNode,
                where,
                output === undefined ? 'signature' : 'decorator',
              ),
          'response',
          viewOptions,
        ),
      );
    // A stream's items go through the pipeline one by one; `@Output` is the type of an item.
    if (isAsyncIterable(result)) {
      return { ok: true, body: undefined, stream: mapItems(result, toBody) };
    }
    return { ok: true, body: toBody(result) };
  };

  // One logger per handler: it reads the class's name when it writes, so it is made once.
  const log = logger.named(cls);
  return {
    context,
    host: cls,
    member,
    endpoints,
    get input(): TypeNode | undefined {
      return inputNodeOf();
    },
    get output(): TypeNode | undefined {
      return outputNodeOf();
    },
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
        const scope = callScope();
        // A call owns the call-scoped instances of its context unless the context has them already:
        // a transport that opened the context itself (a message, an operation) and joins it here
        // gets them per call; the resolvers of one GraphQL operation share the operation's.
        const calls =
          scope?.isActive === true && (!isJoining || scope.find(CALL_INSTANCES) === undefined)
            ? new CallInstances()
            : undefined;
        if (scope?.isActive === true) {
          callHandler.set('name', where);
          if (calls !== undefined) {
            scope.set(CALL_INSTANCES, calls);
          }
        }
        let result: HandlerResult;
        let span: TraceSpan | undefined;
        try {
          prepare?.(ctx);
          // After `prepare`, which reads the caller's trace context from the headers.
          span = tracing.start(where);
          result = await (span === undefined ? run(ctx) : span.within(() => run(ctx)));
        } catch (e) {
          result = toErrorResult(e, callScope()?.correlationId);
        }
        /** `complete` or `fail` of the call-scoped instances; a failing `complete` fails the call. */
        const settle = async (ended: HandlerResult): Promise<HandlerResult> => {
          if (calls === undefined || calls.size === 0) {
            return ended;
          }
          if (ended.ok) {
            try {
              await calls.complete();
              return ended;
            } catch (e) {
              return toErrorResult(e, callScope()?.correlationId);
            }
          }
          for (const failure of await calls.fail(ended.error)) {
            log.error('call-scoped fail failed', BaseError.cast(failure), { target: where });
          }
          return ended;
        };
        /** `release` of the call-scoped instances, every one; failures are logged. */
        const release = async (): Promise<void> => {
          for (const failure of (await calls?.release()) ?? []) {
            log.error('call-scoped release failed', BaseError.cast(failure), { target: where });
          }
        };
        const deferred = options.deferRelease === true ? { release } : {};
        /** Writes the outcome, logs a failure once and reports the duration. */
        const finish = (
          ended: HandlerResult,
          isStopped = false,
        ): { durationMs: number; durationKind: DurationKind } => {
          if (callScope()?.isActive === true) {
            callHandler.setAll(
              ended.ok
                ? { isOk: true }
                : { isOk: false, errorType: ended.error.name, errorStatus: ended.status },
            );
          }
          tracing.end(span, ended.ok ? undefined : ended.error);
          const durationMs = ctx.elapsedMs;
          const durationKind = durationLimits.classify(durationMs, limits);
          if (!ended.ok) {
            // Logged once, here where the call ends; client errors (4xx) and a reader that went
            // away (no fault of the service) only at debug.
            const fields = { context, target: where, status: ended.status };
            if (ended.status >= 500 && !isStopped) {
              log.error('handler failed', ended.error, fields);
            } else {
              log.debug('handler refused the call', ended.error, fields);
            }
          }
          const report = { context, target: where, durationMs, kind: durationKind, limits };
          if (settings.onDuration === undefined) {
            log.duration('handler finished', durationMs, durationKind, { context, target: where });
          } else {
            // A failing report never fails the call nor skips the release.
            try {
              settings.onDuration(report);
            } catch (e) {
              log.error('onDuration failed', e, { context, target: where });
            }
          }
          return { durationMs, durationKind };
        };
        if (result.ok && result.stream !== undefined) {
          // The call ends with its stream: the outcome, the log and the duration come then, in
          // the call's context, which the stream keeps while the transport reads it.
          const bind = <A extends unknown[], R>(fn: (...args: A) => R): ((...args: A) => R) =>
            scope?.bind?.(fn) ?? fn;
          const stream = followStream(result.stream, bind, log, async (error, isStopped) => {
            // A reader that stopped early got part of the stream: the call never completes then.
            const ended = await settle(
              isStopped
                ? toErrorResult(new StreamStoppedError(), callScope()?.correlationId)
                : error === undefined
                  ? { ok: true, body: undefined }
                  : toErrorResult(error, callScope()?.correlationId),
            );
            finish(ended, isStopped);
            if (options.deferRelease !== true) {
              await release();
            }
            // A failing `complete` ends the stream with its error, as its last item.
            if (!isStopped && error === undefined && !ended.ok) {
              throw ended.error;
            }
          });
          return {
            ...result,
            stream,
            durationMs: ctx.elapsedMs,
            durationKind: 'expected' as DurationKind,
            ...deferred,
          };
        }
        const ended = await settle(result);
        const outcome = { ...ended, ...finish(ended) };
        if (options.deferRelease !== true) {
          await release();
        }
        return { ...outcome, ...deferred };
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
        {
          middleware: entry.def.fqn,
          context,
          target: where,
          contexts: entry.def.contexts ?? [],
          hint: 'A middleware runs only in the contexts it was defined for; on a handler of another context it would never run.',
          fix: `Remove @${entry.def.fqn} from ${where}, or use a middleware of the ${context} context (or add '${context}' to the contexts of its define... call).`,
        },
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
  // A decorator tagged `opens-security` (`@Public` of a security package) on the method drops the
  // app's and the class's security middleware; on the class, the app's.
  const publicAt = registry.decoratorsOf(cls, { tags: ['opens-security'] });
  const isPublicMethod = publicAt.some((e) => e.member === member);
  const isPublicClass = publicAt.some((e) => e.member === undefined);
  const keep = (shouldDropSecurity: boolean) => (m: PlannedMiddleware) =>
    !shouldDropSecurity || !m.def.tags.includes('security');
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
        {
          target: where,
          hint: 'The pipeline runs only middleware definitions (MiddlewareDef), which know their kind, stage and callback.',
          fix: `Define @${(m.def as { fqn: string }).fqn} with defineEnricher, defineCheck or defineInterceptor instead of registry.define(...) with category 'middleware'.`,
        },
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
  return durationLimits.merge(settings.durationLimits, of(undefined), of(member));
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

/**
 * Where the output type of a handler came from, in the words of its errors: its `@Output`, or
 * the return type of its signature (types.json, from leyyo gen) when it has no `@Output`.
 */
const OUTPUT_SOURCES = {
  decorator: { name: 'its @Output', type: 'its @Output type' },
  signature: { name: 'its return type', type: 'the return type of its signature (types.json)' },
} as const;

/** Casts the result to the declared output type; a mismatch is a bug of the handler (500). */
function shapeOutput(
  result: unknown,
  node: TypeNode,
  where: string,
  source: keyof typeof OUTPUT_SOURCES,
): unknown {
  try {
    return cast(result, node, { side: 'output' });
  } catch (e) {
    // Paths and type names only; the values stay in the wrapped error's `sensitive`.
    const mismatches =
      e instanceof TypeCheckError
        ? e.items.map(
            (i) =>
              `${i.path}: expected ${String(i.params['expected'])}, got ${String(i.params['actual'])}`,
          )
        : [];
    const words = OUTPUT_SOURCES[source];
    throw DeveloperError.from(e, `${where} returned a value that does not match ${words.name}`, {
      $code: 'leyyo.core.handler.invalid-output',
      // The wrapped TypeCheckError is a 422; a wrong output is the server's fault.
      $status: 500,
      ...(mismatches.length === 0 ? {} : { mismatches }),
      hint: `The handler's return value is cast to ${words.type}; fields not in it are dropped and a field of another type is refused.`,
      fix:
        mismatches.length === 0
          ? `Make ${where} return a value of ${words.type}, or change the type.`
          : `Fix in what ${where} returns, or in ${words.type}:\n${mismatches.join('\n')}`,
    });
  }
}

/** Whether a handler returned an async iterable (a stream), not a value. */
function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { [Symbol.asyncIterator]?: unknown })[Symbol.asyncIterator] === 'function'
  );
}

/**
 * The items of a stream, each one mapped when it is read.
 * @yields {unknown} Each item of `source` after `map`.
 */
async function* mapItems(
  source: AsyncIterable<unknown>,
  map: (item: unknown) => unknown,
): AsyncGenerator {
  for await (const item of source) {
    yield map(item);
  }
}

/**
 * How long a reader that stops early waits for the source to stop (`return()` of its iterator):
 * a source busy in an `await` that ignores the abort signal never answers, and the clean-up of
 * the subscription (the call's end, its release) would wait with it.
 */
const STREAM_RETURN_GRACE_MS = 1000;

/**
 * The stream a transport reads: every step runs in the call's context; the end (the last item,
 * an error, or the reader stopping early, with `isStopped`) is reported once to `end`. A failing
 * step ends the stream with the error as a `BaseError`. A reader that stops early waits at most
 * `STREAM_RETURN_GRACE_MS` for the source to stop; a source that takes longer is left to stop on
 * its own (logged once at `warn`), and the stream ends all the same.
 */
function followStream(
  source: AsyncIterable<unknown>,
  bind: <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A) => R,
  log: Logger,
  end: (error: unknown, isStopped: boolean) => void | Promise<void>,
): AsyncIterable<unknown> {
  // Bound now, in the call's context: the reader asks for the iterator later, outside it.
  const inCall = bind(<R>(fn: () => R): R => fn());
  return {
    [Symbol.asyncIterator](): AsyncIterator<unknown> {
      const iterator = inCall(() => source[Symbol.asyncIterator]());
      let isEnded = false;
      const finish = async (error?: unknown, isStopped = false): Promise<void> => {
        if (!isEnded) {
          isEnded = true;
          await end(error, isStopped);
        }
      };
      return {
        next: () =>
          inCall(async (): Promise<IteratorResult<unknown>> => {
            try {
              const step = await iterator.next();
              if (step.done === true) {
                await finish();
              }
              return step;
            } catch (e) {
              await finish(e);
              throw BaseError.cast(e);
            }
          }),
        return: () =>
          inCall(async (): Promise<IteratorResult<unknown>> => {
            // The source stops first (its `finally` runs), whatever the end does, but never for
            // longer than the grace: a source that ignores the abort keeps nothing waiting.
            let failure: unknown;
            const stopping = Promise.resolve(iterator.return?.());
            let timer: ReturnType<typeof setTimeout> | undefined;
            const late = new Promise<'late'>((resolve) => {
              timer = setTimeout(() => {
                resolve('late');
              }, STREAM_RETURN_GRACE_MS);
            });
            try {
              const stopped = await Promise.race([stopping.then(() => 'stopped' as const), late]);
              if (stopped === 'late') {
                // Its failure, when it comes, has no one to go to.
                stopping.catch(() => undefined);
                log.warn('a stream source did not stop in time; the stream ended without it', {
                  graceMs: STREAM_RETURN_GRACE_MS,
                });
              }
            } catch (e) {
              failure = e;
            } finally {
              clearTimeout(timer);
            }
            await finish(undefined, true);
            if (failure !== undefined) {
              throw BaseError.cast(failure);
            }
            return { done: true, value: undefined };
          }),
      };
    },
  };
}

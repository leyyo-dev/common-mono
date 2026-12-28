import { callHandler } from '../asl/call.ctx.ts';
import type { InputWrite } from '../auth/input-write.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { contractNames } from '../types/contract-names.ts';
import { FIELD_ISSUES, FieldIssueList } from '../pipeline/field-issues.ts';
import { callSignal } from '../asl/call-signal.ts';
import { tracing, type TraceSpan } from '../asl/tracing.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { kindTool } from '../errors/kind.ts';
import { CALL_INSTANCES, CallInstances } from '../di/call-instances.ts';
import { container as globalContainer, keyLabel, type Container } from '../di/container.ts';
import { inputWriteMarks, jsonInput, parseInput } from '../pipeline/input.ts';
import { isDto, shapeOfValue } from '../pipeline/rules.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { NO_PLAN, outputPlan } from '../pipeline/output-plan.ts';
import { transformShared, type ViewOptions } from '../pipeline/output.ts';
import { stableTopologicalSort, type OrderConstraint } from '../registry/order.ts';
import { packageAssets } from '../registry/package-assets.ts';
import { registry, type AnyClass, type DecoratorEntry } from '../registry/registry.ts';
import { cast, toNode } from '../types/cast.ts';
import { TypeCheckError } from '../types/type-check.error.ts';
import { RuleViolationError } from '../pipeline/rule-violation.error.ts';
import type { TypeNode } from '../types/node.ts';
import { HandlerContext } from './context.ts';
import { Duration, durationLimits, type DurationKind, type DurationLimits } from './duration.ts';
import {
  ANSWERS_RESULT_TAG,
  ANSWERS_STEPS_TAG,
  contextOf,
  endpointOf,
  TYPED_BY_SCHEMA_TAG,
  VIEW,
  type IoOptions,
} from './endpoint.ts';
import { ruleSets, type RuleSet } from '../pipeline/rule-set.ts';
import {
  MiddlewareDef,
  requireCallback,
  SKIP_DEF,
  type MiddlewareKind,
  type MiddlewareUse,
  type SkipOptions,
} from './middleware.ts';
import { pipeline as globalPipeline, type PipelineSettings } from './pipeline.ts';
import { serialize, toErrorResult, type HandlerResult } from './result.ts';
import { callScope, runInScope } from './scope.ts';
import { logger, type Logger } from '../log/logger.ts';
import { errorReportHook } from '../log/error-report-hook.ts';
import {
  fieldGuard,
  GROUPS,
  PERMISSIONS,
  ROLES,
  securityNeeds,
  type AccessCaller,
} from '../auth/auth.ts';
import { StreamStoppedError } from './stream-stopped.error.ts';
import { handlerTypes } from './handler-types.ts';

/**
 * The contexts whose handlers no outside caller reaches: jobs of a queue (`queue`) or of delayed
 * jobs (`delayed`), events of the service's own broker (`event`), scheduled runs (`cron`), commands of a terminal
 * (`cli`), and the client sides (`http-client`, `event-publisher`). They need no security layer,
 * so `leyyo.core.security.none` does not count them; `mqtt`, a message of a device, does count.
 */
const CALLERLESS_CONTEXTS: ReadonlySet<string> = new Set([
  'event',
  'queue',
  'delayed',
  'cron',
  'cli',
  'http-client',
  'event-publisher',
]);
/** Options of `compileHandler`. */
/** Whether the error's class marks a refusal made on purpose (`BaseError.isRefusal`). */
function isRefusal(error: unknown): boolean {
  return error instanceof BaseError && (error.constructor as typeof BaseError).isRefusal === true;
}

/**
 *
 */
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
  /**
   * The transport types this handler's input and output by a schema of its own, as
   * `typedBySchema` of `defineEndpoint` says for every handler of an endpoint decorator: for a
   * transport whose endpoint decorator serves both schema-first and code-first handlers, decided
   * per handler (a resolver of a field of the SDL).
   */
  readonly typedBySchema?: boolean;
  /**
   * The handler takes a stream: the transport passes an async iterable (a gRPC client or bidi
   * stream) as the raw input, and the input pipeline checks and converts its items one by one, as
   * they are read, instead of the whole value; `@Input` (or the recorded input, a recorded
   * `AsyncIterable<T>` read as `T`) is the type of an item, like `@Output` is for a returned stream. An item that fails ends the stream with the
   * error a unary input would get (a `ValidationError`). Explicit, so a handler compiled without
   * it still refuses an iterable as its input. A raw input that is not an async iterable fails the
   * call with `leyyo.core.handler.not-a-stream`.
   */
  readonly streamInput?: boolean;
}

/** A middleware of a plan with its options. */
export interface PlannedMiddleware {
  readonly def: MiddlewareDef<unknown, MiddlewareKind>;
  readonly options: unknown;
  readonly scope: 'app' | 'class' | 'method';
  /** What its callback is told of where it was put (common-1805); set by the planner. */
  readonly use?: MiddlewareUse;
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
  /** The type of the input; of each item of it when compiled with `streamInput`. */
  readonly input: TypeNode | undefined;
  /**
   * The other types of the input by media type (`@InputFor`, common-1987): a call whose
   * `ctx.inputMediaType` is one of them is checked with its type instead of `input`. Empty for a
   * handler without `@InputFor`.
   */
  readonly inputFor: ReadonlyMap<string, TypeNode>;
  readonly output: TypeNode | undefined;
  /** Middleware in running order: enrichers, request checks, input checks, interceptors. */
  readonly middleware: readonly PlannedMiddleware[];
  /** Time limits merged from the app, the class and the method. */
  readonly durationLimits: DurationLimits;
  /**
   * Runs one call: enrichers → request checks → input pipeline → input checks → interceptors
   * around the handler → output cast → response pipes → serialization. Never throws: errors
   * become an error result. A call made to only check (`ctx.$leyyo.validateOnly()` in `prepare`)
   * ends after the input checks, with no body. `prepare` lets the transport put its own data into the context.
   * `after` lets it read what the call left in its context (a language a middleware set, a
   * preference it applied): it runs once in the call's context when the call ended, after its
   * outcome is written and before `invoke` answers (of a streamed answer: before the stream is
   * read), so the transport need not enter the context again for it. What it throws is logged,
   * never thrown.
   */
  invoke(
    raw: unknown,
    prepare?: (ctx: HandlerContext) => void,
    after?: (ctx: HandlerContext) => void,
  ): Promise<InvokeResult>;
  /**
   * Runs only the security of a call, before the transport accepts it (websocket-167): the
   * enrichers of the request stage, then the request checks tagged `security` (`@Authenticate`,
   * the permission rules), in a call context of their own; no input, interceptor, host or
   * handler, and no log line or duration of the handler. A transport that must answer before the
   * call exists (a WebSocket upgrade, refused with 401 instead of accepted and closed) runs it
   * first; the call runs them again when it is made. `undefined` when they pass; the error result
   * otherwise, after the error mappers.
   */
  authorize(
    prepare?: (ctx: HandlerContext) => void,
  ): Promise<Extract<HandlerResult, { ok: false }> | undefined>;
  /**
   * Does now what the first call would do: turns the input and output types read from
   * `types.json` into type nodes and makes the host instance when it is a singleton (a call-scoped
   * or transient host is made per call). A transport calls it after it started taking work, so the
   * first call finds them made (server-537).
   * @throws {Error} what the first call would throw: a host that cannot be made, a type that does
   * not resolve.
   */
  warm(): void;
}

type Handler = (input: unknown, ctx: HandlerContext) => unknown;

/** A type the input pipeline checks an input with, and its validation groups. */
interface InputType {
  readonly node: TypeNode;
  readonly groups?: readonly string[];
}

/**
 * Works out everything about an endpoint once, at startup, so that no reflection happens while
 * requests run: its context (from the host class), its endpoint decorators, its input and output
 * types, its middleware (app → class → method, each in written order, only those of its context)
 * and its time limits.
 * @throws {DeveloperError} `leyyo.core.handler.not-a-method`, `leyyo.core.handler.no-endpoint`,
 * `leyyo.core.handler.no-host`, `leyyo.core.handler.wrong-host`,
 * `leyyo.core.middleware.wrong-context`, `leyyo.core.middleware.no-callback`; once its
 * container started, `leyyo.core.handler.unknown-type` and `leyyo.core.handler.ambiguous-type` for a
 * type name of its input or output that does not resolve (before, the start checks it).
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
  const {
    endpoints,
    input,
    output,
    inputsFor,
    isRawInput,
    isNoInput: isMarkedNoInput,
    isRawOutput,
  } = endpointOf(cls, member);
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
  // gen), so a plain interface can be the input of a handler; the record is read here, at
  // startup, and its expressions turned into types at the first call. The record of a contract's
  // method serves the controller that extends it.
  const signature =
    input !== undefined && output !== undefined ? undefined : typeRecords.signatureOf(cls, member);
  const isSchemaTyped =
    options.typedBySchema === true ||
    endpoints.some((e) => e.def.tags.includes(TYPED_BY_SCHEMA_TAG));
  const isRecordedNoInput = signature?.input !== undefined && NO_VALUE.has(signature.input);
  if (input === undefined && signature?.input !== undefined) {
    checkNarrowedInput(cls, member, signature.input, where);
  }
  if (isMarkedNoInput) {
    checkNoInput(where, {
      isInputTyped: input !== undefined || (signature?.input !== undefined && !isRecordedNoInput),
      isRawInput,
    });
  }
  // A middleware makes the answer from the result itself (`@Download` writes it as a file).
  const isResultAnswered = middleware.some((m) => m.def.tags.includes(ANSWERS_RESULT_TAG));
  // A middleware answers the steps of a protocol itself, without a body (`@ChunkedUpload`).
  const isStepAnswered = middleware.some((m) => m.def.tags.includes(ANSWERS_STEPS_TAG));
  const io = checkIo({
    where,
    // A handler marked @NoInput takes none, whatever its parameters say.
    takesInput: method.length > 0 && !isMarkedNoInput,
    hasRecord: signature !== undefined,
    isInputKnown: input !== undefined || signature?.input !== undefined || isMarkedNoInput,
    isOutputKnown: output !== undefined || signature?.output !== undefined,
    isRawInput,
    isRawOutput,
    isSchemaTyped,
    isResultAnswered,
  });
  // A recorded `void` input means the handler takes none: nothing is passed or checked. A `void`
  // return type is `undefined`: a value it returns fails the call.
  const isNoInput = isMarkedNoInput || isRecordedNoInput;
  if (inputsFor.size > 0 && (isNoInput || options.streamInput === true)) {
    checkInputFor(where, isNoInput ? 'a recorded void input' : 'streamInput');
  }
  let inputCache: TypeNode | null | undefined = input === undefined ? null : toNode(input.type);
  let outputCache: TypeNode | null | undefined = output === undefined ? null : toNode(output.type);
  const groups = input?.groups;
  if (groups !== undefined) {
    ruleSets.resolve('group', input?.groupSet ?? true, where)?.check(groups, where);
  }
  // The other input types by media type (`@InputFor`, common-1987), each with its own groups.
  const typesFor = new Map<string, InputType>();
  for (const [mediaType, given] of inputsFor) {
    if (given.groups !== undefined) {
      ruleSets.resolve('group', given.groupSet ?? true, where)?.check(given.groups, where);
    }
    typesFor.set(mediaType, {
      node: toNode(given.type),
      ...(given.groups === undefined ? {} : { groups: given.groups }),
    });
  }
  const inputFor: ReadonlyMap<string, TypeNode> = new Map(
    [...typesFor].map(([mediaType, type]) => [mediaType, type.node]),
  );
  const viewSet = output === undefined ? undefined : resolveViewSet(output, where);
  if (output?.view !== undefined) {
    viewSet?.check([output.view], where);
  }
  const container = options.container ?? globalContainer;
  const ofKind = (kind: MiddlewareKind, stage?: string): PlannedMiddleware[] =>
    middleware.filter(
      (m) => m.def.middlewareKind === kind && (stage === undefined || m.def.stage === stage),
    );
  const enrichers = ofKind('enricher', 'request');
  const inputEnrichers = ofKind('enricher', 'input');
  const inputChecks = ofKind('check', 'input');
  // Only a route with input-stage middleware pays for a list of field issues (server-532).
  const hasInputStage = inputEnrichers.length > 0 || inputChecks.length > 0;
  const requestChecks = ofKind('check', 'request');
  const securityChecks = requestChecks.filter((m) => m.def.tags.includes('security'));
  const interceptors = ofKind('interceptor');
  const callInterceptors = interceptors.filter((m) => m.def.wraps === 'call');
  const handlerInterceptors = interceptors.filter((m) => m.def.wraps !== 'call');

  // Whether the debug line about the output pipeline was written; once per handler.
  let isPipelineLogged = false;
  /** The view options of a call in the handler's own view without a field guard; made once. */
  let ownViewOptions: ViewOptions | undefined;

  /**
   * The steps of the handler, made once per handler: methods, not `const` arrows, which the bundle
   * names one by one (`keepNames`: a property dictionary each, about 2 KB a route; server-533).
   */
  const steps = {
    fromRecord(part: 'input' | 'output'): TypeNode | undefined {
      const expression = signature?.[part];
      if (expression === undefined) {
        return undefined;
      }
      const node = toNode(NO_VALUE.has(expression) ? 'undefined' : expression);
      // A streamed input is checked item by item: a record of the whole stream (`AsyncIterable<T>`,
      // as an older `leyyo extract` wrote it) is read as its item `T`.
      return part === 'input' && options.streamInput === true ? streamItemOf(node) : node;
    },
    inputNodeOf(): TypeNode | undefined {
      return inputCache === null ? (inputCache = steps.fromRecord('input')) : inputCache;
    },
    outputNodeOf(): TypeNode | undefined {
      return outputCache === null ? (outputCache = steps.fromRecord('output')) : outputCache;
    },
    /** The type the input of a call is checked with: of its media type's `@InputFor`, else the main. */
    inputTypeOf(ctx: HandlerContext): InputType | undefined {
      if (typesFor.size > 0) {
        const mediaType = ctx.inputMediaType;
        const found = mediaType === undefined ? undefined : typesFor.get(mediaType);
        if (found !== undefined) {
          return found;
        }
      }
      const node = steps.inputNodeOf();
      return node === undefined ? undefined : { node, ...(groups === undefined ? {} : { groups }) };
    },
    /** The input pipeline over one value: the whole input, or an item of a streamed one. */
    parseValue(value: unknown, type: InputType | undefined): unknown {
      if (type === undefined) {
        return value;
      }
      const json = jsonInput.of(value);
      const input = parseInput(value, type.node, {
        ...(type.groups === undefined ? {} : { groups: type.groups }),
        ...(json === undefined ? {} : { json }),
      });
      // The write rules of the input's fields, before a hand-written handler can write them
      // (common-1726); the store that writes the record checks the precise change again.
      const write = inputWriteMarks.of(value);
      if (write !== undefined && fieldGuard.hasHook) {
        authorizeInput(input, write);
      }
      return input;
    },
    // A streamed input: each item goes through the input pipeline when the handler reads it.
    parseStream(raw: unknown): unknown {
      if (!isAsyncIterable(raw)) {
        throw new DeveloperError(
          'leyyo.core.handler.not-a-stream',
          `${where} takes a stream, but its input is not an async iterable`,
          {
            target: where,
            hint: 'A handler compiled with streamInput reads its input item by item; the transport passes the stream of the call (e.g. a gRPC client stream), not a value.',
            fix: `Pass an async iterable to invoke of ${where}, or compile it without streamInput.`,
          },
        );
      }
      const node = steps.inputNodeOf();
      if (node === undefined) {
        return raw;
      }
      const type: InputType = { node, ...(groups === undefined ? {} : { groups }) };
      return mapItems(raw, (item: unknown): unknown => steps.parseValue(item, type));
    },
    /**
     * The body of a value the handler answered: made once per handler, not per call, so the bundle
     * names no new closure on every call (server-532).
     */
    toBody(value: unknown, outputNode: TypeNode | undefined, viewOptions: ViewOptions): unknown {
      // The compiled plan answers a value it can write as it is; the pipeline answers the rest
      // and every mismatch (server-534).
      if (outputNode !== undefined) {
        const planned = outputPlan.body(value, outputNode, viewOptions);
        if (planned !== NO_PLAN) {
          return planned;
        }
        if (!isPipelineLogged) {
          // Which way a handler's answers go, for a measurement or a profile: the plan is silent.
          isPipelineLogged = true;
          logger.named(cls).debug('handler answer took the output pipeline', {
            key: 'leyyo.core.handler.output-pipeline',
            handler: where,
          });
        }
      }
      return serialize(
        // serialize copies again, so what nothing changes is not copied here (server-534).
        transformShared(
          outputNode === undefined
            ? value
            : shapeOutput(
                value,
                outputNode,
                where,
                output === undefined ? 'signature' : 'decorator',
              ),
          viewOptions,
        ),
      );
    },
    /**
     * The checks, the input pipeline and the handler of a call; made once per handler. Interceptors
     * that wrap the call see its errors.
     */
    async runCall(ctx: HandlerContext): Promise<unknown> {
      for (const m of requestChecks) {
        // A check that answered at once costs no turn (common-1892).
        const checking = m.def.$leyyo.enforce(ctx, m.options, m.use);
        if (checking !== undefined) {
          await checking;
        }
      }
      const inputType =
        isNoInput || options.streamInput === true ? undefined : steps.inputTypeOf(ctx);
      ctx.$leyyo.setInput(
        isNoInput
          ? undefined
          : options.streamInput === true
            ? steps.parseStream(ctx.raw)
            : steps.parseValue(ctx.raw, inputType),
      );
      if (hasInputStage) {
        const issues = new FieldIssueList();
        ctx.setLocal(FIELD_ISSUES, issues);
        for (const m of inputEnrichers) {
          await m.def.invoke(ctx, m.options, undefined, m.use);
        }
        for (const m of inputChecks) {
          const checking = m.def.$leyyo.enforce(ctx, m.options, m.use);
          if (checking !== undefined) {
            await checking;
          }
        }
        issues.throwIfAny(() => {
          const node = inputType?.node ?? steps.inputNodeOf();
          return node === undefined ? {} : { type: contractNames.textOf(node) };
        });
      }
      if (ctx.isValidateOnly) {
        // A call that only checks ends here: no host, no interceptor of the handler, no handler.
        return undefined;
      }
      const instance = container.get(cls) as Record<string, unknown>;
      const handler = instance[member] as Handler;
      if (handlerInterceptors.length === 0) {
        // Nothing wraps the handler: it starts at once, without the closures, the promise and the
        // turn of a chain; awaited, not returned, which costs two turns more (common-1892).
        const started = startHandler(handler, instance, ctx);
        ctx.$leyyo.setRunning(started);
        return await started;
      }
      return chain(handlerInterceptors, ctx, () => {
        const running = Promise.resolve().then(() => handler.call(instance, ctx.input, ctx));
        ctx.$leyyo.setRunning(running);
        return running;
      })();
    },
    async run(ctx: HandlerContext): Promise<HandlerResult> {
      for (const m of enrichers) {
        await m.def.invoke(ctx, m.options, undefined, m.use);
      }
      // Without interceptors around the call it runs at once: no closure and no chain a call
      // (server-532).
      const result =
        callInterceptors.length === 0
          ? await steps.runCall(ctx)
          : await chain(callInterceptors, ctx, () => steps.runCall(ctx))();
      if (ctx.isValidateOnly) {
        return { ok: true, body: undefined };
      }
      if (!io.isOutputOpen && result !== undefined) {
        throw unexpectedOutput(where);
      }
      if (result === undefined && isStepAnswered) {
        // A step the middleware answered (headers and a status): no body, nothing to shape.
        return { ok: true, body: undefined };
      }
      const view = ctx.find(VIEW) ?? output?.view;
      if (view !== undefined) {
        viewSet?.check([view], where);
      }
      // The caller only matters to a field guard (`fieldGuard.viewerOf`): without one it is not
      // read, three lookups less per call, and the options of the handler's own view are made once
      // (server-532).
      const viewOptions: ViewOptions = fieldGuard.hasHook
        ? viewOptionsOf(view, viewSet, {
            permissions: ctx.find(PERMISSIONS),
            roles: ctx.find(ROLES),
            groups: ctx.find(GROUPS),
          })
        : view === output?.view
          ? (ownViewOptions ??= viewOptionsOf(view, viewSet, undefined))
          : viewOptionsOf(view, viewSet, undefined);
      const outputNode = steps.outputNodeOf();
      // A stream's items go through the pipeline one by one; `@Output` is the type of an item.
      if (isAsyncIterable(result)) {
        // The bytes of a handler whose middleware answers its result (a file streamed by
        // `@Download`) go out as they are: a chunk of a file has no fields to shape, and a large
        // file would pay the pipeline once per chunk. Other items still take the pipeline.
        return {
          ok: true,
          body: undefined,
          stream: mapItems(result, (item: unknown): unknown =>
            isResultAnswered && item instanceof Uint8Array
              ? item
              : steps.toBody(item, outputNode, viewOptions),
          ),
        };
      }
      return { ok: true, body: steps.toBody(result, outputNode, viewOptions) };
    },
  };
  // A handler that neither it nor its class opens (`@Public`) is one a security layer would
  // guard: the lifecycle's warning about a missing one waits for it (common-1290). A handler no
  // caller reaches (a job, a cron run, an event of the service's own broker) is none, nor one whose
  // middleware checks the caller by itself (`secures-itself`: a webhook's signature, common-1378).
  if (!CALLERLESS_CONTEXTS.has(context)) {
    securityNeeds.note(
      where,
      middleware.some((m) => m.def.tags.includes('secures-itself')) ||
        registry
          .decoratorsOf(cls, { tags: ['opens-security'] })
          .some((e) => e.member === undefined || e.member === member),
    );
  }
  // Every type name of the input and the output (and of the DTO fields inside them) is resolved at
  // the start of the container, not at the first call (common-1746); names only, no plans.
  handlerTypes.note(cls, member, where, container, () => [
    { part: 'input', node: steps.inputNodeOf() },
    ...[...typesFor.values()].map((t) => ({ part: 'input' as const, node: t.node })),
    { part: 'output', node: steps.outputNodeOf() },
  ]);
  // One logger per handler: it reads the class's name when it writes, so it is made once.
  const log = logger.named(cls);
  const shared: HandlerShared = {
    context,
    cls,
    member,
    where,
    options,
    settings,
    limits,
    log,
    steps,
    okFields: Object.freeze({ context, target: where }),
  };
  return {
    context,
    host: cls,
    member,
    endpoints,
    get input(): TypeNode | undefined {
      return steps.inputNodeOf();
    },
    inputFor,
    get output(): TypeNode | undefined {
      return steps.outputNodeOf();
    },
    middleware,
    durationLimits: limits,
    warm() {
      steps.inputNodeOf();
      steps.outputNodeOf();
      if (container.$leyyo.scopeOf(cls) === 'singleton') {
        container.get(cls);
      }
    },
    authorize(prepare) {
      return runInScope(context, async () => {
        const ctx = new HandlerContext({ context, host: cls, member, raw: undefined });
        try {
          prepare?.(ctx);
          for (const m of enrichers) {
            await m.def.invoke(ctx, m.options, undefined, m.use);
          }
          for (const m of securityChecks) {
            await m.def.$leyyo.enforce(ctx, m.options, m.use);
          }
          return undefined;
        } catch (e) {
          const result = toErrorResult(
            settings.mapErrorOf(e, ctx, (failure) => {
              log.error('error mapper failed', BaseError.cast(failure), { target: where });
            }),
            callScope()?.correlationId,
          );
          return result.ok ? undefined : result;
        }
      });
    },
    invoke(raw, prepare, after) {
      // With a call scope (async local storage), the whole call runs in its own context, or in
      // the open one of its kind with `joinScope`.
      const scope = callScope();
      const isJoining =
        options.joinScope === true && scope?.isActive === true && scope.kind === context;
      return isJoining
        ? invokeCall(shared, raw, prepare, after, true)
        : runInScope(context, () => invokeCall(shared, raw, prepare, after, false));
    },
  };
}

/**
 * What a compiled handler gives each of its calls, made once (`compileHandler`): the work of a call
 * lives in module functions and the methods of `HandlerCall`, not in closures made per call, which
 * the bundle names one by one (`keepNames`, about 0.15 µs each, server-532).
 */
interface HandlerShared {
  readonly context: string;
  readonly cls: AnyClass;
  readonly member: string;
  readonly where: string;
  readonly options: CompileOptions;
  readonly settings: PipelineSettings;
  readonly limits: DurationLimits;
  readonly log: Logger;
  /** The steps of the handler; `run` makes the result of a call. */
  readonly steps: { run(ctx: HandlerContext): Promise<HandlerResult> };
  /** The log fields of a call that ended well. */
  readonly okFields: Readonly<Record<string, unknown>>;
}

/** One call of a compiled handler, in its context. */
async function invokeCall(
  shared: HandlerShared,
  raw: unknown,
  prepare: ((ctx: HandlerContext) => void) | undefined,
  after: ((ctx: HandlerContext) => void) | undefined,
  isJoining: boolean,
): Promise<InvokeResult> {
  const { context, cls, member, where, options, log } = shared;
  const ctx = new HandlerContext({ context, host: cls, member, raw });
  const scope = callScope();
  // A call owns the call-scoped instances of its context unless the context has them already:
  // a transport that opened the context itself (a message, an operation) and joins it here
  // gets them per call; the resolvers of one GraphQL operation share the operation's.
  const isScoped = scope?.isActive === true;
  // Those of a call that ended do not count: a WebSocket connection keeps the scope of its connect
  // handler, and every message of it would find them.
  const calls =
    isScoped && (!isJoining || scope.find(CALL_INSTANCES)?.isReleased !== false)
      ? new CallInstances()
      : undefined;
  if (isScoped) {
    callHandler.set('name', where);
    // An outgoing call given no signal stops with this call (http-324).
    // The signal itself is made only when something asks for it (server-562).
    callSignal.setSource(ctx);
    if (calls !== undefined) {
      scope.set(CALL_INSTANCES, calls);
    }
  }
  const call = new HandlerCall(shared, ctx, calls);
  let result: HandlerResult;
  try {
    prepare?.(ctx);
    // After `prepare`, which reads the caller's trace context from the headers.
    call.span = tracing.start(where);
    result = await (call.span === undefined
      ? shared.steps.run(ctx)
      : call.span.within(() => shared.steps.run(ctx)));
  } catch (e) {
    result = call.failWith(e);
  }
  if (result.ok && result.stream !== undefined) {
    const deferred = options.deferRelease === true ? { release: call.release.bind(call) } : {};
    // The call ends with its stream: the outcome, the log and the duration come then, in
    // the call's context, which the stream keeps while the transport reads it.
    const stream = followStream(
      result.stream,
      (fn) => scope?.bind?.(fn) ?? fn,
      log,
      () => {
        ctx.$leyyo.abort(new StreamStoppedError());
      },
      (error, isStopped) => call.endStream(error, isStopped),
    );
    if (after !== undefined) {
      call.after(after);
    }
    return {
      ...result,
      stream,
      durationMs: ctx.elapsedMs,
      durationKind: 'expected' as DurationKind,
      ...deferred,
    };
  }
  // A call without call-scoped instances settles and releases at once, without a promise or a
  // turn each, and its answer is one object (common-1892).
  const settling = call.settle(result);
  const ended = settling instanceof Promise ? await settling : settling;
  const { durationMs, durationKind } = call.finish(ended);
  if (after !== undefined) {
    call.after(after);
  }
  if (options.deferRelease === true) {
    return { ...ended, durationMs, durationKind, release: call.release.bind(call) };
  }
  if (!call.releaseIfEmpty()) {
    await call.release();
  }
  return { ...ended, durationMs, durationKind };
}

/** The steps of one call after its handler ran: settle, log, report and release. */
class HandlerCall {
  /** The trace span of the call, once started. */
  span: TraceSpan | undefined;
  /** What the call threw last, before the error mappers: the error the reporters get. */
  private _thrown: unknown;

  constructor(
    private readonly _shared: HandlerShared,
    private readonly _ctx: HandlerContext,
    private readonly _calls: CallInstances | undefined,
  ) {}

  /** The answer of a failure, after the error mappers of the pipeline (common-149). */
  failWith(thrown: unknown): HandlerResult {
    const { settings, log, where } = this._shared;
    this._thrown = thrown;
    return toErrorResult(
      settings.mapErrorOf(thrown, this._ctx, (failure) => {
        log.error('error mapper failed', BaseError.cast(failure), { target: where });
      }),
      callScope()?.correlationId,
    );
  }

  /**
   * `complete` or `fail` of the call-scoped instances; a failing `complete` fails the call. At
   * once, without a promise, when the call has none.
   */
  settle(ended: HandlerResult): HandlerResult | Promise<HandlerResult> {
    const calls = this._calls;
    if (!ended.ok) {
      this._ctx.$leyyo.abort(ended.error);
    }
    if (calls === undefined || calls.size === 0) {
      return ended;
    }
    return this._settleWith(ended, calls);
  }

  /** `settle` of a call with call-scoped instances. */
  private async _settleWith(ended: HandlerResult, calls: CallInstances): Promise<HandlerResult> {
    const { log, where } = this._shared;
    if (!ended.ok) {
      // An interceptor (a @Timeout) answered while the handler still runs: its instances
      // are failed and released only once it has ended, never under its feet.
      await stopped(this._ctx.$leyyo.running, log, where);
    }
    if (ended.ok) {
      try {
        await calls.complete();
        return ended;
      } catch (e) {
        return this.failWith(e);
      }
    }
    for (const failure of await calls.fail(ended.error)) {
      log.error('call-scoped fail failed', BaseError.cast(failure), { target: where });
    }
    return ended;
  }

  /** The transport's read of what the call left (`after` of `invoke`), still in its context. */
  after(read: (ctx: HandlerContext) => void): void {
    try {
      read(this._ctx);
    } catch (e) {
      const { log, where } = this._shared;
      log.error('after of the call failed', BaseError.cast(e), { target: where });
    }
  }

  /** Ends a call that has no call-scoped instance at once; `false` when `release` must run. */
  releaseIfEmpty(): boolean {
    return this._calls?.endIfEmpty() ?? true;
  }

  /** `release` of the call-scoped instances, every one; failures are logged. */
  async release(): Promise<void> {
    const { log, where } = this._shared;
    for (const failure of (await this._calls?.release()) ?? []) {
      log.error('call-scoped release failed', BaseError.cast(failure), { target: where });
    }
  }

  /** The end of a streamed answer: its outcome, log, duration and release. */
  async endStream(error: unknown, isStopped: boolean): Promise<void> {
    // A reader that stopped early got part of the stream: the call never completes then.
    const ended = await this.settle(
      isStopped
        ? toErrorResult(new StreamStoppedError(), callScope()?.correlationId)
        : error === undefined
          ? { ok: true, body: undefined }
          : this.failWith(error),
    );
    this.finish(ended, isStopped);
    if (this._shared.options.deferRelease !== true) {
      await this.release();
    }
    // A failing `complete` ends the stream with its error, as its last item.
    if (!isStopped && error === undefined && !ended.ok) {
      throw ended.error;
    }
  }

  /** Writes the outcome, logs a failure once and reports the duration. */
  finish(
    result: HandlerResult,
    isStopped = false,
  ): { durationMs: number; durationKind: DurationKind } {
    const { context, where, settings, limits, log } = this._shared;
    const ctx = this._ctx;
    const span = this.span;
    // A failure that follows a caller who went away (an outgoing call canceled with it) is
    // recorded as that leaving, a 4xx, so metrics and traces never count it as a fault of
    // the service (nvl-t549). The answer is not changed; nobody reads it.
    const ended =
      !result.ok && result.status >= 500 && isCallerGone(ctx.signal)
        ? toErrorResult(ctx.signal.reason)
        : result;
    if (callScope()?.isActive === true) {
      if (ended.ok) {
        // One field: no object and no lists of `setAll` (server-532).
        callHandler.set('isOk', true);
      } else {
        callHandler.setAll({
          isOk: false,
          errorType: kindTool.getPublicName(ended.error),
          errorStatus: ended.status,
        });
      }
    }
    if (!result.ok && !ended.ok && !isStopped && errorReportHook.isOn) {
      // Every error that ends the call, whatever threw it (an enricher, a check, an interceptor,
      // the handler, a failing `complete`), inside the call's span so a reporter reads its ids.
      const event = {
        source: 'call' as const,
        error: this._thrown ?? result.error,
        answered: result.error,
        status: ended.status,
        context,
        target: where,
      };
      if (span === undefined) {
        errorReportHook.report(event);
      } else {
        span.within(() => {
          errorReportHook.report(event);
        });
      }
    }
    tracing.end(span, ended.ok ? undefined : ended.error);
    const durationMs = ctx.elapsedMs;
    const durationKind = durationLimits.classify(durationMs, limits);
    if (!ended.ok) {
      // Logged once, here where the call ends; client errors (4xx) and a reader that went
      // away (no fault of the service) only at debug.
      const fields = { context, target: where, status: ended.status };
      if (ended.status >= 500 && !isStopped && !isCallerGone(ctx.signal)) {
        if (isRefusal(ended.error)) {
          // A refusal made on purpose (an open circuit): what made it was logged where it
          // happened, so each call says only which and why, without a stack (server-534).
          log.warn('handler refused the call', {
            ...fields,
            error: kindTool.getPublicName(ended.error),
            reason: (ended.error as Error).message,
          });
        } else {
          log.error('handler failed', ended.error, fields);
        }
      } else if (ended !== result && !result.ok) {
        // After the caller left: the line keeps the failure itself (which outgoing call was
        // canceled, its cause and stack) and names the leaving it is recorded as (nvl-t549).
        log.debug('handler refused the call', result.error, {
          ...fields,
          recordedAs: kindTool.getPublicName(ended.error),
        });
      } else {
        log.debug('handler refused the call', ended.error, fields);
      }
    }
    if (settings.onDuration === undefined) {
      // The status of a failed call is on this line (log-66). The line has the level of its
      // duration kind, also for a call refused by a client error (a 422, a 404): its error is the
      // debug line above, and the access line of a server shows refused calls (the user,
      // 2026-12-23).
      log.duration(
        'handler finished',
        durationMs,
        durationKind,
        // The fields of a call that ended well are the same every time: made once (server-532).
        ended.ok ? this._shared.okFields : { context, target: where, status: ended.status },
      );
    } else {
      // A failing report never fails the call nor skips the release.
      try {
        settings.onDuration({ context, target: where, durationMs, kind: durationKind, limits });
      } catch (e) {
        log.error('onDuration failed', e, { context, target: where });
      }
    }
    return { durationMs, durationKind };
  }
}

/** The view options of an answer; only the parts that are set. */
function viewOptionsOf(
  view: string | undefined,
  viewSet: RuleSet | undefined,
  caller: AccessCaller | undefined,
): ViewOptions {
  return {
    ...(view === undefined ? {} : { view }),
    ...(viewSet === undefined ? {} : { viewSet }),
    ...(caller === undefined ? {} : { caller }),
  };
}

/** Starts a handler; a synchronous throw becomes the rejection of its promise. */
function startHandler(
  handler: Handler,
  instance: Record<string, unknown>,
  ctx: HandlerContext,
): Promise<unknown> {
  try {
    return Promise.resolve(handler.call(instance, ctx.input, ctx));
  } catch (e) {
    return rejectWith(e);
  }
}

/** A promise rejected with what a handler threw, as it was thrown. */
function rejectWith(thrown: unknown): Promise<never> {
  return Promise.resolve().then(() => {
    throw thrown;
  });
}

/** `call` wrapped by the interceptors, the first one outermost. */
export function chain(
  interceptors: readonly PlannedMiddleware[],
  ctx: HandlerContext,
  call: () => Promise<unknown>,
): () => Promise<unknown> {
  return interceptors.reduceRight<() => Promise<unknown>>(
    (next, m) => () => m.def.invoke(ctx, m.options, next, m.use),
    call,
  );
}

/** How wide each `per` reaches, and the widest a use of each level may ask for. */
const PER_WIDTH: Readonly<Record<string, number>> = { endpoint: 0, controller: 1, app: 2 };
const LEVEL_WIDTH: Readonly<Record<PlannedMiddleware['scope'], number>> = {
  method: 0,
  class: 1,
  app: 2,
};

/**
 * Refuses a use whose `per` option reaches wider than the level it was put on (common-1805): a
 * handler asks only `per: 'endpoint'`, a class `controller` or `endpoint`, the app any.
 * @throws {DeveloperError} `leyyo.core.middleware.per-too-wide`.
 */
function checkPer(m: PlannedMiddleware, where: string): void {
  const per =
    typeof m.options === 'object' && m.options !== null
      ? (m.options as { readonly per?: unknown }).per
      : undefined;
  const width = typeof per === 'string' ? PER_WIDTH[per] : undefined;
  if (width !== undefined && width > LEVEL_WIDTH[m.scope]) {
    throw new DeveloperError(
      'leyyo.core.middleware.per-too-wide',
      `@${m.def.fqn} put on the ${m.scope} level cannot count per ${String(per)}: ${where}`,
      {
        middleware: m.def.fqn,
        level: m.scope,
        per,
        target: where,
        hint: 'A use reaches no wider than where it was put: on a handler per endpoint, on a class per controller or endpoint, on the application any.',
        fix: `Put @${m.def.fqn} on the level it counts for (the application with pipeline.use for per: 'app'), or narrow per.`,
      },
    );
  }
}

/**
 * Keeps, of a middleware defined with `scope: 'nearest'`, only the uses of the nearest level that
 * has one: the method's, else the class's, else the app's (common-1752). Other middleware keep
 * every use, so their scopes add up.
 */
function nearestOnly(planned: readonly PlannedMiddleware[]): PlannedMiddleware[] {
  const nearest = new Map<unknown, number>();
  for (const m of planned) {
    if (m.def.scope === 'nearest') {
      nearest.set(m.def, Math.min(nearest.get(m.def) ?? LEVEL_WIDTH.app, LEVEL_WIDTH[m.scope]));
    }
  }
  return nearest.size === 0
    ? [...planned]
    : planned.filter(
        (m) => m.def.scope !== 'nearest' || nearest.get(m.def) === LEVEL_WIDTH[m.scope],
      );
}

/** Middleware of the handler: app ones of its context, then class and method ones, ordered. */
export function planMiddleware(
  cls: AnyClass,
  member: string,
  context: string,
  settings: PipelineSettings,
  where: string,
): PlannedMiddleware[] {
  const ofClass = classMiddlewareOf(cls);
  const scoped = ofClass.middleware.filter((e) => e.member === undefined || e.member === member);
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
  if (
    scoped.length === 0 &&
    ofClass.skips.length === 0 &&
    !settings.middleware.some((m) => (m.def.contexts ?? []).includes(context))
  ) {
    // Nothing to plan, order or skip: most handlers of an application without middleware of its
    // own, and no closures and lists for them (server-533).
    return [];
  }
  const fromEntries = (entries: DecoratorEntry[], scope: 'class' | 'method'): PlannedMiddleware[] =>
    inWrittenOrder(ofClass, entries).map((e) => ({
      def: e.def.root as unknown as MiddlewareDef<unknown, MiddlewareKind>,
      options: e.options,
      scope,
    }));
  // A decorator tagged `opens-security` (`@Public` of a security package) on the method drops the
  // app's and the class's security middleware; on the class, the app's. It drops the rules that
  // ask for a caller, never one tagged `secures-itself` (a signature of the sender, `@Signed`,
  // `@VerifyWebhook`): "no user is needed" is not "anyone may call", so such a rule stays on the
  // route whatever level it was put on (common-t2105). Decided here, when the chain is planned.
  const publicAt = ofClass.opens;
  const isPublicMethod = publicAt.some((e) => e.member === member);
  const isPublicClass = publicAt.some((e) => e.member === undefined);
  const keep = (shouldDropSecurity: boolean) => (m: PlannedMiddleware) =>
    !shouldDropSecurity ||
    !m.def.tags.includes('security') ||
    m.def.tags.includes('secures-itself');
  // `@Skip` drops middleware of the levels above, as `@Public` drops security (common-1805).
  const skipsAt = (isMethod: boolean): Set<unknown> =>
    new Set(
      ofClass.skips
        .filter((e) => (isMethod ? e.member === member : e.member === undefined))
        .flatMap((e) => (e.options as SkipOptions).middleware.map((f) => registry.find(f))),
    );
  const skippedByMethod = skipsAt(true);
  const skippedByClass = skipsAt(false);
  for (const skipped of [...skippedByMethod, ...skippedByClass]) {
    if (skipped instanceof MiddlewareDef && skipped.tags.includes('security')) {
      throw new DeveloperError(
        'leyyo.core.middleware.skip-security',
        `@Skip cannot leave out the security middleware @${skipped.fqn}: ${where}`,
        {
          middleware: skipped.fqn,
          target: where,
          hint: skipped.tags.includes('secures-itself')
            ? `@Skip leaves middleware of the levels above out of a chain, never security. @${skipped.fqn} checks the sender of a call by itself, so nothing takes it off a route below where it was put, not @Public either.`
            : '@Skip leaves middleware of the levels above out of a chain; security is opened only on purpose, by @Public, so a route never loses it by a skip.',
          fix: skipped.tags.includes('secures-itself')
            ? `Remove @${skipped.fqn} from the @Skip of ${where}. For a route without it, move the route to another class that does not carry @${skipped.fqn}, or put @${skipped.fqn} on each route that needs it instead of on the class.`
            : `Remove @${skipped.fqn} from the @Skip of ${where}, or mark the route @Public() when it is meant to be open.`,
        },
      );
    }
  }
  const notIn =
    (skipped: Set<unknown>) =>
    (m: PlannedMiddleware): boolean =>
      !skipped.has(m.def);
  const planned: PlannedMiddleware[] = [
    ...settings.middleware
      .filter((m) => (m.def.contexts ?? []).includes(context))
      .map((m) => ({ ...m, scope: 'app' as const }))
      .filter(keep(isPublicMethod || isPublicClass))
      .filter(notIn(new Set([...skippedByMethod, ...skippedByClass]))),
    ...fromEntries(
      scoped.filter((e) => e.member === undefined),
      'class',
    )
      .filter(keep(isPublicMethod))
      .filter(notIn(skippedByMethod)),
    ...fromEntries(
      scoped.filter((e) => e.member === member),
      'method',
    ),
  ];
  const list: PlannedMiddleware[] = nearestOnly(planned).map((m) => {
    checkPer(m, where);
    return { ...m, use: { level: m.scope, target: { cls, member } } };
  });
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

/** What `planMiddleware` reads of a class for every handler of it. */
interface ClassMiddleware {
  /** `registry.$leyyo.version()` when it was read. */
  readonly version: number;
  /** The middleware entries of the class and its members. */
  readonly middleware: readonly DecoratorEntry[];
  /** The entries tagged `opens-security` (`@Public`). */
  readonly opens: readonly DecoratorEntry[];
  /** The `@Skip` entries. */
  readonly skips: readonly DecoratorEntry[];
  /**
   * The level of each middleware entry in the class chain, the root class 0: the highest that has
   * it. Only the middleware entries, so a class keeps a small map.
   */
  readonly levelOf: ReadonlyMap<DecoratorEntry, number>;
  /** The number of classes in the chain. */
  readonly depth: number;
}

/** The middleware reads of each class, kept while the registry stays (server-533). */
const classMiddleware = new WeakMap<AnyClass, ClassMiddleware>();

/**
 * What `planMiddleware` reads of a class: once per class, not once per handler, while the registry
 * does not change; a controller of five routes read its decorators five times over.
 */
function classMiddlewareOf(cls: AnyClass): ClassMiddleware {
  const version = registry.$leyyo.version();
  const kept = classMiddleware.get(cls);
  if (kept?.version === version) {
    return kept;
  }
  const chain: AnyClass[] = [];
  for (
    let level: unknown = cls;
    typeof level === 'function' && level !== Function.prototype;
    level = Object.getPrototypeOf(level)
  ) {
    chain.unshift(level as AnyClass);
  }
  const middleware = registry.decoratorsOf(cls, { category: 'middleware' });
  // An entry belongs to the highest class whose decorators already have it.
  const levelOf = new Map<DecoratorEntry, number>();
  if (middleware.length > 0) {
    const wanted = new Set(middleware);
    chain.forEach((level, index) => {
      for (const entry of registry.decoratorsOf(level)) {
        if (wanted.has(entry) && !levelOf.has(entry)) {
          levelOf.set(entry, index);
        }
      }
    });
  }
  const read: ClassMiddleware = {
    version,
    middleware,
    opens: registry.decoratorsOf(cls, { tags: ['opens-security'] }),
    skips: registry.decoratorsOf(cls, { def: SKIP_DEF }),
    levelOf,
    depth: chain.length,
  };
  classMiddleware.set(cls, read);
  return read;
}

/**
 * Middleware entries in the order they run (common-148): a parent class's before its subclass's,
 * so the parent's wrap the subclass's; on one class the written ones in their written order
 * (TC39 applies the decorators of one target bottom-up, so they are reversed), then the ones
 * `registry.assign` added, in the order they were assigned.
 */
function inWrittenOrder(
  ofClass: ClassMiddleware,
  entries: readonly DecoratorEntry[],
): DecoratorEntry[] {
  const { levelOf, depth } = ofClass;
  const levels = new Map<number, DecoratorEntry[]>();
  for (const entry of entries) {
    const index = levelOf.get(entry) ?? depth - 1;
    levels.set(index, [...(levels.get(index) ?? []), entry]);
  }
  return [...levels.keys()]
    .sort((a, b) => a - b)
    .flatMap((index) => {
      const own = levels.get(index) ?? [];
      return [
        ...own.filter((e) => e.origin === 'direct').reverse(),
        ...own.filter((e) => e.origin === 'assigned'),
      ];
    });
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
  // No error for the usual case of no default: an exception per handler cost its stack (server-533).
  const found = ruleSets.findDefault('view');
  return found === undefined ? undefined : ruleSets.resolve('view', found, where);
}

/** The recorded types that mean "no value": a `void` parameter or return type. */
const NO_VALUE: ReadonlySet<string> = new Set(['void', 'undefined']);

/** The wrappers of a streamed input whose first type argument is one item. */
const INPUT_STREAMS: ReadonlySet<string> = new Set([
  'AsyncIterable',
  'AsyncIterableIterator',
  'AsyncGenerator',
]);

/** The item `T` of a recorded stream (`AsyncIterable<T>`); any other type as it is. */
function streamItemOf(node: TypeNode): TypeNode {
  const [first] = node.kind === 'ref' && INPUT_STREAMS.has(node.name) ? node.args : [];
  return first ?? node;
}

/** What `compileHandler` knows about the input and the output of a handler. */
interface IoFacts {
  readonly where: string;
  /** The method declares a parameter (`method.length > 0`). */
  readonly takesInput: boolean;
  /** types.json has a signature of the method. */
  readonly hasRecord: boolean;
  readonly isInputKnown: boolean;
  readonly isOutputKnown: boolean;
  readonly isRawInput: boolean;
  readonly isRawOutput: boolean;
  /** The transport types the I/O by a schema of its own (`typedBySchema`): nothing is refused. */
  readonly isSchemaTyped: boolean;
  /** A middleware of the handler makes the answer from its result (`ANSWERS_RESULT_TAG`). */
  readonly isResultAnswered: boolean;
}

/**
 * How the fix of a handler without a recorded signature begins: `Run leyyo extract`, and where the
 * records were looked for when the application has none (common-2236).
 */
function recordsFix(): string {
  if (typeRecords.hasAppFile()) {
    return 'Run leyyo extract';
  }
  const file = packageAssets.source.join(packageAssets.appDir, 'leyyo', 'types.json');
  return `The application has no ${file}: run leyyo extract and build (npm run build copies src/assets to dist/assets), or name the folder with packageAssets.useAppDir(...) before the start when it is elsewhere,`;
}

/**
 * Refuses a handler that would fail open (common-145): one that takes an input nothing checks,
 * or whose result nothing whitelists. A handler with no known output that is not refused (it takes
 * no input, or its recorded signature has no return type, i.e. `void`) may only return
 * `undefined`; `isOutputOpen` says whether it may return anything else.
 * @throws {DeveloperError} `leyyo.core.handler.untyped-input`, `leyyo.core.handler.untyped-output`,
 * `leyyo.core.handler.raw-and-typed`.
 */
function checkIo(facts: IoFacts): { readonly isOutputOpen: boolean } {
  const { where } = facts;
  if ((facts.isRawInput && facts.isInputKnown) || (facts.isRawOutput && facts.isOutputKnown)) {
    const part = facts.isRawInput && facts.isInputKnown ? 'input' : 'output';
    throw new DeveloperError(
      'leyyo.core.handler.raw-and-typed',
      `The ${part} of ${where} is both raw and typed`,
      {
        target: where,
        hint: `@Raw${part === 'input' ? 'Input' : 'Output'} says the ${part} is not checked, while @${part === 'input' ? 'Input' : 'Output'} or the signature in types.json gives it a type; only one can hold.`,
        fix: `Drop @Raw${part === 'input' ? 'Input' : 'Output'} from ${where} to check the ${part} against its type, or drop the type to take it raw.`,
      },
    );
  }
  if (facts.isSchemaTyped) {
    return { isOutputOpen: true };
  }
  if (facts.takesInput && !facts.isInputKnown && !facts.isRawInput) {
    throw new DeveloperError(
      'leyyo.core.handler.untyped-input',
      `The input of ${where} is unknown; nothing would check it`,
      {
        target: where,
        hint: 'A handler gets its input after the input pipeline casts and validates it against its type; without a type it would get the raw request unchecked (no validation, mass assignment).',
        fix: `${recordsFix()} so types.json records the signature of ${where}, or add @Input(SomeDto), or @RawInput() when the raw request is meant (a webhook, a proxy).`,
      },
    );
  }
  if (
    !facts.isOutputKnown &&
    !facts.isRawOutput &&
    !facts.isResultAnswered &&
    !facts.hasRecord &&
    facts.takesInput
  ) {
    throw new DeveloperError(
      'leyyo.core.handler.untyped-output',
      `The output of ${where} is unknown; nothing would whitelist it`,
      {
        target: where,
        hint: 'The result of a handler is cast to its output type, which drops every field the type does not declare; without a type each field of the result would be sent (a passwordHash, an internal id).',
        fix: `${recordsFix()} so types.json records the return type of ${where}, or add @Output(SomeDto), or @RawOutput() when the result is meant to be sent as it is (a proxy).`,
      },
    );
  }
  return { isOutputOpen: facts.isOutputKnown || facts.isRawOutput || facts.isResultAnswered };
}

/**
 * Refuses `@NoInput()` on a handler whose input is given another way.
 * @throws {DeveloperError} `leyyo.core.handler.no-input-conflict`.
 */
/**
 * Warns when a class takes another input than the contract it extends (common-225): TypeScript
 * checks method parameters bivariantly, so `override create(input: NarrowDto)` of an `@HttpApi`
 * contract taking `OrderDto` compiles, and the input pipeline would then check the narrower type
 * the contract's clients do not know. The record of the class (`leyyo extract` writes an override's
 * own) is compared with the nearest parent's.
 */
function checkNarrowedInput(cls: AnyClass, member: string, own: string, where: string): void {
  const parent = Object.getPrototypeOf(cls) as object | null;
  if (parent === null || parent === Function.prototype) {
    return;
  }
  const contract = typeRecords.signatureOf(parent, member)?.input;
  if (contract === undefined || contract === own) {
    return;
  }
  developerWarnings.warn(
    'leyyo.core.handler.input.narrowed',
    `${where} takes ${own}, the method it overrides takes ${contract}`,
    {
      hint: 'TypeScript lets an override take another parameter type; the input pipeline checks the type of the override, so a caller that follows the contract may be refused, or the handler may read fields the contract never sends.',
      fix: `Take the contract's type: drop the parameter type of the override (it inherits ${contract}), or change the contract. When it is on purpose, @Suppress('leyyo.core.handler.input.narrowed', 'why') on the method.`,
    },
    { cls, member },
  );
}

/**
 * Refuses `@InputFor` on a handler whose input has no single value to check by its media type.
 * @throws {DeveloperError} `leyyo.core.handler.input-for-conflict`.
 */
function checkInputFor(where: string, other: string): never {
  throw new DeveloperError(
    'leyyo.core.handler.input-for-conflict',
    `${where} has @InputFor and ${other}`,
    {
      target: where,
      hint: '@InputFor checks the input of a call with another type by its media type; a handler that takes no input, or a stream checked item by item, has no such input.',
      fix: `Drop @InputFor from ${where}, or give it an input it reads in one piece (a parameter with a type, not void, and no streamInput).`,
    },
  );
}

function checkNoInput(
  where: string,
  facts: { readonly isInputTyped: boolean; readonly isRawInput: boolean },
): void {
  if (!facts.isInputTyped && !facts.isRawInput) {
    return;
  }
  const other = facts.isRawInput ? '@RawInput()' : 'an input type (@Input or types.json)';
  throw new DeveloperError(
    'leyyo.core.handler.no-input-conflict',
    `${where} has @NoInput() and ${other}`,
    {
      target: where,
      hint: '@NoInput() says the handler takes no input and gets undefined; a typed or raw input says it takes one. Only one can hold.',
      fix: `Drop @NoInput() from ${where} when it reads its input, or drop ${other} and write the parameter _input: undefined.`,
    },
  );
}

/** A handler with no known output returned a value; it is refused instead of sent (fail closed). */
function unexpectedOutput(where: string): DeveloperError {
  return new DeveloperError(
    'leyyo.core.handler.untyped-output',
    `${where} returned a value, but its output is unknown; nothing would whitelist it`,
    {
      target: where,
      hint: 'A handler with no output type may only return nothing; a value would be sent with every field it has (a passwordHash, an internal id).',
      fix: `Run leyyo extract so types.json records the return type of ${where}, or add @Output(SomeDto), or @RawOutput() when the result is meant to be sent as it is (a proxy).`,
    },
  );
}

/**
 * Checks the write rules of every DTO an input holds: the DTO itself (a class or a shape), or the
 * items of an array, a set, a map or a record. The guard goes into the fields of a DTO itself.
 */
function authorizeInput(input: unknown, write: InputWrite): void {
  if (typeof input !== 'object' || input === null) {
    return;
  }
  if (Array.isArray(input) || input instanceof Set || input instanceof Map) {
    for (const item of input.values()) {
      authorizeInput(item, write);
    }
    return;
  }
  // The class comes from the prototype: a record may have a key of its own named `constructor`.
  const proto = Object.getPrototypeOf(input) as { readonly constructor?: AnyClass } | null;
  const cls = shapeOfValue(input) ?? proto?.constructor;
  if (cls !== undefined && isDto(cls)) {
    fieldGuard.authorizeInput(cls, input, write);
  } else if (cls === undefined || cls === Object) {
    for (const item of Object.values(input)) {
      authorizeInput(item, write);
    }
  }
}

/**
 * Where the output type of a handler came from, in the words of its errors: its `@Output`, or
 * the return type of its signature (types.json, from leyyo extract) when it has no `@Output`.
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
    // A circular output fails the cast deep down; serialize names the cycle instead (common-1717).
    // Walked only when the cast failed, so an answer that fits pays nothing.
    try {
      serialize(result);
    } catch (circle) {
      if (
        circle instanceof DeveloperError &&
        circle.code === 'leyyo.core.handler.circular-output'
      ) {
        throw circle;
      }
    }
    // Paths and type names only; the values stay in the wrapped error's `sensitive`.
    const mismatches =
      e instanceof TypeCheckError
        ? e.items.map((i) =>
            i instanceof RuleViolationError
              ? `${i.path}: breaks ${String(i.params['rule'])}`
              : `${i.path}: expected ${String(i.params['expected'])}, got ${String(i.params['actual'])}${
                  // The reason says why the value failed (`deeper than 64 levels`, `empty`).
                  typeof i.params['reason'] === 'string' ? ` (${i.params['reason']})` : ''
                }`,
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
 * The items of a stream, each one mapped when it is read. A reader that leaves before its first
 * read closes the source too: a generator that never began runs none of its clean-up, and an
 * opened file would stay open.
 */
function mapItems(
  source: AsyncIterable<unknown>,
  map: (item: unknown) => unknown,
): AsyncIterable<unknown> {
  return {
    [Symbol.asyncIterator](): AsyncIterator<unknown> {
      const items = readItems(source, map);
      let isBegun = false;
      return {
        next: () => {
          isBegun = true;
          return items.next();
        },
        return: async () => {
          if (!isBegun) {
            isBegun = true;
            await closeUnread(source);
          }
          return items.return(undefined);
        },
      };
    },
  };
}

/** @yields {unknown} Each item of `source` after `map`. */
async function* readItems(
  source: AsyncIterable<unknown>,
  map: (item: unknown) => unknown,
): AsyncGenerator {
  for await (const item of source) {
    yield map(item);
  }
}

/** Closes a source nobody read: a Node stream is destroyed, any other told by its iterator. */
async function closeUnread(source: AsyncIterable<unknown>): Promise<void> {
  const { destroy } = source as { destroy?: unknown };
  if (typeof destroy === 'function') {
    destroy.call(source);
    return;
  }
  await source[Symbol.asyncIterator]().return?.();
}

/**
 * How long a reader that stops early waits for the source to stop (`return()` of its iterator):
 * a source busy in an `await` that ignores the abort signal never answers, and the clean-up of
 * the subscription (the call's end, its release) would wait with it.
 */
const STREAM_RETURN_GRACE_MS = 1000;

/**
 * Waits for a handler that still runs after its call was answered (a `@Timeout`), at most
 * `STREAM_RETURN_GRACE_MS`; one that takes longer is left to end on its own, logged once at `warn`.
 */
async function stopped(
  running: Promise<unknown> | undefined,
  log: Logger,
  where: string,
): Promise<void> {
  if (running === undefined) {
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => {
      resolve('late');
    }, STREAM_RETURN_GRACE_MS);
  });
  try {
    const ended = await Promise.race([
      running.then(
        () => 'ended' as const,
        () => 'ended' as const,
      ),
      late,
    ]);
    if (ended === 'late') {
      log.warn('a handler did not stop in time; its call-scoped instances were released', {
        target: where,
        graceMs: STREAM_RETURN_GRACE_MS,
      });
    }
  } finally {
    clearTimeout(timer);
  }
}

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
  stop: () => void,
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
            // The call's signal aborts first, so a source waiting on it wakes up.
            stop();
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

/**
 * Whether the call's signal was aborted by a client-side cause (a reader that went away: a 4xx
 * reason) before the handler ended. A failure that follows, such as an outgoing call canceled
 * through `ctx.signal`, is then no fault of the service and is logged at debug (nvl-t549).
 */
function isCallerGone(signal: AbortSignal): boolean {
  if (!signal.aborted || !(signal.reason instanceof BaseError)) {
    return false;
  }
  const status = signal.reason.params['$status'];
  return typeof status === 'number' && status >= 400 && status < 500;
}

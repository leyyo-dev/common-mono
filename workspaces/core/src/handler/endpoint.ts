import type { StereotypeKind } from '../registry/stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import {
  registry,
  type AnyClass,
  type DecoratorDef,
  type DecoratorEntry,
} from '../registry/registry.ts';
import { token } from '../di/token.ts';
import type { RuleSetRef } from '../pipeline/rule-set.ts';
import type { TypeInput } from '../types/cast.ts';

/** Specification of a host decorator (`@Controller`, `@EventHandler`...), for transport packages. */
export interface HostSpec<O> {
  readonly fqn: string;
  /** The one context its endpoints run in, e.g. `http`. */
  readonly context: string;
  /**
   * The role of its classes, defined by the transport package: `controller` (http), `listener`
   * (event), `scheduler` (cron)...; `host` by default.
   */
  readonly stereotype?: StereotypeKind;
  readonly validate?: (options: O) => void;
}

/** Specification of an endpoint decorator (`@Get`, `@OnEvent`...), for transport packages. */
export interface EndpointSpec<O> {
  readonly fqn: string;
  /**
   * The context it runs in, or several when one contract serves both ends (`['http',
   * 'http-client']`); its class must carry a host of one of them.
   */
  readonly context: string | readonly string[];
  /** May be used more than once on a method, e.g. two routes. */
  readonly repeat?: 'once' | 'multiple';
  readonly validate?: (options: O) => void;
  /**
   * The transport types the input and the output of its handlers by a schema of its own (the
   * `.proto` of a proto-first gRPC method, the SDL of a schema-first GraphQL field): it decodes
   * and checks the input and shapes the answer itself. A handler of it without `@Input` /
   * `@Output` (or a record in types.json) is not refused (common-145); it gets the input as the
   * transport gives it, and its result goes back to the transport as it is. `@Input` and
   * `@Output`, when written, still apply. Tagged `typed-by-schema`.
   */
  readonly typedBySchema?: boolean;
}

/** The tag of an endpoint decorator whose transport types its I/O by a schema of its own. */
export const TYPED_BY_SCHEMA_TAG = 'typed-by-schema';

/**
 * The tag of a middleware decorator that turns the handler's result into the answer itself, so
 * the result is never sent as it is (`@Download` of leyyo/server-mono writes it as a file): a
 * handler with it and without `@Output` (or a record in types.json) is not refused as
 * `leyyo.core.handler.untyped-output` and may return a value (common-145). When such a handler
 * returns an async iterable (a file read as it is sent), its `Uint8Array` items (a `Buffer` too)
 * skip the output pipeline and reach the transport as they are; other items take it as usual.
 * A decorator that only sometimes answers (a redirect whose address may be `undefined`) is not
 * tagged, since the result then goes out as usual.
 */
export const ANSWERS_RESULT_TAG = 'answers-result';

/**
 * The tag of a middleware decorator that answers some calls of its handler itself, with headers
 * and a status but no body, and returns `undefined` for them (the steps of a protocol: the
 * `HEAD`, the chunks and the creation of a tus upload of `@ChunkedUpload`). An `undefined` result
 * of a handler with it is not checked against the output type; a value still is, so
 * `@Output(PhotoDto)` types the answer that has one. Unlike `ANSWERS_RESULT_TAG` it opens nothing:
 * a handler without a known output is refused as usual.
 */
export const ANSWERS_STEPS_TAG = 'answers-steps';

/**
 * The tag of a class decorator that marks a stored entity (`@Entity` of leyyo/entity-mono puts it
 * on its definition, server-24). The core knows no entities; the tag lets a transport that does
 * not depend on the entity package tell an entity from a DTO: the HTTP server of
 * leyyo/server-mono warns of a handler that answers an entity (`leyyo.server.route.output.entity`),
 * since every field of the record would go out, internal ones too. Read it with
 * `registry.decoratorsOf(cls, { tags: [ENTITY_TAG] })`.
 */
export const ENTITY_TAG = 'entity';

/**
 * Defines a host decorator: a class that holds endpoints of one context. Host classes are
 * injectable without `@Injectable`.
 */
export function defineHost<O = undefined>(spec: HostSpec<O>): DecoratorDef<O, 'class'> {
  return registry.define<O, 'class'>({
    fqn: spec.fqn,
    targets: ['class'],
    category: 'host',
    contexts: [spec.context],
    stereotype: spec.stereotype ?? 'host',
    ...(spec.validate === undefined ? {} : { validate: spec.validate }),
  });
}

/** Defines an endpoint decorator: a method that runs as a handler in its context. */
export function defineEndpoint<O = undefined>(spec: EndpointSpec<O>): DecoratorDef<O, 'method'> {
  return registry.define<O, 'method'>({
    fqn: spec.fqn,
    targets: ['method'],
    category: 'endpoint',
    contexts: typeof spec.context === 'string' ? [spec.context] : spec.context,
    repeat: spec.repeat ?? 'once',
    ...(spec.typedBySchema === true ? { tags: [TYPED_BY_SCHEMA_TAG] } : {}),
    ...(spec.validate === undefined ? {} : { validate: spec.validate }),
  });
}

/** Options of `@Input`. */
export interface InputOptions {
  /** Validation groups of this input; see `parseInput`. */
  readonly groups?: readonly string[];
  /** The group set the groups belong to: a set, its FQN, the default (`true`, default) or none. */
  readonly groupSet?: RuleSetRef;
}

/** Options of `@Output`. */
export interface OutputOptions {
  /** The view sent when no middleware picks one (`ctx.set(VIEW, ...)`). */
  readonly view?: string;
  /** The view set: a set, its FQN, the default (`true`, default) or none (`false`). */
  readonly viewSet?: RuleSetRef;
}

/** Options of `@Input` and `@Output` as stored. */
export interface IoOptions extends InputOptions, OutputOptions {
  readonly type: TypeInput;
}

/** The view a middleware picked for this call, e.g. `admin` for administrators. */
export const VIEW = token<string>('leyyo.core.View');

const inputDef = builtin('leyyo.core.Input', () =>
  registry.define<IoOptions, 'method'>({
    fqn: 'leyyo.core.Input',
    targets: ['method'],
    tags: ['io'],
  }),
);

const outputDef = builtin('leyyo.core.Output', () =>
  registry.define<IoOptions, 'method'>({
    fqn: 'leyyo.core.Output',
    targets: ['method'],
    tags: ['io'],
  }),
);

/**
 * The type of a handler's input: it goes through the input pipeline (pipes, cast, validators)
 * before the handler gets it. Without it, the handler gets the raw input.
 */
export const Input = inputDef.factory((type: TypeInput, options: InputOptions = {}) =>
  inputDef.decorate({ ...options, type }),
);

/**
 * The type of a handler's result, a whitelist of what is sent; its views and response pipes
 * run before it is serialized.
 */
export const Output = outputDef.factory((type: TypeInput, options: OutputOptions = {}) =>
  outputDef.decorate({ ...options, type }),
);

/** Options of `@InputFor` as stored. */
export interface InputForOptions extends InputOptions {
  /** The media type of the input this type checks: `type/subtype` in lower case. */
  readonly mediaType: string;
  readonly type: TypeInput;
}

/** A media type without parameters: `type/subtype` of RFC 6838's restricted names. */
const MEDIA_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

const inputForDef = builtin('leyyo.core.InputFor', () =>
  registry.define<InputForOptions, 'method'>({
    fqn: 'leyyo.core.InputFor',
    targets: ['method'],
    repeat: 'multiple',
    tags: ['io'],
    validate: (options) => {
      if (typeof options.mediaType !== 'string' || !MEDIA_TYPE.test(options.mediaType)) {
        throw new DeveloperError(
          'leyyo.core.handler.invalid-input-for',
          `@InputFor takes a media type such as 'application/json-patch+json', not '${options.mediaType}'`,
          {
            mediaType: options.mediaType,
            hint: 'The media type of @InputFor is compared with the media type of the input without its parameters (charset, version), in lower case.',
            fix: "Write the type and subtype only, in lower case: @InputFor('application/json-patch+json', JsonPatchDto).",
          },
        );
      }
    },
  }),
);

/**
 * Another type of a handler's input, for the calls whose input comes in `mediaType` (common-1987):
 * `@Input(MergePatchDto) @InputFor('application/json-patch+json', JsonPatchDto)`. The transport
 * names the media type of the call's input (`ctx.inputMediaType`: the `Content-Type` of an HTTP
 * body without its parameters); a call in a media type of an `@InputFor` goes through the whole
 * input pipeline with its type (cast, validators, groups, the write rules, the input checks and
 * enrichers, the interceptors), every other call with the main type (`@Input`, or the recorded
 * one). An array works as such a type (`'velo.PatchOperation[]'`). Repeat it for more media
 * types, one each. A transport that names no media type always takes the main type.
 *
 * The handler tells the types apart by `ctx.inputMediaType` (or by the class of its input). It
 * cannot be combined with `@RawInput()`, `@NoInput()` or a streamed input.
 * @throws {DeveloperError} `leyyo.core.handler.invalid-input-for` for a media type that is not
 * `type/subtype` in lower case; `leyyo.core.handler.repeated-input-for` (when the handler is
 * compiled) for one media type given twice.
 */
export const InputFor = inputForDef.factory(
  (mediaType: string, type: TypeInput, options: InputOptions = {}) =>
    inputForDef.decorate({ ...options, mediaType, type }),
);

const rawInputDef = builtin('leyyo.core.RawInput', () =>
  registry.define({ fqn: 'leyyo.core.RawInput', targets: ['method'], tags: ['io'] }),
);

const noInputDef = builtin('leyyo.core.NoInput', () =>
  registry.define({ fqn: 'leyyo.core.NoInput', targets: ['method'], tags: ['io'] }),
);

const rawOutputDef = builtin('leyyo.core.RawOutput', () =>
  registry.define({ fqn: 'leyyo.core.RawOutput', targets: ['method'], tags: ['io'] }),
);

/**
 * The handler takes the raw input of its transport on purpose (a webhook that checks a signature
 * over the raw body, a proxy): nothing casts or validates it. Without it, a handler that takes an
 * input of no known type (no `@Input`, no signature in types.json) is refused at startup.
 */
export const RawInput = rawInputDef.factory(() => rawInputDef.decorate());

/**
 * The handler takes no input (a probe, a handler that only reads `ctx`): it gets `undefined`,
 * whatever the transport received, and is not refused for a parameter of unknown type. Write the
 * parameter `_input: undefined`. Visible at run time, unlike the type, so it needs no types.json.
 */
export const NoInput = noInputDef.factory(() => noInputDef.decorate());

/**
 * The handler's result is sent as it is on purpose (a proxy that relays an answer): no whitelist
 * drops undeclared fields. Without it, a handler whose result has no known type (no `@Output`, no
 * return type in types.json) is refused at startup, or fails a call that returns a value.
 */
export const RawOutput = rawOutputDef.factory(() => rawOutputDef.decorate());

// An input of another type by media type is still a typed input.
inputForDef.conflicts(rawInputDef, noInputDef);

/** The host entry of a class, if it has one. */
export function hostOf(cls: AnyClass): DecoratorEntry | undefined {
  return registry.decoratorsOf(cls).find((e) => e.kind === 'class' && e.def.category === 'host');
}

/**
 * The endpoint entries of a method, its input and output types.
 * @internal
 */
export function endpointOf(
  cls: AnyClass,
  member: string,
): {
  readonly endpoints: readonly DecoratorEntry[];
  readonly input: IoOptions | undefined;
  readonly output: IoOptions | undefined;
  /** `@InputFor` of the method, by media type, in written order. */
  readonly inputsFor: ReadonlyMap<string, InputForOptions>;
  readonly isRawInput: boolean;
  readonly isNoInput: boolean;
  readonly isRawOutput: boolean;
} {
  const entries = registry.decoratorsOf(cls, { member });
  // One pass over the member's entries, without a closure per question: every handler of a
  // start comes here (server-533). The first `@Input` and `@Output` count, as `find` gave them.
  const endpoints: DecoratorEntry[] = [];
  let input: IoOptions | undefined;
  let output: IoOptions | undefined;
  let hasInput = false;
  let hasOutput = false;
  let isRawInput = false;
  let isNoInput = false;
  let isRawOutput = false;
  for (const entry of entries) {
    const def = entry.def;
    if (def.category === 'endpoint') {
      endpoints.push(entry);
    }
    if (!hasInput && def.isA(inputDef)) {
      hasInput = true;
      input = entry.options as IoOptions | undefined;
    }
    if (!hasOutput && def.isA(outputDef)) {
      hasOutput = true;
      output = entry.options as IoOptions | undefined;
    }
    isRawInput ||= def.isA(rawInputDef);
    isNoInput ||= def.isA(noInputDef);
    isRawOutput ||= def.isA(rawOutputDef);
  }
  return {
    endpoints,
    input,
    output,
    inputsFor: inputsForOf(entries, cls, member),
    isRawInput,
    isNoInput,
    isRawOutput,
  };
}

const NO_INPUTS_FOR: ReadonlyMap<string, InputForOptions> = new Map();

/**
 * The `@InputFor` entries of a method by media type, in written order (TC39 applies the
 * decorators of a member bottom-up).
 * @throws {DeveloperError} `leyyo.core.handler.repeated-input-for` for a media type given twice.
 */
function inputsForOf(
  entries: readonly DecoratorEntry[],
  cls: AnyClass,
  member: string,
): ReadonlyMap<string, InputForOptions> {
  const found = entries.filter((e) => e.def.isA(inputForDef));
  if (found.length === 0) {
    return NO_INPUTS_FOR;
  }
  const out = new Map<string, InputForOptions>();
  for (const entry of found.reverse()) {
    const options = entry.options as InputForOptions;
    if (out.has(options.mediaType)) {
      throw new DeveloperError(
        'leyyo.core.handler.repeated-input-for',
        `${cls.name}.${member} has two @InputFor of ${options.mediaType}`,
        {
          target: `${cls.name}.${member}`,
          mediaType: options.mediaType,
          hint: 'An input in a media type is checked with one type; two of them leave it open which one.',
          fix: `Keep one @InputFor('${options.mediaType}', ...) on ${cls.name}.${member}; a type that takes both shapes is a union.`,
        },
      );
    }
    out.set(options.mediaType, options);
  }
  return out;
}

/**
 * The context a class's endpoints run in.
 * @throws {DeveloperError} `leyyo.core.handler.no-host` when the class has no host decorator.
 */
export function contextOf(cls: AnyClass, where: string): string {
  const host = hostOf(cls);
  const context = host?.def.contexts?.[0];
  if (context === undefined) {
    throw new DeveloperError(
      'leyyo.core.handler.no-host',
      `${where} is not in a host class (e.g. @Controller); endpoints need one`,
      {
        target: where,
        hint: 'The host decorator of the class sets the context (http, event, ...) its endpoints run in.',
        fix: `Put the host decorator of the transport on the class of ${where}, e.g. @Controller() for HTTP endpoints.`,
      },
    );
  }
  return context;
}

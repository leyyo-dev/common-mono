import { routePath } from './route-path.ts';
import type { BaseError } from '@leyyo/core';
import {
  builtin,
  defineEndpoint,
  DeveloperError,
  findByFqn,
  Input,
  InputFor,
  Output,
  registry,
  stereotypes,
  toNode,
  typeRecords,
  type AnyClass,
  type InputForOptions,
  type TypeInput,
  type TypeNode,
} from '@leyyo/core';

/**
 * HTTP methods a route can have. A `HEAD` route answers without a body (RFC 9110 9.3.2); without
 * one the server answers `HEAD` with the `GET` route of the path. An `OPTIONS` route answers
 * `OPTIONS` itself; without one the server answers 204 with `Allow`.
 * @see RFC 9110 9.3
 */
export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';

/** Contexts the contract serves: the server (`http`) and the client (`http-client`). */
export const HTTP_CONTEXTS: readonly string[] = Object.freeze(['http', 'http-client']);

/** Options of a route decorator as stored. */
export interface RouteOptions {
  readonly method: HttpMethod;
  /** Below the base path of the class: `'/:orderId'`; `''` for the base path itself. */
  readonly path: string;
}

function checkPath(path: string, decorator: string): void {
  const problem = routePath.problemOf(path);
  if (problem !== undefined) {
    throw new DeveloperError(
      'leyyo.http.invalid-path',
      `@${decorator} needs a path such as '/orders/:orderId', not '${path}': ${problem}`,
      {
        decorator,
        path,
        problem,
        hint: 'A route path is slash-separated parts of URL-safe characters: a fixed text, a parameter (:name, or :name(pattern) for the values it takes), or as its last part a wildcard for the rest of the path (*name).',
        fix: `Write the path from a slash, no spaces, query or braces: @${decorator}('/orders/:orderId'), @${decorator}('/orders/:orderId(\\d+)'), @${decorator}('/files/*path'), or @${decorator}() for the base path.`,
      },
    );
  }
}

declare module '@leyyo/core' {
  interface StereotypeMap {
    /** A class of `@HttpApi`: the routes of a service, served by its controller, called by remotes. */
    contract: true;
  }
}

// The registry is global: a module reloaded in a test finds the stereotype already there.
if (!stereotypes.has('contract')) {
  stereotypes.define('contract', {
    description: 'The HTTP routes of a service, as a class',
    suffix: 'api',
  });
}

const apiDef = builtin('leyyo.http.HttpApi', () =>
  registry.define<string, 'class'>({
    fqn: 'leyyo.http.HttpApi',
    targets: ['class'],
    contexts: HTTP_CONTEXTS,
    tags: ['http'],
    stereotype: 'contract',
    validate: (path) => {
      checkPath(path, 'HttpApi');
    },
  }),
);

/**
 * The base path of an HTTP contract, shared by the server (which extends it) and the client:
 * `@HttpApi('/orders') class OrderApi { ... }`.
 */
export const HttpApi = apiDef.factory((path: string) => apiDef.decorate(path));

const routeDef = builtin('leyyo.http.Route', () =>
  defineEndpoint<RouteOptions>({
    fqn: 'leyyo.http.Route',
    context: HTTP_CONTEXTS,
    repeat: 'multiple',
    validate: (options) => {
      checkPath(options.path, options.method);
    },
  }),
);

const getDef = builtin('leyyo.http.Get', () =>
  routeDef.alias({ fqn: 'leyyo.http.Get', defaults: { method: 'GET' } }),
);
const postDef = builtin('leyyo.http.Post', () =>
  routeDef.alias({ fqn: 'leyyo.http.Post', defaults: { method: 'POST' } }),
);
const putDef = builtin('leyyo.http.Put', () =>
  routeDef.alias({ fqn: 'leyyo.http.Put', defaults: { method: 'PUT' } }),
);
const patchDef = builtin('leyyo.http.Patch', () =>
  routeDef.alias({ fqn: 'leyyo.http.Patch', defaults: { method: 'PATCH' } }),
);
const deleteDef = builtin('leyyo.http.Delete', () =>
  routeDef.alias({ fqn: 'leyyo.http.Delete', defaults: { method: 'DELETE' } }),
);
const headDef = builtin('leyyo.http.Head', () =>
  routeDef.alias({ fqn: 'leyyo.http.Head', defaults: { method: 'HEAD' } }),
);
const optionsDef = builtin('leyyo.http.Options', () =>
  routeDef.alias({ fqn: 'leyyo.http.Options', defaults: { method: 'OPTIONS' } }),
);

/** A `GET` route; its input comes from the path and the query by default. */
export const Get = getDef.factory((path = '') => getDef.decorate({ method: 'GET', path }));
/** A `POST` route; its input comes from the path and the body by default; 201 when it succeeds. */
export const Post = postDef.factory((path = '') => postDef.decorate({ method: 'POST', path }));
/** A `PUT` route; its input comes from the path and the body by default. */
export const Put = putDef.factory((path = '') => putDef.decorate({ method: 'PUT', path }));
/** A `PATCH` route; its input comes from the path and the body by default. */
export const Patch = patchDef.factory((path = '') => patchDef.decorate({ method: 'PATCH', path }));
/** A `DELETE` route; its input comes from the path and the query by default. */
export const Delete = deleteDef.factory((path = '') =>
  deleteDef.decorate({ method: 'DELETE', path }),
);
/**
 * A `HEAD` route; its input comes from the path and the query by default. Its answer is sent
 * without a body, with the headers the handler set (`Content-Length` of a resource, the offset of
 * an upload). It wins over the server's fall-back of `HEAD` to the `GET` route of the path.
 * @see RFC 9110 9.3.2
 */
export const Head = headDef.factory((path = '') => headDef.decorate({ method: 'HEAD', path }));
/**
 * An `OPTIONS` route; its input comes from the path and the query by default. It wins over the
 * server's 204 with `Allow`; a CORS preflight (`OPTIONS` with `Access-Control-Request-Method`, when
 * the server has CORS on) is answered by the server before any route, this one included.
 * @see RFC 9110 9.3.7
 */
export const Options = optionsDef.factory((path = '') =>
  optionsDef.decorate({ method: 'OPTIONS', path }),
);

const bodyLimitDef = builtin('leyyo.http.BodyLimit', () =>
  registry.define<number, 'class' | 'method'>({
    fqn: 'leyyo.http.BodyLimit',
    targets: ['class', 'method'],
    contexts: HTTP_CONTEXTS,
    tags: ['http'],
    validate: (bytes) => {
      if (!Number.isSafeInteger(bytes) || bytes < 1) {
        throw new DeveloperError(
          'leyyo.http.invalid-body-limit',
          `@BodyLimit takes a whole number of bytes from 1, not ${String(bytes)}`,
          {
            bytes,
            hint: 'A body limit is the largest body the route reads, in bytes; a larger one is answered with 413 before the handler runs.',
            fix: 'Give the bytes as a whole number, e.g. @BodyLimit(52_428_800) for 50 MiB, or leave it out for the limits of the server.',
          },
        );
      }
    },
  }),
);

/**
 * The largest body of the routes of a class (on the class) or of one route (on the method; it
 * wins over the class's), in bytes: it replaces the server's `bodyLimitBytes` and
 * `uploadLimitBytes` for the route, larger or smaller, for every kind of body (JSON, text, bytes,
 * a streamed body, the fields and files of a form together). The server reads the body within it
 * before the handler runs and answers a larger one with 413, as past its own limits.
 * @throws {DeveloperError} `leyyo.http.invalid-body-limit` for anything but a whole number from 1.
 */
export const BodyLimit = bodyLimitDef.factory((bytes: number) => bodyLimitDef.decorate(bytes));

const statusDef = builtin('leyyo.http.Status', () =>
  registry.define<number, 'method'>({
    fqn: 'leyyo.http.Status',
    targets: ['method'],
    contexts: HTTP_CONTEXTS,
    tags: ['http'],
    validate: (status) => {
      if (!Number.isInteger(status) || status < 200 || status > 399) {
        throw new DeveloperError(
          'leyyo.http.invalid-status',
          `@Status takes a success status (200-399), not ${String(status)}`,
          {
            status,
            hint: '@Status sets the status of a successful answer; errors get theirs from their error class.',
            fix: 'Give a status from 200 to 399, e.g. @Status(201); for a failure throw an error class (and list it with @Throws).',
          },
        );
      }
    },
  }),
);

/** The status of a successful call when it is not the default (201 for POST, 204 when empty, 200). */
export const Status = statusDef.factory((status: number) => statusDef.decorate(status));

const versionDef = builtin('leyyo.http.Version', () =>
  registry.define<number, 'method'>({
    fqn: 'leyyo.http.Version',
    targets: ['method'],
    contexts: HTTP_CONTEXTS,
    tags: ['http'],
    validate: (version) => {
      if (!Number.isInteger(version) || version < 1 || version > 999_999_999) {
        throw new DeveloperError(
          'leyyo.http.invalid-version',
          `@Version takes a whole number from 1, not ${String(version)}`,
          {
            version,
            hint: 'A route version is named in the media type (application/json; version=2); routes without @Version are version 1.',
            fix: 'Give a whole number from 2 for a new version of a route, e.g. @Version(2); leave @Version out for version 1.',
          },
        );
      }
    },
  }),
);

/**
 * The version of a route: `@Version(2)`. Routes of one method and path may coexist in several
 * versions; the client names the version in its media types (`Accept: application/json;
 * version=2`, and `Content-Type` for the body), and the answer names it in its `Content-Type`. A
 * route without it is version 1, which is never written, so clients that name no version keep
 * getting version 1 (`mediaVersion`).
 */
export const Version = versionDef.factory((version: number) => versionDef.decorate(version));

/** Options of `@EventStream`. */
export interface EventStreamOptions {
  /**
   * The field of each item that is its event id (`id:`), which a client sends back in
   * `Last-Event-ID` when it connects again; no ids without it.
   */
  readonly id?: string;
  /** The name of every event (`event:`); `message` (none written) without it. */
  readonly event?: string;
  /** How long a client waits before it connects again (`retry:`), sent once at the start. */
  readonly retryMs?: number;
  /** A comment line is sent after this long without an event, so proxies keep the answer open. */
  readonly keepAliveMs?: number;
  /**
   * What the handler's iterable is (server-572). `pull` (the default): it makes an event when it
   * is asked for one, like an `async function*` that awaits its source, so backpressure holds it
   * and a slow reader gets every event. `push`: its events come whether it is asked or not (a
   * shared ticker, `events.on` of an emitter) and would pile up unseen inside it, so the server
   * reads them ahead into a queue counted in bytes and cuts a reader more than
   * `eventStreamMaxQueuedBytes` behind.
   */
  readonly source?: 'pull' | 'push';
}

/** The SSE defaults: a keep-alive every 15 seconds. */
export const EVENT_STREAM_DEFAULTS = Object.freeze({ keepAliveMs: 15_000 });

const EVENT = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\.[a-z][a-z0-9]*(-[a-z0-9]+)*)*$/;

const eventStreamDef = builtin('leyyo.http.EventStream', () =>
  registry.define<EventStreamOptions, 'method'>({
    fqn: 'leyyo.http.EventStream',
    targets: ['method'],
    contexts: HTTP_CONTEXTS,
    tags: ['http'],
    validate: (options) => {
      const ms = [options.retryMs, options.keepAliveMs].filter((v) => v !== undefined);
      if (
        (options.event !== undefined &&
          (!EVENT.test(options.event) || options.event === 'error')) ||
        options.id?.trim() === '' ||
        !['pull', 'push', undefined].includes(options.source) ||
        ms.some((v) => !Number.isInteger(v) || v <= 0)
      ) {
        throw new DeveloperError(
          'leyyo.http.invalid-event-stream',
          '@EventStream takes a field for ids, a dotted kebab-case event name other than error, positive times and a source of pull or push',
          {
            ...options,
            hint: 'The id is a field of each item; the event name is kept for EventSource listeners, error belongs to failures; the times are milliseconds.',
            fix: "@EventStream({ id: 'seq', event: 'order-changed', retryMs: 3000 })",
          },
        );
      }
    },
  }),
);

/**
 * The route answers server-sent events (`text/event-stream`): the handler returns an async
 * iterable, each item through `@Output` (the type of one item) is the data of one event. The
 * client sends `Last-Event-ID` when it connects again; the route reads it with
 * `@Header('Last-Event-ID')` on a field of its input. The remote of `@leyyo/http` reads it as an
 * async iterable and connects again with the last id when the connection breaks.
 * @see HTML Living Standard (Server-Sent Events)
 */
export const EventStream = eventStreamDef.factory((options: EventStreamOptions = {}) =>
  eventStreamDef.decorate(options),
);

/**
 * What a route says of itself in an API document, for a package that makes routes and must not
 * depend on the doc package (`@leyyo/entity-http`): the provider of the document reads it, and
 * the doc decorators of `@leyyo/doc` (`@Summary`, `@Description`) win over it.
 */
export interface RouteDocOptions {
  /** A one-line summary of the operation. */
  readonly summary?: string;
  /** A longer text of the operation; Markdown is allowed. */
  readonly description?: string;
  /** The description of each parameter, by the name of its field in the input. */
  readonly params?: Readonly<Record<string, string>>;
  /**
   * Properties of the operation's `x-leyyo` object, merged into what the document writes there
   * itself: camelCase names, JSON values (`{ lookupTree: 'velo.catalog.Category' }`).
   */
  readonly leyyo?: Readonly<Record<string, unknown>>;
  /**
   * The media types the body is accepted in with the input type of the route, in order of
   * preference, each with the same schema (`['application/merge-patch+json', 'application/json']`
   * for a PATCH, RFC 7396); without it the body is `application/json`. A media type with a type
   * of its own is `@InputFor` of `@leyyo/core` (`HttpRoute.inputFor`), not listed here.
   */
  readonly bodyMediaTypes?: readonly string[];
}

/** Whether a value is a plain object whose values pass `check`. */
function isRecordOf(value: unknown, check: (v: unknown) => boolean): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(check)
  );
}

const CAMEL = /^[a-z][A-Za-z0-9]*$/;
/** A media type without parameters: `type/subtype` of RFC 6838's restricted names. */
const MEDIA_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

/** Whether `value` is a non-empty list of distinct media types in lower case. */
function isMediaTypeList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    new Set(value).size === value.length &&
    value.every((v) => typeof v === 'string' && MEDIA_TYPE.test(v))
  );
}

const routeDocDef = builtin('leyyo.http.RouteDoc', () =>
  registry.define<RouteDocOptions, 'method'>({
    fqn: 'leyyo.http.RouteDoc',
    targets: ['method'],
    contexts: HTTP_CONTEXTS,
    tags: ['http'],
    validate: (options) => {
      const isText = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
      if (
        typeof options !== 'object' ||
        (options as unknown) === null ||
        (options.summary !== undefined && !isText(options.summary)) ||
        (options.description !== undefined && !isText(options.description)) ||
        (options.params !== undefined && !isRecordOf(options.params, isText)) ||
        (options.leyyo !== undefined &&
          (!isRecordOf(options.leyyo, () => true) ||
            Object.keys(options.leyyo).some((k) => !CAMEL.test(k)))) ||
        (options.bodyMediaTypes !== undefined && !isMediaTypeList(options.bodyMediaTypes))
      ) {
        throw new DeveloperError(
          'leyyo.http.invalid-route-doc',
          '@RouteDoc takes texts for the summary, the description and each parameter, camelCase names for x-leyyo and distinct lower-case media types for the body',
          {
            hint: 'A route doc only describes the route in an API document; every text is a non-empty string.',
            fix: "@RouteDoc({ summary: 'One level of the tree', params: { parentId: 'The node whose children are wanted' }, leyyo: { lookupTree: 'velo.catalog.Category' } })",
          },
        );
      }
    },
  }),
);

/**
 * The doc of a route in an API document, for code that makes routes without the doc package:
 * `@RouteDoc({ summary, description, params: { kind: '...' }, leyyo: { ... } })`. It describes
 * only; nothing that runs reads it. In an application, `@Summary` and `@Description` of
 * `@leyyo/doc` say the same and win over it.
 * @throws {DeveloperError} `leyyo.http.invalid-route-doc`: an empty text, a parameter text that
 * is no string, an `x-leyyo` name that is not camelCase, or `bodyMediaTypes` that is empty, repeats
 * a type or holds one that is not `type/subtype` in lower case.
 */
export const RouteDoc = routeDocDef.factory((options: RouteDocOptions) =>
  routeDocDef.decorate(options),
);

/** A class of errors a route can answer with. */
export type ErrorClass = abstract new (...args: never[]) => BaseError;

const throwsDef = builtin('leyyo.http.Throws', () =>
  registry.define<readonly ErrorClass[], 'method'>({
    fqn: 'leyyo.http.Throws',
    targets: ['method'],
    repeat: 'multiple',
    contexts: HTTP_CONTEXTS,
    tags: ['http'],
  }),
);

/**
 * Errors the route can answer with: the API document lists them with their params, and the
 * client turns the answers back into these classes.
 */
export const Throws = throwsDef.factory((...errors: ErrorClass[]) => throwsDef.decorate(errors));

/**
 * The body of a contract method: the server overrides it, the client never calls it. It takes
 * the method's arguments, so they count as used: `one(input: OrderIdDto): Promise<OrderDto> {
 * return contract(input); }`
 * @throws {DeveloperError} `leyyo.http.not-implemented` when it runs.
 */
export function contract(...input: readonly unknown[]): never {
  throw new DeveloperError(
    'leyyo.http.not-implemented',
    'A contract method was called; the server must override it',
    {
      args: input.length,
      hint: 'A contract method only describes the route; the server serves it with its own method, the client calls it over HTTP.',
      fix: "On the server, override the method in the class that serves the contract; elsewhere call the route through the remote client, never the contract's method itself.",
    },
  );
}

/** One route of a class, as the server, the client and the API document see it. */
export interface HttpRoute {
  readonly member: string;
  readonly method: HttpMethod;
  /** The full path below the context path: the class's base path and the route's path. */
  readonly path: string;
  /**
   * Names of the path parameters, in order: `/orders/:orderId` → `['orderId']`. Only a whole part
   * of the path of letters, digits and `_` after the `:` is one, with or without a pattern
   * (`:orderId(\\d+)`); a wildcard as the last part (`*path`, the rest of the path) is one too.
   */
  readonly params: readonly string[];
  /**
   * The parts of the path with a `:` that are not a whole parameter (`:name.ext`, `:from-:to`):
   * providers read them differently, so the server closes such a route and a remote refuses it
   * (common-1289). Empty for a sound path.
   */
  readonly partialParams: readonly string[];
  /** `@Status`, if given. */
  readonly status: number | undefined;
  /** `@Version`; 1 without it. */
  readonly version: number;
  /**
   * The type of the input: of `@Input`, else of the first parameter of the method as `leyyo gen`
   * recorded it in `types.json` (`typeRecords.signatureOf`), read at the first access.
   */
  readonly input: TypeNode | undefined;
  /**
   * The DTO class of the input (the base class of a generic one), whose fields have sources;
   * `undefined` for an input that is an interface.
   */
  readonly inputClass: AnyClass | undefined;
  /**
   * The other input types of the route by the media type of the body (`@InputFor` of
   * `@leyyo/core`, common-1987), in written order: a body in one of them is read with the sources
   * of its type and checked with it (`inputShapes.of(route, source, mediaType)`). An API document
   * lists each as a media type of the request body with its own schema. Empty without it.
   */
  readonly inputFor: ReadonlyMap<string, HttpRouteInput>;
  /**
   * The type of the answer; of one event of an event stream. Of `@Output`, else the return type
   * of the method as `leyyo gen` recorded it (`Promise<T>` as `T`), read at the first access.
   */
  readonly output: TypeNode | undefined;
  readonly throws: readonly ErrorClass[];
  /** `@EventStream`: the route answers server-sent events; `undefined` for one answer. */
  readonly eventStream: EventStreamOptions | undefined;
  /** `@RouteDoc`: what the route says of itself in an API document; `undefined` without it. */
  readonly doc: RouteDocOptions | undefined;
  /**
   * `@BodyLimit` of the route, else of its class: the largest body it reads, in bytes, instead of
   * the server's limits; `undefined` without it.
   */
  readonly bodyLimitBytes: number | undefined;
}

/** An input type of a route for one media type of its body (`@InputFor`). */
export interface HttpRouteInput {
  /** The media type, `type/subtype` in lower case. */
  readonly mediaType: string;
  /** The type of the input in that media type. */
  readonly input: TypeNode;
  /** Its DTO class, whose fields have sources; `undefined` for an array or an interface. */
  readonly inputClass: AnyClass | undefined;
}

/** The class of a type input: the class itself, or the class named by its FQN. */
function classOf(type: TypeInput | undefined): AnyClass | undefined {
  if (typeof type === 'function') {
    return type;
  }
  const node = type === undefined ? undefined : toNode(type);
  const target = node?.kind === 'ref' ? findByFqn(node.name) : undefined;
  return typeof target === 'function' ? (target as AnyClass) : undefined;
}

/** Joins path parts: `('/orders', '/:id')` → `/orders/:id`, empty parts left out, `/` alone kept. */
export function joinPath(...parts: readonly string[]): string {
  const joined = parts
    .flatMap((part) => part.split('/'))
    .filter((segment) => segment !== '')
    .join('/');
  return `/${joined}`;
}

/**
 * The routes of an HTTP contract or controller class, in written order; `basePath` is used when
 * the class has no `@HttpApi` (e.g. the path of `@Controller`). A route without `@Input` /
 * `@Output` takes its types from the handler's signature in `types.json`, like the handler that
 * serves it; the file is read at the first access of `input`, `inputClass` or `output`, not here.
 */
export function routesOf(cls: AnyClass, basePath = ''): readonly HttpRoute[] {
  const entries = registry.decoratorsOf(cls);
  const base = (entries.find((e) => e.def.isA(apiDef))?.options as string | undefined) ?? basePath;
  // TC39 applies the decorators of one member bottom-up; members come in written order.
  const routeEntries = entries.flatMap((e) =>
    e.member !== undefined && e.def.isA(routeDef)
      ? [{ member: e.member, options: e.options as RouteOptions }]
      : [],
  );
  const members = [...new Set(routeEntries.map((e) => e.member))];
  const classLimit = entries.find((e) => e.member === undefined && e.def.isA(bodyLimitDef))
    ?.options as number | undefined;
  return members
    .flatMap((member) => routeEntries.filter((e) => e.member === member).reverse())
    .map(({ member, options }): HttpRoute => {
      const path = joinPath(base, options.path);
      return new HttpRouteImpl(cls, member, options.method, path, {
        status: entries.find((x) => x.member === member && x.def.isA(statusDef))?.options as
          number | undefined,
        version:
          (entries.find((x) => x.member === member && x.def.isA(versionDef))?.options as
            number | undefined) ?? 1,
        throws: entries
          .filter((x) => x.member === member && x.def.isA(throwsDef))
          .flatMap((x) => x.options as readonly ErrorClass[]),
        eventStream: entries.find((x) => x.member === member && x.def.isA(eventStreamDef))
          ?.options as EventStreamOptions | undefined,
        doc: entries.find((x) => x.member === member && x.def.isA(routeDocDef))?.options as
          RouteDocOptions | undefined,
        bodyLimitBytes:
          (entries.find((x) => x.member === member && x.def.isA(bodyLimitDef))?.options as
            number | undefined) ?? classLimit,
      });
    });
}

/** The parts of a route `routesOf` reads at once, from the decorators it already has. */
type RouteDecorated = Pick<
  HttpRoute,
  'status' | 'version' | 'throws' | 'eventStream' | 'doc' | 'bodyLimitBytes'
>;

/** Marks a lazy field of `HttpRouteImpl` that was not read yet (`undefined` is a value). */
const UNREAD: unique symbol = Symbol('unread');

/**
 * A route of `routesOf`. Its types are read at their first access (`types.json` only then) and
 * kept in fields of the instance; the getters live on the prototype, so a route holds no closures
 * of its own (server-533: six `once()` closures and their states cost about 2.5 KB a route).
 */
class HttpRouteImpl implements HttpRoute {
  readonly params: readonly string[];
  readonly partialParams: readonly string[];
  readonly status: number | undefined;
  readonly version: number;
  readonly throws: readonly ErrorClass[];
  readonly eventStream: EventStreamOptions | undefined;
  readonly doc: RouteDocOptions | undefined;
  readonly bodyLimitBytes: number | undefined;
  private _signature: ReturnType<typeof typeRecords.signatureOf> | typeof UNREAD = UNREAD;
  private _inputType: TypeInput | undefined | typeof UNREAD = UNREAD;
  private _input: TypeNode | undefined | typeof UNREAD = UNREAD;
  private _inputClass: AnyClass | undefined | typeof UNREAD = UNREAD;
  private _output: TypeNode | undefined | typeof UNREAD = UNREAD;
  private _inputFor: ReadonlyMap<string, HttpRouteInput> | undefined;

  constructor(
    private readonly _cls: AnyClass,
    readonly member: string,
    readonly method: HttpMethod,
    readonly path: string,
    decorated: RouteDecorated,
  ) {
    const parts = routePath.parse(path);
    this.params = parts.flatMap((i) =>
      i.kind === 'param' || i.kind === 'wildcard' ? [i.name] : [],
    );
    this.partialParams = parts.flatMap((i) => (i.kind === 'partial' ? [i.text] : []));
    this.status = decorated.status;
    this.version = decorated.version;
    this.throws = decorated.throws;
    this.eventStream = decorated.eventStream;
    this.doc = decorated.doc;
    this.bodyLimitBytes = decorated.bodyLimitBytes;
  }

  get input(): TypeNode | undefined {
    if (this._input === UNREAD) {
      const type = this._inputTypeOf();
      this._input = type === undefined ? undefined : toNode(type);
    }
    return this._input;
  }

  get inputClass(): AnyClass | undefined {
    if (this._inputClass === UNREAD) {
      this._inputClass = classOf(this._inputTypeOf());
    }
    return this._inputClass;
  }

  get inputFor(): ReadonlyMap<string, HttpRouteInput> {
    return (this._inputFor ??= inputForOf(this._cls, this.member));
  }

  get output(): TypeNode | undefined {
    if (this._output === UNREAD) {
      const type = this._typeOf(Output) ?? this._signatureOf()?.output;
      this._output = type === undefined ? undefined : toNode(type);
    }
    return this._output;
  }

  /** The input type as written: of `@Input`, else of the recorded signature. */
  private _inputTypeOf(): TypeInput | undefined {
    if (this._inputType === UNREAD) {
      this._inputType = this._typeOf(Input) ?? this._signatureOf()?.input;
    }
    return this._inputType;
  }

  /** The signature of the handler in `types.json`, read once. */
  private _signatureOf(): ReturnType<typeof typeRecords.signatureOf> {
    if (this._signature === UNREAD) {
      this._signature = typeRecords.signatureOf(this._cls, this.member);
    }
    return this._signature;
  }

  /** The type of `@Input` or `@Output` of the member. */
  private _typeOf(io: typeof Input | typeof Output): TypeInput | undefined {
    const [entry] = registry.decoratorsOf(this._cls, {
      def: registry.get(io),
      member: this.member,
    });
    return (entry?.options as { readonly type: TypeInput } | undefined)?.type;
  }
}

const NO_INPUT_FOR: ReadonlyMap<string, HttpRouteInput> = new Map();

/** The `@InputFor` types of a route by media type, in written order. */
function inputForOf(cls: AnyClass, member: string): ReadonlyMap<string, HttpRouteInput> {
  const entries = registry.decoratorsOf(cls, { def: registry.get(InputFor), member });
  if (entries.length === 0) {
    return NO_INPUT_FOR;
  }
  const out = new Map<string, HttpRouteInput>();
  // TC39 applies the decorators of one member bottom-up.
  for (const entry of [...entries].reverse()) {
    const { mediaType, type } = entry.options as InputForOptions;
    if (!out.has(mediaType)) {
      out.set(mediaType, { mediaType, input: toNode(type), inputClass: classOf(type) });
    }
  }
  return out;
}

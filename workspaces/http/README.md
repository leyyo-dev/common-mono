<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
 ░███████  ░███████ ░█████████████ ░█████████████  ░███████ ░████████
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██       ░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
 ░███████  ░███████ ░██   ░██   ░██░██   ░██   ░██ ░███████ ░██    ░██

░██         ░██      ░██
░██         ░██      ░██
░████████░████████░████████░████████
░██    ░██  ░██      ░██   ░██    ░██
░██    ░██  ░██      ░██   ░██    ░██
░██    ░██  ░██      ░██   ░███   ░██
░██    ░██   ░████    ░████░██░█████
                           ░██
                           ░██
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 http
🟩 contract
🟩 rest
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/common-http

The HTTP contract of the Leyyo platform for Node.js. One contract class describes an API; the
server (`@leyyo/server`, leyyo/server-mono) serves it for incoming requests, the remote client
(`@leyyo/http`, leyyo/http-mono) calls it for outgoing ones.

```ts
import { Field, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, HttpList, PageQuery, Path, Throws } from '@leyyo/common-http';

class OrderIdDto {
  @Path()
  @Field('leyyo.core.Integer')
  orderId!: number;
}

@HttpApi('/orders')
export class OrderApi {
  @Get('/:orderId')
  @Input(OrderIdDto)
  @Output(OrderDto)
  @Throws(OrderLockedError)
  one(input: OrderIdDto): Promise<OrderDto> {
    return contract(input);
  }

  @Get()
  @Input(PageQuery)
  @Output(HttpList.type(OrderDto))
  list(input: PageQuery): Promise<HttpList<OrderDto>> {
    return contract(input);
  }
}
```

| Part                                                              | What it is                                                                                     |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `@HttpApi(path)`                                                  | the base path of the contract                                                                  |
| `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@Head`, `@Options` | a route below it                                                                               |
| `@BodyLimit(bytes)`                                               | the largest body of the route (or of every route of the class), instead of the server's limits |
| `@Path`, `@Query`, `@Header(name?)`, `@Body`, `@Upload(options)`  | where a field of the input is                                                                  |
| `@Body({ whole: true })`                                          | the field is the whole body (an array, a scalar), the other fields come from elsewhere         |
| `@Status(code)`                                                   | the success status, when not the default                                                       |
| `@Throws(...errors)`                                              | the errors the route can answer with                                                           |
| `@EventStream(options)`                                           | the route answers server-sent events, one per item of `@Output`                                |
| `@Version(n)`                                                     | the version of the route; 1 without it                                                         |
| `@RouteDoc(options)`                                              | the summary, description, parameter texts and `x-leyyo` of the route in a document             |
| `contract(input)`                                                 | the body of a contract method; the server overrides it, the client never runs it               |
| `HttpList<T>`, `PageQuery`, `HttpFile`                            | list answers, paging, uploaded files                                                           |
| `routesOf(cls)`, `sourcesOf(route, cls)`                          | the routes of a class, the source of every field                                               |
| `mediaVersion`                                                    | reads and writes the version of a media type, picks the version of a request                   |
| `httpMediaType`                                                   | the media type of a `Content-Type` without its parameters, in lower case                       |
| `virtualCallHeaders`                                              | the header rules of a call run inside another request or connection                            |
| `viaHeader`                                                       | the `Via` hops of a call, kept by the server and sent on by the client                         |
| `HTTP_RESPONSE`, `HttpResponseControl`, `CookieOptions`           | the status, headers and cookies of the running call's answer                                   |
| `HTTP_REQUEST`, `HttpRequest`, `FaasRequest`                      | the request of the running call, as the server sees it                                         |

A route without `@Input` / `@Output` takes its types from the handler's signature that `leyyo extract`
recorded in `types.json`, read at the first access of its `input` or `output`.
`inputShapes.of(route)` gives where each field of its input goes, for the server and the remote
client alike: a field of an interface input marked `InHeader<T, 'Name'>` or `InCookie<T, 'name'>`
of `@leyyo/rule-types` goes to that header or cookie (by the field's own name without one), as
`@Header` and `@Cookie` do on a DTO class. The marks of the fields it takes from a parent count too,
also through an alias or a utility type (`extends Omit<Cart, 'status'>`).
**Behaviour change (2026-12-25):** such parents gave no fields, so a header or a path parameter among
them was not read from its place, and an alias of a type with fields was read as one value
(common-t2198, common-t2199). An alias of a union or of a `MergePatch` is still one value.

A route with `@InputFor(mediaType, type)` of `@leyyo/core` (common-1987) takes another input type
for a body in that media type: `route.inputFor` lists them by media type (the type and its DTO
class), `inputShapes.of(route, source, mediaType)` gives the input shape of that type (the main
type's for any other media type), and the server reads and checks such a body with it. A JSON
Patch (RFC 6902) next to a merge patch is a DTO whose operations are the whole body:

```ts
class RecordJsonPatchDto {
  @Path() @Field('string') id!: string;
  @Query() @Field('integer | undefined') revision?: number;
  @Header('If-Match') @Field('string | undefined') ifMatch?: string;
  @Body({ whole: true }) @Field('velo.PatchOperation[]') operations!: PatchOperation[];
}

@Patch('/:id')
@Input(RecordMergeDto)
@InputFor('application/json-patch+json', RecordJsonPatchDto)
patch(input: RecordMergeDto | RecordJsonPatchDto): Promise<RecordDto> { ... }
```

A whole-body field beside another field of the body (one without a source of its own goes there
for `POST`, `PUT` and `PATCH`) is `leyyo.http.whole-body-conflict`. An API document lists each
media type of `route.inputFor` with its own schema; `bodyMediaTypes` of `@RouteDoc` stays the list
of the media types that share the main type.

`@Head(path)` and `@Options(path)` make routes of those methods; their fields go to the query by
default, as for `@Get` and `@Delete`. A `HEAD` route is answered without a body (RFC 9110 9.3.2)
and wins over the server's fall-back of `HEAD` to the `GET` route of the path; an `OPTIONS` route
wins over the server's 204 with `Allow`, while a CORS preflight is still answered by the server
first (`@leyyo/server`).

`@BodyLimit(bytes)` on a method or a class (the method's wins) is the largest body the route reads,
in bytes, larger or smaller than the server's `bodyLimitBytes` and `uploadLimitBytes`, which it
replaces for that route for every kind of body: JSON, text, bytes, a streamed body and the fields
and files of a form together. It lives in the contract, next to the route, so the server, a remote
client and an API document read the same number: `route.bodyLimitBytes`. A whole number from 1;
anything else is refused when the class is decorated (`leyyo.http.invalid-body-limit`).

`route.params` names the whole parameters of its path (`:orderId`); a part with a `:` that is not
one (`:name.ext`, `:from-:to`) is no parameter but listed in `route.partialParams`, since providers
read it differently: `@leyyo/server` closes such a route and `@Remote` refuses it (common-t1886).

A path has three kinds of parameters, read by `routePath` (`parse`, `problemOf`, `plain`,
`patternOf`), the one place that knows the syntax, for servers, clients and documents:

| Part             | Takes                                                         | Value                              |
| ---------------- | ------------------------------------------------------------- | ---------------------------------- |
| `:orderId`       | one part of the path, any value                               | the decoded part                   |
| `:orderId(\\d+)` | one part, only a value the pattern matches as a whole         | the decoded part                   |
| `*path`          | the rest of the path, one part or more; only as the last part | the decoded parts, joined with `/` |

A pattern has no slash, space or group and no backreference, is at most 100 characters and must
compile; it is checked when the route is declared (`leyyo.http.invalid-path`, with the problem in
its params), since it runs on what a client sends. A route with a pattern comes before the one
without it on the same place, so `/orders/:orderId(\\d+)` and `/orders/:slug` can live side by side
(common-t2031 to common-t2034).

`PageQuery` takes `limit` (1 to 100, 20 by default) and `offset` (0 to 2³¹ − 1) from the query; a
value outside is corrected into range before it is checked, never refused (`PAGE_LIMITS`; common-t1157, common-t1158). The
ranges are on the fields, as are those of `HttpPagination` (`limit`, `offset`, `total`: 0 to
2³¹ − 1), so a schema names them as 32-bit integers (GraphQL `Int`).

`HttpPagination` also has `more` (whether more records follow, for a list that is not counted)
and `nextPageToken`, the token of the next page as Google's AIP-158 names it: there while more
records follow, left out on the last page. The token is opaque; the client sends it back as
`pageToken` in the query, with the same sort, filters and search (the leyyo rule `pag.7`;
common-t2009). `HttpList.of(items, { limit, total, nextPageToken })` passes it through.

`SystemParamItems` lists the system parameters of the leyyo rule `pag.1`: the names without a dot
that only Leyyo gives a meaning in the query of a list or a record route (`query`, `limit`,
`offset`, `sort`, `fields`, `actions`, `pageToken`, `count`, `revision`; common-t1333). A name
with a dot is a filter; an application never takes a system parameter as a query parameter of its
own, and the server refuses such a route at start.

`HttpFilterRequest` is the input of `POST .../filter` (`pag.2.2`): the paging in the query, and in
the body the search (`query`), the conditions (`where`) and the sort (`orderBy`). The conditions
are joined with AND; an item `{ or: [...] }` is a group whose conditions are joined with OR (two
at least, `minItems: 2` in the document; no group in a group):

```json
{
  "where": [
    {
      "or": [
        { "name": "status", "op": "eq", "values": ["new"] },
        { "name": "total", "op": "gt", "values": [100] }
      ]
    },
    { "name": "isPaid", "op": "false" }
  ]
}
```

A body of a wrong shape (a group of one condition, a group in a group) is a 422 of the input, as
any input of a wrong type. `httpListFilter.apply(records, input, fields)` filters and sorts a list
in memory by the fields it allows. What it does not take is refused in the same form: one
`ValidationError` (422) with an item for every refusal of the request, at its path of the body
(`$.where[0].name`, `$.where[1].or[0].op`, `$.orderBy[0].direction`). A refused name, operator or
direction is a `ChoiceMismatchError` whose message names the allowed ones (`Expected one of id,
title, isPaid, total at $.where[0].name (field of the list)`, the first ten), values of a wrong
type or number say what the operator takes (`between of id takes 2 values of type number`), and
a group of one condition given to it in code is refused at its `or`. `page` cuts the result into
`{ items, pagination }`.

`httpListFilter.requestOf(fqn, fields)` makes the filter request of one list, whose names,
operators and directions are enums in the API document. `httpListFilter.exampleOf(request)` gives
a body that route takes: a condition on the first field with an operator of its type and its
values, and a sort by it (`{ where: [{ name: 'points', op: 'gte', values: [1] }], orderBy: [{
name: 'points', direction: 'asc' }] }`). `@leyyo/doc-openapi` takes it as the example of the body
when the request has no `@Example` of its own (nvl-1031, common-t2258): an example made from the
enums alone could pair a field with an operator its type does not take.

The names of such a list are written once, in the contract: `httpListFilter.apply(records, input)`
without `fields` takes the fields of the request `requestOf` made and reads each from a record by
its dotted name (`address.city` is `record.address.city`; nvl-1031, common-t2285). Only the names
the request lists are read, so a field of the records it leaves out stays refused. Give `fields`
when a name is not the path of its value or needs a reader of its own; without them, a request
that `requestOf` did not make is the developer error `leyyo.http.filter.no-fields`.

```ts
// customer.api.ts, shared with the client: the names and their types
export const CustomerFilter = httpListFilter.requestOf(FQN.of('CustomerFilter'), {
  givenName: { type: 'text' },
  'address.city': { type: 'text' },
});

// customer.controller.ts: nothing to write again
override filter(input: CustomerFilter): Promise<HttpList<CustomerRecord>> {
  return Promise.try(() => httpListFilter.page(httpListFilter.apply(this._customers, input), input));
}
```

`HttpList` has an optional `actions`: what the caller may do with the list itself, `['create']`
when it may create a record of the listed entity (clone follows create). A route fills it with
the third argument of `HttpList.of(items, paging, actions)`; without it the field is left out of
the JSON. The routes of `EntityController` fill it when the call asks (`actions=true`); a route
of its own fills it only if it passes the argument, and documents its own query for it: the
optional field in the API document of every list says what the answer may hold, not that every
route sends it. The actions on each record stay
in the record's own `_actions`.

`@RouteDoc({ summary, description, params, leyyo })` describes a route in an API document for code
that makes routes and must not depend on `@leyyo/doc` (the routes of `@leyyo/entity-http`):
`params` gives the text of each parameter by the name of its input field, `leyyo` properties of
the operation's `x-leyyo`. `routesOf` gives it as `route.doc`; `@leyyo/doc-openapi` writes it, and
`@Summary` / `@Description` of `@leyyo/doc` win over it. It describes only; nothing that runs
reads it.

A field without a source decorator is a path parameter when the path has one of its name,
otherwise in the query for `GET` and `DELETE` and in the body for the others.

An event stream route returns an async iterable; each item, checked by `@Output`, is the data of
one event. `@EventStream({ id: 'seq', event: 'order-changed', retryMs: 3000, keepAliveMs })`
takes the event id from a field of each item, names every event, tells clients how long to wait
before they connect again, and sends a comment after `keepAliveMs` (15 seconds) without an event.
`source` says what the iterable is: `pull` (the default) makes an event when it is asked for one,
like an `async function*` that awaits its source, so backpressure holds it and a slow reader gets
every event; `push` gets its events whether asked or not (a shared ticker, `events.on` of an
emitter), so the server reads them ahead into a queue counted in bytes and cuts a reader that falls
too far behind (`eventStreamMaxQueuedBytes` of `@leyyo/server`, server-572).
A client that connects again sends the last id in `Last-Event-ID`; the input reads it with
`@Header('Last-Event-ID')`:

```ts
class OrderFeedQuery {
  @Header('Last-Event-ID')
  @Field('leyyo.core.PlainText | undefined')
  lastEventId?: string;
}

@Get('/feed')
@EventStream({ id: 'seq' })
@Input(OrderFeedQuery)
@Output(OrderChanged)
feed(input: OrderFeedQuery): AsyncIterable<OrderChanged> {
  return contract(input);
}
```

## The answer of a call: `HTTP_RESPONSE`

The HTTP server of leyyo/server-mono puts an `HttpResponseControl` into the handler context of
every call under `HTTP_RESPONSE` (`setStatus`, `setHeader`, `setContentType`, `setCookie`). The
token lives in this contract (since 2026-12-02; `@leyyo/server` re-exports it), so a package that
only sets a header of the answer (`ETag` of leyyo/entity-mono's `@leyyo/entity-http`) depends on
the contract, not on the server:

```ts
import { HTTP_RESPONSE } from '@leyyo/common-http';

ctx?.find(HTTP_RESPONSE)?.setHeader('ETag', '"rev-7"');
```

### Without `HTTP_RESPONSE`: `httpAnswerHeaders`

A transport that gives its handlers no `HTTP_RESPONSE` (GraphQL over HTTP of leyyo/graphql-mono:
many resolvers run in one answer) still sends the headers a package writes for every counted call
(`RateLimit` and `RateLimit-Policy` of leyyo/caller-mono's `@leyyo/caller-limit`).
`httpAnswerHeaders` (type `HttpAnswerHeaders`) keeps them in a bag of the active call:

| Member             | What it does                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------- |
| `open()`           | the transport opens an empty bag before its handlers run; a second `open` keeps the first    |
| `isOpen`           | whether the active call has an open bag, so a package makes its headers only then            |
| `set(name, value)` | writes a header into the bag and answers whether one was open; the last value of a name wins |
| `read()`           | the headers written, for the transport to send; empty when no bag was open                   |

```ts
import { HTTP_RESPONSE, httpAnswerHeaders } from '@leyyo/common-http';

// a package that sets a header of the answer
const control = ctx?.find(HTTP_RESPONSE);
if (control !== undefined) {
  control.setHeader('RateLimit', value);
} else {
  httpAnswerHeaders.set('RateLimit', value); // false, and nothing written, without an open bag
}
```

Without an open bag `set` writes nothing, also outside a call: an HTTP route has its
`HTTP_RESPONSE`, and a call of another transport has no answer headers. A call never sees the bag
of another (common-t2230 to common-t2232).

## The request of a call: `HTTP_REQUEST`

The same server puts the request of every call, as `HttpRequest` (method, path, route
parameters, query, headers in lower case, parsed body, files, the raw bytes of the body, the
addresses, the abort signal), into the handler context under `HTTP_REQUEST`. It lives in this
contract too (since 2026-12-02; `@leyyo/server` re-exports it), so a middleware that only reads
the request (the body and the route parameters that `@leyyo/caller-idempotency` of
leyyo/caller-mono fingerprints) depends on the contract, not on the server. Both tokens are one
object each, whichever package a reader imports them from: a second token of the same name is
refused (`leyyo.core.fqn.duplicated`), so the server never makes a copy of its own (common-t1663).

```ts
import { HTTP_REQUEST } from '@leyyo/common-http';

const request = ctx.find(HTTP_REQUEST); // undefined outside an HTTP call
const orderId = request?.params['orderId'];
```

## `Prefer`

`httpPrefer` reads the client's `Prefer` header of RFC 7240 and writes `Preference-Applied`. The
server reads the header of every call (`fromInbound`, at most 16 preferences, the first of a name
wins, parameters after `;` dropped). A package then asks for its own preference and says when it
applied one. It lives in this contract (moved from `@leyyo/server` on 2026-12-03, which re-exports
it), so a package that gives a preference its meaning depends on the contract, not on the server.
A preference is a hint: a call that does not know it, or cannot apply it, ignores it and answers
as usual. Only the preferences a call applied go into `Preference-Applied`. A package whose answer
depends on a preference also sets `Vary: Prefer`, so a cache keeps the answers apart.

The first preference with a meaning is `view` of `@leyyo/entity-http` (`Prefer: view=card` on the
list and filter routes of an entity).

```ts
import { httpPrefer } from '@leyyo/common-http';

const view = httpPrefer.valueOf('view'); // 'card' for `Prefer: view=card`, undefined without it
if (view !== undefined && isKnown(view)) {
  httpPrefer.apply('view'); // the answer carries `Preference-Applied: view=card`
}
```

## `Via`

`viaHeader` reads and writes the `Via` header of RFC 9110 (7.6.3): the hops a request went
through. The server keeps the hops of a call (`viaHeader.fromInbound(headers)`, the last 32);
an outgoing call of the client of leyyo/http-mono made inside it sends them on with this service
as the last hop (`1.0 fred, 1.1 gateway, 1.1 orders-service`: `1.1` and the service name as its
pseudonym), so the next service sees the whole way and a loop shows in its logs. A `Via` the
request already has gets the hop added. An answer writes no `Via`: only a proxy or a gateway that
forwards a message adds one. `parse` and `format` turn a value into hops (`protocol`, `by`,
`comment`) and back.

## Headers of virtual calls

A virtual call is an HTTP call that runs through the routes of the server inside another request
or connection: an entry of a bulk request (`@leyyo/app-bulk`, leyyo/app-mono) or an `http` message
of a WebSocket (`@leyyo/websocket-live` of leyyo/websocket-mono). It runs as the
caller of what carries it, so both share one set of header rules, `virtualCallHeaders`; the
settings (which headers, how many, how large) and the error classes stay with each caller.

```ts
import { virtualCallHeaders } from '@leyyo/common-http';

// At start: settings that would let a call change its caller are a developer error.
const refused = virtualCallHeaders.refused(allowedHeaders, deniedHeaders); // ['authorization']

// Per call: undefined, { tooLarge: { headers, bytes, maxHeaders, maxBytes } } or { notAllowed }.
const refusal = virtualCallHeaders.check(call.headers, {
  allowed: allowedHeaders,
  denied: deniedHeaders,
  maxHeaders: 20,
  maxHeaderBytes: 8192,
});

// The answer: only the result headers, never Set-Cookie.
const headers = virtualCallHeaders.ofResult(replyHeaders(reply));
```

| Member                      | What it does                                                                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `neverSet`                  | headers no call may set, whatever its settings: `authorization`, `proxy-authorization`, `cookie`, `dpop`, `host`, `:authority`, `forwarded`, `x-real-ip`, `caller`, `via`, `request-timeout`, the trace, baggage and correlation headers, those of the body and the connection |
| `neverSetPrefixes`          | `x-forwarded-`, `proxy-`: the headers a proxy writes about the call                                                                                                                                                                                                            |
| `isNeverSet(name, denied?)` | whether a header (lower case) is one of them, or of the caller's own `denied` set; an alias of one (`x-correlation-id`, `headerAliases` of `@leyyo/core`) is too                                                                                                               |
| `names(list)`               | the names of a settings list, trimmed and in lower case                                                                                                                                                                                                                        |
| `refused(allowed, denied)`  | the allowed headers of the settings that no call may set; a caller stops its start for them                                                                                                                                                                                    |
| `check(headers, limits)`    | why a call's own headers are refused: too many or too large first (a 431 for the caller), then the first one not allowed (a 400)                                                                                                                                               |
| `cookies(header, names)`    | the cookies a call gets from what carries it: all (`undefined`), the named ones, or none (`[]`)                                                                                                                                                                                |
| `resultHeaders`             | the headers an answer keeps: `cache-control`, `correlation-id`, `content-language`, `content-location`, `deprecation`, `etag`, `expires`, `last-modified`, `link`, `location`, `retry-after`, `sunset`, `vary`                                                                 |
| `ofResult(headers)`         | the headers of an answer that `resultHeaders` lists; a `Set-Cookie` never reaches the JSON body, where its `HttpOnly` cookie would be readable                                                                                                                                 |

## Errors in the manifest

The package's `dist/leyyo.manifest.json` lists every error class with its FQN, its status and its
message, so a client, a catalog or the documentation finds an error by the name it travels with
(`toPublicJSON().name`).

## Versions

A route that changes in a way old clients cannot take gets a new version next to the old one: the
same method and path, another method of the contract with `@Version(2)`. A route without
`@Version` is version 1.

```ts
@Get('/:orderId')
@Input(OrderIdDto)
@Output(OrderDto)
one(input: OrderIdDto): Promise<OrderDto> {
  return contract(input);
}

@Get('/:orderId')
@Version(2)
@Input(OrderIdDto)
@Output(OrderV2Dto)
oneV2(input: OrderIdDto): Promise<OrderV2Dto> {
  return contract(input);
}
```

The version travels in the media types, never in the path or a header of its own (decided
2026-11-06; the rules below 2026-11-13, `mediaVersion`; common-t1164, common-t1165):

- The client names it in `Accept` for the answer (`application/json; version=2`) and in
  `Content-Type` for the body. No version means version 1, so clients written before versioning
  never break (common-t1164).
- Only the media types the server writes itself carry a version of ours: `application/json`,
  `application/*+json`, NDJSON and `text/event-stream`. The `version` of another type
  (Prometheus' `text/plain; version=0.0.4`) is that format's own and is ignored; such a range
  takes version 1.
- `Accept` may offer several: `application/json; version=2, application/json;q=0.5` takes
  version 2 and falls back to version 1. The best `q` the route has wins, ties in written order;
  `q=0` refuses a version. A missing or empty `Accept` takes version 1.
- The version of the body wins when `Content-Type` names one: the route must have it, else 415
  (`UnsupportedVersionError`). An `Accept` that names versions must take it too, else 406; an
  `Accept` that names none (`application/json`, `*/*`) gets the answer in the body's version. A
  `Content-Type` without a version names nothing; the version comes from `Accept` then.
- A version the route does not have is 406 (`UnacceptableVersionError`), also for a route with
  one version: a route that has only version 2 answers 406 to a client that names none.
- The answer names its version in its `Content-Type` (`application/json; charset=utf-8;
version=2`), for JSON and the streams the server writes. Version 1 is never written, so the
  answers of version 1 stay byte for byte as they were (common-t1166); a client reads no version as 1. A body
  the handler types itself (`setContentType`, a download, a rendered page) keeps its type.
- Error answers have no version: their body is the same in every version.
- Topics of brokers keep `dataVersion` in the message (`nam.9.2`); this is HTTP only.

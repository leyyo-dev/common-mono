<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
 ░███████  ░███████ ░██░████░███████
░██    ░██░██    ░██░███   ░██    ░██
░██       ░██    ░██░██    ░█████████
░██    ░██░██    ░██░██    ░██
 ░███████  ░███████ ░██     ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 decorators
🟩 dependency-injection
🟩 lifecycle
🟩 dto
🟩 validation
🟩 config
🟩 nodejs
🟩 async-local-storage
🟩 context
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/core

The core of the Leyyo platform, for Node.js: decorator registry and FQNs, type system, DI and lifecycle, catalog and lazy units, DTOs and the input pipeline, handlers and middleware, security checks, config and OTA, the async local storage context (`asl`, `defineAslRules`), config sources (`envSource`, `fileSource`), system values (`systemInfo`) and logging to stdout. Importing it plugs the context in, installs files and the environment as the default config sources and makes stdout the default log writer.

```bash
npm install @leyyo/core
```

Import `@leyyo/core` before any code that uses decorators: it loads the `Symbol.metadata` polyfill.

## Overriding a library class

A library marks what an application may write again with `@Overridable()`: methods, getters and
setters, and `accessor` fields for values (on the class, every public member). The application
writes a subclass with `@Overrider`; the container, `inject` and the registry then use it wherever
the library class is asked for, and a host (a scheduler, a listener, the stop) sees the two as one
class (common-t1608, common-t1609).

```ts
@Injectable()
export class PriceService {
  @Overridable()
  calculate(order: Order): number { ... }
  @Overridable()
  accessor currency = 'EUR';
}

@Overrider(PriceService)
class MyPriceService extends PriceService {
  override calculate(order: Order): number {
    return super.calculate(order) * 1.2;
  }
  override accessor currency = 'TRY';
}
```

- It is a subclass, so `this`, `super` and the library's own calls between its methods work as
  usual; a method the library binds in its constructor binds the overriding one.
- Import the overrider before the container creates the library class, i.e. at startup; a
  singleton created earlier stays as it was. A hand-written `new PriceService()` makes the
  original.
- The overrider cannot reach the library's JavaScript private members (`#cache`); a library keeps
  what overriders need in `_` members.
- Plain fields cannot be marked (use `accessor`); static members are not covered.
- A host (a scheduler, a listener) that lists the classes carrying its decorator
  (`container.classesBy(def)`) sees an overridden class once: as the overrider, when it inherits
  the decorator, so a job is mounted and run once, not once per class (common-t1608). The overrider answers the
  FQN of its target (`getFqn`, `nameOf`), so what is stored under the name (a job's runs, pauses
  and triggers) is still found.
- The library class may have lifecycle hooks (`@OnShutdown`): the overrider runs them once, as
  the instance the container builds for the target.

## Decorators typed by their targets

A decorator made by `def.decorate(...)` is typed by the targets of its definition
(`UniversalDecorator<'method'>`), so tsc refuses it on another target, with the file and the line
(TS1238 on a class, TS1240 on a field, TS1241 on a method or an accessor), before the registry
would refuse it at the import (nvl-1015; common-t2135 to common-t2137). The standard decorators
of the core, the validators of `defineValidator` (on a field, and on a class too only when the spec
lists it) and the pipes of `definePipe` (on a field) are typed this way.

- `registry.define({ targets: ['method'] })` types it from the list. TypeScript infers no type
  argument once one is given, so a definition with an option type names its targets too:
  `registry.define<AuditOptions, 'class' | 'method'>({ targets: ['class', 'method'], ... })`,
  `defineValidator<readonly string[], 'field' | 'class'>({ targets: ['field', 'class'], ... })`.
  Without the second argument the definition takes every target (`define`) or the field
  (`defineValidator`), and a list with another target does not compile.
- A list typed as `readonly DecoratorTarget[]` and `UniversalDecorator` without an argument take
  every target, as before.
- A function of its own that wraps a definition is typed with the targets it allows:
  `(fqn: string): UniversalDecorator<'class'> => (value, context) => { def.decorate()(value, context); ... }`.
  Typed as a plain `UniversalDecorator`, its `context` is of every target, and the call of the
  narrower decorator does not compile (TS2345).
- A test that puts a decorator on a wrong target on purpose, to see the registry refuse it, widens
  it: `@(Url() as UniversalDecorator)`.

## Stereotypes

`stereotypes` records the role each class and definition plays. The decorator or the definer
gives it, never the developer: `@Injectable` makes a `service`, `@Config` a `config`, `defineEnum`
an `enum`, an attached provider a `provider` (common-t1030, common-t1037). Tools (`leyyo generate`, `doctor`, the listings) and
checks (texts of errors and literals) read it.

```ts
stereotypes.of(OrderService); // { kind: 'service', sub: undefined, name: 'velo.OrderService', ... }
stereotypes.list('error'); // every error class with an FQN
stereotypes.report(); // { service: 4, error: 12, 'dto:partial': 2, 'provider:http-server': 1 }
```

A role has two levels, a kind and a sub-kind (`dto:partial`, `provider:http-server`). A package
adds its own kinds and declares them for the type system:

```ts
declare module '@leyyo/core' {
  interface StereotypeMap {
    repository: true;
  }
}

if (!stereotypes.has('repository')) {
  stereotypes.define('repository', {
    description: 'Reads and writes entities',
    overrides: ['service'],
  });
}
stereotypes.defineSub('dto', 'entity');

const repositoryDef = registry.define({ fqn, targets: ['class'], stereotype: 'repository' });
```

- A class decorator gives its classes a role with `stereotype`; aliases keep it. A definer that
  makes something other than a class marks it with `stereotypes.$leyyo.mark(target, kind, { sub })`.
- Middleware has no stereotype of its own: it is an `enricher`, a `check` or an `interceptor`.
  Hosts take theirs from `defineHost({ stereotype })` (`controller`, `listener`, `scheduler`).
- One target, one role. `overrides` settles two (`config` over `dto`); any other second role is
  `leyyo.core.stereotype.conflict`, and a sub-kind a kind does not list is
  `leyyo.core.stereotype.unknown-sub`.
- Only what has been imported is known; a lazy unit's classes come in when it loads. A subclass of
  a marked class has no role until it gets its own.

## Services that need each other

Two services that use each other take each other as `@Inject` accessors: an accessor is read on
first use, after both exist. Measured on built ESM processes (vs-nest-mono, nvl-36):

- **In two files that import each other**, `@Inject(OrdersService)` reads the class when the
  decorator runs, while that file is still loading. Node then stops the import with its own
  `ReferenceError: Cannot access 'OrdersService' before initialization`, with no `leyyo.core` key
  (nvl-t89, a ring of three nvl-t93, an import cycle alone nvl-t95). Write the reference lazily,
  **on both sides**: one `lazyRef` fixes one import order only, and an entry that imports the
  other file first fails the same way (nvl-t91).

  ```ts
  // orders.service.ts
  @Injectable()
  export class OrdersService {
    @Inject(lazyRef(() => PaymentsService)) accessor payments!: PaymentsService;
  }

  // payments.service.ts
  @Injectable()
  export class PaymentsService {
    @Inject(lazyRef(() => OrdersService)) accessor orders!: OrdersService;
  }
  ```

- **`inject()` at construction** (a field initializer or the constructor) needs the other
  instance before its own exists. A cycle of them is `leyyo.core.di.cycle`, with the chain
  (`OrdersService → PaymentsService → OrdersService`) and the fix, and it fails the start before
  anything is made, also for services made on first use (common-1714): `leyyo extract` records the
  classes each class takes with `inject(Class)` or `inject(lazyRef(() => Class))`, and the tokens
  of `inject(TOKEN)` by their FQN (the factory that provides a token carries the cycle on,
  common-1776), in a field
  initializer or its constructor (`injects` of `types.json`; an application's file merges those of
  its packages), and the container checks them with the factories and aliases it knows before the
  bootstrap hooks. An `@Injectable()` without `@Fqn` is recorded by its class name (`#OrdersService`)
  and found by it when no other such class has that name; a name two such classes share in a
  package (`OrdersService` in two folders) is not recorded at all, and `leyyo extract` warns to give
  each an `@Fqn` (cli-t738), as does the start on a developer machine
  (`leyyo.core.di.records.shared`, common-t1878), so the start never applies the reads of one to the other; the error names the cycle from the class
  the rest of the application reaches it through (a controller or a policy that takes it with an
  `@Inject` accessor counts, common-t1881), its fix writes the class names the code imports
  and its `where` is the line of the `inject()` (`injectSites`). An application without a
  `types.json` on a developer machine is the warning `leyyo.core.di.records.missing` at the start
  (common-1778); outside `development` and `test` it fails the start (common-t2134, nvl-1014),
  since a build without `leyyo extract` would otherwise start and fail at the first call of a cycle,
  an `@Infer` class or a handler without `@Input`. The records come through the asset source, so
  a bundle for an edge runtime has them from `leyyo-build assets` as a server has them from its
  disk. `DI_RECORDS_MISSING_REASON='no inject() cycles'` lets such a start go on, logged once with
  the reason (`prd.12`); a test runner's process (`NODE_ENV=test`) needs none, also when a test
  loads `production`. A call inside a method is not read, and neither is a token `leyyo extract` cannot
  trace to its `token(...)` with a literal FQN; those still come at the first resolution, answered as an internal error (nvl-t100). Use
  accessors there.
- A cycle is often a third class waiting to be written: move what both use into it, and both
  depend on it instead of on each other.

## The namespace of a package

`defineNamespace('acme.sales')` in `src/leyyo/namespace.ts` gives a package its FQN prefix; a given
prefix always wins (common-t985). Without one (`defineNamespace()`) the prefix is derived from the name of the
package whose file calls it: the scope and the name without `@` and dashes
(`@acme/sales-api` → `acme.salesapi`, `sales-api` → `salesapi`; `namespaceTool.derive`). FQNs are
lasting ids, so a derived namespace is locked by the build of the package
(`dist/leyyo.summary.json`, `namespace: { prefix, derivedFrom }`): when the derivation leaves it
(the package was renamed), the start logs the developer warning `leyyo.core.namespace.changed`,
and the build fails until the new namespace is confirmed or the old prefix is written.

### What the start reads of a build

`leyyo-build manifest` (`@leyyo/build`) writes two files into `dist/`: `leyyo.manifest.json`, the
whole catalog of the package (entries, deprecations, relations), and `leyyo.summary.json`, the few
keys a running service needs:

```json
{
  "version": 1,
  "package": { "name": "@acme/orders", "version": "1.2.3" },
  "namespace": { "prefix": "acme.orders", "derivedFrom": "@acme/orders" },
  "project": "shop"
}
```

A running service reads only the summary at the start: the namespace lock (`namespaceTool.lockOf`)
and the project group (`readProject`, below). The manifest's details are read only when a
developer asks for them (`memberOnlyReport.log()`, the editor checks of `@leyyo/core/editor`), never
by the start (decided 2026-12-23). `namespace` and `project` are absent when the build has none.
A package without a summary (never built, or built by a `@leyyo/build` older than 2.0.68) has no
lock and no project from the build, also when it has a manifest: build it again. A summary that
cannot be read or parsed counts as none; the build checks it again.

One read of the summary of `@leyyo/core` (163 B) takes about 13 µs, against about 300 µs for the
read and parse of its manifest (139 KB) that it replaces: a few tenths of a millisecond a start,
once per package with a derived namespace (`bench/summary.bench.ts`, `npm run bench` after
`npm run build`; Apple M3 Max, Node.js 26.12.1, 2026-12-23, files in the system's cache).

### URNs

A record or a type is named across services by a URN: the segments of its FQN joined with `:`, then
its parts, with no `urn:` in front (decided 2026-12-11): `urnTool.of('velo.shop.Order', 42)` is
`velo:shop:Order:42`. A colon is always a break between segments, so a part is percent-encoded: a
`:` inside an id is `%3A` (as are `%`, `?`, `#`, spaces and `/`), a `Date` is its timestamp in
milliseconds, a boolean `1` or `0`, a `bigint` its digits. `urnTool.partsOf(urn, fqn)` gives the parts of a URN of a known FQN,
decoded; `urnTool.parse(urn)` finds the FQN itself, the longest prefix that is a registered FQN.

### Name patterns

Every package that picks by name (the logger levels of `@leyyo/log-levels`, the watched errors of
`@leyyo/app-hub`, the error reports of `@leyyo/error`) matches with `nameMatcher`: a pattern is a
name (`velo.shop.Order`), a prefix ending with `.*` (`velo.shop.*`: `velo.shop` itself and every
name below it, over whole parts, never `velo.shopping`) or `*`. The most specific match decides:
the name itself, then the longest prefix, then `*`. `nameMatcher.best(items, name, patternOf)`
picks the item of the most specific pattern, `nameMatcher.isChosen(name, include, exclude)` reads
an include and an exclude list, an exclusion winning a tie.

## Handler types

A handler never runs with an input or an output nothing checks (common-t658, common-t659). Its input type is its `@Input`,
else the first parameter of its signature in `assets/leyyo/types.json` (`leyyo extract`); its output
type is its `@Output`, else its recorded return type. At startup `compileHandler` refuses:

- a handler that takes a parameter whose type is unknown: `leyyo.core.handler.untyped-input`
  (nothing would validate it, a body could set any field);
- a handler with a parameter, no output type and no recorded signature:
  `leyyo.core.handler.untyped-output` (nothing would whitelist the result, a `passwordHash`
  would be sent).

The fields the server sets (`@ServerSet`, `ServerSet<T>`: an id, a `createdAt`) take nothing from
the input, also in the DTOs inside it; the answer is the server's own value, so it keeps them
(the output is cast with `side: 'output'`; common-t1655).

A recorded `void` or `undefined` input (`(_input: undefined, ctx)` after `leyyo extract`) is no input:
the handler is not refused and gets `undefined`. The type is erased at run time, so without
types.json such a parameter is still one of unknown type: a handler that takes no input (a probe,
one that only reads `ctx`) is marked `@NoInput()`, which needs no types.json; it gets `undefined`
and counts as a handler without input for the output rule. `@NoInput()` with `@Input`, a recorded
input type or `@RawInput()` is `leyyo.core.handler.no-input-conflict`. `@RawInput()` is for a
handler that reads the raw request on purpose.

A handler that is not refused and still has no output type (it takes no parameter, or its
recorded signature has no return type: `void`) may only return `undefined`; a value fails the call
with `leyyo.core.handler.untyped-output` (500) instead of being sent. `@RawInput()` and
`@RawOutput()` say a raw part is meant (a webhook that checks a signature over the raw body, a
proxy); a part both raw and typed is `leyyo.core.handler.raw-and-typed`.

```ts
@Post('/webhooks/payment')
@RawInput()
@Output(AckDto)
receive(input: unknown): AckDto { ... }
```

A handler may take another input type for the calls whose input comes in a given media type
(`@InputFor(mediaType, type, options?)`, common-1987): the transport names the media type of the
call's input (`ctx.$leyyo.setInputMediaType` in `prepare`; the HTTP server gives the
`Content-Type` of the body without its parameters, in lower case) and the call goes through the
whole input pipeline with the type of that media type: cast, validators, groups (its own
`options.groups`), the write rules, the input checks and enrichers and the interceptors. Every other
call takes the main type (`@Input` or the recorded one). An array is such a type too
(`'velo.PatchOperation[]'`). The handler reads which one arrived from `ctx.inputMediaType` (or from
the class of its input); `plan.inputFor` lists the types by media type. A media type that is not
`type/subtype` in lower case is `leyyo.core.handler.invalid-input-for`, one given twice
`leyyo.core.handler.repeated-input-for`, `@InputFor` beside `@RawInput()` or `@NoInput()` a
decorator conflict, and beside a recorded `void` input or `streamInput`
`leyyo.core.handler.input-for-conflict`.

```ts
@Patch('/:id')
@Input(RecordMergeDto)
@InputFor('application/json-patch+json', RecordJsonPatchDto)
patch(input: RecordMergeDto | RecordJsonPatchDto, ctx: HandlerContext): Promise<RecordDto> { ... }
```

The start resolves every type name of a mounted handler (common-1746, common-1758): its input and
output (`@Input`, `@InputFor`, `@Output` or the recorded signature) and the fields of the DTOs they name, down
to the last nested DTO. A name no loaded module defines fails the start with
`leyyo.core.handler.unknown-type` (`handler`, `part`, `field`, `type`), a short name several types
share with `leyyo.core.handler.ambiguous-type`, instead of the first call failing with a 500
`leyyo.core.type.unknown`. The usual causes are a stale FQN after a rename
(`@Field('velo.shop.Extra[]')`) and a DTO whose module is only imported as a type
(`import type { BikeDto }`: the class never loads, so its FQN is never defined); import it as a
value or correct the FQN.

- Only names are resolved; the plans of a route are still built at its first call. Each DTO class
  is walked once per process, and a generic DTO's own parameters (`T` of `@Dto({ params: ['T'] })`)
  are not names.
- Only the handlers compiled for the application are checked (their container's start), never
  every DTO: the types of a lazy unit are defined when it loads. A handler compiled after the start
  (a lazy controller) is checked at once, and the handlers of a unit loaded after the start are
  checked by a `catalog.onLoaded` listener before any of its classes serves.

A compiled handler turns the recorded types into type nodes and makes its host instance at its
first call; `plan.warm()` does both now (a singleton host only; a call-scoped or transient host is
made per call). The HTTP server calls it after `listen` with `SERVER_SHOULD_WARM_UP` (server-537).

`plan.invoke(raw, prepare?, after?)` runs one call. `prepare(ctx)` runs in the call's context before
anything else, for what the transport knows of the call (its headers, its request); `after(ctx)`
runs in it once the call ended, after its outcome is written and before `invoke` answers (of a
streamed answer: before the stream is read), for what the call left there (a language a middleware
set, a preference it applied): the transport reads it without entering the context a second time.
What `after` throws is logged (`after of the call failed`), never thrown (common-t2099).

`plan.authorize(prepare?)` runs only the security of a call: the enrichers of the request stage,
then the request checks tagged `security`, in a call context of its own, without input,
interceptors, host or handler. It answers `undefined` when they pass, else the error result. A
transport that must answer before the call exists uses it: a WebSocket upgrade with credentials is
refused with 401 and its challenge instead of being accepted and closed (websocket-167).

## The answer of a check: only `true` passes

A check (`defineCheck`: security, a quota) lets a call go on with `true`, also from a promise. Every
other answer ends the call with the check's `failure`; for one that is no boolean (a found user, a
result object, a forgotten `return`) the log says so once, with the check's name and the kind of the
answer, never its value (`leyyo.core.check.answer`):

```ts
const memberDef = defineCheck<undefined>({
  fqn: 'velo.Member',
  contexts: ['http'],
  tags: ['security'],
  failure: ForbiddenError,
  callback: async (ctx: HandlerContext) => (await members.find(ctx)) !== undefined,
});
```

**Behaviour change (2026-12-25):** a truthy answer that is no boolean passed before
(`callback: (ctx) => members.find(ctx)`, `{ allowed: false }`); now it refuses (common-t2180 to
common-t2182). So do the other hooks that open something: `invoke` of a check answers `true` or
`false`; `permissionCheck` allows with `true` only (`undefined` still leaves it to the fallback); a
field is sent only when the field guard answers `true`; the `validate` of a config passes with `true`
only, so the promise of an async one does not (common-t2183, common-t2184).

## Leaving middleware out: `@Skip`

The middleware of a handler adds up: the application's (`pipeline.use`), then its class's, then
its own, each wrapping what is inside it. `@Skip(RateLimit)` leaves the uses of the levels above
out of one chain, as `@Public` leaves security: on a handler the application's and the class's, on
a class the application's. A use of its own then sets the value:

```ts
@Controller('/reports')
@RateLimit({ points: 100 })
class ReportController {
  @Get('/export')
  @Skip(RateLimit)
  @RateLimit({ points: 5 })
  export(): Promise<Report> { ... }
}
```

- It is decided when the chain is planned, never while a call runs.
- Middleware tagged `security` cannot be skipped (`leyyo.core.middleware.skip-security`); only
  `@Public` opens a route.
- `@Public` (a decorator tagged `opens-security`) drops the rules that ask for a caller
  (authentication, authorization: tagged `security`) of the levels above it. It never drops a rule
  that is also tagged `secures-itself`, one that checks the sender of a call by itself (`@Signed`
  of `@leyyo/server`, `@VerifyWebhook` of `@leyyo/webhook-receiver`): `@Public()` says that no
  user is needed, not that anyone may call. So `@Signed()` on a controller stays on a method
  marked `@Public()`, and one given to the whole application stays on every route. Nothing takes
  such a rule off a route below where it was put: a route that must be open to all belongs in a
  class without it, or the rule goes on each route that needs it instead of on the class
  (common-t2105 to t2110).

  ```ts
  @Controller('/surveys')
  @Signed() // checked on every route of the class
  class SurveyController {
    @Get('/answer')
    @Public() // no user is asked for; the signature still is
    answer(): string { ... }
  }
  ```

- A callback gets where its use was put as its last argument, `{ level, target: { cls, member } }`
  (`MiddlewareUse`, `level` is `app`, `class` or `method`), so a counter keys by it. The level is
  only the default of an option that says the behaviour (`per`), and a use cannot reach wider than
  its level: on a handler `per: 'endpoint'`, on a class `controller` or `endpoint`, on the
  application any (`leyyo.core.middleware.per-too-wide`) (common-1805, common-t1806 to t1808).

## The nearest use wins: `scope: 'nearest'`

A middleware whose definition says `scope: 'nearest'` runs only its uses of the nearest level
that has one: the handler's, else its class's, else the application's (common-1752). `@Timeout` is
one: a report's `@Timeout(60_000)` replaces the application's
`pipeline.use(registry.get(Timeout), 5_000)` instead of adding a second, shorter timer, and needs
no `@Skip`. The default is `scope: 'add'`, where every level runs.

```ts
pipeline.use(registry.get(Timeout), 5_000);

@Controller('/reports')
class ReportController {
  @Get('/export')
  @Timeout(60_000) // the only timeout of this route
  export(): Promise<Report> { ... }
}
```

- On an outgoing client (`@Remote` of `@leyyo/http`) `@Timeout` and `@Duration` set the time limit
  and the duration limits of its calls, over those of the client. The interceptor of `@Timeout`
  doesn't run there, the application's neither, so a slow call throws the client's own error
  (common-t2290).
- With `scope: 'nearest'` a subclass's use replaces its parent's (`inherit: 'override'` unless the
  definition gives another).
- Security keeps adding up: only `@Public` drops it (the rules that ask for a caller, never one
  tagged `secures-itself`), and there is no application-wide `@Public`.
  Security for the whole application with `@Public()` on the open routes is the usual default.

## Middleware for the whole application

`pipeline.use` takes only middleware meant for every call: authentication, the caller's language,
rate limits, timeouts. A middleware whose options belong to one route (a redirect, a download, a
signed link, a webhook's connection) is tagged `ROUTE_ONLY_TAG` (`'route-only'`) in its
definition, and one whose `targets` leave out `class` is route-only too: `pipeline.use` refuses it
at once, at startup, with `leyyo.core.middleware.route-only` (`def.isRouteOnly`; common-t1836).

```ts
const Redirect = defineInterceptor<RedirectEntry>({
  fqn: 'leyyo.http.Redirect',
  contexts: ['http'],
  tags: [ROUTE_ONLY_TAG],
});
```

## The call an error was created in

A log line and an error report read the context of the moment they are written. An error that is
kept and written later (a shared promise, work after the answer, an error handed to another call)
would then stand under the wrong call or under none. So every Leyyo error keeps the ids of the call
it was created in:

```ts
const origin = errorOrigin.find(error);
// { kind: 'http', contextId: 42, correlationId: '...', traceId: '...', spanId: '...' }
```

- Only ids: the tenant, the user and the other values of the call are found by its correlation id
  in the logs. The error never holds its request in memory.
- `correlationId` is missing while nothing has asked the call for one; an error never makes it.
- `from` keeps the origin of the Leyyo error it wraps; each item of a `MultipleError` keeps its own.
- `undefined` for an error created outside a call, one received from another service and one that
  is not a Leyyo error.
- It is in no answer, `toJSON` or spread. A log line writes it as `error.origin`, only when the
  line belongs to another flow (another correlation id) or to no call.

## Mapping errors

`pipeline.mapError(ErrorClass, (error, ctx) => answer)` turns the errors of a class (and its
subclasses) that end a handler call into the error the call answers with, as the exception
filters of NestJS do: the mapper of the nearest class of the thrown value wins, and a mapper that
throws keeps the error (logged). It sees every error of a call: a failed check, the input
pipeline's `ValidationError`, the handler's, a failing `complete`, a stream item's.

```ts
pipeline.mapError(
  UniqueViolationError,
  (e) => new ConflictError('Already exists', { field: e.field }),
);
```

An interceptor wraps the handler; one defined with `wraps: 'call'` wraps the whole call after the
enrichers (the request checks, the input pipeline, the input checks), so it sees their errors too.

An error goes by one name everywhere it leaves the code: the FQN of its class when it has one
(`kindTool.getPublicName`), in an answer, a hook reply, a log line, `callHandler.errorType` and
the span. The errors of the type system have theirs, also as the items of a `ValidationError`:
`leyyo.core.TypeMismatchError`, `leyyo.core.ChoiceMismatchError`, `leyyo.core.TypeCheckError` and
`leyyo.core.TypeSyntaxError`. A `TypeMismatchError` that knows why the value failed says it in its
sentence, not only in `params.reason`: `Expected leyyo.core.PlainText at $.tags[0], got string
(empty)`, `Expected Array<…> at $.tags, got array (more than 50 items)`; its text in a language
file is `TypeMismatchError#reason` (an error's `$variant` picks the text `<name>#<variant>`). A hook reply is made like an HTTP answer: a 4xx or a shown 5xx (`@ErrorDef({ isShown:
true })`) with its message in the language of the call, anything else as a bare
`InternalServerError`.

A call that ends with a 5xx is logged once as `handler failed` at `error`, with the stack. A
refusal the service makes on purpose is marked with `@ErrorDef({ isRefusal: true })` (an open
circuit of `@leyyo/util-circuit`): its call is logged as `handler refused the call` at `warn`, with
the error's name and message and no stack, since what made the service refuse was logged where it
happened. A subclass keeps the mark.

An error made in great numbers whose place says nothing is marked with
`@ErrorDef({ hasFrames: false })`: it captures no frames, which is a large part of what making an
error costs, and its `stack` is its name and message with the "Caused by" sections. The items of a
`ValidationError` (a field that does not fit, a broken rule) are such errors: the `ValidationError`
itself has its frames. Leave it out where the stack is how you find the place.

Params that tell the inside of the service (the name of a connection or a driver, a constraint, a
table) are marked on the class with `@ErrorDef({ internalParams: ['connection', 'table'] })`. The
code that catches the error reads them in `params` and the log writes them, but no caller gets
them: the error's JSON leaves them out, and its message and its localized texts drop their
placeholders, as they do for the params under `$internal`. A subclass adds its own to those of its
base.

Every call ends with a `handler finished` line with its duration, at the level of its duration
kind (`debug` when it was quick), whatever its outcome. A failed call has its `status` on that
line. A call refused by a client error (a 404, a 422) writes nothing at `info` on the defaults
(since 2026-12-23; from 2026-12-17 its line was raised to `info`): its duration line stays at the
level of its duration kind and the 4xx error itself (`handler refused the call`, with its stack) at
`debug`, as does a call whose caller went away. Turn on the access line of the server to see
refused calls: it carries the status (common-t1973, common-t2095).

An error may ask its answer to carry headers, for the transports that write headers (the HTTP
server of `@leyyo/server`): `WWW-Authenticate` of a 401, `Retry-After` of a 429 or 503.
`errorHeaders.set(error, headers)` adds them (a header set twice keeps the last value) and answers
the error, so it can be thrown at once; `errorHeaders.of(error)` reads them, merged with those of
its causes (`cause`, the `$causes` of a `BaseError`), the error's own winning, or `undefined` when
none asked for any. The headers live beside the error, never in its params, so they are never
shown, logged or put in the body (common-t1302). An error that a mapper puts in place of another keeps the
other's headers only when it has it as its `cause`.

```ts
throw errorHeaders.set(new UnauthorizedError(), { 'WWW-Authenticate': 'Bearer' });
```

A transport whose own schema types its I/O (the `.proto` of a proto-first gRPC method, the SDL of
a schema-first GraphQL field) says so with `defineEndpoint({ ..., typedBySchema: true })` for every
handler of its endpoint decorator (tagged `typed-by-schema`), or with the `typedBySchema` option of
`compileHandler` per handler: such a handler is not refused without `@Input` / `@Output`; it gets
the input as the transport decoded it, and its result goes back to the transport, which shapes it.
A middleware that makes the answer from the result itself (a file download: `@Download` of
`@leyyo/server`) carries the tag `ANSWERS_RESULT_TAG` (`answers-result`, in `tags` of
`defineInterceptor`): a handler with it counts as having a known output and may return a value
without `@Output` or `@RawOutput()`. A middleware that only sometimes answers (a redirect whose
address may be `undefined`) is not tagged, since the result then goes out as usual.
A middleware that answers the steps of a protocol itself, with headers and a status but no body
(the creation, `HEAD` and chunks of a tus upload: `@ChunkedUpload` of `@leyyo/file-chunked`),
carries `ANSWERS_STEPS_TAG` (`answers-steps`) and returns `undefined` for them: such an
`undefined` result is not checked against the output type, while a value still is, so
`@Output(PhotoDto)` types the step that has an answer. It opens nothing: a handler with it and no
known output is refused as usual.
A class decorator that marks a stored entity (`@Entity` of `@leyyo/entity`) carries
`ENTITY_TAG` (`entity`, in `tags` of `registry.define`). The core knows no entities; a transport
reads the tag to tell an entity from a DTO: the HTTP server of `@leyyo/server` warns of a handler
whose output type is an entity (`leyyo.server.route.output.entity`), since every field of the
record, internal ones too, would go out.

### Reporting errors: `errorReportHook`

The error trackers of a service (`@leyyo/error`, and through it Sentry or an error server) listen
to `errorReportHook`: `errorReportHook.listen({ name, report(event), flush? })`, any number of
listeners. The core hands them every error that ends a handler call, wherever it was thrown (an
enricher, a check, the input pipeline, an interceptor added before or after any other, the
handler, a failing `complete`), and the fatal ones: an uncaught exception, an unhandled rejection
(`handleUncaught`, which also waits for the listeners' `flush` beside the log writer's) and a failed
`lifecycle.start` (before its shutdown hooks let the targets go). An interceptor sees only the errors
of what it wraps; the hook sees all of them.

An event of a call carries `error`, what was thrown, before the error mappers, and `answered`, the
error the call was answered with after them (`pipeline.mapError`) and the cast, with the `status`
the core records (a failure after the caller went away is that leaving's 4xx), the `context` and the
handler (`target`); it runs in the call's context and trace span. A listener that throws is logged
once (`an error reporter failed`) and swallowed: reporting never fails a call nor the exit.

### Revoked sessions and tokens: `revocationSignal`

`revocationSignal.report({ kind: 'session', id: sid })` tells the packages of this process that a
session (`sid`) or a token (`jti`) is refused from now on. `revocations` of `@leyyo/security`
reports what the central application revoked, on every pod; `@leyyo/websocket` closes the
connections. An application that ends sessions itself reports them too, after it made
`isSessionRevoked` refuse them, or the client only connects again. What keeps a call open listens:
`revocationSignal.listen({ name, revoked: ({ kind, id }) => ... })` (common-t2323).

### What an audit trail keeps: `auditSignal`

The packages of leyyo tell through `auditSignal.report({ action, kind, ... })` what an audit trail
keeps and no handler shows: a sign-in, a sign-out, a setting changed from the hub. They know nobody
who keeps it; `@leyyo/security-audit` listens. Ids and names only, never a value. An application
records its own with `audit` of that package.

## Stopping a call

`ctx.signal` of a handler is an `AbortSignal` aborted when its call should stop: `@Timeout`
answered 504, the reader of a stream went away, or the transport's own signal aborted (a client
that closed its connection, passed in with `ctx.$leyyo.follow(signal)`). JavaScript cannot stop a
running promise, so a handler that waits on something long passes it on (`fetch(url, { signal:
ctx.signal })`, a query, a loop that checks `ctx.signal.aborted`); its `reason` is the
`BaseError` that ended the call. After an early answer the call-scoped instances get `fail` and
`release` only once the handler has ended (at most a second later, then a `warn`), so a handler
that goes on never uses a released transaction (common-t670).

When the call was aborted with a client error (the caller went away, a 4xx reason) and the handler
then fails with a 5xx (an outgoing call it canceled through the signal), the call is recorded as
that leaving: its outcome and its trace span carry the 4xx of the reason, so metrics never count
a client that left as a fault of the service; its log line (at debug) keeps the failure itself
(which outgoing call was canceled) with that status and `recordedAs`, the full name (the FQN, as `error.type` names it) of the
reason: `leyyo.http.ClientGoneError`. The answer is not
changed, as nobody reads it; a timeout (504) is still an error (common-t1745).

A lifecycle hook is called with a `HookCall` (`stage`, `signal`, `timeoutMs`); its signal aborts
when the hook runs past its limit. A hook reached after the deadline of its stage is not called
at all: its report carries a `LifecycleTimeoutError` with `isSkipped`.

- `isStartupComplete()` tells whether the whole start of this application succeeded (reset at each
  start); a shutdown hook reads it to tell a normal stop from the rollback of a failed start, which
  runs only the `shutdown` stage, never `drain`.
- `activationOutcome` (serve hooks of the application and of a lazy unit) settles `true` once every
  serve hook finished, `false` when the start failed. A serve hook that opens a reader registers it
  and lets it take work only after `true`, so a start that fails later never handled a message.
  Never await it inside the hook: the stage waits for that hook, so it would never settle.

A connection opened on first use (`connections.start`) gives its open `CONNECTIONS_OPEN_TIMEOUT_MS`
(30000 by default): past it the callers waiting get a `ServiceUnavailableError` (`open-timeout`),
the driver's open gets an aborted signal, and the connection is marked down. No second open starts
while the first has not settled, so a server that hangs is never opened again and again; when it
opens after all, the connection is up. A client that opens after its host stopped is closed
(`closeLate`), and a host started again opens anew instead of waiting for it.

An optional connection that opens at start holds it no longer than a background try may take
(`CONNECTIONS_PROBE_TIMEOUT_MS`, 10000 by default): then it counts as down, the application goes on,
and it is up as soon as its open ends or a later try succeeds (common-t2116).

A required connection that opens at start (eager, or one that takes calls or messages) is tried
`CONNECTIONS_START_TRIES` times (9 by default) before the start fails, with growing, jittered
waits between the tries up to `CONNECTIONS_START_MAX_WAIT_MS` (4000 by default: 0.5-1 s, 1-2 s,
then 2-4 s each, about 13.5 to 27 s in all, the 27 s of TypeORM, and a database that comes up late
is found within 4 s); each failed try is logged. A database that comes
up seconds after the service does not fail the start. Only an unavailable server
(`ServiceUnavailableError` and its subclasses) is tried again; any other error (refused
credentials, a mistake of the setup) fails the start at once. `1` tries once. Every wait extends
the time limit of the hook that starts the connection (`hookTimeoutMs`, 10 s, or the hook's own
`timeoutMs`) by the wait and one open (`CONNECTIONS_OPEN_TIMEOUT_MS`), so all the tries happen and
a start that fails names the connection's last error as its cause, not the hook's time
(common-t1867).

## Streams

A handler that returns an async iterable answers with a stream: a gRPC server stream, a GraphQL
subscription, server-sent events. The result is `{ ok: true, body: undefined, stream }`; each item
goes through the output pipeline like a body (`@Output` is the type of an item), and every step
runs in the call's context, so the handler's generator reads the context as usual.

```ts
@Get('/orders/feed')
@Output(OrderDto)
async *feed(): AsyncGenerator<OrderDto> {
  for await (const order of orders.watch()) yield order;
}
```

The call ends with its stream: the outcome (`callHandler.isOk`...), the log line of a failure and
the duration come when the last item is read, when an item fails (the stream then throws a
`BaseError`) or when the reader stops early. A reader that stops early got only part of the
stream, so the call is not a success: its source stops first, then the call-scoped instances get
`fail` with a `StreamStoppedError` (no status: the reader is gone, nothing is answered) instead
of `complete`, and are released. The source gets a second to stop: one busy in an `await` that
ignores the abort signal is left to stop on its own (a `warn` line says so), and the call ends
all the same, so a subscription's clean-up never waits for it (common-t651).

A handler can take a stream too: a gRPC client stream or bidi stream. The transport compiles it
with `compileHandler(cls, member, { streamInput: true })` and passes the call's async iterable as
the raw input; the input pipeline then checks and converts each item when the handler reads it,
and `@Input` is the type of an item, like `@Output` on the output side. The middleware, guards
and validation groups stay as they are. An item that fails ends the input stream with the error a
unary input would get (a `ValidationError`, 422), thrown where the handler reads it, so the call
fails with it. The option is explicit: a handler compiled without it refuses an iterable as its
input, and one compiled with it fails the call (`leyyo.core.handler.not-a-stream`) when its raw
input is not an async iterable.

```ts
@Rpc({ stream: 'client' })
@Input(OrderLineDto)
async upload(lines: AsyncIterable<OrderLineDto>): Promise<UploadSummaryDto> {
  let count = 0;
  for await (const line of lines) count += line.quantity; // each line checked as it arrives
  return { count };
}
```

## What a call knows about itself

Every unit of work writes a few small values about itself into its context, under the names of
the OpenTelemetry semantic conventions, so logs, metrics and traces use the same words:

| Set           | Fields                                                                                                                                                                                                                                | Written by                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `callHandler` | `name` (`OrderController.create`); at the end `isOk`, `errorType`, `errorStatus` (in an `http` context written to the log and the span as `http.response.status_code`); `source` (`PUT /users`, `orders.order-created`, `db migrate`) | every handler call; `source` by the transport, `app` by the lifecycle                               |
| `appCall`     | `stage` (`bootstrap`, `running`, `draining`...)                                                                                                                                                                                       | the lifecycle, in its `app` context                                                                 |
| `messaging`   | `system`, `destination`, `group`, `messageId`, `attempt`                                                                                                                                                                              | brokers, pub/sub, NATS, queues and IoT drivers, in an `event`, `queue`, `delayed` or `mqtt` context |
| `cliCall`     | `command`, `options` (names only), `isInteractive`, `exitCode`                                                                                                                                                                        | the command line, in a `cli` context                                                                |

Each transport adds a set of its own (`http`: method, route, path; `grpc`: service, method, type;
`cron`: job, run id, attempt...). `callHandler.source` names the call within its kind in one text
for every kind: the route pattern of `http` with its method unless `GET` (`/users/:id`,
`PUT /users`), the field of `graphql`, the event of `ws`, the service and method of `grpc`, the
destination of `event`, `queue`, `delayed` and `mqtt`, the job of `cron`, the stage of `app`; the command of `cli` when
the code that opens the context writes it (none does yet). A CQRS command runs in its caller's
context and keeps the caller's source. The values describe the call this process runs, so none of them
is propagated to remote calls. A nested unit of work (`asl.fork`: a WebSocket message, a GraphQL
resolver, a stream message, a bulk sub-request) starts with the values of its parent and writes
its own over them. Values known only at the end (a status, an exit code) are written then.

`setAll` writes several fields at once and writes none when one of them fails its rules:

```ts
messaging.setAll({ system: 'kafka', destination: 'orders.order-created', attempt: 1 });
```

Big objects of a transport (the request, the message, the connection) never go into the context:
they stay in the handler context with `ctx.setLocal(HTTP_REQUEST, request)`, which `ctx.get` and
`ctx.find` read first (common-t253).

Every transport with a caller's request also sets `CALL_REQUEST` (`CallRequest`: the headers, the
query and the client's address): the HTTP server for each call, the WebSocket server for each
message, from the upgrade request of its connection. Middleware that reads credentials or the
caller's headers (the schemes of `@Authenticate`, the caller enrichers) reads only it, so it works
on every such transport and depends on none.

`CallRequest` has two addresses. `peer` is the one no header can change: the remote address of the
connection, or what a function platform's own front end saw; everything that trusts an address
reads it (the rate limit and the address lists of `@leyyo/caller-ip`, which walks `X-Forwarded-For`
and `Forwarded` itself and only from trusted proxies; the trusted gateways of
`@leyyo/caller-gateway`). `ip` is what the framework reports, which follows its trust-proxy setting
(the left-most `X-Forwarded-For`, chosen by the client, when that is on): for logs only.

## Across services

Transports carry two things of a context to the next service; services never write them (common-t929):

- The correlation id: `correlation.fromHeaders` / `toHeaders` for HTTP (`Correlation-Id`, renamed
  or turned off by `CorrelationConfig`), `correlation.fromEvent` / `toEvent` for the headers of
  brokers and pub/sub (always `correlation-id`; common-t387). An incoming id is taken only when it
  is well-formed: 1 to 128 characters, each a letter, a digit or one of `_ . : -` (a UUID, a W3C
  trace id, `req-42`). Any other value (2,000 characters, `<b>`, a space) is replaced by a new id,
  and one debug line of `leyyo.core.Correlation`, "a malformed correlation id was replaced", says
  so for every transport (the HTTP server writes none of its own): `header`, `length`, `start` (the
  first 64 characters as sent, only control characters escaped, so a search for the caller's id
  finds it) and `correlationId`, the new id of the call (common-t1837, server-t488).
- The fields marked `propagate`: `propagation.toHeaders(headers)` writes them into the W3C
  `baggage` header, one entry per field (its FQN, its value as percent-encoded JSON), after the
  entries already there; `propagation.fromHeaders(headers)`, inside the new context, reads the ones
  it knows through the checks of their rules (type, kinds) and skips the rest. The same header
  serves HTTP and events. `propagation.onOutbound(callback)` runs a callback first in every
  `toHeaders`, so a package can make a field only when a call leaves (the level roll of
  `@leyyo/log-levels`, common-t1853).
- Whom the baggage is taken from is decided in one place (2026-11-20, common-1777): an inbound
  transport calls `propagation.fromInbound(headers, { trusted })`, which reads the caller's trace
  context always (common-t1691) and the baggage right away only from a trusted network,
  `propagation.isTrusted(trusted)` (common-t927): the transport's own setting
  (`isBaggageTrusted` of its setup or its config, e.g. `SERVER_IS_BAGGAGE_TRUSTED`) when it has
  one, else whether the call's kind is in `PROPAGATION_TRUSTED_KINDS` (`PropagationConfig`,
  `;`-separated: `event;grpc`; a job of `@leyyo/queue` is `queue`, one of `@leyyo/delayed`
  `delayed`, apart from a broker's `event`, common-t1891; once running, the start warns for a kind
  of the list no call has, `leyyo.core.propagation.unknown.kind`, and a job whose baggage is held
  while `event` is trusted and its own kind is not warns once,
  `leyyo.core.propagation.job.untrusted`, common-t1901), else not. Otherwise the baggage is held until the call proves to
  come from a service: when `@Authenticate` of `@leyyo/security` verifies a machine token (the one
  `@RequireM2m` accepts) it calls `propagation.trustCaller()`, which reads the held baggage then.
  A user's token or none leaves it out, whatever the network, so an outside caller that reaches an
  inner service sets nothing. Trusting the network is the explicit option, for transports without
  tokens (events) or a mesh that admits only services; nothing is trusted by default.
  `fromHeaders` stays the read of a source already known to be trusted.
- The same answer decides what an error answer shows (`propagation.isFromPlatform`): only a caller
  inside the platform (a trusted network or a machine token) gets `services`, the services the
  error went through (`ERRORS_SERVICES_MAX` of them); an outside caller has the correlation id and
  finds the chain in the logs with it (nvl-t483).
- Every propagated field is bounded (common-1790): its texts by `maxLength` and its lists and maps
  by `maxItems` in its rule (`{ type: 'leyyo.core.PlainText', propagate: true, maxLength: 36 }`),
  a nested DTO by the rules of its fields (`PlainText<{ max: 64 }>`, `@MaxLength`, `@MaxItems`),
  numbers, flags, dates, enums, literals and fixed formats (UUID) by their type. A value past its
  rule's limits is refused when set (`leyyo.core.asl.over-limit`) and skipped when the baggage
  suggests it. The worst case is counted in header bytes, not characters: JSON first, then
  percent-encoding, so a UTF-16 unit of a text counts 9 bytes, plus the key (the FQN), `=` and
  `,`. At start (and for every unit loaded later) the sum over every propagated field of every
  rule set of the process must fit `PROPAGATION_MAX_BYTES` (4096 by default, at most 8192: the
  header also carries OpenTelemetry's entries and those of the services before);
  an unbounded field is `leyyo.core.propagation.unbounded`, a sum past the budget
  `leyyo.core.propagation.over-budget`, each naming every field (and its bytes).
  `baggageBudget.sizes()` lists them. The core's own fields take `leyyo.core.Call.language` (8)
  and `locale` (35, the length BCP 47 asks every implementation to take). `toHeaders` still
  leaves out an entry that would take the whole header past 8192 bytes, with the warning
  `leyyo.core.propagation.header.full`.
- A hidden 5xx answers `leyyo.core.InternalError`, a hidden 503 `leyyo.core.ServiceUnavailableError`
  and a hidden 504 `leyyo.core.GatewayTimeoutError`, each without params (`HIDDEN_ERROR_NAMES`), so
  a caller can tell "try again" from "broken" by name alone (nvl-t492).
- Values read from the baggage are suggestions, kept in an inbound layer of the context: a field
  reads the local value when the service set one, else the inbound one, else its default, and
  `toHeaders` carries an inbound value on to the next hop until a local one replaces it. An
  inbound value never freezes a `setOnce` field: the first local set (the tenant or the caller
  identity written by the authentication) replaces it and only then freezes the field
  (common-t922). A later
  local set throws `leyyo.core.asl.set-once` (also in a fork) instead of overwriting: the tenant or
  the identity the call started with stays for the whole call, so code further down cannot switch
  the rest of the call to another one without it showing. The call's
  language and locale from the baggage go through the language policy like `callLanguage.set`;
  a tag it does not accept is dropped. Other fields get such a check with
  `aslInboundFilter(ruleSet.tokens.field, (value) => kept ?? undefined)`, set next to their rule
  set.
- Personal data never travels this way: `defineAslRules` refuses a field marked both `pii` and
  `propagate` (`leyyo.core.asl.propagate-pii`; common-t256). A field marked `secret` (a token, a
  key) is masked like `pii`, also where a log schema reads it clear (`read(key, { isClear: true })`),
  and is refused with `propagate`, `render` or `attribute` (`leyyo.core.asl.secret-leaves`); the
  levels per call of `@leyyo/log-levels` refuse it as a condition (log-69). A field marked
  `isUnbounded` (the id of a user, an order or a call) has no small set of values, so it is never a
  dimension that keys a cache: the variations of `@leyyo/i18n-client` refuse it.
- The trace context, when a tracer is plugged in (below): `propagation.toHeaders` writes the W3C
  `traceparent` of the active span, `propagation.fromHeaders` keeps the caller's as the parent of
  the call's span.
- The deadline of a call (`callDeadline`, 2026-12-02): `Request-Timeout`, the time the caller
  still waits, in seconds with up to three decimals (`2.5`). The header name is the one of
  draft-thomson-hybi-http-timeout, the only HTTP draft for it (an expired one; gRPC's
  `grpc-timeout` is the model, Envoy and Linkerd use names of their own); the decimals give
  `grpc-timeout`'s millisecond precision. `callDeadline.fromInbound(headers)` sets the deadline of
  the call (an earlier one stays: a deadline only gets shorter), `remainingMs` is the time left,
  `signal` aborts with `CallDeadlineError` (504) when it passes (its timer is made on the first
  read), and `toHeaders(headers, limitMs)` writes the smaller of the time left, the sender's own
  timeout and a value already there. The HTTP server of leyyo/server-mono reads it into the call
  and its `ctx.signal`, the client of leyyo/http-mono sends it; the gRPC, WebSocket and broker
  transports do not carry it yet.
- The deadline of a message (common-t2028, common-t2029): an event of a broker or a job of a queue
  waits for a time nobody knows when it is written, so a time left read at delivery would grow by
  the wait. A message carries a time instead, the `Deadline` header, ISO 8601 in UTC
  (`2026-12-19T10:15:00.250Z`). `callDeadline.toMessage(headers, at)` writes it from the time the
  publisher gives for that message (a `Date` or epoch milliseconds; anything else is
  `leyyo.core.call-deadline.invalid-time`), never from the deadline of the call that publishes: a
  job enqueued by a request is meant to outlive it. `callDeadline.fromMessage(headers)` reads it at
  delivery into the deadline of the call (and its `signal`) and answers the milliseconds left: `0`
  is a message past its deadline, which the transport does not run; `undefined` a message without
  one. A transport offers it as an option of its publish; none does yet.
- The signal of a call (`callSignal`, http-324): a handler puts its `ctx.signal` (aborted on a
  `@Timeout` 504 or a caller that went away) into its context, so `callSignal.signal` reads it
  anywhere the call runs, also in work the handler starts. An outgoing call given no `signal` of
  its own takes it (the client of leyyo/http-mono), so work for a caller that left is canceled
  without passing `ctx.signal` on by hand.

### Header aliases

Leyyo's own request headers carry no `X-` (RFC 6648): `Correlation-Id`, `Idempotency-Key`,
`Api-Key`, `Csrf-Token`, `App-Expected-Version`, `Request-Timeout`. `headerAliases` reads their
`X-` forms too (`X-Correlation-Id`), and a provider in front of the service renames a header with
`headerAliases.rename('X-Acme-Tenant-Id', 'Tenant-Id')`; a package adds its own names with
`headerAliases.own('Tenant-Id')`. `correlation.fromHeaders` reads the correlation id through it
before any middleware runs; the HTTP server renames the headers of a request once, when it comes
in (`headerAliases.normalize`), so middleware and handlers see only the plain names (the plain name
wins when both came). Answers and outgoing calls write the plain names only. `Caller` has no alias:
only the gateway writes it, and a gateway that strips a client's `Caller` would let an `X-Caller`
through.

## The project group

`systemInfo.project` is the project group of the application: the services of one group share
it (`gateway` for `gateway-service` and `gateway-manager`), so code names permissions of its group
as `this:<action>` and the security package reads them as `<project>:<action>`.
`readProject(dir)` takes the first that is given: `"leyyo": { "project": "gateway" }` in the
package.json (a package outside a monorepo, or one of another group), the monorepo it is built in
(`{name}` of `{name}-mono`), or `project` of `dist/leyyo.summary.json`, which the build
(`@leyyo/build`) writes beside the manifest, since a running image has no monorepo (see "What the
start reads of a build").

## Traces

`tracing` gives every handler call a span when a tracing package has plugged in its tracer
(`@leyyo/app-otel` of leyyo/app-mono does it when the application imports it); without one
nothing happens and nothing is loaded. `compileHandler` starts the span after the transport's
`prepare` (which reads the caller's `traceparent`), runs the handler with it active, so the spans
of the libraries below it are its children, and ends it with the outcome. The span's attributes
are the call fields whose rule names an OpenTelemetry `attribute`, never personal data
(`defineAslRules` refuses `attribute` with `pii`: `leyyo.core.asl.attribute-pii`; common-t256):

```ts
export const httpCall = defineAslRules<HttpCallFields>('leyyo.server.HttpCall', {
  method: { type: 'leyyo.core.PlainText', attribute: 'http.request.method' },
  route: { type: 'leyyo.core.PlainText', attribute: 'http.route' },
});
```

The same names go to every log line: `callAttributes` reads the call fields that name an
`attribute`, once, for both, so a value never has two names (common-t1089, common-t1090). A log line carries them in
`attributes` (ECS writes them as its fields, `http.route`, `url.path`...), and its context gives
`kind` and `correlationId`, which the span carries as `ctx.kind` and `ctx.correlationId`. A schema's
`mapContext` is for the application's own values only: reading a field that names an attribute
there is refused (`leyyo.core.log.attribute-mapped`, noted on the line).
Its `read` masks a value the call marks as personal data; `read(key, { isClear: true })` gives it
clear for that mapping only (an opaque user id kept filterable), and the same value elsewhere on the
line stays masked (common-t1798).

Log lines written in a span carry its `traceId` and `spanId` in their context. A transport that
runs a unit of work without `compileHandler` (a GraphQL operation) starts and ends its span with
`tracing.start(name)` and `tracing.end(span, error)`.

`tracing.idsOf(headers)` names the trace id and the span id that incoming headers carry, as the
tracer reads them (`CallTracer.idsOf`, with its own propagators), without a context: a transport
that correlates a call by its trace id asks before the call has one (the Cloud Run functions
provider of leyyo/server-mono). It answers `undefined` without a tracer, with a tracer that does
not implement `idsOf`, for headers without a trace, and for a tracer that throws on them, which is
logged once (common-t2026, common-t2027).

## The language of a call

`callLanguage` holds the language of the running call; a caller middleware sets it from
`Accept-Language` (`callLanguage.set('tr-TR')`), everything else reads `callLanguage.value`, which
falls back to the default (`en`, or `callLanguage.setDefault('tr')` at startup). It lives in the
context as `leyyo.core.Call.language`, the full tag as `leyyo.core.Call.locale`.

`languagePolicy` decides which tags a call can carry. `callLanguage.set(tag)` asks it
(`languagePolicy.accept(tag)`): the accepted tag becomes `callLanguage.locale`, its language subtag
`callLanguage.value`; a tag the policy refuses is a `DeveloperError`
(`leyyo.core.language.invalid`). A language that comes as data rather than from code (a user's
stored preference in a job, a message's header) is set with `callLanguage.prefer(tag)`: the
accepted tag, else the nearest one (`negotiate`), else none, and the call keeps its language; it
never throws for the tag, so a job is not tried again for a language the service cannot take and
its mail goes out in the default language (i18n-140, common-t1913). Middlewares pick a caller's tag with
`languagePolicy.negotiate(acceptLanguage)` (by `q`, then by order). The default policy takes ISO
639-1 languages only: `tr-TR` gives `tr`, `fil` is refused. With `@leyyo/common-i18n` and text
files of the application, its `negotiate` gives only their languages and the default
(`languagePolicy.limitDefault`, nvl-1033, common-t2255): a caller asking for `de` of an application
with English and Turkish texts gets the default language, its formats and its `Content-Language`,
not English texts under German formats. A tag set by code or config (`accept`) is not limited. A
locale package
(`@leyyo/i18n-locale` of leyyo/i18n-mono) puts its own in place once at startup
(`languagePolicy.use(policy)`; a second one is `leyyo.core.language-policy.repeated`), and calls
then carry `pt-BR`, `zh-Hant` or `en-x-foo-bar` in `locale` and `pt`, `zh`, `en` in `value`.
Texts, error texts, formats and `Content-Language` read `callLanguage.locale`; code that knows
only languages keeps reading `value`.

`errorI18n` holds the process's source of translated error texts, and `errorI18n.localize(error)`
answers the error's message in the call's locale, or its own message when there is no text. An
application imports `@leyyo/common-i18n`, which makes itself that source, and writes its texts into
`src/assets/i18n/{language}.json`, a key per error class below `<package FQN>.error`:

```json
{ "velo.sales.error": { "OrderLockedError": "Sipariş {{orderId}} kilitli" } }
```

For a source of one's own, implement `ErrorI18nSource` and set it once at startup. It is asked with
the FQN of the error's class and then its name; a fallback (`tr-TR` to `tr`) is the source's own:

```ts
const source: ErrorI18nSource = { text: (key, locale) => store.find(locale, key) };
errorI18n.use(source);
```

## Developer errors that guide

A `DeveloperError` tells the developer what to do, not only what went wrong, in four parts: the
message (what happened, with the application's own names), `where` (the line of the
application's code, found in the stack, outside leyyo and `node_modules`), the `hint` param (why:
the rule in one sentence) and the `fix` param (how: a snippet or the choices). The text log of a
developer machine prints them under the error:

```text
12:03:41.002 ERROR OrderController  handler failed
  DeveloperError [leyyo.core.handler.invalid-output, developer]: OrderController.get returned a value that does not match its @Output
    where: src/orders/order.controller.ts:42
    hint:  The handler's return value is cast to its @Output type; ...
    fix:   Fix in what OrderController.get returns, or in its @Output type:
           $.total: expected number, got string
    docs:  https://leyyo.dev/e-leyyo.core.handler.invalid-output/
```

The block prints each part under the name of its param (`hint`, `fix`), so code that reads
`error.params` finds what the developer saw.

An answer that contains itself is `leyyo.core.handler.circular-output`, with its `path`
(`$.bike.shop`) and the `target` it points back to (`$`), also under an `@Output` type: the type
check would fail it deep down as a mismatch, so a failed check looks for a cycle first; an answer
that fits pays nothing for it (common-t1885).

**Behaviour change (2026-12-25):** an answer typed `object` leaves out the fields that never leave
(`@Exclude`, `@Secret`, a view or a field rule of the caller) of every DTO in it, as an answer typed
with the DTO does; it sent them before. This holds in lists and plain objects, inside an instance of
a class that is no DTO, and in what a `toJSON` answers: it is asked of the object itself, may read
every field, and its answer loses the fields that never leave.

**Behaviour change (2026-12-25):** a type made from a DTO class takes the decorators of the
properties it has, as a subclass does: `PickType`, `OmitType`, `PartialType`, `RequiredType`,
`MergePatchType`, `IntersectionType`, their type expressions (`Partial<velo.Order>`), and an
interface or an `@Infer` class whose record in `types.json` extends the class. Before,
`registry.decoratorsOf` found none there, so a field rule such as `@CanView` was lost and the field went out. An
interface that extends a class also takes the validators and pipes written on its properties
(common-t2222 to common-t2227).

- Decorators of the class itself are not taken: `PartialType(Order)` of an `@Entity` is no second
  entity. Decorators with `inherit: 'none'` are not taken either.
- `registry.classesBy` finds the class a decorator is written on, not the types made from it.

`where` of a mistake in a decorator is the line of the class, not of the helpers a compiler
writes on top of the file to run decorators (tsc's `__esDecorate`, `__runInitializers`,
`__decorate`; esbuild's `__decorateElement`): their frames are skipped. With source maps on
(`node --enable-source-maps`) Node maps the frames itself, so `where` is the line of the `.ts`
file; without them, a compiled file with its map next to it (`order.dto.js.map`: `sourceMap` of
tsc, esbuild's `--sourcemap`) is mapped by `where` itself, read only on the way to a mistake
(common-t1880), else it is the line of the compiled file. A member decorator knows only its member, so
`leyyo.core.decorator.conflict`, `leyyo.core.decorator.repeated` and `leyyo.core.dto.no-type`
name the class from the stack when it holds it (tsc runs member decorators in a static block of
the class: `OrderDto.total`); under esbuild they name the member alone (common-t1838,
common-t1839).

On a developer machine (`IS_LOCAL`) `@Injectable` and `@Inject` record the line of the class they
decorate, and `leyyo.core.di.no-provider` names it: the `file` param, `where`, and the message
(`... required by the @Inject accessor Templates.mailer (src/mail/templates.ts:12)`). A server
records nothing, as reading the stack at every decoration costs (common-t1841).

The JSON log keeps `where`, `hint` and `fix` as fields. They never hold values that may be
personal data or secrets: keys, field paths and type names only (common-t390, common-t391).

The text log shows the causes of an error too, nearest first, each under the error as
`caused by: <name> [key, group]: <message>`; a developer error among them keeps its `where`,
`hint`, `fix` and `docs` lines, and the stack of the error follows the causes. So a developer error
that another error wraps still tells what to do: a config that cannot load inside a lifecycle hook
fails the hook with `LifecycleHookError`, and its `ConfigLoadError` names every key to set under
it:

```text
12:03:41.002 ERROR leyyo.core.Lifecycle  application start failed  durationMs=38
  leyyo.core.LifecycleHookError: bootstrap hook Fleet.open failed
  caused by: leyyo.core.ConfigLoadError [developer]: Config could not be loaded
    hint:  The config is checked as a whole at start; every key that does not fit is listed, so one run shows them all.
    fix:   Correct these keys (environment, .env or the config files), or unset them for their defaults:
           SC_POSTGRES_HOST: ...
    at Fleet.open (src/fleet.ts:12:12)
```

- A cause that is not a developer error gets its head line only; one an earlier line already
  wrote (`alreadyLogged`) is left out.
- An error that an earlier line wrote in full is written again short: its name and message, with
  `alreadyLogged: { logger, count }` instead of the stack and the causes. `logger` is the one that
  wrote it first, `count` the times it has been written so far, this line included (2 on the
  first repeat). Look for the first line of that logger for the stack.
- At most 10 causes are written; the rest are counted on one line, `caused by: …: [+3 more]`.
- The JSON log carries the same causes in the `causes` field of the error.

#### A wrapped error that is not a Leyyo error

`BaseError.from(e)` (and `cast`) of an error of Node.js or of a library moves the own fields of
that error into `sensitive`: they may hold connection strings, queries, their parameters, headers
or tokens, and nobody chose them to be logged. A few fields only say what failed and where, and
hold no data of a call; a line writes those (common-1747):

| Field             | Example         | Logged | Why                                                      |
| ----------------- | --------------- | ------ | -------------------------------------------------------- |
| `code`            | `ECONNREFUSED`  | yes    | the kind of failure; a library's own code, never leyyo's |
| `errno`           | `-61`           | yes    | the number of that code                                  |
| `syscall`         | `connect`       | yes    | the call of the system that failed                       |
| `address`, `port` | `10.0.3.7:5432` | yes    | the server it tried to reach                             |
| `hostname`        | `db.internal`   | yes    | the name a DNS lookup could not find                     |
| `path`, `dest`    | a file          | no     | a path may name a user or an uploaded file               |
| anything else     | `query`, ...    | no     | a driver's or a client's data                            |

They are written in the `fields` of the error's `causes` entry (or of the error, when it is logged
without a wrapper), masked like the fields of a line, so a value seen as personal data is masked
there too; the text log puts them after the message: `caused by: Error: connect ECONNREFUSED
10.0.3.7:5432 (code=ECONNREFUSED errno=-61 syscall=connect address=10.0.3.7 port=5432)`. They
stay in `sensitive` as before, never in `params`, so they never reach an answer, and `code` is not
the code of the leyyo error (errors are told apart by their class). Only strings and numbers are
taken. A cause raised inside Node itself (`node:net`) has only `node:` frames, which the stack
leaves out elsewhere; its "Caused by" section keeps its first three, so the place it failed shows.

#### Params only the log shows

The params under `$internal` (an object) are written by the log as params of the error, beside
the others, while `toPublicJSON` leaves them out like every reserved `$` param: what only the
service's operators should read never reaches the caller. The HTTP and gRPC clients put the address
they called and the call's duration there (`url` or `target`, `durationMs`, `durationKind`), so an
error a handler passes on never tells its caller where this service called or how long it took
(http-323, common-t1974):

```ts
throw new NotFoundError({ orderId, $internal: { url: 'https://orders.internal/orders/7' } });
// log:    params { orderId: 7, url: 'https://orders.internal/orders/7' }
// answer: params { orderId: 7 }
```

A param of the same name outside `$internal` wins in the log. Personal data under `$internal` is
masked in the log as any param is.

A placeholder of such a param (`GET {{url}} did not answer`) is filled in the error's own `message`
and in the log. In every text a caller gets, the public JSON and the localized texts, it is dropped
with one space beside it: `GET did not answer` (common-t2114). For an error revived from another
service, which came without its `$internal`, a localized text drops every placeholder without a
param (common-t2115).

- Every line is escaped on its own, so a message or a fix never forges a line (common-t1692).

A key of leyyo (`leyyo.*`) has a page of its own on the site, `https://leyyo.dev/e-<key>/`: what
happened, why, how to fix it and the tests that show it (an agent reads its `.md` twin). The error
and the warning carry it as `address` (`DeveloperError.addressOf(key)` for a key alone), the JSON
log as the `address` field, the text log as the `docs:` line and `.TODO.md` under the heading. It
is never part of the message or the params, so neither changes; an application's own key has
none (common-t1314).

On a developer machine (`IS_LOCAL=true`) every developer error that reaches a log line (also as a
cause of the logged error) and every developer warning goes to `.TODO.md` in the folder the
application runs from, through one sink (`developerTodos`, common-1719): the key, `where`, the
hint, the fix, the params with the sensitive values and the stack. One mistake is one entry per run
(by its key, place and message), so a call that fails each time writes it once; what is found
before the config is loaded waits for the start, which deletes the file of the last run first. A
start whose config cannot load (a wrong value of the environment, `ConfigLoadError`) writes its
error there too, with `IS_LOCAL` read from the sources as they are (common-t1879). A server writes
nothing.

Its key (`leyyo.core.handler.invalid-output`) is `error.code`, kept in `$code`; it is the only
code an error has. Other errors have no `code`: they are told apart by their class, and their
texts are found by its FQN or name.

### Developer warnings

A `DeveloperWarning` has the same parts for a mistake that does not stop the code; it never
extends `Error` and is never thrown (common-t397). `developerWarnings.warn(key, message, { hint, fix }, target)`
logs it at `warn`, once per key, place and message (common-t398, common-t401), and the text log
prints the same block:

```text
12:03:40.120 WARN  leyyo.core.DeveloperWarning  developer warning
  DeveloperWarning [leyyo.core.override.empty, developer]: PriceOverrider writes no member of PriceService
    where: src/main.ts:12
    hint:  An overrider replaces its target everywhere the container resolves it; ...
    fix:   Write again the @Overridable members of PriceService that PriceOverrider should change, ...
    docs:  https://leyyo.dev/e-leyyo.core.override.empty/
```

Its key is dot case, lowercase words joined by `.` (`leyyo.core.config.unmatched`); a key with a
`-` or a capital is a `DeveloperError` (`leyyo.core.warning.invalid-key`). The keys of developer
errors stay kebab (`leyyo.core.dto.no-type`), so the two are never mixed up (common-t400).

The core warns, at start unless the row says otherwise, for:

| Key                                   | When                                                                                                                                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `leyyo.core.settings.unmatched`       | a settings file names an FQN that no `@Settings` class has                                                                                                                                                                       |
| `leyyo.core.config.unmatched`         | a key with the prefix of a config section matches no field; not a key of a driver the process does not load (`QUEUE_BULLMQ_URL` next to `QUEUE_PGBOSS`)                                                                          |
| `leyyo.core.config.alias.differs`     | a config key and its alias both have a value, and they differ                                                                                                                                                                    |
| `leyyo.core.security.none`            | nothing fills `permissionCheck` and `fieldGuard`, and a handler a caller reaches is not `@Public` (jobs, events and cron runs are not counted, nor a handler whose middleware is tagged `secures-itself`, like `@VerifyWebhook`) |
| `leyyo.core.override.empty`           | an `@Overrider` writes no member of its target                                                                                                                                                                                   |
| `leyyo.core.check.answer`             | a check (`defineCheck`) answers something else than a boolean, at the call: it refuses, also for a truthy value                                                                                                                  |
| `leyyo.core.hub.signature.none`       | the hub takes downstream messages without a signature                                                                                                                                                                            |
| `leyyo.core.hub.signature.shared`     | the hub checks downstream messages with a shared key                                                                                                                                                                             |
| `leyyo.core.messaging.policy.outside` | a messaging target is used outside its policy                                                                                                                                                                                    |
| `leyyo.core.types.major.differs`      | an installed types package has another major version than its referrer expects                                                                                                                                                   |
| `leyyo.core.lazy.loaded.at.start`     | a class marked `@Lazy()` is loaded at start: it has no record, or another module imported its file (see "Lazy classes from records")                                                                                             |
| `leyyo.core.deprecated.used`          | a class or member marked `@Deprecated` is used, at the use and not at start: called, made by the container, carried by an input (see "Deprecating an API")                                                                       |

**A hub without a key in production.** A hub area that listens (it has downstream channels or a
resync, and the hub has a transport for it) with no key to check the messages
(`HUB_VERIFY_KEY`, `HUB_SIGNING_KEY`, or a key of its own area) would take commands from anyone
who can publish to the transport: they change log levels, watched errors and config values. In
production the start stops instead, with the `DeveloperError` `leyyo.core.hub.signature.required`
from `hub.start()`; elsewhere it stays the warning `leyyo.core.hub.signature.none`.

- Production is `deployment.environment === 'production'` (`hubSigning.isKeyRequired`):
  `DEPLOY_ENV`, else `NODE_ENV`, of the loaded config or of the process, and `production` while
  neither states it, so a process that forgot the key stops too (review 2, 01c-02, 2026-12-02).
- A local run is `IS_LOCAL=true` (`CommonConfig.isLocal`): it neither stops nor warns, also with
  `DEPLOY_ENV=production`.
- Without a loaded config the hub stops by the process's environment and does not warn.
- A command that still reaches a process without a key in production is refused as `unsigned`
  (`hubSigning.openCommand`, which the hub and the scheduler of leyyo/scheduler-mono use for their
  commands); `hubSigning.open` stays as it was for what services send up and for a relay that takes
  unsigned messages on purpose.
- `staging`, `test` and `development` outside a local run warn once.
- A shared (HMAC) key passes in production too, with the warning
  `leyyo.core.hub.signature.shared`; the central application should sign with an Ed25519 private
  key (`HUB_SIGNING_KEY`, PEM) and the services hold its public key (`HUB_VERIFY_KEY`).

Why it stops instead of warning: a warning in a pod's log is read after the fact, while an
unsigned command channel is open from the first second; anyone who reaches the broker or the hook
server could silence every service's logs. Staging and development keep the warning, since a
team trying the hub there may have no central application to sign yet.

`leyyo.core.lazy.stale.record` is logged later, when a lazy class loads and its declaration
differs from its generated record. `leyyo.core.isolated.loaded.in.main` is logged when a class
marked `@Isolated()` is defined on the main thread, and `leyyo.core.isolated.dto.unknown` when a
DTO crosses into or out of an isolated worker to a side that has not loaded its class (see
"Isolated workers").

Runtime states (a connection down, a probe timed out, dropped lifecycle reports) stay plain `warn`
logs.

A warning that does not apply on purpose is silenced with `@Suppress(key, reason)` on the class or
the method it is about; the warning is then logged at `debug` with the reason. It is read from the
decorator metadata, so it works from `dist` and in bundles:

```ts
@Overrider(PriceService)
@Suppress('leyyo.core.override.empty', 'a placeholder; the next major overrides calculate')
class PriceOverrider extends PriceService {}

@Config(FQN.of('DbConfig'), { prefix: 'DB' })
@Suppress('leyyo.core.config.unmatched', 'DB_LEGACY_URL is still set for the old release')
class DbConfig { ... }
```

- A class suppression covers its members; a subclass inherits it.
- Only developer warnings can be silenced: a key that is not dot case
  (`leyyo.core.suppress.invalid-key`) and an empty reason (`leyyo.core.suppress.no-reason`) fail
  when the class is defined.
- Several `@Suppress` on one target take different keys; the same key twice is
  `leyyo.core.suppress.repeated`.

A warning that names no class (settings, the security layer, the hub, messaging policies) is
silenced in the settings, with `suppress` of `WarningSettings` (`leyyo.core.WarningSettings`):

```json
{
  "leyyo.core.WarningSettings": {
    "suppress": { "leyyo.core.security.none": "an internal tool without users" }
  }
}
```

- A listed warning is logged at `debug` with its reason (`by: 'settings'`), like one under
  `@Suppress` (`by: 'decorator'`), and `emit` returns `false`.
- Every key can be listed, also one about a class; the list then silences it for every class, so
  `@Suppress` on the class is the narrower choice. When both apply, the decorator's reason is
  logged.
- A key that is not dot case or an empty reason fails the settings (`ConfigLoadError`, at start).
- The layers merge key by key (a package's file, the application's, a settings server), and a
  change while running applies to the next warning.
- The lifecycle loads the settings before it logs any warning of the start, so
  `leyyo.core.settings.unmatched` and the config warnings can be listed too. A warning logged
  before the settings are loaded (outside the lifecycle) is not silenced by the list.

A package warns about a class with `developerWarnings.warn(key, message, params, { cls, member })`.

The size of classes (public methods of a service, endpoints of a class) is not checked at start:
`leyyo/max-methods` and `leyyo/max-endpoints` of `@leyyo/cli-eslint` check it in the editor, in
`leyyo doctor` and in CI, with the limit in the project's ESLint config.

## Deprecating an API

`@Deprecated({ since, removeIn, use? })` marks a class or a public member that will be removed:
the version that deprecated it, the first version without it, and what to use instead. Keep the
JSDoc `@deprecated` tag next to it: only the tag makes the editor strike a use through, while the
decorator is what the running code, the API document and the tools read.

```ts
@Fqn(FQN)
@Injectable()
class OrderService {
  /** @deprecated Use place; removed in 3.0. */
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'OrderService.place' })
  create(input: OrderInput): Promise<Order> {
    return this.place(input);
  }

  place(input: OrderInput): Promise<Order> { ... }
}

@Fqn(FQN)
@Injectable()
class OrdersV1 {
  @Deprecated({
    since: '2.4',
    removeIn: '3.0',
    use: '/v2/orders',
    deprecatedAt: '2026-12-01',
    sunset: '2027-06-01',
  })
  list(): Promise<OrderList> { ... }
}
```

- It goes on a class, a method, a getter, a setter, an accessor or a field, once per target (common-t1693). A
  subclass of a deprecated class is not deprecated itself; a deprecated member stays deprecated in
  a subclass.
- `since` and `removeIn` are `major.minor` or `major.minor.patch` (`2.4`, `2.6.1`), and `removeIn`
  comes after `since` (`3.0` and `3.0.0` are the same version).
- `use` names the replacement: a class or member (`OrderService.place`), an FQN, or the path of a
  route (`/v2/orders`). Leave it out when nothing replaces it.
- `deprecatedAt` and `sunset` are days, `YYYY-MM-DD` in UTC, that a route sends as headers (below);
  `sunset` comes after `deprecatedAt`. Both are optional: an object deprecated by versions only
  still warns and is still marked in the API document, it sends no header.
- `details` is where a reader learns more (a migration guide): an `https:` address or a path. A
  route with days sends it as `Link: <details>; rel="deprecation"; type="text/html"` (RFC 9745 3).

The checks run when the class is defined, as developer errors:

| Key                                       | When                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| `leyyo.core.deprecated.invalid-version`   | `since` or `removeIn` is not `major.minor[.patch]` (`v2`, `latest`)                         |
| `leyyo.core.deprecated.removal-not-after` | `removeIn` is not after `since`                                                             |
| `leyyo.core.deprecated.invalid-date`      | `deprecatedAt` or `sunset` is not a day `YYYY-MM-DD`, or not on the calendar (`2026-02-30`) |
| `leyyo.core.deprecated.sunset-not-after`  | `sunset` is not after `deprecatedAt`                                                        |
| `leyyo.core.deprecated.empty-use`         | `use` is empty or blank                                                                     |
| `leyyo.core.deprecated.invalid-details`   | `details` is neither an `https:` address nor a path, or holds a space, `<`, `>` or `"`      |
| `leyyo.core.deprecated.private-member`    | the decorator is on a private member, which is removed without a notice                     |

### The warning of a use

A use of a deprecated object is the developer warning `leyyo.core.deprecated.used`, once per
object and process, naming the replacement and the line of the use (`where`; common-t1546):

```text
12:03:41.002 WARN  leyyo.core.DeveloperWarning  developer warning
  DeveloperWarning [leyyo.core.deprecated.used, developer]: com.acme.orders.OrderService.create is deprecated since 2.4 and removed in 3.0; use OrderService.place
    where: src/checkout/checkout.ts:31
    hint:  com.acme.orders.OrderService.create still works until 3.0, which no longer has it.
    fix:   Use OrderService.place instead of com.acme.orders.OrderService.create before moving to 3.0.
    docs:  https://leyyo.dev/e-leyyo.core.deprecated.used/
```

| Deprecated                       | A use is                                                                |
| -------------------------------- | ----------------------------------------------------------------------- |
| method, getter, setter, accessor | a call, a read or a write                                               |
| class                            | an instance the container makes (`new` by hand is not seen)             |
| error class                      | an error of that class made (not of a subclass)                         |
| DTO field                        | an input that carries the field (`parseInput`); the field is still read |

Its params are `name` (the FQN, `<class FQN>.<member>` for a member), `since`, `removeIn` and
`use`. The warning is written lazily, as deferred work (`backgroundWork.defer`), so the use itself
never waits for the logger (common-t1694).

The warning names the deprecated object, not the code that uses it, so `@Suppress(key, reason)`
silences it only on the deprecated class or member itself (a class suppression covers its
members). To silence it in a whole application, list `leyyo.core.deprecated.used` in `suppress` of
`WarningSettings` (see "Developer warnings").

### Values of a literal or an enum

`defineLiteral` and `defineEnum` take `deprecated`: the values that still work but are going away,
by value (its text for a number), each with the options of `@Deprecated`:

```ts
defineLiteral(OrderStatusItems, FQN.of('OrderStatus'), {
  deprecated: { 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } },
});
defineEnum(Channel, FQN.of('Channel'), { deprecated: { fax: { since: '2.1', removeIn: '3.0' } } });
```

- A deprecated value stays in the list of values until `removeIn`, and it is still taken.
- An input that carries it (a call through `parseInput`, a config value) warns once per value and
  process (common-t1562): `The value legacy-hold of com.acme.orders.OrderStatus is deprecated since 2.4 and
removed in 3.0; use on-hold`. A key or an `alt` spelling that reaches the value warns the same;
  an output never warns (common-t1562).
- The checks of `@Deprecated` run on each value's options, plus
  `leyyo.core.deprecated.unknown-value` for a deprecated value that is not one of the values.
- The API documents of leyyo/doc-mono list the values in `x-leyyo.deprecatedValues` next to the `enum`.

### Config fields and renamed keys

- `@Deprecated` on a field of a `@Config` section warns once when the config sets it, naming the
  key: `The config key MAIL_SERVER sets com.acme.mail.MailConfig.server, which is deprecated since
2.4 and removed in 3.0; use host`. An unset key does not warn; the value is still read.
- A renamed key keeps its old name with `@Alias(old, { deprecated })`, the options last. The old
  key is still read, and when it is the one that gives the value it warns once, naming the
  field's own key (or `use`) as the new name; the new key never warns (common-t1565):

```ts
@Config(FQN.of('MailConfig'), { prefix: 'MAIL' })
class MailConfig {
  @Field('leyyo.core.Integer')
  @Alias('MAIL_TIMEOUT', { deprecated: { since: '2.5', removeIn: '3.0' } })
  timeoutMs = 1000;
}
// MAIL_TIMEOUT=8: "The config key MAIL_TIMEOUT is deprecated since 2.5 and removed in 3.0; use MAIL_TIMEOUT_MS"
```

- The options of `@Alias` are checked like those of `@Deprecated` when the class is defined.

### What is deprecated: `deprecations`

- `deprecations.list()` names every deprecated object loaded, each a `Deprecation`: its `fqn`,
  its `kind` (`DeprecationKind`), and `since`, `removeIn`, `use`, `deprecatedAt`, `sunset` as
  given. It is meant for the manifest (the `deprecations` list of `@leyyo/cli-manifest`), the site
  and `leyyo doctor`.
- `deprecations.log()` writes the same objects as one `info` line of the logger
  `leyyo.core.Deprecations`: `deprecated objects`, with `count` and `items` (each with its `fqn`,
  `kind`, `since`, `removeIn` and `use`); nothing when nothing is deprecated (common-t2086,
  common-t2087). It reads no file, only `@Deprecated` and the registry. Only the application calls
  it, e.g. in an `@OnReady()` hook (decided 2026-12-23); the start never does.
- A class with a class decorator (`@Fqn`, `@Injectable`, ...) is listed from its definition on. A
  class whose only decorators are on members (a plain class with a `@Deprecated()` method) is
  listed from its first instance on (a static member: from its definition), see "Classes with only
  member decorators"; one never made is not listed (common-t1956).

  | Kind                                              | Object                                      | `fqn`                                                                           |
  | ------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------- |
  | `class`                                           | a class marked `@Deprecated`                | its FQN (the class name without one)                                            |
  | `method`, `getter`, `setter`, `accessor`, `field` | a member marked `@Deprecated`               | `<class FQN>.<member>`                                                          |
  | `literal-value`                                   | a deprecated value of a literal/enum        | `<literal FQN>#<value>`: `com.acme.orders.OrderStatus#legacy-hold`              |
  | `config-alias`                                    | an old key of `@Alias(old, { deprecated })` | `<config FQN>.<field>#<KEY>`: `com.acme.mail.MailConfig.timeoutMs#MAIL_TIMEOUT` |

- `deprecations.of(cls, member?)` gives the `DeprecatedOptions` of a class itself, or of a member
  declared on it or a parent; `undefined` when it is not deprecated.
- `deprecations.toHeaders(options)` gives the headers a route sends for its deprecation, by header
  name. A server calls it for a route's options; it is empty without `deprecatedAt` and `sunset`.

```ts
const options = deprecations.of(OrdersV1, 'list');
deprecations.toHeaders(options!);
// {
//   Deprecation: '@1796083200',
//   Sunset: 'Tue, 01 Jun 2027 00:00:00 GMT',
//   Link: '</v2/orders>; rel="successor-version"',
// }
```

| Header        | From                                            | Form                                                                                      | Standard |
| ------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------- | -------- |
| `Deprecation` | `deprecatedAt`, at 00:00 UTC                    | `@<epoch seconds>`, a Structured Fields date: `Deprecation: @1796083200` for `2026-12-01` | RFC 9745 |
| `Sunset`      | `sunset`, at 00:00 UTC                          | an HTTP date (IMF-fixdate, RFC 9110 5.6.7): `Sunset: Tue, 01 Jun 2027 00:00:00 GMT`       | RFC 8594 |
| `Link`        | `use`, only when it is a path (starts with `/`) | `Link: </v2/orders>; rel="successor-version"`                                             | RFC 5829 |
| `Link`        | `details`                                       | `Link: <https://example.com/docs/orders-v1>; rel="deprecation"; type="text/html"`         | RFC 9745 |

- Only the days given become headers: a `sunset` alone sends `Sunset` alone.
- A `use` that names a class or member is no address and sends no `Link`; neither does a path with
  a space, `<`, `>` or `"`.
- An HTTP server merges the `Link` with a `Link` header of its own (a comma-separated list) rather
  than replacing it.
- `@leyyo/server` (leyyo/server-mono) sends these headers with every answer of a deprecated route,
  its errors included; a method's mark wins over its class's. The OpenAPI document of
  leyyo/doc-mono marks the operation `deprecated: true` and describes the headers in its answers.

## The environment of a process

`CommonConfig.deployEnv` (`production`, `staging`, `test`, `development`) comes from `DEPLOY_ENV`,
else `NODE_ENV`. Outside Kubernetes a process that sets neither runs as `development`, so a
developer's machine needs nothing. In a pod (Kubernetes sets `KUBERNETES_SERVICE_HOST` in every
one) neither is a developer error at start, `leyyo.core.environment.unset`: a pod states its
environment, since the labels of logs, metrics and traces would otherwise read `development` (every
decision already counts an unstated environment as production, below). Set `DEPLOY_ENV` in every deployment (env or ConfigMap). With `production`
a listening hub needs a key to check its commands (`leyyo.core.hub.signature.required`, see
"Developer warnings").

`CommonConfig.deployEnv` is for labels (logs, metrics, traces) and the file of the environment
only. Every decision reads `deployment.environment` instead: the stated environment, and
`production` while neither key is set. That covers the security checks, the hub's key gate and
its commands, the schema at start (`schemaSteps.isOnStart`), the seeds of leyyo/migrate-mono and
the host-key check of leyyo/legacy-mono's SSH (review 2, 02a-02, 2026-12-02). A process that forgot the key outside Kubernetes keeps the
developer conveniences of `development` but not its openings: routes without security stay closed,
and the metrics, the API document and GraphQL introspection need their tokens. Its start logs a
warning; `npm run dev` of `leyyo new` states `DEPLOY_ENV=development` when the shell and `.env`
state nothing.

## The config of a start

`lifecycle.start()` checks the whole config before the first driver opens: every section that
`config.load()` builds, and the on-demand section of every driver given a config reference with
`.configure(X_CONFIG)` (a fork of it under another name too), also one whose connection opens only
on its first use. The problems of all of them come in one `ConfigLoadError`, one item per problem,
so a pod started with half its environment names every missing key of the application, the infra
packages and every configured driver in one start. When the config was loaded before the start
(`config.load({ env })`), the start builds only the sections of the configured drivers that are not
built yet, again in one pass.

`config.load()` alone never builds an on-demand section: a driver that is imported but never
configured makes no key required, and its section is built on its first read (common-t305,
common-t306).

A config reference that a driver cannot read is a developer error of the core, with the same key in
every area (`sourceSettings` of `.configure(...)` in the data source setups):
`leyyo.core.config.no-config` when the setup is built and the driver has no config (it takes options
only) or, for a name other than the default, its config is not a `@Config` class;
`leyyo.core.config.wrong-config` when the options are read and the reference names another section
than the driver's own config. Both carry `area` (`sql`, `cache`, ...) and `name` (the instance) in
their params; `wrong-config` adds `expected` and `actual`, the two config classes.

```ts
// main.ts
await lifecycle.start();
```

A failed start shuts down what it created, moves the lifecycle to `failed`, and is logged once by
`leyyo.core.Lifecycle` at `error` as `application start failed`, with `durationMs` and the error;
then the error is thrown on. An entry point that only awaits the start, as above, ends with exit
code 1 and no uncaught trace (`handleUncaught` writes no second line for it); a caller that catches
the error keeps its process. A run of `leyyo run` logs `task failed` instead and exits with 1.

The lines written before the config loads, or after it failed to load (the line of a start that
failed on config), come in the format the logger picks once it is loaded: `LOG_FORMAT`, else
`text` under `IS_LOCAL` (a developer machine), else `json`. The two keys are read from the config
sources as they are then (`config.$leyyo.peek(...)`, which builds a section without loading it),
so a key given in the environment or in a file of `config/` counts though the config failed. A
start that fails on config on a developer machine so writes the text block: the head line, the
`ConfigLoadError` with its group, its `hint` and `fix`, and every missing key; with
`LOG_FORMAT=json` it is one JSON line. A format set in code (`setFormat`) wins as always (common-t842). The
stacks of these lines are shortened only when `@leyyo/log-stack` is installed, as any other
line's.

**Behaviour change (2026-12-25):** a secret key that a later source clears stays cleared, with the
rank of the source that cleared it; before, the value of a lower source came back. In log lines
binary data is written as its size (`[Bytes: 1024]`), and an error without a text message as `an
error without a message was logged`.

## Checks after the ready hooks: `@OnVerify`

`@OnVerify()` marks a method that checks what the start registered, once everything is registered.
It runs in the `ready` state, after every `@OnReady` hook of every class and after the loads they
deferred (`lifecycle.defer(...)`, units loaded by them), and before the hub starts and the
application counts as `running`. `verify` is a stage of the hooks, not a state of the lifecycle:
the hook's `HookCall.stage` is `verify`.

```ts
@Injectable()
class RelationCheck {
  @Inject(RelationSources)
  accessor sources!: RelationSources;
  @Inject(Relations)
  accessor relations!: Relations;

  @OnVerify()
  check(): void {
    for (const relation of this.relations.list()) {
      if (!this.sources.has(relation.source)) {
        throw new DeveloperError('com.acme.relation.unknown-source', `${relation.name} names no source`, { ... });
      }
    }
  }
}
```

An `@OnReady` hook would run too early for such a check: a source registered by another class's
ready hook, or by a unit that hook loads with `lifecycle.defer`, would not be there yet whatever
the order of the classes.

- Every `@OnReady` hook ends before the first `@OnVerify` hook starts. The verify hooks run among
  themselves in dependency order; `after` and `before` order them only against other verify hooks.
- Like the other hook decorators it goes on a public instance method of an `@Injectable` class,
  and takes `{ timeoutMs, after, before }`.
- A verify hook checks; it opens nothing and registers nothing (what it registered would miss the
  verify hooks that ran before it).
- A throw or a timeout stops the start like a failing ready hook: `LifecycleHookError` with
  `stage: 'verify'` and the member, the instances created so far are shut down, and the state is
  `failed`.
- A unit loaded while the application runs runs its verify hooks right after its own ready hooks.
- A run of `leyyo run <task>` stops after the bootstrap stage, so it runs neither ready nor verify
  hooks.

## Opening ports last: `@OnServe`

`@OnServe()` marks a method that starts serving: a server opens its port there. It runs once
every check of the start passed (the `@OnVerify` hooks, the hub's start, the checks of the
registry, the unions of DTOs and the type records), right before the application counts as
`running`, so a start that fails never opens a port, not even for a moment (common-1759). The
servers of Leyyo mount their routes in `@OnReady` (the checks see them) and listen in `@OnServe`.

- The serve hooks run among themselves in dependency order; `after` and `before` order them only
  against other serve hooks; `HookCall.stage` is `serve`.
- A throw or a timeout stops the start like a failing ready hook (`LifecycleHookError` with
  `stage: 'serve'`): the instances created so far are shut down, a port opened by a serve hook
  before it is closed by its `@OnDrain` / `@OnShutdown`, and the state is `failed`.
- A unit loaded while the application runs runs its serve hooks right after its verify hooks.
- The line `application started` is logged after the last serve hook, so a route may answer a
  call a few milliseconds before it; the start's checks and the hub ran before the port opened.

## One report for the mistakes of a start

A start whose config fails (`ConfigLoadError`) also runs the checks of the classes that need no
config: the catalog's entries, the constraints of the decorators (`requiresClass`, conflicts),
the unions of DTOs and the rules of the type records. When they find problems too, the start
fails once with a `StartCheckError` ("The start found 3 problems") whose items are the
`ConfigLoadError` and each problem, so one run names them all (common-1721); when they find none
the `ConfigLoadError` is thrown as before. Every `@Inject` accessor without a provider is named
there too (nvl-1016): the accessors of the eager classes, the controllers and the policies, as the
lock checks them, all of them and not only the first. A key that a bootstrap hook would provide
is listed as well, since those hooks never ran; the next start, with the config fixed, tells it
apart. The checks that need instances (the routes of a server) run after the bootstrap, so they
show once the config is fixed. There the checks of each step are
gathered the same way (common-1775): the decorators and the providers at the lock, then the
classes loaded later, `Symbol.metadata`, the unions, the types of the handlers and the type
records before running; a step whose checks find several problems throws one `StartCheckError`,
a step that finds one throws it as it is. A unit loaded after the start gets the same checks
before its classes serve, and one that finds a problem fails the load (common-1525).

A member decorator that needs a class decorator (`@OnBootstrap()` and the other hooks need
`@Injectable()`) on a class that has none, inherited neither, fails the start among these checks
(`leyyo.core.decorator.requires-class`): no class decorator links such a class and nothing
injects it, so its hook would never run. The error names the member, its class when the stack
holds it, and the line it was written on (`Warmer.open (src/warmer.ts:12)`) (common-1779).

### Concurrent start hooks

The hooks of a stage run one after another, in dependency order (`after` and `before` move them).
A hook whose work is slow and independent (opening a connection, warming a cache) says
`concurrent: true`, e.g. `@OnBootstrap({ concurrent: true })`: the concurrent hooks next to each
other in that order run together, as long as none of them depends on another, through the
container (what one injects, directly or through other classes) or through `after` / `before`.
A hook without it waits for every hook before it and holds every hook after it, so code that
relies on the order without declaring it keeps working (common-227).

- Only the start stages take it (`bootstrap`, `ready`, `verify`, `serve`); a stop runs one hook
  after another within its shared time, and `@OnDrain` or `@OnShutdown` with `concurrent` fails
  at the definition (`leyyo.core.lifecycle.concurrent-stop`).
- Each hook keeps its own time limit. A wave waits for all its hooks; one that failed fails the
  start with the first error in the order once its wave ended, and no later hook runs
  (common-t1927, common-t1928).

## Shutdown signals

Node.js ends a process at once on `SIGTERM` when nothing listens to it, so a consumer would never
commit its offset or leave its group and a running job would be cut. The core answers the signals
itself (`shutdownSignals`, through `processHost`) from the start of the application on, while nothing else
listens to `SIGTERM` or `SIGINT`: the first signal stops every lifecycle (its drain and shutdown hooks, within
`LIFECYCLE_STOP_TIMEOUT_MS`) and exits with `0`, or `1` when a hook failed; a second signal starts
nothing new.

**Behaviour change (2026-12-24):** the signals are answered during the start and during a task of
`leyyo run` too; before, the process died at once and what it had opened stayed open on the other
side (common-t2161..t2165).

- **During the start** (`lifecycle.stop()` or a signal): the hook that runs gets its `signal`
  aborted and is left, no further hook runs, the instances created so far run their shutdown hooks,
  and `lifecycle.start()` rejects with `StartAbortedError`. It is no failure: one info line
  (`application start stopped`), no error report, exit code `0` (`1` when a shutdown hook failed).
- **During a task**: the second argument of `run(args, signal)` (the third of `run` of a
  `@Command`) aborts and the drain hooks run, so a scheduler stops its run. The task has half of the
  stop's time to end by itself. One that ends in it exits as always; one that does not is cut, its
  connections are closed and the process exits with `143`, so a Kubernetes `Job` runs it again.

The steps of a stop share its time: the hub's stop, each drain hook, the isolated workers, the
pending deferred work, each shutdown hook and the last log flush. A step without a time of its
own (a hook without `timeoutMs`) takes at most a hook's time (`hookTimeoutMs`, 10 s) and half of
what is left while other steps follow, so one hung hook ends with its share
(`LifecycleTimeoutError`) and the hooks after it still run. A hook's own `timeoutMs` holds within
what is left (a scheduler waiting for its runs). Whoever owns the process's time gives it:
`lifecycle.stop({ deadlineMs })`, e.g. `@leyyo/app-infra` its force exit less a margin; the shorter
of it and `LIFECYCLE_STOP_TIMEOUT_MS` holds. `@leyyo/app-infra` takes the signals with its own drain delay and force exit, and so
does a handler of the application registered before the start; the core then stays out.
Before the ready hook of `@leyyo/app-infra` the core answers for it.

The stop logs `shutting down` and `application stopped` at info, and each of its steps at debug
as `stop step done`: the hub, every drain and shutdown hook (`stage`, `target`, `member`,
`durationMs`: a consumer leaving its group, a worker stopping, a connection closing), the
isolated workers and the deferred work (`pending` left), so `LOG_LEVEL=debug` shows where a
slow stop spent its time (common-t1887).

## Edge runtimes

The core runs on Node.js, and nothing in it ties it to `fs`, `process` or `node:crypto`: what a
runtime offers sits behind a port whose Node.js implementation is the default and does what the
core always did, so a Node.js application changes nothing (common-t1431, common-t1438).

- **Shipped files** (assets, texts, settings, `types.json`, the files of `config/`, the files of
  installed packages) are read through `packageAssets.source`, an `AssetSource`. On Node.js it is
  `nodeAssetSource` (the folders on the disk, `fs.watch` for changes); without a file system the
  application gives the bundled files before it starts. `AssetFolder.dir` and `AssetFile.path` are
  locations of the source (a path on Node.js); the application's is `assets` next to the main
  script, else the nearest one above it in the same package, so several services in one project
  (`dist/catalog/main.js`, `dist/orders/main.js`) share `dist/assets` (common-t2238). Read their
  files with
  `packageAssets.source.readText(location)` or `readBytes`, never with `fs`.

  ```ts
  import { BundledAssetSource, packageAssets } from '@leyyo/core';
  import files from './assets.generated.ts'; // { '@leyyo/core/i18n/en.json': '...', 'app/settings/default.json': '...', ... }

  packageAssets.useSource(new BundledAssetSource(files));
  ```

- **System values**: `systemInfo` is read on its first use, not when the core loads (an isolate
  has no clock and no I/O then). `nodeVersion`, `pid` and `hostname` are `undefined` without a
  process; `instance` always names the running instance (the host name, else `isolate-<id>`) and
  is what hub messages and reports call the pod (common-t1436, common-t1437). A bundle has no package.json, so the application
  gives its name and version: `runtimeInfo.use({ name: '@acme/orders', version: '1.4.0' })`.
- **Hub signatures** run on WebCrypto, which every runtime has and which is async only:
  `hubSigning.sign`, `open`, `signReport`, `openReport` and `keyIdOf` return promises, and
  `hubSigning.sendReport(transport, channel, data)` sends a report at once when no
  `HUB_REPORT_KEY` is set. The signatures are the same as before.
- **The process**: signals, the exit, the errors nothing caught (`handleUncaught`) and the uptime
  go through `processHost`; `processHost.use(isolateProcessHost)` on a runtime without them (no
  signals, an exit that does nothing, the global `error` and `unhandledrejection` events).
- **Config at the first request**: a Worker gets its variables with the first request, not in
  `process.env`. `config.load({ env })` builds the default sources from them (the files of
  `config/` with `${VAR}` and `DEPLOY_ENV` taken from them, then the variables themselves); the
  start then finds the config loaded and builds only the sections of the configured drivers.

  ```ts
  export default {
    async fetch(request: Request, env: Record<string, string>): Promise<Response> {
      if (!config.isLoaded) {
        config.load({ env });
      }
      // Every call waits for the one start, also a call that comes while it runs.
      await lifecycle.startOnce();
      return handle(request);
    },
  };
  ```

- **No module URLs**: a bundle on a runtime that gives `import.meta.url` no value (Cloudflare
  Workers) still loads: the core reads it only when it needs a file beside a module (an isolated
  worker's script), never at load (server-t478 of leyyo/server-mono runs it on workerd).
- **One start**: `lifecycle.startOnce()` starts the application unless it started or is starting,
  so every invocation calls it and the ones that come during the cold start wait for the same
  start; a failed start answers its error to every later call (common-t1710, common-t1711).
- **Work after the answer and timers**: `backgroundWork.use(isolateBackgroundWorkHost)` before the
  start, and every call opened with the platform's `waitUntil`
  (`asl.run(kind, fn, { waitUntil })`), so deferred work outlives the answer and the loops and
  retries wait for `backgroundWork.runDue()`; a platform cron hands its tick to
  `scheduledRounds.run(...)` (see "Work after the answer" and "Scheduled entry point").

What cannot run on an edge runtime by its nature is listed in `docs/edge.md` of leyyo/common-mono.

## Work after the answer

Some work need not hold up an answer (an audit write, a warning loaded lazily), and some runs
between calls (a refresh loop, the next try of a connection that failed). On Node.js both are
timers and promises nobody waits for; on an edge runtime an isolate runs only while it answers, so
the same code would be cut off. Such work goes through `backgroundWork`, whose host knows how to
keep it going where the application runs.

### `asl.defer`

Inside a call, `asl.defer(promise)` keeps work going after the answer:

```ts
@Injectable()
class OrderService {
  @Inject(AuditLog)
  accessor audit!: AuditLog;

  async place(input: OrderInput): Promise<Order> {
    const order = await this.store.insert(input);
    asl.defer(this.audit.write({ action: 'order-placed', id: order.id }));
    return order; // the answer does not wait for the audit
  }
}
```

- When the call's context was opened with a `waitUntil` (`RunOptions.waitUntil`, below), the work
  goes to it, so the platform keeps the isolate alive until it ends. Forks of the context
  (`asl.fork`) inherit it.
- Without one (Node.js), the work goes to the host, where the event loop runs it as it is.
- A failure is logged, never thrown and never an unhandled rejection (common-t1542, common-t1543).
- `asl.defer(work)` is `backgroundWork.defer(work)`; `asl.waitUntil` reads the `waitUntil` of the
  active context.

`lifecycle.defer(load)` is another thing: a load that belongs to the start, which the start waits
for and fails with.

### `backgroundWork`

| Method                                      | What it does                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `defer(promise)`                            | keeps `promise` going after the answer: the call's `waitUntil`, else the host                                      |
| `every(name, intervalMs, run)`              | runs `run` every `intervalMs` until the returned `StopWork` is called                                              |
| `retryLater(name, delayMs, run)`            | runs `run` once after `delayMs` (the next try of what failed), unless the returned `StopWork` is called before     |
| `runDue(at?)`                               | runs the loops and retries due at `at` (now by default) and resolves when they ended; only an isolate host has any |
| `use(host)` / `host`                        | the host in use, `nodeBackgroundWorkHost` by default                                                               |
| `pending` / `settle()` / `settleWithin(ms)` | the deferred work not yet settled, a promise of none left, and the same within a limit (below)                     |

```ts
const stop = backgroundWork.every('com.acme.rates.refresh', 60_000, () => rates.refresh());
const cancel = backgroundWork.retryLater('com.acme.feed.try', 5_000, () => feed.connect());
// at the shutdown hook
stop();
cancel();
```

- `{ isPending: true }` as the last argument of `every` or `retryLater` counts a run in
  `pending` while it runs, so the stop waits for a sweep or a round still writing before the
  shutdown hooks close its store (common-t1884). Leave it out for a wait that is idle or about to
  be closed (a poll, a reconnect).
- `name` says what the work does, for the log: `leyyo.core.EndpointMemory.refresh`,
  `leyyo.core.Connections.try`.
- A loop whose last run has not ended when the next is due skips that turn; two runs of one loop
  never overlap (common-t1542).
- A `StopWork` called twice does nothing.
- The core's own loops and retries run on it: the refresh of the hub endpoints (only while a hub
  transport or a hook takes them, 2026-12-23; `docs/hooks.md`, sections 7.1 and 9), the hub's retries,
  the tries of a connection that is down, the watch of the asset files, the report of dropped log
  lines, and the warnings it loads lazily.

### The two hosts

A `BackgroundWorkHost` decides how the work runs:

| Host                        | `every` / `retryLater`                                                 | `defer` outside a call           | `runDue`          |
| --------------------------- | ---------------------------------------------------------------------- | -------------------------------- | ----------------- |
| `nodeBackgroundWorkHost`    | timers that never keep the process alive (`unref`); Node.js, Bun, Deno | the event loop runs it           | does nothing      |
| `isolateBackgroundWorkHost` | no timers: each loop and retry waits until `runDue(at)` finds it due   | runs as long as the isolate does | runs the due work |

On an edge runtime the entry sets the isolate host before the application starts; a loop or retry
planned before stays on the host it was given to. Each call is opened with the platform's
`waitUntil`, and the due work runs at a call or at a platform cron (the scheduled entry point):

```ts
import { asl, backgroundWork, config, isolateBackgroundWorkHost, lifecycle } from '@leyyo/core';

backgroundWork.use(isolateBackgroundWorkHost);

export default {
  async fetch(
    request: Request,
    env: Record<string, string>,
    ctx: ExecutionContext,
  ): Promise<Response> {
    if (!config.isLoaded) {
      config.load({ env });
    }
    await lifecycle.startOnce();
    ctx.waitUntil(backgroundWork.runDue());
    return asl.run('http', () => handle(request), { waitUntil: ctx.waitUntil.bind(ctx) });
  },
};
```

- On an isolate a retry runs once; a loop missed while the isolate slept runs once, then keeps its
  interval from that run (common-t1544).
- A `waitUntil` that refuses the work (the call has ended) leaves it to the host and is logged.
- The work a host is given never rejects (common-t1543).

### Failures

Every failure is logged at `error` by `leyyo.core.BackgroundWork`, with the work's `name` and its
error, and the work goes on:

| Message                                           | Work                                                 |
| ------------------------------------------------- | ---------------------------------------------------- |
| `deferred work failed`                            | a promise of `defer` / `asl.defer` rejected          |
| `background loop failed`                          | a run of `every` threw or rejected                   |
| `planned retry failed`                            | a run of `retryLater` threw or rejected              |
| `the waitUntil of the call refused deferred work` | the call's `waitUntil` threw; the host took the work |

A loop keeps its turns after a failure; a retry that fails plans nothing by itself, its owner
decides.

### Pending work and the stop

`backgroundWork.pending` counts the works handed to `defer` (`asl.defer`) that have not settled
yet, wherever they run: on the host or in a call's `waitUntil`. The loops and retries of `every`
and `retryLater` are not counted. The gauge `background_work_pending` follows it (through
`metricFactory`, once a metrics package is plugged in). `backgroundWork.settle()` resolves once none
is pending, also the work deferred while it waits; at once when none is, and it never rejects (common-t1553).
`backgroundWork.settleWithin(limitMs)` is the same within a limit: it answers whether no work is
pending by then (`true` at once when none is, `false` for a limit of `0` or less with work
pending), and the work left keeps running. The entry of a platform that freezes the process after
its answer (AWS Lambda, Azure Functions) waits so for the work its call deferred (common-t1712).

`lifecycle.stop()` waits for it, so an audit write deferred by the last call is not cut by the
shutdown hooks that close its connection. The stop runs the drain hooks, ends the isolated
workers, then waits for the pending work before the shutdown hooks:

- It waits only while some work is pending, at most its share of the stop: a hook's time
  (`hookTimeoutMs`, 10 s by default) and half of what is left of the stop's time
  (`LIFECYCLE_STOP_TIMEOUT_MS`, or `deadlineMs` of `stop`), see "Shutdown signals".
- What is still pending then is logged in one line and the stop goes on:

  ```text
  12:03:52.410 WARN  leyyo.core.Lifecycle  deferred work still pending at stop  pending=1 timeoutMs=10000
  ```

The packages put their loops and retries on `backgroundWork` and defer the work a stop must not
cut, so it ends before the shutdown hooks close the stores it writes to:

| The stop waits for                                                                            | Package                                                            |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| a beat's takeover of dead runs, a heartbeat write, the close of a run that ignored its signal | `@leyyo/scheduler`                                                 |
| a round of the runner, of the sender                                                          | `@leyyo/delayed`, `@leyyo/webhook`                                 |
| a wake of `timerDelayer`                                                                      | `@leyyo/flow`                                                      |
| a sweep                                                                                       | `@leyyo/bucket-fs`, `@leyyo/caller-session`, `@leyyo/file-chunked` |
| a watched-error report on its way to the hub                                                  | `@leyyo/app-hub`                                                   |
| a planned write of the index files                                                            | `@leyyo/vector-faiss`                                              |
| a background move of a large subtree of record ACLs (`resume` finishes what is left)          | `@leyyo/security-entity`                                           |
| the terminate of a client whose connect failed                                                | `@leyyo/document-firestore`                                        |

A wait that is idle, or that the stop is about to close anyway, runs on `backgroundWork` without
being deferred, so the stop never waits for it (common-t1695): the next poll of the HTTP hook transport
(`@leyyo/http`), the look whether the broker is back (`@leyyo/i18n-broker`), the retake of the
listener (`@leyyo/pubsub-postgres`), the next try to listen (`@leyyo/queue-pgboss`), the next try
of the relay (`@leyyo/websocket`), the run feed's polls and the preloads of lazy jobs
(`@leyyo/scheduler-http`, `@leyyo/scheduler`), and the heartbeat and the reaper of the broadcast
queues (`@leyyo/broker-aws`).

A lease heartbeat that lives inside one call stays a plain timer: the heartbeat of a scheduler run,
the claim renew of a delayed job and of a migration lease (`@leyyo/migrate`), and the message
leases of `@leyyo/broker-aws`, `@leyyo/broker-nats` and `@leyyo/queue-aws`. It must keep beating
while the call runs, also inside the invocation of a platform cron on an edge isolate, where a loop
of `backgroundWork.every` runs only at the next tick (`runDue`) and the lease would end under the
work; the call that owns it, and so the stop, waits for it.

## Scheduled entry point

Work that runs on timers on Node.js (a scheduler's jobs, delayed jobs, the loops of
`backgroundWork`) needs a tick where there are none: a Cloudflare Workers `scheduled` handler, a
Kubernetes CronJob, Vercel Cron. `scheduledRounds` is the one place a platform cron hands its
tick to. Packages add their rounds at bootstrap; the platform calls `run`.

```ts
scheduledRounds.add('com.acme.reports', async (tick) => {
  if (tick.cron === '0 6 * * *') {
    await reports.sendDaily(tick.at);
  }
});
```

- `scheduledRounds.add(name, round)` adds a round, run at every tick, and returns a function that
  removes it. The name is unique (`leyyo.scheduler`, `com.acme.reports`); a name added already, or
  the built-in round's name, is the developer error `leyyo.core.scheduled.repeated`.
  `scheduledRounds.names` lists the rounds in the order they were added.
- A round is `(tick: ScheduledTick) => unknown`; the tick has `at` (the time the platform planned
  it for), `cron` (the pattern of the trigger that fired, when the platform gives it) and
  `deadline` (when the platform ends the invocation, when known; a round stops starting work after
  it).
- `scheduledRounds.run({ at?, cron?, deadline?, waitUntil? })` runs a tick: every round at once,
  each in a `cron` context of its own opened with the `waitUntil` given (so what a round defers
  goes to the platform), plus the built-in round `leyyo.core.background-work`, which runs the due
  loops and retries of `backgroundWork` (`runDue(at)`). `at` is now by default.
- It resolves when every round ended and never rejects: a round that throws is logged
  (`scheduled round failed`, with its `name` and `at`) and reported, and the others go on
  (common-t1545).

`run` resolves to a `ScheduledReport`:

```ts
{
  tick: { at, cron: '*/5 * * * *', deadline },
  isOk: false, // every round ended without an error
  rounds: [
    { name: 'leyyo.core.background-work', isOk: true, durationMs: 0.4 },
    { name: 'leyyo.scheduler', isOk: true, durationMs: 12.1 },
    { name: 'com.acme.reports', isOk: false, error, durationMs: 3.2 },
  ],
}
```

**A Workers `scheduled` handler.** The Worker's cron triggers (`[triggers] crons` of
`wrangler.toml`) call `scheduled`; it starts the application as `fetch` does and hands the tick
over:

```ts
export default {
  async scheduled(
    controller: ScheduledController,
    env: Record<string, string>,
    ctx: ExecutionContext,
  ): Promise<void> {
    if (!config.isLoaded) {
      config.load({ env });
    }
    await lifecycle.startOnce();
    await scheduledRounds.run({
      at: new Date(controller.scheduledTime),
      cron: controller.cron,
      waitUntil: ctx.waitUntil.bind(ctx),
    });
  },
};
```

**A Kubernetes CronJob.** The job's container runs an entry of its own: it loads the application's
classes and packages (without listening), starts the lifecycle, runs one tick, stops, and exits
with 1 when a round failed. `concurrencyPolicy: Forbid` keeps two ticks from overlapping:

```ts
// src/tick.ts
import { lifecycle, processHost, scheduledRounds } from '@leyyo/core';
import './app.ts'; // the application's classes and packages, no server listening

await lifecycle.start();
const report = await scheduledRounds.run({ cron: process.env['TICK_CRON'] });
await lifecycle.stop();
processHost.exit(report.isOk ? 0 : 1);
```

```yaml
apiVersion: batch/v1
kind: CronJob
metadata: { name: orders-tick }
spec:
  schedule: '*/5 * * * *'
  concurrencyPolicy: Forbid
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: Never
          containers:
            - name: tick
              image: registry.example.com/orders:1.4.0
              command: ['node', 'dist/tick.js']
              env: [{ name: TICK_CRON, value: '*/5 * * * *' }]
```

On Node.js a long-running pod needs no tick for the core: its loops run on timers, and the built-in
round finds nothing due.

The packages add their rounds at bootstrap and remove them at shutdown, so one `scheduled` handler
or one CronJob drives every package the application imports:

| Round                | Package            | What a tick runs                                                                                                                                              |
| -------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `leyyo.scheduler`    | `@leyyo/scheduler` | `scheduler.runTick(at, cron)`: the jobs due in the tick's minute; a minute that a timer of the process already ran is not run twice (same run id, same claim) |
| `leyyo.delayed`      | `@leyyo/delayed`   | `delayedJobs.tick({ deadline })`, only with `DelayedSettings.isTimed: false` and from the start until the drain                                               |
| `leyyo.webhook`      | `@leyyo/webhook`   | `webhooks.tick({ deadline })`, only with `WebhookSettings.isTimed: false` and from the start until the drain                                                  |
| `leyyo.entity.loops` | `@leyyo/entity`    | `entityLoops.tick(deadline)`: the outbox relay and the trash purge of the loops that run no loop of their own                                                 |

`isTimed` is a setting of `@leyyo/delayed` and `@leyyo/webhook`, not of the core: `true` (the
default) keeps the runner's own timer in the process, and the round then does nothing; `false` is
for a platform without a long-running process, where only the round runs it.

## The schema of every package

A package that keeps data (collections, tables, indexes) adds its step to `schemaSteps`
(`entity` of `@leyyo/entity`, `delayed` of `@leyyo/delayed`). One deploy step makes them all:
`leyyo run core.schema` (`--dry-run` prints the plans and changes nothing: `would run 2 statements`
and the statements, or `up to date`; `--step <name>` limits it), as a Job or an
init container in staging and production, where the application's database user does not change
the schema. `SCHEMA_ON_START` runs them at start instead, on by default in `development` and `test`
only (`deployment.environment`: a process that states no environment counts as production and
makes no schema at start); each package runs its own step from its host once its store is open
(`schemaSteps.isOnStart(own)`, where a setting of the package such as `ENTITY_SCHEMA_ON_START`
wins).

```ts
schemaSteps.add({
  name: 'delayed',
  plan: () => ['delayed_jobs: ix_delayed_jobs_available'],
  apply: () => store.ensure(),
});
```

## Tasks

Work that needs the application's config and connections without serving (creating collections
and indexes, replaying dead letters) is a task: a package defines it with
`tasks.define({ name: 'entity.schema', description, run(args) })`, and `leyyo run entity.schema
[args]` runs it. The CLI starts the application's entry with `LEYYO_TASK` and `LEYYO_TASK_ARGS`
(a JSON array of texts, `["--dry-run"]`; anything else ends the process with exit code 2 before
the task runs); `lifecycle.start()` then runs the bootstrap stage only (the connections that open
at start open, the others on their first use; no server listens), runs the task, shuts down and exits, with 1 when the task failed. Hosts that take
messages (listeners, workers, subscribers) check `tasks.isTask` and do not mount them. The task
runs in a context of its own: `asl.kind` is `task` and `callHandler.source` its name, so the
writers of `createdBy` and the log lines name it (common-t1882).
`LEYYO_TASK=list` (`leyyo run` without a task) prints the tasks.

### Commands of the application: `@Command`

An application writes its own command line on the container: a class of `@Command` is a task with
typed options, selected by the first argument of the process, without the CLI.

```ts
@Fqn(FQN)
@Dto()
export class ImportUsersOptions {
  @Field('leyyo.core.PlainText') file!: string;
  @Field('leyyo.core.Integer<{ min: 1, default: 100 }>') batchSize!: number;
  @Field('boolean | undefined') dryRun?: boolean;
  @Field('leyyo.core.PlainText[] | undefined') tags?: string[];
}

@Command({
  name: 'import-users',
  description: 'Imports users from a CSV file',
  options: ImportUsersOptions,
  help: { file: 'The CSV file to read', dryRun: 'Changes nothing' },
})
export class ImportUsersCommand implements CommandHandler<ImportUsersOptions> {
  private readonly users = inject(UserService);

  async run(options: ImportUsersOptions, args: readonly string[]): Promise<void> {
    await this.users.import(options.file, options.batchSize, options.dryRun === true);
  }
}
```

```bash
node dist/main.js import-users --file users.csv --batch-size 50 --dry-run --tags new --tags paid
node dist/main.js --help                 # the commands and the tasks
node dist/main.js import-users --help    # the options of one, from its DTO
```

- The class is created by the container (it injects like a service, without `@Injectable`; its
  stereotype is `command`, its file `*.command.ts`) and registered as a task at the start, from
  the classes the entry imports. `lifecycle.start()` then runs as for a task: the bootstrap stage,
  `run(options, args)` in a context of kind `task`, the shutdown, and the process exits
  (common-t2038). `leyyo run import-users --file users.csv` (`LEYYO_TASK`) runs it too, and
  `LEYYO_TASK` wins over the arguments (common-t2039).
- Each field of the DTO is an option, in kebab-case: `--batch-size 50` or `--batch-size=50`; a
  boolean field is a flag (`--dry-run`, `--no-dry-run`, `--dry-run false`), a list field is
  repeated (`--tags new --tags paid`). The values are text and go through the input pipeline of
  the DTO like a query string: cast leniently (`"50"` is the integer 50), defaults filled, rules
  checked, an option the DTO does not declare refused. Arguments that are no options, and all
  after `--`, are `args` (common-t2043). Short options (`-f`) are not read.
- Exit codes: 0 when `run` returns, 1 when it throws (logged as `task failed`, after the
  shutdown; common-t2044), 2 for a usage error (`CommandUsageError.exitCode`): an unknown command,
  an unknown option, an option without its value, a required option left out, a value its type or
  a rule refuses. A usage error is found before the config is read and anything opens; its lines
  (`Option --file is required`) and the usage of the command go to stderr, with no log line
  (common-t2040, common-t2041). In a test (`tasks.$testRequest`) the start rejects with the
  `CommandUsageError` (`usage`; the `ValidationError` of the DTO is its first cause).
- `--help` (`-h`, `help`) as the first argument lists the commands and the other tasks;
  `<command> --help` (or `help <command>`) shows the options of one: its type, `(required)`, its
  default, `(may be repeated)` and the sentence of `help`, all asked of the DTO itself. Nothing is
  started for it (common-t2042). `commands.list()`, `find(name)`, `usage(name?)` and
  `parse(name, args)` give the same to code.
- Only an application with a command reads its arguments, and only the first one: a word is the
  command (or any task: `node dist/main.js entity.schema`), an argument that starts with `-` is
  the application's own and starts it as usual, like no argument (common-t2046). A test runner
  that passes its own words in `process.argv` of the test process would be read as a command;
  Vitest's default pool (forks) passes none.
- Developer errors of the start: `leyyo.core.command.invalid` (no kebab-case name or no
  description, where the class is defined), `leyyo.core.command.no-run`,
  `leyyo.core.command.invalid-options` (`options` is no DTO class),
  `leyyo.core.command.duplicate`, `leyyo.core.command.unknown-help` (`help` names no field),
  `leyyo.core.task.invalid-name` (`list` and `help` are the start's own; common-t2045). A command
  class in a lazy unit is not seen by the start: import its file from the entry.

## Lazy units

A unit lists classes by FQN and imports their modules on demand; a handle made with `lazyEntry`
loads one of them without a string or a cast at the call:

```ts
// reports.unit.ts
defineUnit('velo.shop.ReportsUnit', {
  entries: { 'velo.shop.ReportsService': () => import('./reports.service.ts') },
});

// reports.controller.ts
import type { ReportsService } from './reports.service.ts';

const reports = lazyEntry<ReportsService>('velo.shop.ReportsService');

// in a handler: the first call loads the unit, later calls find it loaded
return (await reports.get()).monthly('2026-11');
```

- `lazyEntry<T>(fqn)` gives a `LazyEntry<T>`: `fqn`, `load(options?)`, which loads the unit and
  returns the class, and `get(container?)`, which loads the unit into the container and returns
  the instance from it. Without a container it is the process-wide one; a class created by a
  container of its own passes `containerOf(this)`. Take the class with `import type`, so the
  handle does not import it at start.
- A handle made before the start is checked by the start, at its bootstrap stage: an FQN that no
  unit lists fails the start with `leyyo.core.catalog.unknown-entry`, and several such FQNs with a
  `MultipleError` of those errors. The module that defines the unit is imported before the start.
  A handle made after the start is checked at its first use, with the same error.
- An entry whose target is not a class (a token, a value) is `leyyo.core.catalog.not-a-class` for
  `lazyEntry`; `catalog.resolve(fqn)` loads any entry and returns its target as an `object`, and
  `catalog.unitOf(fqn)` tells the unit of a name without loading it.
- A unit names the units it needs in `deps`, each as a function
  (`() => import('@leyyo/core').then((m) => m.coreUnit)`), called when the unit loads, before its
  own entries. Defining a unit therefore imports none of its deps: a unit that is never loaded
  never brings its dependencies' modules into the cold start, and a dep of another package is
  reached through `import()` only then (common-t1696). Two units that list each other fail the load with
  `leyyo.core.unit.cycle`.
- A container given its own classes (`new Container({ classes })`, `testTool.lifecycle([...])`)
  sees the classes a unit brings when it loads into it, once their checks passed: the list names
  what the application starts with, and a lazy controller, listener or job loads with its services
  (common-t1883).

### Lazy classes of an area: `lazyHost`

The areas that run handlers declare a class by its FQN and import its file on its first use:
`scheduler.lazy(...)` of `@leyyo/scheduler` and `listeners.lazy(...)` of `@leyyo/broker` (lazy
listeners) both rest on `lazyHost`. An area that adds such a declaration builds on it too; an
application uses the area's own `lazy`, never `lazyHost`.

```ts
const host = lazyHost<LoadedJob>(entry, {
  errors: { invalid, unlisted, loadFailed }, // DeveloperErrors keyed in the area
  prepare: (target, fqn) => compileJob(target, fqn), // checks the class, once per load
  onLoaded: (loaded, loadMs) => {}, // optional, e.g. to log the load time
});

host.check(); // at the area's start: no unit lists the FQN, the start fails
const job = await host.load(); // on the first run, message or call
```

- `entry` is a `LazyEntryLike`: the FQN of a class a unit lists, or its `lazyEntry` handle;
  `lazyFqnOf(entry)` gives the FQN of either. An FQN that is no dotted name throws the area's
  `invalid` error where `lazyHost` is called.
- `check()` throws the area's `unlisted` error when no unit lists the FQN; it imports nothing.
  The area calls it at its start, so a typo fails the start instead of the first use.
- `load(options?)` loads the unit through the catalog and passes the target to `prepare`, once:
  concurrent first uses share one load, later uses get its result (`isLoaded`, `loaded`). A unit
  that does not load throws the area's `loadFailed` error with the failure as `cause`; what
  `prepare` throws reaches the caller as it is. A failed load is forgotten, so the next use loads
  again.
- What a failure means (a failed run, a message retried or sent to the dead letters) is the
  area's decision; the host only throws. Every `lazyHost` call gives a new host with its own load.

### Lazy classes from records: `@Lazy()`

A class marked `@Lazy()` keeps its declaration where it is, on its own decorators, and its file
is not imported at start. `leyyo extract` reads the declaration from the source and writes it into
`src/leyyo/gen/lazy.ts`, one record per class; the entry imports that module first, and the area
of the class (the scheduler, the broker's listeners, the queue's workers, the pub/sub and MQTT
subscribers, the server's controllers) starts the class from its record: a job is timed, a
listener subscribed, a worker's queues started, a controller's routes mounted. The file of the
class loads on its first use (a run, a message, a call),
through a unit the record makes, as `lazyEntry` does. No unit and no `lazy(...)` call is written
by hand.

```ts
// src/jobs/report.scheduler.ts
@Fqn(FQN)
@Lazy()
@Scheduler({ pattern: '0 3 * * *' })
export class ReportScheduler extends BaseScheduler { ... }

// src/main.ts: the records first, never the files of the lazy classes
import './leyyo/gen/lazy.ts';

// src/leyyo/gen/lazy.ts, written by leyyo extract; never edited by hand
import { lazyRecords, type LazyEntry } from '@leyyo/core';
import type { ReportScheduler } from './jobs/report.scheduler.ts';

export const reportSchedulerEntry: LazyEntry<ReportScheduler> = lazyRecords.register({
  fqn: 'velo.shop.ReportScheduler',
  kind: 'scheduler',
  file: 'src/jobs/report.scheduler.ts',
  data: { pattern: '0 3 * * *' },
  hash: '…',
  load: () => import('./jobs/report.scheduler.ts'),
  url: new URL('./jobs/report.scheduler.ts', import.meta.url).href,
});
```

- A record (`LazyRecord`) has the FQN of the class, its `kind` (the area: `scheduler`,
  `listener`, `worker`, `subscriber`, `mqtt-subscriber`, `controller`), its `file`, the
  declaration the area needs at start as plain JSON (`data`: a job's options of `@Scheduler`; for
  a host class, its options and its methods, `LazyHostData` below; for a controller, its options
  and its routes, the README of `@leyyo/server`, "Lazy controllers"), the `hash` of that
  declaration and a literal `load: () => import(...)`, so bundlers see the file. The exported
  entry is a typed `LazyEntry` of the class.
- `url` is the absolute URL of the same file, written beside `load`
  (`new URL('./x.ts', import.meta.url).href`): a worker imports the file by itself, where the
  `load` thunk cannot go. In a build, where the `.ts` file is missing, the `.js` beside it is read
  (as for `isolated.entry`). `isolated: true` says the class carries `@Isolated()`: its area runs
  it in a worker of its own (`isolated.entry(fqn, url)`, "Isolated workers" below), and the main
  thread never imports it (common-t1697). An isolated record without `url` is refused
  (`leyyo.core.lazy.isolated-without-url`: run `leyyo extract` again); a record of a module generated
  before `url` was written registers without it, as a lazy class that is not isolated.
- `lazyRecords.register(record)` makes a unit of its own for the record (`<fqn>.lazy`) and returns
  the `lazyEntry` of the class. The same record registered again (the module loaded twice) gives
  the entry again; another record with the FQN is `leyyo.core.lazy.duplicate-record`, an FQN that
  is no dotted name `leyyo.core.fqn.invalid`, an isolated record without its URL
  `leyyo.core.lazy.isolated-without-url`. A record with `unit` takes the shared unit of that FQN
  instead (below).
- **A unit shared by several classes.** `@Lazy({ unit: 'RentalsUnit' })` on each class of a group
  (a feature's jobs, listeners and controllers, which always work together) makes `leyyo extract`
  write one `defineUnit` with the files of all of them before their records, and each record
  names it (`unit`), so the first use of one class loads them all in one go, with their providers
  and hooks, instead of a unit and a load per class. A plain name goes under the namespace of the
  package (`velo.shop.RentalsUnit`), a dotted one is the unit's FQN as it is; without the option
  nothing changes (common-t2035).

  ```ts
  // src/leyyo/gen/lazy.ts
  export const rentalsUnit = defineUnit('velo.shop.RentalsUnit', {
    entries: {
      'velo.shop.RentalController': () => import('./rentals/rental.controller.ts'),
      'velo.shop.RentalScheduler': () => import('./rentals/rental.scheduler.ts'),
    },
  });

  export const rentalSchedulerEntry: LazyEntry<RentalScheduler> = lazyRecords.register({
    fqn: 'velo.shop.RentalScheduler',
    unit: 'velo.shop.RentalsUnit',
    ...
  });
  ```

  A unit that is no name is `leyyo.core.lazy.invalid-unit` where the class is defined. A class of
  `@Isolated()` takes no unit: a shared unit imports its classes on the main thread, where an
  isolated class never loads (`leyyo.core.lazy.isolated-in-unit`; `leyyo extract` reports it before).
  A record whose unit does not list its class (the module edited by hand, or a hand-written unit
  that lists the class too) is `leyyo.core.lazy.unit-missing` (common-t2036). A loaded class that
  names another unit than its record makes the record stale (common-t2037).

- The options of a lazy class are literal values only (strings, numbers, booleans, `null`,
  arrays and objects of them): the start reads them from the record, without the class, so a
  constant or a policy imported from elsewhere cannot be read there. `leyyo extract` reports a lazy
  class whose options are not literal, and one without an FQN, not exported or of no lazy area,
  and leaves it out.
- The hash is of the declaration (`lazyRecords.hashOf(kind, data)`: SHA-256 of the canonical JSON,
  keys sorted, `undefined` left out), not of the source file: a change to the body of the class,
  a comment or the formatting keeps the record fresh, and only a change to what the area reads at
  start makes it stale.
- `scheduler.lazy(...)`, `listeners.lazy(...)`, `workers.lazy(...)`, `subscribers.lazy(...)` and
  `mqttSubscribers.lazy(...)` stay: they declare a lazy class without `leyyo extract`, the
  declaration kept outside the class. A class is declared one way; a record and a `lazy(...)`
  call for the same FQN fail the start (the area's `duplicate-job`, `duplicate-listener`,
  `duplicate-worker`, `duplicate-subscriber`).

For the authors of an area: `lazyRecords.of(kind)` gives the records of the area in the order
they were registered, read at its start instead of importing the classes; `find(fqn)` one record.
Once a lazy class is loaded (on its first use, or at start when it was imported early) the area
calls `lazyRecords.verify(fqn, data)` with the declaration of the loaded class. The area adds its
decorator to `LAZY_KINDS` of `@leyyo/cli-manifest`, so `leyyo extract` records its classes.

**Host classes.** An area whose classes have a class decorator and a method decorator
(`@Listener` / `@OnEvent`, `@Worker` / `@OnJob`, `@Subscriber` / `@OnChannel`, `@MqttSubscriber` /
`@OnTopic`) records them in one shape, `LazyHostData`:

```ts
// the data of a @Lazy() @Worker({ connection: 'reports' }) class
const data: LazyHostData = {
  // the first argument of the class decorator; {} without one
  options: { connection: 'reports' },
  // a LazyRecordMethod per method decorator, the arguments as written
  methods: [
    { member: 'build', args: ['reports.build-report', { concurrency: 2 }] },
    { member: 'send', args: ['reports.send-report'] },
  ],
};
```

- The methods are sorted by member, then by the JSON of their arguments; a method with the
  decorator twice gives two. Static methods are not read, by `leyyo extract` or by the core.
- `lazyRecords.hostDataOf(cls, { host, method })` builds the same data from a loaded class
  (`LazyHostDecorators`: each the decorator, its definition or its factory), in the order of
  `leyyo extract`, so the area compares the two:
  `lazyRecords.verify(fqn, lazyRecords.hostDataOf(cls, { host: workerDef, method: onJobDef }))`.
- The arguments of a method are read back from what its decorator stored: the arguments `keepArgs`
  kept with its options; without them the options themselves when they are an array (a decorator
  of rest arguments, `@OnEvent('a', 'b')`), else the options as the one argument.
- Trailing `undefined` arguments are left out on both sides: `@OnJob('q', undefined)` and
  `@OnJob('q')` give the same record.
- A method decorator that turns its arguments into other options keeps them with
  `lazyRecords.keepArgs(options, args)`, which returns the options; `@OnJob(queue, options)`
  stores `{ ...options, queue }`:

  ```ts
  export const OnJob = onJobDef.factory(
    (...args: [queue: MessagingTarget, options?: { concurrency?: number }]) =>
      onJobDef.decorate(lazyRecords.keepArgs(onJobSpecOf(...args), args)),
  );
  ```

  The arguments are kept by the identity of the options object: a definition with defaults copies
  the options, so their arguments are lost, and such a decorator keeps nothing. Without kept
  arguments the stored options are compared as the one argument, which no record written from
  the source matches, so the class would be stale on every load.

**`LEYYO_LAZY`.** `on` (the default, also when unset or empty) imports each lazy class on its
first use. `off` loads the unit of every record before the start, as if the entry imported the
classes; tests want it, and the `vitest.config.ts` of `leyyo new` sets it (`test.env`).
`lazyRecords.isOff` (and `lazyMode.isOff`) tells it. Another value fails the start with
`leyyo.core.lazy.invalid-mode`.

**Two developer warnings.**

- `leyyo.core.lazy.loaded.at.start`: the start found a class marked `@Lazy()` already loaded. It
  works as an eager class, its file in memory from the start. Without a record (`leyyo extract` was
  not run, or the class has no FQN) it always warns; with one only while `LEYYO_LAZY` is on, since
  `off` loads them on purpose (common-t1509). The fix: run `leyyo extract`, import `./leyyo/gen/lazy.ts` in
  `main.ts`, and remove the value imports of the class's file (`import type` keeps it lazy).
- `leyyo.core.lazy.stale.record`: the declaration of a loaded class differs from its record;
  `leyyo extract` was not run after it changed. The area started the class by the record and keeps
  it until the next start (a job keeps the recorded pattern); nothing is thrown, and `verify`
  returns `false`. `npm run dev` runs `leyyo extract --watch`; `leyyo extract --check` in the commit hook
  or CI catches it before.

Both keys are dot case, as every developer warning's, so they can be silenced with
`@Suppress(key, reason)` or `WarningSettings`; the errors of the same feature stay kebab
(`leyyo.core.lazy.invalid-mode`, `duplicate-record`).

`catalog.$testReset()` forgets the records and the `onLoaded` listeners too; a record registered again takes its unit back.

### Checks on classes loaded after the start: `catalog.onLoaded`

The start checks the classes it sees: a lifecycle extension's `attach` reads the registry
(`registry.classesBy(...)`) and throws when a class breaks a rule, so the application does not
start. A lazy class (a unit loaded after the start: `@Lazy()`, `lazyEntry`, an area's `lazy(...)`)
is not loaded yet then, so the start does not see it (under `LEYYO_LAZY=off` it loads before the
start and is checked there). `catalog.onLoaded(listener)` gives a check those classes too, before any of
them serves:

```ts
lifecycleExtensions.add({
  name: 'velo.audit.Audited',
  attach: () => {
    verifyAudited(registry.classesBy(Audited)); // the start: every class loaded by then
    // the classes of every unit loaded later, before they are created or called
    return catalog.onLoaded(({ classes }) => {
      verifyAudited(classes.filter((c) => registry.has(c, Audited)));
    });
  },
});
```

- The listener gets a `UnitLoadedEvent`: the `unit`, its `classes` (those of its entries and every
  class its imports linked to the registry, each once) and the `container` it loads into. It runs
  after the unit's files are imported and before its providers are resolved, its instances created
  and its hooks run.
- Only a unit that loads while the application is ready or running is given. One loaded before the
  start (so every unit under `LEYYO_LAZY=off`) is not: the start sees its classes.
- Listeners run one after the other, in the order they were added, each awaited. The first that
  throws stops the rest and fails the load: the load rejects with its error, a `DeveloperError` as it
  is (its key kept), another error wrapped in `UnitLoadError`, never logged by the load itself: its
  caller logs it once, where it handles it (log.5.3). Nothing of the unit is created, so a
  class that breaks a rule never serves (fail closed; common-t1524). What the caller makes of the failure is its
  area's: a lazy controller answers that call with the hidden 500, a lazy listener fails that try
  of the message, a lazy job that run.
- A failed load is tried again by the next use, and the listeners check the same classes again
  (also those an earlier, failed load linked); a load that passes them goes on as usual.
- `onLoaded` returns the function that removes the listener; `attach` returns it, so the listener
  ends with the application.
- A module imported with a plain `import()` after the start, outside the catalog, is not checked:
  only the loads of a unit are seen. Each class such a module defines with a class decorator is a
  developer warning, once per class: `leyyo.core.class.late.linked` (common-t1926). A class with
  only member decorators (a DTO of `@Field`s) is linked by its first instance or its first query
  and never warns, as it
  may have been defined before the start. A class made at runtime on purpose (a factory) silences
  it with `@Suppress('leyyo.core.class.late.linked', '<why>')`.

## Isolated workers

A module imported on the main thread stays in memory until the process ends: JavaScript cannot
unload it, a lazy unit included. A class marked `@Isolated()` runs its methods in a
`worker_threads` worker of their own instead: each call starts a worker, which imports the class's
module, runs the one call and is terminated, so everything the call imported is freed again.

**When to use it.** For rare calls with heavy imports: a monthly report that pulls in a
spreadsheet library, an export, a migration, a code generator that imports `typescript`. It is
not for frequent or small calls: each call starts a worker and imports the core and the module
again (see "Cost"), and an instance keeps no state between calls. A job that only runs on a
schedule and is heavy as a whole is better as a Kubernetes CronJob (`@leyyo/scheduler-k8s` and its
one job mode): its pod has its own memory and CPU limits, while an isolated worker runs inside the
pod of the application and shares its limits.

```ts
// src/reports/monthly-report.ts: no other module imports it with a value import
import { buildWorkbook } from './workbook.ts'; // pulls in a large spreadsheet library

@Isolated()
@Fqn(FQN)
export class MonthlyReport {
  private readonly _reports = inject(ReportRepository); // the worker's own container

  async build(period: ReportPeriod): Promise<ReportSummary> {
    const signal = isolated.signal; // aborted by the caller or at the deadline
    ...
  }
}

// src/reports/report.controller.ts
import type { MonthlyReport } from './monthly-report.ts';

const monthlyReport = isolated.entry<MonthlyReport>(
  'velo.shop.MonthlyReport',
  new URL('./monthly-report.ts', import.meta.url),
);

// in a handler: typed from MonthlyReport, its method name, arguments and result
const summary = await monthlyReport.run('build', [period], { timeoutMs: 60_000 });
```

- `isolated.entry<T>(fqn, url)` gives an `IsolatedEntry<T>` (`fqn`, `url`, `run(method, args,
options?)`), typed from `T`: the method is one of `T` (`IsolatedMethod<T>`), the arguments its
  parameters (`IsolatedArgs`), the result its awaited return value (`IsolatedResult`). Take the
  class with `import type`, so the main thread never loads it (common-t1697).
- The URL is absolute, beside the caller (`new URL('./x.ts', import.meta.url)`): the worker
  imports the module by itself. A `.ts` URL whose file is missing is read as the `.js` beside it,
  so one URL serves the sources and the build. A URL that is not absolute is
  `leyyo.core.isolated.invalid-url`, thrown by `isolated.entry` at once.
- `isolated.run({ fqn, url }, method, args, options?)` is the same call without the types.
- The worker finds the class by its FQN in the module and creates it in its own container; it
  needs no `@Injectable` for that, and what it injects comes from the worker's container.
- The module of the URL must export the class: after the worker found the class of the FQN, it
  checks that the module exports it. A module that only imports it (a class moved to another
  file, a stale record) is `leyyo.core.isolated.wrong-module`, so the worker never runs a class the caller did not name (common-t1528).
- In the worker, `isolated.isWorker` is `true` and `isolated.signal` is the abort signal of the
  call; on the main thread they are `false` and `undefined`. `isolated.running` counts the workers
  alive, and `isolated.terminateAll()` terminates them.
- `isolated.notify(value)` in the worker sends `value` to the caller's `onNotice` while the call
  runs, e.g. its progress or the items done; on the main thread it does nothing. The value crosses
  as a structured clone, a DTO rebuilt as its class with its server-set fields (as arguments
  and results do, see below). Notices arrive
  in the order sent, before the answer of the call; those sent after the call settled (its
  answer, an abort, the deadline) are dropped. An `onNotice` that throws is logged
  (`a notice of an isolated call failed`) and never fails the call (common-t1698).

  ```ts
  // in the worker
  for (const [index, row] of rows.entries()) {
    await write(row);
    isolated.notify({ current: index + 1, total: rows.length });
  }

  // on the main thread
  await monthlyReport.run('build', [period], {
    onNotice: (value) => log.info('report progress', { value }),
  });
  ```

- **The stop ends the workers.** `lifecycle.stop()` terminates the workers still alive
  (`isolated.terminateAll()`) after the drain hooks and before the shutdown hooks, waiting at most
  the lifecycle's `hookTimeoutMs` within the time left of its stop: a call the drain did not wait for never outlives the application, and never
  runs on after the shutdown hooks closed what it uses (common-t1528). Its caller rejects with
  `IsolatedWorkerError`. An area that runs isolated classes (the scheduler) ends its own calls in
  its drain first, through their signals.

**Publishing from a worker: `isolated.relay`.** A worker opens no connection of its own: a
broker, a queue or an MQTT connection would cost it a handshake per call and a second set of
clients next to the main thread's. Work that must go out on the main thread's open connections
goes there through the relay, a request and answer channel from the worker to the main thread.
The messaging areas use it for their producers, so a class in a worker publishes as it would on
the main thread. The classes an area runs in a worker by itself are the `@Lazy() @Isolated()`
jobs of the scheduler, queue workers (each job), controllers (each call), broker listeners,
pub/sub subscribers and MQTT subscribers (each message, common-1682); any other class calls an
isolated class through its handle (`leyyo extract` writes one per plain `@Isolated()` class in
`src/leyyo/gen/isolated.ts`).

```ts
@Isolated()
@Fqn(FQN)
export class MonthlyReport {
  private readonly _events = inject(ReportProducer); // a @Producer of @leyyo/broker

  async build(period: ReportPeriod): Promise<ReportSummary> {
    const summary = await this._summarize(period);
    await this._events.built({ month: period.month }); // published on the main thread's broker
    return summary;
  }
}
```

- What is relayed (common-1683 closed the gaps): `publish`, `publishMany`, `ensureTopics` and
  `replay` of `@leyyo/broker`; `add`, `addMany`, `addFlow`, `listFailed`, `retryFailed`,
  `removeFailed`, `findJob` and `cancel` of `@leyyo/queue`; `publish` and `ping` of
  `@leyyo/pubsub`; `publish` and `clearRetained` of `@leyyo/mqtt`; and the decorated methods
  `@Publish`, `@Enqueue`, `@Emit` and `@PublishTopic`. Each goes to the main thread's connection of
  the same name (`main` when none is named), under relay names of the area (`leyyo.broker.publish`,
  `leyyo.broker.ensure-topics`, `leyyo.broker.replay`, `leyyo.queue.add`,
  `leyyo.queue.list-failed`, `leyyo.queue.retry-failed`, `leyyo.queue.remove-failed`,
  `leyyo.queue.find-job`, `leyyo.queue.cancel`, `leyyo.pubsub.publish`, `leyyo.pubsub.ping`,
  `leyyo.mqtt.publish`, `leyyo.mqtt.clear-retained`); the host of each area registers its side at
  bootstrap and removes it at shutdown. The READMEs of the areas say what their producers do in a
  worker.
- `brokers.get('events')`, `queues.get`, `pubsubs.get` and `mqtts.get` in a worker answer a
  relaying stand-in for a name the worker did not attach: its calls above go to the main thread's
  connection of the name, nothing opens in the worker, and what cannot be relayed (a subscription,
  `native`, a driver's own method) is a developer error of the area.
- In a worker the hosts of these areas do nothing: no connection opens, no listener, worker or
  subscriber is mounted, and an embedded MQTT broker never listens there (mqtt-t254).
- The relay runs the work in the context of the worker's call (its kind, correlation id, trace,
  propagated fields and caller): the headers the main thread writes carry the worker's
  correlation id, trace and propagated fields. The main thread makes the headers, counts the
  metrics and checks the topic policies, as for its own publishes.
- JSON data crosses as the JSON that would be sent, so what the main thread publishes is what the
  worker would have sent. MQTT data of the `text` or `binary` format crosses as it is.
- The worker waits for the answer: the job ids of an add, or the error of the main thread,
  revived as its class with a last frame `at <isolated main thread> (relay <name>)`. A refused
  header, a topic outside the policy or a connection that is down fails the worker's call as it
  would fail on the main thread.
- The calls of a worker start on the main thread in the order the worker made them.
- An abort of the worker's call (its `signal`, its deadline) rejects the relayed calls still
  waiting at once, and a worker that ends aborts the main thread's handlers still running for it.
  **An abort never stops a relayed publish the main thread already began** (decided by the user,
  2026-12-02): the messaging areas never hand the handler's signal to the publish, so it goes out
  and the worker's call still rejects with its abort (broker-t377). A message half sent cannot be
  taken back, and a publish stopped at an arbitrary point would leave it unknown whether it left;
  a publish that must not go out after an abort is made after the work that can be aborted.
- Cost: a relayed broker publish takes about 30 µs awaited one by one and about 13 µs each when
  many go at once, against about 4 µs on the main thread (memory broker, Node 26, Apple silicon).

What is not relayed:

- Subscriptions and handlers: a worker answers one call and ends, so it subscribes to nothing
  (a listener, a worker or a subscriber marked `@Lazy() @Isolated()` runs in a worker per
  message instead, see below).
- A worker that starts a worker of its own (a nested `isolated.run`) passes the relayed calls of
  that worker on to the main thread as they came, unless it registered a handler of the name
  itself: a DTO the middle worker does not know keeps its class both ways.

Other work can use the same channel. The main thread registers a handler by name; a worker calls
it and gets its answer:

```ts
// on the main thread, at start
const remove = isolated.relay.register('velo.shop.audit', async (payload, signal) => {
  return audit.write(payload as AuditEntry, { signal }); // in the context of the worker's call
});

// in the worker
const id = await isolated.relay.call('velo.shop.audit', entry, { signal });
```

- `isolated.relay.register(name, handler)` answers the function that removes it. The same handler
  registered again is counted and stays until each removed it; another handler under a taken
  name is `leyyo.core.isolated.relay.taken`. `isolated.relay.has(name)` says whether a handler is
  registered on this thread.
- The handler (`IsolatedRelayHandler`) takes the payload and an `AbortSignal`, aborted with
  `IsolatedAbortedError` when the worker's call is aborted or the worker ends.
- `isolated.relay.call(name, payload, { signal })` (`IsolatedRelayCallOptions`) works only in a
  worker (`leyyo.core.isolated.relay.not-a-worker` on the main thread). The payload and the answer
  cross as structured clones, a DTO rebuilt as its class with its server-set fields (see
  "What crosses into the worker and back"); one that cannot cross is
  `leyyo.core.isolated.relay.not-cloneable`. A name without a handler on the main thread is
  `leyyo.core.isolated.relay.unknown`. An abort of `signal` or of the worker's `isolated.signal`
  rejects the call with the signal's leyyo error as its reason, else `IsolatedAbortedError`.

**A lazy class that is isolated.** A class of an area marked `@Lazy() @Isolated()` is run from
its record: `leyyo extract` writes `url` and `isolated: true` on it ("Lazy classes from records"
above), the area starts the class from the record at start and runs each use in a worker through
`isolated.entry(record.fqn, record.url)`, so the main thread never imports it (common-t1697). The scheduler does
so for its jobs (the README of `@leyyo/scheduler`, "An isolated job"), the queue for its workers,
the server for its controllers (their READMEs, common-1463), the broker for its listeners and
pub/sub and MQTT for their subscribers (each message, opt-in per class: a message costs 80–170 ms
in a worker, so it is for the rare heavy message; common-1682).

- An area whose handlers are not methods of a base class of its own (a route, a job of a queue
  worker) runs them through an invoker: `isolated.run(target, key, args, { invoker })` names it
  (`IsolatedRunOptions.invoker`), and the package of the area defines it when it is imported
  (`isolated.$leyyo.defineInvoker(name, (cls, key, args) => ...)`), so it exists in every worker
  whose class imports that package. The worker loads and checks the class as for any call, starts
  its lifecycle and calls the invoker in the context of the call. A name no module of the worker
  defined is `leyyo.core.isolated.unknown-invoker`; another function under a defined name is
  `leyyo.core.isolated.invoker-taken`.
- The hosts of these areas do nothing in a worker (no port, no consumer, no signals): the worker
  answers one call of the main thread.
- The measurements of a worker's metrics go to the main thread in one message per turn of its
  event loop, sent before its answer and before it ends.
- Tests of an area run its workers with the loaders of the test process through
  `isolated.$testUseExecArgv(['--import', 'tsx'])`: a worker inherits the options the process
  started with, never a change of `process.execArgv`, and the area gives its runs none (common-t1666). The worker imports the class
  on purpose, so its start gives no `leyyo.core.lazy.loaded.at.start`. Under `LEYYO_LAZY=off` the
  class loads before the start like every lazy class, and its area runs it on the main thread.

**Why it is built so.**

- The record carries a URL beside `load`, since a function cannot cross into a worker. It is
  resolved from `import.meta.url` of the generated module, not from the record's `file` (a path
  from the package's root): one line serves the sources and the build, where the `.js` beside the
  missing `.ts` is read.
- An isolated record without its URL is refused when it registers, not on its first run: a job
  that runs once a month would otherwise fail a month after the deploy (common-t1527).
- The module must export the class: a record whose file the class moved out of may still load
  the class through an import, and the worker would run code that the record does not name.
- Notices are separate from the answer, since a long call has nothing to answer until it ends; a
  notice after the call settled is dropped, so a caller never sees progress of a call it already
  closed (common-t1699).
- The stop terminates the workers after the drain hooks, which give the areas the time to end
  their calls through their signals, and before the shutdown hooks, which close the connections
  and the writers those calls would use.
- A worker publishes through the main thread instead of opening a connection: a connection per
  call would cost a handshake and the client's start each time, multiply the connections a server
  sees by the workers alive, and leave the headers, metrics and policies to a second copy of the
  area. A relayed publish costs microseconds; a worker costs tens of milliseconds anyway.
- **Log levels and settings stay as they were at the start of the worker** (decided by the user,
  2026-12-02): a change of the hub's log levels or of the settings changed while running
  (`settingsChanges` of `@leyyo/app-config`, its layers) is not forwarded to the workers alive; a
  worker takes those of its start. A worker lives one call (tens of milliseconds to minutes), so
  the next call takes the change, and forwarding would cost a message to every worker alive for a
  call that ends anyway. The config is different: it is forwarded (see "Config in workers"), since
  a call reads it all the time.
- The data crosses as the JSON that would be sent, not as a structured clone: a clone drops the
  methods of a class, so a `toJSON` would be lost and the main thread would publish other JSON
  than the worker meant.
- The relay keeps the order of the calls, so the publishes of one worker leave the main thread in
  the order the worker made them.

**Options** (`IsolatedRunOptions`):

| Option           | Default   | Meaning                                                                                                                                               |
| ---------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal`         | none      | aborts the call: the worker's `isolated.signal` aborts, then the worker is terminated after `abortGraceMs`                                            |
| `stopSignal`     | none      | tells the worker that the caller stops: its `isolated.signal` aborts, but the call goes on to its answer (common-t2228)                               |
| `timeoutMs`      | none      | the time the call has, a deadline from now                                                                                                            |
| `deadline`       | none      | when the call must end, UTC epoch milliseconds; wins over `timeoutMs`                                                                                 |
| `abortGraceMs`   | 1000      | how long the worker may take to end after an abort or the deadline before it is terminated                                                            |
| `stopTimeoutMs`  | 10000     | how long the worker may take to stop (its shutdown hooks, its last log lines) after it answered                                                       |
| `execArgv`       | inherited | the Node.js options of the worker; without it the worker inherits those of the process (`tsx`, `--conditions`, `--expose-gc`), given it replaces them |
| `resourceLimits` | none      | the memory limits of the worker's isolate (`maxOldGenerationSizeMb`, ...); a worker over them ends in an error                                        |
| `onNotice`       | none      | takes what the worker sends with `isolated.notify` while the call runs, on the main thread                                                            |

- A signal aborted already rejects the call at once, with no worker started.
- Without `execArgv` the worker inherits the Node.js options of the process, Node's default for a
  worker: its loaders (`--import tsx`, `--conditions`) and its process-wide options
  (`--expose-gc`) alike (common-t1666, common-t1667). A given `execArgv` replaces them and holds
  only options Node allows in a worker: a process-wide one (`--expose-gc`, `--title`, ...) fails
  the call with `ERR_WORKER_INVALID_EXEC_ARGV`.
- At an abort the call rejects with `IsolatedAbortedError`, at the deadline with
  `IsolatedTimeoutError`; the worker is told (its `isolated.signal` aborts, with the same error as
  its reason) and terminated after `abortGraceMs`. The worker aborts its own signal at the
  deadline too, and an answer that comes after it is a timeout.
- The calls the worker's method makes without a signal of their own (`callSignal`, HTTP through
  `@leyyo/http`) and its relayed calls are cut at an abort and at the deadline, never by
  `stopSignal` (common-t2229). **Behaviour change (2026-12-25):** before, such an HTTP call of a worker
  went on until the worker was terminated.
- After the answer the worker stops its lifecycle and writes its last log lines, then is
  terminated; one that takes longer than `stopTimeoutMs` is terminated anyway. A worker that
  answered no longer keeps the process alive.

**Cost.** Measured on the built core (Node 26, Apple silicon): a trivial call takes about 70 ms
(starting the worker about 8 ms, importing the core about 55 ms, the worker's lifecycle start and
stop the rest), and a call whose module imports `typescript` about 180 ms. Under `tsx` (tests) a
call takes about 200 ms. Every call pays it: there is no pool, each call has a worker of its own.

**What crosses into the worker and back.**

- The context of the call: its kind (`cron`, `http`, ...; `app` outside a call) and correlation
  id; the context fields marked `propagate` (the language, the tenant, ...) and the trace context,
  through the codecs of an outgoing call (`baggage`, `traceparent`); the caller (its scheme, claims, permissions, roles and
  groups) and the context fields that are not propagated (the caller's ids of `@leyyo/caller`:
  `userId`, `clientId`, ...), as their values, since the worker is the same service; and the
  deadline, as an absolute time. A field whose rule set the worker never loads is left out there (common-t1700).
- **The caller's credential never crosses** (common-1683): `AUTH_TOKEN` stays on the main
  thread, and no key or token goes into a worker (common-t1688). The main thread verifies the caller and the
  worker gets what it proved (common-t1688). An isolated route is authenticated on the main
  thread before its worker starts, and its own rules (permissions, roles, record rules) read the
  carried caller in the worker (the READMEs of `@leyyo/server` and `@leyyo/security`). A call
  that needs the token itself in the worker (a token exchange) makes it on the main thread.
- What an area hands its side in the worker beside the call (`isolated.$leyyo.defineHandover(name,
make)`, read there with `handoverOf(name)`): plain data made at each start, for what the worker
  cannot know by itself and that is no config (common-t1689); the security area hands which
  answers the main thread's provider gives itself, so the worker refuses those instead of giving
  the default answers.
- An abort is a message to the worker; it never shares memory with the main thread (common-t1517).
- Arguments and results cross as structured clones. An argument or a result that is a DTO
  crosses as its FQN and its fields and is rebuilt as its class on the other side (`cast`, which
  builds its DTO fields too); DTOs inside an array or a plain object arrive as plain data. The
  other side is the same service, not a client, so the rebuild keeps the fields the server sets
  (`@ServerSet`, `ServerSet<T>`: an id, a `createdAt`), also in the DTOs inside it (`cast` with
  `trusted: true`; common-t1649, common-t1650); a client's input never sets them
  (common-t1651). Where
  the class of a DTO is not loaded it arrives as plain data, with the developer warning `leyyo.core.isolated.dto.unknown` (import the DTO's
  module there, or pass plain data). An instance of a class that is no DTO arrives as a plain
  object, and a value that cannot be cloned (a function) fails the call.
- An error crosses as leyyo's error envelope (the FQN of its class, its message, its masked
  params, the key of a developer error, its status) and is revived on the main thread as its
  class, with the stack of the worker and a last frame `at <isolated worker> (<fqn>.<method>)`.
  An error that is no leyyo error crosses by its name and message only.

**Config in workers.** The worker reads the config the main thread hands over, memory to memory,
never the environment or the config files on its own: the value of every key as the sources give
it on the main thread (the removed secrets included) and the layers of a config package
(common-t1515, common-t1518).

- The worker's environment is the main thread's without the keys of `@Secret` fields, the keys
  removed after the load (`@ClearEnv`) and the keys of a `leyyo run` task, so a secret never goes
  back into `process.env` and a worker never runs the task again (common-t1701).
- A change on the main thread reaches the workers alive: their sections are rebuilt and the
  `@OnConfigChange` listeners of the changed fields run in the worker.
- The worker's config is read-only: `config.useSources`, `config.load` with sources or an
  environment and a staged change throw `leyyo.core.config.read-only`; make the change on the main
  thread. Presets given in the worker are ignored, since the values have them already.

**Logs and metrics.** A log line is built and masked in the worker and written on the main thread,
by the writer of the process: one writer, the same format, the call's correlation and trace ids.
A metric measured in the worker is measured in the metrics of the main thread, under its name, so
the process has one `/metrics`. The worker's lifecycle logs its start and stop at `debug`, never
prints the config again and never clears `.TODO.md`; it starts no hub and takes no shutdown
signals, since the main thread ends it (common-t1702).

**Testing.** A worker does not go through Vitest's transform, so tests give it the options that
load the TypeScript sources:

```ts
const OPTIONS: IsolatedRunOptions = {
  execArgv: ['--conditions=@leyyo/common-mono', '--import', 'tsx'],
};
await report.run('summarize', [period], OPTIONS);
```

`testResets.$testRun()` (`isolated.$testReset()`) terminates the workers alive and removes the
handlers of `isolated.relay`. A test of a relayed publish starts the area's host on the main
thread (`new BrokerHost().connect()`), so its side of the relay is registered. Tests that call
an isolated class directly, on the main thread, set `LEYYO_LAZY=off`, which silences
`leyyo.core.isolated.loaded.in.main`.

**Errors.**

| Error                  | When                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `IsolatedAbortedError` | the caller's `signal` aborted the call                                                                                                          |
| `IsolatedTimeoutError` | the call did not end by its deadline (`timeoutMs`, `deadline`)                                                                                  |
| `IsolatedWorkerError`  | the worker ended without an answer: a module that does not load, a crash, memory over `resourceLimits`, an exit; with `exitCode` when it exited |

Each carries `target` (the FQN) and `method` in its params; an error the method throws reaches
the caller as its own class.

| Key                                       | Kind              | When                                                                                      |
| ----------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| `leyyo.core.isolated.not-isolated`        | developer error   | the class is not marked `@Isolated()`; only a class marked so runs in a worker            |
| `leyyo.core.isolated.unknown-target`      | developer error   | the module of the URL defines no class of the FQN                                         |
| `leyyo.core.isolated.wrong-module`        | developer error   | the class of the FQN was found, but the module of the URL does not export it              |
| `leyyo.core.lazy.isolated-without-url`    | developer error   | an isolated lazy record (`isolated: true`) has no `url`                                   |
| `leyyo.core.isolated.unknown-method`      | developer error   | the class has no method of the name                                                       |
| `leyyo.core.isolated.invalid-url`         | developer error   | the URL of the module is not absolute                                                     |
| `leyyo.core.isolated.not-a-worker`        | developer error   | the worker script was started outside `isolated.run`                                      |
| `leyyo.core.config.read-only`             | developer error   | code in a worker changed its config                                                       |
| `leyyo.core.isolated.relay.taken`         | developer error   | another handler of the relay name is registered on the main thread                        |
| `leyyo.core.isolated.handover-taken`      | developer error   | another function of the handover name is defined (`isolated.$leyyo.defineHandover`)       |
| `leyyo.core.isolated.relay.unknown`       | developer error   | a worker called a relay name the main thread has no handler of                            |
| `leyyo.core.isolated.relay.not-a-worker`  | developer error   | `isolated.relay.call` on the main thread                                                  |
| `leyyo.core.isolated.relay.not-cloneable` | developer error   | the payload or the answer of a relayed call cannot cross as a structured clone            |
| `leyyo.core.isolated.loaded.in.main`      | developer warning | a class marked `@Isolated()` is defined on the main thread, so its imports stay in memory |
| `leyyo.core.isolated.dto.unknown`         | developer warning | a DTO arrived where its class is not loaded; it arrives as plain data                     |

The developer errors thrown in the worker reach the caller as `DeveloperError`s with their key.
`leyyo.core.isolated.loaded.in.main` is not logged while `LEYYO_LAZY` is `off`; the fix is to
take the class only with `import type` where it is called and run it with `isolated.entry`.

## Required and optional connections

Every connection of a data source (a database, a cache, a broker) is required, caches too; its
setup says `.optional()` on purpose. The hosts of the packages hand the core a spec,
`{ area, name, open, probe, restore, unavailable, direction, isEager }`, through `connections.open(spec)`,
`connections.start(spec)` or `connections.register(spec)`:

- A required connection whose open fails at start stops the start; one opened on its first use
  rethrows the error of its open there, and its next use tries again.
- An optional one is logged once as `connection down`, tried again in the background (1 s,
  doubling up to 30 s, each wait with equal jitter: a random value between half of the step and
  the step, so pods that lost the same server do not come back to it at the same moment) and
  logged once as `connection back`. Meanwhile its operations fail at
  once with the area's unavailable error (`assertUp()`), without waiting for a network timeout.
- An operation reports its result (`report(error?)`): an unavailable error marks the connection
  down, a success marks it up; only the changes are logged.
- `restore` puts back what was mounted on the connection while it was down (the waiting listeners,
  workers and subscribers of its host). The core runs it in the background each time the
  connection comes back (a background try, or an operation that reported a success), after it is
  marked up. A failure of any kind is logged once (`connection restore failed`) and run again with
  the same backoff until it succeeds (`connection restored`), the area stops, or the connection
  goes down again: an unavailable error from it marks the connection down, and the next return
  runs it again. Meanwhile `isRestoring` is `true` and the connection's health check answers `DOWN`
  with `{ connection: 'restoring' }` added to its details, so a pod whose listeners are not back
  never looks healthy (common-t1623). A host's restore resolves only when everything waiting is mounted and keeps
  what failed for the next run; a developer error (a mistake of the setup) is dropped and logged
  instead of tried again.
- `onRestore(listener)` adds a listener of the return beside the host's `restore`, for a layer
  built on the connection that could not do its work while it was down: the item of a SQL layer
  (`@leyyo/sql-knex`, `@leyyo/sql-kysely`), the search index of an ORM model, the migrations of a
  search engine. A connection has any number of them; each runs like `restore` (in the
  background on every return, once at a time, a failure logged once and retried on its own
  backoff, an unavailable error marks the connection down), and `isRestoring` stays `true` until
  `restore` and every listener succeeded. A listener added while the connection is up does not
  run until its next return, so a layer whose open just failed reads `isUp` after adding it and
  does its work at once when the connection is back already. It returns the function that removes
  the listener; `connections.stop(area)` removes every listener of the area, and a layer started
  again adds its own again.

  ```ts
  const connection = connections.find('search', engine.name);
  const off = connection?.onRestore(() => migrateEngine(engine));
  ```

- The packages that take a connection from the pool tell who uses it (`use('OrderRepo')`);
  the full report of `/infra/ready` of `@leyyo/app-infra` (for the holder of the metrics
  credentials) shows `required` and `usedBy` for each connection.

### When a connection opens

`direction` is a `ConnectionDirection` (`ConnectionDirectionItems`), the `static direction` of a
driver's base: `inbound` for a server the service runs for others to connect to (the MQTT broker
of `@leyyo/mqtt-aedes`), `outbound` for one that only makes calls (an HTTP remote, a cache, a mail
client, a document, search or vector store), `mixed` for one that something may also listen on (a
broker, MQTT, a pubsub, a queue, SQL with PostgreSQL's `LISTEN`); a spec without one is `mixed`.
An HTTP server or a scheduler is no connection: it starts with the lifecycle, not through
`connections`.

- `connections.open(spec)` opens the connection now.
- `connections.start(spec)` opens it at start only when it should (`shouldOpenAtStart`): it is
  eager (`isEager`, the `eager: true` of its setup), its driver is `inbound`, or something inbound
  was mounted on it before (`connections.register(spec)`, then `use('OrderListener', 'inbound')`;
  `hasInbound`). Otherwise it stays idle (`isIdle`) and opens on its first use.
- `connections.startAll(specs)` is what a host calls at bootstrap: the starts run together and all
  of them end before the first error comes out, so a failed start never leaves another connection
  opening after the shutdown closed the clients (common-t1941).
- `connection.ensureOpen()` is that first use: it does nothing once the connection opened, and
  concurrent first uses wait on one open. An optional connection known to be down fails at once;
  one whose open fails is marked down, tried again in the background, and the error comes out. A
  required one rethrows the error of its open; once it is marked down (its health check fails)
  while it never opened, it is tried again in the background too, so a readiness that keeps the
  pod out of the Service recovers without a call (nvl-t688). A
  connection whose area was stopped (`connections.stop(area)`, at shutdown) never opens again and
  fails with its unavailable error (common-t1482).
- `use(user, 'inbound')` on an `outbound` connection is `leyyo.core.connections.inbound-on-outbound`:
  nothing can listen on a driver that only sends. `assertInbound(user)` makes the same check
  without making the connection open at start, for a listener held back until it is started.
- Readiness counts an idle optional connection healthy: its health check does not run and answers
  `UP` with `{ connection: 'idle' }`, plus what its `idleDetails()` gives. An idle required
  connection is opened by its health check first (`ensureOpen`), so a database that is down reads
  `DOWN` before the first call; a required lazy connection opens at the first readiness probe.
- A connection left idle at start is logged once at `info`, `connection left for its first use`
  (with `area`, `connection`, `direction`, `required`), and its first open on use once at `info`,
  `connection opened on its first use`. **A behaviour change** (broker-308): a server that is down
  or a wrong secret no longer stops the start of a connection left for its first use; the first
  call fails instead. These two lines, the failed call, `connection down` (an optional
  connection) and the area's health check after the first use are what tell it now; `eager: true`
  brings back the failed start.
- A connection shared with another driver (a search engine or a vector store over the pool of
  `@leyyo/sql-postgres` or `@leyyo/cache-redis`) may be opened by that driver's own `connect()`.
  Its host gives `isOpen` in its spec (whether the client is open), and an idle connection whose
  client is open counts as opened: its health check pings it and `ensureOpen` opens nothing again
  (common-t1888).

## Health checks, metrics and drain needs

A package that talks to an outside system (a database, a broker, a transport server) gives the
service a health check and metrics through three small contracts of the core, never through
`@leyyo/app-infra` itself (the leyyo `prd.3.5` rule): `@leyyo/app-infra` of leyyo/app-mono plugs
its health service, its metrics and its shutdown into them when the application imports it.
Without it they do nothing, and nothing is loaded:

```ts
import { drainNeeds, healthChecks, metricFactory } from '@leyyo/core';

const published = metricFactory.createCounter({
  name: 'broker_messages_published_total',
  help: 'Messages published to a topic',
  labelNames: ['connection', 'topic'],
});
published.inc({ connection: 'main', topic: 'orders.order-created' });

if (!healthChecks.has('broker-main')) {
  healthChecks.register({ name: 'broker-main', critical: false, check: () => broker.ping() });
}
drainNeeds.need('scheduler', 60_000);
const serving = await healthChecks.isReady(); // UP or DEGRADED; true without a health package
```

- The order of the imports does not matter: what a package registered, created or told before
  the backend was plugged in is handed to it then (`use(backend)`). Values measured before are
  lost.
- `healthChecks.register` takes lowercase kebab-case names, once per process
  (`leyyo.core.health-checks.invalid-name`, `.duplicate`; common-t784); `metricFactory` takes
  snake_case metric and label names, a name once (`leyyo.core.metric-factory.invalid-name`,
  `.duplicate`; common-t789).
- One backend each: plugging in another one is `leyyo.core.health-checks.taken`,
  `leyyo.core.metric-factory.taken`, `leyyo.core.drain-needs.taken`; the same one again does
  nothing.
- Tests plug in a recording fake, `testTool.infra()` of `@leyyo/core/testing`, and reset the core
  after each test (`testResets.$testRun()`, or `$testReset()` of the three).

## Transport policy: connections that leave the machine

Every connection a driver opens goes through one decision of the core, `transportPolicy`
(todo common-1660): secure by default, whatever the environment. A driver reports what it is about
to open (its kind, its address, how it is protected, whether it carries credentials) and the core
decides; no driver reads the environment itself.

| The connection                                                  | Decision                                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| TLS with the certificate verified (`verified`)                  | goes anywhere                                                                             |
| to loopback: `127.0.0.0/8`, `::1`, `localhost`, a Unix socket   | goes as it is: a developer machine and its containers need no setting                     |
| anything else (`none`, `opportunistic`, `unverified`)           | refused, `leyyo.core.transport.refused`, unless the connection has an exception           |
| with an exception, `insecure: { reason }`, `development`/`test` | accepted; a blank reason too                                                              |
| with an exception, `staging`/`production`                       | accepted with a reason; a blank one is refused at start, `leyyo.core.transport.no-reason` |

The environment is `deployment.environment`: `DEPLOY_ENV`, else `NODE_ENV`, and `production` while
neither is stated. Every exception accepted is warned about once
(`leyyo.core.transport.exception`, in every environment), kept in `transportPolicy.exceptions()`
and listed in the health output: the non-critical check `transport-exceptions` answers `UP` with
the list in its details (kind, name, host and port, protection, credentials, reason, environment).
Errors and the listing never show a user, a password, a path or a query of an address
(common-t1675).

```ts
import { transportPolicy } from '@leyyo/core';

// In a driver, before it opens the connection, after its defaults and `.native(...)`:
transportPolicy.check({
  kind: 'postgres',
  name: this.name,
  address: options.host,
  tls: 'verified', // 'none' | 'opportunistic' | 'verified' | 'unverified'
  hasCredentials: options.password !== undefined,
  insecure: options.insecure, // { reason } from the options or <PREFIX>_INSECURE_REASON
  setting: 'SQL_POSTGRES_* or .configure({ ... })',
});
```

- The exception is per connection and says why: `insecure: { reason: 'mTLS by the Istio sidecar' }`
  in code, or `<PREFIX>_INSECURE_REASON` through the config class `TransportInsecureConfig`
  (`@Field(TransportInsecureConfig) insecure!: TransportInsecureConfig` in a driver's config). An
  unset reason is no exception.
- A whole network can be trusted once for the deployment instead of an exception per client:
  `TRANSPORT_TRUSTED_HOSTS` (hosts and `*.domains`, separated by `;`) with
  `TRANSPORT_TRUSTED_REASON` (`TransportConfig`). A connection whose host matches counts as an
  exception with that reason: listed in `exceptions()` (with `trustedHost`, the pattern) and the
  health output like any other, warned about once per pattern
  (`leyyo.core.transport.trusted`; common-t1677, common-t1680). The reason follows the same rules: a blank one passes in
  `development` and `test`, and is refused in `staging` and `production`
  (`leyyo.core.transport.no-reason`, at the check of the first matching connection). A pattern
  is an exact host or a leading `*.` matched on whole labels: `*.svc` matches `orders.prod.svc`,
  never `evilsvc.com` or `svc`; no other wildcard, no regular expression, no IP range (a pattern
  of another form refuses the `TRANSPORT` section at the load; common-t1678). The connection's own `insecure`
  wins over it when it states a reason; a blank one (`insecure: { reason: '' }`, an empty
  `<PREFIX>_INSECURE_REASON`) counts as none there, so the trusted reason is used and the
  connection is listed with its `trustedHost` (common-t2093, common-t2094). Empty by default, so nothing is trusted unless the deployment says so. In
  Kubernetes behind a service mesh doing mTLS:

  ```yaml
  env:
    - name: TRANSPORT_TRUSTED_HOSTS
      value: '*.svc.cluster.local;*.svc'
    - name: TRANSPORT_TRUSTED_REASON
      value: 'service mesh mTLS (Istio)'
  ```

- There are no per-environment defaults: a driver's default is the secure one in every environment
  (verified TLS off loopback); only the exception loosens it.
- There is no global switch that lets every connection go in plain text, not even for local runs
  (decided 2026-12-03): an exception names its connection or its network and says why, so it stays
  visible in the health output and never leaks from a local setup into production (common-t1671,
  common-t1673).
- `transportPolicy.isLoopback(address)` and `hostOf(address)` read URLs, `host[:port]`,
  `[v6]:port` and socket paths the same way `check` does.
- Every driver of the monos reports its connections (phase 2 done 2026-12-03,
  [transport-inventory.md](../../docs/transport-inventory.md)): `HttpClient` of `@leyyo/http` and
  every client that rides it, the JWKS of `@leyyo/security-jwt` (no exception: `https://` off
  loopback, always (security-t225)), gRPC, the OpenTelemetry exporter, the cloud credentials, the
  caches, the SQL, document, columnar, graph, search, vector, time series and wide column stores,
  Spanner, the email, SMS, payment and LLM providers, the brokers, the pubsubs, the queues, MQTT,
  the legacy protocols (SSH, SFTP, FTP, LDAP, IMAP, SOAP) and the scanners. A driver whose library
  hides a setting (a TLS context it cannot read) reports what Leyyo knows; its README says so.

## Network error codes

`networkErrors` holds the one table of the codes of Node.js for a server that cannot be reached
or a connection that broke (`ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `EAI_AGAIN`,
`EPIPE`, ..., `node:dns`'s `ETIMEOUT` and `ESERVFAIL` for a DNS server that gave no answer in time
or failed, and undici's `UND_ERR_SOCKET`, `UND_ERR_CONNECT_TIMEOUT`).
`networkErrors.codeOf(e)` finds the code on the error, in its `cause` chain (`fetch failed`) or in
the `errors` of an `AggregateError`, at most 5 levels deep; a driver maps such an error to its
unavailable error: `networkErrors.isNetwork(e) ? SqlUnavailableError.from(e) : e`.

## Only the application attaches

Providers and the named instances of the pools (brokers, SQL connections, caches, document stores)
are attached by the application alone. Every `attach()` asks `attachGuard.check({ kind, name,
owner })`, which refuses:

- an attach while the container creates an instance (a constructor, a factory or a `fork`):
  `leyyo.core.pool.attach-in-construction`; injectables use what the application attached, by
  name;
- an attach from the code of another package (one registered with its guard's
  `import.meta.url`, from `src/leyyo/guard.ts` or `src/leyyo/guard.ts`; the folder above `leyyo` counts
  as the package's): `leyyo.core.pool.attach-from-package`. The attach of a library that the
  application uses is let through (`BaseAttach`, below). A callback of the application that a
  package calls is the application's own code and may attach.

A setup is checked where it is created too: the frames of the driver whose `create` made it are
skipped, so the caller is the one that called `create`. A driver built on another driver (its setup
extends the other's) declares the packages it builds on in its guard, so their frames in a row count
as one creator; a driver whose setup overrides a method of the pool's setup (`attach()`) lists the
pool's package too:

```ts
packageGuard.register('@leyyo/newsql-cockroachdb', import.meta.url, {
  buildsOn: ['@leyyo/sql-postgres', '@leyyo/sql'],
});
```

`packageGuard.chainOf(name)` gives the package, the packages it builds on and those that build on
it, each way to its end; never its siblings, so another driver on the same base is still refused,
like any third package (common-t881).

### One place for what an application runs on

`BaseAttach` gathers the attaches of an application in one class, `src/leyyo/attach.ts`, so the code
of an application can be written without a word about its database, cache or broker, and the one who
runs it chooses them:

```ts
// src/leyyo/attach.ts
import { acmeStandardAttach } from '@acme/standard-attach';
import { BaseAttach } from '@leyyo/core';

class Attach extends BaseAttach {
  // Only when it builds on others.
  protected override ancestors(): void {
    this.use(acmeStandardAttach);
  }

  protected process(): void {
    this.add(NodeHttpProvider.create());
    this.add(SqlPostgres.named('orders').configure(SQL_POSTGRES_ORDERS_CONFIG));
  }
}

export const attach = new Attach();
```

```ts
// src/main.ts
import './index.ts';
import { lifecycle } from '@leyyo/core';
import { attach } from './leyyo/attach.ts';

attach.apply();
await lifecycle.start();
```

- `apply()` runs the ancestors, each after its own ancestors, then `process()`. An attach reached by
  two ways runs once. It opens no connection; the start does.
- `add(item)` takes one `Attachable`, anything with an `attach()`: the setup of a provider or of a
  data source, an `HttpClient`. Create the setup inside `process()`: a setup created anywhere else in
  the application is attached at the start also when no `add` names it.
- `process()` runs before the config is loaded, so give a setup its config token or class
  (`.configure(X_CONFIG)`), never a value of `config.get(...)`.
- Two attaches that add the same name to a pool are refused, as two attaches always are
  (`leyyo.sql.duplicate-name`), so an application never replaces a source of a library unseen. Give
  yours another name, or leave that attach out.
- It is optional: an application that attaches in its startup code or in a bootstrap hook keeps
  working.

**A library with an attach of its own** (a company's standard sources, or a source the library
insists on) exports an instance with a name that says whose it is:

```ts
class AcmeStandardAttach extends BaseAttach {
  protected process(): void {
    this.add(CacheRedis.configure(CACHE_REDIS_CONFIG));
  }
}

export const acmeStandardAttach = new AcmeStandardAttach();
```

Importing it attaches nothing. Its `process()` may attach only while an application applies an attach
that uses it; a setup it creates elsewhere, or an `apply()` it calls itself, is refused
(`leyyo.core.pool.attach-from-package`). The core knows the library by its guard, so it registers one
with its `import.meta.url` (`packageGuard.register('@acme/standard-attach', import.meta.url)`);
without it, its code counts as the application's.

**An application without attaches** says which sources it needs, by the pool and the name, never by
the technology:

```ts
sqls.needs('orders');
cache.needs(); // `main`
```

`needs(name?)` is on every data-source pool and attaches nothing. The start fails after the
bootstrap hooks when one is not attached, and one error names all of them: `The application needs
sources that are not attached: sql "orders", cache "main"`. Without it a missing source shows at its
first use.

| Key                             | When                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `leyyo.core.attach.circular`    | Attaches use each other in a circle; `path` names their classes                    |
| `leyyo.core.attach.wrong-step`  | `add` outside `process()` (in a constructor), or `use` outside `ancestors()`       |
| `leyyo.core.attach.async`       | `ancestors()` or `process()` is async; an attach runs at once                      |
| `leyyo.core.data-source.needed` | Sources named with `needs(...)` were not attached; `sources` has the area and name |

### An area is told of every attach

The package that defines a provider area may ask to be told of every provider attached to it:
`onAttach` of `provider.defineArea`. The core's log areas put a writer or a schema to work with it;
an area whose host starts its providers at bootstrap uses it to start one attached later (in a
bootstrap hook that runs after the host's, or while the application runs), as the data-source
pools do with `onAdd`:

```ts
provider.defineArea<MqttBrokerProvider>({
  area: 'mqtt-broker',
  base: MqttBrokerProvider,
  onAttach: (broker) => {
    mqttBrokerAttachWatch.added(broker); // the host listens to it from bootstrap to shutdown
  },
});
```

- It is called once per attach, after the checks of the area passed and the provider is in the
  pool (`provider.find(...)` gives it): for `.attach()` of a setup and for a setup left without it,
  which `provider.verify()` attaches at the start. A refused attach is never told.
- What it throws reaches the caller of `attach()`, so the attach fails where it was written. The
  provider stays in the pool (an instance stays in a data-source pool whose `onAdd` threw too):
  the shutdown of the area's host still finds what the hook started.
- It is part of the definition and has no register or unregister call. A second definition of an
  area is refused unless its class has the same name (`leyyo.core.provider.duplicate-area`); that
  one is a second copy of the same package, and its definition replaces the first whole, hook
  included, as its class does. `provider.$testClear(area)` and `provider.$testReset()` empty the
  areas and keep their definitions, so the package ends its own watch in a test
  (`testResets.register`).
- The pool replaces no provider and detaches none: an area keeps what was attached until the
  process ends, so there is no `onDetach`.
- The hook runs inside the application's `attach()`, after the attach guard: what it does (a
  health check, a listen) is the package's own work, never an attach.

The object between the area and its host is the same everywhere, so the core makes it:
`createAttachWatch<T>(resetKey?)` gives a new watch per call, and every data-source pool has one of
its own (`pool.$leyyo.watch`, told after `onAdd`, put back by the pool's `$testReset`). Both are
for the packages that define an area, not for applications.

```ts
// The area: one watch, told from onAttach (a data-source pool needs neither line).
export const grpcServerAttachWatch = createAttachWatch<GrpcServerProvider>(
  'leyyo.grpc.server-attach-watch', // registered in testResets
);
provider.defineArea<GrpcServerProvider>({
  area: 'grpc-server',
  base: GrpcServerProvider,
  onAttach: (server) => {
    grpcServerAttachWatch.added(server);
  },
});

// The host of a pool: a late connection joins, and the start waits for its open.
@OnBootstrap()
async connect(): Promise<void> {
  const list = sqls.list();
  watch.begin(); // sqls.$leyyo.watch
  watch.watch(this._startLate);
  // ... opens the list
}

@OnReady()
@OnVerify()
async connectLate(call?: HookCall): Promise<void> {
  await watch.settle(call?.stage !== 'ready'); // throws the error of a failed late open
}

private readonly _startLate = (database: SqlBase): void => {
  // ... registers it, then:
  watch.late(this._open(database), (e) => {
    log.error('A SQL connection attached after the start failed', e, { connection: database.name });
  });
};

@OnShutdown()
async close(): Promise<void> {
  watch.unwatch();
  // ... closes the connections
}
```

| Member                      | What it does                                                                                                                                                                                                                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `watch(listener)`           | Adds who is told from now on and may refuse. Several may watch (a host per document format); the same function twice counts once, so a host keeps its listener in a field.                                                                                                                                           |
| `observe(listener, report)` | Adds who is told once every listener of `watch` took the item, in the order they began to observe; the same function once. For a package beside the host that only looks (a migrate host that warns). What it throws, or its promise rejects with, goes to `report`: the attach stays and the next observer is told. |
| `unwatch(listener?)`        | Ends the watch of that listener or observer; without one, every watch, the observers too, and the late work is forgotten (the one host of an area, at its stop).                                                                                                                                                     |
| `added(item)`               | Tells the listeners in the order they began to watch, then the observers. What a listener throws is thrown on to the caller of `attach()` and the listeners after it and the observers are not told: a host that cannot serve a late one refuses it this way, with its own error.                                    |
| `begin()`                   | A start begins: `late` collects from here.                                                                                                                                                                                                                                                                           |
| `late(work, report)`        | Takes the promise a late attach began. During the start it is kept for `settle`; after it (or with no start begun) its error goes to `report`, where the host logs it. Never an unhandled rejection.                                                                                                                 |
| `settle(isLast = true)`     | Waits for the collected work, and for what is collected meanwhile; throws the first failure of a round as it is, which fails the start. `isLast` ends the start, failed or not; a host that waits at `ready` and at `verify` gives `false` at `ready`.                                                               |
| `isStarting`                | Whether a start began and has not ended, for a host whose late one only mounts in the attach and starts in a later hook of the start.                                                                                                                                                                                |
| `pending()`                 | The late work that has not ended, resolved when all of it ended, failed or not; `undefined` without any. For what must not run beside it (a client that needs the late listen, a close in the middle of it).                                                                                                         |
| `$testReset()`              | Ends every watch (the observers too) and the start, forgets the late work. Only for tests; `testResets` calls it for a watch made with a reset key.                                                                                                                                                                  |

- The watch decides nothing about a late one. Registering it with `connections`, its health check,
  what "eager" means, the error of a refusal (its key, `hint` and `fix`) and the log line of a
  failure after the start stay in the host.
- A host that works in passes does not `watch`: the migrate hosts of the SQL, document and search
  areas diff the pool's list instead. Each pass of the start (at bootstrap, again at verify) takes
  `list()` without the sources that already had their migrations and seeds, so one attached in
  between gets them at the next pass. One attached while the application runs gets none (the
  application calls `migrate` itself), and they say so: they `observe` the pool's watch and log
  one developer warning per such source (`leyyo.<area>.migrate.late-source`).
- An observer is for a package beside the host that only looks. It cannot refuse an attach and
  cannot break one: it is told after every listener took the item, and what it throws goes to the
  `report` it gave. It observes from its own start hook (after the host's) and needs no stop of
  its own: the host's `unwatch()` ends it with the area's late path (2026-12-23, decided by
  proposal, by the session that works the todo, not by the user yet).

  ```ts
  // A migrate host, in its bootstrap hook after the area's host:
  sqls.$leyyo.watch.observe(this._warnLate, (e) => {
    log.error('The warning of a late SQL connection failed', e);
  });
  ```

## Config values given in code

The config reads its keys from the environment and the files. A setting a company always gives
the same way can be given in code instead, as the environment would give it. Put the calls in a
company library: every project that installs it has the values, so no project and no deployment
has to set them:

```ts
import { config } from '@leyyo/core';

config.preset({ CALLER_GATEWAY_HEADER: 'X-Caller-Info' }); // under the environment and the files
config.preset({ CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24' }, { isFixed: true }); // over them
```

- The values are read and checked like the environment's: a wrong one fails the load.
- By default the environment and the files win, so a deployment can still change a value; with
  `isFixed` the code wins over them, and only a config package (a config server) wins over it.
- `config` is one engine per process, and every key belongs to one section (a second section with
  the same prefix or key is refused), so a key names one field whichever package calls `preset`.
  A key no field reads is a warning of the load.
- Call it while the modules load, before the config is loaded.

In tests, `config.$testStage(DbConfig)` puts a section aside (common-t1890): the load, its prefix,
key and path checks and every read stop seeing it, and its built values are dropped, so two
samples of the same prefix can live in one process, one at a time. Reading a staged section is
the developer error `leyyo.core.config.staged`. `config.$testUnstage(DbConfig)` puts it back; the
next read builds it again. The class stays registered, and `config.$testReset()` keeps the staged
sections staged.

## Wrapping methods

`defineMethodInterceptor` wraps a method of any class, a service of `@Injectable` or any other,
the way `defineInterceptor` wraps handlers; retries, circuit breakers, transactions and caching are
built on it:

```ts
const retryDef = defineMethodInterceptor<number>({
  fqn: 'velo.Retry',
  around: async (call, next) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await next();
      } catch (e) {
        if (attempt >= call.options) throw e;
      }
    }
  },
});
export const Retry = retryDef.factory((times: number) => retryDef.decorate(times));

@Injectable()
class StockService {
  @Retry(3)
  async reserve(sku: string): Promise<void> { ... }
}
```

- `call` gives the instance, its class, the method's name, the arguments and the options;
  `next(args?)` runs the next interceptor, then the method, with other arguments when given.
- The interceptors of one method run in their written order, the first outermost; `after: [Other]`
  puts one inside another whatever the order. The chain is planned once per class and method (common-t1703).
  The order is a stable topological sort (`stableTopologicalSort`, also behind the middleware of
  the pipeline and the `after` / `before` of lifecycle hooks): what no constraint moves keeps its
  place in the order given (here the written one), and an `after` moves only what it names, so
  the order can be read from the code and one new constraint does not reshuffle the rest.
- The method is wrapped where the decorator is written: a subclass that overrides it writes the
  decorators again.
- Only instance methods: the chain is planned for the class of the instance a call is made on, so
  on a static method it would never run (a `@Transactional` without a transaction; common-t1607). An interceptor
  on a static method fails as the class is defined, `leyyo.core.method-interceptor.static`; move
  the method into an `@Injectable` service.

## Display fields of literal and enum values

`defineLiteral` and `defineEnum` take `display`: what a menu, a combo or a badge shows next to the
text of a value, by value (its text for a number). The fields are those of a `DisplayLookup` of
leyyo/entity-mono: `icon`, `color`, `bgColor` and `url`, each optional.

```ts
defineLiteral(CountryItems, FQN.of('Country'), {
  display: { TR: { icon: 'flag-tr', bgColor: '#e30a17' }, DE: { icon: 'flag-de' } },
});
defineEnum(Priority, FQN.of('Priority'), { display: { 2: { color: '#d32f2f' } } });

valueDisplays.of(CountryItems); // Map { 'TR' => {...}, 'DE' => {...} }, also by the FQN
valueDisplays.find('com.acme.Country', 'TR'); // { icon: 'flag-tr', bgColor: '#e30a17' }
```

- A literal or an enum that gives display fields is shown with a `DisplayLookup` (its views fill
  an enum field with them, `leyyo extract` writes `type CountryLookup = DisplayLookup<Country>`); one
  without them, or with `display: {}`, with a `BaseLookup`. Write `display` in place in the call:
  `leyyo extract` reads it from the source and cannot see an object built elsewhere.
- Values without an entry have no display fields; `valueDisplays.of` is `undefined` for a
  definition that gives none.
- The definition is checked before anything is registered: `leyyo.core.display.unknown-value` for
  a key that is not a value, `leyyo.core.display.unknown-field` for a field other than the four,
  `leyyo.core.display.invalid-field` for an entry that is not an object or a field that is not a
  non-empty text.
- The fields change nothing of the type: cast, the schema and the texts of the values stay as
  they are.

## The dependency graph: `appGraph`

`appGraph.of(container?)` gives the graph of the application (the global container by default)
as plain data, `{ nodes, edges }`, for tools and docs, and `appGraph.toMermaid(graph)` draws it as
a Mermaid `flowchart LR`, as nestjs-spelunker and Nest Devtools do for NestJS (common-151):

```ts
await lifecycle.start();
writeFileSync('graph.json', JSON.stringify(appGraph.of()));
writeFileSync('graph.mmd', appGraph.toMermaid(appGraph.of()));
```

- Nodes by `kind`: `provider` (every key of the container: what `provide` gave and every
  `@Injectable` class it sees), `unit`, `entry` (an entry of a unit whose class is not loaded),
  `middleware` (by its FQN), and what a package contributes (`route`). An `id` is
  `<kind>:<label>`, the label the FQN of the class or decorator, the token's name or the route.
- Edges from the node that needs to the node it needs: `injects`, `contains` (a unit and its
  entries), `uses` (a middleware on a class, with `member` for one on a method).
- What one injects is known once its instance was created, so read it after the start.
- A package adds what only it knows with `appGraph.contribute((builder, container) => { ... })`
  (`builder.node`, `builder.edge`, `builder.keyNode`); it returns the function that removes it
  (common-t1929, common-t1930).

## Unions

A union of object types picks its member by a field or by a key, never by trying each member, and
then walks the value as that member (its fields, validators and pipes; common-t1130, common-t1137):

```ts
// the members' own literal fields: { type: 'car' } is a Car
class Car { @Field("'car'") type = 'car' as const; @Field('string') model!: string; }

// a rule of a type, once, for every union it is in
variants.define('kind', VehicleKind, { bus: Bus, van: Van }); // by a field (also one on the wire only)
variants.defineKeys({ passengers: Bus, capacity: Van });     // by a key only the type has

// at one field
@Field('velo.Car | velo.Truck')
@Discriminator('type', { cr: Car, tr: Truck })
vehicle!: Car | Truck;
```

- A boolean literal names a member like a string or a number: `{ ok: true; body: T } | { ok: false }`
  is told apart by `ok` alone; a text `'true'` is no match.
- Without a common field, each member's required field no other member has tells it.
- Declarations that differ are a developer error at the start; a value that fits no member or more
  than one is a validation error at its path. The start's check (`variants.check()`) reads the
  classes the registry knows: a DTO whose only decorators are `@Field`/`@Infer` is known from its
  first instance on, see "Classes with only member decorators" (common-t1957); one not made by the
  start is checked when its union is first read.
- A member another member holds is a developer error: a format with its own primitive
  (`string | Email`, `number | Integer`) or two spellings of one type (`List<T> | T[]`).
- JSON input never gives the `Set` of `string[] | Set<string>` or the `Map` of
  `Record<string, T> | Map<string, T>`; they are picked only for values made in code (common-t1704).
- Different formats (`Email | Phone`) are tried in the written order; a value two formats accept
  takes the first.

The design is in `docs/type-reflection.md` of leyyo/common-mono, "Unions".

## Classes with only member decorators

A class decorator links its class to the registry when the class is defined, so
`registry.classesBy(def)` (and every check built on it: `deprecations.list()`, the variants check,
a `catalog.onLoaded` listener) sees it at once. A class whose only decorators are on members (a DTO
of `@Field`s, a plain class with a `@Deprecated()` method) has nothing that runs at its definition,
so it is linked by its members (common-1728):

```ts
class OrderInput {
  @Field('string')
  title = '';
}

registry.classesBy(Field).includes(OrderInput); // false: never made, never asked about
new OrderInput();
registry.classesBy(Field).includes(OrderInput); // true
```

- An instance member links its class when the first instance is made (a TC39 initializer of the
  member, run in the constructor). The class is the one that declares the member: an instance of
  a subclass links the parent that declares it (common-t1952, common-t1953).
- The cost per instance after the first is one closure call that reads a flag, once per class
  with such members (not once per member).
- A static member links its class when the class is defined (common-t1954).
- A query about the class (`registry.decoratorsOf`, `registry.has`) links it too, as before.
- A class never made and never asked about stays unknown: `classesBy` and the checks of the start
  do not see it. A DTO only read with `parseInput` is made by it, so it is known from the first
  read; give a class a class decorator (`@Fqn`) to have it known from its definition.
- `memberOnlyReport.log()` names the classes that stayed unknown: one `info` line of the logger
  `leyyo.core.MemberOnlyReport`, `member-only classes not linked` with `count` and `classes`, for
  the classes the manifests of `leyyo extract` (`dist/leyyo.manifest.json` of the application and of
  its packages) name with a member `@Deprecated()` that were never linked (common-t1958);
  `memberOnlyReport.unlinked()` gives the same names as a list. Without manifests or with every
  class linked, nothing is written (common-t1959).
- Only the application calls it, e.g. in an `@OnReady()` hook; nothing calls it on its own. Without
  the call the start reads no manifest and writes no line for it, whatever the log level
  (common-t2085; decided 2026-12-23, it was a `debug` line of every start before).

  ```ts
  @Injectable()
  class StartReports {
    @OnReady()
    report(): void {
      memberOnlyReport.log(); // the member-only classes of the manifests, never linked
      deprecations.log(); // the deprecated objects loaded, see "What is deprecated"
    }
  }
  ```

- The report only names the classes and never links them from the records: the records keep no
  handle to import such a class (most have no FQN), importing it would run its module at start,
  and the type records (`types.json`) keep no `@Field`-only DTO, so the variants check could not
  use them anyway.
- A member decorator that needs a class decorator (`requiresClass`: the hooks, `@OnConfigChange`,
  `@OnLocalEvent`) on a class with none never links it, and a constructor never throws for it: the
  start fails with `leyyo.core.decorator.requires-class` and the line of the member (common-1779,
  common-t1955). Another constraint broken by a parent (a conflict) fails the first instance, as
  it failed the first query before.

## Mapped types: `ReplaceFields`

A TypeScript mapped type alias has no class and no record of its own; `leyyo extract` writes each use
of it as its form in the type expression, over the DTO or shape it maps:

| TypeScript alias                                         | Written as                       |
| -------------------------------------------------------- | -------------------------------- |
| `{ [K in keyof T]: T[K] }`                               | `T`                              |
| `{ [K in keyof T]: T[K] extends From ? To : T[K] }`      | `ReplaceFields<T, From, To>`     |
| `{ [K in keyof T]?: ... }` / `{ [K in keyof T]-?: ... }` | `Partial<...>` / `Required<...>` |

```ts
// A value as JSON gives it back: its times are ISO strings.
export type StoredValue<T> = { readonly [K in keyof T]: T[K] extends Date | undefined ? string : T[K] };
pause?: StoredValue<JobPause>; // ReplaceFields<leyyo.scheduler.JobPause, date | undefined, string> | undefined
```

`ReplaceFields<T, From, To>` gives every field of `T` whose type lies inside `From` (each member of
its union, the `undefined` of an optional field included, is a member of `From`) the type `To`; an
optional field stays optional, a field partly outside `From` keeps its type, as `T[K] extends From`
does. A replaced field drops the validators and pipes of its old type; no field initializer is a
default. Any other mapped type (an `as` clause, a value that is not `T[K]`, `From` or `To` naming a
type parameter) has no type expression: write the type by hand.

## Formats and their wire form

A validator that can be a format type (named as a field's type, or given to `defineFormat`) names
the JavaScript type of its values, its `primitive`; there is no default, so one without it is a
`DeveloperError` (`leyyo.core.format.no-primitive`). The wire form follows from it: a `date` is
an ISO 8601 text in UTC, a `bigint` a decimal text (JSON has no bigint), the others as they are.

```ts
// Velo: the time a rental bike came back, cast from '2026-11-19T08:30:00.000Z' to a Date
export const IsReturnTime = defineValidator({
  fqn: 'velo.rental.IsReturnTime',
  primitive: 'date',
  message: 'Must be a return time',
  check: (value) => (value instanceof Date ? undefined : {}),
});

class RentalReturnDto {
  @Field('velo.rental.IsReturnTime')
  returnedAt!: Date;
}
```

- A format may name its own GraphQL scalar, read by `@leyyo/graphql`:
  `scalar: { name: 'Email', specifiedBy: 'https://www.rfc-editor.org/rfc/rfc5321#section-4.1.2' }`
  on `leyyo.core.Email`.
- `formatOf(fqn)` gives a format's FQN, primitive and scalar; `listFormats()` every format.
- The options of a format are an object argument of the field's whole type, as in an interface:
  `@Field('leyyo.core.Integer<{ min: 1, max: 100, default: 2 }>')` gives the field the type
  `leyyo.core.Integer` and the options `{ min: 1, max: 100, default: 2 }`, the same as the record
  `leyyo extract` writes for `limit: Integer<{ min: 1, max: 100, default: 2 }>` (common-t1652). The
  values are JSON's: numbers, strings in `'` or `"`, `true`, `false`, `null`, objects and arrays,
  nested; a key is a name or a string, written once (common-t1653). An object argument anywhere
  else (`List<leyyo.core.Integer<{ min: 1 }>>`, `leyyo.core.Integer<{ min: 1 }> | undefined`), a
  second argument beside it or a value that is no JSON value is `leyyo.core.dto.invalid-type` as
  the class is defined, with the column and the reason; `cast`, `isType` and `parseType` take no
  options (a `TypeSyntaxError`). Options inside another type go into the rule's decorator:
  `@Integer({ min: 1 })`, `@Integer.items({ min: 1 })` (common-t1654).

The rule and its readers are in `docs/type-reflection.md` of leyyo/common-mono, "The primitive and
the wire form".

### Text sources and JSON bodies

An input from a text source (the path, the query, a header, the environment) is read leniently: a
boolean takes `"yes"`, `"true"` or `"1"`, a number `"22"`, a list a single value, as a text source
can carry nothing else. A JSON body has types of its own, so it is read strictly: `"yes"` for a
boolean or `"22"` for a number fails with a `ValidationError` (422), as class-validator and typia
answer (common-t1733). A transport marks the object it built from a JSON body with
`jsonInput.mark(raw, except)`, `except` naming the top-level fields it took from a text source;
`@leyyo/server` does it for a body whose `Content-Type` names JSON. Dates and the other formats
read from their wire form in both. An input not marked is read leniently.

A `date` is read from a number (milliseconds) or an ISO 8601 text, strictly: a day
(`2026-02-28`) or a date-time with hours and minutes (`2026-02-28T10:00`, seconds and a fraction
optional, `T` or a space), every part on the calendar and the clock. `2020-02-30` and
`2021-02-29` fail as `not on the calendar`; they are never rolled over into March. A date-time
without an offset is read in UTC, like a day alone, never in the server's time zone: times travel
in UTC between services, and one text gives one instant on every server (`2026-02-28T10:00` is
`2026-02-28T10:00:00Z`; `+03:00`, `+0300` and `Z` are read as they say).

## Rules said twice

`leyyo extract` and `leyyo fill` warn on what a field says twice: a validator its format implies, a
rule its format covers (`@Trim()` on a `PlainText` field), a limit given by a format option and by
a rule (`PlainText<{ max: 200 }>` with `@MaxLength(200)`), two rules that are the same. Whoever
writes a rule or a format tells how it relates to others; nothing of it changes what runs:

```ts
defineValidator({
  fqn: 'velo.IsTrimmed',
  // ...
  sameAs: ['leyyo.rule.Trim'], // the same rule as another
  coveredBy: ['leyyo.core.PlainText'], // formats that apply it already
});
defineValidator({
  fqn: 'velo.Slug',
  // ...
  covers: { rules: ['leyyo.rule.Trim'], options: { max: 'leyyo.rule.MaxLength' } },
});

// for rules of other packages, from outside
ruleRelations.equate('com.other.NoEdges', 'leyyo.rule.Trim');
ruleRelations.cover('com.other.Code', { rules: ['leyyo.rule.IsUppercase'] });
```

The manifest of a package carries them, so the CLI sees the relations of packages it does not
import.

## Undeclared fields

A key a DTO does not declare is dropped by `cast`, unless the DTO is `@AllowExtraProperties()`
(kept) or `@Strict()` (an input fails with `unknown field` at its path). A dropped key is said by
the warning `undeclared input fields were dropped` (`leyyo.core.dto.input.dropped`) or
`undeclared output fields were dropped` (`leyyo.core.dto.output.dropped`), with the DTO and the
keys, never their values. It is logged at most once a minute per DTO class and side, not at each
request: a client that keeps sending an old field fills no log, and a dropped output field never
hides a dropped input field of the same DTO.

A `null` for an optional declared field is not a dropped key and is not logged: the field stays
absent, as if the caller left it out, so the handler's default applies (`isElectric?: boolean`
sent as `null` answers with the default, nvl-t201). Clients send `null` for "not set" all the
time; a line per request for it would be noise (decided with common-1751).

## Limits on hostile input

`parseInput` takes the limits of `InputConfig`, so the shape of a small body cannot tie up a
service or reach the logs unmasked:

```text
INPUT_MAX_ITEMS=10000    # per array, list, set, map or record
INPUT_MAX_KEYS=1000      # per input object of a DTO
INPUT_MAX_DEPTH=64       # levels
INPUT_MAX_ISSUES=100     # problems collected before the walk stops
```

- An input object of a DTO with more keys than `INPUT_MAX_KEYS` is refused at `$` before any of
  its fields is read: no field runs, nothing is learnt for the masks and no extra field is listed.
  Its keys are listed once, here; a transport hands the object as it came and does not copy it
  first (`@leyyo/server`, common-1727).

- The walk counts type problems and broken rules together. At `maxIssues` it stops, and the
  `ValidationError` ends with one `TooManyIssuesError` (`More than 100 problems below $; the rest
is not checked`); a union's trial of a member stops at its first problem. `cast` and
  `parseInput` take `maxIssues` per call too.
- A `MultipleError` joins the stacks of its first five items into its own as "Suppressed"
  sections and ends with `... N more suppressed`; the stacks of the others are never built (common-t1471).
  In a log line those sections are masked like the items themselves: a message filled from a
  `@Pii` or `@Secret` param is written with the masked param. An error placed in a field of a line
  (`log.warn('retrying', { last: error })`) is written with its masked message too.
- `LOG_PII_KEYS` takes its keys separated by `;`, the separator of every config list
  (`iban;taxNo`), or by `,` (`iban, taxNo`); before the config loads the process's own variable is
  split the same way, so every key masks from the first line on.
- A `string` or `PlainText` field takes an entity reference `{ id }` as its id only when `id` is a
  string, a number or a bigint, one level deep: `{ "id": 5 }` is `"5"`, `{ "id": { "id": 5 } }`
  is a validation error.
- The log copy (`redact`, every value a logger writes) goes 64 levels into objects and writes
  deeper ones as `[Deep]`. An `unknown`, `any` or `object` value of an input, and each extra an
  `allow` DTO keeps, counts against `INPUT_MAX_DEPTH` (common-t1724), `INPUT_MAX_KEYS` and
  `INPUT_MAX_ITEMS` at every level, and its problem names the level where the limit was passed
  (`Expected unknown at $.options.a.b.….b, got object (deeper than 64 levels)`). It never holds a
  key that sets a prototype: `__proto__`, or `constructor` with an object, is refused (`a key that
sets a prototype`), since `Object.assign(target, dto.meta)` or a deep merge of the application
  would set the prototype of its target; a `constructor` with a text stays (common-t1889,
  common-t888). One of an output is kept as it came, out of its reach. A copy that throws
  (a pipe, a getter, a Proxy) writes `[Unreadable]` for the field, never the value
  (common-t1465). The `response` copy goes 256 levels deep and writes deeper ones as `[Deep]`
  too, so a handler that answers a value deeper than the stack allows answers instead of failing
  with a `RangeError`; an input inside `INPUT_MAX_DEPTH`, echoed in an answer, keeps all of it.
- A `bigint` is read from a text of at most 400 characters: `BigInt` of a long text is not linear
  (a million digits take about 50 ms), so a longer one fails as `longer than 400 characters`
  before it is read, as a `number` text does.
- `checkRule` answers at most `maxIssues` violations (`INPUT_MAX_ISSUES`, 100, unless the call
  gives its own); the parts after them are not checked.
- The strings of a `@Pii` field that is a list, a set, a map or a record (`@Pii() emails:
string[]`) are learnt as personal data one by one when the input enters, as a text field's value
  is, so a later bare copy (a database error that echoes one) is masked in the log too.

## Patterns of the code: `patternSafety`

A regular expression of the code (a rule's pattern, a field's format) runs on the callers' text in
the backtracking engine of JavaScript, where some shapes take a time exponential in the text: a
short input blocks the event loop (ReDoS). `patternSafety.problemOf(pattern)` reads the expression
and returns, as a sentence, what makes it unsafe, or `undefined` (rule-226, common-t1975 to
common-t1977):

```ts
patternSafety.problemOf('^[a-z]+(-[a-z]+)*$'); // undefined
patternSafety.problemOf('^(a+)+$'); // 'a repeat of it ends in a repeat of the same characters ...'
```

It refuses nested repeats of the same characters (`(a+)+`, `(\w+\s?)*`), a repeat of something
endless that matches nothing (`(a*)*`), repeated alternatives that start alike (`(a|ab)*`), any
other repeat that reads one text in two ways (`(.*,)*`, `(\w+\d)+`) and backreferences. A repeat
with a count is weighed instead: the check takes the texts the repeat reads in the most ways (as
long as it can read, 100 characters when it holds an endless repeat), counts the steps an engine
makes on them, and refuses it when they take about a tenth of a second. So a phone number
(`(?:\d{1,4}[ -]?){2,8}`) and a name (`(?:[a-z]{1,30} ?){1,4}`) pass, `(\d+,?){10}`, `(a+){20}` and
`(a{0,10}){10}` do not; repeats side by side are weighed together (common-t2208, common-t2209). A
repeat ends at a `$` without the `m` flag (`(?:[a-z]+(?:-|$))+`), and a negative lookahead of plain
characters beside a character is understood (`(?:(?!-->)[^])*-->`, `\*(?!\/)`). The check itself has
a fixed budget of work: an expression too large (at most 20,000 characters are read) or nested too
deep to tell is refused too, soon (common-t2217). A pattern that may start anywhere and match
nothing (`(?:\d+,?){0,5}$`) is weighed by the places an engine tries before its match
(common-t2216). Repeats side by side that take the same characters (`^\d+\.?\d*$`), and a few by a
count (`^(\d+,?){3}$`), are polynomial and pass: their time grows with a power of the length, so
bound the text. On a field a length rule does it (see "Length rules before patterns" below);
elsewhere check the length first. Of a Unicode property (`\p{L}`) and a class of the `v` flag the
ASCII characters are asked of the engine (`\p{L}+(?:[ '-]\p{L}+)*` passes); beyond ASCII they count
as every character, so they refuse rather than pass. The rules `Matches` and `NotMatch` of
`@leyyo/rule-validator` refuse such a pattern when they are made; one you measured runs there with
its reason, `{ pattern, checked: { reason } }`. The patterns of callers (the `matches` filter of the
stores) go through the stricter linear subset of `@leyyo/document` instead, which also never runs
them on the engine of JavaScript.

**Behaviour change (2026-12-25):** `(.*,)*`, `(\w+\d)+` and `(a+){20}` passed before and are refused
now, where a rule with such a pattern is made (common-t2192 to common-t2194). So are counts inside
counts (`((a+){5}){5}`, `(a{0,10}){10}`), and alternatives that are alike only by the `i` flag beyond
ASCII (`(é|É)+`), an inline flag (`(?i:a|A)+`) or `[^]`, which was misread (common-t2201,
common-t2202, common-t2205). A count alone refuses nothing: `(\d+,?){5}` passed as a count up to 10
and is refused, being slow on 100 digits (common-t2208).

### Length rules before patterns

A rule that runs a pattern (`Matches`, `NotMatch`, or a validator of the project with
`runsPattern: true`) never runs on a value that a length or size rule of the same field refuses,
whatever the order they are written in: `MinLength`, `MaxLength`, `BetweenLength`, `MinItems`,
`MaxItems`, and every rule whose `json-schema` states such a bound (`PlainText({ max: 200 })`,
`NotEmpty`), when the bound is what broke. Item by item, a `MaxLength.items` stops the pattern of that
item only; a list of too many items stops the pattern of all of them. The order of the issues stays
as written.

**Behaviour change (2026-12-25):** a value too long (or too short) for its field is told as that
only, no longer also as not matching the pattern (common-t2185 to common-t2187).

## Wire types (`@leyyo/core/wire`)

The shapes core sends, for a front end or another runtime that must not load core (it runs on
Node.js). `LanguageCodeItems` and `LanguageCode`, the ISO 639-1 codes (`leyyo.core.LanguageCode`),
come as a list too: `import { LanguageCodeItems } from '@leyyo/core/wire'` loads in a browser, the
module bundled on its own without Node.js (common-t1857); its list is a copy of the core's, with the same
values. As types only: `ErrorResponse` (the body of an error answer: `name`, `message`, `params`,
`status`, `time`, `correlation`, `services`, and `items` of a `MultipleError`), `PublicError`,
`ErrorItem`, `ErrorParams`. Import them with `import type { ErrorResponse } from
'@leyyo/core/wire'`; the module imports nothing of Node.js or of core (doc-208, common-t1794).

## Editor features (`@leyyo/core/editor`)

`@leyyo/cli-ts`, the TypeScript plugin of the leyyo CLI, loads `@leyyo/core/editor` through
`"leyyo": { "editor" }` of this package.json. Nothing to set up beyond the plugin (`leyyo editor`).
The module loads nothing of the core (no registry, no polyfill, no config sources); it reads the
program the editor holds, the env files and the manifests (`dist/leyyo.manifest.json`) of the
dependencies, each file again only when it changed.

| What                     | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| completion               | the type of a field in `defineAslRules(fqn, { shopId: '…', size: { type: '…' } })`: the built-in types, the types the package defines (`defineLiteral`, `defineEnum`, `defineValidator`, `@Fqn` DTOs) and those of its dependencies; inside `List<…>` only the name at the cursor                                                                                                                                                                         |
| `leyyo.ctx.type`         | a type of a field nobody defines: a bare lower-case name that is no built-in (`'text'`, `'integer'`, now `leyyo.core.PlainText`, `leyyo.core.Integer`), or a dotted name below a namespace the editor knows all of (the package's prefix, a dependency's manifest)                                                                                                                                                                                        |
| completion               | the type of `@Field('…')`, `@Input('…')`, `@Output('…')` and `@InputFor(mediaType, '…')` imported from `@leyyo/core`, the same names as above (and the classes of `@Entity` and `setFqn`); a decorator of the same name from another library is left alone                                                                                                                                                                                                |
| `leyyo.type.name`        | a type of those decorators nobody defines, by the rule of `leyyo.ctx.type`; the type registry would refuse it only when the class is first used                                                                                                                                                                                                                                                                                                           |
| `leyyo.type.unloaded`    | a type of the package whose module its files import only with `import type` (as `consistent-type-imports` asks for a class named only by its FQN) and nowhere as a value, for its side effects, by `export ... from` or `import()`: the module never runs, so the start refuses the handler with `leyyo.core.handler.unknown-type`. A module nobody imports is not warned of (an entry, or loaded by path); a test file's import loads nothing (nvl-1039) |
| `leyyo.decorator.target` | a decorator imported from a package, on a target its manifest does not name (`@Post()` on a field, `@Body()` on a class): the decorators of Leyyo are typed for every target, so TypeScript takes them, and the registry refuses them only when the class is defined. A relative import and a decorator without targets in its manifest are left alone                                                                                                    |
| completion               | `prefix` of `@Config(fqn, { prefix: '…' })` and `forkConfig`: the prefix of the class name (`OrdersDbConfig` → `ORDERS_DB`), then the prefixes of the keys of `.env` / `.env.example` no section claims                                                                                                                                                                                                                                                   |
| `leyyo.env.missing`      | a required field of a `@Config` section (no initializer, not `?`, no `\| undefined`) whose key, `@Alias` keys and `fallback` key are in neither `.env` nor `.env.example` of the package; fix: add `KEY=` to `.env.example` (`.env` when it is the only one)                                                                                                                                                                                              |

- The field names of a schema and of `ctx.set('…')` are left to TypeScript: `AslSchema<T>` already
  completes and checks them.
- A package with neither env file (a library) is not checked. `onDemand` sections, switchable
  sections set to `off`, the common section (no prefix) and `@ConfigKey` fields of a section with a
  `path` (they may come from the JSON files) are skipped; nested DTOs give their own keys.
- The readers (`editorFiles`, `editorSyntax`, `editorDefinitions`, `editorManifests`) are exported
  for the editor entries of other leyyo packages (`@leyyo/common-i18n/editor`).

## Test helpers

`@leyyo/core/testing` holds helpers for the tests of every leyyo package and application. It
imports no test runner, so it works under Vitest, `node:test` or any other; it is never loaded by
`@leyyo/core` itself (common-t1705).

```ts
import { testTool } from '@leyyo/core/testing';
```

| Helper                                      | What it gives                                                                                                                                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `testTool.source(values?, name?)`           | a config source of raw values (`test` by default); without values an empty one. It reads `values` live; `clear` deletes from them and records the keys in `cleared`                           |
| `testTool.errorOf(work)`                    | what `work` throws, or `undefined`                                                                                                                                                            |
| `testTool.rejectionOf(promise \| work)`     | what a promise rejects with (or `work` throws or rejects with), or `undefined`                                                                                                                |
| `testTool.codeOf(work)`                     | the key of the `DeveloperError` that `work` throws; `not-developer-error: ...` for another error, `undefined` when it returns                                                                 |
| `testTool.rejectionCodeOf(promise \| work)` | the same for a rejection                                                                                                                                                                      |
| `testTool.settle(ms?)`                      | waits `ms` milliseconds (`0`: after the timers queued so far)                                                                                                                                 |
| `testTool.flush()`                          | waits for the I/O callbacks queued so far (`setImmediate`)                                                                                                                                    |
| `testTool.transport(sent?)`                 | a hook transport in memory: `sent`, `asked`, `handlers`, `modes`, an `answer` for `request`, `deliver(channel, data)`                                                                         |
| `testTool.infra()`                          | health, metrics and drain needs in memory, plugged into `healthChecks`, `metricFactory` and `drainNeeds`: `checks`, `metrics` (each with its `calls`), `needs`, a settable readiness `status` |
| `testTool.lifecycle(classes?, options?)`    | a lifecycle over a container that sees only `classes`, with a registry of its own; `{ strict: true }` makes it strict (below)                                                                 |
| `testTool.envOf(prefix, env?)`              | the non-empty variables `<PREFIX>_*`, keyed in camelCase (`GRAPHDB_NEO4J_URL` → `url`); a server suite runs when its keys are set                                                             |

```ts
config.load({ sources: [testTool.source({ ORDERS_PAGE_SIZE: '30' })] });
expect(testTool.codeOf(() => Config('bad name'))).toBe('leyyo.core.fqn.invalid');
expect(await testTool.rejectionOf(store.open())).toBeInstanceOf(StoreUnavailableError);

const sent: SentEvent[] = [];
hooks.add(testTool.transport(sent));

const neo4j = testTool.envOf('GRAPHDB_NEO4J');
describe.runIf(neo4j['url'] !== undefined)('on a server', () => { ... });
```

### A strict container: a dependency the test did not give fails loudly

A test that lists its classes (`testTool.lifecycle([OrderService])`, `new Container({ classes })`)
still reads an `@Inject` accessor only when it is used, so a dependency the test forgot shows at
that read, and code that catches errors around it can hide it. With `strict` the start checks
every `@Injectable` class the container sees: each `@Inject` accessor, and each `inject()` read
that `leyyo extract` recorded, must have a provider, or the start fails with the `DeveloperError`
`leyyo.core.di.no-provider`, naming the missing class and the class that needs it (nvl-1036).

```ts
const lifecycle = testTool.lifecycle([OrderService], { strict: true });
await lifecycle.start();
// DeveloperError leyyo.core.di.no-provider:
// No provider for StockClient, required by the @Inject accessor OrderService.stock

const container = new Container({ classes: [OrderService], strict: true });
container.provide(StockClient, { useValue: stockMock }); // or list StockClient in classes
```

It is off by default: a test that relies on the real classes of the file keeps running as before.

### A stand-in: a test replaces the provider the application attaches

The application attaches its providers itself, often in a bootstrap hook (a JWT security
provider, a mail client), so a test cannot attach another one of the area before or after it: the
second is refused (`leyyo.core.provider.already-defined`). A provider whose `isStandIn()` answers
`true`, attached by the test before the start (the `setup` of a test application), takes the place
of the application's own: the application's later `.attach()` of a provider of that area (of the
same name, in an area of several) attaches nothing and returns the stand-in, as `overrideProvider`
and `overrideGuard` of NestJS replace one (nvl-1036, common-t2141, common-t2142). Test doubles of
leyyo answer it on request and refuse to be made outside tests: `TestSecurityProvider` of
`@leyyo/security/testing` with `isStandIn: true` gives the routes a role without a token.
`isStandIn()` is `false` by default, so outside a test nothing changes.

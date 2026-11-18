# Leyyo and NestJS

A technical comparison of Leyyo with NestJS (v11), from a developer's point of view (written
2026-11-14, brought up to date 2026-11-18 after the type reflection work). Documentation, website,
ecosystem and adoption are left out on purpose. Sources: the code of
leyyo/core, leyyo/common-i18n, leyyo/server-mono, leyyo/http-mono, leyyo/security-mono,
leyyo/rule-mono, leyyo/test-mono, leyyo/caller-mono, leyyo/app-mono, leyyo/cli-mono and the
`orders` service of leyyo/playbook-mono.

Leyyo is in development and not published yet; what is still being built is listed at the end and
counted as such, not as a weakness. It targets new projects: it is built on the standard TC39
decorators, which an existing NestJS code base (experimental decorators) cannot switch to
piecemeal.

**One yardstick.** Each section compares one thing on one axis:

- **Design against design:** Leyyo's model against Nest as it is normally used (the official
  packages and the community packages most teams add), not against what Nest could be made to do.
- **Defects against defects:** Leyyo's open audit items against Nest's everyday pitfalls (section
  26), never Leyyo's design against Nest's bugs or the other way round.
- **Measured against measured:** speed, cold start and throughput are claims until the benchmark
  against Nest (`docs/todo.md` [78]) runs; the text says so where it makes one.

## 1. Decorators and metadata

**NestJS** runs on TypeScript's experimental decorators with `emitDecoratorMetadata` and
`reflect-metadata`; constructor injection works because the compiler writes parameter types into
metadata. The cost: esbuild and SWC do not emit it fully (Nest needs its own SWC builder setup), a
dependency imported with `import type` or typed as an interface is `Object` at runtime (the
familiar "Nest can't resolve dependencies of X (?)"), and the model is not the language standard.

**Leyyo** uses standard TC39 decorators; no `reflect-metadata`, only the `Symbol.metadata`
polyfill, which keeps its symbol: a class decorated before it, or a library that replaces
`Symbol.metadata` later, is a developer error instead of metadata split silently. Metadata lives
on `context.metadata` and in the registry. Every decorator is a definition
(`registry.define({ fqn, targets, validate, onDecorate, replace })`) with its targets, repeats,
conflicts and stereotype checked centrally, so misuse fails at startup instead of being ignored
(section 2).

TC39 has no parameter decorators and no runtime types. Leyyo takes types from its own type system
(`@Field('leyyo.core.PlainText | undefined')`, FQNs) and from the compile-time manifest of `@leyyo/build`
(ts-morph). The developer writes a type once: `leyyo fill` fills an empty `@Field()` from the
TypeScript type of its field (classes by their FQNs) and `@Dto()` of a generic DTO with its
parameters, and `@Fqn(FQN)` adds the class name to the project's FQN scope. Where Nest relies on the
compiler's metadata, Leyyo relies on its own build step: `leyyo fill` and `leyyo gen` are part of
the model, not an extra. What they give: a type is written once (the TypeScript type, not again
in a decorator), and interfaces and type aliases are known at runtime (section 8), which no
compiler setting gives Nest.

## 2. Decorators as a platform

**Nest** gives `SetMetadata`, `applyDecorators` and `createParamDecorator`. A decorator is a
function that writes a key; nothing checks where it is put, whether it repeats, how it is
inherited or which decorators it conflicts with.

**Leyyo's** `registry.define(...)` makes every decorator a definition with rules the registry
enforces:

- targets (class, method, field, accessor...), `once` or `multiple`, inheritance (`override`,
  `inherit`, `none`), `requiresClass` (a member decorator that needs a class decorator);
- one category, free tags and contexts (`http`, `ws`, `event`...); middleware of another context
  on a handler is refused;
- conflicts (`def.conflicts(...)`, symmetric, by definition or by FQN, also through aliases),
  checked when a class is linked and again before `running`;
- aliases that can only narrow, and aliases that extend: a product renames and specializes a
  library decorator without copying it;
- `ClearProto({ tags })` drops inherited decorators, `@IgnoreRules(Get, Output)` on one member,
  `ClosedForAssign` closes a class to later assignment, `registry.assign` puts a decorator on a
  class from outside;
- `system` decorators (`@Fqn`, `@ClearProto`) cannot be aliased; the registry locks with the
  lifecycle, and a mistake after the start is a `LateSetupError`.

## 3. Reflection

**Nest:** `Reflector` reads metadata by string keys (`get`, `getAllAndOverride`), and
`DiscoveryService` with `MetadataScanner` walks providers and methods. Keys are untyped strings;
nothing knows which decorators exist, where they may go or which ones conflict.

**Leyyo:** the registry knows every decorator as a definition with an FQN, a category, tags and
contexts: `registry.definitions(filter)`, `decoratorsOf(cls, filter)`, `classesBy(def)`,
`membersBy(cls, tag)`, `conflictsOf(def)`. Beside it, `stereotypes` gives the role of each class
(`stereotypes.list('error')`, `report()`), `overridesOf()` the overriders, and an FQN finds its
class, which is how an error from another service is revived by name. The build's manifest carries
the same knowledge to tools without running the code.

## 4. Rules (parametric base classes)

TC39 decorators cannot be copied from one class to another, so reuse needs a base class. **Nest**
has the `mixin()` helper and third-party CRUD generators (`@nestjsx/crud`, unmaintained); a
generic controller loses its route decorators in subclasses or needs hand-written factories.

**Leyyo:** `defineRule(fqn, (params, Base) => class extends Base { ... })` makes a parametric base
class whose decorators (routes, fields, injections) every class that extends it inherits:
`class OrderController extends Crud({ entity: Order }) {}`. `rules(A(), B())` combines several,
each on the ones before (a mixin); `rulesOf(cls)` lists them; `Preset(Field('leyyo.core.PlainText'),
MaxLength(200))` is several decorators as one. Ready-made rules such as a CRUD controller belong to
the packages of their decorators.

## 5. Dependency injection

| Topic                      | NestJS                                               | Leyyo                                                                                                          |
| -------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Injection                  | Constructor parameters                               | `@Inject(X) accessor x!: X` or `inject()`                                                                      |
| Resolution                 | All at construction                                  | On the first read of the accessor (lazy)                                                                       |
| Cycles                     | `forwardRef(() => X)` on both sides, fragile         | Work through lazy accessors; `lazyRef(() => X)` for an import cycle                                            |
| Keys                       | Class, string or symbol; string tokens are common    | Class or typed `token<T>(fqn)`; a string key is a developer error                                              |
| Scopes                     | `DEFAULT`, `REQUEST`, `TRANSIENT`                    | `singleton`, `transient`, `call`                                                                               |
| Second instance of a class | Another provider with `useClass` / `useFactory`      | `fork(Base, fqn)`: a subclass with its own FQN and instance                                                    |
| Replacing a library class  | Override the provider in a module, if it is exported | `@Overridable` / `@Overrider`: the library marks members, the app subclasses, the container uses it everywhere |
| Async factories            | Resolved one by one                                  | Resolved in parallel after their deps; factory cycles found before any runs                                    |
| Locking                    | None                                                 | `provide` closes at the `lock` stage; a unit loaded later may add new keys only                                |

**Request scope is the largest difference.** In Nest a `REQUEST`-scoped provider makes everything
that depends on it request-scoped too (scope bubbling): the chain up to the controller is rebuilt
on every request (each instance constructed, its dependencies resolved again), and the idea is
natural only for HTTP (microservices and
multi-tenancy need "durable providers"). Leyyo's `@Injectable({ scope: 'call' })` does not spread:
a singleton reading a call-scoped accessor gets the current call's instance each time (the accessor
never keeps it), and the transport runs its `complete`, `fail` and `release`, the same for HTTP,
messages, queues, gRPC, WebSocket messages and GraphQL operations. A unit of work with commit and
rollback is ready instead of hand-built.

The cost, by design: Leyyo's call scope is a lookup in the call's context on each read (a map by
key, `docs/todo.md` [108]; a resolution after the lock takes about 50 ns), and only the call-scoped
instances themselves are built per call. Nest's rebuilds the dependency chain on every request.
How much this is in throughput is a claim until [78] measures it.

Nest's constructor injection is shorter; Leyyo's accessor names the key and the type, and a test
can assign it directly (`service.repo = fake`).

## 6. Modules and encapsulation

**Nest** puts everything in a `@Module` (`imports`, `providers`, `exports`, dynamic modules with
`forRoot` / `forRootAsync`, `@Global()`), at the cost of boilerplate, forgotten `exports`, module
cycles with `forwardRef` and hard-to-write dynamic modules. In practice the modules are a wiring
tool more than a boundary: teams make shared modules `@Global()` or export what they have, and
hardly anyone uses them to hide a provider on purpose.

**Leyyo has no modules**; every `@Injectable` is reachable. Instead:

- **Units and the catalog:** `defineUnit(fqn, { deps, entries, setup })` declares its content by
  FQN up front and imports it on demand; loading is all-or-nothing (a failed unit's providers are
  dropped). It is the counterpart of Nest's `LazyModuleLoader`, finer grained: the class of an error
  revived from another service can be found and loaded by its name.
- **`attachGuard`:** only the application attaches providers and pool instances; a package or a
  constructor that tries is refused.

In microservices and serverless functions, the target of Leyyo, the boundary is the service
itself: a small code base owned by one team, behind a network contract (`@HttpApi`, `@Throws`). A
module boundary inside it adds ceremony, and in a serverless function its graph adds to the cold
start. What needs hiding is hidden by plain ES modules (a class that is not exported cannot be asked
for), and the size warnings of the core and `leyyo doctor` (more than 10 endpoints or public
methods in a class) keep services small.

## 7. The request pipeline

**Nest** has five concepts: middleware, guards, interceptors, pipes and exception filters, each
with its own interface, order and scope (global, controller, method). Middleware is for HTTP only
(Express or Fastify); guards tell transports apart with `ExecutionContext.switchToHttp()` /
`switchToRpc()`.

**Leyyo** has one concept, middleware, in three kinds: `defineEnricher` (adds to the context),
`defineCheck` (true or false, fails with its own error class; stages `request` and `input`, which
settles the guard-versus-pipe ordering) and `defineInterceptor` (wraps the work). Middleware is
added for the application (`pipeline.use`), a class or a method, and the scopes add up. All of
them work on `HandlerContext`, and the caller's request is `CALL_REQUEST` on every transport
(headers, query, address), so the same `@Authenticate` runs unchanged on HTTP, on each WebSocket
message, on gRPC metadata and on broker headers. Exception filters are replaced by the error model
(section 12). Every call is measured against its duration limits (`@Duration`), and `@Timeout`
answers 504.

## 8. DTOs, validation, conversion and output

**Nest's** usual path is `class-validator` + `class-transformer` + `ValidationPipe({ whitelist,
transform })`. Nested objects need both `@ValidateNested()` and `@Type(() => X)`, and forgetting one
skips validation silently; conversion and validation are two libraries and two passes; output is
open by default (without `ClassSerializerInterceptor` and `@Exclude`, a `password` leaks); path,
query, body and headers arrive as separate parameters.

**Leyyo** (see `orders.api.ts` of leyyo/playbook-mono):

- One input DTO per endpoint; each field names its source (`@Path`, `@Body`,
  `@Header('Idempotency-Key')`, `@Cookie`, `@Upload`). The same declaration tells the remote client
  where to write each field.
- Type, cast and validation in one walk: `@Field('leyyo.core.Integer') @Min(1) @Max(99)`, with one
  `ValidationError` holding every problem at its path. Nested types are FQNs
  (`'leyyo.playbook.orders.Address[]'`); there is no `@Type` to forget.
- `@Dto({ extra: 'strip' | 'reject' })` decides what happens to unknown input fields.
- `@Output` is a whitelist: an undeclared field never leaves, and a return value that does not
  match it is a developer error.
- `@Pii` and `@Secret` mark personal data and secrets: masked in logs, and a value seen in such a
  field is masked also where it shows up bare.
- Unknown keys follow one `ExtraMode` (`strip`, with a warning at most once a minute per DTO;
  `allow`; `reject`), from `@Dto({ extra })`, `@Strict` or `INPUT_EXTRA`; `InputConfig` caps the
  items, keys and depth of an input (10,000, 1,000, 64) before anything else runs. `@ServerSet`
  fields ignore what the caller sends.

### Interfaces and type aliases as DTOs (`docs/type-reflection.md`)

Nest needs a class for every DTO, since class-validator and `@nestjs/swagger` read decorators of a
class; an interface shared with the front end is written again as a class. Leyyo reads interfaces
and type aliases as shapes: `leyyo gen` records them in `types.json` with the signatures of the
handlers (by `{class FQN}.{method}`), and a handler takes its input and output from there at its
first call. A shape is cast, validated and documented like a class with `@Field`s, and the value
stays a plain object.

```ts
// in {name}-types, shared with the Angular front end
export interface CreateOrderDto {
  iban: Iban<{ countries: ['TR'] }>;
  name: PlainText<{ max: 200 }>;
  note?: string & leyyo.MaxLength<500>;
  lines: OrderLine[];
}
```

- Rules are written on the type: format types with options (`Iban<{ countries: ['TR'] }>`) and
  rule tags (`string & leyyo.MaxLength<200>`) of `@leyyo/rule-types`. One declaration feeds
  validation, pipes and OpenAPI; Nest writes `@IsString()`, `@MaxLength(200)` and
  `@ApiProperty({ maxLength: 200 })` for the same field.
- What a type cannot say (a function such as `ValidateIf`, views, groups) goes into
  `defineShape<CreateOrderDto>(fqn, { ... })`, whose keys are `keyof` the interface, so a wrong
  field name is a compile error.
- `Partial`, `Required`, `Pick`, `Omit`, `NonNullable` and `A & B` work over DTOs by FQN and
  nested (`Required<Pick<com.acme.OrderDto, 'id'>>`), with the rules of the fields they keep.
- A union of objects is read by its discriminant: `@Discriminator` on a class field,
  `Discriminated<Car | Truck, 'type'>` or `DiscriminatedKeys<...>` on a type; members that cannot
  be told apart fail the start, and ambiguous input is a validation error (422). Nest has no
  counterpart besides `discriminator` of class-transformer's `@Type`, for classes only.
- `Secret<T>` masks a value like `@Secret`; `@Infer` takes the types of a class from TypeScript
  instead of `@Field`.

## 9. Field rules: validators and pipes

**Nest** (class-validator, class-transformer): custom rules through `registerDecorator` or a
`ValidatorConstraint` class; `each: true` for array items; groups and `@Expose` groups exist but
in two libraries that do not know each other. Decorator options are fixed when the class loads.

**Leyyo** (`defineValidator`, `definePipe`; leyyo/rule-mono, leyyo/text-mono):

- One pipeline with pipe modes: `beforeCast`, `beforeValidate`, `afterValidate`, `response` (the
  copy that is sent) and `log` (the copy that is logged), so masking and output shaping are rules
  too.
- Scopes chosen at use: `@MinLength(3)` (the value), `.items(3)`, `.keys(3)`, `.values(3)` (of
  arrays, sets, maps and records), each part reported with its path (`$.tags[1]`).
- `dynamic(() => config.get(OrderConfig).titleMax)`: an option read when the rule runs, so limits
  follow config and its changes while running.
- Named properties (`json-schema`): each rule tells API documents what it means, so OpenAPI shows
  `minLength`, `format` or `writeOnly` without extra decorators.
- Rule sets (`defineView`, `defineGroup`; `@Expose`, `@Groups`, `@ValidateIf`) checked when the
  handler is compiled; mapped types (`PartialType`, `PickType`, `OmitType`, `IntersectionType`)
  carry rules, pipes, PII marks, views and groups.
- The same rules outside a DTO: `checkRule(MinLength(3), value)` and the chained
  `assert(value, 'limit').integer().between({ min: 1, max: 100 })` of `@leyyo/rule-assert`, with the
  same `ValidationError`, paths and texts.
- One copy of zod per process (`@leyyo/rule-zod`), whose issues become the same errors;
  `@SanitizeHtml` and `@NoOperators` (`@leyyo/rule-sanitize`) against HTML and operator injection.

## 10. Generics

**Nest:** TypeScript erases generics, and `emitDecoratorMetadata` sees `Page<OrderDto>` as `Page`.
`ValidationPipe` cannot validate the items of a generic wrapper, and a generic answer in Swagger
needs `@ApiExtraModels` with `getSchemaPath` and `allOf` written by hand for every use.

**Leyyo:** generics are part of the type system. A DTO declares its parameters
(`@Dto({ params: ['T'] })`), a subclass fixes some with `bind`, mapped types keep the parameters
still open in their bases, and a use names its arguments: `generic(Page, OrderDto)`,
`HttpList.type(OrderDto)`, or an expression such as `List<text>`. Cast, validation, `@Output`,
OpenAPI and the remote client all read the same arguments, so `Page<OrderDto>` is checked item by
item in both directions.

## 11. Enums and literals

**Nest:** a TypeScript enum is checked with `@IsEnum` and documented with `enum` and `enumName` of
`@ApiProperty`; a literal union does not exist at runtime, so its values are written again by hand
(`@IsIn([...])`). Neither has a name the system knows, nor a text per value.

**Leyyo:** `defineEnum(target, fqn, { alt })` and `defineLiteral(values, fqn, { alt })` register a
type with an FQN and the `enum` or `literal` stereotype. A field names it like any type
(`@Field('leyyo.playbook.orders.OrderStatus')`); cast accepts its values, its keys and `alt`
spellings, case-insensitive; OpenAPI and the remote client take it from there; and each value has
a text in the language files (one root key per enum or literal FQN), so a front end or an error can
show it in the caller's language.

## 12. Errors

**Nest** has `HttpException` and its subclasses, `RpcException`, `WsException`; the error is tied
to a status and the transport is the developer's concern. Nothing carries an error between
services: the caller gets JSON and handles it by hand.

**Leyyo:** every error is a `BaseError` class with an FQN, typed params and a group (`developer`,
`validation`, `security`, `connection`...), its text from i18n in the call's language; causes and
`MultipleError` keep the chain. `@Throws(NotFoundError)` goes into OpenAPI and lets the remote
client revive the error by name, so the caller can test `instanceof NotFoundError`. A 5xx answer
hides its details unless the class is marked shown. A `DeveloperError` has four parts: the
message, `where` (the line of the application's code), `hint` (the rule) and `fix` (the code to
write); a missing DI key shows the `provide` call to add. Nest's DI messages are far below this.

## 13. Internationalization

**Nest:** none built in; the community package `nestjs-i18n` adds a translation service and
resolvers. Error texts, enum texts and the language of a call on a non-HTTP transport are the
application's own work.

**Leyyo** (`@leyyo/common-i18n`, `callLanguage` and `languagePolicy` of leyyo/core):

- Every package ships `assets/i18n/{language}.json`; texts are read in layers, a later one wins:
  the packages, the application, text servers, changes while running.
- The call's language comes from `Accept-Language` through the language policy, on every transport,
  and stays in the context (`callLanguage.locale`); fallback goes to the base language, or along a
  chain (`pt-BR-x-legal` → `pt-BR` → `pt` → default) with `@leyyo/i18n-locale`.
- Errors are written in the caller's language by their class (the root `<package>.error`), with
  their params; enum and literal values have texts by FQN.
- `texts.watch()` follows a Kubernetes ConfigMap, `texts.useRemote(...)` a text server,
  `texts.ota.apply(...)` changes texts while running; a test checks that the packages' texts are
  complete.

## 14. Calls between services

**Nest** has no typed contract layer: `HttpModule` (axios) is untyped, `ClientProxy.send('pattern',
data)` returns an untyped Observable. Tying a client to a controller takes a hand-written client
(`HttpService`, URLs, error mapping, an answer that is cast but never checked) or a tool from
outside Nest (ts-rest with zod schemas, OpenAPI code generation).

**Leyyo** makes the contract first class, natively: no generation step and no second schema
language. `@HttpApi` and the route decorators live in `@leyyo/common-http`, which belongs to neither
side; the server and the remote client read the same registry metadata at runtime. Nest cannot do
this on its own: its route decorators are server metadata that no client reads.

```ts
@HttpApi('/orders')
export class OrderApi {
  @Get('/:orderId') @Input(OrderIdDto) @Output(OrderDto) @Throws(NotFoundError)
  one(input: OrderIdDto): Promise<OrderDto> {
    return contract(input);
  }
}

@Controller()
export class OrderController extends OrderApi {
  override async one(input: OrderIdDto): Promise<OrderDto> { ... }
}

@Remote({ baseUrl: () => config.get(OrdersConfig).baseUrl, timeoutMs: 3000 })
export class OrderRemote extends OrderApi {}
```

Each method of the remote becomes a request, the answer is cast to `@Output`, errors are revived by
class. Routes take `@Timeout` and `@Retry` (a retry on `POST` is a developer error unless its
`methods` name it); `@Version(2)` travels in the media type; `@EventStream` returns an async
iterable that reconnects with `Last-Event-ID`. The contract is optional: a service that nobody
calls writes one class, `@Controller({ path: '/orders' })` with its routes, as in Nest.

## 15. Context, observability, config

| Topic         | NestJS                                                   | Leyyo                                                                                                              |
| ------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Async context | Not built in; `nestjs-cls`                               | `asl` in the core; every call on HTTP, WS, cron, brokers and the CLI has one                                       |
| Correlation   | By hand                                                  | `correlation` and W3C `baggage` with field rules (`propagate`, `setOnce`, `pii`); PII never propagates             |
| Tracing       | Community packages                                       | `@leyyo/app-otel`: a span per handler; logs and spans share the OpenTelemetry attribute names                      |
| Logging       | Plain `Logger`; most teams add pino                      | ECS, PII masking, shortened stacks, log levels changed while running                                               |
| Config        | `@nestjs/config` reads `process.env`; validation by hand | `@Config(fqn, { prefix })` typed classes through the `@Field` rules, `@Secret`, `@Settings`, changes while running |

What Nest adds afterwards is part of Leyyo's core.

## 16. Lifecycle and operations

**Nest:** `onModuleInit`, `onApplicationBootstrap`, `onModuleDestroy`,
`beforeApplicationShutdown`, `onApplicationShutdown`; the shutdown hooks need
`enableShutdownHooks()`; no timeouts or reports for hooks.

**Leyyo** is an explicit state machine: `define → config → bootstrap → lock → ready → running →
draining → shutdown` (and `failed`).

- `draining` is a stage of its own: no new work, the running work finishes; what a rolling deploy
  in Kubernetes needs.
- Hooks run in dependency order (reverse at stop), with timeouts and reports; a stuck hook is
  named.
- **Optional connections:** a connection set up with `.optional()` that cannot open does not stop
  the start; it is retried in the background (1 s doubling to 30 s with jitter; a try that takes longer than
  `CONNECTIONS_PROBE_TIMEOUT_MS`, 10 s, is logged and given up), its operations fail at once
  with the area's unavailable error instead of a network timeout, and `/infra/ready` shows
  `required` and `usedBy` per connection. Nest's terminus only reports health.
- **Tasks:** `leyyo run entity.schema` starts the application to the bootstrap stage, runs the
  task and exits: a standard form of the scripts written with Nest's `createApplicationContext`.

## 17. Transports and data sources

**Nest:** `@nestjs/microservices` covers TCP, Redis, NATS, MQTT, RMQ, Kafka and gRPC behind
`@MessagePattern` / `@EventPattern`, at their lowest common denominator (consumer groups, retries
and DLQs on Kafka are limited). Each ORM has its own module (`TypeOrmModule`, `MongooseModule`, ...),
each working differently.

**Leyyo:** every transport goes through `compileHandler`, so middleware, call scope, tracing and
the error model are the same everywhere.

- **HTTP:** server providers for node:http, Express, Fastify, AWS Lambda (API Gateway, function
  URLs, ALB), Azure Functions and Google Cloud Run functions; client providers for undici, fetch,
  axios, got, ky and superagent behind one `HttpClient`. `@Render` answers a page from the template
  area (`@leyyo/server-render`).
- **Messaging, one API per kind:** brokers (Kafka, RabbitMQ, NATS JetStream, SNS/SQS, Service Bus,
  Pub/Sub) with consumer groups named `<service>.<purpose>`, retries, dead letters and a data
  version in the headers; queues (BullMQ, pg-boss, SQS) with one worker per job, retries, delays
  and priorities; pub/sub (Redis, NATS, Postgres) at most once to every subscriber; MQTT with QoS,
  retained messages, shared subscriptions and an in-process broker (Aedes).
- **WebSocket:** `@WsController` with `@OnConnect` and `@OnMessage`, rooms, on the port of the HTTP
  server, ws or Socket.IO; `@leyyo/websocket-pubsub` carries broadcasts and room messages to every
  pod.
- **gRPC:** `@GrpcController` on `.proto` contracts (protobuf-es), server streams as async
  iterables, grpc-js or Connect, and gRPC-Web for browsers on the HTTP port.
- **GraphQL** (leyyo/graphql-mono): resolvers on the DI of the core with `@GraphqlQuery`,
  `@GraphqlMutation`, `@GraphqlSubscription` (an async iterable) and `@GraphqlField`; the schema
  built from their DTOs (generics named after their arguments, `Page<OrderDto>` → `OrderPage`;
  kebab-case enum values published as names one to one); the same input pipeline, middleware and
  output cast as an HTTP route; one call per operation, its resolvers sharing call-scoped
  instances; batch fields (`isBatch`, one call for every parent, no DataLoader to write);
  `@defer` and `@stream`; limits of depth, fields and tokens checked before anything runs, and
  introspection off outside development; a failed resolver nulls only its field, with the error's
  name, status, params and correlation; a span per operation; HTTP (`@leyyo/graphql-http`) and
  subscriptions over WebSocket (`@leyyo/graphql-ws`, graphql-transport-ws). By design every
  service serves its own schema to front ends through the gateway, so there is no federation or
  stitching, and services never call each other through GraphQL.

Nest's microservices, gateways and GraphQL module each have their own model; the same guard or
interceptor needs a different `ExecutionContext` branch on each.

**Data sources** follow one pattern (`dsr`): sql (with NewSQL), document, graphdb, vector, search,
widecolumn, columnar, timeseries, cache, bucket, llm and legacy systems (SFTP, SSH, FTP, LDAP, SOAP,
IMAP), each with named connections opened and closed by the lifecycle, a health check and metrics
per connection, a memory driver and a shared suite every driver passes. In leyyo/graphdb-mono,
Neo4j, Memgraph, ArangoDB, ArcadeDB, Dgraph, Gremlin and Neptune share one interface and one set of
error classes. The library of each driver stays reachable (`native`), and adapters plug the
well-known tools on top: leyyo/orm-mono builds the schemas of Prisma, TypeORM, Mongoose, MikroORM,
Drizzle and Sequelize from one `@Field` class; knex and Kysely run on a SQL connection; the LLMs
and vector stores serve the Vercel AI SDK and LangChain.

## 18. Security

**Nest:** guards and Passport strategies; for authorization only the CASL recipe of its docs; no
field-level access.

**Leyyo** (`@leyyo/security` with `-jwt`, `-api-key`, `-basic`), all declarative and each opt-in:

- `@Authenticate('jwt', 'api-key')`: credentials of two schemes are `MultipleCredentialsError`; an
  invalid credential never falls through to the next scheme.
- Token checks: `@RequireAcr`, `@RequireAmr('mfa')`, `@MaxAuthAge`, `@RequireM2m` / `@DenyM2m`,
  `@DenyDelegation` (RFC 8693), `@RequireBoundToken` (DPoP, mTLS),
  `@RequireAuthorizationDetails` (RFC 9396).
- Permissions with `this:<action>` resolved to the project group; `@HasRole`, `@HasGroup`; claims
  (`@AllowClaim`, `@RequireClaim`...).
- Records and fields: `@Policy`, `@Authorize`, `@Owner`, `@Classification`, `@CanView`,
  `@CanUpdate`, ...; gates (`@Gate('work-hours')`).
- Conflicting decorators fail at startup (`@AllowM2m` with `@RequireAcr`); without any security
  layer the start warns.

What a Nest team writes as a few thousand lines of its own is ready.

## 19. Tests

**Nest:** `Test.createTestingModule({ imports, providers }).overrideProvider(X).useValue(...)`, the
module graph built for every test, supertest and a real server for e2e, nothing for databases or
queues. Its DI container is per test, but the `Reflect` metadata and any module-level state stay
global; clearing them is left to the developer.

**Leyyo** (`@leyyo/test`):

- `useTestApp({ config, overrides, setup })`: config only from the given values, no environment.
- `app.call(OrdersController, 'one', input)` runs a handler through the whole pipeline without a
  server (middleware, validation, output cast); `app.inject(...)` sends to an in-memory HTTP server.
- `remote: true`: the service's own remote client calls its in-memory server, testing the contract
  from both ends.
- `testResets`: every package registers the reset of its singletons, `stop()` runs them all. The
  core keeps one global model on purpose (decided 2026-11-18): Vitest gives every test file fresh
  modules, and inside a file the resets are the one way back; a test that wants instances of its
  own builds `new Container({ classes })`.
- Memory drivers run database tests without containers; `testKit.assertFailure(outcome,
NotFoundError, { entity: 'order' })` checks the class and params.

## 20. Platform areas Nest leaves to the application

- **Resilience:** `@Retryable` of `@leyyo/util-retry` (backoff, `Retry-After`, which errors
  retry), `@CircuitBreaker` of `@leyyo/util-circuit` (a count-based window, `CircuitOpenError` 503,
  also as the `circuit` option of an `HttpClient`) and `@Transactional` of `@leyyo/sql` (an ambient
  transaction the calls inside join). Nest has none of them built in; teams add
  `typeorm-transactional` or the transactional plugin of `nestjs-cls`, and a retry or breaker
  library of their choice.

- **Stereotypes and hooks:** every class has a role the tools read, and every area reports what it
  has (connections, endpoints, jobs) to a central registry through hooks (`docs/hooks.md`):
  metadata only, never in the way of the work.
- **The caller** (leyyo/caller-mono): language, user agent, IP behind trusted proxies with its
  country, the calling app and its minimum version, origin, signed cookies, sessions, CSRF and rate
  limits (HTTP, GraphQL, WebSocket, gRPC), as middleware.
- **Entities** (leyyo/entity-mono): one definition drives the view, pair and portion shapes,
  cache-aside, isolation, soft delete, system fields and schema versions over SQL and document
  stores, with HTTP and GraphQL.
- **Jobs** (leyyo/scheduler-mono): one run per scheduled time across pods with a store, a shared
  history, remote control over HTTP or a broker, a one-job mode for Kubernetes CronJobs.
- **Bulk requests, local events, CQRS:** `@leyyo/app-bulk` runs several routes in one call,
  `@leyyo/app-events` in-process events, leyyo/cqrs-mono commands and queries over a queue or HTTP.
- **Entities, further:** standard HTTP endpoints (`@leyyo/entity-http`: lists, filters, views,
  pairs) and GraphQL fields with batched relations (`@leyyo/entity-graphql`); record rules of the
  security applied as query conditions (`@leyyo/security-entity`); a ClickHouse replica fed from
  the outbox.
- **Caches:** every write with a TTL and keys starting with the service name; revision-guarded
  writes keep an old record from replacing a newer one; `@leyyo/cache-aside` reads with negative
  entries and one load per key at a time.
- **Templates:** pages, email bodies and generated files from templates (Mustache), with sources
  of the application's own values.
- **The CLI:** `npm create @leyyo`, `leyyo generate` (by stereotype), `doctor` on the sources,
  `run` for tasks.

## 21. API documents

**Nest:** `@nestjs/swagger` writes OpenAPI from `@ApiProperty` (or its CLI plugin); events,
queues and WebSocket messages have no document unless a community AsyncAPI package is added and
decorated again.

**Leyyo** (leyyo/doc-mono): the `api-doc` area writes documents from the metadata that already
exists, without decorators of its own for the shapes:

- OpenAPI from the routes, `@Input`, `@Output`, `@Throws`, `@Version`, generics and enums, with the
  JSON Schema each rule names (section 9) and seeded `@Example` values; Swagger UI next to it.
- AsyncAPI 3.0 from the senders and readers of brokers, queues, pub/sub and MQTT and the message
  types of the WebSocket server, with their payloads as JSON Schema; an AsyncAPI viewer next to it.

## 22. Central control

A Leyyo service can be run from a central application without code of its own:

- **The hub** (`@leyyo/app-hub`): the errors the central application watches, logger levels set
  from the center, config values, pause and resume of readers (broker, queue, pub/sub, MQTT).
- **Config and settings server:** `@leyyo/app-config-client` takes the service's values at start
  (and starts without the server when it is down); `@leyyo/app-config` applies pushed changes to
  the fields that listen, checks them first and rolls back when a listener fails.
- **Text server:** `@leyyo/i18n-client` reads texts through cache-aside, changes arrive over a
  broker (`@leyyo/i18n-broker`) or webhooks (`@leyyo/i18n-webhook`).
- **Hooks** of every area report what exists (section 20).

Nest has none of these; config reloads, remote log levels and a text service are the
application's own work.

## 23. Types shared with front ends and small tools

- Packages of types that run in the browser too: `@leyyo/app-types` (the bulk request),
  `@leyyo/entity-types` (portions, pairs, lists), `@leyyo/util-types` (utility types); a service's
  own `{name}-types` package holds its DTOs and literals for its Angular front end.
- Small tools with the same errors and conventions: masked ids (`@leyyo/util-cloak`), `Either`,
  error envelopes, retries with `Retry-After`, a fluent builder, UUID v7, dates in UTC, text cases
  and slugs as pipes and validators.

## 24. Build and runtime

| Topic                     | NestJS                              | Leyyo                                                  |
| ------------------------- | ----------------------------------- | ------------------------------------------------------ |
| Node                      | A wide range                        | `>=26`, ESM only, `.ts` extensions in relative imports |
| Modules                   | CommonJS by default; ESM is awkward | ESM only                                               |
| Build                     | `nest build` (tsc, webpack or SWC)  | `tsc` + `leyyo-build manifest` (ts-morph)              |
| Bun, Deno                 | Partly                              | Node.js only                                           |
| Bundling and minification | `emitDecoratorMetadata` can break   | Metadata does not depend on source text; FQNs survive  |

For new projects the current Node and ESM are the natural choice; Leyyo does not carry CommonJS or
older Node versions.

## 25. Day-to-day work

Where Leyyo helps:

- Errors guide: the line, the rule and the fix; startup warnings too (a controller with more than
  10 endpoints).
- Mistakes fail at startup, not deep at runtime: decorator conflicts, unknown auth schemes, `this:`
  permissions without a project group.
- `stereotypes`, `leyyo generate` and `doctor` make the code structure machine-readable.
- Async context, tracing, PII and config need no setup.

Learning load, in two parts:

- **The first endpoint:** Nest is shorter. A module, a controller with `@Body() dto` and a class
  with class-validator decorators; Leyyo adds `@Input`, the FQN scope and the build step.
- **A complete service:** Nest adds class-validator, class-transformer, the swagger plugin,
  nestjs-cls, nestjs-i18n, terminus, CASL, modules with `forwardRef`, and the glue between them,
  each with its own model. Leyyo has these in one model, so the second month is shorter than the
  first day suggests.

Where Nest is easier:

- **Brevity:** constructor injection and `@Body() dto: CreateDto` are shorter than an `accessor`
  and a single input DTO.
- **Number of concepts:** stereotypes, units and the catalog, the provider chain
  (`create().configure().attach()`), rule sets, call scope, hook sets. Each has a reason, and many
  stay out of sight in daily code (FQNs and types from `leyyo fill`, stereotypes from the decorators,
  units only when lazy loading is wanted), but the whole is a lot to learn.
- **Performance:** neither side has a benchmark ([78]). Lazy units and no `reflect-metadata`
  should help Leyyo's cold start on paper; it is not measured yet. Measured inside Leyyo only: a
  DI resolution after the lock takes about 50 ns, a handler call through the pipeline about 3 µs
  without middleware, `parseInput` of a DTO with 7 fields and a list of 5 items about 28 µs
  (about class-validator's).

## In short

Leyyo takes into its core what Nest adds later (async context, typed contracts, transport-neutral
middleware, call scope, the error model, observability, the test kit, data source abstraction) and
runs it all through one pipeline. Its type system knows what TypeScript erases at runtime:
generics, enums and literals by FQN, with typed reflection over every decorator and texts in the
caller's language for errors and values. Its decorators are a platform of their own (targets,
inheritance, conflicts, aliases, parametric rules), and its field rules one pipeline that covers
input, output and logs. Its API documents (OpenAPI and AsyncAPI) come from that same metadata,
and a service can be run from a central application (hub, config, texts). Its interfaces and
type aliases are DTOs at runtime, with their rules written on the type. By design, more mistakes
fail at startup than in Nest; whether Leyyo is ahead in correctness and speed in practice is a
claim until its audit items are closed (section 26) and [78] runs.

Nest makes small things short: constructor injection and fewer concepts.

## Would a developer choose Leyyo?

An estimate, not a measurement: for a new project, once Leyyo is released, on the technical
differences above only (documentation, community and familiarity left out).

| Profile (new project)                                              | Likelihood | Why                                                                                                                                                  |
| ------------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A microservice platform of services that call each other, events   | High       | The native contract (controller and client from one source), errors revived by class, AsyncAPI, the same middleware on every transport, call scope   |
| Enterprise needs: security, PII, several languages, several stores | High       | Token checks, record and field access, PII masking, built-in i18n, the `dsr` pattern; months of groundwork in Nest                                   |
| Serverless                                                         | High       | The same pipeline on Lambda, Azure and GCP; no module graph at cold start, lazy units                                                                |
| A company that runs its services centrally                         | High       | The hub, the config server and the text server clients are ready; Nest has no counterpart                                                            |
| A small team with one CRUD API                                     | Medium     | One class in Leyyo too, about as long as Nest, but Leyyo's strengths matter little here; a team that knows Nest stays with what it knows             |
| A GraphQL API for front ends                                       | High       | Resolvers on the same pipeline, batch fields, `@defer`/`@stream`, limits, subscriptions over WebSocket; Nest needs DataLoader and complexity plugins |
| A team that needs Apollo Federation                                | Low        | Leyyo has no federation or stitching, by design: each service serves its own schema                                                                  |
| Bun, Deno, CommonJS or an older Node                               | Low        | Outside Leyyo's target                                                                                                                               |

What draws a developer to Leyyo: starting a new project on the standard TC39 decorators instead
of the experimental ones Nest will have to leave; the runtime knowledge TypeScript erases
(generics, enums and literals, reflection); mistakes caught at startup with errors that guide; the
test kit; and familiar names (`@Controller`, `@Get`, `@Injectable`) that ease a move from Nest.

What holds one back, technically: the number of concepts (most stay out of sight in daily code;
`leyyo generate` and the guiding errors soften the first contact) and Nest's slightly shorter
constructor injection and `@Body() dto`.

Technically, Leyyo has strong reasons to be chosen for new projects, most of all for
microservices, serverless and enterprise needs; in most categories the comparison goes against
Nest, which leads only in small things (slightly shorter code for a plain CRUD) and in GraphQL
federation, which Leyyo leaves out on purpose.
The choice in practice turns on what this table leaves out: that people already know Nest, and its
documentation. That is Phase 6 of `docs/todo.md` (documentation, examples, getting started); with
the technical side in place, it is the work that raises the likelihood most.

## 26. Defects against defects

Leyyo's open audit items against Nest's everyday pitfalls, each side as it is today. The two
lists are not paired item by item.

**Nest, everyday:**

- `@ValidateNested()` or `@Type(() => X)` forgotten: nested input is not checked, silently.
- "Nest can't resolve dependencies of X (?)": a dependency imported with `import type` or typed as
  an interface.
- `forwardRef(() => X)` on both sides of a cycle, sensitive to the order of imports.
- Output leaks without `ClassSerializerInterceptor` and `@Exclude` (a `password` field).
- `REQUEST` scope bubbles up and rebuilds the chain on every request.
- Generics in Swagger by hand (`@ApiExtraModels`, `getSchemaPath`, `allOf`).
- `emitDecoratorMetadata` under esbuild or SWC needs its own builder setup.

**Leyyo, open:**

- `docs/todo.md` [72]: ten driver defects found by the audit of 2026-11-18 (NATS consumers and
  half-open connections, the MQTT packet limit and re-subscribe, the grpc-js `'error'` listener,
  int64 of gRPC and of `graphHttp`, the Cassandra timeout threshold, a deleted pg-boss queue, the
  AWS `_keep` timer).
- [70] `followStream.return` has no grace; [71] nested DTOs are not checked by the field write
  check; [73] the probe of `connections` runs unbound.
- leyyo/server-mono [30]: a redirect with characters above U+00FF answers 500; leyyo/scheduler-mono
  [14]: overlapping polls of the run feed.
- `leyyo gen` does not record a parent interface with type arguments yet.

Nest's items are design pitfalls every team meets and works around; Leyyo's are defects found by
its own audits (the process-ending family was swept and fixed on 2026-11-18, todo [111]), each with
a fix planned. Leyyo is young: an audit finds what years of use have found in Nest, and more may
come.

## Still being built

| Item                                                   | Where                              |
| ------------------------------------------------------ | ---------------------------------- |
| Catalogs (units) generated from the manifest           | leyyo/cli-mono `docs/todo.md` [1]  |
| GraphQL: the SDL file from the CLI, the Angular client | leyyo/graphql-mono `docs/todo.md`  |
| Event sourcing                                         | `docs/todo.md` [15]                |
| `leyyo migrate nest` (a ts-morph codemod)              | `docs/todo.md` [4], leyyo/cli-mono |
| Benchmarks against Nest                                | `docs/todo.md` [78]                |
| The `orders` example on DI and the test kit            | leyyo/playbook-mono [6]            |
| Angular forms from the type records; Dart models       | `docs/todo.md` [66], [67]          |

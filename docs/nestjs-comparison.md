# Leyyo and NestJS

A technical comparison of Leyyo with NestJS 12 (12.5.1, the latest release on npm, checked
2026-11-19; 12.0 shipped on 2026-08-27, 12.1 with built-in cookies, CSRF protection and security
headers on 2026-09-23), from a developer's point of view (written 2026-11-14 against v11, brought up
to date 2026-11-18 after the type reflection work and the method decorators, migrations, sagas and
data protection of that day, moved to NestJS 12 on 2026-11-19, and brought up to date on 2026-12-02
with what was measured against NestJS 12.6.3, section 27; corrected on 2026-12-25 for NestJS 12.7.6
and the official packages that reached 1.0 in December 2026, named where they matter). The Nest side
is Nest as its release notes (`nestjs/nest` on GitHub), its official docs (docs.nestjs.com, the
migration guide among them) and its npm packages give it on that day. Documentation, website,
ecosystem and adoption are left out on purpose. Sources: the code of leyyo/core, leyyo/common-i18n,
leyyo/server-mono, leyyo/http-mono, leyyo/security-mono, leyyo/rule-mono, leyyo/test-mono,
leyyo/caller-mono, leyyo/app-mono, leyyo/cli-mono, leyyo/util-mono, leyyo/cache-mono,
leyyo/sql-mono, leyyo/entity-mono, leyyo/flow-mono, leyyo/protect-mono, leyyo/graphql-mono and the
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
- **Measured against measured:** behaviour, the start, lazy loading and memory were run side by side
  against NestJS 12.6.3 (section 27), like with like, a difference as (Nest − Leyyo) / Nest and
  "equal" where the ranges of the runs overlap. Latency under a steady load was measured too; the
  highest throughput was not, and the text says so where it makes a claim.

## 1. Decorators and metadata

**NestJS** runs on TypeScript's experimental decorators with `emitDecoratorMetadata` and
`reflect-metadata`; constructor injection works because the compiler writes parameter types into
metadata. Nest 12 keeps this: the projects `nest new` generates still set `experimentalDecorators`
and `emitDecoratorMetadata`, `@nestjs/core` and `@nestjs/common` still take `reflect-metadata` as a
peer, and neither the v12 release notes nor the migration guide mention the standard decorators.
The cost: esbuild and `tsx` do not emit the metadata at all and SWC needs Nest's own builder setup
(since 12.4.1 Nest warns at startup when the metadata is missing, instead of an `undefined`
dependency at the first request), a dependency imported with `import type` or typed as an
interface is `Object` at runtime (the familiar "Nest can't resolve dependencies of X (?)"), and
the model is not the language standard.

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
compiler's metadata, Leyyo relies on its own build step: `leyyo fill` and `leyyo extract` are part of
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

| Topic                      | NestJS                                                                                                            | Leyyo                                                                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Injection                  | Constructor parameters                                                                                            | `@Inject(X) accessor x!: X` or `inject()`                                                                                                          |
| Resolution                 | All at construction                                                                                               | On the first read of the accessor (lazy); its key is checked when the container locks, so a missing one fails the start                            |
| Cycles                     | `forwardRef(() => X)` on both sides; on ES modules also `WrapperType<T>`, or the import stops (measured, nvl-t90) | Lazy accessors resolve on first use; two files that import each other need `lazyRef(() => X)`, on both sides to hold in any import order (nvl-t91) |
| Keys                       | Class, string or symbol; string tokens are common                                                                 | Class or typed `token<T>(fqn)`; a string key is a developer error                                                                                  |
| Scopes                     | `DEFAULT`, `REQUEST`, `TRANSIENT`                                                                                 | `singleton`, `transient`, `call`                                                                                                                   |
| Second instance of a class | Another provider with `useClass` / `useFactory`                                                                   | `fork(Base, fqn)`: a subclass with its own FQN and instance                                                                                        |
| Replacing a library class  | Override the provider in a module, if it is exported                                                              | `@Overridable` / `@Overrider`: the library marks members, the app subclasses, the container uses it everywhere                                     |
| Async factories            | Resolved one by one                                                                                               | Resolved in parallel after their deps; factory cycles found before any runs                                                                        |
| Locking                    | None                                                                                                              | `provide` closes at the `lock` stage; a unit loaded later may add new keys only                                                                    |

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
key; the container caches what it discovered after the lock, so a resolution takes about 50 ns), and
only the call-scoped instances themselves are built per call. Nest's rebuilds the dependency chain
on every request. How much this is in throughput was not measured.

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
- **`@Lazy()` on a class** (2026-12-02): a controller, a scheduler job, a queue worker, a broker
  listener or a subscriber marked `@Lazy()` is written by `leyyo extract` into
  `src/leyyo/gen/lazy.ts` (its routes or its schedule as data), which the entry point imports
  instead of the class; the class, its service and their packages are imported on the first
  call. The class is written as an eager one; `LEYYO_LAZY=off` loads everything at start. A
  service that is the entry of a unit is taken through `lazyEntry<T>(fqn)`, typed, with no string
  at the call. Nest's `LazyModuleLoader` cannot register controllers, so the controllers stay in
  the eager application module and each handler loads its module itself. Measured (section 27):
  both keep the same code out of the start and the first call costs the same; what is added to
  the code is one decorator against a module, two `import()` and a `load` per handler. Not yet on
  WebSocket gateways, gRPC and GraphQL handlers (`docs/todo.md`, common-1665).
- **`@Isolated()`** (2026-12-02): a class whose calls each run in a `worker_threads` worker that
  imports the class, runs the one call and ends, so a rare heavy import (a PDF or a spreadsheet
  library) never reaches the main thread; with `@Lazy()` on a controller, a job or a queue
  worker nothing else is written. The verified caller and the config cross to the worker, the
  credential never does; a worker opens no connection (a publish goes through a relay), and an
  isolated route takes no files and gives no streams. A trivial call costs about 70 ms, so it is
  for rare calls. Nest has nothing of its own: a worker written by hand, or Piscina. Measured
  (section 27): the three free the same memory at the same cost per call.
- **`attachGuard`:** only the application attaches providers and pool instances; a package or a
  constructor that tries is refused.

In microservices and serverless functions, the target of Leyyo, the boundary is the service
itself: a small code base owned by one team, behind a network contract (`@HttpApi`, `@Throws`). A
module boundary inside it adds ceremony, and in a serverless function its graph adds to the cold
start. What needs hiding is hidden by plain ES modules (a class that is not exported cannot be asked
for), and the size rules of `@leyyo/cli-eslint` (`leyyo/max-endpoints`, `leyyo/max-methods`: more than
10 endpoints or public methods in a class, in the editor, `leyyo doctor` and CI) keep services
small.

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

Nest's interceptors wrap route handlers only; a service method needs a hand-written wrapper or
`@toss/nestjs-aop`. Leyyo's `defineMethodInterceptor({ fqn, around, after? })` defines a method
decorator for any class (an `@Injectable` or a plain one): `around(call, next)` sees the instance,
the method, its arguments and the decorator's options, `next` may run again (a retry), several
run in their written order (`after` puts one inside another), and the chain is planned once per
class and method. `@Retryable`, `@CircuitBreaker`, `@Transactional` and `@Cacheable` (section 20)
are built on it.

## 8. DTOs, validation, conversion and output

**Nest 12** has two paths, and both are official:

- **Classes** (documented first, the default the v12 announcement keeps): `class-validator` +
  `class-transformer` + `ValidationPipe({ whitelist, transform })`. Nested objects need both
  `@ValidateNested()` and `@Type(() => X)`, and forgetting one skips validation silently;
  conversion and validation are two libraries and two passes.
- **Standard Schema** (new in 12.0): `@Body({ schema })`, `@Query`, `@Param` and `@RawBody` take a
  schema of Zod, Valibot or ArkType, checked by `StandardSchemaValidationPipe`; nesting, coercion
  and unknown keys are the schema library's, so there is no `@Type` to forget, and the same schemas
  feed OpenAPI. `StandardSchemaSerializerInterceptor` with `@SerializeOptions({ schema })` checks
  and shapes the output. The pipe is not on by default: without `StandardSchemaValidationPipe`
  registered (globally or on the route), `@Body({ schema })` checks nothing (run on 12.5.1:
  `{ age: 17 }` against `z.int().min(18)` answered 201). What the serializer strips is the
  library's choice: Zod and Valibot objects drop undeclared keys, an ArkType `type({...})` keeps
  them unless `'+': 'delete'`.

On both, output is open unless a serializer is set (without `ClassSerializerInterceptor` and
`@Exclude`, or the schema serializer, a `password` leaks), and path, query, body and headers
arrive as separate parameters.

**Leyyo** (see `orders.api.ts` of leyyo/playbook-mono):

- One input DTO per endpoint; each field names its source (`@Path`, `@Body`,
  `@Header('Idempotency-Key')`, `@Cookie`, `@Upload`). The same declaration tells the remote client
  where to write each field.
- Type, cast and validation in one walk: `@Field('leyyo.core.Integer') @Min(1) @Max(99)`, with one
  `ValidationError` holding every problem at its path. Nested types are FQNs
  (`'velo.orders.Address[]'`); there is no `@Type` to forget.
- `@Dto({ extra: 'strip' | 'reject' })` decides what happens to unknown input fields.
- `@Output` is a whitelist on every handler, without a serializer to add: an undeclared field never
  leaves, and a return value that does not match it is a developer error.
- `@Pii` and `@Secret` mark personal data and secrets: masked in logs. A value seen in a `@Pii`
  field is masked for the next 10 minutes also where it stands as a value of its own under another
  key; written into a text (a message, a template) it stays readable, on Leyyo as on Nest (measured,
  nvl-t225, nvl-t237).
- Unknown keys follow one `ExtraMode` (`strip`, with a warning at most once a minute per DTO;
  `allow`; `reject`), from `@Dto({ extra })`, `@Strict` or `INPUT_EXTRA`; `InputConfig` caps the
  items, keys and depth of an input (10,000, 1,000, 64) before anything else runs. `@ServerSet`
  fields ignore what the caller sends.

### Interfaces and type aliases as DTOs (`docs/type-reflection.md`)

Nest's class path needs a class for every DTO, since class-validator and `@nestjs/swagger` read
decorators of a class; an interface shared with the front end is written again as a class. Its
Standard Schema path needs no class: the schema is the source, and the TypeScript type is inferred
from it (`z.infer<typeof schema>`), so what a front end shares is the schema, written in the
schema library's language. Leyyo goes the other way: the TypeScript type is the source. It reads interfaces
and type aliases as shapes: `leyyo extract` records them in `types.json` with the signatures of the
handlers (by `{class FQN}.{method}`), and a handler takes its input and output from there at its
first call; `routesOf` reads the same record, so the OpenAPI document and the `@Remote` client
cast and document such a route like one with `@Input` / `@Output`. A shape is cast, validated and documented like a class with `@Field`s, and the value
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
  validation, pipes and OpenAPI; Nest's class path writes `@IsString()`, `@MaxLength(200)` and
  `@ApiProperty({ maxLength: 200 })` for the same field, its schema path `z.string().max(200)`
  once, in a schema beside the type rather than on it.
- What a type cannot say (a function such as `ValidateIf`, views, groups) goes into
  `defineShape<CreateOrderDto>(fqn, { ... })`, whose keys are `keyof` the interface, so a wrong
  field name is a compile error.
- `Partial`, `Required`, `Pick`, `Omit`, `NonNullable` and `A & B` work over DTOs by FQN and
  nested (`Required<Pick<velo.OrderDto, 'id'>>`), with the rules of the fields they keep.
- A union of objects picks its member by a field or by a key, never by trying each member:
  `variants.define('kind', ...)` or `@Discriminator` on a class field (also a field on the wire
  only), `variants.defineKeys(...)` by a key only one member has, `Discriminated<Car | Truck,
'type'>` or `DiscriminatedKeys<...>` on a type; without a common field, each member's required
  field no other member has tells it. The value is then walked as that member (its fields,
  validators and pipes), one check per value whatever the number of members. Members that cannot
  be told apart, declarations that differ or a member another member holds (`string | Email`)
  fail the start; ambiguous input is a validation error (422). OpenAPI gets `oneOf` with
  `discriminator` and `mapping`. Nest's class path has only `discriminator` of
  class-transformer's `@Type`, for classes, with Swagger's `oneOf` written again by hand; on its
  schema path the library's own union does it (Zod's `z.discriminatedUnion`), by a field only.
- `Secret<T>` masks a value like `@Secret`; `@Infer` takes the types of a class from TypeScript
  instead of `@Field`.

## 9. Field rules: validators and pipes

**Nest** (class-validator, class-transformer): custom rules through `registerDecorator` or a
`ValidatorConstraint` class; `each: true` for array items; groups and `@Expose` groups exist but
in two libraries that do not know each other. Decorator options are fixed when the class loads.
On the Standard Schema path the rules are the schema library's (Zod's checks and refinements), one
library for both conversion and checks; Leyyo takes a zod schema too (`@leyyo/rule-zod`, below),
but its own rules add what follows.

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
- Rules said twice: `leyyo extract` and `leyyo fill` warn on a rule the field's format already covers
  (`@Trim()` on a `PlainText` field), a limit given by a format option and by a rule
  (`PlainText<{ max: 200 }>` with `@MaxLength(200)`) and two rules that are the same. Rules and
  formats declare the relations (`covers`, `coveredBy`, `sameAs` of `defineValidator`;
  `ruleRelations.equate` / `cover` for rules of other packages), the manifest carries them, and
  nothing of it changes what runs. class-validator's stacked decorators have no such check.

## 10. Generics

**Nest:** TypeScript erases generics, and `emitDecoratorMetadata` sees `Page<OrderDto>` as `Page`.
`ValidationPipe` cannot validate the items of a generic wrapper, and a generic answer in Swagger
needs `@ApiExtraModels` with `getSchemaPath` and `allOf` written by hand for every use. On the
Standard Schema path a generic is a function that builds a schema (`pageOf(orderSchema)`), which
does check the items; it is a value per use, not a type the system knows by name.

**Leyyo:** generics are part of the type system. A DTO declares its parameters
(`@Dto({ params: ['T'] })`), a subclass fixes some with `bind`, mapped types keep the parameters
still open in their bases, and a use names its arguments: `generic(Page, OrderDto)`,
`HttpList.type(OrderDto)`, or an expression such as `List<text>`. Cast, validation, `@Output`,
OpenAPI and the remote client all read the same arguments, so `Page<OrderDto>` is checked item by
item in both directions.

## 11. Enums and literals

**Nest:** a TypeScript enum is checked with `@IsEnum` and documented with `enum` and `enumName` of
`@ApiProperty`; a literal union does not exist at runtime, so its values are written again by hand
(`@IsIn([...])`); on the Standard Schema path `z.enum([...])` gives the values and the type from
one list. None of them has a name the system knows, nor a text per value.

**Leyyo:** `defineEnum(target, fqn, { alt })` and `defineLiteral(values, fqn, { alt })` register a
type with an FQN and the `enum` or `literal` stereotype. A field names it like any type
(`@Field('velo.orders.OrderStatus')`); cast accepts its values, its keys and `alt`
spellings, case-insensitive; OpenAPI and the remote client take it from there; and each value has
a text in the language files (one root key per enum or literal FQN), so a front end or an error can
show it in the caller's language.

## 12. Errors

**Nest** has `HttpException` and its subclasses, `RpcException`, `WsException`; the error is tied
to a status and the transport is the developer's concern. Since 12.0 an exception takes an
`errorCode` (`new BadRequestException('Password is too weak', { errorCode: 'WEAK_PASSWORD' })`),
sent in the body next to `message`, `error` and `statusCode`, while `cause` stays in the logs.
That is simple, familiar from public APIs such as Stripe's, and stable when a class is renamed.
But it is a free string on a generic class: nothing checks it or keeps two teams from using the
same one, its params have no type, no text is found by it, and the caller has no class to catch:
it gets JSON and compares strings by hand.

**Leyyo:** every error is a `BaseError` class with an FQN, typed params and a group (`developer`,
`validation`, `security`, `connection`...), its text from i18n in the call's language; causes and
`MultipleError` keep the chain. The remote client revives an error answer by name, so the caller
can test `instanceof OrderLockedError`, for any error class loaded in the caller that has the
answered status (otherwise the status class, `ConflictError`); `@Throws(OrderLockedError)` only
lists it in the contract and in OpenAPI, revival does not depend on it. A 5xx answer
hides its details unless the class is marked shown. A `DeveloperError` has four parts: the
message, `where` (the line of the application's code), `hint` (the rule) and `fix` (the code to
write); a missing DI key shows the `provide` call to add. Nest's DI messages are far below this.

Leyyo's machine-readable id is the class itself, by its FQN; no code goes on the wire. There an
error is its name, message and params (`toPublicJSON` in `errors/base.error.ts` of leyyo/core),
the name being the FQN of its class when it has one, else the class name; the remote client
revives it through `errorPool.find` (`errors/error-pool.ts`), by FQN first, then by class name,
and a name it does not know becomes a `BaseError` that keeps it. Renaming is where Nest's string
is simpler: a class named with a full FQN (`@Fqn('velo.orders.OrderLockedError')`, or `fqn` of
`@ErrorDef`) keeps its id when the class is renamed, but the usual `@Fqn(FQN)` adds the class name
to the project's namespace, so a rename changes the FQN on the wire and the root of its texts (looked
up by FQN, then by class name), and callers on the old version no longer revive it by class.

Warnings about a developer's mistake that does not stop the code (a config key that matches no
field, an overrider that writes nothing, no security layer) are `DeveloperWarning`s with a
dot-case key (`leyyo.core.config.unmatched`) and the same `where`, `why` and `fix` block, logged
once. `@Suppress(key, reason)` on the class or the method silences one there, with its reason (it
is then logged at `debug`); a warning that names no class is silenced in the settings
(`suppress` of `leyyo.core.WarningSettings`, a key and its reason). In Nest a startup warning is a
plain log line, and silencing it means raising the level of its logger, which hides every other
warning of it too.

On a developer machine (`IS_LOCAL`), `developerTodos` writes a problem only a developer can fix (a
class without its type record because `leyyo extract` was not run) to `.TODO.md` in the application's
folder: the message, the params with their sensitive values, the stack and the causes. The file
is deleted at every start, is in `.gitignore`, and is never written on a server.

## 13. Internationalization

**Nest:** the first-party `@nestjs/i18n` (1.0 since December 2026) gives a translation service over
an `I18nLoader` (`load`, and an optional `watch(onChange)` for reloading texts while running); the
community package `nestjs-i18n` (10.x) is the established one, with resolvers for HTTP, GraphQL and
gRPC. Error texts by error class, enum texts, and carrying the language on to the next service or a
broker hop are the application's own work.

**Leyyo** (`@leyyo/common-i18n`, `callLanguage` and `languagePolicy` of leyyo/core):

- Every package ships `assets/i18n/{language}.json`; texts are read in layers, a later one wins:
  the packages, the application, text servers, changes while running.
- The call's language comes from `Accept-Language` through the language policy, on every transport,
  and stays in the context (`callLanguage.locale`); fallback goes to the base language, or along a
  chain (`pt-BR-x-legal` → `pt-BR` → `pt` → default) with `@leyyo/i18n-locale`.
- Errors are written in the caller's language by their class (the root `<package>.error`), with
  their params; enum and literal values have texts by FQN.
- `i18n.watch()` follows a Kubernetes ConfigMap, `i18n.useRemote(...)` a text server,
  `i18n.ota.apply(...)` changes texts while running; a test checks that the packages' texts are
  complete.

## 14. Calls between services

**Nest** has no typed contract layer: `HttpModule` (axios) and the newer `@nestjs/http-client` (1.0,
on `fetch`, with retries, timeouts and typed errors) know nothing of the controller they call,
`ClientProxy.send('pattern', data)` returns an untyped Observable. Tying a client to a controller
takes a hand-written client (`HttpService`, URLs, error mapping, an answer that is cast but never
checked) or a tool from outside Nest (ts-rest with zod schemas, OpenAPI code generation).

**Leyyo** makes the contract first class, natively: no generation step and no second schema
language. `@HttpApi` and the route decorators live in `@leyyo/common-http`, which belongs to neither
side; the server and the remote client read the same registry metadata at runtime. Nest cannot do
this on its own: its route decorators are server metadata that no client reads.

```ts
@HttpApi('/orders')
export class OrderApi {
  @Get('/:orderId')
  @Input(OrderIdDto)
  @Output(OrderDto)
  @Throws(NotFoundError)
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
`methods` name it); a `circuit` on an `HttpClient` or a `@Remote` (`@leyyo/util-circuit`) opens on
network failures, timeouts, 502, 503 and 504, and the next requests fail at once with
`CircuitOpenError` (503) until trial requests pass; `@Version(2)` travels in the media type; `@EventStream` returns an async
iterable that reconnects with `Last-Event-ID`. A client has an `audience` (2026-12-02):
`internal` (a `@Remote`, or a client with a `service` or a token provider) sends the correlation
id, the baggage, the trace and the remaining time and revives the remote's errors by class;
`external` (any other client, a gRPC service generated from someone else's `.proto`) sends none
of them and keeps the remote's message out of the answer, so the context of a call never leaves
for a third party by default. Nest's `HttpService` sends what the application adds by hand. The contract is optional: a service that nobody
calls writes one class, `@Controller({ path: '/orders' })` with its routes, as in Nest.

## 15. Context, observability, config

| Topic         | NestJS                                                                                                                                      | Leyyo                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Async context | Not built in; `nestjs-cls`, set up per entry point; `ObserveModule` of `@nestjs/observe` also keeps a store for requests, messages and jobs | `asl` in the core; every call on HTTP, WS, cron, brokers and the CLI has one                                       |
| Correlation   | By hand                                                                                                                                     | `correlation` and W3C `baggage` with field rules (`propagate`, `setOnce`, `pii`); PII never propagates             |
| Tracing       | `@nestjs/observe` (12.0), an SDK for the hosted NestJS Observe service; or OpenTelemetry by hand                                            | `@leyyo/app-otel`: a span per handler; logs and spans share the OpenTelemetry attribute names                      |
| Logging       | `ConsoleLogger` with JSON mode and structured params (12.0); most teams add pino                                                            | ECS, PII masking, shortened stacks, log levels changed while running                                               |
| Config        | `@nestjs/config` reads `process.env`, validated by a Standard Schema (12.0); `set()` and `changes$` change values while running, unchecked  | `@Config(fqn, { prefix })` typed classes through the `@Field` rules, `@Secret`, `@Settings`, changes while running |

Nest 12's observability is new and official: `@nestjs/observe` hooks into Nest's own request
lifecycle (the `instrument` option of `NestFactory.create`) and reports HTTP, GraphQL, gRPC,
microservice, queue and cron work as controllers, providers and resolvers, with no collector to
run. It reports to NestJS Observe, a hosted service with a free plan (300k events a month, 3 days,
no logs) and paid ones; its docs say it is not a replacement for OpenTelemetry. Since 0.3.21 its
license is not MIT: it allows no backend but NestJS Observe, except its built-in OTLP export of
traces beside it (runtime metrics, custom metrics and logs are not exported), and it has no
Prometheus metrics (checked on 0.3.27, 2026-11-20). Leyyo's tracing is plain OpenTelemetry to the
backend the team runs (`leyyo dev` starts the Aspire Dashboard for it). The async context on
every transport, the correlation with baggage rules and config changes that are checked, sealed
and rolled back are still part of Leyyo's core and not of Nest's: `@nestjs/config` 12 changes a
value with `set()` and tells of it on `changes$`, but checks no schema again and seals nothing.

## 16. Lifecycle and operations

**Nest:** `onModuleInit`, `onApplicationBootstrap`, `onModuleDestroy`,
`beforeApplicationShutdown`, `onApplicationShutdown`; the shutdown hooks need
`enableShutdownHooks()`; no timeouts or reports for hooks. Nest 12 calls the hooks by the level of
the module tree, its Express adapter drains running requests at shutdown, and 12.5.1 added a
graceful shutdown to the TCP, Redis, NATS, MQTT and RabbitMQ servers.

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
  `required` and `usedBy` per connection to the holder of the metrics credentials. Nest's `@nestjs/terminus` 12.2 answers
  `503 {"status":"shutting_down"}` from SIGTERM on (during `gracefulShutdownTimeoutMs`) and a
  check with `degradedOnFailure()` gives `200 {"status":"degraded"}`; its checks are listed by
  hand per route, and a driver's error text (host, port) goes into the answer. Nest's shutdown
  has no upper bound: a hook that never settles keeps the process until SIGKILL (run on 12.5.1).
- **Tasks:** `leyyo run entity.schema` starts the application to the bootstrap stage, runs the
  task and exits: a standard form of the scripts written with Nest's `createApplicationContext`.

## 17. Transports and data sources

**Nest:** `@nestjs/microservices` covers TCP, Redis, NATS, MQTT, RMQ, Kafka and gRPC behind
`@MessagePattern` / `@EventPattern`, at their lowest common denominator (consumer groups, retries
and DLQs on Kafka are limited). HTTP runs on Express, Fastify or, since 12.5, bare `node:http`
(`NodeAdapter` of `@nestjs/platform-node`). Each ORM has its own module (`TypeOrmModule`,
`MongooseModule`, ...), each working differently. The official `@nestjs/outbox` (1.0) adds a
transactional outbox: the write adds its message to the caller's transaction (`outbox.add(tx,
message)`), a relay with leases, order per key, retries and a dead-letter table publishes it, and an
inbox drops redelivered messages; stores for PostgreSQL and MySQL.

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
  output cast as an HTTP route; one call per operation, its resolvers sharing call-scoped instances;
  batch fields (`isBatch`, one call for every parent, no DataLoader to write); `@defer` and
  `@stream`; limits of depth, fields and tokens checked before anything runs, and introspection off
  outside development; a failed resolver nulls only its field, with the error's name, status, params
  and correlation; a span per operation; HTTP (`@leyyo/graphql-http`) and subscriptions over
  WebSocket (`@leyyo/graphql-ws`, graphql-transport-ws). Every service serves its own schema to
  front ends through the gateway, and services never call each other through GraphQL. A service may
  join an Apollo Federation 2 supergraph, opt-in (2026-11-19): `@leyyo/graphql-federation` adds
  `_service` and `_entities` (`graphqlFederation.enable()`), the `@key` from a reference resolver
  (`@GraphqlReference`, `id` by default) or `@GraphqlKey`, and the other directives (`@shareable`,
  `@external`, `@requires`, `@provides`, `@inaccessible`, `@tag`); reference resolvers run through
  the same pipeline and security as any resolver, one call per representation (no batching).
  `leyyo-build schema` writes the subgraph's SDL for `rover subgraph publish`, and a test composes
  subgraphs with `@apollo/composition`. The supergraph is run by an existing router (Apollo Router,
  Cosmo, Hive Gateway); Leyyo builds no router and no stitching.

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

**Migrations and seeds** (`@leyyo/sql-migrate`, Flyway's model): versioned SQL files in the
application's assets per driver and connection (`migrations/postgres/main/V001__create_orders.sql`)
and TS steps (`migrations.define(...)`), a history table per connection with a checksum of each SQL
file (a changed file is a developer error), forward only; one pod runs the steps under the
database's own lock (`pg_advisory_xact_lock`, `GET_LOCK`, `sp_getapplock`, a table lock on Oracle,
SQLite's write lock) while the others wait; each step in a transaction where the database rolls
back DDL. Seeds go per environment, and a seed of an entity's table goes through its repository,
so system fields, caches and events are right. `leyyo migrate`, `leyyo seed` and `leyyo start
--migrate --seed` run them; migrations run before anything serves. Nest has nothing of its own:
TypeORM's or MikroORM's migrations when that ORM is used, or Flyway or Liquibase beside the
application, with nothing that keeps two pods from running the same step. The engine is shared
(`@leyyo/migrate`, 2026-11-20): the document stores have their migrations too
(`@leyyo/document-migrate`: TS steps, a history collection, one pod at a time through a lease
document, `leyyo migrate document --mongodb`), and the wide column databases too
(`@leyyo/widecolumn-migrate`: CQL files on Cassandra, a lease cell written with `putIf`, the
conditional write every driver has natively), and the graph databases (`@leyyo/graphdb-migrate`:
files in each database's language, a lease record written atomically by every driver), and the columnar databases
(`@leyyo/columnar-migrate`: SQL files on ClickHouse, BigQuery, Snowflake, Redshift, Databricks and
DuckDB, the same lease record); the NewSQL databases run with the SQL ones (`@leyyo/sql-migrate`:
an advisory lock on CockroachDB and YugabyteDB, `GET_LOCK` on TiDB, a lease row on Spanner), and
the search engines (`@leyyo/search-migrate`: steps in code under a lease record, or from one
deploy job on an engine that cannot write conditionally), and the vector stores
(`@leyyo/vector-migrate`, the same with lease markers), and the time series databases
(`@leyyo/timeseries-migrate`: a lease record on PostgreSQL, MongoDB and Redis, a deploy job on
InfluxDB and QuestDB, none on VictoriaMetrics, whose retention is a server flag).

## 18. Security

**Nest:** guards and Passport strategies; for authorization only the CASL recipe of its docs; no
field-level access. Nest 12.1 added three things to the core, each opt-in:

- **Cookies:** `@Cookies()`, `@SignedCookies()` and `setCookie` / `clearCookie` on the HTTP
  adapter, the same on Express and Fastify; signed with the first of a list of secrets and checked
  against all of them (rotation), in `cookie-signature`'s format. Signed, not encrypted: the docs
  warn that signing protects integrity, not confidentiality.
- **CSRF:** `app.enableCsrfProtection()`, an origin check (Fetch Metadata's `Sec-Fetch-Site`, else
  `Origin` against `Host`, after Go 1.25's `CrossOriginProtection`) with `trustedOrigins` and
  `exclude`; no token. Requests with neither header pass as non-browser clients, and WebSocket
  upgrades are not checked.
- **Security headers:** `app.useSecurityHeaders()`, helmet 8's defaults (CSP, HSTS, `nosniff`,
  frame and referrer policies) without the package, wrong options refused at startup.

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
- Cookies, CSRF and headers, at about the level Nest 12.1 reached: `securityHeaders` of every
  server provider (helmet's headers, off by default as a gateway in front often sets them; the
  same on the function platforms); signed cookies with rotating secrets
  (`CALLER_COOKIE_SECRETS`, newest first), encrypted once the key ring below is set up; CSRF as a
  double-submit token (`@CallerCsrf()`, the `Csrf-Token` header against a signed cookie), plus an
  origin check (`@CallerOriginCheck()`). Nest's origin check needs nothing from the front end;
  Leyyo's token does, and in return does not rely on the browser sending `Sec-Fetch-Site` or
  `Origin`.
- Data protection (`@leyyo/protect`, after ASP.NET Core's Data Protection API): a key ring kept in
  the application's entity store (`@leyyo/protect-entity`), wrapped by master keys from its secrets, that rotates on its own
  (a key lives 90 days, the next is made before it is used, old payloads keep reading); protectors
  per purpose (AES-256-GCM), payloads with an end (`ttlMs`), `keyRing.revoke(id)` and
  `keyRing.rewrap()`. The cookies and CSRF tokens of leyyo/caller-mono are encrypted on it once it
  is set up, and `@Encrypted` fields of leyyo/entity-mono are stored unreadable, one tenant's value never readable in another tenant's record. Nest has
  the signing secrets of its 12.1 cookies (no encryption) and TypeORM transformers with one key
  from an environment variable; a key ring, purposes and encrypted cookies are the team's work.

- The transport policy (`@leyyo/core`, 2026-12-02): a connection that leaves the machine is
  verified TLS or it is refused (`leyyo.core.transport.refused`), in every environment; loopback
  goes as it is. An exception is written with its reason per connection (`insecure: { reason }`,
  refused without one in staging and production), a trusted network by host patterns with a
  reason (`TRANSPORT_TRUSTED_HOSTS`); each is warned once and listed in a health check. In its
  first phase the HTTP client, the JWKS (which takes no exception), SMTP, Gremlin and PostgreSQL
  report to it; the other drivers follow (`docs/todo.md`, common-1660). Nest leaves TLS to each
  client library's own options, with no place that knows which connections go out unverified.
- Regular expressions from a caller (2026-12-02): a filter of an entity list or a document query
  takes a regex only on a field that allows it, and only from a subset that runs in linear time
  (no groups, alternatives, backreferences or lookarounds; one unbounded repeat); anything else
  is a 422 with its reason, and in the process it runs as a state machine, never on `RegExp`.
  Nest has no filter layer of its own; a pattern passed on to `RegExp` or to the database is the
  application's risk (ReDoS).

Since 12.1 the cookie, CSRF and header basics are no longer a difference. The token checks,
record and field access, conflicting decorators and the key ring still are: what a Nest team
writes there as a few thousand lines of its own is ready.

## 19. Tests

**Nest:** `Test.createTestingModule({ imports, providers }).overrideProvider(X).useValue(...)`
(also `overrideGuard`, `overrideInterceptor`, `overridePipe`, `overrideFilter`, `overrideModule`),
`useMocker` for a mock of every missing dependency, `CapturingLogger` with `assertLogged`, the
module graph built for every test, supertest (or Fastify's `inject`) and a real server for e2e,
nothing for databases or queues. Since 12.0 a new ESM project tests on Vitest (CommonJS projects
stay on Jest; `@nestjs/testing` is runner-agnostic), so Nest and Leyyo now share the runner. Its DI
container is per test, but the `Reflect` metadata and any module-level state stay global; clearing
them is left to the developer.

**Leyyo** (`@leyyo/test`):

- `vitestKit.useTestApp({ config, overrides, setup })`: config only from the given values, no environment.
  `overrides` (`{ key, provider }` with `useValue`, `useClass` or `useFactory`, applied before the
  start) and `app.override(key, provider)` are Nest's `overrideProvider(X).useValue(...)`;
  leyyo/playbook-mono's `orders/test/fake-store.test.ts` replaces its `OrderStore` this way.
  `vitestKit.mockOf(Class)` mocks every method of a class with `vi.fn()`; it is given by hand per
  key, where Nest's `useMocker` mocks every missing dependency at once.
- `app.call(OrdersController, 'one', input)` runs a handler through the whole pipeline without a
  server (middleware, checks, validation, output cast; a check that reads the HTTP request gets it
  through `prepare`); `app.inject(...)` sends to an in-memory HTTP server.
- `remote: true`: the service's own remote client calls its in-memory server, testing the contract
  from both ends.
- `testResets`: every package registers the reset of its singletons, `stop()` runs them all. The
  core keeps one global model on purpose (decided 2026-11-18): Vitest gives every test file fresh
  modules, and inside a file the resets are the one way back; a test that wants instances of its
  own builds `new Container({ classes })`.
- Memory drivers run database tests without containers; `testKit.assertFailure(outcome,
NotFoundError, { entity: 'order' })` checks the class and params.
- `defineFactory` (Laravel's model factories): one factory per record type builds valid records
  with named states (`orders.count(3).state('paid').make()`) and saves them through the `persist`
  it is given; without `build`, a factory of a DTO takes seeded sample values. Nest has nothing
  built in (fishery or faker helpers, unaware of the DTOs).

**One application per process** (decided 2026-11-18, `CONTRIBUTING.md` of leyyo/common-mono, "Test
isolation"): the core keeps process-wide singletons (`container`, `registry`, `lifecycle`,
`config`, `asl`, ...), like a pod. What a developer cannot do, unlike with Nest's testing modules:
start two services in one process for an end-to-end test (each runs in a process of its own;
`remote: true` reaches only the service's own in-memory server), or run the tests of one file with
`test.concurrent` over the core's singletons (Vitest's file isolation and the resets in
`afterEach` are the way; tests of a file run one after another). What Nest's `overrideProvider`
gives is covered by `overrides` above.

## 20. Platform areas beside the framework

Until the autumn of 2026 most of this section had no counterpart in Nest. Since then its authors
published official packages for several of these areas, 1.0 in December 2026: `@nestjs/idempotency`,
`@nestjs/resilience`, `@nestjs/locks`, `@nestjs/workflows`, `@nestjs/outbox`, `@nestjs/webhooks`,
`@nestjs/mail`, `@nestjs/storage`. What differs there is no longer whether Nest has it.

- **System records** (`@leyyo/entity-records`, 2026-12-02): what the platform itself has to keep
  (idempotency keys, locks, webhook deliveries, the scheduler's claims and runs, delayed jobs,
  chunked uploads, flow runs, sessions) is one record layer over the application's entity stores, so
  each feature runs on every database the entities run on (memory, PostgreSQL, MySQL, SQL Server,
  Oracle, MongoDB and Couchbase pass its suite; Cosmos DB, Firestore and DynamoDB are not run yet)
  in place of a SQL and a document driver per feature. Tables are created by `leyyo run
core.schema`, or at start in development and test; elsewhere the start checks them and fails with
  what is missing. In Nest each such package brings its own store and its own schema
  (`@nestjs/outbox` and `@nestjs/workflows` theirs on PostgreSQL and MySQL, BullMQ Redis;
  `@nestjs/schedule` keeps nothing).
- **Idempotency** (`@leyyo/caller-idempotency`): `@Idempotent()` on a route keeps the answer under
  the `Idempotency-Key` of the request (a repeat gets it back with `Idempotent-Replayed: true`,
  another body under the same key is a 422, a repeat while the first runs a 409 with `Retry-After`,
  a 5xx frees the key); since 2026-12-02 the same on queue and broker handlers (`@OnJob`,
  `@OnEvent`), where a redelivered message runs its handler once. The store is durable (the record
  layer), personal data in a kept answer is encrypted. Nest has the same as an official package,
  `@nestjs/idempotency` (1.0: `@Idempotent()` on routes, GraphQL mutations and microservice
  handlers). Measured on HTTP routes (nvl-64) the two are equal on the retry itself: one charge,
  409, 422, a freed key after a 5xx. Leyyo is ahead where a key belongs to one caller and one route
  with no code; Nest's package is stable where Leyyo's is young, and has `storeIf` for a failure
  after the side effect.
- **Method decorators** on `defineMethodInterceptor` (section 7), built 2026-11-18: `@Retryable` of
  `@leyyo/util-retry` (backoff, `Retry-After`, which errors retry), `@CircuitBreaker` of
  `@leyyo/util-circuit` (a count-based window like Resilience4j's, `CircuitOpenError` 503, also as
  the `circuit` option of an `HttpClient` and a `@Remote`), `@Transactional` of `@leyyo/sql`
  (Spring's propagations over an ambient transaction per connection that the calls inside join) and
  `@Cacheable` / `@CacheEvict` of `@leyyo/cache-aside` (keys from the arguments and from fields of
  the call's context such as the tenant, personal data in a key hashed, negative entries, one call
  of the method per key at a time, an eviction that an older read cannot undo). Nest has the first
  two as an official package, `@nestjs/resilience` (1.0): `@Retry`, `@Timeout`, `@CircuitBreaker`,
  `@Bulkhead` and `@Fallback` on routes, resolvers and message handlers, and policy objects inside a
  service, where Leyyo's decorators go on any method of an injected class; Leyyo has no bulkhead or
  fallback decorator. It was not measured yet (the breaker rows of nvl-57 ran on opossum).
  Transactions and a cached method are still the team's choice on Nest: `typeorm-transactional` or
  the transactional plugin of `nestjs-cls`, and `cacheManager` by hand (`CacheInterceptor` caches
  whole HTTP answers only).
- **Sagas** (leyyo/flow-mono, `@leyyo/flow-saga`): orchestrated sagas whose steps are `@leyyo/cqrs`
  commands with compensating commands; a refused step (4xx) undoes the completed ones, last first, a
  runtime failure is tried again first; the run is an entity record written after every step with
  its revision, and its end event (`completed`, `compensated`, `failed`) goes to the entity outbox
  in the same transaction (the `events` option of entity-mono's `insert` and `update`); a pod that
  dies leaves the run with a lease that `SagaHost` of another pod takes over. On Nest the sagas of
  `@nestjs/cqrs` are RxJS streams in memory, but the official `@nestjs/workflows` (1.0) covers this
  ground: durable workflows as plain async code, with journaled steps, timers, signals and
  compensations on PostgreSQL or MySQL, no server beside the application. Both survive a pod that
  dies; Leyyo's saga is declared from commands and keeps its run in the entity store, Nest's
  workflow is code that waits for days as well. Not measured side by side. Temporal is left out of
  the first driver on purpose (a cluster beside every application, no call context or DI in its
  workflow sandbox, state outside the service's database; flow-mono `docs/design.md` section 5.7);
  for processes that wait for days the same sagas run on Temporal with `@leyyo/flow-saga-temporal`
  (2026-11-26).

- **Stereotypes and hooks:** every class has a role the tools read, and every area reports what it
  has (connections, endpoints, jobs) to a central registry through hooks (`docs/hooks.md`):
  metadata only, never in the way of the work.
- **The caller** (leyyo/caller-mono): language, user agent, IP behind trusted proxies with its
  country, the calling app and its minimum version, origin, signed cookies, sessions, CSRF and rate
  limits (HTTP, GraphQL, WebSocket, gRPC), as middleware. Nest 12.1 has cookies and CSRF of its
  own now (section 18); sessions, rate limits (`@nestjs/throttler`, a package of its own), the
  caller's IP, country and app version are still outside its core.
- **Entities** (leyyo/entity-mono): one definition drives the view, lookup and ref shapes,
  cache-aside, isolation, soft delete, system fields and schema versions over SQL and document
  stores, with HTTP and GraphQL.
- **Jobs** (leyyo/scheduler-mono): one run per scheduled time across pods with a store, a shared
  history, remote control over HTTP or a broker, a one-job mode for Kubernetes CronJobs. On Nest
  `@nestjs/schedule` runs a job on every pod; one run across pods is `@OnOneInstance()` of the
  official `@nestjs/locks` (1.0), a lock and no record of the runs.
- **Bulk requests, local events, CQRS:** `@leyyo/app-bulk` runs several routes in one call,
  `@leyyo/app-events` in-process events, leyyo/cqrs-mono commands and queries over a queue or HTTP.
- **Entities, further:** standard HTTP endpoints (`@leyyo/entity-http`: lists, filters, views,
  lookups) and GraphQL fields with batched relations (`@leyyo/entity-graphql`); record rules of the
  security applied as query conditions (`@leyyo/security-entity`); a ClickHouse replica fed from
  the outbox.
- **Caches:** every write with a TTL and keys starting with the service name; revision-guarded
  writes keep an old record from replacing a newer one; `@leyyo/cache-aside` reads with negative
  entries and one load per key at a time, in code or through `@Cacheable`.
- **Templates:** pages, email bodies and generated files from templates (Mustache), with sources
  of the application's own values.
- **The CLI:** `npm create @leyyo`, `leyyo generate` (by stereotype), `doctor` on the sources,
  `run` for tasks, `migrate` and `seed`, and `leyyo dev` (section 25).

## 21. API documents

**Nest:** `@nestjs/swagger` writes OpenAPI from `@ApiProperty` (or its CLI plugin), and since 12.0
from the Standard Schemas of the routes; events,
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

Nest has parts of it and no center: `ConfigService.set()` and `changes$` change a config value in
one process, unchecked (section 15), and `watch` of `@nestjs/i18n` reloads texts. Reaching every
pod, the check and the rollback of a pushed value, levels per logger and the pause of a reader are
the application's own work (measured in `workspaces/live`).

## 23. Types shared with front ends and small tools

- Packages of types that run in the browser too: `@leyyo/app-types` (the bulk request),
  `@leyyo/entity-types` (refs, lookups, lists), `@leyyo/util-types` (utility types); a service's
  own `{name}-types` package holds its DTOs and literals for its Angular front end.
- Small tools with the same errors and conventions: masked ids (`@leyyo/util-cloak`), `Either`,
  error envelopes, retries with `Retry-After`, a fluent builder, UUID v7, dates in UTC, text cases
  and slugs as pipes and validators.

## 24. Build and runtime

| Topic                           | NestJS 12                                                                                                             | Leyyo                                                                                                                                                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node                            | 20.19+ or 22.12+ (the CLI's generators 22.22.3+, 24.15+ or 26+)                                                       | `>=24` (developed on 26), ESM only, `.ts` extensions in relative imports                                                                                                      |
| Modules                         | Packages ESM; an application CommonJS (through `require(esm)`) or ESM, `nest new` asks                                | ESM only                                                                                                                                                                      |
| Build                           | `nest build` (tsc, SWC; Rspack for monorepos, webpack deprecated)                                                     | `tsc` + `leyyo-build manifest` (ts-morph)                                                                                                                                     |
| Lint and tests of a new project | oxlint (Trilon's post: ESLint for CommonJS); Vitest (ESM) or Jest (CommonJS)                                          | ESLint with `@leyyo/cli-eslint`, Vitest                                                                                                                                       |
| Bun, Deno                       | Partly (bun as a package manager since 12.0)                                                                          | Node.js only, by decision                                                                                                                                                     |
| Bundling and minification       | `emitDecoratorMetadata` can break; a missing one is warned at startup since 12.4.1; a bundle runs without `keepNames` | No metadata from source text, but esbuild needs `keepNames`: without it a renamed class no longer matches its FQN and every lazy area answers 500 (nvl-t865), eager ones work |

With 12.0 Nest closed most of the ESM gap: its packages are ESM and a new project may be ESM from
the start. It keeps CommonJS applications working, at a price its migration guide names: AWS
Lambda turns `require(esm)` off on its Node 20, 22 and 24 runtimes, so a CommonJS Nest function
needs `NODE_OPTIONS=--experimental-require-module`. Leyyo does not carry CommonJS or older Node
versions.

A bundle (esbuild, a serverless function) keeps every package's assets: `leyyo-build assets
dist/bundle` copies the `dist/assets` of every package the application runs on into a folder per
package (`assets/@leyyo/core/i18n/en.json`), which `packageAssets` of the core reads when it runs
from a bundle, and the application's own assets with its merged `types.json` next to them. Nest's
build copies the assets listed in `nest-cli.json`, by hand per project; 12.0 added
`includeLibraryAssets`, which copies the assets of libraries into an application build.

## 25. Day-to-day work

Where Leyyo helps:

- Errors guide: the line, the rule and the fix; developer warnings too, each silenced on purpose
  with `@Suppress(key, reason)` where it concerns one class. The size of classes (more than 10
  endpoints or public methods) is checked by `leyyo/max-endpoints` and `leyyo/max-methods` of
  `@leyyo/cli-eslint` in the editor, `leyyo doctor` and CI, no longer at start.
- `leyyo dev`: after `npm install`, a running service in one command. The CLI's catalog maps the
  driver packages to their servers (`@leyyo/sql-postgres` -> `ly-postgres`); it pulls, runs or
  starts each container from its catalog (never stopping or removing one), fills the missing
  variables of `.env`, starts the Aspire Dashboard and runs the service in watch mode with OTLP
  pointed at it, so the traces show up at once; a port clash stops it before anything runs. The Nest
  CLI starts the application only; teams keep a `docker-compose.yml` per repository, and traces need
  either NestJS Observe (`nest new --observe`, hosted, with an account) or a viewer set up by hand.
  In a repository of several services `leyyo dev` runs them all, or those named.
- Problems only a developer can fix land complete in `.TODO.md` on a developer machine (section
  12), not among hundreds of log lines.
- Mistakes fail at startup, not deep at runtime: decorator conflicts, unknown auth schemes, `this:`
  permissions without a project group. Nest 12 moved this way too (opt-in route conflict checks,
  and since 12.5 a guard, interceptor or pipe that cannot run fails the start), on its own
  objects; it has no registry of decorator rules to check.
- `stereotypes`, `leyyo generate` and `doctor` make the code structure machine-readable.
- Async context, tracing, PII and config need no setup.

Learning load, in two parts:

- **The first endpoint:** Nest is shorter. A module, a controller with `@Body() dto` and a class
  with class-validator decorators; Leyyo adds `@Input`, the FQN scope and the build step.
- **A complete service:** Nest adds class-validator and class-transformer (or a Standard Schema
  library), the swagger plugin, nestjs-cls, `@nestjs/i18n`, terminus, CASL, the reliability packages
  of section 20, modules with `forwardRef`, and the glue between them, each with its own model;
  since 12.1 cookies, CSRF and security headers are no longer on this list. Leyyo has these in one
  model, so the second month is shorter than the first day suggests.

Where Nest is easier:

- **Brevity:** constructor injection and `@Body() dto: CreateDto` (or `@Body({ schema })` with a
  zod schema) are shorter than an `accessor` and a single input DTO.
- **Error ids across renames:** Nest's `errorCode` string stays when a class is renamed; Leyyo's
  FQN does only when it is written out in full (section 12).
- **An observability service out of the box:** for a team that wants a hosted one, NestJS Observe
  is a flag of `nest new`; Leyyo leaves the backend to the team (OpenTelemetry).
- **Several applications in one process:** Nest builds a testing module per test, so two
  services can run side by side in one process and tests can run concurrently. Leyyo is one
  application per process by decision (section 19): no two services in one process for an e2e
  test and no `test.concurrent` over the core's singletons.
- **Number of concepts:** stereotypes, units and the catalog, the provider chain
  (`create().configure().attach()`), rule sets, call scope, hook sets. Each has a reason, and many
  stay out of sight in daily code (FQNs and types from `leyyo fill`, stereotypes from the decorators,
  units only when lazy loading is wanted), but the whole is a lot to learn.
- **Performance:** measured side by side for the start, lazy loading and memory (section 27): on the
  plain builds Leyyo answers first 15 to 31% sooner and starts with fewer modules and less heap;
  bundled into one file the start is equal; the first call to a lazy area is equal with the lower
  median on NestJS, and NestJS is ahead on the sum of the first calls of an eager application (about
  1.5 ms more per first call on Leyyo). Under a steady load NestJS is ahead: at the end of an hour
  of requests a median of 0.6 against 1.1 ms and a p99 of 1.5 against 2.9 ms (`workspaces/soak`).
  The highest throughput was not measured on either side. Measured inside Leyyo only: a DI
  resolution after the lock takes about 50 ns, a handler call through the pipeline about 3 µs
  without middleware, `parseInput` of a DTO with 7 fields and a list of 5 items about 28 µs (about
  class-validator's).

## In short

Leyyo takes into its core what Nest adds as packages or leaves to the team (async context, typed
contracts, transport-neutral middleware, call scope, the error model, OpenTelemetry tracing, a test
kit that runs handlers and contracts without a server, data source abstraction) and runs it all
through one pipeline. Its type system knows what TypeScript erases at runtime: generics, enums and
literals by FQN, with typed reflection over every decorator and texts in the caller's language for
errors and values; interfaces and type aliases are DTOs too. Its decorators are a platform of their
own (targets, inheritance, conflicts, aliases, parametric rules), its field rules one pipeline for
input, output and logs, its API documents (OpenAPI and AsyncAPI) come from that same metadata, and a
service can be run from a central application (hub, config, texts).

Nest 12 narrowed the gap through 2026: ESM packages, Standard Schema validation, a hosted
observability SDK, cookies, CSRF and security headers in 12.1, and official 1.0 packages for
idempotency, resilience, locks, durable workflows, an outbox, webhooks, mail and i18n. That Leyyo
has these areas is no longer an advantage; that they share one record store, one error model and one
call context is.

Run side by side (section 27; the scoreboard of leyyo/nest-vs-leyyo-mono has one row per criterion),
the largest group of rows is equal, and the rest are split between the two, somewhat more of them
towards Leyyo. Leyyo is ahead mainly in what happens when a developer forgets something: validation,
output, personal data in logs, isolation, repeated and lost work. NestJS is ahead mainly in size and
speed of the everyday: fewer lines for a small resource, a faster build and watch loop, a lower
latency under steady load, compile errors where Leyyo fails at the start, and some defaults that
need no setting (an idle connection, a reader of an event stream that stops reading). More mistakes
stop the start on Leyyo; more of them do not compile on Nest.

## Would a developer choose Leyyo?

An estimate, not a measurement: for a new project, once Leyyo is released, on the technical
differences above only (documentation, community and familiarity left out).

| Profile (new project)                                              | Likelihood | Why                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A microservice platform of services that call each other, events   | High       | The native contract (controller and client from one source), errors revived by class, AsyncAPI, the same middleware on every transport, call scope; sagas, the outbox and circuits are no longer a difference, Nest has official packages  |
| Enterprise needs: security, PII, several languages, several stores | High       | Token checks, record and field access, PII masking, a data protection key ring with `@Encrypted` fields, built-in i18n, the `dsr` pattern, migrations with locks, `@Transactional`; official or community packages to join by hand in Nest |
| Serverless                                                         | High       | The same pipeline on Lambda, Azure and GCP; no module graph at cold start, `@Lazy()`                                                                                                                                                       |
| A company that runs its services centrally                         | High       | The hub, the config server and the text server clients are ready; Nest changes values in one process only                                                                                                                                  |
| A small team with one CRUD API                                     | Medium     | One class in Leyyo too, about as long as Nest, and Nest 12 with a zod schema on `@Body` is shorter still; Leyyo's strengths matter little here, and a team that knows Nest stays with what it knows                                        |
| A GraphQL API for front ends                                       | High       | Resolvers on the same pipeline, batch fields, `@defer`/`@stream`, limits, subscriptions over WebSocket; Nest needs DataLoader and complexity plugins                                                                                       |
| A team that needs Apollo Federation                                | Medium     | An opt-in subgraph since 2026-11-19 (`@leyyo/graphql-federation`, the SDL file from `leyyo-build schema`); young next to Nest's Apollo driver, no batching of `_entities` yet, and the router is an existing one                           |
| Bun, Deno, CommonJS or an older Node                               | Low        | Outside Leyyo's target                                                                                                                                                                                                                     |
| A team that wants the framework's own hosted APM and deploy        | Low        | NestJS Observe and `nest deploy` (Mau) come from Nest's authors; Leyyo leaves tracing to OpenTelemetry and the backend, and deploys to Kubernetes or the function platforms                                                                |

What draws a developer to Leyyo: starting a new project on the standard TC39 decorators instead
of the experimental ones Nest 12 still runs on; the runtime knowledge TypeScript erases
(generics, enums and literals, reflection); mistakes caught at startup with errors that guide; the
test kit (handlers and the contract without a server, memory drivers, factories); familiar names (`@Controller`, `@Get`, `@Injectable`) that ease a move from Nest; and
`leyyo convert nest`, which rewrites modules, providers, controllers, class-validator DTOs,
guards, interceptors, pipes and config sections and lists what it leaves to a person (the data
layer, exception filters, Jest tests, an answering `@MessagePattern`) in a report that
`leyyo doctor` keeps open.

What holds one back, technically: the number of concepts (most stay out of sight in daily code;
`leyyo generate` and the guiding errors soften the first contact), Nest's slightly shorter
constructor injection and `@Body() dto` (or `@Body({ schema })`), and one application per process: no two services in one
process for an end-to-end test and no `test.concurrent` over the core's singletons (section 19).

Technically, Leyyo has strong reasons to be chosen for new projects, most of all for microservices,
serverless and enterprise needs. Nest leads in shorter code for a plain CRUD, in the build and the
watch loop, in latency under steady load, in what the compiler catches, in several applications per
test process, in a mature GraphQL federation (Leyyo's subgraph is new since 2026-11-19), in stable
versions where Leyyo is unreleased, and for teams that want its own hosted APM. Nest 12 moved
several rows less than its headlines suggest: Standard Schema removes the `@Type` pitfall and the
double declaration of rules (once its pipe is registered), 12.1 closes the cookie, CSRF and header
gap, and the 1.0 packages of section 20 with terminus 12.2 close most of the reliability, i18n and
shutdown gaps, but the decorators, the module graph, request scope, the untyped calls between
services and the error model (one free `errorCode` string added) are those of v11. The choice in
practice turns on what this table leaves out: that people already know Nest, and its documentation.
That is Phase 6 of `docs/todo.md` (documentation, examples, getting started); with the technical
side in place, it is the work that raises the likelihood most.

## 26. Defects against defects

Leyyo's open audit items against Nest's everyday pitfalls, each side as it is today. The two
lists are not paired item by item.

**Nest, everyday:**

- `@ValidateNested()` or `@Type(() => X)` forgotten: nested input is not checked, silently. This
  holds on the class path, still the documented default; a route validated by a Standard Schema
  (12.0) has no such pitfall, as long as `StandardSchemaValidationPipe` is registered.
- `@Body({ schema })` without `StandardSchemaValidationPipe` registered checks nothing, silently
  (run on 12.5.1: an invalid body answered 201).
- "Nest can't resolve dependencies of X (?)": a dependency imported with `import type` or typed as
  an interface.
- `forwardRef(() => X)` on both sides of a cycle; on ES modules the import still stops until `WrapperType<T>` is added (nvl-t90). Measured, the same cycle stops Leyyo at the import too, and one `lazyRef` is the order-sensitive fix (nvl-t89, nvl-t91).
- Output leaks without `ClassSerializerInterceptor` and `@Exclude` (a `password` field), or with
  an ArkType schema in `@SerializeOptions` (it keeps undeclared keys by default).
- `REQUEST` scope bubbles up and rebuilds the chain on every request.
- Generics in Swagger by hand (`@ApiExtraModels`, `getSchemaPath`, `allOf`).
- `emitDecoratorMetadata` under esbuild or SWC needs its own builder setup; `tsx` and esbuild
  never emit it. Since 12.4.1 the start warns instead of a dependency that is `undefined` at the
  first request.
- `@Get(':id')` declared before `@Get('me')` shadows it on order-sensitive adapters, silently by
  default; 12.0's `routeConflictPolicy` and `routeResolutionStrategy` catch it only when turned on.
- A CommonJS application on AWS Lambda needs `NODE_OPTIONS=--experimental-require-module`, as
  Lambda's Node runtimes turn off the `require(esm)` that Nest 12's packages depend on.

**Leyyo, open:**

- `leyyo extract` does not record a parent interface with type arguments yet
  (`interface OrderPage extends RemoteResponse<Order>`): it reports the parent and asks to repeat
  its fields.

- `@Lazy()` on a gRPC controller has no record yet, so its file loads at the start.
- What the measurements left open is the NestJS-ahead rows of the scoreboard; the to-do list of the
  whole platform is `docs/todo.md`.

**Leyyo, found by running against NestJS and fixed** (section 27): a body that is no object read
as `{}` (`@leyyo/server` 2.0.37), a kept-alive connection that held the shutdown for the whole
drain time (2.0.39), a field rule under a public GraphQL root that hid the field from the staff
too (`@leyyo/graphql` 2.0.30). On each of the three NestJS was right first.

The three items this list held before are fixed: the probe of `connections` called
without its `this` (todo [73], 2026-11-21), a redirect with characters above U+007E (leyyo/server-mono
[30], 2026-11-22: percent-encoded as UTF-8) and overlapping polls of the scheduler's run feed
(leyyo/scheduler-mono [14], 2026-11-25).

Run side by side on 12.6.3 (section 27), four items of the Nest list above read more narrowly:
"can't resolve dependencies" fails the start and names the index of the argument, not the
dependency; a boolean in the query is refused by the default setup and flips only with
`@Type(() => Boolean)` or `enableImplicitConversion`; a failing Kafka handler does not lose the
message, it stops the consumer; and `whitelist: true` drops unknown fields as Leyyo does.

Nest's items are design pitfalls every team meets and works around; Leyyo's are defects found by
its own audits and by these runs, each with a fix planned. Leyyo is young: an audit finds what
years of use have found in Nest, and more may come.

## 27. Measured against NestJS

What the sections above claim was run against a real NestJS 12, side by side, in the public
repository `leyyo-dev/nest-vs-leyyo-mono`: the same application of a bike shop written twice per
topic, each side as its own documentation sets it up, started as real processes from the built
output, with one test per row that fails when either side changes its answer. Versions of the run
this section describes (2026-12-02): `@nestjs/*` 12.6.3 on Express, `@nestjs/cqrs` 12.1.3,
`@nestjs/schedule` 12.0.4, `@nestjs/graphql` 14.2.2, class-validator 0.15.1, kafkajs 2.2.4;
`@leyyo/core` 2.0.140 (2.0.141 in the quiet run), `@leyyo/server` 2.0.56; Node.js 26, one Apple M3
Max, and Docker on it for the Linux rows.

The rules of every number below:

- **Like with like:** eager against eager, lazy against lazy, bundled against bundled, a worker
  against a worker; never Leyyo's lazy row against Nest's eager one.
- **A difference is (Nest − Leyyo) / Nest** of the medians, positive when Leyyo is lower.
- **"Equal" where the min–max ranges of the runs overlap**, whatever the medians say.
- **Rows where Nest is equal or ahead are listed as plainly as the others**, and what Nest does
  not show of a reported pitfall is said.

The repository has grown since: about sixty topics and more than 600 criteria, on newer versions of
both sides. Its scoreboard and its topic READMEs are the current source; the tables below are the
first runs, kept with their versions. Many scenarios began as complaints about NestJS, so the share
of rows where Leyyo is ahead says nothing about how often a team meets them.

### Behaviour: the first 26 scenarios

The pitfalls come from what NestJS developers report (issues, Stack Overflow, forums). Three
groups came out.

**The pitfall shows on NestJS, not on Leyyo:**

| Scenario                                                  | NestJS 12.6.3                                                                       | Leyyo                                                                    |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A nested list without `@ValidateNested` / `@Type`         | 201, the order is stored with `quantity: "many"`                                    | 422 at `$.lines[0].quantity`                                             |
| `?inStock=false` with `@Type(() => Boolean)`              | 200 with the bikes in stock (`Boolean('false')` is true)                            | 200 with the bikes out of stock                                          |
| `{ "nickname": null }` to `nickname?: string`             | `null` is stored                                                                    | `null` is no value of `string \| undefined`; the nickname stays          |
| `GET /bikes/featured` declared after `GET /bikes/:id`     | 404 `Bike featured not found`                                                       | 200                                                                      |
| A record with `passwordHash` returned from a handler      | 200 with `passwordHash`                                                             | 200 without it: `@Output` is a whitelist                                 |
| A cycle in the answer                                     | 500, `Converting circular structure to JSON`                                        | 200 through `@Output` (the back reference is not declared)               |
| A WebSocket client without a token on a guarded gateway   | stays connected and receives the broadcasts                                         | closed with 1008 after the authentication timeout                        |
| A Kafka event with an invalid payload, hybrid application | the handler gets it unchecked (the global pipe is not applied)                      | `@Input` refuses it: to the dead letters, never retried                  |
| A `Correlation-Id` on the request that publishes          | the message carries no headers; the consumer's log has no id                        | the consumer runs in the call; its log line carries the id               |
| A handler that always fails, a good message behind it     | six tries in the consumer, which then crashes; the partition stays stuck; no `.dlq` | four tries with backoff, then `.dlq`; the good message is handled        |
| A job every 2 s on two replicas                           | every replica runs every tick                                                       | one replica claims each tick in the scheduler's store                    |
| 50 orders, each with its customer (GraphQL)               | 1 + 50 reads; 1 + 1 with the DataLoader recipe (two files and the context wiring)   | 1 + 1 reads with a batch field (`isBatch`)                               |
| A staff-only field under a public root (GraphQL)          | the guard of the field resolver never runs; with `fieldResolverEnhancers` 50 errors | `@CanView`: `null` for everyone but the staff, no error                  |
| A not-found and an outage in a resolver                   | nothing logged for either; both answer `INTERNAL_SERVER_ERROR`                      | the 404 a `debug` line, the 503 an `error` line; the 503 hides its cause |

**The claim is weaker than reported** (the pitfall is narrower on NestJS than the complaint says):

- `"false"` read as `true`: the default setup refuses `?isElectric=false` with a 400; the flip
  needs the usual fix, `@Type(() => Boolean)`, or `enableImplicitConversion`.
- "Nest can't resolve dependencies of X (?)": NestJS 12 fails the start, as Leyyo does. What
  differs is the message: the index of an argument against the token and the accessor that asks
  for it (`No provider for Token(velo.shop.Mailer), required by the @Inject accessor
ReceiptsController._mailer`).
- A cycle in the answer with no answer type: both answer 500; what differs is the log line.
- A failing Kafka handler: the message is not lost; the consumer crashes and the partition stays
  stuck behind it.
- A guard on a WebSocket gateway does run for its messages; it does not run for the connection.
- An interceptor that does not see a guard's 401: Leyyo's default interceptor behaves the same;
  it adds `wraps: 'call'` for the one that must see it.

**The claim does not hold; the two are equal:**

- Unknown fields: `whitelist: true` drops them as Leyyo's strip mode does. Leyyo only adds
  refusing them per DTO (`@Dto({ extra: 'reject' })`).
- A failing in-process event handler: `@nestjs/cqrs` 12 logs it and the process stays up, as
  `@leyyo/app-events` does.
- Graceful shutdown: with `enableShutdownHooks()` NestJS drains a running request as Leyyo does.
- Expected errors of a resolver in the log: `@nestjs/graphql` 14 logs nothing for a 404, so the
  complaint about noise does not hold (it logs nothing for a 5xx either).

**Fixed: NestJS was right and Leyyo was not:**

- A body that is no object (`[]`, `null`, `"x"`) sent to an all-optional DTO: NestJS refused it
  from the start; Leyyo read it as `{}` until `@leyyo/server` 2.0.37.
- At shutdown Leyyo waited for a kept-alive connection its whole drain time and exited 1, until
  `@leyyo/server` 2.0.39.
- A field rule under a public root hid the field from the staff too, until `@leyyo/graphql` 2.0.30.

### Start, lazy loading and memory

One application with five areas (and one with twenty areas and four jobs over a simulated week),
each area with a real package of its own (pdfkit, exceljs, stripe, ...), written eagerly and
lazily on both sides: Leyyo with `@Lazy()` on the controller or the job (or a unit through
`lazyEntry<T>(fqn)`), NestJS with feature modules and with `LazyModuleLoader`. Twenty fresh
processes per row. The times are those of the run on a quieter machine (no other builds or tests;
the load was still 3 to 6.5); modules, heap and RSS do not depend on the load.

| Measure (five areas)           | Lazy: Leyyo `@Lazy()` / NestJS `LazyModuleLoader` | Result               | Eager: Leyyo / NestJS            | Result               |
| ------------------------------ | ------------------------------------------------- | -------------------- | -------------------------------- | -------------------- |
| Modules at start               | 137 / 849                                         | +84%                 | 1,125 / 1,791                    | +37%                 |
| Heap at start                  | 15.8 / 18.6 MB                                    | +15%                 | 32.5 / 34.8 MB                   | +7%                  |
| RSS at start                   | 118 / 120 MB                                      | equal                | 163 / 163 MB                     | equal                |
| First 200                      | 136 (124–146) / 195 (180–217) ms                  | +30%                 | 282 (260–303) / 334 (304–363) ms | +16%                 |
| First call to an area          | 32.3 (28.1–34.4) / 27.9 (24.7–30.8) ms            | equal (Nest's lower) | 5.1 / 5.9 ms                     | equal                |
| Spawn to the first report      | 170 (152–179) / 225 (204–245) ms                  | +24%                 | 287 / 341 ms                     | +16%                 |
| Bundled (esbuild): first 200   | 159 (145–239) / 166 (153–175) ms                  | equal                | 186 (170–226) / 200 (182–212) ms | equal                |
| Bundled: first call to an area | 19.3 / 16.6 ms                                    | equal (Nest's lower) | 5.5 / 5.0 ms                     | equal (Nest's lower) |
| Bundled: heap at start         | 16.0 / 19.1 MB                                    | +16%                 | 22.8 / 26.0 MB                   | +12%                 |

What it says:

- **Lazy loading itself is equal.** Both keep every area package out of the start, and the first
  call to an area costs the same. The gap in modules and heap is the framework under the areas:
  once all twenty areas are loaded it closes to +26% modules and +3% heap.
- **The start is sooner on Leyyo on the plain builds, by 15 to 31% (on every pair but the eager
  jobs, which stay equal), and equal once bundled:** one
  file has no module resolution left to save. A first run on a busy machine called every time
  equal (a slow run or two per row made the ranges overlap); the quiet run changed 19 verdicts,
  17 towards Leyyo and 2 towards NestJS.
- **A generated application** (`leyyo new` against `nest new`): 29 against 99 production packages
  and 7.3 against 11.1 MB of `node_modules`; the first 200 after 148 ms (146–203) against 209 ms
  (203–214), equal by the rule (the ranges meet); with the development tools installed Leyyo's
  `node_modules` is the larger one (164.5 against 140.3 MB).
- **Nothing loaded on the main thread is given back**, on either side: after a week the lazy rows
  hold what they called.

**NestJS ahead, beyond the spread:**

- The sum of the twenty first calls on the eager rows: 42.4 against 71.5 ms (−69%); an eager call
  takes about 1.5 ms more on Leyyo.
- The first run of a job through `scheduler.lazy`: 13.9 against 16.1 ms (−16%).
- The first run of a synchronous job on the eager rows: 0.0 against 2.1 ms; Leyyo's run writes
  its run records.
- RSS after a day on the unit row: 161 against 181 MB (−12%; from the busy run, not repeated).

**Equal, with the lower median on NestJS:** the first call to a lazy area, the sum of the first
calls on the lazy rows and most first runs of the lazy jobs.

**Fixed or equal since:** the first run of the reminders job through `scheduler.lazy` (12.4 against
15.0 ms on 2026-12-12, the ranges overlap).

### A heavy call in a worker

A rare heavy call (an xlsx export, a PDF) run in a worker per call: `@Isolated()` on Leyyo; on
NestJS, which has nothing of its own for it, a hand-written `worker_threads` worker and Piscina.

- **Equal in what it does.** The main thread's heap and module cache stay as they were on all
  three. The process holds 26 to 42 MB more after the first call (27 to 49 MB after five) and
  gives it back once idle: 10 to 30 s after the last call on Linux (glibc and musl, limits of
  512 MB and 1 GB), about 60 s on macOS. A reading one second after the call, taken first, said
  it does not come back; that was too early.
- **Equal in time:** every call pays for its worker (about 170 against 194 ms for the export, 81
  against 109 to 116 ms for the PDF; the ranges overlap).
- **Sixty seconds after the calls** Leyyo's process is lower than NestJS's workers on seven of
  eight Linux pairs (+3 to +11% RSS, 3 to 11 MB, part of it a start that is 2 to 3 MB lower) and
  equal on one; in the cgroup's `memory.current` on three of four glibc pairs and on no musl
  pair. Ten processes per row.
- **A simulated week never fell back** on either side: its compressed clock leaves the process no
  idle seconds. A week with idle pauses was not run.

### The code

Counted without blank lines and comments.

| What                                   | Leyyo                                                      | NestJS                                                                 |
| -------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| Five eager controllers                 | 90 lines                                                   | 60 lines                                                               |
| The same, lazy                         | 95 lines: one `@Lazy()` per controller                     | 85 lines: a module per area, two `import()` and a `load` per handler   |
| A weekly job, lazy                     | 12 lines                                                   | 14 lines                                                               |
| The same in a worker                   | 13 lines: `@Lazy() @Isolated()`                            | 35 lines by hand (a runner of 21 shared), 19 with Piscina              |
| A GraphQL field over 50 parents, 1 + 1 | a batch field: one method of 9 lines, 4 of them decorators | the DataLoader recipe: about 20 lines, a loader and its context wiring |

Leyyo's controllers are longer (more decorators per class: `@Fqn`, `@Public`, `@NoInput`,
`@Output`), so NestJS is shorter where nothing but the controller is counted; what is added for
lazy loading or a worker is shorter on Leyyo. Leyyo needs `leyyo extract` in its build, and
`keepNames` in an esbuild bundle (a renamed class no longer matches its FQN).

### Not measured

The highest throughput; validation speed against typia (common-65); a real serverless platform,
whose cold start adds the sandbox and the code download (nvl-75; one virtual CPU was measured in
`workspaces/first-minute`); `@nestjs/resilience`, `@nestjs/locks`, `@nestjs/workflows` and
`@nestjs/webhooks` against Leyyo's counterparts; code splitting and other bundlers; amd64 and a real
node; other machines. The numbers are one machine on one day.

The same results for readers are on the site: `/measured-vs-nestjs/`, `/measured-lazy-loading/`,
`/pros-and-cons/` and `/trade-offs/` (the choices Leyyo made on purpose: no modules, one
application per process, ESM and Node `>=24`, a build step, no request-reply over a broker,
accessor injection).

## Still being built

| Item                                                      | Where                                |
| --------------------------------------------------------- | ------------------------------------ |
| GraphQL: the Angular client                               | `docs/todo.md`, graphql-2            |
| Event sourcing                                            | `docs/todo.md`, common-15            |
| Checks compiled into one function (typia is faster today) | `docs/todo.md`, common-65            |
| `leyyo convert nest`, grown on real projects              | `docs/todo.md`, cli-32, cli-3        |
| The first minute of a serverless function, measured       | `docs/todo.md`, nvl-75               |
| Angular forms from the type records; Dart models          | `docs/todo.md`, common-66, common-67 |

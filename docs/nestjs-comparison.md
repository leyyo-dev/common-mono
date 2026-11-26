# Leyyo and NestJS

A technical comparison of Leyyo with NestJS 12 (12.5.1, the latest release on npm, checked
2026-11-19; 12.0 shipped on 2026-08-27, 12.1 with built-in cookies, CSRF protection and security
headers on 2026-09-23), from a developer's point of view (written 2026-11-14 against v11, brought
up to date 2026-11-18 after the type reflection work and the method decorators, migrations, sagas
and data protection of that day, and moved to NestJS 12 on 2026-11-19). The Nest side is Nest as
its release notes (`nestjs/nest` on GitHub), its official docs (docs.nestjs.com, the migration
guide among them) and its npm packages give it on that day. Documentation, website, ecosystem and
adoption are left out on purpose. Sources: the code of leyyo/core, leyyo/common-i18n,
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
- **Measured against measured:** speed, cold start and throughput are claims until the benchmark
  against Nest (`docs/todo.md`, common-78) runs; the text says so where it makes one.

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

| Topic                      | NestJS                                               | Leyyo                                                                                                                   |
| -------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Injection                  | Constructor parameters                               | `@Inject(X) accessor x!: X` or `inject()`                                                                               |
| Resolution                 | All at construction                                  | On the first read of the accessor (lazy); its key is checked when the container locks, so a missing one fails the start |
| Cycles                     | `forwardRef(() => X)` on both sides, fragile         | Work through lazy accessors; `lazyRef(() => X)` for an import cycle                                                     |
| Keys                       | Class, string or symbol; string tokens are common    | Class or typed `token<T>(fqn)`; a string key is a developer error                                                       |
| Scopes                     | `DEFAULT`, `REQUEST`, `TRANSIENT`                    | `singleton`, `transient`, `call`                                                                                        |
| Second instance of a class | Another provider with `useClass` / `useFactory`      | `fork(Base, fqn)`: a subclass with its own FQN and instance                                                             |
| Replacing a library class  | Override the provider in a module, if it is exported | `@Overridable` / `@Overrider`: the library marks members, the app subclasses, the container uses it everywhere          |
| Async factories            | Resolved one by one                                  | Resolved in parallel after their deps; factory cycles found before any runs                                             |
| Locking                    | None                                                 | `provide` closes at the `lock` stage; a unit loaded later may add new keys only                                         |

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
key; the container caches what it discovered after the lock, so a resolution takes about 50 ns), and only the call-scoped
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
  (`'leyyo.playbook.orders.Address[]'`); there is no `@Type` to forget.
- `@Dto({ extra: 'strip' | 'reject' })` decides what happens to unknown input fields.
- `@Output` is a whitelist on every handler, without a serializer to add: an undeclared field never
  leaves, and a return value that does not match it is a developer error.
- `@Pii` and `@Secret` mark personal data and secrets: masked in logs, and a value seen in such a
  field is masked also where it shows up bare.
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
and type aliases as shapes: `leyyo gen` records them in `types.json` with the signatures of the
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
- Rules said twice: `leyyo gen` and `leyyo fill` warn on a rule the field's format already covers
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
(`@Field('leyyo.playbook.orders.OrderStatus')`); cast accepts its values, its keys and `alt`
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
class without its type record because `leyyo gen` was not run) to `.TODO.md` in the application's
folder: the message, the params with their sensitive values, the stack and the causes. The file
is deleted at every start, is in `.gitignore`, and is never written on a server.

## 13. Internationalization

**Nest:** the first-party `@nestjs/i18n` (0.0.x, new in the 12 line) gives a translation service
over an `I18nLoader` (`load`, and an optional `watch(onChange)` for reloading texts while
running); the community package `nestjs-i18n` (10.x) is the established one, with resolvers for
HTTP, GraphQL and gRPC. Error texts by error class, enum texts, and carrying the language on to
the next service or a broker hop are the application's own work.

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
`methods` name it); a `circuit` on an `HttpClient` or a `@Remote` (`@leyyo/util-circuit`) opens on
network failures, timeouts, 502, 503 and 504, and the next requests fail at once with
`CircuitOpenError` (503) until trial requests pass; `@Version(2)` travels in the media type; `@EventStream` returns an async
iterable that reconnects with `Last-Event-ID`. The contract is optional: a service that nobody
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
`MongooseModule`, ...), each working differently. The official `@nestjs/outbox` (0.1.x, since
2026-09) adds a transactional outbox: the write adds its message to the caller's transaction
(`outbox.add(tx, message)`), a relay with leases, order per key, retries and a dead-letter table
publishes it, and an inbox drops redelivered messages; stores for PostgreSQL and MySQL.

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
  subscriptions over WebSocket (`@leyyo/graphql-ws`, graphql-transport-ws). Every service serves
  its own schema to front ends through the gateway, and services never call each other through
  GraphQL. A service may join an Apollo Federation 2 supergraph, opt-in (2026-11-19):
  `@leyyo/graphql-federation` adds `_service` and `_entities` (`graphqlFederation.enable()`), the
  `@key` from a reference resolver (`@GraphqlReference`, `id` by default) or `@GraphqlKey`, and the
  other directives (`@shareable`, `@external`, `@requires`, `@provides`, `@inaccessible`, `@tag`);
  reference resolvers run through the same pipeline and security as any resolver, one call per
  representation (no batching yet). `leyyo-build schema` writes the subgraph's SDL for
  `rover subgraph publish`, and a test composes subgraphs with `@apollo/composition`. The
  supergraph is run by an existing router (Apollo Router, Cosmo, Hive Gateway); Leyyo builds no
  router and no stitching.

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

## 20. Platform areas Nest leaves to the application

- **Method decorators** on `defineMethodInterceptor` (section 7), built 2026-11-18: `@Retryable`
  of `@leyyo/util-retry` (backoff, `Retry-After`, which errors retry), `@CircuitBreaker` of
  `@leyyo/util-circuit` (a count-based window like Resilience4j's, `CircuitOpenError` 503, also as
  the `circuit` option of an `HttpClient` and a `@Remote`), `@Transactional` of `@leyyo/sql`
  (Spring's propagations over an ambient transaction per connection that the calls inside join)
  and `@Cacheable` / `@CacheEvict` of `@leyyo/cache-aside` (keys from the arguments and from
  fields of the call's context such as the tenant, personal data in a key hashed, negative
  entries, one call of the method per key at a time, an eviction that an older read cannot undo).
  Nest has none of them built in; teams add `typeorm-transactional` or the transactional plugin of
  `nestjs-cls`, a retry or breaker library of their choice, and `cacheManager` by hand
  (`CacheInterceptor` caches whole HTTP answers only).
- **Sagas** (leyyo/flow-mono, `@leyyo/flow-saga`): orchestrated sagas whose steps are `@leyyo/cqrs`
  commands with compensating commands; a refused step (4xx) undoes the completed ones, last first,
  a runtime failure is tried again first; the run is an entity record written after every step
  with its revision, and its end event (`completed`, `compensated`, `failed`) goes to the entity
  outbox in the same transaction (the `events` option of entity-mono's `insert` and `update`); a
  pod that dies leaves the run with a lease that `SagaHost` of another pod takes over. Nest's
  `@nestjs/cqrs` sagas are RxJS streams in memory: no state, no compensation, nothing survives the
  process. Temporal is left out of the first driver on purpose (a cluster beside every
  application, no call context or DI in its workflow sandbox, state outside the service's
  database; flow-mono `docs/design.md` section 5.7); a Temporal driver is planned for processes that
  wait for days (flow-31).

- **Stereotypes and hooks:** every class has a role the tools read, and every area reports what it
  has (connections, endpoints, jobs) to a central registry through hooks (`docs/hooks.md`):
  metadata only, never in the way of the work.
- **The caller** (leyyo/caller-mono): language, user agent, IP behind trusted proxies with its
  country, the calling app and its minimum version, origin, signed cookies, sessions, CSRF and rate
  limits (HTTP, GraphQL, WebSocket, gRPC), as middleware. Nest 12.1 has cookies and CSRF of its
  own now (section 18); sessions, rate limits (`@nestjs/throttler`, a package of its own), the
  caller's IP, country and app version are still outside its core.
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

| Topic                           | NestJS 12                                                                              | Leyyo                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Node                            | 20.19+ or 22.12+ (the CLI's generators 22.22.3+, 24.15+ or 26+)                        | `>=24` (developed on 26), ESM only, `.ts` extensions in relative imports |
| Modules                         | Packages ESM; an application CommonJS (through `require(esm)`) or ESM, `nest new` asks | ESM only                                                                 |
| Build                           | `nest build` (tsc, SWC; Rspack for monorepos, webpack deprecated)                      | `tsc` + `leyyo-build manifest` (ts-morph)                                |
| Lint and tests of a new project | oxlint (Trilon's post: ESLint for CommonJS); Vitest (ESM) or Jest (CommonJS)           | ESLint with `@leyyo/cli-eslint`, Vitest                                  |
| Bun, Deno                       | Partly (bun as a package manager since 12.0)                                           | Node.js only                                                             |
| Bundling and minification       | `emitDecoratorMetadata` can break; a missing one is warned at startup since 12.4.1     | Metadata does not depend on source text; FQNs survive                    |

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
  driver packages to their servers (`@leyyo/sql-postgres` -> `my-postgres`); it pulls, runs or starts each
  container from its catalog (never stopping or removing one), fills the missing variables of
  `.env`, starts the Aspire Dashboard and runs the service in watch mode with OTLP pointed at it,
  so the traces show up at once; a port clash stops it before anything runs. The Nest CLI starts
  the application only; teams keep a `docker-compose.yml` per repository, and traces need either
  NestJS Observe (`nest new --observe`, hosted, with an account) or a viewer set up by hand.
  Several services together are still to come (leyyo/cli-mono todo [22]).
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
  library), the swagger plugin, nestjs-cls, nestjs-i18n (or the young `@nestjs/i18n`), terminus, CASL, modules with
  `forwardRef`, and the glue between them, each with its own model; since 12.1 cookies, CSRF and
  security headers are no longer on this list. Leyyo has these in one model, so the second month is shorter than the
  first day suggests.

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
- **Performance:** neither side has a benchmark ([78]). Lazy units and no `reflect-metadata`
  should help Leyyo's cold start on paper; it is not measured yet. Measured inside Leyyo only: a
  DI resolution after the lock takes about 50 ns, a handler call through the pipeline about 3 µs
  without middleware, `parseInput` of a DTO with 7 fields and a list of 5 items about 28 µs
  (about class-validator's).

## In short

Leyyo takes into its core what Nest adds later or not at all (async context, typed contracts,
transport-neutral middleware, call scope, the error model, OpenTelemetry tracing, a test kit that
runs handlers and contracts without a server, data source abstraction) and runs it all through one
pipeline. Nest 12 narrowed the gap on its own terms: ESM packages, Standard Schema validation,
an official hosted observability SDK, since 12.1 cookies, CSRF and security headers, and official
packages for an outbox, i18n and bare `node:http`, with readiness that fails at shutdown in
terminus. Its type system knows what TypeScript erases at runtime:
generics, enums and literals by FQN, with typed reflection over every decorator and texts in the
caller's language for errors and values. Its decorators are a platform of their own (targets,
inheritance, conflicts, aliases, parametric rules), and its field rules one pipeline that covers
input, output and logs. Its API documents (OpenAPI and AsyncAPI) come from that same metadata,
and a service can be run from a central application (hub, config, texts). Retries, circuit
breakers, transactions and caching are decorators on any service method, and sagas, migrations
and a data protection key ring are packages of the platform, not the application's own work. Its interfaces and
type aliases are DTOs at runtime, with their rules written on the type. By design, more mistakes
fail at startup than in Nest; whether Leyyo is ahead in correctness and speed in practice is a
claim until its audit items are closed (section 26) and [78] runs.

Nest makes small things short: constructor injection, fewer concepts, and since 12.0 a zod schema
on `@Body`.

## Would a developer choose Leyyo?

An estimate, not a measurement: for a new project, once Leyyo is released, on the technical
differences above only (documentation, community and familiarity left out).

| Profile (new project)                                              | Likelihood | Why                                                                                                                                                                                                              |
| ------------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A microservice platform of services that call each other, events   | High       | The native contract (controller and client from one source), errors revived by class, AsyncAPI, the same middleware on every transport, call scope, sagas with compensation and the outbox, circuits on clients  |
| Enterprise needs: security, PII, several languages, several stores | High       | Token checks, record and field access, PII masking, a data protection key ring with `@Encrypted` fields, built-in i18n, the `dsr` pattern, migrations with locks, `@Transactional`; months of groundwork in Nest |
| Serverless                                                         | High       | The same pipeline on Lambda, Azure and GCP; no module graph at cold start, lazy units                                                                                                                            |
| A company that runs its services centrally                         | High       | The hub, the config server and the text server clients are ready; Nest has no counterpart                                                                                                                        |
| A small team with one CRUD API                                     | Medium     | One class in Leyyo too, about as long as Nest, and Nest 12 with a zod schema on `@Body` is shorter still; Leyyo's strengths matter little here, and a team that knows Nest stays with what it knows              |
| A GraphQL API for front ends                                       | High       | Resolvers on the same pipeline, batch fields, `@defer`/`@stream`, limits, subscriptions over WebSocket; Nest needs DataLoader and complexity plugins                                                             |
| A team that needs Apollo Federation                                | Medium     | An opt-in subgraph since 2026-11-19 (`@leyyo/graphql-federation`, the SDL file from `leyyo-build schema`); young next to Nest's Apollo driver, no batching of `_entities` yet, and the router is an existing one |
| Bun, Deno, CommonJS or an older Node                               | Low        | Outside Leyyo's target                                                                                                                                                                                           |
| A team that wants the framework's own hosted APM and deploy        | Low        | NestJS Observe and `nest deploy` (Mau) come from Nest's authors; Leyyo leaves tracing to OpenTelemetry and the backend, and deploys to Kubernetes or the function platforms                                      |

What draws a developer to Leyyo: starting a new project on the standard TC39 decorators instead
of the experimental ones Nest 12 still runs on; the runtime knowledge TypeScript erases
(generics, enums and literals, reflection); mistakes caught at startup with errors that guide; the
test kit (handlers and the contract without a server, memory drivers, factories); and familiar names (`@Controller`, `@Get`, `@Injectable`) that ease a move from Nest.

What holds one back, technically: the number of concepts (most stay out of sight in daily code;
`leyyo generate` and the guiding errors soften the first contact), Nest's slightly shorter
constructor injection and `@Body() dto` (or `@Body({ schema })`), and one application per process: no two services in one
process for an end-to-end test and no `test.concurrent` over the core's singletons (section 19).

Technically, Leyyo has strong reasons to be chosen for new projects, most of all for
microservices, serverless and enterprise needs; in most categories the comparison goes against
Nest, which leads only in small things (slightly shorter code for a plain CRUD, error ids that
survive a rename), in several applications per test process, in a mature GraphQL federation
(Leyyo's subgraph is new since 2026-11-19), and for teams that want its own hosted APM. Nest 12
moved several rows less than its headlines suggest: Standard Schema removes the `@Type` pitfall
and the double declaration of rules (once its pipe is registered), 12.1 closes the cookie, CSRF and
header gap, and `@nestjs/outbox`, `@nestjs/i18n` and terminus 12.2 close part of the
outbox, i18n and shutdown gaps, but the
decorators, the module graph, request scope, the untyped calls between services and the error
model (one free `errorCode` string added) are those of v11.
The choice in practice turns on what this table leaves out: that people already know Nest, and its
documentation. That is Phase 6 of `docs/todo.md` (documentation, examples, getting started); with
the technical side in place, it is the work that raises the likelihood most.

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
- `forwardRef(() => X)` on both sides of a cycle, sensitive to the order of imports.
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

- [73] the probe of `connections` runs unbound.
- leyyo/server-mono [30]: a redirect with characters above U+00FF answers 500; leyyo/scheduler-mono
  [14]: overlapping polls of the run feed.
- `leyyo gen` does not record a parent interface with type arguments yet.

Nest's items are design pitfalls every team meets and works around; Leyyo's are defects found by
its own audits, each with a fix planned (the process-ending family, todo [111], and the ten driver
defects of the targeted audit, todo [72], were fixed on 2026-11-18, and the `Symbol.metadata`
polyfill is guarded since that day, todo [113]). Leyyo is young: an audit finds what years of
use have found in Nest, and more may come.

## Still being built

| Item                                                      | Where                                |
| --------------------------------------------------------- | ------------------------------------ |
| Catalogs (units) generated from the manifest              | `docs/todo.md`, cli-1                |
| GraphQL: the Angular client                               | `docs/todo.md`, graphql-2            |
| Event sourcing                                            | `docs/todo.md`, common-15            |
| A Temporal driver for sagas that wait for days            | `docs/todo.md`, saga-5               |
| Master keys of the key ring in a KMS                      | `docs/todo.md`, protect-1            |
| `leyyo dev` for several services together                 | `docs/todo.md`, cli-22               |
| Checks compiled into one function (typia is faster today) | `docs/todo.md`, common-65            |
| `leyyo convert nest` (a ts-morph codemod)                 | `docs/todo.md`, cli-32               |
| Benchmarks against Nest                                   | `docs/todo.md`, common-78            |
| Angular forms from the type records; Dart models          | `docs/todo.md`, common-66, common-67 |

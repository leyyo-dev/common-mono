# Use cases

The reasons behind features, written down when they were decided, so the examples, the tutorials
and the getting-started guide (Phase 6 of `todo.md`) can tell the story behind each API. One
section per feature: the situation, what Leyyo offers, and why it is shaped this way.

This file holds the core (`@leyyo/core`, `@leyyo/common-http`, `@leyyo/common-i18n`). Every other
repository keeps its own `docs/use-cases.md`: app, broker, bucket, cache, caller, cli, columnar,
cqrs, doc, document, entity, graphdb, graphql, grpc, http, i18n, legacy, llm, log, mqtt, newsql,
orm, outbox, playbook, pubsub, queue, rule, scanner, scheduler, search, security, server, sql,
template, test, text, timeseries, util, vector, websocket and widecolumn (each `leyyo/<name>-mono`).

## Company-wide config values in code: `config.preset` (2026-11-17)

**Situation.** Some companies give a few settings the same value in every project: the header
their gateway writes, the address range of their proxies, a time zone. Normally each one is an
environment variable, so every project and every deployment has to repeat it, and a forgotten one
breaks only that project.

**What Leyyo offers.** The company writes a small library of its own that calls `config.preset`
once, and every project installs it:

```ts
// @velo/leyyo-defaults
import { config } from '@leyyo/core';

config.preset({ CALLER_GATEWAY_HEADER: 'X-Caller-Info' });
config.preset({ CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24' }, { isFixed: true });
```

**Why it is shaped this way.**

- The values are written as the environment would give them (`'20'`, `'on'`,
  `'10.0.12.0/24;loopback'`) and checked the same way, so a preset is exactly "the static value of
  this env variable", nothing new to learn. A wrong value fails the load; a key that no field reads
  is a warning (a typo).
- By default a preset stands under the environment and the files: it is the company's default,
  and one deployment can still change it. With `isFixed` it stands over them, for values a
  deployment must not change; only a config package (a config server) wins over a fixed preset.
- `config` is one engine per process and every key belongs to exactly one section (a second
  section with the same prefix or key is refused), so a preset key names one field whichever
  package calls it; there is no question of which schema the value belongs to.
- The name: the user asked for something like `enrichConfig`; it became `preset` because the core
  already has `enricher` as a kind of middleware (it writes into the context of a call), and
  "the company's presets" says what the values are.

**common-u157** common-t361, common-t362, common-t363

**common-e1196** common-t346

**common-d1197** common-t364

## A gateway that sends the caller under another header (2026-11-17)

**Situation.** `@leyyo/caller-gateway` reads the caller that the gateway resolved from the
`Caller` header. A company using another gateway may send it as `X-Caller-Info`, in another
shape.

**What Leyyo offers.** The header name is a setting: `CALLER_GATEWAY_HEADER` in the environment,
`callerGateway.settings.configure({ header: 'X-Caller-Info' })` in code, or a company-wide
`config.preset` (above). `callerGateway.useFormat(...)` reads a payload of another shape.

**Why.** The application never takes the caller from a header a client could set: only the
configured gateway header is read, and only from trusted proxies. Renaming the header changes
where the gateway's value is read, not who may write it.

**common-u158** caller-t101, caller-t102, caller-t103, caller-t112

**common-e1198** caller-t109, caller-t113

**common-d1199** caller-t104, caller-t115

## Formats instead of the built-ins `text` and `integer` (2026-11-15, done 2026-11-17)

**Situation.** `@Field('text')` and `@Field('integer')` were built-in names of the core. They took
no options, could not be written as TypeScript types, and `text` read like the DOM's `Text`.

**What Leyyo offers.** The formats `leyyo.core.PlainText` and `leyyo.core.Integer`, written in
TypeScript as `PlainText<{ max: 200 }>` and `Integer<{ min: 18 }>` (`@leyyo/rule-types`), with
their options checked. `leyyo codemod formats` rewrote every repository. A range open on one side
reads as one: "Must be an integer of at least 18", "of at most 9" (texts `Integer#at-least`,
`Integer#at-most`, by the `$variant` the check returns), never "from 18 to any" (2026-11-21).

**Why.** The type is written once, in TypeScript, and the same name works in `@Field`, in
`types.json` and in the front end's types; the full reasoning (naming, clashes with globals, safe
integers) is in `type-reflection.md`.

**common-u159** common-t918, common-t774, common-t775, cli-t278

## Standard decorators, no `reflect-metadata`

**Situation.** A team bundles its service with esbuild for a serverless function, or builds it
with SWC for speed. Dependency injection and DTO metadata rest on the compiler writing parameter
types into `reflect-metadata`, and that step is the first to break.

**In NestJS.** Nest runs on TypeScript's experimental decorators with `emitDecoratorMetadata`.
esbuild does not emit that metadata and SWC needs Nest's own builder setup; a dependency imported
with `import type` or typed as an interface is `Object` at runtime, which ends in "Nest can't
resolve dependencies of X (?)". The model is not the language standard, and Nest will have to
leave it one day.

**What Leyyo offers.** Leyyo is built on the standard TC39 decorators, with only the
`Symbol.metadata` polyfill (`@leyyo/core` imports it first). Metadata lives in the registry, never
in the emitted source, and types come from Leyyo's own type system and build step, not from the
compiler's metadata.

```ts
@Injectable()
export class OrderService {
  @Inject(OrderRepo)
  accessor repo!: OrderRepo;
}
```

**What it brings.**

- Bundling, minifying and SWC change nothing: FQNs and metadata do not depend on source text.
- No "can't resolve dependencies" from a type the compiler erased; the key is written once.
- New projects start on the decorators the language keeps.

**Why it is shaped this way.** TC39 decorators have no parameter decorators and no runtime types,
so injection uses `accessor` fields and types are named (`@Field(...)`, FQNs) or filled by
`leyyo fill` and `leyyo extract`. It is also why Leyyo targets new projects: an existing Nest code
base cannot move to TC39 decorators piece by piece.

**common-u160** common-t426, common-t436, common-t437

**common-d1200** common-t987, common-t988, common-t430

## Decorators that check where they are put

**Situation.** A team writes its own decorators: an audit marker, a field rule, a security check.
Over time someone puts one on the wrong member, twice, or next to a decorator that contradicts it,
and nothing says so until production behaves oddly.

**In NestJS.** `SetMetadata`, `applyDecorators` and `createParamDecorator` write a key and nothing
more. Nothing checks the target, repeats, inheritance or conflicts; `Reflector` reads untyped
string keys. Contradicting decorators are silently ignored.

**What Leyyo offers.** Every decorator is a definition in the registry, with its targets,
`once` or `multiple`, inheritance, a category, tags, the contexts it runs in and its conflicts.
Misuse fails as the class is defined or at the latest before the application reaches `running`.

```ts
const hiddenDef = registry.define({
  fqn: 'velo.Hidden',
  targets: ['field'],
  repeat: 'once',
  inherit: 'inherit',
});
hiddenDef.conflicts(Expose, 'velo.Visible');
export const Hidden = hiddenDef.factory(() => hiddenDef.decorate());
```

**What it brings.**

- A mistake fails at startup with a guiding developer error, never as a silent no-op.
- Queries over every decorator (`registry.definitions(filter)`, `decoratorsOf`, `classesBy`,
  `membersBy`, `conflictsOf`) instead of string keys; they take the decorator as it is written
  (`classesBy(Audited)`) or its definition, and any other value is a developer error, never an
  empty answer (2026-11-20).
- A product can rename or narrow a library decorator with `def.alias(...)` (an alias can only
  narrow targets and contexts), drop inherited decorators with `ClearProto({ tags })` (the
  validators carry the tag `validator`, the pipes `pipe`: `@ClearProto({ tags: ['validator'] })`
  keeps the fields and their types and drops every check) or `@IgnoreRules(...)`, and close a
  class to later assignment with `ClosedForAssign`.
- The registry locks with the lifecycle: a decorator applied after the start is a
  `LateSetupError`.

**common-u161** common-t955, common-t957, common-t960, common-t965, common-t981, common-t1019

**common-e1201** common-t961, common-t964, common-t966

**common-d1202** common-t956, common-t1017, common-t1021

## Parametric base classes and decorator presets

**Situation.** Ten controllers share the same five CRUD routes, or ten DTOs repeat the same three
decorators on a field. TC39 decorators cannot be copied from one class onto another, so reuse needs
a base class that takes parameters.

**In NestJS.** Nest has the `mixin()` helper, and CRUD generators such as `@nestjsx/crud`, which is
no longer maintained. A generic controller loses its route decorators in subclasses or needs
hand-written factories. `applyDecorators` is the counterpart of `Preset` and works as well.

**What Leyyo offers.** `defineRule` makes a parametric base class whose decorators (routes,
fields, injections) every subclass inherits; `rules(...)` stacks several, each built on the ones
before it; `Preset` is several decorators as one.

```ts
export const Crud = defineRule('velo.Crud', (o: CrudOptions, Base) => {
  class CrudApi extends Base {
    @Get()
    list(): Promise<OrderDto[]> { ... }
  }
  return CrudApi;
});

class OrderController extends rules(Crud({ entity: OrderDto }), Audit()) {}

const Title = Preset(Field('leyyo.core.PlainText'), PlainText({ max: 200 }));
```

**What it brings.**

- Shared behavior is written once and stays declarative; `rulesOf(cls)` lists what a class is
  built on.
- Mixins are real classes, so `super`, `this` and inherited decorators work as usual.
- `leyyo fill` fills the `@Field()`s of a rule's class too, with its type parameters resolved.

**Why it is shaped this way.** A rule is code, not an options object: the legacy rule hub that
built classes from options was not ported, and ready-made rules such as a CRUD controller belong to
the packages of their decorators.

**common-u162** common-t997, common-t998, common-t999, common-t1001, common-t1002, common-t1003

**common-e1203** common-t1004, common-t1005

**common-d1204** common-t1000

## Names and roles every tool can read: FQNs and stereotypes

**Situation.** A tool wants to list every error class of a service, a code generator wants to know
which classes are controllers, and an error that comes back from another service must find its
class by name. Class names are not enough: two packages may both have an `OrderDto`, and minifiers
rename classes.

**In NestJS.** There is no stable name per class beyond `constructor.name`, and no notion of a
class's role besides the decorators the developer happens to read through `Reflector` and
`DiscoveryService`.

**What Leyyo offers.** Every class, type, error and decorator can have a fully qualified name
(`@Fqn(scope)`, `defineNamespace('velo.orders')`), and `stereotypes` records the role each class
plays, given by its decorator, never by the developer.

```ts
stereotypes.of(OrderService); // { kind: 'service', name: 'velo.OrderService', ... }
stereotypes.list('error'); // every error class with an FQN
stereotypes.report(); // { service: 4, error: 12, 'dto:partial': 2 }
```

**What it brings.**

- An FQN survives bundling and minifying and is unique across packages.
- `leyyo generate`, `leyyo doctor`, the listings and the text checks read the roles, so the
  structure of the code is machine-readable.
- One target has one role; a second role that is not settled (`config` over `dto`) is a developer
  error at once.

**common-u163** common-t945, common-t947, common-t982, common-t1025, common-t1030, common-t1032

**common-e1205** common-t946, common-t1026

**common-d1206** common-t948, common-t949

## One copy of each package per process

**Situation.** A dependency pulls in a second copy of the framework (a version range that differs,
a linked package in development). Decorators register in one copy's registry and the application
reads the other's.

**In NestJS.** Two copies of `@nestjs/core` break silently: providers are not found, guards do not
run, and the error points elsewhere.

**What Leyyo offers.** Every Leyyo package registers itself once, first thing when it loads; a
second copy fails at once with `leyyo.core.package.duplicate`, also for the same version.

```ts
// src/leyyo/guard.ts of a package, the first import of its index.ts
packageGuard.register('@leyyo/entity', import.meta.url);
```

**What it brings.**

- A duplicate copy is found at the first import, with the package's name, not after hours of
  debugging.
- The same registration tells the core where the package's `assets` are (texts, settings), also from
  `src/leyyo/`: the folder above it is the package's.
- `guardSuite` of `@leyyo/test` gives every package the same two tests for it.

**common-u164** common-t876, common-t877, common-t879, common-t1171, common-t1180

**common-e1207** common-t974, common-t878

## Type expressions checked at every level

**Situation.** An endpoint takes `Record<Language, Email[]>`: every key one of the supported
languages, every value a list of emails. A query string says `active=false`, and the value must
become `false`, not `true`.

**In NestJS.** class-validator handles nested maps and records poorly (`@ValidateNested` and
`@Type` are needed on every level, and forgetting one skips validation silently). The implicit
conversion of `ValidationPipe({ transform: true })` turns the string `'false'` into `true`.
typia checks such types as well, compiled ahead of time.

**What Leyyo offers.** A field's type is a type expression the core parses (TypeScript precedence,
built-ins, DTOs and enums by FQN) and walks in one pass: cast, check and validators, each problem
reported with its path. Cast is lenient by default (numeric texts, boolean words) and exact with
`strict`; a boolean is read only from fixed word lists (`TRUE_WORDS`, `FALSE_WORDS`), never guessed.
An expression that does not parse (`'List<leyyo.core.Integer<{ min: 18 }>>'`, whose format options
stand inside another type instead of on the whole one) is a developer error as
the class is defined, never a `400` that every caller gets; its names are resolved at the first
use, so a type defined later still works.

```ts
class ContactsDto {
  @Field('Record<velo.Language, Array<leyyo.core.Email>>')
  emails!: Record<string, string[]>;
}

cast('false', 'boolean'); // false
cast('maybe', 'boolean'); // a TypeCheckError, never true
```

**What it brings.**

- No `@Type` or `@ValidateNested` to forget; nested levels are checked because the type says so.
- One `ValidationError` holds every problem with its path (`$.emails.tr[2]`).
- The same expression feeds OpenAPI (`propertyNames`, `additionalProperties`) and the remote client.

**common-u165** common-t1091, common-t1092, common-t1098, common-t1106, common-t1112, common-t1115

**common-e1208** common-t1097, common-t1099

**common-d1209** common-t478

## Generic DTOs from input to OpenAPI

**Situation.** Every list endpoint answers `Page<OrderDto>`, `Page<CustomerDto>`, ... The items must
be checked, cast and documented as what they are.

**In NestJS.** TypeScript erases generics and `emitDecoratorMetadata` sees `Page<OrderDto>` as
`Page`. `ValidationPipe` cannot check the items of a generic wrapper, and a generic answer in
Swagger needs `@ApiExtraModels`, `getSchemaPath` and `allOf` written by hand for every use.

**What Leyyo offers.** A DTO declares its type parameters, a subclass may fix some, and a use names
its arguments; cast, validation, `@Output`, OpenAPI and the remote client read the same arguments.

```ts
@Dto({ params: ['T'] })
export class Page<T> {
  @Field('T[]')
  items: T[] = [];
  @Field('leyyo.core.Integer')
  total = 0;
}

@Output(generic(Page, OrderDto)) // or the expression 'velo.Page<velo.OrderDto>'
```

**What it brings.**

- `Page<OrderDto>` is checked item by item in both directions.
- Mapped types (`PartialType`, `PickType`, ...) keep the parameters still open in their bases.
- No per-use Swagger boilerplate.

**common-u166** common-t472, common-t473, common-t474, common-t475, doc-t46

**common-e1210** common-t476

## Enums and literals known by name

**Situation.** An order status is a literal union `'new' | 'paid' | 'shipped'`. The API must
accept it, OpenAPI must list it, and a front end or an error must show each value in the caller's
language.

**In NestJS.** An enum is checked with `@IsEnum` and documented with `enum` and `enumName` of
`@ApiProperty`; a literal union does not exist at runtime, so its values are written again with
`@IsIn([...])`. Neither has a name the system knows or a text per value.

**What Leyyo offers.** `defineEnum` and `defineLiteral` register a type with an FQN; a field names
it like any type, without importing it. Cast accepts its values, case-insensitive, and the `alt`
spellings.

```ts
// leyyo-define:literal
const ITEMS = ['new', 'paid', 'shipped'] as const;
export type OrderStatus = (typeof ITEMS)[number];
export const OrderStatusItems: readonly [OrderStatus, ...OrderStatus[]] = ITEMS;
defineLiteral(OrderStatusItems, 'velo.orders.OrderStatus');

class OrderDto {
  @Field('velo.orders.OrderStatus')
  status!: OrderStatus;
}
```

**What it brings.**

- The list of values is written once; validation, OpenAPI and the remote client take it from there.
- Each value has a text in the language files under the literal's FQN, so it can be shown in the
  caller's language.
- No import is needed to name the type, so no import cycles between DTO files.

**common-u167** common-t1110, common-t1111, common-t1077, common-t1078, doc-t39

**common-e1211** common-t1120

**common-d1212** common-t1114

## Interfaces and type aliases as DTOs (2026-11-15)

**Situation.** A monorepo keeps its DTOs in a `-types` package that the Angular front end already
imports. The team wants one interface for what the front end sends and what the backend checks,
not a class on the server and an interface on the client that drift apart.

**In NestJS.** Nest's own path needs a class for every DTO (class-validator and
class-transformer read decorators on classes). nestia's `@TypedBody` with typia accepts interfaces
and is mature and fast; it ties the project to its transformer setup.

**What Leyyo offers.** A plain interface or type alias is a shape. `leyyo extract` records the shapes
of a package and the signature of every handler in `types.json` by FQN; a handler without
`@Input` / `@Output` reads its types from there at its first call, and so do the routes of
`routesOf` (`@leyyo/common-http`), so the OpenAPI document and the `@Remote` client see them too. A class can opt in with
`@Infer()` and drop its `@Field`s. What a type cannot say (a function, views, groups) goes into a
typed companion, `defineShape<T>`.

```ts
// in orders-types, shared with the front end
export interface CreateOrderDto {
  name: PlainText<{ max: 200 }>;
  age?: Integer<{ min: 18 }>;
  lines: OrderLine[];
}

class OrderController {
  @Post('/orders')
  create(input: CreateOrderDto): Promise<Order> { ... }
}

defineShape<CreateOrderDto>('velo.orders.CreateOrderDto', {
  name: [ValidateIf((i) => i.lines.length > 0)],
});
```

**What it brings.**

- One declaration for the front end and the backend; values stay plain objects as they come from
  JSON.
- The type is written once, in TypeScript, so it cannot drift from a `@Field`.
- Utility types (`Partial`, `Pick`, `Omit`, `Required`, `NonNullable`, `A & B`) work over DTOs by
  FQN, and unions are read by their discriminant.
- Records are data keyed by FQN: no import cycles and nothing read at startup.
- A condition (`ValidateIf`) reads the object as the handler gets it, cast and piped, typed as
  `T`: a caller cannot send `' company '` or `"true"` to skip a check, and undeclared or
  server-set input never steers it (2026-12-02).
- A partial type (`Partial<...>`, `PartialType`) fills no missing field, neither from a field
  initializer nor from a default pipe (the `default` of a format), so a PATCH never writes a
  default over a stored value (2026-12-02).
- A type made from a DTO (`Partial<...>`, `PickType`, an interface that extends the class) keeps the
  decorators of the properties it has, those of other packages too (`@CanView`, `@Owner`,
  `@Description`), as a subclass does; those of the class itself (`@Entity`) stay behind (2026-12-25).
- An answer is cast to its type, not reshaped or checked by the formats in it: a stored row that
  breaks a rule of today does not turn the whole list into a 500, and a cast that breaks a format
  lists the rule with its path (2026-12-02).

**Why it is shaped this way.** The records are read lazily, once per package, so a large type tree
costs nothing until a handler uses it. An application merges only the records it reaches into one
file, so bundles need no special case. A union without a discriminant implies no rule and gets a
warning: trying every member would cost a check per member on every call.

**Types-only packages (2026-11-17).** A package that holds only types and never registers (a
`-types` package) is found from the package that refers to it, through the `packages` map of its
record. `leyyo extract` writes the installed version of each referred package, and another major
version at runtime is a warning.

**common-u168** common-t653, common-t737, common-t747, common-t748, common-t756, common-t757, common-t1169

**common-e1213** common-t741, common-t743, common-t778

**common-e1621** common-t1599, common-t1600, common-t1601, common-t1602, common-t1603

**common-e1620** common-t1604, common-t1605, common-t1606

**common-d1214** common-t753, common-t758, common-t779

**A project's own rules on interfaces (2026-11-27, todo rule-210).** A project's own tags
(`foobar.TaxRule<{ max: 20 }>`, made with `RuleTag` of `@leyyo/rule-types`) are rules of a field
like Leyyo's; one an interface extends (`foobar.SameCurrency`) is a rule of the whole DTO, and
`defineShape<T>(fqn, fields, [SameCurrency()])` adds class rules to a shape. A tag whose FQN no
loaded module defines stops the start, naming the field and the FQN, when its record was read by
then; a field-only validator extended as a class rule is a developer error at the first use.

**common-e1452** common-t1445, common-t1448

**common-d1451** common-t1446, common-t1447

## Unions picked by a field or a key (2026-11-18)

**Situation.** A vehicle is a `Car`, a `Bus` or a `Van`, each with its own fields. The API takes
any of them and must check each by its own rules, and the documents must say which is which.

**In NestJS.** class-transformer's `@Type(() => Base, { discriminator })` picks a class for
transforming; class-validator checks only the class it gets, and Swagger needs `oneOf` and
`discriminator` written again by hand. Libraries like zod try members until one fits.

**What Leyyo offers.** A union of object types picks its member by a field or by a key, never by
trying each member, then walks the value as that member (its fields, validators and pipes):

```ts
variants.define('kind', VehicleKind, { bus: Bus, van: Van }); // by a field, also one on the wire only
variants.defineKeys({ passengers: Bus, capacity: Van });     // by a key only the type has

@Field('velo.Car | velo.Truck')
@Discriminator('type', { cr: Car, tr: Truck })
vehicle!: Car | Truck;
```

Without a common field, each member's required field no other member has tells it.
`Discriminated<>` and `DiscriminatedKeys<>` of `@leyyo/rule-types` write the same on the type;
`leyyo extract` records it and checks every union at build time.

**What it brings.**

- One check per value, whatever the number of members.
- A value that fits no member or more than one is a validation error at its path; declarations
  that differ, or a member another member holds (`string | Email`), are a developer error at the
  start.
- The same rule reaches OpenAPI (`oneOf` with `discriminator` and `mapping`, leyyo/doc-mono) and
  GraphQL unions in answers (leyyo/graphql-mono).

**common-u169** common-t772, common-t1130, common-t1131, common-t1136, common-t1139, doc-t80, graphql-t124

**common-e1215** common-t1137, common-t1144, common-t1145

**common-d1216** common-t1143, common-t1125, common-t1126

## Rules written on the type: format types and tags (2026-11-15)

**Situation.** A field is an IBAN, a name of at most 200 characters, an age of at least 18. In a
class each needs a type decorator, a validator, a pipe and an `@ApiProperty` saying the same thing
again.

**In NestJS.** A team writes `@IsString() @MaxLength(200) @ApiProperty({ maxLength: 200 })`, three
places for one rule. typia's tags (`string & tags.MaxLength<200>`) say it once and are mature;
Leyyo's version adds the canonical pipe, FQNs and texts.

**What Leyyo offers.** Format types with options (`PlainText<{ max: 200 }>`,
`Integer<{ min: 18 }>`, `Iban<{ countries: ['TR'] }>` of `@leyyo/rule-types`) carry the FQN of
their validator; the core resolves that FQN as a type, with the validator and its canonical pipe
implied. Rules are tags joined with `&` (`string & leyyo.MaxLength<200>`). In code, `defineFormat`
makes values of a format (`iban.parse(x)`, `iban.of('TR33...')`).

```ts
interface CreateUserDto {
  name: PlainText<{ max: 200 }>;
  age: Integer<{ min: 18; max: 120 }>;
  labels: string[] & leyyo.MinItems<1> & leyyo.Unique;
}
```

**What it brings.**

- One declaration feeds the cast, the pipe, the validator, OpenAPI (`format`, `maxLength`) and
  the catalog.
- A branded format (`Iban`, `Email`) cannot receive an unchecked `string` at compile time.
- `leyyo fill` and `leyyo extract` warn about a validator the type already implies.

**Why it is shaped this way.** Only formats with a canonical form are branded; a constraint such as
`PlainText` is not, so a plain value stays assignable. Names never clash with globals of
JavaScript or the DOM (`WebUrl`, not `Url`; `IsoDate`, never `Date`), and the tags live under the
`leyyo` namespace so `Min`, `Max` or `Trim` collide with nothing.

**common-u170** common-t615, common-t617, common-t739, common-t746, rule-t129, rule-t134, doc-t93

**common-e1217** common-t740, rule-t125, rule-t133

**common-d1218** common-t616, cli-t303

## A format says what its values are: the primitive and the wire form (2026-11-19)

**Situation.** A rental bike of Velo comes back at a time, and a branch's ledger counts past
2⁵³. A team writes a `ReturnTime` format and names it as a field's type; the value should be a
`Date` in code, an ISO 8601 text in JSON, a `date-time` in OpenAPI and a `DateTime` in GraphQL.
The ledger number should be a `bigint` in code and a text everywhere JSON carries it.

**In NestJS.** The type of a value lives in three places that do not know each other:
`@Type(() => Date)` of class-transformer for the cast, `@ApiProperty({ type: String, format:
'date-time' })` for OpenAPI, and `@Field(() => GraphQLISODateTime)` for GraphQL. A `bigint` in an
answer makes `JSON.stringify` throw until someone patches `BigInt.prototype.toJSON`.

**What Leyyo offers.** Every validator that can be a format type names its `primitive`
(`'date'`, `'bigint'`, ...); there is no default, so a format without one is a developer error
when it is defined. The cast, answers, OpenAPI and AsyncAPI, GraphQL and the remote client read
the wire form from it: a `date` an ISO 8601 text, a `bigint` a decimal text. A format may name its
own GraphQL scalar (`Email`, with `@specifiedBy`).

```ts
const IsReturnTime = defineValidator({
  fqn: 'velo.rental.IsReturnTime',
  primitive: 'date',
  message: 'Must be a return time',
  check: (value) => (value instanceof Date ? undefined : {}),
});
```

**What it brings.**

- One declaration gives the JavaScript type and the wire form in every reader; none of them
  guesses `string`.
- A `bigint` never breaks an answer or a request body.
- A format with a scalar of its own shows as that scalar in GraphQL, with the URL of its
  specification.

**Why it is shaped this way.** A default of `string` let a date format stay a text that is never
cast, silently; a missing primitive is a mistake a developer fixes once, so it fails at once.

**common-u171** common-t620, common-t622, common-t624, graphql-t127, graphql-t79

**common-e1219** graphql-t126

**common-d1220** common-t621, common-t623, graphql-t128

## Input that cannot hurt the service: unknown fields and size limits (2026-11-15)

**Situation.** A client sends fields the DTO does not declare: a typo, a newer client, or an
attacker adding `isAdmin: true`. Another sends a body with a million array items or nested 500
levels deep.

**In NestJS.** `ValidationPipe({ whitelist, forbidNonWhitelisted })` strips or rejects unknown
fields, as well as Leyyo does, but strips them without a word. Only the body size is limited; a
small body can still hold a huge array or a deep object.

**What Leyyo offers.** Three modes per DTO: by default unknown fields are dropped and their keys
(never their values) logged at `warn` at most once a minute per DTO; `@AllowExtraProperties()`
keeps them for pass-through data; `@Strict()` refuses them (on input only: the same DTO as an
answer drops them, so a new column of a row never breaks it). `InputConfig` limits items per
collection, keys per object and depth for every input.

```ts
@Strict()
export class CreateUserDto { ... }
```

```text
INPUT_EXTRA=strip        # strip, allow or reject when a DTO says nothing
INPUT_MAX_ITEMS=10000    # per array, list, set, map or record
INPUT_MAX_KEYS=1000      # per input object
INPUT_MAX_DEPTH=64
INPUT_MAX_ISSUES=100     # problems collected before the walk stops
```

**What it brings.**

- A client that sends a field the server ignores is noticed in the logs, not after a support call.
- Mass assignment is closed by default; keeping extras is a visible decision.
- A small body cannot tie up a service by its shape.

**Why it is shaped this way.** The warning is limited by time per DTO, never by remembering the key
sets seen: a client sending new keys on every call would grow such a set without end.

**common-u172** common-t885, common-t763, common-t764, common-t766, common-t771

**common-e1221** common-t1118, common-t1123, common-t888, common-t765

## Output is a whitelist

**Situation.** A handler returns the user record from the database, password hash included.

**In NestJS.** Output is open by default: without `ClassSerializerInterceptor` and `@Exclude` on
the field, the hash leaves. Opting in per controller is easy to forget.

**What Leyyo offers.** `@Output(type)` casts the return value to its type: an undeclared field never
leaves, and a value that does not match the type is a developer error (`invalid-output`), not a
silently wrong answer. `@ServerSet()` marks fields the server sets (`id`, `createdAt`), so input
ignores them and checks them only once the server set them, also when their type is required
(`@Field('leyyo.core.PlainText') @ServerSet() id!: string`); `@Exclude()` and `@Expose(view, ...)`
shape views.

```ts
@Get('/:userId')
@Output(UserDto) // fields of UserDto only; passwordHash never leaves
one(input: UserIdDto): Promise<UserDto> { ... }
```

**What it brings.**

- A forgotten decorator cannot leak a field.
- A create and a read DTO need no `Omit` of the server fields each time.
- The same output pipeline runs for streams (each item) and on every transport.

**common-u173** common-t625, common-t628, common-t645, common-t462, common-t767, common-t770

**common-e1222** common-t631, common-t465, common-t769

**common-d1223** common-t390

## One rule pipeline for input, output and logs

**Situation.** A value must be trimmed before it is checked, shaped differently in the answer and
masked in the logs. Each item of a list, or each key of a map, has its own rule.

**In NestJS.** class-transformer converts and class-validator checks: two libraries and two passes
that do not know each other. `each: true` covers array items, but not the keys and values of a map.
Shaping the logged copy is the logger's own business (pino `redact` paths).

**What Leyyo offers.** Validators and pipes (`defineValidator`, `definePipe`) run in one walk with
pipe modes `beforeCast`, `beforeValidate`, `afterValidate`, `response` (the copy that is sent) and
`log` (the copy that is logged). Each rule has a scope chosen at use: `.items(...)`, `.keys(...)`,
`.values(...)`. The same rules run outside a DTO with `checkRule`.

```ts
class TagsDto {
  @Field('Record<string, leyyo.core.PlainText>')
  @PlainText.keys({ max: 30 })
  @PlainText.values({ max: 200 })
  labels!: Record<string, string>;
}

const problems = checkRule(PlainText({ max: 200 }), value, { path: '$.title' });
```

**What it brings.**

- Masking and output shaping are rules too, next to the field, not a separate config.
- Every broken part is reported with its path (`$.labels(k:0)`).
- Each rule names its JSON Schema part, so OpenAPI shows `maxLength` or `writeOnly` without extra
  decorators.

**common-u174** common-t889, common-t893, common-t902, common-t904, common-t909, common-t916

**common-e1224** common-t903, common-t905, common-t917

**common-d1225** common-t891, common-t906

## Rule options read from config

**Situation.** The maximum length of an order title differs per customer deployment and may change
while the service runs.

**In NestJS.** Decorator options are fixed when the class loads. A limit from config needs a
custom validator class that injects the config.

**What Leyyo offers.** `dynamic(() => value)` makes any option of a validator or pipe a value read
when the rule runs, once per field rule within a call.

```ts
class OrderDto {
  @Field('leyyo.core.PlainText')
  @PlainText({ max: dynamic(() => config.get(OrdersConfig).titleMax) })
  title!: string;
}
```

**What it brings.**

- Limits follow config, and its changes while running, without custom validator classes.
- The rule's own option check runs on the value read, so a bad config value is still caught.

**common-u175** common-t910, common-t911, common-t913

**common-e1226** common-t914

**common-d1227** common-t912

## Errors as classes with params, causes and a public face

**Situation.** An error must tell the client what went wrong without leaking internals, keep its
cause chain for the logs, and carry values (an order id) that a front end can put into a text.

**In NestJS.** `HttpException` and its subclasses tie an error to a status; `RpcException` and
`WsException` exist apart. Params, cause chains, groups and hiding 5xx details are the team's own
exception filter.

**What Leyyo offers.** Every error is a `BaseError` class with an FQN, typed params, causes and a
group (`developer`, `validation`, `security`, `connection`, more with `defineErrorGroup`). One
class per HTTP status exists (`NotFoundError`, `ConflictError`, ...); an application's error extends
the one it means. A 5xx answer hides its details unless the class is `isShown`; `toJSON()` is for
logs, `toPublicJSON()` for answers.

```ts
@ErrorDef({ fqn: 'velo.sales.OrderLockedError', message: 'Order {{orderId}} is locked' })
export class OrderLockedError extends ConflictError {
  constructor(orderId: number, lockedBy: string) {
    super({ orderId, lockedBy });
  }
  get orderId(): number {
    return this.params['orderId'] as number;
  }
}
```

**What it brings.**

- Errors are told apart by class, never by codes compared as strings; an answer names an error and
  the items of a `ValidationError` by FQN (`leyyo.core.TypeMismatchError`).
- Internals of a 5xx never reach a client by accident. The hidden answer is named by an FQN like
  every other error, `leyyo.core.InternalError` (`HIDDEN_ERROR_NAME`), so it never clashes with an
  application's own `InternalError`; a transport compares the name with the constant, never with a
  text of its own.
- The same error model on HTTP, WebSocket, gRPC, GraphQL and messages: no exception filter per
  transport.

**common-u176** common-t526, common-t560, common-t494, common-t516, common-t518, common-t705, common-t708, common-t1297

**common-e1228** common-t593, common-t603, common-t610

**common-d1229** common-t497

## Errors revived across services by class

**Situation.** Service A calls service B, which answers 409 with `OrderLockedError`. A wants to
`catch` that case and retry later, not parse JSON and compare strings.

**In NestJS.** Nothing carries an error between services: the caller gets JSON from axios or
`ClientProxy` and handles it by hand.

**What Leyyo offers.** `@Throws(...)` on a contract route lists its errors; the remote client
revives an error answer by FQN, then by name (`reviveError`), into the registered class, without
running its constructor. Reserved params from another service (`$status`, `$group`, sensitive
values) are dropped, so status and group come from the local class. `errorServices` keeps the
services the error went through.

```ts
try {
  await orderRemote.lock(input);
} catch (e) {
  if (e instanceof OrderLockedError) { ... } // revived from B's answer
}
```

**What it brings.**

- `instanceof` works across the network; the caller's code reads like a local call.
- What comes from outside is not trusted: no status or group can be forced by a remote body.
- `checkRevivable(error)` tests that an error class survives the trip.

**common-u177** common-t498, common-t502, common-t503, common-t513, http-t137

**common-e1230** common-t499, common-t504, common-t514

**common-d1231** common-t500, common-t520

## Developer errors that guide (2026-11-09)

**Situation.** A newcomer forgets a `@Field`, puts a decorator on the wrong member or misses a
provider. The stack trace points into framework code.

**In NestJS.** Only a few DI and module errors list "Potential solutions"; most mistakes surface
as a stack into Nest's internals or as a silent misbehavior.

**What Leyyo offers.** A `DeveloperError` has four parts: the message with the application's own
names, `where` (the line of the application's code, found outside leyyo and `node_modules`), `hint`
(the rule in one sentence) and `fix` (the code to write). Every developer error of every Leyyo
repository has them (about 830, 2026-11-09).

```text
DeveloperError [leyyo.core.handler.invalid-output, developer]: OrderController.get returned a value
that does not match its @Output
  where: src/orders/order.controller.ts:42
  hint:  The handler's return value is cast to its @Output type; ...
  fix:   Fix in what OrderController.get returns, or in its @Output type:
         $.total: expected number, got string
```

**What it brings.**

- The line to change, the rule and the fix in one block; the JSON log keeps them as fields.
- Less time on framework internals, a shorter way in for newcomers.
- They never hold values that may be personal data or secrets: keys, paths and type names only.

**common-u178** common-t388, common-t389, common-t390, common-t391

**common-e1232** common-t392

## Problems only a developer can fix, in `.TODO.md` (2026-11-18)

**Situation.** On a developer machine the service hits a problem the code cannot solve: a class has
no type record because `leyyo extract` was not run, a permission is missing, a setup is wrong. The
error scrolls by in the logs among hundreds of lines, with its sensitive values masked.

**In NestJS.** The error is logged like any other; the developer searches the logs.

**What Leyyo offers.** `developerTodos` of the core writes such a problem to `.TODO.md` in the
folder the application runs from, only on a developer machine (`IS_LOCAL`): the message, the
params with the sensitive values, the stack and its causes. The lifecycle deletes the file when the
application starts, so it holds the problems of the current run; the file is in `.gitignore`.
A missing type record is the first user: written once per FQN in a run, and the call fails all
the same, since a class without its record has no known fields.

**What it brings.**

- One file to read after a run, complete, without searching the logs.
- Sensitive values are written out only in a file that is never committed, and never on a server.
- On a server nothing is written: the error is thrown and logged once where it is handled.

**common-u179** common-t393, common-t394, common-t396

**common-e1233** common-t395

## Dependency injection without string tokens or `forwardRef`

**Situation.** Two services need each other, a config value is injected by a string token that a
typo breaks, and an async factory (a database pool) hangs at startup without saying which one.

**In NestJS.** String tokens are common and untyped; cycles need `forwardRef(() => X)` on both
sides and stay fragile; async providers are resolved one by one with no time limit.

**What Leyyo offers.** A key is a class or a typed `token<T>(fqn)`; a string key is a developer
error. `@Inject(X) accessor x!: X` resolves on the first read, so cycles work; `lazyRef(() => X)`
covers an import cycle. Its key is still checked at the start: when the container locks, every
accessor reached from an entry point (a created instance, a controller or other host class, a
policy) must have a provider, so a missing one fails
`lifecycle.start()` (`leyyo.core.di.no-provider`, naming the accessor) instead of the first call. Async factories run in parallel after their dependencies, each with
`factoryTimeoutMs` (10 s by default), and factory cycles are found (Tarjan) before any runs.

```ts
const DB_URL = token<string>('velo.sales.DbUrl');

@Injectable()
class OrderService {
  @Inject(PaymentService)
  accessor payments!: PaymentService; // may inject OrderService back
  @Inject(DB_URL)
  accessor dbUrl!: string;
}
```

**What it brings.**

- No `forwardRef`; a test assigns the accessor directly (`service.repo = fake`).
- A typo in a key does not compile; a hanging factory fails the start with its name
  (`ProviderTimeoutError`).
- `container.provide` closes at the lock: nothing is rewired while the application runs.
- A forgotten provider fails the start, as in Nest, although the accessor itself is lazy.

**Why it is shaped this way.** Nest's constructor injection is shorter; the accessor names the key
and the type in one place and needs no compiler metadata (TC39 has no parameter decorators).

**common-u180** common-t417, common-t426, common-t427, common-t433, common-t436, common-t438

**common-e1234** common-t424, common-t446, common-t449

**common-d1235** common-t418, common-t440, common-t448

## A call scope that does not spread (2026-11-09)

**Situation.** A unit of work, a tenant's connection or a request cache should live for exactly one
call (an HTTP request, a message, a job) and be committed or rolled back at its end.

**In NestJS.** A `REQUEST`-scoped provider makes everything that depends on it request-scoped too
(scope bubbling): the chain up to the controller is rebuilt on every request, which costs
throughput, and the idea is natural only for HTTP; microservices need "durable providers".
nestjs-cls is the usual way around it.

**What Leyyo offers.** `@Injectable({ scope: 'call' })` gives one instance per handler call on every
transport, and the transport ends it with `complete`, `fail` and `release`. A singleton that reads a
call-scoped accessor gets the current call's instance each time; nothing above it is rebuilt.

```ts
@Injectable({ scope: 'call' })
export class UnitOfWork implements CallScoped {
  async complete(): Promise<void> {
    await this._tx?.commit();
  }
  async fail(error: BaseError): Promise<void> {
    await this._tx?.rollback();
  }
  async release(): Promise<void> {
    this._tx = undefined;
  }
}
```

**What it brings.**

- A unit of work with commit and rollback ready on HTTP, messages, queues, gRPC, WebSocket and
  GraphQL, not hand-built per transport.
- Singletons stay singletons; the cost is one lookup per read.
- A call-scoped instance read after its call ended is a developer error, not a leak;
  `callRunner.run` gives work outside the handler pipeline a call of its own. With `isForked` the
  work runs in a fork of the active context (the caller's identity, roles and tenant stay) with
  instances of its own: one part of a call that goes on later, such as an event of a GraphQL
  subscription (2026-12-02, review 13b-19; common-t1636).
- A request starts with no context of the code that started the server: a `node:http` or Fastify
  server listens outside the lifecycle hook that attached it, so no request sees the app's
  context values, the hook's clock or another library's store, and none copies them into its own
  context (common-1892, 2026-12-18).

**common-u181** common-t278, common-t279, common-t285, common-t289, graphql-t64, test-t44, server-t638

**common-e1236** common-t280, common-t281, common-t284

**common-d1237** common-t286, common-t287

## Replacing or copying a library class

**Situation.** A library's `PriceService` is right except one method; or an application needs a
second, separately configured instance of a library client.

**In NestJS.** A provider can be overridden in a module if it is exported, or only in tests
(`overrideProvider`). A second instance is another provider with `useClass` or `useFactory` and a
token of its own.

**What Leyyo offers.** The library marks what may be written again with `@Overridable()`; the
application writes a subclass with `@Overrider`, and the container, `inject` and the registry use
it wherever the library class is asked for. `fork(Base, fqn)` makes a separate injectable subclass
with its own FQN and instance.

```ts
@Overrider(PriceService)
class MyPriceService extends PriceService {
  override calculate(order: Order): number {
    return super.calculate(order) * 1.2;
  }
}

export const ReportsDb = fork(SqlClient, 'velo.ReportsDb');
```

**What it brings.**

- A library says on purpose what is replaceable; anything else fails as the class is defined
  (`leyyo.core.override.not-overridable`).
- It is a subclass, so `this`, `super` and the library's own calls between methods keep working.
- `overridesOf()` lists the replacements, and the start logs them once.
- A host sees an overridden class once and under the target's FQN, so a job or a listener of a
  library runs once per trigger, and its stored runs keep their name (2026-12-02).

**common-u182** common-t450, common-t870, common-t871, common-t875

**common-e1618** common-t1608, common-t1609

**common-e1238** common-t873

**common-d1239** common-t872

## A lifecycle with draining, ordered hooks and time limits

**Situation.** In a Kubernetes rolling deploy a pod must stop taking new work, finish what runs,
then close connections in the reverse order it opened them. A stuck shutdown hook must not hang
the pod until it is killed.

**In NestJS.** `onModuleInit`, `onApplicationBootstrap`, `onModuleDestroy`,
`beforeApplicationShutdown`, `onApplicationShutdown`; shutdown hooks need `enableShutdownHooks()`.
Hooks have no time limits, no reports and no draining stage.

**What Leyyo offers.** An explicit state machine, `define → config → bootstrap → lock → ready →
running → draining → shutdown` (and `failed`). Hooks run in dependency order at start and in reverse
at stop, each with a timeout, with `after` / `before` when the order must differ; the stop has a
total limit and never throws, it returns reports. Nothing of the start waits forever: the
bootstrap of an extension and the loads of `defer` get the time of a hook too
(`LifecycleTimeoutError`), and a hook time above Node's longest timer (2³¹ − 1 ms, where the timer
would fire after 1 ms) is a developer error (2026-11-21).

```ts
@Injectable()
class OutboxWorker {
  @OnReady()
  start(): void { ... }
  @OnDrain({ timeoutMs: 20_000 })
  async finish(): Promise<void> { ... }
  @OnShutdown()
  close(): void { ... }
}
```

**What it brings.**

- `draining` is what a rolling deploy needs: no new work, running work finishes.
- A stuck hook is named in the report instead of hanging the pod.
- The steps of the stop share its time: a hook without its own `timeoutMs` takes at most half of
  what is left while others follow, so one hung hook never cuts the rest; the owner of the
  process's time passes it, `lifecycle.stop({ deadlineMs })` (2026-12-02).
- A start that fails at any step shuts down what was created and ends in `failed`.

**common-u183** common-t807, common-t808, common-t812, common-t813, common-t815

**common-e1240** common-t821, common-t826, common-t827

**common-e1617** common-t1610, common-t1611

**common-d1241** common-t824, common-t825

## Checks that see everything the ready hooks registered (2026-11-28)

**Situation.** Every entity relation names a source, and the sources are registered by the ready
hooks of several classes, some of them in units those hooks load with `lifecycle.defer`. A check
that each relation's source exists must run once all of them are in, or it fails on a source that
is about to be registered, or passes before a missing one could be noticed.

**In NestJS.** `onApplicationBootstrap` runs once every module is initialized, but the hooks of
that same stage run in module order; a check in one of them does not see what another module's
`onApplicationBootstrap` registers, nor modules loaded lazily by it. Teams order the modules by
hand or move the check into a first request.

**What Leyyo offers.** `@OnVerify()` runs after every `@OnReady` hook of every class and after the
loads they deferred, before the hub starts and the application counts as running. Verify hooks
run among themselves in dependency order (`after` / `before` against other verify hooks); a throw
stops the start like a failing ready hook (`LifecycleHookError`, stage `verify`), and what was
created is shut down. A unit loaded while running runs its verify hooks after its own ready hooks.

```ts
@Injectable()
class RelationCheck {
  @OnVerify()
  check(): void {
    // every source of every relation is registered by now
  }
}
```

**What it brings.**

- A check written once, in the class it concerns, that never depends on the order of the classes.
- A broken setup fails the deploy at start, not the first call that follows the relation.

**common-u1561** common-t1555

## Lazy units found by name

**Situation.** A serverless function should not load every module at cold start, and an error
revived from another service names a class this process has not loaded yet.

**In NestJS.** `LazyModuleLoader` loads a module on demand, by an import the code writes.

**What Leyyo offers.** `defineUnit(fqn, { deps, entries, setup })` lists its content by FQN up front
and imports it on demand; `catalog.resolve(fqn)` loads the unit that holds a name, and
`lazyEntry<T>(fqn)` gives a typed handle on a class of it (`load()` the class, `get()` the
instance). A load is all or nothing: a failed unit's providers are dropped and its instances shut
down.

```ts
export const reportsUnit = defineUnit('velo.reports.ReportsUnit', {
  entries: {
    'velo.reports.ReportService': () => import('./report.service.ts'),
    'velo.reports.ReportFailedError': () => import('./report-failed.error.ts'),
  },
});
```

**What it brings.**

- The cold start loads only what the first call needs.
- A class can be found by name before it is loaded, so revived errors and FQN lookups work.
- A half-loaded unit never stays behind.

**common-u184** common-t294, common-t296, common-t297, common-t299

**common-e1242** common-t302, common-t304

**common-d1243** common-t298, common-t300, common-t301

## A lazy class taken without a string or a cast, its FQN checked at start

**Situation.** A controller takes a service from a lazily loaded unit on its first call. Written
with a string and a cast at every call, a typo in the FQN or a wrong cast shows only when the first
request reaches that handler, perhaps in production, days after the deploy.

**In NestJS.** `LazyModuleLoader` is checked only when it runs: each handler writes the `import()`
of the module and of the class and calls `load`, and a wrong path or class fails at that request.

**What Leyyo offers.** `lazyEntry<T>(fqn)` names the class once, where the handle is made; the
handler calls `get()` and has a typed instance. A handle made before the start is checked by the
start: an FQN that no unit lists fails it (`leyyo.core.catalog.unknown-entry`, several at once as
a `MultipleError`). A handle made after the start is checked at its first use; an entry that is not
a class is `leyyo.core.catalog.not-a-class`.

```ts
import type { ReportsService } from './reports.service.ts';

const reports = lazyEntry<ReportsService>('velo.shop.ReportsService');

// in the handler
return (await reports.get()).monthly('2026-11');
```

**What it brings.**

- A typo in a lazy FQN fails the start, not the first request.
- No cast and no string at the call; `import type` keeps the class out of the start.
- `get(containerOf(this))` takes the instance from a container of its own.

**common-u1486** common-t1476, common-t1477

**common-e1487** common-t1479

**common-d1488** common-t1478

## One lazy form for jobs, listeners and the other handler areas

**Situation.** A scheduled job and a broker listener are both declared by the FQN of a class that a
unit lists and loaded on their first run or message. Written once per area, each would answer the
same questions its own way: when a typo in the FQN shows, what two first messages arriving at once
do, and whether a load that failed once is ever tried again.

**In NestJS.** Every provider of a module is created at start; `LazyModuleLoader` loads a module by
an `import()` the handler writes, and a scheduled method or a message handler cannot be declared
lazily at all.

**What Leyyo offers.** `lazyHost(entry, { errors, prepare, onLoaded })` of `@leyyo/core` is the one
lazy declaration under `scheduler.lazy` and the broker's `listeners.lazy`. `check()` at the area's
start fails it when no unit lists the FQN, importing nothing; `load()` imports the unit once,
shared by concurrent first uses; a failed load reaches the caller and is forgotten, so the next use
loads again. The errors are the area's own (`invalid`, `unlisted`, `loadFailed`), and what a failure
means (a failed run, a retried message) stays the area's decision.

**What it brings.**

- A lazy job and a lazy listener behave the same way: checked at start, loaded once, retried after
  a failure.
- An area added later (queue workers, subscribers, socket gateways) gets the same behaviour without
  writing it again.

**common-u1507** common-t1504, common-t1505, common-t1506

## A lazy class found from its record, not from a hand-written declaration

**Situation.** A job that runs once a night and a listener of a rare topic should not be imported
at start. Declaring them lazily by hand (`scheduler.lazy(fqn, options)`, a unit listing the file)
moves their options away from the class and gives a second place to keep in step with it.

**In NestJS.** Every provider of an imported module is created at start, and `@Cron` and the
message handlers are found by scanning the loaded providers; a handler whose class is not loaded
is never scheduled or subscribed.

**What Leyyo offers.** `@Lazy()` on the class, with its declaration where it was
(`@Scheduler({ pattern })`, `@Listener` and its `@OnEvent` methods, `@Worker` and its `@OnJob`
methods, `@Subscriber` and `@MqttSubscriber` with their methods, `@Controller` and its routes).
`leyyo extract` writes
`src/leyyo/gen/lazy.ts`: per class a record with its FQN, its area, the literal declaration and its
hash, registered with `lazyRecords.register`, which makes the unit. `main.ts` imports that module
first; the area starts the class from the record, and the file loads on the first run, message
or call.
`LEYYO_LAZY=off` loads every recorded class before the start for tests.

**What it brings.**

- One declaration, on the class; no unit and no `lazy(...)` call to write.
- A class that loads at start anyway (imported by other code, or without a record) is named by
  the warning `leyyo.core.lazy.loaded.at.start` instead of losing the saving silently.
- Tests run the lazy classes as eager ones with one variable.

**common-u1520** common-t1508, common-t1509, common-t1510

## Checks that also hold for classes loaded after the start (2026-11-28)

**Situation.** The start refuses an application whose classes break a rule: a permission rule
without authentication, an `@Authorize` on a write. A lazy controller, listener or job loads after
the start, so the start never saw it; a check that runs only then would let a class with a hole in
it serve its first call.

**In NestJS.** Checks of this kind run over the providers the application scans at bootstrap
(`DiscoveryService`); a module loaded later through `LazyModuleLoader` is not scanned again unless
the code that loads it does so by hand.

**What Leyyo offers.** `catalog.onLoaded(listener)`: a check that ran at start over the registry
runs again over the classes of every unit loaded after the start, before any of them is created
or called. A lifecycle extension returns it from `attach`. A listener that throws fails the load
with its error (logged, a developer error with its key); nothing of the unit is created, and the
next use loads and checks again. The checks of `@leyyo/security` use it, so a lazy class is held
to the same rules as an eager one.

**What it brings.**

- Lazy loading never weakens a start check: a class that fails one never serves (fail closed).
- The check is written once, for the start and for later loads, over a list of classes.
- A load that failed a check is never half done: the next use checks the classes again.

**common-u1529** common-t1523, common-t1524, security-t214, security-t215, security-t216

## A stale record is warned about, not run silently

**Situation.** The declaration of a lazy class lives in two forms: on the class and in its
generated record, which the start reads. A developer changes a job's pattern and forgets to run
`leyyo extract`.

**In NestJS.** There is no generated record: the decorators are read from the loaded class, so
the question does not arise, and neither does the lazy start.

**What Leyyo offers.** The record keeps a hash of the declaration (not of the source file, so an
edit of the body or a comment keeps it fresh). When the class loads, its area compares the
class's declaration with the record (`lazyRecords.verify`); a difference is the developer warning
`leyyo.core.lazy.stale.record`, with the file, the recorded declaration and the fix. The area
keeps the recorded declaration until the next start. `leyyo extract --check` fails while the module
is out of date, for the commit hook and CI.

**What it brings.**

- A forgotten `leyyo extract` shows on the first load, with what to run.
- Formatting and body changes never make a record stale.

**common-u1521** common-t1511, common-t1513, common-t1514

## A heavy report runs in a worker, and its memory is freed when it ends

**Situation.** Once a month a service builds a report with a large spreadsheet library. Imported on the main thread, the library stays in memory on every
pod until the process ends, although it runs a few minutes a month; a lazy unit only delays the
import, since JavaScript cannot unload a module.

**In NestJS.** Nest has no isolated calls. A team starts a `worker_threads` worker or a pool
(piscina) by hand: the worker has no DI container, no config, no logger of the application and
none of the caller's context, so the team passes the config through `workerData` or the
environment, writes its own messages for logs and errors, and loses the error's class at the
boundary.

**What Leyyo offers.** `@Isolated()` on the class and `isolated.entry<MonthlyReport>(fqn, new
URL('./monthly-report.ts', import.meta.url)).run('build', [period], { timeoutMs })` where it is
called, with the class taken by `import type`. Each call starts a worker that imports the module,
starts a lifecycle of its own, runs the method in a context rebuilt from the caller's (correlation
id, propagated fields, trace context, the caller's claims and grants, the deadline) and is
terminated after its answer. The config is handed over memory to memory, read-only in the worker,
and changes on the main thread reach it with its `@OnConfigChange` listeners; secrets never go
back into `process.env`. Log lines and metrics go through the main thread. DTOs are rebuilt as
their classes and errors as theirs, with the worker's stack. An abort or the deadline reaches the
worker's `isolated.signal`, then the worker is terminated.

```ts
const monthlyReport = isolated.entry<MonthlyReport>(
  'velo.shop.MonthlyReport',
  new URL('./monthly-report.ts', import.meta.url),
);
const summary = await monthlyReport.run('build', [period], { timeoutMs: 60_000 });
```

**What it brings.**

- What the report imports is freed when its call ends; the pod's memory stays at its usual size.
- The method is written like any service method: injection, config, logging and errors work as on
  the main thread, typed from the class.
- A class is isolated only when it says so; a class imported on the main thread anyway is named by
  a developer warning.
- About 70 ms per call (more with heavy imports): worth it for rare work, not for every request.

**common-u1522** common-t1515, common-t1516, common-t1517, common-t1518, common-t1519

## A lazy class that runs in a worker, started from its record

**Situation.** A nightly job imports a large spreadsheet library. Marked `@Lazy()`, it is not
imported at start, but the pod that runs it keeps the library in memory until the process ends.
Run in a worker, the library would be freed after each run; yet the area has only the record of
the class, and the function that imports its file (`load`) cannot cross into a worker.

**In NestJS.** Nothing to compare: a provider is loaded at bootstrap, and a worker is started by
hand with the path of a compiled file, which differs between the sources and the build.

**What Leyyo offers.** `@Lazy() @Isolated()` on the class. `leyyo extract` writes beside `load` the
absolute URL of the same file (`new URL('./jobs/report.scheduler.ts', import.meta.url).href`) and
`isolated: true`; the area runs each use through `isolated.entry(record.fqn, record.url)`, and the
main thread never imports the class. A build reads the `.js` beside the missing `.ts`. An isolated
record without its URL fails the start (`leyyo.core.lazy.isolated-without-url`); a module that
does not export the class of the FQN fails the call (`leyyo.core.isolated.wrong-module`), so a
stale record never runs the wrong class.

**What it brings.**

- A rare, heavy class is declared like any lazy class; its imports are freed after every use.
- One generated line serves the sources, the tests and the build.
- A record that cannot run in a worker is named at start, not at the first run a month later.

**common-u1534** common-t1527, common-t1528

## A long call in a worker reports its progress and ends with the application

**Situation.** An export in a worker takes minutes; the caller wants to show how far it is. When
the pod is stopped in the middle, the worker must not outlive the shutdown hooks that close the
database and the log writer it uses.

**In NestJS.** With a hand-made `worker_threads` worker the team defines its own progress
messages on the port and terminates its workers in `onApplicationShutdown` by hand, in an order
it has to get right.

**What Leyyo offers.** `isolated.notify(value)` in the worker reaches the caller's `onNotice`
while the call runs, in order, a DTO as its class; notices after the call settled are dropped, and
a failing `onNotice` is logged, never failing the call. `lifecycle.stop()` terminates the workers
still alive after the drain hooks and before the shutdown hooks; their callers reject with
`IsolatedWorkerError`.

```ts
await exporter.run('export', [query], {
  onNotice: (value) => progress.set(value),
});
```

**What it brings.**

- Progress without a protocol of one's own on the worker's port.
- A stop never leaves a worker running against closed connections.

**common-u1535** common-t1528

## A job in a worker publishes on the main thread's connections

**Situation.** A nightly report runs in a worker to free its spreadsheet library after each run.
When it ends, it publishes `reports.report-built` and adds a mail job. A worker that opened a
Kafka client and a Redis connection of its own would pay their start on every run, show up as one
more client on the servers each night, and write the headers, metrics and policy checks of a
second copy of each area.

**In NestJS.** A `worker_threads` worker has no providers of the application; the team either
creates new clients in the worker or invents messages on the port and a dispatcher on the main
thread that publishes for it, with the correlation id and the trace carried by hand.

**What Leyyo offers.** In an isolated worker the producers relay to the main thread: a
`@Publish`, `@Enqueue`, `@Emit` or `@PublishTopic` method, `publish`, `publishMany`, `add`,
`addMany` and `addFlow` go through `isolated.relay` to the main thread's connection of the same
name. The main thread publishes in the context of the worker's call, so the message carries the
worker's correlation id, trace and propagated fields; it answers the job ids, or its error
revived as its class. The calls start in the order the worker made them, the data crosses as the
JSON that would be sent, and nothing opens, subscribes or listens in the worker. The channel is
open for other work too: `isolated.relay.register(name, handler)` on the main thread,
`isolated.relay.call(name, payload, { signal })` in the worker; an abort of the call aborts the
handler's signal.

```ts
@Isolated()
@Fqn(FQN)
export class MonthlyReport {
  private readonly _events = inject(ReportProducer);

  async build(period: ReportPeriod): Promise<void> {
    await this._write(period);
    await this._events.built({ month: period.month }); // sent on the main thread's broker
  }
}
```

**What it brings.**

- A class runs in a worker without changing how it publishes; no connection per run.
- One set of clients, headers, metrics and topic policies per pod, whatever runs in its workers.
- A refused publish fails the worker's call with the same error as on the main thread.
- About 30 µs a publish, against the tens of milliseconds a worker costs anyway.

**common-u1541** common-t1531, common-t1532, common-t1533

## One middleware model on every transport

**Situation.** The same authentication, tenant check and timing must run on HTTP routes, on each
WebSocket message, on gRPC calls and on broker messages.

**In NestJS.** Five concepts (middleware, guards, interceptors, pipes, exception filters), each with
its own interface, order and scope. Middleware is HTTP only, and a guard tells transports apart
with `ExecutionContext.switchToHttp()` / `switchToRpc()`.

**What Leyyo offers.** One concept in three kinds: `defineEnricher` (adds to the context),
`defineCheck` (yes or no, failing with its own error class, at the `request` or the `input`
stage) and `defineInterceptor` (wraps the work). Middleware is added for the application
(`pipeline.use`), a class or a method, and the scopes add up. The caller's request is
`CALL_REQUEST` on every transport that has one.

```ts
const tenantCheck = defineCheck({
  fqn: 'velo.TenantCheck',
  contexts: ['http', 'ws', 'grpc'],
  failure: ForbiddenError,
});
tenantCheck.setCallback((ctx) => ctx.find(CALL_REQUEST)?.headers['tenant-id'] !== undefined);
export const TenantCheck = tenantCheck.factory(() => tenantCheck.decorate());
```

**What it brings.**

- One check written once runs unchanged on every transport.
- Middleware of another context on a handler is refused at compile time, not ignored.
- The guard-versus-pipe ordering is settled by the stage of a check.

**common-u185** common-t634, common-t635, common-t636, common-t640, graphql-t36

**common-e1244** common-t642

**common-d1245** common-t639

## Time limits on every call

**Situation.** A handler that sometimes takes 30 seconds should fail with 504 after 3, and slow
calls should be visible in the logs before they become timeouts.

**In NestJS.** A timeout needs a hand-written interceptor with rxjs `timeout()`; duration classes
are the team's own metrics.

**What Leyyo offers.** `@Timeout(ms)` is a built-in interceptor answering 504
(`HandlerTimeoutError`); `@Duration({ expectedMs, warnMs, errorMs })` classifies every call, which
is measured end to end and logged at the level of its class.

```ts
@Get('/report')
@Timeout(3_000)
@Duration({ warnMs: 500, errorMs: 2_000 })
report(input: ReportQuery): Promise<ReportDto> { ... }
```

**What it brings.**

- A slow call is a `warn` line before it is an incident.
- The same limits hold on every transport; a time Node cannot wait (above 2^31-1 ms) is refused at
  startup instead of firing after 1 ms.

**common-u186** common-t637, common-t638, common-t641

**common-d1246** common-t643

## A context in every call, with typed fields

**Situation.** The tenant id, the caller's identity and the correlation id must be readable deep in
a repository or a logger, in HTTP requests as well as cron jobs, broker messages and CLI commands,
without passing them through every method.

**In NestJS.** Nothing is built in; nestjs-cls is the usual answer, solid and widely used, set up
per transport. Context values are untyped keys, and which may leave the service or be logged is the
team's own rule.

**What Leyyo offers.** `asl` is in the core: every handler call on every transport, lifecycle
stages, jobs and commands run in their own context. `defineAslRules` gives a typed set of fields
with rules: `setOnce`, `pii`, `propagate`, `kinds`, an OpenTelemetry `attribute` name.
`asl.snapshot()`, for logs and tests, shows a token by its `snapshot` option: the caller's
credential (`AUTH_TOKEN`) as `***`, internal values (the call's instances, its request) not at all;
`token(fqn, { snapshot: 'mask' })` does the same for a secret of the product (2026-11-21).

```ts
interface TenantFields {
  id: string;
  userName: string;
}

export const tenant = defineAslRules<TenantFields>('velo.Tenant', {
  id: { type: 'leyyo.core.PlainText', setOnce: true, propagate: true, maxLength: 36 },
  userName: { type: 'leyyo.core.PlainText', pii: true },
});

tenant.set('id', 't1'); // in the authentication
tenant.id; // anywhere in the call
```

**What it brings.**

- One context model for HTTP, WebSocket, gRPC, GraphQL, cron, brokers and the CLI.
- `set` casts to the field's type; a `setOnce` field cannot be overwritten later in the call.
- Rules that contradict are refused at definition: a field both `pii` and `propagate` (or
  `render`, or `attribute`) is a developer error.

**common-u187** common-t233, common-t240, common-t241, common-t243, common-t244, common-t246

**common-e1247** common-t239, common-t250

**common-d1248** common-t255, common-t256

## Context across services: correlation, baggage and traces

**Situation.** A request crosses five services and a broker. Its correlation id, its tenant and
its trace must follow it, and personal data must not.

**In NestJS.** The correlation id comes from nestjs-cls or nestjs-pino and is copied into outgoing
calls by hand; W3C baggage is written by hand; tracing comes from nestjs-otel or the OpenTelemetry
SDK, whose attribute names differ from the log's.

**What Leyyo offers.** `correlation` reads and writes one configurable header (`Correlation-Id` by
default, `CORRELATION_HEADER`, `CORRELATION=off`). `propagation.toHeaders` writes every field marked
`propagate` into the W3C `baggage` header and the active span's `traceparent`;
`propagation.fromHeaders` reads them back through the fields' rules, as suggestions that a local
value replaces. With a tracer plugged in (`@leyyo/app-otel`), every handler call gets a span whose
attributes and the log lines' share one name per value (`callAttributes`).

```ts
const headers: Record<string, string> = {};
propagation.toHeaders(headers); // baggage: velo.Tenant.id=..., traceparent: 00-...
```

**What it brings.**

- The transports carry the context; services never write these headers themselves.
- Personal data never travels: `pii` and `propagate` cannot stand on one field.
- Logs and spans use the same OpenTelemetry names, so a log line and its trace join in Kibana or
  any OTel backend.
- A transport that needs the trace id before a call has a context (a function platform that
  correlates a call by it) asks `tracing.idsOf(headers)`, read with the tracer's propagators, so
  no transport parses `traceparent` itself.

**Why it is shaped this way.** Inbound baggage is not trusted blindly: a value that fails its rule
is skipped, an inbound value never freezes a `setOnce` field (the first local set does), and the
language from the baggage goes through the language policy.

**common-u188** common-t382, common-t919, common-t920, common-t929, common-t1081, common-t1089, broker-t127, app-t139, common-t2026, common-t2027

**common-e1249** common-t383, common-t922, common-t926

**common-d1250** common-t925

## Config sections as typed classes

**Situation.** A service reads thirty environment variables: numbers, lists, maps, flags. A typo
in one, or a missing one, should stop the start with every problem listed at once, not crash at the
first request that reads it.

**In NestJS.** `@nestjs/config` reads `process.env`; validation is a Joi schema or a hand-written
`validate` function; `registerAs` groups values without class types; lists and maps are parsed by
hand.

**What Leyyo offers.** A config section is a DTO with `@Config(fqn, { prefix })`: keys are derived
(`<PREFIX>_<FIELD>`), strings become lists (`a;b`), maps (`k=v;k2=v2`) and numbers (`1_000`), and
the field rules check them. `config.load()` is all or nothing, with one `ConfigValueError` per key
(values never shown). `PREFIX=off` switches a section off; `config.report()` tells where each key
came from.

```ts
@Config('velo.orders.OrdersConfig', { prefix: 'ORDERS' })
export class OrdersConfig {
  @Field('leyyo.core.Integer')
  pageSize = 20; // ORDERS_PAGE_SIZE
  @Field('string[]')
  currencies: string[] = ['TRY']; // ORDERS_CURRENCIES=TRY;EUR
  @Field('Record<string, number>')
  limits: Record<string, number> = {}; // ORDERS_LIMITS=a=1;b=2
}

config.get(OrdersConfig).pageSize;
```

**What it brings.**

- Every problem at the start, in one error; a key of the prefix that no field reads is a warning
  (a typo).
- Defaults in code, files (`config/default.json`, `config/<env>.json`) and the environment in
  layers, and `config.preset` for company-wide values.
- One key belongs to one section, so the same name never means two things.

**common-u189** common-t340, common-t341, common-t342, common-t343, common-t333

**common-e1251** common-t348, common-t361

**common-d1252** common-t344, common-t346, common-t347

## Secrets in config

**Situation.** A database password comes from the environment. It must never appear in a log, a
config report or an error, and a child process or a crash dump should not find it in `process.env`.

**In NestJS.** `@nestjs/config` keeps secrets in `process.env` like any value; masking them in logs
is pino `redact` paths the team maintains.

**What Leyyo offers.** `@Secret()` marks a config field: masked in logs, never shown in reports or
errors, removed from the environment after a successful load (`clearEnv: false` keeps it), changed
only by a rotation. A secret has no aliases and no alias names its key.

```ts
@Config('velo.orders.PaymentConfig', { prefix: 'PAYMENT' })
export class PaymentConfig {
  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string; // PAYMENT_API_KEY
}
```

**What it brings.**

- A secret leaves the environment as soon as it is read.
- A value seen in a secret field is masked also where it shows up bare in a log.
- The hook protocol sends secrets only as HMAC digests, so a registry sees that two services share
  a password without seeing it.

**common-u190** common-t465, common-t345, common-t307, cache-t85

**common-e1253** common-t317, common-t683

**common-d1254** common-t319, common-t320

## Driver config: aliases, fallbacks and sections read on demand

**Situation.** A PostgreSQL driver should read its own `SQL_POSTGRES_HOST`, but also the standard
`PGHOST`; a CockroachDB driver built on it should fall back to the PostgreSQL keys; and a driver
nobody uses should not fail the start for missing keys.

**In NestJS.** Each driver module has its own options and reads `process.env` its own way;
fallback chains are code in `useFactory`.

**What Leyyo offers.** `@Alias('PGHOST')` gives a field other environment keys, read in order when
its own key is missing; `fallback: 'SQL_POSTGRES'` makes that prefix the last alias of every
non-secret field; `onDemand: true` leaves a section out of `config.load()`: the start builds it
with every other section once the application gives the driver its config with
`.configure(X_CONFIG)`, else it is built on its first read, with all its problems at once.

```ts
@Config('leyyo.sql.postgres.SqlPostgresConfig', { prefix: 'SQL_POSTGRES', onDemand: true })
export class SqlPostgresConfig {
  @Alias('PGHOST')
  @Field('leyyo.core.PlainText')
  host = 'localhost';
  @Alias('PGPORT')
  @Field('leyyo.core.Integer')
  port = 5432;
}
```

**What it brings.**

- The standard variables of a tool work without a line of code.
- A driver that is imported but never configured costs nothing at start.
- `config.report()` says whether a value came from the key, an alias, a fallback or a default.

**common-u191** common-t305, common-t306, common-t310, common-t317, bucket-t168

**common-e1255** common-t309, common-t311, common-t313

**common-d1256** common-t316, common-t318

## Every missing key of a pod in one start

**Situation.** A pod is deployed with half its environment: the ConfigMap of the database is
there, the broker's secret is not, a key of the application was renamed. The start fails on the
first missing key, the next deploy on the second, and each round trip through the pipeline names
one more key. A driver that opens its connection only on its first use reports its keys even
later, at the first request that needs it.

**In NestJS.** `ConfigModule` validates the application's schema (Joi or `validate`) at bootstrap;
each driver module reads its options in its own `useFactory`, so the missing keys of the
application and of every driver show one module at a time, and a lazily created client only when
it is first used.

**What Leyyo offers.** `lifecycle.start()` checks the whole config before the first driver opens:
the application's sections, the infra packages' and the section of every driver configured with
`.configure(X_CONFIG)`, also one whose connection opens on its first use. All the problems come in
one `ConfigLoadError`. A failed start is logged once as `application start failed` (`error`, with
`durationMs` and the error), and an entry point that only awaits it ends with exit code 1 instead
of an uncaught trace.

```ts
BrokerKafka.configure(BROKER_KAFKA_CONFIG);
SqlPostgres.create('fleet').configure(SQL_POSTGRES_CONFIG).attach();

await lifecycle.start();
// ConfigLoadError: ORDERS_REGION, BROKER_KAFKA_BROKERS, SQL_POSTGRES_FLEET_HOST
```

**What it brings.**

- One failed deploy names every missing key, of the application and of every configured driver.
- A connection left for its first use still fails the start for its config, not the first request.
- Nothing has opened when the config fails: no half-connected pod to clean up.
- One `error` line and exit code 1, which Kubernetes reports as a failed start; a caller that
  catches the error (a test, a Worker) keeps its process.
- The line comes in the format the developer asked for, though the config failed: `LOG_FORMAT`,
  else `text` under `IS_LOCAL`, read from the config sources. On a developer machine the failed
  start is a readable block with the error's `why` and `fix` and every missing key; a pod with
  `LOG_FORMAT=json` gets one JSON line for its log pipeline.
- A config read first in a lifecycle hook fails the hook with `LifecycleHookError`; the text line
  still names every key to set, under `caused by: leyyo.core.ConfigLoadError [developer]` with its
  `why` and `fix`.

**Why it is shaped this way.** `config.load()` alone still builds no driver's section, so an
imported driver that the application never configures makes no key required; the start knows
which drivers were configured and checks exactly those.

**common-u1500** common-t1497, common-t1498, common-t1499, common-t1501, common-t1502, common-t1536

## Settings next to config, and listeners of changes

**Situation.** Some values are not deployment config but tunable behavior with sane defaults: the
batch size of a worker, a feature threshold. They should come from files and a settings server and
may change while the service runs.

**In NestJS.** There is no distinction; reloading config while running and notifying the code are
the team's own work.

**What Leyyo offers.** `@Settings(fqn)` is a second kind next to `@Config`: never the environment,
no secrets, a default in code for every field; layers are code, the packages' and the
application's `assets/settings/default.json`, settings servers, then changes while running.
`@OnConfigChange(Section, field?)` listens to changes of open fields; `@Sealed` closes a field to
them. Applying changes while running is `@leyyo/app-config` (leyyo/app-mono): validated first,
rolled back when a listener fails.

```ts
@Settings('velo.orders.WorkerSettings')
export class WorkerSettings {
  @Field('leyyo.core.Integer')
  batchSize = 500;
}

@Injectable()
class OrderWorker {
  @OnConfigChange(OrdersConfig, 'pageSize')
  onPageSize(): void { ... }
}
```

**What it brings.**

- Defaults ship with the package; a deployment changes only what differs.
- A change while running is all or nothing and never half-applied.
- Without `@leyyo/app-config` nothing changes after the load: the core only registers listeners.

**common-u192** common-t351, common-t354, common-t1008, common-t1009, app-t55, app-t65

**common-e1257** common-t353, common-t1010

**common-d1258** common-t352, common-t1015, common-t1007

## Logs that mask personal data everywhere

**Situation.** A developer logs `{ user }` while debugging, and the user's email and phone number
land in Elasticsearch, a GDPR incident.

**In NestJS.** The built-in `Logger` writes what it is given; with nestjs-pino a team lists
`redact` paths, which miss every field not on the list and every value logged bare.

**What Leyyo offers.** Masking follows the field and the type, not paths: `@Pii({ mask })` on a DTO
field (`type`, `full`, `partial`, `remove`), `@Secret`, `@Exclude`, a built-in list of sensitive
keys (`authorization`, `password`, `token`, ...; `LOG_PII_KEYS` adds more), Bearer, Basic and JWT
values. E-mail addresses and international phone numbers are masked by their shape under any key
(`a***@mail.example`, `*********4567`), in log lines and in the params of an error answer alike.
`knownPii` remembers values seen in such a field and masks them also where they show up bare: a
value seen in a call (a request, an event, a job) masks the logs of that call and of the work it
forks, and goes away with the call; a value seen outside a call or at startup masks every log line
of the process. Lines have size limits, an error is written in full only once, and causes are kept.

```ts
class UserDto {
  @Field('leyyo.core.Email')
  @Pii()
  email!: string;
  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'partial' })
  phone!: string;
}

const log = logger.named('velo.orders.OrderService'); // made once: a module constant, named after the class

log.info('order created', () => ({ orderId, user }));
```

**What it brings.**

- A forgotten redact path does not leak; the DTO says what is personal.
- Fields as a function are built only when the line is written.
- A DTO given as the fields (`log.info('bike registered', bike)`), as the fixed fields of `child`,
  or as the params of an error or a developer warning is masked by its class as it is under a key
  (`{ bike }`), with its fields at the top of the line. Never spread it yourself
  (`{ ...bike, step }`): a spread is a plain object, so the masks of the class are gone; pass
  `{ bike, step }` instead.
- Text lines on a developer machine, JSON on a server; writers and schemas (stdout, pino, ECS) are
  providers of leyyo/log-mono.

**Why it is shaped this way.** `knownPii` is a safety net, not a guarantee: only strings of 5 to
256 characters that are neither digits only nor one plain word are kept, at most 10,000 of them
(10 minutes at most), so common values never blind the logs. The values of a call stay with that
call, so a caller cannot blind the logs of other calls by sending their text as personal data, and
the personal data of a request does not stay in the memory of the process after it; only the values
of the process (the startup, the settings) mask everything, and only they count in
`knownPii.size` and `bytes`.

**common-u193** common-t603, common-t606, common-t892, common-t837, common-t844, common-t847, common-t848, common-t1298

**common-e1259** common-t850, common-t857, common-t859, common-t1299

**common-d1424** common-t1419, common-t1420, common-t1421, common-t1422, common-t1423

## Optional connections and health without a hard dependency

**Situation.** A cache is nice to have: when it is down the service should start anyway, fail fast
on cache calls, and show the state on its readiness endpoint. A library that talks to a database
wants to register a health check and metrics without forcing a metrics package on every
application.

**In NestJS.** A connection that fails at start usually fails the bootstrap; terminus reports
health but does not change how calls behave meanwhile. A library that wants health checks depends
on terminus.

**What Leyyo offers.** Every connection is required unless its setup says `.optional()`: an optional
one is retried in the background (1 s doubling to 30 s, with jitter) and its operations fail at once
with the area's unavailable error. `healthChecks`, `metricFactory` and `drainNeeds` are contracts
of the core, no-ops until `@leyyo/app-infra` plugs in. Every area shares the same pieces of the core
instead of a copy each (2026-11-21): `connections.probe(source)` asks a connected source a ping and
connects one that is not, `closing.quietly(close, about)` logs a client that fails to close as
`warn` instead of swallowing it, and `timeLimits` gives the messaging areas the grace of a
timed-out handler (5 % of its timeout, at least a second) and `outlasts(work, ms)`.

```ts
const published = metricFactory.createCounter({
  name: 'broker_messages_published_total',
  help: 'Messages published to a topic',
  labelNames: ['connection', 'topic'],
});

if (!healthChecks.has('broker-main')) {
  healthChecks.register({ name: 'broker-main', critical: false, check: () => broker.ping() });
}
```

**What it brings.**

- A down cache does not stop a deploy, and calls fail fast instead of waiting for a network
  timeout.
- `/infra/ready` shows `required` and `usedBy` per connection to the holder of the metrics
  credentials.
- A network failure is told the same way in every driver (`networkErrors`), a DNS server that
  gives no answer (`ETIMEOUT`, `ESERVFAIL` of `node:dns`) included, so it becomes the area's
  unavailable error, never a bug.
- Libraries stay light: what they register before a backend exists is handed to it later.

**common-u194** common-t366, common-t367, common-t782, common-t788, app-t113, broker-t130

**common-e1260** common-t656, common-t368, common-t371, common-t1300

**common-d1261** common-t370, common-t784, common-t789

## Connections that open on their first use

**Situation.** A service sends a mail or calls a payment provider once a day, and a web pod never
consumes from the broker it publishes to. Opening every client at start makes every pod pay the
connect at start, and a slow server of a rarely used client holds the start.

**In NestJS.** A provider connects where its module creates it, usually at bootstrap; deferring it
is code each provider writes on its own.

**What Leyyo offers.** Every driver declares a `ConnectionDirection`: `inbound`, `outbound` or
`mixed`. A host that starts its connection with `connections.start(spec)` opens it at start only
when it is eager, inbound, or something inbound (a consumer, a worker, a subscriber) is mounted on
it; otherwise it stays idle and opens on its first use (`ensureOpen()`), concurrent first uses
sharing one open. Readiness counts an idle connection healthy (`{ connection: 'idle' }`).

**What it brings.**

- One driver opens at start in an application that consumes from it, and on first use in one that
  only sends, with nothing written.
- A listener mounted on a driver that only sends is a developer error
  (`leyyo.core.connections.inbound-on-outbound`), not a listener that never receives.
- A pod is not reported unready for a connection nothing has used yet.

**common-u1489** common-t1481, common-t1482

**common-e1490** common-t1483

**common-d1491** common-t1484

## Tasks that run with the application's config

**Situation.** Creating collections and indexes or replaying dead letters needs the service's
config and connections, but no server should listen.

**In NestJS.** A script calls `NestFactory.createApplicationContext(AppModule)`, written per task.

**What Leyyo offers.** A package defines a task; `leyyo run <name>` starts the application to the
bootstrap stage only, runs it, shuts down and exits with 1 on failure. Hosts that take messages do
not mount in a task.

```ts
tasks.define({
  name: 'entity.schema',
  description: 'Creates the collections and indexes',
  run: async (args) => { ... },
});
```

**What it brings.**

- A standard form for maintenance scripts, listed with `leyyo run`.
- No listener consumes messages while a task runs.

**common-u195** common-t1045, common-t1047, cli-t244, broker-t131, queue-t77

**common-e1262** common-t1048, common-t1049

**common-d1263** common-t1044, common-t1046

## Hooks to a central application, never in the way (2026-11-08, hub 2026-11-10)

**Situation.** A platform team wants to know which service uses which database, with which driver
and settings, and wants to set log levels or pause readers from one central application.

**In NestJS.** Nothing exists; such a registry, remote log levels and pausing consumers are written
per company.

**What Leyyo offers.** Every area calls a hook interface at fixed points (a connection opened or
closed, the jobs of a scheduler) with metadata only, never values of the work and never
measurements; a hook never blocks or fails the work. The hub of `@leyyo/core` keeps the channels of
every area in both directions over a transport the application picks (HTTP, broker, its own); only
the application attaches it. Commands coming down are signed (Ed25519 or HMAC, `HUB_VERIFY_KEY`) and
the areas that change behavior are opt-in. A hook that never settles holds nothing: it fails after
`HUB_CALL_TIMEOUT_MS` as a `HubTimeoutError`; the weekly refresh of the endpoints goes out a hundred
a second; a replay check too full to keep the signatures still valid says so in the log
(2026-11-21), and a message is known by what its signature covers, so a signature written another
way is still a replay (common-t1635, 2026-12-02).

```ts
hub.use(transport); // in the application, once
sourceHooks.hook(transport); // every connection of every area reports through it
```

**What it brings.**

- A central view of every service's connections, endpoints and jobs without code in the services.
- Secrets leave only as HMAC digests; unsigned, expired or replayed commands are dropped.
- A hub that never answers cannot hold the start: every call has a time limit and is retried in
  the background.

**Why it is shaped this way.** Hooks tell what exists, not how much: counts and durations are
metrics. Sending them through hooks would make traffic grow with the work instead of with changes.

**common-u196** common-t678, common-t682, common-t702, common-t727, common-t728, app-t94, app-t99

**common-e1264** common-t704, common-t725, common-t729

**common-d1265** common-t710, common-t730

## A production hub never takes unsigned commands (2026-11-28)

**Situation.** A service listens to the hub's commands over the company broker: log levels,
watched errors, config values. The Secret with `HUB_VERIFY_KEY` was left out of the production
deployment. Anyone who can publish to the broker could now send `logger.levels-changed` with
`{"*":"silent"}` and blind every pod; the start logged one warning nobody read.

**In NestJS.** There is no hub; a team that builds remote log levels or config pushes over a
broker decides by itself whether and how they are signed, and nothing stops an unsigned setup from
going to production.

**What Leyyo offers.** In production (`deployment.environment` is `production`, which it is
until `DEPLOY_ENV` or `NODE_ENV` states the environment, and `IS_LOCAL` is not `true`) a hub area
that listens with no key to check its messages stops the start: `hub.start()` throws
`leyyo.core.hub.signature.required`, with the fix to set `HUB_VERIFY_KEY` (or `HUB_SIGNING_KEY`).
In staging, test and development it stays the warning `leyyo.core.hub.signature.none`; a local
run is quiet. A deployment that forgot `DEPLOY_ENV` too counts as production (2026-12-02). The
scheduler of leyyo/scheduler-mono refuses its commands the same way (`hubSigning.openCommand`)
and says so once at start, while its jobs keep running. A captured command sent again within the
signature's five minutes is refused also when its signature is written another way (padding, the
other base64 alphabet), since a message is remembered by what its signature covers.

```bash
DEPLOY_ENV=production HUB_VERIFY_KEY="$(cat hub.pub.pem)" node dist/main.js
```

**What it brings.**

- A missing key fails the deploy, before the pod takes any command, instead of a warning in a log.
- Staging and development can try the hub before a central application signs anything.
- The error says what to set; its page is `https://leyyo.dev/e-leyyo.core.hub.signature.required/`.

**Why it is shaped this way.** A warning is read after the fact, while an unsigned command channel
is open from the first second. Only production is strict, because only there does a forgotten key
expose real services; a shared HMAC key still passes, with its own warning, since it signs and
checks alike.

**common-u1548** common-t1537, common-t1632, common-t1634, common-t1635

## One HTTP contract for the server and the client

**Situation.** Service A calls service B's REST API. B's controller and A's client must agree on
paths, bodies, statuses and errors, and today they agree only until someone changes one side.

**In NestJS.** `HttpModule` (axios) is untyped and route decorators are server metadata no client
reads. ts-rest (with zod schemas) or nestia's SDK generation tie the two sides, from outside Nest;
nestia does it well, by generating code.

**What Leyyo offers.** `@HttpApi` and its route decorators live in `@leyyo/common-http`, which
belongs to neither side: the controller of leyyo/server-mono extends the contract, the `@Remote`
client of leyyo/http-mono extends the same class, both read the same registry metadata at runtime.

```ts
@HttpApi('/orders')
export class OrderApi {
  @Get('/:orderId')
  @Input(OrderIdDto)
  @Output(OrderDto)
  @Throws(OrderLockedError)
  one(input: OrderIdDto): Promise<OrderDto> {
    return contract(input);
  }
}
```

**What it brings.**

- No generation step and no second schema language: a change to the contract changes both sides.
- An error answer is revived by class on the client (any error class it has loaded, with the
  answered status); `@Throws` lists the route's errors in the contract and in OpenAPI.
- The contract is optional: a service that nobody calls writes one `@Controller` class, as in Nest.

**common-u197** common-t1148, common-t1161, http-t173, http-t120, http-t121, server-t127

**common-e1266** common-t503, common-t504, server-t132

**common-d1267** server-t130

## One input DTO with a source per field

**Situation.** An endpoint takes an id from the path, paging from the query, an idempotency key from
a header, a session from a cookie and a file upload. The client must write each in the same place.

**In NestJS.** `@Param`, `@Query`, `@Body`, `@Headers` arrive as separate method parameters, each
validated on its own; a client knows none of it.

**What Leyyo offers.** One input DTO per route; each field names its source (`@Path`, `@Query`,
`@Header(name?)`, `@Cookie(name?)`, `@Body`, `@Upload({ maxSizeBytes, types, maxCount })`). A field without
one is a path parameter when the path names it, else query for `GET` and `DELETE`, else body.

```ts
class CreateInvoiceInput {
  @Path()
  @Field('leyyo.core.Integer')
  orderId!: number;
  @Header('Idempotency-Key')
  @Field('leyyo.core.PlainText')
  idempotencyKey!: string;
  @Upload({ maxSizeBytes: 5_000_000, types: ['application/pdf'] })
  @Field('leyyo.http.HttpFile')
  attachment!: HttpFile;
}
```

**What it brings.**

- Everything about the input is validated in one walk, with one `ValidationError`.
- The remote client reads the same sources and writes each field where the server expects it.
- Two sources on one field are a conflict found at startup.

**common-u198** common-t1154, common-t1159, http-t169, http-t170, server-t151, server-t154

**common-e1268** common-t1156, server-t220

**common-d1269** common-t1155, common-t1160, http-t174

## Lists with paging and filters by contract

**Situation.** Every list endpoint should page with `limit` and `offset`, correct out-of-range
values instead of failing, answer `{ items, pagination }`, and accept filters without passing
caller input into a query unchecked.

**In NestJS.** Nothing is built in; each team writes its paging DTO, envelope and filter parser.

**What Leyyo offers.** `PageQuery` (`limit` 1 to 100, 20 by default; `offset` from 0; corrected,
never refused), `HttpList<T>` with `HttpList.of(items, { limit, offset, total })` and
`HttpList.type(OrderDto)` for `@Output`, and `HttpFilterRequest` for `POST .../filter`.
`httpListFilter.apply` filters, sorts and pages records in memory against the fields a list allows.

```ts
@Get()
@Input(PageQuery)
@Output(HttpList.type(OrderDto))
list(input: PageQuery): Promise<HttpList<OrderDto>> {
  return contract(input);
}
```

**What it brings.**

- One list shape across services and front ends.
- A field, an operator or a value the list does not allow is a `BadRequestError`; `matches` is left
  out, so a caller's pattern cannot make the server spend its time on one call.

**common-u199** common-t1150, common-t1157, common-t1172, common-t1174, server-t152, doc-t84

**common-e1270** common-t1158

**common-d1271** common-t1173

## API versions in the media type (2026-11-06, rules 2026-11-13)

**Situation.** A route changes in a way old clients cannot take. Both versions must be served on
the same path, and clients written before versioning must not break.

**In NestJS.** Versioning supports URI, header, media type and custom strategies; Nest offers more
strategies than Leyyo.

**What Leyyo offers.** `@Version(n)` on a second method of the contract with the same method and
path; the version travels only in the media types (`Accept: application/json; version=2`). No
version means 1, version 1 is never written, and a version the route lacks is 406 or 415.

```ts
@Get('/:orderId')
@Version(2)
@Input(OrderIdDto)
@Output(OrderV2Dto)
oneV2(input: OrderIdDto): Promise<OrderV2Dto> {
  return contract(input);
}
```

**What it brings.**

- Old clients keep getting byte-for-byte the same answers.
- The server, the remote client and the OpenAPI document (one operation, several media types) read
  the same declaration.

**Why it is shaped this way.** One strategy keeps paths stable and every client the same; message
topics keep their own `dataVersion` instead.

**common-u200** common-t1163, common-t1164, common-t1165, server-t208, server-t209, http-t193, doc-t92

**common-e1272** common-t1166, common-t1168, http-t194

**common-d1273** server-t210

## Texts in layers, from files to a text server

**Situation.** Every package ships its texts (error messages, enum labels), the application
overrides a few, a text server holds the translators' work, and a fix must reach running pods
without a deploy.

**In NestJS.** nestjs-i18n reads translation files, has typed keys and many language resolvers, and
can watch local files. Texts of the packages, a remote text server and changes while running are
the team's own work.

**What Leyyo offers.** `@leyyo/common-i18n` reads `assets/i18n/{language}.json` of every package,
then of the application, then text servers (`i18n.useRemote`), then changes while running
(`i18n.ota.apply`); a later layer wins. `i18n.watch()` follows a Kubernetes ConfigMap. The files
are read at the bootstrap, so a broken one stops the start instead of the first call that looks a
text up (2026-11-21).

```ts
i18n.find('leyyo.entity.OnDelete', 'mark'); // in the call's locale
i18n.find('leyyo.entity.error', 'RecordNotFoundError', { params: { entity: 'order', id: 7 } });
i18n.find('leyyo.entity.OnDelete', 'mark#hint', { language: 'tr' }); // a variation
```

**What it brings.**

- A package's texts come with the package; an application overrides only what it changes.
- A typo fixed on the text server reaches every pod while it runs.
- A test checks that the texts of the packages are complete.

**common-u201** common-t1181, common-t1183, common-t1184, common-t1186, common-t1191, common-t1079

**common-e1274** common-t1182, common-t1192

**common-d1275** common-t1185, common-t1187

## The call's language on every transport, for errors and values (2026-11-14)

**Situation.** A Turkish user calls through a gateway, a broker message continues the work, and an
error comes back. The error and the enum labels must be in Turkish at every hop.

**In NestJS.** nestjs-i18n resolves the language for HTTP and has resolvers for other contexts;
error texts and enum texts are the application's own mapping.

**What Leyyo offers.** `callLanguage` holds the call's language in the context, set from
`Accept-Language` through `languagePolicy`, and is propagated with the baggage. Importing
`@leyyo/common-i18n` makes it the core's error text source: an error class `a.b.Name` is written
with the text `Name` of the root `a.b.error` in the caller's language, with its params.
`@leyyo/i18n-locale` (leyyo/i18n-mono) adds regions, scripts and fallback chains. Both read
`Accept-Language` with `languageTags.rangesOf` of the core (RFC 9110: `q` in any case, a weight
that is no `qvalue` such as `q=2` left out) and spell tags with `languageTags.canonical`
(2026-11-21).

```json
{
  "velo.sales.error": { "OrderLockedError": "{{orderId}} numaralı sipariş kilitli" },
  "velo.orders.OrderStatus": { "new": "Yeni", "paid": "Ödendi" }
}
```

**What it brings.**

- Errors are translated by class, never by a code or a message.
- The same language on HTTP, WebSocket, gRPC, messages and jobs.
- `Content-Language` and dates, numbers and money in templates follow the same locale.

**common-u202** common-t795, common-t802, common-t923, common-t1189, server-t172, caller-t156, grpc-t77

**common-e1276** common-t805, common-t806, i18n-t94

**common-d1277** common-t796, common-t803

## Wrapping any method of a service in order

**Situation.** A team wants its own behavior around service methods: an audit line, a retry for one
partner, a timing metric. It must work on any class, not only on handlers, and several such
decorators on one method must run in a known order.

**In NestJS.** Interceptors wrap route handlers only. Service methods need `@toss/nestjs-aop` or a
hand-written wrapper per decorator, each with its own order and its own idea of `this`.

**What Leyyo offers today.** `defineMethodInterceptor({ fqn, around, after? })` defines a method
decorator the way `defineInterceptor` defines a handler one. `around(call, next)` sees the
instance, its class, the method's name, the arguments and the decorator's options; `next(args?)`
runs the next interceptor, then the method, with other arguments when given, and may be called
again (a retry).

**What it brings.**

- Any class: a service of `@Injectable` or a plain one; `this` is the instance, also when the
  container built it.
- The interceptors of one method run in their written order, the first outermost; `after: [Other]`
  puts one inside another whatever the order.
- The chain is planned once per class and method, not on every call.
- Never silently off: on a static method, which has no instance to plan for, the decorator fails
  as the class is defined (`leyyo.core.method-interceptor.static`).
- The one base `@Retryable`, `@CircuitBreaker`, `@Transactional` and `@Cacheable`
  share, so they agree on order and context.

**common-u203** common-t863, common-t864, common-t865

**common-e1619** common-t1607

## Retries, breakers, transactions and caching on methods

**Situation.** A service method calls a flaky partner, writes to two tables that must commit
together, or reads a record that rarely changes. The team wants to say so with one decorator on
the method, not with a wrapper in every caller.

**In NestJS.** Interceptors wrap handlers only. Service methods need community packages, each with
its own model: opossum for circuit breakers, rxjs `retry` or p-retry, `@nestjs-cls/transactional`
for transactions (mature today), `@toss/nestjs-aop` for method interceptors; Nest's own
`CacheInterceptor` caches handler answers only.

**What Leyyo offers today.** Four decorators on the method interceptor above (2026-11-18):
`@Retryable` of `@leyyo/util-retry` and `@CircuitBreaker` of `@leyyo/util-circuit` (leyyo/util-mono;
`HttpClient` and `@Remote` take a circuit too, leyyo/http-mono), and `@Transactional` with Spring's
propagations over an ambient transaction per connection (leyyo/sql-mono), and `@Cacheable` with
`@CacheEvict` on `@leyyo/cache-aside` (leyyo/cache-mono), keyed by the arguments and by fields of the
call's context such as the tenant. Their stories are in the use cases of those repositories.

**What it brings.**

- The decorators share the order and context of `defineMethodInterceptor` instead of each
  wrapping methods its own way.
- Transactions on the same call scope every transport already ends with `complete` and `fail`.
- Retries with the jitter and `Retry-After` handling of the platform's one retry tool.

**common-u204** util-t169, util-t30, sql-t275, cache-t38, cache-t40, cache-t43

**common-e1278** cache-t39, cache-t45, sql-t276

**common-d1279** util-t170, util-t31, cache-t42

## Developer warnings that can be silenced on purpose (done 2026-11-18)

**Situation.** The framework warns about a mistake that does not stop the code (a config key that
matches no field, an overrider that writes nothing). The team decided to keep it so in one place
(a key still set for an old release, a placeholder overrider) and wants that one warning gone,
with the reason written down, while every other place keeps warning.

**In NestJS.** Startup warnings are plain log lines; silencing one means raising the log level of
its logger, which hides every other warning of it too.

**What Leyyo offers.** Every warning about a developer's mistake is a `DeveloperWarning` with a
dot-case key (`leyyo.core.config.unmatched`, `leyyo.core.override.empty`,
`leyyo.core.security.none`), logged once with the same `where`, `why` and `fix` block as a
developer error. `@Suppress(key, reason)` on the class or the method it is about silences it there:
the warning is logged at `debug` with its reason. The suppression is read from the decorator
metadata, not from a source comment, so it works from `dist` and in bundles. Only warnings can be
silenced (their keys are dot case, the keys of developer errors kebab), a reason is required, and
the same key twice on one target is refused. The size of classes is no longer checked at start:
`leyyo/max-methods` and `leyyo/max-endpoints` of `@leyyo/cli-eslint` check it in the editor,
`leyyo doctor` and CI, silenced with ESLint's own disable comment and a reason.

```ts
@Config(FQN.of('DbConfig'), { prefix: 'DB' })
@Suppress('leyyo.core.config.unmatched', 'DB_LEGACY_URL is still set for the old release')
class DbConfig { ... }
```

A warning that names no class (no security layer, a settings FQN that matches no class, a hub
without signatures, a messaging target outside its policy) is silenced in the settings instead:
`suppress` of `leyyo.core.WarningSettings` in `assets/settings/default.json` maps a key to its
reason. It is checked like other settings (a dot-case key, a reason that is not empty), merges over
the layers and applies while running; for a warning about a class it silences the key everywhere,
so `@Suppress` stays the narrower choice. The type records' warning about a types package of
another major version is a developer warning too (`leyyo.core.types.major.differs`), so it can be
listed the same way.

```json
{
  "leyyo.core.WarningSettings": {
    "suppress": { "leyyo.core.security.none": "an internal tool without users" }
  }
}
```

**What it brings.**

- An exception to a recommendation is visible in the code, with its reason, next to what it
  concerns; the debug log still shows it. One that concerns no class is visible in the settings
  file, with its reason.
- Runtime states (a connection down) stay plain log lines and cannot be silenced this way.
- The start no longer reads source files for `claude-ignore` markers.

**common-u205** common-t874, common-t402, common-t403, common-t409, common-t411, cli-t275

**common-e1280** common-t405, common-t413, common-t779

**common-d1281** common-t406, common-t407, common-t412

**common-d1388** common-t1379, common-t1380 — Middleware that checks the caller by itself (a webhook signature) tagged only `security`: `leyyo.core.security.none` still comes; tag it `secures-itself` too. common-t2105 to common-t2110 — `@Signed()` (or a webhook's signature rule) on a controller and `@Public()` on one of its methods: the method keeps the signature check and asks for no user; before 2026-12-24 it was open to anyone.

## Deprecating an API with versions, days and a replacement (2026-11-28)

**Situation.** A service renames `OrderService.create` to `place` and moves `GET /v1/orders` to
`/v2/orders`. Both must keep working until the next major, every team that still uses them must
hear about it, and API clients must learn the day the old route stops.

**In NestJS.** The JSDoc `@deprecated` tag strikes a use through in the editor, and
`@ApiOperation({ deprecated: true })` marks the OpenAPI document; nothing tells at run time that an
old method or route is still used, and the `Deprecation` and `Sunset` headers are set by hand per
route, if at all.

**What Leyyo offers.** `@Deprecated({ since, removeIn, use?, deprecatedAt?, sunset? })` on a class
or a public member, next to the JSDoc tag. A use (a call, an instance the container makes, an
error of the class made, a DTO field an input carries) is the developer warning
`leyyo.core.deprecated.used`, once per object, with the line of the use and what to use instead.
The versions and days are checked when the class is defined. `deprecations.list()` names every
deprecated object by its FQN; `deprecations.toHeaders(options)` gives a route's headers:
`Deprecation: @<epoch seconds>` (RFC 9745), `Sunset: <IMF-fixdate>` (RFC 8594) and
`Link: </v2/orders>; rel="successor-version"` (RFC 5829) when `use` is a path.

```ts
/** @deprecated Use place; removed in 3.0. */
@Deprecated({ since: '2.4', removeIn: '3.0', use: 'OrderService.place' })
create(input: OrderInput): Promise<Order> { ... }
```

**What it brings.**

- The teams still using an old method or field see it in their own logs, with the replacement, before the
  version that removes it.
- Clients read the deprecation and its sunset from the standard headers, from one declaration.
- The manifest, the site and `leyyo doctor` list what is deprecated without reading source text.

**Why it is shaped this way.** A route deprecated by versions only sends no header: the headers
carry days, and a guessed day would tell clients something untrue.

**common-u1560** common-t1546, common-t1547, common-t1551, common-t1552

## Checks compiled into one function (planned, todo [65])

**Situation.** A hot endpoint takes a large DTO thousands of times a second; walking it field by
field costs more than a compiled check would.

**In NestJS.** typia compiles checks ahead of time and is faster than Leyyo's walk today.

**What Leyyo plans.** A class's checks compiled into one function at its first use, as ajv and
typia do, fitting the lazy design of the type records. Until then typia is faster. Not available
yet.

**What it will bring.**

- The same rules and paths, at the speed of compiled code.
- Nothing compiled at startup: only the DTOs that are used.

**common-u206**

## A data protection key ring

**Situation.** Cookies, tokens and sensitive fields are encrypted with a key; the key must rotate
without breaking what was encrypted with the old one, and live in a store, not in an environment
variable of every pod.

**In NestJS.** Nothing is built in; teams use Node's `crypto` with their own key handling.

**What Leyyo offers today.** leyyo/protect-mono (2026-11-18): a key ring after ASP.NET Core's Data
Protection API, kept in a store under a master key, that rotates on its own, with protectors per
purpose. Cookies and CSRF tokens of leyyo/caller-mono use it when it is set up, and `@Encrypted`
fields of leyyo/entity-mono are kept unreadable at rest with it. Their stories are in the use cases
of those repositories.

**What it brings.**

- Rotation as a feature, not a migration.
- One way to protect values across the caller and entity packages.

**common-u207** protect-t14, protect-t22, protect-t23, protect-t26, caller-t77, entity-t139, protect-t44

**common-e1282** protect-t17, protect-t28, caller-t79

**common-d1283** protect-t33, protect-t34, entity-t138

## Context fields, config keys and error texts checked while typing (2026-11-18)

**Situation.** A context field typed `'text'` (renamed to `leyyo.core.PlainText` on 2026-11-17)
fails only when the field is first set; a required config key missing from `.env` fails the start;
an error class without its English text answers with its own message until a test or `leyyo
doctor` notices. All three are found late, though the editor has everything to say it at once.

**In NestJS.** The editor knows the types of TypeScript and nothing more: `ConfigService` keys are
strings, nestjs-i18n's typed keys need a generated file, and nothing ties an exception class to a
translation.

**What Leyyo offers.** The areas bring their editor features to `@leyyo/cli-ts` through
`"leyyo": { "editor" }`: `@leyyo/core/editor` completes the types of a `defineAslRules` schema and
warns on one nobody defines (`leyyo.ctx.type`), completes the prefix of a `@Config` section and
warns on a required key in neither `.env` nor `.env.example` (`leyyo.env.missing`, with a fix that
adds it); `@leyyo/common-i18n/editor` completes the roots and keys of `i18n.find` and warns on an
exported error class without its text in `en.json` (`leyyo.i18n.error-text`), with a fix that
inserts it. They read the program, the env and text files and the manifests of the dependencies;
nothing of the runtime is loaded into the editor.

**What it brings.**

- Typos of type names, env keys and text keys show where they are written, not at the start.
- The texts of new error classes are written with the class, so `txt.1.5` holds without a round of
  `leyyo doctor`.

**common-u208** common-t479, common-t480, common-t482, common-t483, common-t1175, common-t1176, common-t1178, cli-t369

**common-e1284** common-t484, common-t487, common-t1177

## Contract names the same on every run (2026-11-26)

**Situation.** A service publishes its OpenAPI document, its AsyncAPI document and its GraphQL
schema, and clients generate code from them. A class without an FQN used to get a number
(`View_1`, `OrderDto$3`, `Order001`) that depended on the order modules were loaded, so a
regenerated client changed for no reason, and two classes of one name hid behind `_2`.

**In NestJS.** `@nestjs/swagger` names a schema by its class name. Two DTOs of one name in two
modules overwrite each other in `components.schemas` without a word, and a generic answer needs a
hand-written class per item type to get a name at all.

**What Leyyo offers.** `contractNames` of `@leyyo/core` names every class a contract meets: by its
FQN; a class the framework makes (an entity's view, a mapped type, the inputs of `EntityApi`) by a
name derived from its source (`velo.orders.OrderView`, `velo.orders.PartialOrderDto`); a class
without an FQN by its class name, with the developer warning `leyyo.core.fqn.missing` once per
class (its fix: `@Fqn(FQN)`). An error sent over the wire without an FQN gets the same warning.
Two types with one name in one contract are the developer error
`leyyo.core.contract.name-clash`, naming both and where they were met. The OpenAPI and AsyncAPI
documents and the GraphQL schema all name through it.

**Why.** A name in a contract is an interface with every client; it must not move when the code
is loaded in another order, and a clash must stop the build instead of shipping two types under
one name.

**common-u1405** common-t1393, common-t1394, common-t1396, common-t1397, common-t1399, common-t1403, doc-t46, doc-t126, doc-t127, graphql-t117, graphql-t204, entity-t600

**common-e1406** common-t1395, common-t1398, common-t1400, common-t1402, common-t1404, doc-t124, doc-t125, graphql-t205, entity-t601, entity-t602

**common-d1407** common-t1401, doc-t113, doc-t123, graphql-t116, graphql-t118 — Two classes named `CustomerDto` in two packages without FQNs: Leyyo refuses the document; in Nest one schema silently replaces the other

## The `$` params of an error stay on the server (2026-11-26)

**Situation.** An error carries reserved params of its own: `$status`, `$group`, the key of a
developer error. They are how the error tells the server what to answer, not data for the
caller. A refused input (422) or a filter of a field that is not filterable (400) used to send
`$status` inside `params`, so every client saw a field it should never read, and a client written
against it would break when the server changed how it keeps the status.

**What Leyyo offers.** `toPublicJSON` leaves every `$` param out, in one place, so the body of an
HTTP answer, a gRPC failure, a GraphQL error, a WebSocket frame, a server-sent `error` event and a
hook reply all lose them alike. The status travels where a transport keeps it: the HTTP status,
the gRPC code, `status` of the GraphQL extensions, and now `status` of the error answer itself
(`ErrorResponse.status`) and of a failed hook reply, for transports without a status of their own.
`reviveError(json, status?)` takes the status the transport received, so a caller that does not
know the error's class still keeps a client status; a `$status` in the params of a peer on an
older core is still read.

**Why.** A field of the wire is a contract; a reserved param is the error's own and may change
with the server. One place to leave them out means no transport can forget it.

**common-u1412** common-t1408, common-t1409, common-t1410, common-t1411, graphql-t199

**common-d1413** common-t1408 — An error answer never carries the server's own bookkeeping (`$status` inside `params`); in Nest an `HttpException` sends whatever object it was given

## One application on Node.js and on an edge runtime (2026-11-27)

**Situation.** A service built on Leyyo may later have to run where there is no file system, no
process signals and no `node:crypto`: Cloudflare Workers, Deno Deploy, Vercel Edge. A framework
that reads its texts and settings with `fs`, reads the host name when it loads, signs with
`node:crypto` and listens to `SIGTERM` itself cannot follow; the application would be rewritten.

**What Leyyo offers.** Every runtime-bound need of the core sits behind a port whose Node.js side is
the default and does what the core always did: shipped files through `packageAssets.source`
(`nodeAssetSource`, or `BundledAssetSource` with the files of the bundle), the system values read
on first use with `instance` naming the pod and `runtimeInfo.use(...)` for what a bundle cannot
read, the hub signatures on WebCrypto (async), signals, exit, fatal errors and uptime through
`processHost` (`isolateProcessHost` on an edge runtime), and `config.load({ env })` for the
variables a Worker gets with its first request. The doc viewers read their files the same way.

**Why.** Made before 1.0, each of these is an additive port; made after, each would change a public
type. A Node.js application sees nothing new.

**common-u1444** common-t1430, common-t1431, common-t1432, common-t1433, common-t1434, common-t1435, common-t1436, common-t1437, common-t1438, common-t1439, common-t1440, common-t1441, common-t1442, common-t1443, app-t161, app-t162, doc-t136

## Work after the answer, on Node.js and at the edge (2026-11-28)

**Situation.** A call writes an audit entry that the answer need not wait for, and a connection
that is down is tried again every few seconds. On Node.js both are a promise nobody awaits and an
unref'd timer. On Cloudflare Workers the isolate runs only while it answers: the audit write is cut
off and the timer never fires. At a deploy, the shutdown hook closes the audit store while the last
call's write is still running.

**In NestJS.** Fire-and-forget promises and `@nestjs/schedule` intervals are plain Node.js timers;
there is no `waitUntil`, nothing counts the work still running, and the shutdown hooks close what
it uses.

**What Leyyo offers.** `asl.defer(promise)` hands the work to the platform's `waitUntil` the call
was opened with (`asl.run(kind, fn, { waitUntil })`), else to the host. `backgroundWork.every`
and `retryLater` run on `nodeBackgroundWorkHost` (unref'd timers) or on
`isolateBackgroundWorkHost`, where they wait for `backgroundWork.runDue()` at the next call or a
platform cron. Failures are logged with the work's name, never unhandled; a loop still running
skips its turn. `backgroundWork.pending` and the gauge `background_work_pending` count the
deferred work, and `lifecycle.stop()` waits for it before the shutdown hooks, within its share of the stop,
then logs what is left.

```ts
asl.defer(this.audit.write({ action: 'order-placed', id: order.id }));
backgroundWork.every('com.acme.rates.refresh', 60_000, () => rates.refresh());
```

**What it brings.**

- The same code runs on Node.js and in an isolate; only the entry picks the host.
- An audit write deferred by the last call is not cut by the shutdown.
- A stop never hangs on work that never ends.

**common-u1558** common-t1542, common-t1543, common-t1544, common-t1553, common-t1554

## One scheduled entry point for every platform cron (2026-11-28)

**Situation.** A service runs its scheduled jobs and its retry loops on timers. Moved to a Worker,
or run as a Kubernetes CronJob, there are no timers between invocations: the platform calls a
`scheduled` handler, or starts a container, once per tick.

**In NestJS.** `@nestjs/schedule` runs on timers inside the process; a CronJob or a Workers
`scheduled` handler is wired per project, calling each job by hand.

**What Leyyo offers.** Packages add their rounds to `scheduledRounds` at bootstrap; the platform
hands each tick to `scheduledRounds.run({ at, cron, deadline, waitUntil })`. Every round runs at
once in a `cron` context of its own, with the due loops and retries of `backgroundWork`; a round
that fails is logged and reported while the others go on, and the call never rejects. The
`ScheduledReport` says how each round ended.

```ts
async scheduled(controller, env, ctx) {
  await scheduledRounds.run({ at: new Date(controller.scheduledTime), cron: controller.cron, waitUntil: ctx.waitUntil.bind(ctx) });
}
```

**What it brings.**

- One line of wiring per platform, whatever packages add rounds.
- One failing round never stops the others, and the report tells which failed.

**common-u1559** common-t1545

## A Workers `scheduled` handler drives every package's loops (2026-11-28)

**Situation.** A service on Cloudflare Workers has nightly jobs, delayed jobs (a reminder 24 hours
after a sign-up), webhook deliveries with retries and an outbox relay. On Node.js each runs on a
timer of its own; in an isolate no timer survives the answer, and nothing ends a round still
writing when a pod stops.

**In NestJS.** `@nestjs/schedule`, BullMQ workers and hand-written relays each keep their own
timers; a `scheduled` handler has to know every package and call each by hand, and the shutdown
hooks close a store under a round still writing.

**What Leyyo offers.** The packages add their rounds to `scheduledRounds` at bootstrap:
`leyyo.scheduler` (the jobs due in the minute), `leyyo.delayed` and `leyyo.webhook` (with
`isTimed: false`), `leyyo.entity.loops` (the relay and the trash purge). The handler calls only
`scheduledRounds.run({ at, cron, deadline, waitUntil })`. A minute a timer already ran is not run
twice. On a long-running pod the same packages defer the rounds, sweeps, wakes and writes a stop
must not cut, so `lifecycle.stop()` waits for them before the shutdown hooks close the stores.

```ts
async scheduled(controller, env, ctx) {
  await scheduledRounds.run({ at: new Date(controller.scheduledTime), cron: controller.cron, waitUntil: ctx.waitUntil.bind(ctx) });
}
```

**What it brings.**

- One line of wiring for every package the application imports, the same on Workers and in a
  Kubernetes CronJob.
- The same code runs on a pod with timers and in an isolate with ticks, without running a job
  twice.
- A deploy never cuts a round, a sweep or a heartbeat write halfway.

**common-u1569** common-t1553, common-t1554, scheduler-t273, delayed-t75, delayed-t76, webhook-t133, scheduler-t274, scheduler-t275, delayed-t77, webhook-t134, flow-t223, bucket-t298, caller-t234, file-t133, app-t173, vector-t233, entity-t651, document-t219

## A small body cannot unmask the logs (2026-11-27)

**Situation.** A DTO marks `salary` and `diagnosis` with `@Pii()` and keeps `meta: unknown` for
pass-through data. An attacker sends the two values with `meta` nested 4,000 arrays deep, 8 KB in
all, and the handler logs the DTO.

**In NestJS.** Nothing masks a DTO's fields in logs; whatever the logger serializes is written, and
a deep value is left to the logger.

**What Leyyo offers.** The log copy goes 64 levels into objects and writes deeper ones as `[Deep]`;
a copy that throws (a pipe, a getter, a Proxy) writes `[Unreadable]` for that field. The masked
fields stay masked whatever sits next to them.

**Why it is shaped this way.** `unknown` fields and `allow` extras are kept as they came, so the
walk's `INPUT_MAX_DEPTH` never sees them; a fallback to the raw value was the one way around the
masks.

**common-u1472** common-t1464, common-t1465

## An entity reference is read one level deep (2026-11-27)

**Situation.** A `string` field takes `{ "id": 5 }` as `"5"`, so a client may send the reference
it read. An attacker sends `{ "id": { "id": … } }` 12,000 levels deep, about 80 KB.

**In NestJS.** class-validator's `@IsString()` refuses an object; there is no reference to unwrap.

**What Leyyo offers.** The cast unwraps `{ id }` once, and only when the id is a string, a number or
a bigint; anything else is a validation error at the field's path, a 422.

**Why it is shaped this way.** The unwrapping recursed outside the walk's depth limit and overflowed
the stack: a 500 from 80 KB.

**common-u1473** common-t1466, common-t1467

## One input, at most a hundred problems (2026-11-27)

**Situation.** A 1 MiB body of `Array<Array<number>>` holds 250,000 `"x"`, each one wrong.

**In NestJS.** class-validator collects every error too; `stopAtFirstError` stops at the first
error of each property, not of the input.

**What Leyyo offers.** `INPUT_MAX_ISSUES` (100) counts type problems and broken rules together; at
the limit the walk stops and the `ValidationError` ends with a `TooManyIssuesError`. A
`MultipleError` joins the stacks of five items and counts the rest.

**What it brings.**

- A hostile body costs milliseconds, not 2.2 s of CPU per request.
- A logger that reads the error's stack or JSON gets a few kilobytes, not a 322 MB string.
- A client still sees the first hundred problems and knows the rest was not checked.

**Why it is shaped this way.** `maxItems` limits each collection, not the total; only a count per
walk bounds the work. A union's trial of a member stops at its first problem, as it fails on any.

**common-u1474** common-t1468, common-t1469, common-t1470, common-t1471

## Drivers keep their shared tests without shipping Vitest (2026-11-28)

**Situation.** Every cache driver must pass the same tests, so the cache base ships them for the
drivers and for a project's own driver. A test needs Vitest; a package that exports it declares
Vitest, and an application installed with `npm ci --omit=dev` still pulls a test runner into
production through the base.

**In NestJS.** There are no shared driver tests: each community driver writes its own, and a
helper that imports Jest stays in the driver's tests or ends up as a dependency of the package.

**What Leyyo offers.** The suites that import Vitest live in a package of their own per
monorepo, `@leyyo/<name>-testing` (`workspaces/testing`), which a driver or an application takes
as a dev dependency next to Vitest:

```bash
npm install --save-dev vitest @leyyo/cache-testing
```

```ts
import { cacheSuite } from '@leyyo/cache-testing';

cacheSuite(1, (prefix) => CacheRedis.create(prefix).configure({ url, prefix }).attach());
```

No other published package declares Vitest, except the test kit `@leyyo/test`. `@leyyo/<x>/testing`
of a base keeps the memory drivers, fakes and helpers, which need no Vitest. `@leyyo/cli-eslint`
counts `workspaces/testing/src` as test sources (`node:assert` and `$test` calls are allowed
there), and `leyyo doctor` marks a `-testing` package `stable`, like a `-types` package.

**What it brings.**

- A production install carries no test runner, whichever leyyo packages it uses.
- Every driver, also one written outside Leyyo, still runs the same tests as the drivers of the
  monorepo.
- One import tells a reader that the file is a test: the package name says it.

**common-u1570** cache-t46, sql-t25, cli-t433, cli-t554

## Icons and colors of enum values, in their definition (2026-11-30)

**Situation.** A country is shown with its flag, an order status as a colored badge. The values
are a literal or an enum, not records, so there is no table to keep an icon or a color in; each
front end hard-codes its own map from value to icon, and the maps drift apart.

**What Leyyo offers.** The definition gives its values display fields, the same keys a record's
`DisplayLookup` has:

```ts
defineLiteral(CountryItems, FQN.of('Country'), {
  display: { TR: { icon: 'flag-tr', bgColor: '#e30a17' }, DE: { icon: 'flag-de' } },
});
```

`valueDisplays.of(list)` reads them; the views of leyyo/entity-mono fill an enum field with them
next to its text, the GraphQL lookup type of the list implements `DisplayLookup`, and `leyyo extract`
writes `type CountryLookup = DisplayLookup<Country>`.

**Why this shape.** Whether a list is on `DisplayLookup` follows from the definition, as an
entity's lookup follows from its sources: an extra flag could only repeat it or disagree with it.
The fields are checked when the list is defined (a key that is not a value, an unknown field), so
a typo fails at start, not as a missing icon on a screen.

**common-u1588** common-t1584, common-t1585, common-t1586, common-t1587, entity-t655, entity-t656

## A core that loads as a few files (2026-11-30)

**Situation.** A service scales out under load, a function platform starts a process per burst, a
developer restarts the server after every change. Each of those starts pays for loading the
framework before the first line of the application runs, and for a framework of many small modules
that cost is mostly the number of files Node.js has to find, read and link, not the code in them.

**In NestJS.** The packages ship as tsc writes them, a file per source file; an application that
wants fewer files bundles itself (webpack, `nest build --webpack`) and keeps that build working.

**What Leyyo offers.** `@leyyo/core` ships as bundled ES modules: one file per entry of its
`exports` (`.`, `./testing`, `./editor`), the isolated worker and the chunks they share, with the
declarations beside them and linked source maps that carry the sources. Nothing changes for the
application: it imports `@leyyo/core` as before and builds with `tsc`.

```ts
import { lifecycle } from '@leyyo/core'; // 25 ms instead of 63 ms

await lifecycle.start();
```

Measured on 2026-11-30 (Node.js 26, Apple silicon, 20 fresh processes, median): the import of the
core went from 63 ms to 25 ms, and a fresh `leyyo new` application answers its first request after
145 ms instead of 184 ms. The tarball holds 260 files instead of 679.

**Why this shape.** The cold start was the number of files, about 200 modules at the start, so
the fix is fewer files, in the package that every application loads; the other packages keep
tsc's output. Loading the optional groups of the core on their first use was measured too, with
all of them stubbed out: at most 2.7 ms more, for an API that would have to wait or fail after the
start, so it was not done. Three things follow from the bundle and are checked: the files under
`dist/` are chunks now, so only the `exports` reach the code (they were the API before too); a
second copy of the core fails with `leyyo.core.package.duplicate` before it defines anything,
wherever the bundle starts; and a stack trace names the source files with
`node --enable-source-maps`.

**What it brings.**

- A new pod, a function or a restarted dev server answers sooner, with no build step of the
  application's own.
- The FQNs, the class names and the assets are those of the sources: a test bundles the core and
  compares them.

**common-u1589** common-t1579, common-t1580, common-t1581, common-t1582

## Two editors, one record: `If-Match` and `ETag` from the revision (2026-12-02)

**Situation.** Two support agents open the same order in the admin screen. The first saves a new
address; the second, still looking at the old one, saves a note a minute later and sends the whole
form back with `PUT`. The address of the first is gone, and nobody noticed. A mobile client also
reads the same product every few seconds and downloads it again each time.

**In NestJS.** Nothing in the framework: the `ETag` of Express is a weak hash of the body, which
`If-Match` never matches (it compares strongly), and a write with `If-Match` is not checked at all.
Each service writes its own version column, its own header parsing and its own 412, and the read
and the write are two steps unless it writes the conditional update by hand.

**What Leyyo offers.** Every single record an entity route answers (`GET /:id`, create, `PUT`,
`PATCH`, clone) carries a strong `ETag` of the record's revision, `"rev-3"`. `GET /:id` with an
`If-None-Match` that names it is 304 without a body. `PUT`, `PATCH` and `DELETE` with `If-Match`
write only while the record is at a revision it names, else 412 (`RevisionPreconditionError`); a
missing record is 412 too, as RFC 9110 says. Without the header a write behaves as before
(`?revision` stays, a stale one is 409).

**Why it is shaped this way.** The repository already counts a revision on every write and checks
it in the write's own transaction, for updates and now for the trash and the delete too, so the
header only names that revision: the check and the write stay one step, on every store. The tag
is the revision, not a hash of the body: a client sends back what it read, and the server reads
the revision out of it without reading the record first; a hash could not be turned back into
one.

**What it brings.**

- A lost update becomes a 412 the client can act on: read again, merge, send again.
- A client polling a record pays a 304 instead of the record while nothing changed.
- The same contract is typed on the remote (`ifMatch`, `ifNoneMatch` on the inputs), so a service
  calling another one writes conditionally too.

**common-u1638** entity-t682, entity-t683, entity-t684, entity-t685, entity-t686, entity-t687

## One list, the fields each screen needs: `Prefer: view=` (2026-12-03)

**Situation.** The mobile app shows orders as cards (number, status, total); the desktop admin
shows a wide table of the same orders. Both call `GET /orders`. Either every screen downloads every
field, or the service grows a route per screen, or every client repeats a long `fields=` list that
breaks when a field is renamed.

**In NestJS.** Nothing in the framework: a query parameter or a header is read by hand in each
controller, mapped to a select, and the list of fields lives in the client.

**What Leyyo offers.** An entity names its views in code, `@EntityView('card', { fields, orderBy })`,
checked when the class is defined. A client asks for one with the standard header `Prefer:
view=card` (RFC 7240) on the list and filter routes; the answer reads only the view's fields (and
the id), takes the view's order when the call gives none, and says `Preference-Applied:
view=card`. An unknown view is ignored, as a preference may be. Settings and the hub may override
a view or add one at run time (class < settings < hub), a wrong one skipped with a warning.

**Why it is shaped this way.** The view belongs to the entity, so it is checked against the
entity's fields once, at the start, not at every call. A preference, not a parameter: a server that
does not know the view still answers the plain list, and caches keep the answers apart
(`Vary: Prefer`). The header is read once, by `httpPrefer` of `@leyyo/common-http`, so any package
can give a preference its meaning without depending on the server.

**What it brings.**

- One route serves every screen, each with the fields it shows.
- A renamed field fails the start, not a client in production.
- A managing server can change what a view reads without a deploy (`canChangeFromHub`).

**common-u1753** entity-t766, entity-t767, entity-t768, entity-t769, entity-t770, entity-t771, common-t1744

## The whole app closed once, the open routes named (2026-12-03)

**Situation.** A service has forty routes; three are public (a price list, the stations, a health
page). A developer adds a forty-first and forgets to say who may call it.

**In NestJS.** A global guard (`APP_GUARD`) closes everything and `@Public()` with a custom
decorator opens routes one by one; without the global guard a forgotten route is open.

**What Leyyo offers.** The same default, built in: security is put on the app once
(`pipeline.use(registry.get(Authenticate))`), controllers and routes inherit it, and only the open
routes take `@Public()`, on the class or the method. A route with no security at any level is
closed in production and staging and warned about at the start (`leyyo.server.route.unsecured`).
`leyyo g controller --public` writes `@Public()`; without it the generator says the routes are
closed until something says who may call them.

**Why it is shaped this way.** There is no app-wide `@Public` (decided 2026-12-03): opening every
route by default would make a forgotten one public with no warning, the costliest mistake to find
late. Closing by default turns it into a 500 on the first call and a warning at the start.

**What it brings.**

- A forgotten route stays closed instead of open.
- The open routes are visible in the code, one decorator each.
- The start lists every route that says nothing, before a user finds it.

**common-u1754** cli-t711, server-t261

## Records that are no entities, on the same stores (2026-12-07)

**Situation.** A service has features that keep state without being entities: the lease of a lock,
a job that waits, a webhook delivery, a session, the parts of an upload. Each wants to run on the
database the service already has. While the record stores lived in leyyo/entity-mono, a service
that only wanted a lock on PostgreSQL installed the entity package and everything it brings.

**In NestJS.** Each library picks its own backend: BullMQ needs Redis, a session store its own
adapter, a lock library another one. The service runs a second and a third store beside its
database, or the team writes a table and its statements per feature and per database.

**What Leyyo offers.** The record stores and their drivers are an area of their own,
leyyo/record-mono: `@leyyo/record` (`RecordStore`, `recordStores`, `RecordStoreHost`) with one
driver per database, and `RecordCollection`, a typed collection of system records with writes by
revision, `upsert` and `modify`, queries on indexes, claims, expiry and the store's clock. A
feature's store (`@leyyo/lock-records`, `@leyyo/delayed-records`, `@leyyo/webhook-records`, ...)
depends on `@leyyo/record` only. `@leyyo/entity` builds its repositories on the same stores, so a
service attaches one store by name and both find it.

**Why it is shaped this way.** The records of these features have one shape (a key, a revision, a
few indexed fields, a JSON body) and their queries are known before they run, so one contract fits
them all and each database implements it once, instead of every feature implementing every
database. The direction is one way: entity depends on record, never the other way round.

**What it brings.**

- A lock, a delayed job or a session on the service's own database, without the entity package.
- One driver per database for every feature and for the entities; a new database is one package.
- The same health check (`record-store-<name>`), schema step and start check for all of them.

**common-u1786** entity-t385, entity-t700, entity-t801

## Connections open side by side at start (2026-12-14)

**Situation.** A service opens a database, a broker and a cache at start; one after another the
start takes the sum of their handshakes, though none needs another.

**In NestJS.** `onModuleInit` hooks of one module run one after another, awaited in turn; running
them together means one provider that opens everything with `Promise.all`.

**What Leyyo offers.** A hook says `concurrent: true`; the concurrent hooks next to each other in
the dependency order run together when none depends on another (an injection, `after`, `before`),
and any other hook keeps its place between them. Stops stay one after another.

```ts
@OnBootstrap({ concurrent: true })
async open(): Promise<void> {
  await this.pool.connect();
}
```

**What it brings.**

- A start as long as its slowest connection, not the sum of them, by one option per hook.
- Code that relies on the order without saying it keeps it: only marked hooks move.

**common-u1934** common-t1927, common-t1928

## The graph of an application, for tools and people (2026-12-14)

**Situation.** A developer new to a service, or a review tool, wants to see what injects what,
which units bring which classes, which middleware sits where and which class serves each route.

**In NestJS.** nestjs-spelunker or the paid Nest Devtools read the module graph.

**What Leyyo offers.** `appGraph.of()` gives the providers, their injections, the units and
their entries, the middleware and the routes as plain JSON; `appGraph.toMermaid(graph)` draws it.
A package adds what only it knows with `appGraph.contribute(...)`, as `@leyyo/server` does for
its routes.

**What it brings.**

- One call, no extra package; the JSON feeds a tool, the Mermaid a README or a review.
- Lazy controllers show as entries until they load, so the graph never loads them.

**common-u1935** common-t1929, common-t1930, server-t598

## Field errors from a check that reads the database (2026-12-14)

**Situation.** An order's lines must be in stock and its coupon still valid; both are looked up,
and the client wants every wrong field in one 422, as for a wrong type.

**In NestJS.** An async class-validator constraint runs a query per field and per line, or a
service throws one `BadRequestException` for the first problem.

**What Leyyo offers.** An enricher of `stage: 'input'` fetches by the checked DTO once (all the
lines in one call); input checks add field errors to `ctx.get(FIELD_ISSUES)`, and the call ends
with one `ValidationError` holding all of them, each with its path, in the body of the input
pipeline. The repositories of `@leyyo/entity` hand the same `FieldIssues` to their write hooks.

```ts
inStock.setCallback((ctx) => {
  ctx.input.lines.forEach((line, index) => {
    if ((ctx.get(STOCK).get(line.sku) ?? 0) < line.quantity) {
      ctx
        .get(FIELD_ISSUES)
        .add(`$.lines[${index}].quantity`, new OutOfStockError({ sku: line.sku }));
    }
  });
  return true;
});
```

**What it brings.**

- One query per check, not per line; one 422 with every field, as the front end shows it.
- A wrong type still stops before any fetch, so a check never reads an unchecked input.

**common-u1936** common-t1931, common-t1932, common-t1933

## A message that is not worth running late

**Situation.** A service publishes "send the one-time code" or "refresh the price of this cart": an
hour later, after a broker outage or behind a backlog, running it is useless or harmful. A request
says how long its caller waits (`Request-Timeout`), but a message waits in a broker or a queue for
a time nobody knows when it is written.

**In NestJS.** Nothing: a handler compares a timestamp of its own payload by hand, or the broker's
own time to live is set per driver (a RabbitMQ `expiration`, an SQS retention), each with its own
unit and meaning.

**What Leyyo offers.** A message carries a time, not a time left: the `Deadline` header, ISO 8601
in UTC. The publisher gives it for that message; the deadline of the call that publishes is never
taken over, since a job enqueued by a request is meant to outlive it. At delivery the transport
reads it into the deadline of the call, so `callDeadline.signal` and the outgoing calls'
`Request-Timeout` follow it, and a message past it is not run.

```ts
const headers: Record<string, string> = {};
callDeadline.toMessage(headers, new Date(Date.now() + 60_000)); // Deadline: 2026-12-19T10:15:00.250Z

// at delivery, in the transport
if (callDeadline.fromMessage(message.headers) === 0) {
  return; // past its deadline: not run
}
```

**What it brings.**

- One header and one meaning for every broker and queue, next to the driver's own time to live.
- The handler of a message stops with its deadline like the handler of a request: one signal.

**Why it is shaped this way.** `Request-Timeout` is the time left when it was written; read at
delivery it would grow by the time the message waited, so a message needs a point in time, and
both sides need clocks that agree within the precision they care about. The core gives the header,
its writing and its reading; the publish option belongs to each transport.

**common-u2030** common-t2028, common-t2029

## At parity with NestJS

Some features of these packages work about as well in Nest, natively or with a well-known package,
and need no story of their own:

- `Preset` and `applyDecorators`; view and validation groups (`defineView`, `defineGroup`) and the
  groups of class-validator and class-transformer.
- Mapped types (`PartialType`, `PickType`, `OmitType`, `IntersectionType`) and
  `@nestjs/mapped-types`; Leyyo's also carry PII marks, views and groups.
- One error class per HTTP status and Nest's built-in exceptions.
- Logs as text on a developer machine and JSON on a server, with lines held until the setup is
  verified, and `ConsoleLogger`'s json mode with `bufferLogs`.
- `compileHandler` as the transport-neutral core of every handler, and Nest's enhancers.
- File uploads with limits (`@Upload`) and Nest's `FileInterceptor`; `@Status` and `@HttpCode`.

**common-u209** common-t625, common-t469, common-t862, common-t705, common-t1003, server-t154

## A sign-in that keeps the session an attacker set (2026-12-14)

**Situation.** A shop keeps the cart in a cookie session from the first visit. An attacker gets a
session id into the victim's browser (a link of an app that takes the id from the address, a
shared machine, a sibling subdomain of old). The victim signs in, the application writes the user
into that session, and the attacker, who knows the id, is now signed in too (session fixation,
OWASP).

**In NestJS.** express-session has `req.session.regenerate(callback)`; nothing tells the
developer who forgets it at the sign-in, and the hole shows only in a penetration test.

**What Leyyo offers.** `sessions.signIn(ctx)` gives the session a new id at the sign-in and marks
it signed in; the old id is gone. A call that ends with `caller.userId` on the anonymous session it
brought, with its id unchanged, logs the developer warning `leyyo.caller.session.fixation` once,
with the fix, on the developer's machine and in the tests.

```ts
@Post('/sign-in')
@Input(SignInDto)
async signIn(input: SignInDto, ctx: HandlerContext): Promise<void> {
  const user = await this.users.check(input);
  sessions.signIn(ctx);
  sessions.of(ctx).set('userId', user.id);
}
```

**What it brings.**

- The sign-in step named for what it is, not a `regenerate` to remember.
- A forgotten step is found by the developer, not by an attacker.

**caller-u395** caller-t393, caller-t394

## A WebSocket opened from another site with the user's cookies (2026-12-14)

**Situation.** A trading app keeps its users signed in with a session cookie and streams orders
over a WebSocket. A page on another site opens `new WebSocket('wss://app.example/ws')`: the
browser sends the app's cookies with the upgrade, and the page reads and writes the user's
socket (cross-site WebSocket hijacking). The upgrade is a GET, so CSRF tokens and checks of the
methods that change something do not see it.

**In NestJS.** The gateway gets the handshake; checking `Origin` is left to the application
(`verifyClient` of ws, `allowRequest` or `cors` of Socket.IO), and a gateway without it accepts
every page.

**What Leyyo offers.** With `@CallerOriginCheck()` on and `CALLER_ORIGIN_SHOULD_REFUSE=true`, a
WebSocket from a host that is not in `CALLER_ORIGIN_KNOWN` is refused with `UnknownOriginError`
(403), at the connection and at every message; a client that is no browser sends no `Origin` and
passes. `CALLER_ORIGIN_SHOULD_ALLOW_ONLY_KNOWN=true` holds every call to the same list.

```text
CALLER_ORIGIN_KNOWN=*.app.example
CALLER_ORIGIN_SHOULD_REFUSE=true
```

**What it brings.**

- The socket hole closed by the same list of hosts as the HTTP calls, without code per gateway.
- An allow-list for every call when a service has only its own front ends.

**caller-u400** caller-t398, caller-t399

## A JSON Patch beside a merge patch on one route: `@InputFor` (2026-12-18)

**Situation.** `PATCH /bikes/:id` takes a JSON Merge Patch (an object) and a JSON Patch (an array of
operations), told apart by `Content-Type` (RFC 5789). One input type cannot be both, so the route
of `@leyyo/entity-http` took the array past its input pipeline with an interceptor that called the
handler itself: the input checks, the enrichers and the interceptors of the route never saw a
JSON Patch.

**What Leyyo offers.** `@Input(MergePatchDto) @InputFor('application/json-patch+json', JsonPatchDto)`:
the server picks the type by the media type of the body, and the call goes through the whole input
pipeline with it. `JsonPatchDto` reads the id from the path, `?revision` and `If-Match` as every
write does, and the whole body with `@Body({ whole: true })`. The interceptor is gone
(entity-t971).

**Why this way.** A second type per media type keeps every rule of the route in force for both
bodies, and an API document lists each media type with its own schema; a union type would accept
an array in a merge patch and an object in a JSON Patch.

## A handler that answers its entity (2026-12-18)

**Situation.** `return this.repo.get(id)` sends the stored record: a password hash, a tenant, a
flag of the back office, and every field added to the entity later, unnoticed.

**What Leyyo offers.** `@leyyo/server` warns at mount (`leyyo.server.route.output.entity`,
server-t643) of a route whose answer type is an entity or holds one (`HttpList<Bike>`); the route
runs as usual. The core knows no entities: a class decorator that marks one carries `ENTITY_TAG`
of `@leyyo/core`, which the server reads.

**Why this way.** A warning, not a refusal: a small internal service may answer its records on
purpose (`@Suppress('leyyo.server.route.output.entity', reason)`). The tag keeps the server free of
a dependency on `@leyyo/entity`.

## Type names and decorator targets checked while typing (2026-12-18)

**Situation.** `@Field('leyyo.core.PlainTxt')` and `@Output('velo.orders.OrderVeiw')` compile; the
type registry refuses them only when the class is first used. `@Post()` on a field compiles too,
since Leyyo's decorators are typed for every target, and fails only when the class is defined.
NestJS underlines a decorator on a wrong target through its types.

**What Leyyo offers.** The editor entry of `@leyyo/core` (loaded by `@leyyo/cli-ts`) completes and
checks the type names of `@Field`, `@Input`, `@Output` and `@InputFor` like those of
`defineAslRules` (`leyyo.type.name`, common-t2020, common-t2021), and underlines a decorator of an
installed package on a target its manifest does not name (`leyyo.decorator.target`, common-t2022).

**Why this way.** The targets are already in every package's `leyyo.manifest.json`; the editor
reads them without loading the package, so the check works for every area, not only the core.

## Classes that always load together: one unit by name (2026-12-23)

**Situation.** Every `@Lazy()` class gets a unit of its own, so a feature of five classes (a
controller, two jobs, two listeners) loads in five steps, each with its own import, checks and
hooks, though the first request to the feature needs most of them at once. Grouping them meant a
hand-written `defineUnit` with `lazy(...)` calls, the declarations kept outside the classes.

**What Leyyo offers.** `@Lazy({ unit: 'RentalsUnit' })` on each class: `leyyo extract` writes one
`defineUnit` per unit name into `src/leyyo/gen/lazy.ts`, with the files of all its classes, and
each record names it. The first use of one class loads the whole unit; without the option a class
keeps a unit of its own.

**Why this way.** The group is said where the class is, like everything else `leyyo extract` reads,
and the generated module stays the one place that imports lazy files. A class of `@Isolated()`
takes no unit (`leyyo.core.lazy.isolated-in-unit`): a shared unit would import it on the main
thread, which an isolated class must never reach.

**common-u2047** common-t2035, common-t2036, common-t2037, cli-t847, cli-t848

## The application's own command line: `@Command` (2026-12-23)

**Situation.** An import, a backfill or a one-off repair needs the application's config, services
and connections, but is run by a person with arguments: `node dist/main.js import-users --file
users.csv --dry-run`. A task (`tasks.define`) gets its arguments as plain strings, and parsing,
validating and documenting them is written again in each one. NestJS applications reach for
nest-commander.

**What Leyyo offers.** `@Command({ name, description, options: Dto })` on a class with
`run(options, args)`: the container creates it, the start registers it as a task, and the first
argument of the process selects it. The options are the fields of a DTO, cast and validated by the
same input pipeline as a request (`--batch-size 50` is an integer with its `min` and its default);
a wrong one is a usage error on stderr with exit code 2, before anything opens. `--help` lists the
commands, `<command> --help` its options with types, defaults and what is required, read from the
DTO.

**Why this way.** One way to describe input: the DTO a developer already writes for a body or a
query describes the options too, with the same types and rules, and the help cannot drift from
what is checked. A command is a task, so it runs with the bootstrap stage only (no server listens,
no consumer takes messages) and `leyyo run` reaches it as well.

**common-u2048** common-t2038, common-t2039, common-t2040, common-t2041, common-t2042, common-t2043, common-t2044, common-t2045, common-t2046

## One watch for what is attached late (2026-12-23)

**Situation.** A connection, a server or a document may be attached after the host of its area
took its list: in a bootstrap hook that runs later, or while the application runs. Each area wrote
the same small object to tell its host, and each host that opens a late one wrote the same list of
promises and the same loop that fails the start on a failed open. Fourteen copies in a day; a fix
in one (an unhandled rejection, a listener left by an earlier test) had to be made in all.

**What Leyyo offers.** `createAttachWatch<T>()` of `@leyyo/core`, and one inside every data-source
pool (`pool.$leyyo.watch`). The area calls `added`; a host watches from its start to its stop,
hands the work a late attach begins to `late(work, report)` and waits for it with `settle()` in a
later hook of the start. A host that cannot serve a late one throws from its listener, and the
`attach()` fails where it was written.

**Why this shape.** Only the part that was the same everywhere is shared: who is told, what the
start still waits for, what is still running. What "joining" means differs per area (open, mount,
listen, refuse) and stays in the host, with its own error texts. Several listeners are allowed so
a host per format can watch; a listener that throws refuses for everyone after it. A package that
only looks (the migrate host of an area, which warns that a source attached while the application
runs got no migrations and no seeds) observes instead: `observe(listener, report)` is told after
the listeners took the item, and what it throws is reported, never a refusal (2026-12-23).
Decided by proposal of the session that works the todo, not by the user yet.

## Start reports only when the application asks (2026-12-23)

**Situation.** A team wants to see, in the log of a start, which deprecated objects its service
still loads, and which classes with only member decorators the registry never came to know. Another
team wants neither: its start should read no extra file and write no extra line.

**What Leyyo offers.** Two calls the application makes itself, e.g. in an `@OnReady()` hook:
`deprecations.log()` writes the objects of `deprecations.list()` as one `info` line (it reads no
file: `@Deprecated` and the registry), and `memberOnlyReport.log()` reads the `deprecations` of the
manifests (`dist/leyyo.manifest.json`) and writes the member-only classes never linked as one
`info` line. `deprecations.list()` and `memberOnlyReport.unlinked()` give the same as lists.

**Why this shape.** Before, every start called the member-only report, behind the `debug` level of
its logger. A start should do nothing a developer did not ask for: without the call no manifest is
read and nothing is logged, whatever the log level. The automatic call and its `debug` gate are
removed, not kept beside the new way. Decided by the user on 2026-12-23; the names
(`memberOnlyReport.log()` kept, `deprecations.log()` new) and the `info` level are a proposal of the
session that works the todo.

## A start that reads 160 bytes of its build, not the catalog (2026-12-23)

**Situation.** A service starts in a pod. Two things of its build matter then: the namespace its
FQNs were built with (a renamed package must not change them silently) and its project group (the
image has no monorepo to read it from). Both stood in `dist/leyyo.manifest.json`, the catalog of
the whole package: 139 KB for `@leyyo/core`, read and parsed for two keys.

**What Leyyo offers.** The build writes `dist/leyyo.summary.json` beside the manifest: `version`,
`package` (`name`, `version`), `namespace` (`prefix`, `derivedFrom`) and `project`.
`namespaceTool.lockOf` and `readProject` read only that file (common-t2088, common-t2089).

**Why this shape.** A start should do nothing a developer did not ask for (see "Start reports
only when the application asks"): the manifest's details are for a developer who asks
(`memberOnlyReport.log()`, the editor), the summary is for the running service. There is no
fallback to the manifest and no branch for an older manifest's `fqnPrefix`: a package without a
summary behaves as one without a manifest did, no lock and no project from the build
(common-t2090), and a broken summary counts as none (common-t2091), as a broken manifest did. The
gain is small and measured, not guessed: about 13 µs against about 300 µs a read
(`workspaces/core/bench/summary.bench.ts`; Apple M3 Max, Node.js 26.12.1, 2026-12-23). Decided by
the user on 2026-12-23.

## A refused call is quiet on the defaults (2026-12-23)

**Situation.** A public service answers many 404 and 422: a crawler asks for paths that do not
exist, a form is sent half filled. Its log runs at `info`. Since 2026-12-17 every such call wrote
its `handler finished` line at `info`, so the log filled with the callers' mistakes, and so did a
call whose client went away before the answer.

**What Leyyo offers.** A call refused by a client error writes nothing at `info`: its duration line
has the level of its duration kind like any other call (`debug` when it was quick) and still
carries the `status`, and the error itself stays the `debug` line `handler refused the call`. A 5xx
still writes `handler failed` at `error` (common-t2095), and a call whose caller left writes no
line at `info` either, also when the handler rethrows the reason of its signal (common-t2096). A
team that wants refused calls in its log turns on the access line of the server, which carries the
status of every answer.

**Why this shape.** A refusal is the caller's mistake, not an event of the service; the line also
cost most of a refused call (21 µs against 6 µs a 404 in `workspaces/core/bench/request.bench.ts`;
Apple M3 Max, Node.js 26.12.1, 2026-12-23). Decided by the user on 2026-12-23, back to the
behaviour before 2026-12-17.

## What a call left, read without entering it again (2026-12-23)

**Situation.** A transport answers a call and needs what the call left in its context: the language
a middleware set, for `Content-Language`; a preference the handler applied. `invoke` has answered
by then, so the transport is outside the call's context and had to enter it again
(`asl.capture()` and a run in it) for a few reads.

**What Leyyo offers.** `plan.invoke(raw, prepare, after)`: `after(ctx)` runs in the call's context
once the call ended, after its outcome is written and before `invoke` answers; what it throws is
logged, never thrown (common-t2099).

**Why this shape.** The call is still in its context when it ends, so the read costs nothing
there; entering a context again is a switch of the async storage each way (5.57 against 5.26 µs a
call in `workspaces/core/bench/request.bench.ts`; Apple M3 Max, Node.js 26.12.1, 2026-12-23). A
capture whose keys are read from outside was the other way; it would need a reader per rule set
(the language, the preferences), where `after` reuses the getters as they are. A proposal of the
session that works the todo (server-532), not decided by the user.

## The log says which address did not answer, the caller does not (2026-12-24)

**Situation.** An order service calls a stock service that hangs. The developer who reads the log
needs the address; the customer's browser must never learn the name of an internal host.

**What Leyyo offers.** One template, `{{method}} {{url}} did not answer within {{timeoutMs}} ms`,
with the address under `$internal`. The log and the code that catches the error read `GET
https://stock.internal/7 did not answer within 400 ms`; the answer says `GET did not answer within
400 ms`, also when another error wrapped it (common-t2114) or when it came from another service
(common-t2115).

**Why this shape.** Two templates would drift apart, and a placeholder left in an answer tells the
caller that something was hidden. The rule was given with the task of the session.

## The names of a filter are written once (2026-12-27)

**Situation.** A list of customers is filtered by `givenName`, `address.city` and `points`. The
contract, shared with the client, names these fields with their types so the API document lists
them as enums; the controller then gave the same names again, each with a reader, to the helper
that filters. A field added to one and not the other was refused or never filtered.

**What Leyyo offers.** `httpListFilter.apply(records, input)` without fields reads the fields of
the request that `httpListFilter.requestOf` made, each from a record by its dotted name
(common-t2285). Only the names the request lists are read, so a field the contract leaves out
stays refused. A name that is not the path of its value still takes `fields`.

**Why this shape.** The contract is the one place both sides read; a second list in the controller
is the duplication NestJS has (constants and a service, nvl-t401), and the readers of the common
case are the paths themselves.

## `leyyo extract --watch` parses only what changed (2026-12-27)

**Situation.** In the dev loop every save ran the generator from scratch: it parsed every source
of the package again, 270 ms of a save on a project of interfaces, the largest part of what the
Leyyo loop took more than NestJS's (nvl-1057).

**What Leyyo offers.** The watch keeps its parsed files from one save to the next
(`packageReading.lasting`): a file whose text changed is parsed again, a new one added, a removed
one dropped, and nothing else is kept between saves. A save takes the generator 61 ms there, with
the same output as a run from scratch (cli-t1078).

**Why this shape.** The text on disk decides what is parsed again, so the files the generator
writes itself and changes the watcher does not report are read again too; a watcher event alone
could miss them.

## A renamed class or path field takes its strings along (2026-12-29)

**Situation.** Some names are written twice in an application: a DTO class and the string that
names its type, a field of the request and the `:param` of the route, a text key and the entry of
the language file. An editor renames the class or the field; the string stays behind, and the
application finds out at its start or, for a text, when a user sees the key.

**What Leyyo offers.** Lint names the string while it is typed: `leyyo/type-name`,
`leyyo/route-param` and `leyyo/lazy-record` of `@leyyo/cli-eslint` are errors, and `--fix` writes the
new name where there is one answer. `leyyo/text-key` is a warning, and silent in a package that
reads its texts from a server, whose keys are not in the files.

**Why this shape.** The strings are what lets a request type be an interface and a class load on
its first call. A rule keeps both, without a typed copy of every name that somebody maintains.

# Type reflection

Talked over with the user on 2026-11-15; the work is todo [62] here, [4] of leyyo/cli-mono and [9]
of leyyo/rule-mono, all `hot`.

TypeScript erases types, and TC39 decorators emit no type metadata: at runtime `iban: Iban` and
`iban: string` are the same. Leyyo fills the gap at build time. Two ways live side by side
(decided 2026-11-15): `@Field` with `leyyo fill` as today, and, for a class marked `@Infer`, a
generated `types.json` with no `@Field` at all.

## What exists

- `@Field(type)` of leyyo/core (`workspaces/core/src/pipeline/rules.ts`) carries a field's type: a
  type expression (`@Field('Record<string, number>')`, `@Field('integer')`), a class
  (`@Field(AddressDto)`) or a lazy reference. `@Dto({ params: ['T'] })` declares type parameters.
- The expression is resolved lazily: the `node` getter of the field's spec (`FieldSpec`) turns it
  into a type node at its first use.
- `leyyo fill` (leyyo/cli-mono, `fillTypes` of `@leyyo/cli-manifest`, on ts-morph) writes the
  TypeScript type into an empty `@Field()`, replacing the names of the package and of its
  dependencies by their FQNs from their manifests, and reports mismatches. It already unwraps
  `Readonly<T>` and the `readonly` operator, maps `ReadonlyArray`, `ReadonlyMap`, `ReadonlySet` to
  `Array`, `Map`, `Set` and `Date` to `date`.
- The manifest (`leyyo-build manifest`) lists the entries of a package with their FQNs and the
  fields with their type expressions; the object catalog of portal (`docs/products.md`) is built on
  it.

- Built 2026-11-17: `@leyyo/rule-types` (format types, rule tags, the options of the rules),
  `leyyo extract` and the format types in `leyyo fill` (leyyo/cli-mono), and in the core `@Infer`,
  `typeRecords` (every `assets/leyyo/types.json`, read once at the first lookup), a validator's FQN
  as a format type (cast to its `primitive`, the validator and its `canonical` pipe implied on the
  field; a validator of the same FQN on the field replaces the implied one) and `defineFormat`
  (`iban.parse`, `iban.of`).
- Built 2026-11-17 (step 2): `Partial`, `Required`, `Pick`, `Omit` and `NonNullable` in the type
  expression, over DTOs by FQN and nested (`Required<Pick<velo.OrderDto, 'id'>>`); `A & B` of
  DTOs walked as one DTO with the fields of all (before, each member dropped the fields of the
  others); the `rules` of a record (the tags) in their written order; an optional object or list
  that is there walked as its type, so its problems keep their own paths.
- Built 2026-11-17 (step 3, the core): a record without a class is a shape, cast to a plain object
  of its fields (`shapeClassOf`, a class made once for the walk); `defineShape<T>(fqn, { ... })`
  puts decorators on its fields; validators with `targets: ['field', 'class']` on a class and the
  `rules` of a record check the whole value after its fields (`classRulesOf`; `RequiresAny`,
  `RequiresEvery`, `BanKeysAny`, `BanKeysEvery` of leyyo/rule-mono; `SortedKeys` is a pipe and
  stays on fields); `fieldsOfNode` for the readers. The readers of the other repositories and the
  handler signatures are [107].
- Built 2026-11-17 (step 4): `ExtraMode` (`strip` with a `warn` log of the keys at most once a
  minute per DTO, `allow`, `reject`) from `@Dto({ extra })`, `@Strict`, `@AllowExtraProperties`,
  the `extra` of a record, else `INPUT_EXTRA`; `InputConfig` (`INPUT_MAX_ITEMS` 10,000,
  `INPUT_MAX_KEYS` 1,000, `INPUT_MAX_DEPTH` 64), applied by `parseInput` only; `@ServerSet` and
  `ServerSet<T>` (input value ignored), `Secret<T>` (the `Secret` pipe), the `default` of a
  format's options filling a missing value.
- Built 2026-11-17 (leyyo/cli-mono step C): `leyyo extract` records the shapes of a package (exported
  interfaces with their parents, tags and markers; object, intersection and union aliases; the
  prefix of a types-only package from `"leyyo": { "fqn" }` of its package.json), the signatures
  of its routes and transport handlers (`handlers`, by `{class FQN}.{method}`), and `leyyo fill`
  writes the FQN of `defineShape<T>`. The core reads a union alias by its discriminant. A parent
  with type arguments is not recorded yet.
- Built 2026-11-17 (step 5, first half): `leyyo.core.PlainText` and `leyyo.core.Integer` as types
  (they cast as `text` and `integer`) and validators (their options; `Integer` gives `type: integer`
  in JSON Schema); `leyyo codemod formats` rewrites the decorators.
- Built 2026-11-17 ([62]): `LIFECYCLE_SHOULD_WARM_UP_TYPES` (off by default) reads the records
  while the application starts, so a broken file fails the start. A registered type (a built-in,
  an enum, a literal, a `defineType`) is never looked up as a shape, so loading the config no longer
  reads every `types.json`. `Latitude` and `Longitude` of `@leyyo/rule-types` are numbers (the
  validators' `primitive`), a numeric text read as one.
- Built 2026-11-18 ([62]): a missing record (`leyyo.core.types.no-record`) is written to
  `.TODO.md` on a developer machine (`developerTodos` of the core, g:tdo.1), once per FQN in a run,
  and the call fails all the same: a class without its record has no known fields, so going on
  would let input through unchecked (the user).
- Dropped 2026-11-17 (the user): reading `types.json` per package at the first use of one of its
  types. An application reads only its merged file, and an FQN scope knows its prefix but not its
  package; every file is read once, at the first lookup that needs a record.
- Built 2026-11-17 ([106]): without an application's merged file (a library's tests), a
  types-only package that never registers is found from the package that refers to it, through
  the `packages` map of its record and Node.js's `node_modules` lookup; its records never replace
  those of the layers. `leyyo extract` writes the installed version of each referred package
  (`versions`), and another major version at runtime is a warning (not the exact version:
  `types.json` is not rewritten on every build, so its own `package.version` lags behind).
  `sampleOf(CreateOrderDto)` of `@leyyo/doc` gives test data over `SampleBuilder`; it takes the
  class (or an FQN, then `unknown`), since a type argument alone does not reach the runtime.
- Done 2026-11-17 (step 5, second half): every repository rewritten with `leyyo codemod formats`
  and published; the built-in names `text` and `integer` are gone from the type expression
  (leyyo/core 2.0.16). The two formats stay built-in types under their FQNs (a trimmed, non-empty
  text and a safe integer, cast in one step), not a string or number format with a pipe and a
  validator: the cast already did that work, and an empty text stays a type mismatch as before
  (Claude, on the user's go-ahead to decide). Their validators only check the options, and a field
  without options gets no implied validator.
- Built 2026-11-17 (steps 6 and 3 outside the core): an application's merged `types.json`
  (`merged: true`) is the only file read; a handler without `@Input` / `@Output` takes its types
  from its signature in `types.json` at its first call (every transport compiles its handlers
  through the core); since 2026-11-20 `routesOf` of `@leyyo/common-http` reads it too, at the
  first access of a route's `input` / `output`, and a class without a record takes the one of the
  nearest parent (`typeRecords.signatureOf`: a controller or remote extending a contract); `classOfNode` gives the class made for a shape, so leyyo/doc-mono, the
  GraphQL schema, the gRPC contract, the ORM model and the asserts read shapes as classes.

## `@Infer`: types from TypeScript, opt in per class (user, 2026-11-15)

```ts
@Infer()
class OrderDto {
  iban!: Iban;
  email?: Email;
  lines!: OrderLine[];
}
```

- `@Infer()` on a class turns it on: its fields' types come from their TypeScript types, through
  `types.json`; nothing is written into the source. Without it a class works as today, with
  `@Field`.
- The type is written once, in TypeScript, so it can no longer drift from a `@Field`; narrowings
  such as `integer` and `text` are written as `Integer` and `PlainText`.
- It is a DTO: `@Infer` implies the `dto` stereotype, and the class's TypeScript type parameters
  take the place of `@Dto({ params })`.
- Its fields are its public instance fields; a `@Field(type)` on one of them is still allowed and
  wins over the generated record (a type TypeScript cannot say, a value the scanner cannot
  resolve). A type given by hand that the registry does not know is an error, as today.
- Migration is per class, never at once: `@Field` is used about 1,940 times in some 300 files of
  more than 30 repositories (2026-11-15). `leyyo doctor` can offer a class for `@Infer` (drop its
  `@Field`s, add the decorator) when the generated record matches what its `@Field`s say.
- A project setting can later make `@Infer` the default for every DTO; not before the migration.

### `types.json`

- `leyyo extract` (grown from `fillTypes`) writes `src/assets/leyyo/types.json` for the `@Infer`
  classes and the shapes they refer to; it is committed and the build copies it to `dist/assets/`.
  It is data, not code: the package only registers its assets, as it does today
  (`packageGuard.register(name, import.meta.url)`).
  ```json
  {
    "com.company.OrderDto": {
      "fields": {
        "iban": { "type": "leyyo.rule.IsIban" },
        "email": { "type": "leyyo.core.Email | undefined" },
        "lines": { "type": "Array<com.company.OrderLine>" }
      }
    }
  }
  ```
  The `type` is the same type expression `@Field` takes, so the core parses both alike. The
  options of a format stand beside it (`"options": { "min": 18 }`); `@Field` writes them as an
  object argument of the whole type, `@Field('leyyo.core.Integer<{ min: 18 }>')`, which the core
  splits into the same type and options (JSON values: numbers, strings, `true`, `false`, `null`,
  objects and arrays). An object argument anywhere else in the expression is a developer error
  (`leyyo.core.dto.invalid-type`), as `leyyo extract` reads the options of a format only on the whole
  type of a field (common-1648, 2026-12-02).
- Keyed by FQN and referring by FQN, never by a class: no import, no import cycle, no load order;
  an interface with no class (a nested `Address`) is a shape under its own FQN.
- Kept fresh: `npm run check` runs `leyyo extract --check`, which fails on an out-of-date file (the
  pattern of the gRPC contract); `leyyo extract --watch` while developing; the tests generate it
  first, so they never run on stale records.

### Lazy

Nothing is read at startup.

| What                                     | When                                                     | How often                |
| ---------------------------------------- | -------------------------------------------------------- | ------------------------ |
| a package's `types.json` read and parsed | the first time an `@Infer` class of that package is used | once per package         |
| a field's expression resolved            | its first use (the `node` getter, as today)              | once per field, memoized |
| a class's pipes and validators built     | the first time the DTO is checked                        | once per class, memoized |

- From an FQN to its package: `defineNamespace` ties its scope to the package; a lookup takes the
  longest matching scope.
- The read is synchronous and happens once (single flight), so the pipeline stays synchronous.
- An optional warm-up setting reads the files at start; the default never changes.
- A missing `types.json` or a missing record of an `@Infer` class is a developer error at its first
  use: on a developer machine logged as `error` and written to `.TODO.md`; on a server only that
  operation fails; the application never stops.

## Interfaces: no class at all (user, 2026-11-15)

A DTO may be a plain interface; most of the time a developer then writes no class.

```ts
// in {name}-types, shared with the front end
export interface CreateOrderDto {
  iban: Iban<{ countries: ['TR'] }>;
  name: PlainText<{ max: 200 }>;
  age?: Integer<{ min: 18 }>;
  lines: OrderLine[];
}
```

- Why: the DTO goes into the monorepo's `{name}-types` package, which holds types only and which
  the front end already uses; one interface is what Angular sends and what the backend checks,
  with no class and interface pair. Values stay plain objects, as they come from JSON (no `new`, no
  conversion into an instance). It is the far end of todo [61].
- The runtime finds an interface through what uses it, since an interface leaves no trace:
  `leyyo extract` records the signature of every handler (input, output) by FQN, and a handler reads
  its record lazily at its first call.
  ```ts
  class OrderController {
    @Post('/orders')
    create(input: CreateOrderDto): Promise<Order> { ... }
  }
  ```
  `com.company.OrderController.create` gets `com.company.CreateOrderDto` in, `com.company.Order`
  out. The same holds for event payloads, gRPC messages and GraphQL inputs.
- An interface's FQN is derived from the scope and the export name (the object catalog's rule,
  `docs/products.md`); its shape is written in `types.json` of its package, also of a `-types`
  package.
  - An interface names its own namespace with `extends leyyo.Namespace<'velo.Sales'>` of
    `@leyyo/rule-types`: its FQN is then `velo.Sales.Abc` (the user, 2026-12-12). The marker is a
    type with a key of its own (`namespaceTag`), so it stands next to `leyyo.Strict`; it is not
    `@Fqn`, whose string is a full name. The markers of every monorepo stay under the one `leyyo`
    namespace of `@leyyo/rule-types` (types only, no dependency, nothing in the core), not one
    namespace per monorepo (`rule.`, `server.`): those names clash with variables
    (`const server`, TS2440) (the user, 2026-12-12).
- What a class says with decorators goes to two places:
  - Options that can be written as literals go into the type, as type arguments of the format
    type (`Format<F, O>`), which the scanner reads into the rule's options (typia's way); most
    common rules fit, as in the example above.
  - What does not fit a type (a function such as `ValidateIf`, views, groups) goes into a typed
    companion, registered by FQN and read lazily; its keys are `keyof` the interface, so a wrong
    field name is a compile error:
    ```ts
    defineShape<CreateOrderDto>('com.company.CreateOrderDto', {
      password: [Exclude()],
      taxNumber: [ValidateIf((i) => i.type === 'company')],
    });
    ```
  - The FQN cannot be read from `T` at runtime, and a wrong one would tie the rules to nothing
    without a word (fixed 2026-11-15). So it is written by the CLI like `@Field()`:
    `defineShape<CreateOrderDto>({ ... })` gets its FQN from `leyyo fill`, and `leyyo extract` warns
    when a written FQN is not the one derived from `T`.
- Extended interfaces are known (user, 2026-11-15). TypeScript's checker gives the inherited
  members; the record keeps the parents as references, never a flattened copy, so a parent's
  companion rules and its catalog object stay one:
  `{ "extends": ["com.company.BaseDto", "com.company.Audited"], "fields": { ... } }`.
  - Several parents (`interface A extends B, C`), generic parents with their type arguments
    resolved (`interface OrderPage extends RemoteResponse<Order>`), and an interface extending a
    class (its `FieldSpec`, with its `@Field`s and decorators).
  - A field the child declares again wins over the parent's (a narrower `status: 'active'` over
    `status: OrderStatus`); a parent's companion rule of that field is replaced only when the child
    gives its own.
  - Declaration merging (two `interface X` of one name) is merged by the checker, as TypeScript
    does.
  - A parent with no FQN (a library's, with no manifest) is flattened into the child with a
    warning: an interface has no decorators to lose.
  - A parent may be a utility type or a type alias of one (`Omit<velo.Order, 'id'>`, `Partial`,
    `Pick`, `Required`, `Readonly`, `ReplaceFields`, an intersection of them): the core maps the
    fields with their rules and marks. **Behaviour change (2026-12-25):** such a parent gave no
    fields and said nothing; one whose fields cannot be told is now a developer error
    (`leyyo.core.types.parent-without-fields`; common-t2188 to common-t2190).
  - A `@Field` of an `@Infer` class gives the type of its field only; `ServerSet`, `Secret` and the
    rule tags of the TypeScript type stay. **Behaviour change (2026-12-25):** they were lost, so a
    client could set a server-set field (common-t2191).
  - A class's `implements` inherits nothing and is not followed.
- Type aliases are known the same way (user, 2026-11-15), except function types:
  - an object type (`type CreateOrderDto = { iban: Iban; ... }`) is a shape like an interface, with
    an FQN from the scope and the export name;
  - an intersection (`type OrderView = Order & { lines: OrderLine[] }`) keeps its named parts as
    references (like `extends`) and its own members as fields;
  - a union of object types is a union of shapes; with a discriminant (a literal field in every
    member, `type Payment = Card | Transfer` on `kind`) the member is picked by it and OpenAPI gets
    `oneOf` with a `discriminator`; without one no rule is implied for the union and a warning asks
    for a discriminant (fixed 2026-11-15: trying every member costs a check per member on every
    call and may match more than one); replaced by "Unions" below (2026-11-17);
  - generic aliases (`type Page<T> = { items: T[]; total: number }`) with their arguments resolved
    where they are used; an alias of an alias is followed to its end;
  - a function type (`type Handler = (input: X) => Y`) is never a shape; a field of a function type
    is not data and is left out with a warning.
- Stay classes: `@Settings` and config (defaults such as `port = 3000`, changes while running),
  errors (told apart by their class, `instanceof`), DTOs with behavior (methods, getters, computed
  fields), rules and mixins.
- Levels side by side, all resolved into the same type expressions and merged in the same
  `FieldSpec`: a class with `@Field` (today), a class with `@Infer`, a plain interface or type alias.

## Libraries (user, 2026-11-15)

Every package keeps its own records: a library built with Leyyo publishes its
`dist/assets/leyyo/types.json` (with its manifest and catalog) in its npm package, also a
types-only `-types` package. A library never copies the records of its dependencies.

- Build time: a type of a dependency is found in that dependency's manifest in `node_modules`, as
  `leyyo fill` does today (`dependencyManifests`), and referred to by its FQN
  (`velo.orders.Order`). The record also writes which package each foreign scope comes from:
  `"packages": { "velo.orders": "@velo/orders-types" }`.
- An application merges (fixed 2026-11-15): `leyyo extract` of an application (`x-bare-app`,
  `x-nest-app`) starts from its handlers, settings and events, follows every FQN they refer to
  through its dependencies' records, and writes only those reachable records into one
  `leyyo.types.json`. Never everything: a big dependency tree would make the first read parse
  shapes the application never uses.
  - The same file in development, tests, servers and bundles (esbuild, serverless), so there is no
    special case for bundles, where `import.meta.url` and package resolution no longer find a
    package's assets.
  - FQNs are unique (namespaces), so merging only puts keys side by side.
  - `leyyo extract --check` fails when a dependency changed and the file was not generated again.
- Elsewhere (a library's own tests, a script run from its sources), each package's file is read:
  - a package whose code is loaded registers itself as today
    (`packageGuard.register(name, import.meta.url)`); an FQN goes to the longest matching scope,
    its package, and that package's `types.json`, read lazily;
  - a types-only package (used with `import type`, never loaded, so never registered) is resolved
    by Node.js from the place of the package that refers to it
    (`createRequire(import.meta.url).resolve('<name>/package.json')`), which follows hoisting and
    pnpm's links; a package that cannot be resolved is a developer error at its first use.
- A library with no Leyyo records (type-fest and the like): its types are flattened into the
  record that uses them, with a warning, or handled by the project's `ignore` / `replace`.
- Every file carries its format version (`"format": 1`) and its package's name and version (a
  merged file, those of every package in it); a file of a newer format than the runtime knows is a
  clear developer error, never read wrongly.
- Records are data: reading another package's records never runs its code.

## Errors and warnings (user, 2026-11-15)

- `leyyo fill` and `leyyo extract` never fail. What they cannot fill or find wrong is a warning, never
  an error (`leyyo extract --check` fails only on an out-of-date file).
- A type given by hand that the type registry does not know is an error, as it is today: an empty
  `@Field()` as the class is defined (`leyyo.core.dto.no-type`), an unknown name
  (`leyyo.core.type.unknown`), a short name that fits several types
  (`leyyo.core.type.ambiguous`).

## What it adds

| Subject        | Today                           | With this design                                                                 |
| -------------- | ------------------------------- | -------------------------------------------------------------------------------- |
| format types   | `@IsIban()` by hand             | `iban: Iban`, its expression `leyyo.rule.IsIban`, its pipe and validator implied |
| literals       | `@IsIn(RgbColorItems)` by hand  | implied by `@Field('com.x.RgbColor')`                                            |
| utility types  | not written                     | `Partial`, `Required`, `Pick`, `Omit`, `NonNullable`, `A & B` in the expression  |
| nested types   | `Record`, `Array`, `Map`, `Set` | every level checked, with its path                                               |
| wrappers       | `Readonly` only                 | the full list below, and the project's own                                       |
| mixins         | rules inherit their `@Field`s   | the CLI also fills the fields of a rule's class                                  |
| interfaces     | a DTO is a class                | a plain interface, found through the handlers that use it                        |
| redundant code |                                 | warnings                                                                         |

## Format types (leyyo/rule-mono and the core)

- Format types live in `@leyyo/rule-types` (decided 2026-11-15, see "Where the types live"), as
  top-level names since they are a field's type (`Iban`, `Email`); they share the FQN of their
  validator, so the catalog shows one object.
- Which formats are branded (fixed 2026-11-15): a format with a canonical form, which its pipe
  turns a value into (`Iban`, `PhoneNumber`, `Email`, `IsoDate`, `Uuid`), is branded, since a value
  of it is a checked and normalized one; what only constrains a value it does not change
  (`PlainText`, `Integer`, `Natural`, `Percent`, `Cased`, every `leyyo.*` tag) is not, and a plain
  value is assignable. The catalog shows which.
- Branded, with the validator's FQN as the brand (decided 2026-11-15):
  ```ts
  export type Iban = Format<'leyyo.rule.IsIban'>; // string & { readonly [format]: 'leyyo.rule.IsIban' }
  ```
  - The compiler catches an unchecked `string` or a value of another format put into the field;
    an `Iban` is usable as a `string` everywhere.
  - `leyyo fill` and `leyyo extract` read the brand and write its FQN: `iban: Iban` gets
    `@Field('leyyo.rule.IsIban')`, or that expression in `types.json` for an `@Infer` class.
    The type registry resolves a validator's FQN as a format type: a value of the validator's
    `primitive`, with that validator and its canonical pipe implied.
  - Values come from the pipeline (pipe, then validator), `iban.parse(x)` in code,
    `iban.of('TR33...')` in tests; a repository brands what it reads from the database.
  - Only types, so `import type` erases them (todo [61]).
- Any scope can define its own: `defineValidator({ fqn: 'velo.IsTaxNumber', ... })` and
  `type TaxNumber = Format<'velo.IsTaxNumber'>`.
- The type is the canonical form the validator accepts (an IBAN in its electronic form, a phone
  number in E.164); the printed form (groups of four, a national phone form) is display only.
- The canonical pipe of a format, where one exists, is named on the validator's definition by its
  FQN; the type implies the pipe, then the validator. Pipes are idempotent (rule-mono), so a pipe
  running twice is harmless.
- Front ends and `-types` packages take them from `@leyyo/rule-types`, which has no runtime code
  and no dependency.
- Names never equal a name of JavaScript or the DOM: `WebUrl`, not `Url`; `LocaleTag`, not
  `Locale` (`Intl.Locale`); `IsoDate`, never `Date`; `PhoneNumber` like `IsPhoneNumber`.
- Personal data (`Email`, `PhoneNumber`, `Iban`, `CardNumber`, `PassportNumber`) is marked `pii` on
  its catalog object, for masking.

## Naming of value types (user, 2026-11-15)

- PascalCase, top-level, for every value type: `Email`, `Iban`, `Slug`, `PlainText<{ max: 200 }>`,
  `Integer<{ min: 18 }>`, `Natural`, `Percent`, `Money`, `Cased<'camel'>`. A field is camelCase and
  its type PascalCase, so `email: Email` reads apart; lowercase types were weighed and dropped,
  since `email: email` reads as one thing twice.
- The `leyyo` namespace is for rules only (`leyyo.MaxLength`, `leyyo.Trim`, `leyyo.Strict`), whose
  names (`Min`, `Max`, `Trim`, `Unique`) are too common to stand alone.
- A name that equals a global of JavaScript, TypeScript or the DOM gets a word that says what it is
  instead (the rule `ngc.4.8` of the Angular rules, for every value type):
  | Would clash | With                                    | Name                   |
  | ----------- | --------------------------------------- | ---------------------- |
  | `Text`      | the DOM's text node                     | `PlainText`            |
  | `Url`       | the DOM's `URL` (only the case differs) | `WebUrl`               |
  | `Date`      | JavaScript                              | `IsoDate`              |
  | `File`      | the DOM                                 | `FileName`, `FilePath` |
  | `Range`     | the DOM                                 | `NumberRange`          |
  | `Duration`  | `Temporal.Duration` to come             | `IsoDuration`          |
  | `Locale`    | `Intl.Locale`                           | `LocaleTag`            |
- A test of `@leyyo/rule-types` reads every global name of TypeScript's `lib.es*.d.ts` and
  `lib.dom.d.ts` and fails when an export of the package equals one, ignoring case (`Url` /
  `URL`); `leyyo extract` gives the same check, as a warning, to a project's own format types.
- Case formats are one type with a parameter, never one type per case: `Cased<'camel'>`,
  `Cased<'kebab'>`, `Cased<'const'>`, on `IsCase` of `@leyyo/text-case`. Not `CamelCase`: a
  PascalCase type over a string reads as a transformer, like `Uppercase<S>` and type-fest's
  `CamelCase<S>`, and would clash with the latter. Nothing outside leyyo/text-mono uses `CaseType`
  (2026-11-15), so its values change freely.
- `Cased` only checks; `ToCase` is not implied, since turning `"Foo Bar"` into `"fooBar"` would make
  a wrong input another valid value. Who wants it writes `Cased<'camel'> & leyyo.ToCase<'camel'>`.

### The cases (user, 2026-11-15)

| Name                   | Example   | Aliases                                  |
| ---------------------- | --------- | ---------------------------------------- |
| `camel`                | `fooBar`  |                                          |
| `pascal`               | `FooBar`  |                                          |
| `snake`                | `foo_bar` | `underscore`                             |
| `const`                | `FOO_BAR` | `screaming`                              |
| `kebab`                | `foo-bar` | `dash`                                   |
| `cobol`                | `FOO-BAR` |                                          |
| `train`                | `Foo-Bar` | `header` (the form of HTTP header names) |
| `ada`                  | `Foo_Bar` |                                          |
| `title` (was `header`) | `Foo Bar` | `label`                                  |
| `sentence`             | `Foo bar` |                                          |
| `regular`              | `foo bar` |                                          |
| `dot` (new)            | `foo.bar` |                                          |
| `colon` (new)          | `foo:bar` |                                          |
| `path` (new)           | `foo/bar` | `slash`                                  |

- An alias is accepted wherever a case is (`Cased<'dash'>`, `IsCase('dash')`); the catalog, OpenAPI,
  messages and the records the CLI writes always use the name (`kebab`).
- Not `upper` for `const` (it reads as `FOOBAR` and as `IsUppercase`), not `under-score` (one word),
  not `urn` for `colon` (a URN has its own form, `urn:nid:nss`, and its own format type).

### Names of parts (user, 2026-11-15)

Our own names are parts joined by a separator, and a part is kebab-case. The separator is `.`,
except for Redis keys:

| Name                       | Example                             | Separator | Why                                                                                                   |
| -------------------------- | ----------------------------------- | --------- | ----------------------------------------------------------------------------------------------------- |
| Kafka topic (`nam.9.1`)    | `orders.order-created`              | `.`       | Kafka takes only `[a-zA-Z0-9._-]`                                                                     |
| consumer group (`nam.9.6`) | `billing-service.invoice-generator` | `.`       | the same characters as topics                                                                         |
| i18n key (`ng.10.8`)       | `sales-ui.order.status`             | `.`       | read as a JSON path                                                                                   |
| Redis key (`nam.11.1`)     | `user-service:session:42`           | `:`       | Redis' own convention, its tools (RedisInsight groups by `:`), and the global rule; kept (2026-11-15) |

- These are the global naming rules already; no new rule is needed.
- `DotParts` checks parts of kebab-case joined by `.`; the named formats build on it with their own
  rules and keep an FQN of their own, so the catalog, the documents and the messages name them:
  - `KafkaTopic`: two parts, never ending in `.dlq` (only the Kafka library makes those);
  - `ConsumerGroup`: two parts (the three-part broadcast group is the library's);
  - `I18nKey`: three parts or more;
  - `RedisKey`: parts joined by `:`, three or more, the last one free (an id); keys are built,
    never split again, and scanned by the prefix before the last part.
- Not parts: an FQN (reverse domain, its last part may be PascalCase) has its own validator; a URN
  keeps `:` by its standard; env variables (`Cased<'const'>`), HTTP header names (`Cased<'train'>`)
  are plain cases, and `MetricName` is `Cased<'snake'>` with the `_total` rule of counters.

## Primitives and formats (user, 2026-11-15)

- The primitives of the type expression are the kinds JavaScript has at runtime: `string`,
  `number`, `boolean`, `bigint`, `date`, with `any` and `undefined`; the containers (`List`,
  `Array`, `Record`, `Map`, `Set`) stay built-ins too.
- Everything else is a format with an FQN, resolved one way: a primitive, a pipe, a validator.
  | Type        | Primitive                                       | Pipe                  | Validator      |
  | ----------- | ----------------------------------------------- | --------------------- | -------------- |
  | `PlainText` | `string`                                        | trim                  | not empty      |
  | `Integer`   | `number` (its cast already reads numeric texts) |                       | a safe integer |
  | `Email`     | `string`                                        |                       | the email form |
  | `Iban`      | `string`                                        | no spaces, upper case | the IBAN check |
- The built-ins `text` and `integer` of the core are removed and become the formats
  `leyyo.core.PlainText` and `leyyo.core.Integer`. A codemod of the CLI changes their uses
  (`@Field('text')` 940 times, `@Field('integer')` 463 times, and the core's own uses in asl,
  config and cast; 2026-11-15); `@Infer` classes and interfaces need nothing written.
- A format's `json-schema` part may set the schema's `type`, so `Integer` gives `type: integer`,
  not `number`.
- `Integer` is a safe integer (`Number.isSafeInteger`, up to ±2⁵³ − 1); larger values (some
  Snowflake ids, big amounts) are `bigint` or a text format. Its JSDoc and its catalog object say
  so.

## The primitive and the wire form (user, 2026-11-18; built 2026-11-19, todo [124])

- Every validator that can be a format type names its `primitive` (`'string'`, `'number'`,
  `'boolean'`, `'bigint'`, `'date'`): one given to `defineFormat`, or named as a type in a type
  expression or a type record. There is no default: naming one without it is a `DeveloperError`
  (`leyyo.core.format.no-primitive`) when the type is resolved or the format defined, instead of a
  text that is never cast (a `DateTime` format without `primitive: 'date'` would have stayed a
  string). A validator that only sits on a field of a known type (`IsTrimmed`, `MaxLength`)
  needs none. Changed without a transition: there were no users yet.
- The wire form follows from the primitive, in every reader:
  | Primitive | JavaScript | Wire (JSON)                         | JSON Schema                              |
  | --------- | ---------- | ----------------------------------- | ---------------------------------------- |
  | `string`  | `string`   | a text                              | `type: string`                           |
  | `number`  | `number`   | a number                            | `type: number` (`integer` for `Integer`) |
  | `boolean` | `boolean`  | `true` / `false`                    | `type: boolean`                          |
  | `date`    | `Date`     | an ISO 8601 text in UTC             | `type: string, format: date-time`        |
  | `bigint`  | `bigint`   | a decimal text (JSON has no bigint) | `type: string, pattern: ^-?[0-9]+$`      |
- The readers, checked 2026-11-19:
  | Reader            | Where                                                                                                                            | Follows                                                                |
  | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
  | cast              | the built-ins of the core: a `date` from ISO 8601 text (or epoch ms), a `bigint` from a digit text or a safe integer             | yes                                                                    |
  | answers           | `serialize` of the core: a `Date` as `toISOString()`, a `bigint` as `toString()`                                                 | yes                                                                    |
  | OpenAPI, AsyncAPI | `SchemaBuilder` of `@leyyo/doc` reads the `json-schema` part of the type; `bigint` had none (`{}`), fixed in the core            | fixed                                                                  |
  | GraphQL           | `@leyyo/graphql` (leyyo/graphql-mono [8]): the scalar from the format's primitive; `date` → `DateTime`, `bigint` → `Long` (text) | fixed                                                                  |
  | `leyyo extract`   | leyyo/cli-mono writes the format's FQN, not a JavaScript type; the primitive is read through `formatPrimitiveOf`                 | yes (a TS `bigint` field type is not mapped by `leyyo fill`; reported) |
  | the remote client | leyyo/http-mono: answers are cast as above; a request body with a `bigint` threw in `JSON.stringify`, now written as its text    | fixed                                                                  |
- A format may name its own GraphQL scalar, `scalar: { name, specifiedBy?, description? }` on its
  validator (`leyyo.core.Email` is `scalar Email @specifiedBy(url: ...)`, the mailbox of RFC
  5321); it needs a primitive and a PascalCase name (`leyyo.core.format.invalid-scalar`).
  `@leyyo/graphql` reads it; without one the scalar is the primitive's.
- `formatOf(fqn)` gives a format's FQN, primitive and scalar, `listFormats()` every format of the
  process (the validators with a primitive); `formatPrimitiveOf` stays for the union check.

## Rules as types: tags (user, 2026-11-15)

For interfaces and type aliases, the rules a class puts on with decorators are written as empty
marker interfaces, typia's way. A tag has the name and the FQN of its validator or pipe, under the
`leyyo` namespace of `@leyyo/rule-types`:

```ts
// @leyyo/rule-types
export namespace leyyo {
  export interface MaxLength<N extends number> {
    readonly [ruleTag]?: { fqn: 'leyyo.rule.MaxLength'; options: N };
  }
}
```

### Where the types live (user, 2026-11-15)

- `@leyyo/rule-types`: the tags, the format types and `Format<F, O>`; no dependency,
  environment-agnostic. A `-types` package and an Angular application depend on it without pulling
  a Node.js package. Its only runtime values are the lists of its literals (`CaseTypeItems`).
- `CaseType` (the literal of the cases) moves from `@leyyo/text-case` into `@leyyo/rule-types`,
  so `Cased<T>` is checked at compile time and `@leyyo/text-case` takes it from there: the tool
  depends on the types, never the other way (decided 2026-11-15).
- The tags are under the `leyyo` namespace (`import type { leyyo } from '@leyyo/rule-types'`):
  - no clash with TypeScript (`Lowercase`, `Uppercase`, `Capitalize` are its global types), other
    libraries (`Min`, `Max`, `Trim`, `Unique`, `Strict`, `Default`) or the user's own types;
  - a reader sees at once that `leyyo.X` is a rule;
  - the decorators keep their names (`@MaxLength(200)`, `@Strict()`), a value apart from the tag;
  - another scope puts its own tags under its own namespace (`foobar.TaxRule<...>`, FQN
    `foobar.TaxRule`, made with `RuleTag`; see "A project's own tags"), so the owner of a rule is
    read from the code.
- Not `$leyyo`: in the core it means the members only Leyyo packages use (`@internal`,
  `registry.$leyyo`, `ruleSets.$leyyo`), and `$` names are the developer's. Not `tags`: the
  registry already has `tags` (`registry.define({ tags: ['view'] })`). Not `rules`: the mixin
  function of the core (`rules(A(), B())`).
- A tag and its decorator are tied by their shared FQN, not by a shared file.

- Field rules join the field's type with `&`:
  ```ts
  interface CreateUserDto {
    name: string & leyyo.Trim & leyyo.MaxLength<200>;
    age: number & leyyo.Min<18> & leyyo.Max<120>;
    labels: string[] & leyyo.MinItems<1> & leyyo.Unique;
  }
  ```
- The tag's member is optional, so a plain `'abc'` is assignable: a tag constrains, it never brands
  (only formats with a canonical form are branded, see "Format types").
- The scanner reads each part of the intersection, its FQN and its literal arguments, into a rule
  and its options.
- Pipes run in order, and TypeScript may reorder an intersection, so pipe tags are read in their
  written order from the syntax, through aliases too. The pipes that are not idempotent
  (`Multiply`, `Divide`, `Escape`, `Unescape`, `Substring`, `Extract`) get a warning as tags.
- Which rules fit (2026-11-15, 144 validators and pipes in the core and leyyo/rule-mono): every
  validator and pipe with literal options or none (numbers, texts, lists and objects, dates,
  equality, `Pii`; `Trim`, `Lowercase`, `Round`, `PadStart`, `Replace`, `Sort`, `Default`, ...).
  Not needed: `IsIn` (a literal type), `IsInstanceOf` / `NotInstanceOf` (the field's type), the
  `Is*` format validators and `Email`, `Url`, `Host`, `Port` (the format types; `Iban<O>` is
  `string & IsIban<O>`). Not fitting, they need a runtime value: `ValidateIf`, message functions,
  views and groups; they go into `defineShape`.

### Class-level rules

Four validators of `@leyyo/rule-validator` target the class as well as a field
(`targets: ['field', 'class']`): `RequiresAny`, `RequiresEvery`, `BanKeysAny` and `BanKeysEvery`
check the keys of the whole input on a class, or of an object-valued field; `SortedKeys` is a pipe
of `@leyyo/rule-pipe`, not a validator. Every other validator targets fields, and `@ValidateIf`
looks at the whole input to decide whether a field's rules run.

- An interface takes class-level rules by extending marker interfaces; the scanner writes them as
  rules of the DTO, not as parents:
  ```ts
  interface ContactDto extends leyyo.RequiresAny<['email', 'phone']>, leyyo.Strict {
    email?: Email;
    phone?: PhoneNumber;
  }
  ```
- So the two ways do not drift apart, a class gets the same rules as class decorators:
  `@RequiresAny(['email', 'phone'])` on the class (the object validators gaining `class` among their
  targets), `@Strict()`, `@AllowExtraProperties()`.

### A project's own tags (user, 2026-11-26; built 2026-11-27, todo rule-210)

A project writes its own rules as tags in its own namespace, as Leyyo's are: `RuleTag<F, O>` of
`@leyyo/rule-types` carries the FQN `F` and the options `O`, and the options type is the one its
`defineValidator<O>` (or `definePipe<O>`) takes, so the IDE completes and checks the options of a
tag and `leyyo extract` reads them from the literal written in `O`. The sample uses the namespace
`foobar`:

```ts
// src/rules/tax-rule.ts: the validators of the project
import { defineValidator } from '@leyyo/core';

export interface TaxRuleOpt {
  readonly max: number;
}
export const TaxRule = defineValidator<TaxRuleOpt>({
  fqn: 'foobar.TaxRule',
  message: 'Must be at most {{max}}',
  check: (value, options) => ((value as number) <= options.max ? undefined : { max: options.max }),
});
export const SameCurrency = defineValidator({
  fqn: 'foobar.SameCurrency',
  targets: ['class'], // a rule of the whole DTO
  message: 'Must be in one currency',
  check: (value) => {
    const { net, vat } = value as { net: { cur: string }; vat: { cur: string } };
    return net.cur === vat.cur ? undefined : {};
  },
});

// src/rules/tags.ts: the tags, exported as a namespace from src/rules/index.ts
// (`export type * as foobar from './tags.ts'`)
import type { RuleTag } from '@leyyo/rule-types';
import type { TaxRuleOpt } from './tax-rule.ts';

export type TaxRule<O extends TaxRuleOpt> = RuleTag<'foobar.TaxRule', O>;
export type SameCurrency = RuleTag<'foobar.SameCurrency'>;

// src/invoice.ts: a DTO
import type { foobar } from './rules/index.ts';

export interface InvoiceDto extends foobar.SameCurrency {
  net: Money;
  vat: Money;
  rate: number & foobar.TaxRule<{ max: 20 }>;
}
```

- A tag is a type alias of `RuleTag` or an interface that extends it
  (`interface TaxRule<O extends TaxRuleOpt> extends RuleTag<'foobar.TaxRule', O> {}`): the two
  are the same tag to TypeScript and to `leyyo extract`, but typescript-eslint's
  `no-empty-object-type` (in its `recommended` config) refuses the empty interface, so the samples
  use the alias.
- `leyyo extract` finds the tag through the project's imports: a namespace (`foobar.TaxRule`, from
  `export type * as foobar` or `import type * as foobar`), a named import or a tag of the same
  file. A tag is a rule, never a record of its own. A tag of another package is read from its
  declaration files the same way, under its namespace export.
- A tag a DTO interface extends is a rule of the whole DTO, like `leyyo.RequiresAny<[...]>`; its
  validator lists `class` among its `targets`, else the first use is the developer error
  `leyyo.core.types.not-class-rule`. `defineShape` takes class rules too, after the field rules:
  `defineShape<InvoiceDto>('foobar.InvoiceDto', {}, [SameCurrency()])`.
- A tag whose FQN no loaded module defines (the module of its `defineValidator` was never
  imported, the FQN has a typo) is the developer error `leyyo.core.types.unknown-rule`, naming the
  field (`foobar.InvoiceDto.rate`) or the type and the FQN. The start checks the rules of every
  record read by then (a warm-up, `LIFECYCLE_SHOULD_WARM_UP_TYPES`, or the signatures of the
  mounted handlers) and stops; a record read later fails at its first use, as before. The check
  does not read the files itself, so an application that never reads a record still starts
  without reading them.

## Implied rules and the one place they are read

- The field's spec (`FieldSpec`) merges the explicit decorators and the rules its type implies (a
  format's pipe and validator, a literal's list), built at the class's first use and memoized. The
  pipeline, leyyo/doc-mono (OpenAPI: the validator's `json-schema` part, `format: iban`, and its
  `sample` values), AsyncAPI, GraphQL, the asserts and the catalog read the spec, never the
  decorators' metadata directly; a reader that does is moved first.
- An explicit decorator with options replaces the implied rule (`@IsIban({ countries: ['TR'] })`
  puts the narrowed rule into the schema, never `format: iban` twice).

## Nested types

The type expression is recursive, so nested forms keep their rules at every level:
`Record<Language, Array<Email>>` is an object whose keys are checked against the literal
`Language` and whose values are arrays of checked emails.

- OpenAPI follows:
  ```yaml
  type: object
  propertyNames: { enum: [tr, en] }
  additionalProperties: { type: array, items: { type: string, format: email } }
  ```
- TypeScript's meaning is kept: `Record` over a literal union needs every key; `Partial<Record<...>>`
  makes them optional; `Record<string, ...>` takes any key.
- The runtime checks every level: a key outside the literal, a missing key of a full `Record`, an
  item that is not an email; the path of the error names the level (`field.tr[2]`).
- What the core's walker (`types/walk.ts`) cannot walk yet is a part of [62].

## Utility types (user, 2026-11-15)

- Class DTOs have them already in the core: `PartialType`, `PickType`, `OmitType`,
  `IntersectionType` (`pipeline/mapped.ts`). Interfaces and type aliases use TypeScript's own.
- Supported in the expression, since they change the check: `Partial`, `Required`, `Pick`, `Omit`,
  `NonNullable`, `Record` and intersections (`A & B`).
- Over a DTO they stay references, never a flattened copy, so the explicit decorators of the
  source keep working: `@Field('Partial<com.company.CreateOrderDto>')`; a `Pick` / `Omit` with its
  keys. The usual case is an update DTO: every rule of the create DTO, every field optional.
- Front ends compose backend types the same way (`Pick`, `Omit`, `&`, the Angular rules).

## TypeScript's types, one by one (user, 2026-11-15)

| What                    | Types                                                                                                                                                                      | Done with them                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| ignored                 | `Readonly`, `readonly`, `ReadonlyArray`, `readonly T[]`, `ReadonlySet`, `ReadonlyMap`, `NoInfer`, `Promise`, `PromiseLike`, `Awaited`, `ThisType`, `as const`, `satisfies` | unwrapped, what they wrap is written                                           |
| supported               | `Partial`, `Required`, `Pick`, `Omit`, `Record`, `NonNullable`, `A & B`                                                                                                    | as above, over a DTO as references                                             |
| supported               | `Exclude`, `Extract`                                                                                                                                                       | narrow a literal union into a shorter list (`Exclude<OrderStatus, 'deleted'>`) |
| supported               | `keyof Order`                                                                                                                                                              | a literal of the field names (sort and filter fields, `pag`)                   |
| supported               | `Order['status']`, `(typeof ITEMS)[number]`                                                                                                                                | the field's type; Leyyo's literal pattern                                      |
| supported               | `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize`                                                                                                                     | over a literal, the changed list; over `string`, `IsUppercase` / `IsLowercase` |
| supported               | simple template literals (`` `order-${string}` ``, `` `${number}px` ``)                                                                                                    | a `Matches` pattern                                                            |
| resolved by the checker | `ReturnType`, `Parameters`, `InstanceType`, `ConstructorParameters`, a conditional or mapped type of a filled generic                                                      | the concrete type is written                                                   |
| supported (cli-421)     | a mapped type alias over `keyof T`: `{ [K in keyof T]: T[K] }`, `{ [K in keyof T]: T[K] extends From ? To : T[K] }`, with `?` / `-?`                                       | `T`, `ReplaceFields<T, From, To>`, wrapped in `Partial` / `Required`           |
| left out (not data)     | fields of a function type, `ThisParameterType`, `OmitThisParameter`, symbol keys, `unique symbol`, `never`                                                                 | with a warning; a format type's symbol is read only to know the format         |
| unresolved              | `any`, `unknown`, `object`, `{}`, conditional or mapped types over a type parameter never filled, `infer`, template literals no pattern can say                            | a warning; a type by hand is asked for                                         |
| built-in objects        | `Date`, `bigint`, `Uint8Array`, `Buffer`, `URL`, `RegExp`, `Map`, `Set`                                                                                                    | built-ins of the expression (below); others unresolved                         |

## Mapped types: `ReplaceFields` (cli-421, 2026-11-29)

The form is the smallest one that says the mapped types data uses: one more utility type of the
expression, `ReplaceFields<T, From, To>`, beside `Partial` and `Required`. It is no generic record
and no conditional in the expression: `leyyo extract` writes each use of a mapped type alias out, so
the alias (`StoredValue<T>`) gets no record and the core needs neither type parameters of aliases
nor an `extends` relation of types.

- `{ [K in keyof T]: T[K] }` is `T`; `{ [K in keyof T]: T[K] extends From ? To : T[K] }` is
  `ReplaceFields<T, From, To>`; `?` wraps either in `Partial`, `-?` in `Required`; `readonly` changes
  nothing. `StoredValue<JobPause>` of leyyo/scheduler-mono is
  `ReplaceFields<leyyo.scheduler.JobPause, date | undefined, string>`.
- `T extends From` is read as "every member of the field's union is a member of `From`", the
  `undefined` of an optional field included: `date | undefined` lies inside `date | undefined`, not
  inside `date`; `string | date` lies inside neither. It is TypeScript's answer for the unions of
  names and literals data has, without a type relation in the core.
- The core makes a mapped DTO of `T` (`ReplaceFieldsType` of `pipeline/mapped.ts`, sub-kind
  `replace`): a replaced field has the type `To` (with `undefined` when it was optional) and none of
  the validators and pipes of its old type; the others are `T`'s. Its contract name is
  `{scope}.ReplaceFields{Name}`.
- Any other mapped type (an `as` clause, a value other than `T[K]` or that conditional, keys of
  something else, `From` or `To` naming a type parameter) is a problem of `leyyo extract`: the type is
  written by hand.

## Records of a framework's shapes (cli-421, 2026-11-29)

A library whose exported interfaces are mostly options, providers and hosts records only the shapes
that are data: `"leyyo": { "gen": { "shapes": [...] } }` in its package.json lists them, and
`leyyo extract` keeps them, its `@Infer` classes and handler signatures, and what they reach.
`@leyyo/core` records `PublicError` and `ErrorResponse` this way (with `ErrorItem` and
`ErrorParams`, `Record<string, unknown>`: a `PropertyKey` key is a text), so a type of another
package can name `leyyo.core.PublicError` (`IsolatedRunNotice.error` of leyyo/scheduler-mono);
`@leyyo/http` records `HookPollResponse` and `HookAckRequest`. Typing every interface of the core
would record about 430 types and leave about 100 problems (callbacks, classes, tokens) for nothing
a caller sends.

- `PageQuery` of `@leyyo/common-http` is a DTO with an FQN (`leyyo.http.PageQuery`) and `@Field`s:
  it needs no record. `JobDeclaration` and `JobControl` are shapes of `@leyyo/scheduler`, recorded
  with the rest of its types.
- `HttpRequest` of `@leyyo/server` gets no record on purpose: it is the raw request, which a handler
  takes with `@RawInput()` (never recorded, cli-t453). A record would let a handler without
  `@RawInput()` be typed with the request as its input, parsed from the sources as if it were one.
- `@leyyo/server`, `@leyyo/common-http` and `@leyyo/http` share the FQN prefix `leyyo.http`; the
  `packages` map of a `types.json` keeps one package per prefix. All three register with
  `packageGuard`, so their records are read anyway; only a types-only package relies on the map.

## Wrappers and built-in types (user, 2026-11-15)

- Wrappers that change nothing at runtime are unwrapped by `leyyo fill` and `leyyo extract`, which write what they
  wrap: `Readonly<T>` and `readonly`, `ReadonlyArray`, `readonly T[]`, `ReadonlySet`, `ReadonlyMap`,
  `NoInfer<T>`; `Promise<T>`, `PromiseLike<T>` and `Awaited<T>` in signatures.
- Built-in types of JavaScript, the DOM and Node.js have no FQN and no catalog entry; they map to a
  built-in of the expression (`Date` to `date`, `bigint`, `Uint8Array` / `Buffer` to binary,
  `URL`); one they do not know is a warning.

## The project's settings (user, 2026-11-15)

A developer tells `leyyo fill` and `leyyo extract` about types Leyyo does not know: their own, or a library's. Leyyo
keeps its own lists (above); a project's lists add to them and never need a change in Leyyo. They
are build-time settings, so they live in `package.json`:

```json
"leyyo": {
  "fill": {
    "ignore": ["velo.MyReadonly", { "type": "velo.MyType", "arg": 1 }, "type-fest#ReadonlyDeep"],
    "replace": {
      "WeakSet": "Set",
      "velo.Money": "string",
      "decimal.js#Decimal": "leyyo.rule.IsDecimal"
    }
  }
}
```

- `ignore`: generics that change nothing at runtime; their type argument is written
  instead (the first one, or the one `arg` names).
- `replace`: a type written as another one, keeping its type arguments (`WeakSet<T>` is a
  `Set<T>`); the target is a built-in, a DTO's FQN or a format's FQN (so a library's `Decimal` is
  checked by a validator).
- A type is named by its FQN (the project's own types), by `package#Export` (a library's, which has
  no FQN), or by its plain name (a built-in type).
- Order: `replace`, then `ignore`, then Leyyo's own lists; a project's entry wins over Leyyo's for
  the same type.
- In a monorepo the root's settings apply to every workspace, and a workspace adds its own.
- A name that never matched gets a warning, so stale entries are found.

## Mixins (user, 2026-11-15)

- In Leyyo a mixin is a rule: `defineRule(fqn, (params, Base) => class extends Base { ... })`,
  combined with `rules(A(), B())`. The classes that extend it inherit its decorators, its `@Field`s
  among them, so the runtime needs nothing new.
- `leyyo fill` fills the `@Field()`s of a rule's class expression too (`leyyo extract` its record when it is `@Infer`), with its type parameters as
  the class's; a class extending `Crud({ entity: Order })` resolves the rule's `T` to `Order`.
- Mixin interfaces, an interface merged with a class of the same name to type what a mixin adds
  (`interface OrderController extends CrudApi<Order> {}`), carry no decorators; their fields come
  from the rule's class. A pair of the class / interface patterns (`docs/products.md`) is not made
  of them.

## Safety (user, 2026-11-15)

- Unknown fields: the core has `@Dto({ extra })` with `strip` (the default) and `reject`
  (`pipeline/dto.ts`). It becomes three modes (user, 2026-11-15):
  | Mode                   | Marker of an interface               | Class                                                   | Fields the DTO does not declare                                                                                                 |
  | ---------------------- | ------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
  | default                | none                                 | none                                                    | dropped, never an error; a `warn` log with the DTO's FQN and the extra keys (never their values), at most once per DTO a minute |
  | `AllowExtraProperties` | `extends leyyo.AllowExtraProperties` | `@AllowExtraProperties()` or `@Dto({ extra: 'allow' })` | kept as they came, unchecked; OpenAPI `additionalProperties: true`                                                              |
  | `Strict`               | `extends leyyo.Strict`               | `@Strict()` or `@Dto({ extra: 'reject' })`              | the `unknown field` violation; OpenAPI `additionalProperties: false`                                                            |
  - The warning is limited by time per DTO, never by remembering the key sets seen: a client
    sending new keys on every call would grow such a set without end (fixed 2026-11-15).
  - Keeping extras opens the door to mass assignment; `AllowExtraProperties` is for pass-through
    data (metadata, a payload carried on), never for a record that is written as it comes.
  - The default may be changed per application in its settings (a `Strict` default for an
    internal API); a DTO's own marker wins.
- Depth: the walker already stops at 64 levels (`maxDepth` of `types/walk.ts`). Added: a limit of
  items for arrays, sets, maps and records, and of keys for objects, with a default and an option,
  so a huge body cannot tie up a service; recursive types (`children: TreeNode[]`) are resolved
  through lazy references, never in a loop.
- Hostile input, fixed 2026-11-27 (the security review of `docs/security-review-2026-11.md`):
  - Problems: `maxIssues` (100, `INPUT_MAX_ISSUES`) counts type problems and broken rules of one
    walk together; at the limit the walk stops, every later visit fails at once and the list ends
    with one `TooManyIssuesError` (a `TypeMismatchError` at the root path, so `issues` stays one
    type). A `trial` stops at its first problem, as it fails on any; `withMode` hands the other
    walk what is left of the budget. Before, a 1 MiB body of 250,000 wrong numbers built as many
    errors, 2.2 s of CPU per request, and a stack string of 322 MB when it was read. A
    `MultipleError` joins only the stacks of its first five items (`MAX_SUPPRESSED`).
  - Entity references: the string cast unwraps `{ id }` once, and only an id that is a string, a
    number or a bigint; a nested reference recursed outside `maxDepth` and overflowed the stack (a
    500 instead of a 422).
  - The log copy: values kept as they came (`unknown`, `allow` extras) are out of reach of
    `maxDepth`, so `redact` stops at 64 levels with `[Deep]`, and a copy that throws gives
    `[Unreadable]` (per field of a log line), never the raw value. Before, a deep `meta` made the
    copy overflow and the line was written unmasked. The `response` copy keeps no limit: an
    overflow there fails the answer, which is closed, not open.

## What a class gives, for interfaces (user, 2026-11-15)

- Defaults: in the options of a format type, filled by a pipe when the value is missing:
  `limit?: Integer<{ min: 1, max: 100, default: 10 }>`.
- Marker types: `Secret<T>` (masked in logs and answers, the type of `@Secret()`), `ServerSet<T>`
  (`id`, `createdAt`: set by the server, ignored in input, `readOnly: true` in OpenAPI), so a
  create and a read DTO need no `Omit` each time.
- JSDoc tags: `@deprecated` (OpenAPI `deprecated: true`, the catalog, radar), `@example` (the
  examples of the documents), `@since` (the catalog's version).

## From the same records (user, 2026-11-15)

- Front-end checks, later (todo [66]): `types.json` published with a `-types` package lets Angular
  check a form with the same rules (`formOf<CreateOrderDto>()`, a typed `FormGroup`); needs
  browser copies of the format checks (the rule packages are Node.js only). Goes with Precognition
  (leyyo/rule-mono [8]).
- Test data: no new generator. `SampleBuilder` of `@leyyo/doc` (leyyo/doc-mono) already builds
  values from a JSON Schema and the validators' `sample` parts, with `seed: 'random'` for test data
  and mock servers; `sampleOf<CreateOrderDto>()` is a thin entry over it, on the DTO's schema
  (user, 2026-11-15).
- Mobile, last (todo [67]): the Dart models of the monorepo rules generated from `types.json`
  instead of quicktype, with their checks.
- Compiled checks (todo [65]): a class's rules compiled into one function at first use (as ajv and
  typia do), faster than walking field by field; fits the lazy design.

## Warnings of `leyyo fill` and `leyyo extract`

- Redundant validator: an explicit validator without options (or with only default options) that
  the type already implies (`email: Email` with `@Email()`, `color: RgbColor` with
  `@IsIn(RgbColorItems)`); "do not write it". `leyyo doctor --fix` removes it.
- Redundant pipe: only when it is safe, the explicit pipe being the field's only pipe or standing
  where the implied one runs (first); otherwise nothing is said, since pipes run in order and
  removing one may move it. `--fix` never removes a pipe.
- Mismatch: `email: Email` with `@IsIban()`; a filled `@Field` that no longer matches the
  TypeScript type (reported today).
- Unresolved: what TypeScript's checker cannot turn into concrete members (a conditional or mapped
  type over a type parameter that is never filled, template literal types beyond a literal list),
  `any` / `unknown`, a name without an FQN or without a manifest; the field is left for a type by
  hand.
- A union of formats (`Iban | Email`) implies no rule; a warning says so.
- An ESLint rule would need typescript-eslint's type information (slow, heavy to set up);
  the CLI comes first.

## Classes a rule builds (user, 2026-11-18)

`leyyo fill` reads the classes declared or returned inside functions too, so a class a rule builds
(`defineRule(fqn, (o, Base) => { class CrudBase extends Base { ... } return CrudBase; })`) gets
its empty `@Field()`s filled where the type is fixed. A type that names the rule's parameters or
type parameters (`InstanceType<typeof o.entity>`) is known only per build: it is never guessed, a
warning asks for `@Field(o.entity)` written by hand, which runs per build and so gives the right
type (cli-mono todo [13], closed). Binding type parameters from the rule's options in the core was
weighed and dropped: more machinery for a case written by hand in one line.

## Unions (user, 2026-11-17)

Today a union takes the first member the value already matches, in the written order, then (lenient)
the first member it converts to (`walk.ts`, `_visitUnion`); a union alias of `@Infer` types is
picked by a discriminant `leyyo extract` guesses from the members' literal fields (`discriminantOf`,
the same file only, the first candidate). Both are fragile; this section replaces them.

### Discriminators

A union of object types (`Car | Truck | Bicycle`) is told apart by one field whose value names
exactly one member (`type: 'car'`). The value of each member is declared once, on the member or in
one central place, so a union needs no annotation wherever it is used:

- The member's own literal field, TypeScript's discriminated union: `interface Car { type: 'car' }`,
  `type: VehicleKind.Car`, or in a class `@Field("'car'") type = 'car' as const`. `leyyo extract` reads
  it with the type checker: members of other files and packages, fields of parent types, enum
  members, literals compared by value.
- A central file, for members whose type has no such field or cannot be changed (another
  package's type, a field only on the wire):
  `variants.define('type', VehicleKind, { car: Car, truck: 'com.other.Truck' })`. A member is a class
  or an FQN (interfaces have no runtime value). The arguments are literals, so `leyyo extract` reads
  the call from the source and the core registers it at runtime: one source, two readers. With an
  enum or a literal list as the second argument, the mapping is checked to be complete (a value
  without a type, or a key outside the list, is a developer error).
- At one use, for those who prefer it: `@Discriminator('type', { cr: Car, tr: 'velo.Truck' })`
  next to `@Field` (classes or FQNs as the values), and in TypeScript
  `Discriminated<'type', { cr: Car; tr: Truck }>` (top-level, a type, not a `leyyo.*` rule). It
  expands to `(Car & { type: 'cr' }) | (Truck & { type: 'tr' })`, so TypeScript narrows on it;
  `leyyo extract` reads the map from the type argument, so it works for interfaces and type aliases,
  and the members must be named, exported types (an inline object type has no FQN: a problem).
  The positional form (`Discriminator<Car | Truck, 'type', 'cr', 'tr'>`) was dropped: TypeScript
  does not keep the order of a union's members.
- No default from the class name (`Car` → `'car'`): renaming a class would change the wire value
  silently, and minifiers rename classes.

The registrations are one class with one instance (user, 2026-11-17): `Variants` /
`VariantsImpl` / `variants` of the core. `define(field, list, map)` by a field, `defineKeys(map)`
by the keys, `of(type)` the rules of a type (`[{ field: 'type', value: 'car' }]`), and
`$testReset` for tests (what it clears, all or one type, is the developer's to say). Registrations
come before the lifecycle locks, like decorators.

Choosing the field of a union:

- A type may have values for several fields (`type` for `Fleet = Car | Truck`, `fuel` for
  `Charging = Car | Scooter`); each union picks the one field every member has a value for.
- When several fields are common, the union names the field (`@Discriminator('fuel')`,
  `Discriminated<'fuel', ...>`); the values still come from the members. Without it the start
  fails with the candidates in the message, never a silent pick.
- A field is a discriminator only when each value names one type; a field any member may hold any
  value of (a country code on every vehicle) is plain data.

Conflicts (user, 2026-11-17): two declarations that say the same (a member's literal field and a
`Discriminated<>` with the same value) are fine (`leyyo doctor` may note the redundant one). Two
that differ are a developer error: a local declaration against a member's rule (another field or
value), a member's literal field against its `variants.define`, two `variants.define` for one type
and field with different values, and two members of one union with the same value. No silent
precedence (a local declaration winning over a global one): who wins would have to be read from
the code. If one type must go with two values on the same field (`'car'` to an outside API, `'cr'`
inside), an explicit option of the local declaration is added then (`{ override: true }`).

A rule against the member's own structure is a developer error too (user, 2026-11-17): the rule
names a field the member has as optional; the value of the rule is not one the member's field allows (`type: 'cr'` against
`type: 'car'`, or against `type: 'sedan' | 'cabriolet'`); a key of `defineKeys` is a required field
of another member of the same union too (`passengers → Bus`, and `Truck` has `passengers`); the
field's type cannot hold the value (an object where a literal is meant). `leyyo extract` checks them
against the TypeScript types, the core against the records and the `@Field`s at the start.

A field the member does not declare at all is no conflict: it is a field on the wire only
(`variants.define('kind', ...)` for types without `kind`). A key of `defineKeys` must be a required
field of its member. Built 2026-11-17 in the core (`pipeline/variants.ts`). A wire-only field stays on the picked
value of the input (the extra mode would drop it) and `serialize` writes it for every instance of
the type (2026-11-18).

Two kinds of conflict (user, 2026-11-17): a conflict of declarations is always a developer error
(the code is wrong); a value that fits no member or more than one (a request with no key, or with
`passengers` and `capacity`) is a validation error of the caller (422, at the field's path, such as
`$.vehicle`), never a developer error: the code is right, the data is not.

Where they are checked: `leyyo extract` reports them at build time (it sees every declaration
statically), and the core at the start (the decorators and `variants.define` register at runtime,
and a published record may be stale), never at the first call. Registrations follow the registry:
after the lifecycle locks, a late one is a `LateSetupError`.

What follows from one declaration: the input walk picks the member by the field (a wrong value is
reported at the field); OpenAPI gets `oneOf` with `discriminator.propertyName` and `mapping`;
`SampleBuilder` picks a member, then writes its value into the field; GraphQL unions resolve the
type by it.

### Members without a common field (user, 2026-11-17)

`Car extends Vehicle { type: 'sedan' | ... }`, `Bus extends Vehicle { passengers: number }`,
`Truck extends Vehicle { capacity: number }` share no field with a value per member.

- By the key that is there, TypeScript's `'passengers' in v`: `leyyo extract` finds for each member a
  required field no other member has (`type` for `Car`, `passengers` for `Bus`, `capacity` for
  `Truck`; the fields of `Vehicle` are common, optional fields never count) and records
  `discriminant: { by: 'key', keys: { type: 'Car', passengers: 'Bus', capacity: 'Truck' } }`.
  The core picks the member whose key the value has: none is a validation error naming the
  keys, two (`passengers` and `capacity`) a validation error naming both members, never a silent
  pick.
- Used on its own for a union with no common field. A member without a required field of its own
  (one whose fields are a subset of another's) is a problem of `leyyo extract` and a developer error
  at the start: declare a field (`variants.define`) or the keys.
- Declared by hand when the computed keys do not fit: `variants.defineKeys({ type: Car,
passengers: Bus, capacity: Truck })`. Each entry is a rule of its member, not of one union:
  wherever `Car` is in a union, a value with `type` is a `Car` (user, 2026-11-17). Members may be
  registered one at a time (`variants.defineKeys({ type: Car })`); the conflict rules above apply.
- What matters is that the runtime finds the member: once picked, the value is walked as that
  member (its fields, validators, pipes, extra mode) and its problems name that member's fields.
  OpenAPI shows such a union as `oneOf` with each member's `required`, which is enough (user,
  2026-11-17).
- At one use, next to `@Field`: `@DiscriminatorKeys({ type: Car, passengers: Bus, capacity:
'velo.Truck' })` (classes or FQNs). A decorator of its own, not an overload of
  `@Discriminator` (user, 2026-11-17): the map's keys mean another thing (field names, not values),
  and the registry marks the two as conflicting, so both on one field fail when the class is
  defined. The map is required: a form without it (`@DiscriminatorKeys()`, "compute the keys")
  was dropped, since keys are used on their own when no field is common, and choosing keys over a
  common field has no case. The map is checked against the union of `@Field` and against the
  computed keys, like `@Discriminator`.
- In TypeScript, `vehicle: DiscriminatedKeys<{ type: Car; passengers: Bus; capacity: Truck }>`:
  the field `type` there means `Car`, `passengers` means `Bus`, `capacity` means `Truck`. It
  expands to `Car | Bus | Truck` (adding no field: the keys are in the members), `leyyo extract` reads
  the map from the type argument, so it works for interfaces and type aliases. Made with [121]
  (user, 2026-11-17); it overrides the computed keys or writes them out, under the same conflict
  rules.
- Its one risk is a later change: a field added to another member (`capacity` on `Bus`) makes two
  members alike. `leyyo extract` reports it at build time and the core at the start, so it never breaks
  silently. A field on the wire (`variants.define('kind', ...)`) does not have this risk; it stays
  an option, with no note pressing for it.

A boolean literal names a member like a string or a number (cli-421, 2026-11-29): `{ ok: true;
body: T } | { ok: false }` is told apart by `ok`, where the keys alone cannot (the second member has
no field of its own). `VariantValue` is `string | number | boolean`; the input matches the value as
it is, so a text `'true'` names no member.

### Built (2026-11-17 and 2026-11-18, todo [121])

- leyyo/common-mono: `variants` (`define`, `defineKeys`, `of`, `discriminatorOf`, `check`) and
  `variantResolver` (the pure resolution, `pipeline/variant-resolver.ts`), `@Discriminator`,
  `@DiscriminatorKeys`, the union walk picking by a field or a key, the start check, the
  discriminators of fields and type aliases in the records, a field on the wire only kept in the
  input and written by `serialize`.
- leyyo/rule-mono: `Discriminated`, `DiscriminatedKeys` in `@leyyo/rule-types`.
- leyyo/cli-mono: `leyyo extract` records them on fields and type aliases, reads `variants.define` /
  `defineKeys` from the source and checks every union with `variantResolver` at build time; a
  member of an enum used as a type is its literal; the syntax-only `discriminantOf` is gone (the
  members' records tell it). `leyyo fill` writes `@Discriminator` for a `Discriminated<>` field of
  a `@Field` class.
- leyyo/doc-mono: OpenAPI `oneOf` with `discriminator` and `mapping`; samples keep each member's
  value. leyyo/graphql-mono: a GraphQL union in answers (`resolveType` by the class, the field or
  the key); input stays JSON, since GraphQL has no input unions.

### Members that hold each other

A member whose values all fall inside another member never gets picked, or turns validation off:

| Union                                           | Today                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `string \| Email \| Phone`                      | always `string`; `Email`, `Phone` and their pipes never run (TypeScript reads it as `string` too) |
| `number \| Integer`                             | always the same number; the options of `Integer` never apply                                      |
| `string[] \| List<string> \| Set<string>`       | `List<string>` is `string[]`: never picked; from JSON never a `Set`                               |
| `Record<string, string> \| Map<string, string>` | from JSON never a `Map`                                                                           |

- A format with its own primitive (`Email` and `string`, `Integer` and `number`, `PlainText` and
  `string`) and two spellings of one type (`List<T>` and `T[]`) in one union are a developer
  error: `leyyo extract` and `leyyo fill` report them, the core when it parses the type expression (at
  the start). The message says what the union means and the fix: "`Email` is part of `string`, so
  this union is `string`; write `string`, or drop it: `Email | Phone`."
- Different runtime types (`string[] | Set<string>`, `Record | Map`) stay; the document notes that
  JSON input never gives the `Set` or the `Map`.
- Different formats (`Email | Phone`) are tried in the written order; a value two formats accept
  (a `Slug` that is also a `Username`) takes the first. This is written in the docs of unions.
- Built 2026-11-18 (todo [122]): `unionMembers.heldOf` of the core finds them, with the primitive
  of each format from `formatPrimitiveOf`; the core refuses them when it reads a field's type (at
  the start), `leyyo extract` and `leyyo fill` report them (formats of the process only: core's, or a
  package the CLI imports). The notes are in the README of `@leyyo/core`, "Unions".

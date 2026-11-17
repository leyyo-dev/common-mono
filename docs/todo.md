# Roadmap

The work left across the leyyo repositories, by phase. Each item names the repository that owns
it; the details live in that repository's own `docs/todo.md` where it has one. What is done is in
`docs/STATUS.md`.

## Phase 2

### cli

- [4][low] Write `leyyo migrate nest` (user, 2026-11-08): a ts-morph codemod from NestJS to
  Leyyo, a report first (`--dry-run`); after the refactor, grown while the NestJS projects move to
  impala-rd (its `docs/todo.md`).

## Phase 4

### cqrs and event sourcing

- [15][nth] Add event sourcing: the state of a record built from its stored events, with
  snapshots.

## From Spring (user, 2026-11-15)

What Spring has and Leyyo lacks. The method decorators below (`@CircuitBreaker`, `@Retryable`,
`@Transactional`, `@Cacheable`) wrap any service method, not only handlers: today
`defineInterceptor` wraps handlers only.

- [42][mid] Add schema migrations and data migrations (Flyway / Liquibase): versioned SQL or TS
  steps, a `leyyo migrate` command and a run at start, for the `sql-*` drivers (leyyo/sql-mono,
  leyyo/cli-mono).
  - Model factories (Laravel): a factory per entity builds valid records with fake values
    (`userFactory.count(10).create()`), with states (`.trashed()`), for tests and demos
    (leyyo/test-mono).
  - Seeders (Laravel `db:seed`): the starting data of an environment, run by a command and
    once per version, next to the migrations.
  - When several pods start together, only one runs the migrations and the seeders; the others
    wait until it is done. The lock is the database's own (PostgreSQL advisory lock, MySQL
    `GET_LOCK`, SQL Server `sp_getapplock`, Oracle `DBMS_LOCK`), held by the migration tool, not a
    general lock API (none is needed elsewhere, decided 2026-11-15: the scheduler claims its runs,
    records use `_revision`).
- [43][hot] Add a circuit breaker (Resilience4j): `@CircuitBreaker` on service methods and on the
  calls of `@leyyo/http` and `@Remote`.
- [44][hot] Add `@Retryable` on service methods, on `@leyyo/util-retry`.
- [45][hot] Add a declarative `@Transactional` on service methods, with propagation
  (`required`, `requires-new`, ...) and isolation, over `db.transaction` and the unit of work of
  the `call` scope.
- [46][mid] Add `@Cacheable` (and its eviction) on service methods, on `@leyyo/cache-aside`.
- [47][low] Add a state machine (Spring Statemachine): states, transitions and guards, tied to an
  entity's status field.
- [48][mid] Add a saga / process manager: a business process over several services with
  compensating steps, on cqrs and the outbox (leyyo/cqrs-mono).

## From .NET (user, 2026-11-15)

- [49][mid] Add a data protection area (ASP.NET Core Data Protection API): a key ring with
  rotation, kept in a store, that encrypts and decrypts cookies, tokens and sensitive fields.

## From Laravel (user, 2026-11-15)

- [50][mid] Add a local development environment that starts a service with everything it needs
  in one command (`leyyo dev`), perhaps in a monorepo of its own.
  - Laravel Sail: `sail up` starts the app, MySQL, Redis, Mailpit, ... in Docker from the
    project's `docker-compose.yml`.
  - .NET Aspire: an AppHost in C# lists the services and the containers
    (`builder.AddPostgres("db")`, `builder.AddProject<Api>().WithReference(db)`); one run starts
    them, passes the connection strings to the services and shows their logs, traces and metrics
    on a dashboard.
  - Leyyo: the containers of the docker catalog (`my-*`, never a compose file) started from what
    the service's manifest says it uses, their values given to its `.env`, the services of the
    playbook started together, and their OpenTelemetry traces on a local dashboard.

## Comparisons with other frameworks (user, 2026-11-15)

Done so far: NestJS (`docs/nestjs-comparison.md`), Spring, ASP.NET Core and Laravel (the sections
above).

- [51][nth] Compare Leyyo with the other frameworks and add what is worth taking to this list, in
  this order:
  - ABP Framework (.NET): multi-tenancy, audit log, settings, feature management per tenant or
    plan, permissions, ready modules.
  - Quarkus and Micronaut (Java): Dev Services (containers started from the dependencies),
    continuous testing, DI, AOP and HTTP clients generated at build time.
  - Dapr and Encore: building blocks with swappable drivers, workflows; infrastructure declared in
    code, typed calls between services, a local dashboard.
  - AdonisJS (Node.js, close to Laravel), Moleculer (microservices, resilience built in),
    LoopBack 4, FeathersJS.
  - Django (the admin panel), Ruby on Rails, Phoenix (channels, Presence, supervision trees),
    Axon Framework (CQRS, event sourcing, sagas), Temporal (durable workflows), go-kit and
    Kratos.

## Type reflection (user, 2026-11-15)

The design is `docs/type-reflection.md`; the scanner is [4] of leyyo/cli-mono, the format types
[9] of leyyo/rule-mono.

- [62][hot] Type reflection, step 1 of [62], [102]-[106] ([102]-[104], [107] done 2026-11-17), what
  is left (the rest built 2026-11-17: `@Infer`, `typeRecords`, format types by a validator's FQN
  with the canonical pipe implied, `LIFECYCLE_SHOULD_WARM_UP_TYPES`, the `number` primitive of
  `IsLatitude` and `IsLongitude`): a missing record on a developer machine logged as `error` and
  written to `.TODO.md` (g:tdo.1.2) once the core has a writer for it.
- [64][hot] Find every package's assets in a bundle (esbuild, serverless): today a package's
  folder is `assets` next to its guard file (`registry/package-assets.ts`), and in a bundle every
  package's `import.meta.url` is the bundle, so all packages point to one `assets` folder and their
  `i18n/*.json` and `settings/default.json` clash or are missing. `leyyo build` (leyyo/cli-mono
  [6]) copies them into a folder per package (`assets/@leyyo/core/...`) next to the bundle, and
  `packageAssets` reads them there when it runs from a bundle.
- [65][hot] Compile a class's checks into one function at its first use (as ajv and typia do),
  instead of walking it field by field; fits the lazy design (`docs/type-reflection.md`).
- [66][low] Check Angular forms with the rules of the records of a `-types` package
  (`formOf<T>()`, a typed `FormGroup`), with browser copies of the format checks; with
  Precognition (leyyo/rule-mono [8]). Postponed (user, 2026-11-15).

## Developer warnings (user, 2026-11-15)

- [63][mid] Make `DeveloperWarning` with `@Suppress` the one way of developer warnings.
  - Every warning about a mistake a developer fixes is a `DeveloperWarning` with a dot-case key
    (lowercase words joined by `.`, no `-`): the plain `warn` logs of the lifecycle become
    `leyyo.core.settings.unmatched` ("settings match no class"), `leyyo.core.config.unmatched`
    ("config key matches no field"), `leyyo.core.security.none` ("no security layer"),
    `leyyo.core.override.empty` ("overrider writes no member of its target"). Runtime states stay
    plain `warn` logs (connection down, probe timed out, asset folder watch stopped, lifecycle unit
    reports dropped).
  - `@Suppress(key, reason)` on a class or a method, read from its decorator metadata (no source
    file, so it works from `dist` and in bundles): `developerWarnings` checks it before logging,
    and a silenced warning is logged at `debug` with its reason. Only `DeveloperWarning`s can be
    silenced.
  - The startup size check (`lifecycle/size-check.ts`: 10 public methods of a service, 10
    endpoints of a class) is removed: it reads every class's source file at startup for a result
    that changes nothing at runtime. It moves to `leyyo/max-methods` and `leyyo/max-endpoints` of
    `@leyyo/cli-eslint` (leyyo/cli-mono [5]); the core no longer reads `claude-ignore` markers, and
    the classes that carry `claude-ignore sty.3` are moved to ESLint's disable comment.
  - The keys of `DeveloperError` stay kebab (`leyyo.core.dto.no-type`); only warnings take dot
    case.

## Products (user, 2026-11-15)

Applications of Leyyo itself, designed like the impala-rd ones (backend services and Angular UIs)
but built in leyyo on Leyyo's own packages; each on its own subdomain of the corporate domain (not
chosen yet, written `{domain}` here). The design, their links and the open questions are in
`docs/products.md`. The site (`{domain}`, `docs.{domain}`) is [22] and [23].

- [52][low] Build `portal-mono`, the shared base of the products: one machine-readable list of
  the Leyyo packages (purpose, peers, area, kind) that radar, market, studio and the site all
  read, the accounts and teams, and the Angular shell (`portal-ng`). Sign-in (`id.{domain}`) and
  authorization are impala-rd's OIDC server and IAM, not written in leyyo (user, 2026-11-15); the
  gateway is at `api.{domain}`. One monorepo per product besides it (`docs/products.md`). When
  the domain is chosen, also fill `domains` in leyyo's `placeholders.md` (`bugs.email`,
  `author.email` of g:npm).
- [53][low] Build radar (`radar.{domain}`, `radar-mono`): a developer adds projects by their
  `package.json` name with their `@leyyo/*` packages, or pastes a `package.json` /
  `dependencies` / `package-lock.json`; only the `@leyyo/*` entries are kept. Notifies of new
  features, version raises (by semver part, against the declared range), vulnerabilities,
  deprecated and migrated packages, compatibility (which packages to raise together), `engines`
  and peer changes, end of support and yanked versions; by email, webhook, Slack/Teams, RSS, with
  digests and snoozing; `leyyo doctor` can sync a project from CI with a token.
- [54][low] Build market (`market.{domain}`, `market-mono`): a catalog of community npm packages
  built on Leyyo (plugins) and of apps in git repositories (showcase); metadata read from npm or
  the repository, never code run; a `leyyo` field in `package.json` (`provides`, `area`, `name`)
  for plugin manifests, `leyyo-plugin` keyword for discovery; badges `official`, `verified`,
  `unverified`; compatibility from the peer ranges, OSV scan, reports and takedown. "hub" is not
  a possible name (`@leyyo/app-hub`).
- [55][low] Build studio (`studio.{domain}`, `studio-mono`): build a project by drag and drop
  (a blueprint; not "playbook", which is leyyo/playbook-mono); the blueprint is a manifest that the
  same generator as `leyyo new` / `leyyo generate` turns into code, as a zip or with
  `leyyo new --from <blueprint-id>`; community plugins of market in its palette.
- [56][low] Decide whether to run an own npm registry (`registry.{domain}`): build-number and
  beta versions for early users, a mirror of npmjs, closed distribution of paid packages. If so,
  write it as a Leyyo service (tokens from `id`, tarballs on leyyo/bucket-mono, publish events to
  radar) instead of a hosted Verdaccio.
- [57][low] Add a status page (`status.{domain}`) once radar's API or studio are used from outside:
  the state of every product, incidents, planned maintenance, subscriptions; on infrastructure
  apart from the products (Uptime Kuma, Gatus or Upptime).
- [58][low] Decide how paid packages are sold: a public package with a license key checked at
  runtime (no registry needed), or closed distribution through the registry of [56]; and, for paid
  plugins of others in market, whether market takes the payment and issues the license.
- [59][low] Build the object catalog of portal: every enum, literal, decorator, class, error,
  config schema, i18n catalog, bundle and the like as an object with its FQN, per package version;
  `dist/leyyo.catalog.json` written at build from the TypeScript compiler and a dump of the
  registry; FQNs of non-class objects derived from the scope and the export name, `@fqn` /
  `@movedFrom` only for renames, the build failing on two objects with one name in a scope; API
  differences between versions for radar (`docs/products.md`, "The object catalog"); a class
  and its interface one object with one FQN, paired by the patterns the project chose,
  one or more of `i-prefix`, `like-suffix`, `impl-suffix`, `interface-suffix`, `default-prefix`,
  given in `defineFqnScope(..., { pairs: [...] })`, where `@Fqn` takes `Impl` off the class name
  and a `default-prefix` class gives its FQN itself (`@Fqn(FQN.of('Order'))`, the extractor warning
  when it is missing); names off the pattern only warned about (an
  ESLint `warn`, the extractor, `leyyo doctor`), never an error; they just make no pair.
- [60][low] Add namespaces to portal: an account owns FQN scope roots and npm scopes, proven by a
  DNS TXT record, GitHub (`io.github.<user>`) or npm; `leyyo.*` and `@leyyo` reserved; needed
  before the first publish, not to sign up; the catalog and market accept objects only under owned
  scopes, `leyyo new` only warns (`docs/products.md`, "Namespaces").
- [61][low] Lead the users of Leyyo to literals instead of enums and interfaces instead of classes
  (types only, erased by `import type`): `type-only` / `runtime` marks in the catalog, interface
  first in the documents, `leyyo generate` and studio writing only literals and interfaces,
  `leyyo doctor` reporting enums, value imports of types and class imports where an interface
  exists, `consistent-type-imports` and no enums in the ESLint config of `leyyo new`
  (`docs/products.md`, "Literals over enums, interfaces over classes").

## From the audit (user, 2026-11-16)

- [68][mid] Add an **acknowledgement to the hook protocol** (`docs/hooks.md` section 3): a
  `shared` consumer acknowledges each item once its handler ran, and the server gives an
  unacknowledged item to another instance after a lease, so delivery becomes at least once per
  group. Today http-mono's `httpHookTransport` retries a failing handler (`handlerRetries`) and
  then logs the item as lost; the hook server is in leyyo/playbook-mono.
- [69][mid] Keep **the trust of inbound baggage in one place**: `propagation.fromHeaders` takes
  the trust decision itself (or a core config section owns the default), instead of every inbound
  transport reading its own flag (`SERVER_IS_BAGGAGE_TRUSTED`, `GRPC_SERVER_IS_BAGGAGE_TRUSTED`,
  graphql-ws and grpc-web following the HTTP server).
- [70][mid] Give **`followStream.return`** a grace: race the inner `return()` against a short
  wait, so a stream source that ignores the abort signal can't keep a subscription's clean-up
  pending (graphql-mono waits at most 1 s on its own today).

## From the notes (user, 2026-11-17)

- [71][mid] Check **nested DTOs in the field write check**: `fieldGuard.authorizeWrite`
  (`core/src/auth/auth.ts`, used by leyyo/entity-mono's `repo.ts`) looks only at the top level of
  the input (NestJS findings, 2026-11-14).
- [72][hot] Run a **targeted pass over the defect catalog**
  (`~/.claude/orgs/leyyo/notes/defect-catalog-2026-11-16.md`): close or fix the cells written
  before the sweeps of 2026-11-16 that no commit obviously covers, each on every member of its
  family:
  - D1 `'error'` listeners of the kafka, rabbitmq, nats, gcp and azure clients; cursor streams
  - D4 heartbeats (aws, azure, gcp, rabbitmq, bullmq, pg-boss)
  - D19 neo4j bolt and cassandra clients reused after a timeout
  - D21 the `_ready` caches of the drivers; OIDC / JWKS discovery
  - D22 the invalidation subscribers (kafka, rabbitmq, cache); the kafka consumer has no `CRASH`
    handler, so a consumer that crashes for good is never subscribed again
  - D29 int64 in GraphQL / gRPC JSON; bigquery and victoria precision
  - D33 message size on receive in broker, pubsub, queue, mqtt and cqrs (socket.io is done)
  - D49 llm providers calling `fetch` directly (ollama `globalThis.fetch`)
- [73][low] Bind the probe in `connections` (`core/src/provider/connections.ts`, near line 226):
  `(probe ?? open)()` runs unbound, so a spec that uses `this` fails (latent; audit-3 C14).
- [74][low] Make the published source maps work: they point to `../src/*.ts`, which `files` does
  not ship; `inlineSources` or no maps (deep audit, group 7.4).
- [75][low] Take the variable data out of the log messages (y:log.3.1, 26 places): mostly
  `` `${key} of .native(...) is overridden by the options` `` in broker, columnar, legacy, mqtt,
  pubsub, queue, search, vector and timeseries; also cli `git.ts` and scheduler `scheduler.ts`.
- [76][low] Fix the error rules of the core: a template-literal key in
  `config/source-settings.ts` (y:err.2.4); `LateSetupError extends DeveloperError`
  (`errors/base.error.ts`, y:err.2.5); `setupError(code, ...)` in `lifecycle/setup.ts` takes a
  non-literal key. The same template-literal keys in orm (`sql-type.ts`), security
  (`record-access.ts`, `token-checks.ts`), timeseries (`driver-tool.ts`) and cli (`release.ts`).
- [77][low] Stop the tests writing `process.env` (y:env.7.1): broker (4 files), common, newsql,
  util; test-mono's `useTempRoot` writes `TMPDIR`.
- [78][low] Write a benchmark of Leyyo against NestJS (NestJS findings, 2026-11-14).
- [83][low] Give email-mono, payment-mono, sms-mono and samples-mono a first commit and a remote;
  decide what
  happens to the rest of the staged entries of the root `~/projects/leyyo` repo (old component
  links).
- [84][low] Decide about `Fener77!!` committed in 13 repos (tests, `playbook/hook/.env.example`)
  before any of them goes public.
- [86][low] Decide the `@leyyo` proxy of Verdaccio to npmjs while the npm scope `@leyyo` is not
  the org's; with it, whether `create-leyyo` goes to npmjs and what happens to the 32 old
  `@leyyo/*` packages there (deprecate or leave).

- [87][low] One **probe** of a data source in `@leyyo/core` (`isConnected ? ping : connect`):
  cache does `connect()` + `ping()`, broker's and mqtt's ping never asks the server. The bases of
  cache, broker, mqtt, pubsub, queue and the data areas switch to it (audit of 2026-11-15, section
  7).
- [88][low] One **pause / resume** pattern of the messaging bases: broker and mqtt register the
  reader before it starts, pubsub and queue after; on resume broker logs, the others throw and
  stop. Decide it in y:prv, then broker, mqtt, pubsub and queue follow.
- [89][low] One **handler grace** function in `@leyyo/core` (5 % of the timeout, at least 1 s):
  broker (`graceOf`), mqtt (`graceOf`) and pubsub (inline) each have a copy.
- [90][low] One form of **logger names**: a string (grpc, legacy, cache, search, ...), the class
  (graphql) or an instance (llm, bucket, graphdb); core has both a module constant and a call per
  write. Decide it in y:log, then the repos follow. Also the names that differ today:
  `leyyo.core.hooks` (`hook/hook-set.ts`), i18n's `leyyo.i18n.Texts` against its reset
  `leyyo.common-i18n.texts`.
- [91][low] One place for the **memory drivers**: http and llm keep theirs in `base/src/memory.ts`,
  the others in `base/src/testing/memory.ts`, legacy has none. Decide it in y:prv, then the repos
  follow.
- [92][low] Export **`isPlainObject`** from `@leyyo/core` (in `constants.ts` today, not in the
  index) and drop the copies: core's own files, rule-mono (`base/src/values.ts`,
  `validator/src/values.ts`, `pipe/src/list.ts`) and util-mono (`collection`).
- [93][low] Errors of **closing** a client are logged as `warn`, never swallowed: a helper in
  `@leyyo/core`, then cache (`redis.ts`), document (`mongodb.ts`), widecolumn (`bigtable.ts`),
  columnar (`clickhouse.ts`, `databricks.ts`), graphdb (`gremlin.ts`, `neo4j.ts`) and the
  messaging repos use it: the `host.ts` of broker, pubsub, queue and mqtt (`allSettled` without a
  log), broker's `_disconnectWithin`, kafka (`kafka.ts`) and rabbitmq (`rabbitmq.ts`); sql,
  search, vector and timeseries already log.
- [94][low] One classification of **node-redis errors**: the redis drivers of vector, search and
  timeseries each map them in their own `errorClassOf`. Decide where the shared copy lives.
- [95][low] **`testTool.until`** in `@leyyo/core/testing`: waiting for a condition, so tests stop
  writing their own loops.
- [96][low] **Time limits and guards of the core**: `hookTimeoutMs` has no upper bound
  (`lifecycle/lifecycle.ts` near 191; `hooks.ts` near 52 lets `3e9` through, the timer fires after 1
  ms); extension bootstrap and deferred loads wait without a limit (`lifecycle.ts` near 247, 376);
  emitted hooks have none (`hook/hook-set.ts` near 148); `endpoint-memory.ts` `refresh()` re-sends
  every endpoint in one burst; `hub-signing.ts` near 385 drops live replay entries past `MAX_SEEN`;
  `messaging-hook.ts` near 161 `JSON.stringify` throws on a BigInt or a cycle; i18n texts load
  lazily (`texts.ts` near 122, 242), so a bad `$i18n` file shows at the first lookup (audit 3, C7,
  C11, C13, R2, R3, SEC3, S1).
- [97][low] **Rule conformance of the audit**: 48 exported instances not typed with an interface
  (g:sty.2.3; e.g. core `attach-guard.ts`, `handler/duration.ts`, app `bulk-runner.ts`); loose
  functions in http `hook-transport.ts`, server `stream.ts`, `body.ts`, `function.ts`, playbook
  `orders-auth.ts`, `hook-auth.ts`, `hooks.controller.ts`; `getX` that returns `undefined` (core
  `registry.ts` `getDefinition`, queue `getJob`; g:nam.2.6); `CommonConfig` in `config/common.ts`
  (g:fil.1.1); the playground's own `zod` and `process.env` parsing (y:zod.1.2, y:env.1.2).
- [98][low] **More shared copies** (next to [87]-[95]): the data-source `setup.ts` skeleton
  (`_assertOnce`, 16 repos); cache-aside in cache-mono, entity `repo.ts` and the i18n text cache;
  the `Intl.getCanonicalLocales` wrapper (core `asl/language.ts`, rule `pipe/src/string.ts`, i18n
  `locales.ts`); Accept-Language q-sorting (core `language-policy.ts`, i18n); the WebSocket origin
  check (graphql `graphql-ws.ts`, websocket); cli `readJson` (`local/add`, `deps`, `doctor`,
  `start`); the timeout race (broker `_within`, queue `within`).
- [99][low] Add the **keyword groups** (🟩 / 🟦 / 🟥, g:rdm.2.2) after the banner of every README:
  about 65 roots and workspaces lack them.
- [100][low] The **`claude-ignore` parsers** refuse or warn on a marker without `-- reason` (g:ign):
  cli `manifest/src/checks.ts` near 279, core `lifecycle/size-check.ts` near 159.
- [101][low] The **pools reach their internals through a `$leyyo` view** (y:nam.1.6), not by casting
  to the Impl (`brokers as BrokerPoolImpl` in `setup.ts` and `host.ts`); the 17 `pool.ts` files stop
  exporting `XPoolImpl` (C7, the user, 2026-11-17).

## From the NestJS comparison (user, 2026-11-17)

- [108][hot] **Cache the reflection on the call-scope path**: every read of a call-scoped accessor
  (`di/decorators.ts` near 38) runs `owner.get(key)` and `isCallScoped(key)`
  (`di/container.ts` near 296), each going `_entryOf` → `_discover` → `decoratorsOf` →
  `registry._effective` (`registry/registry.ts` near 1237), which rebuilds the prototype chain and
  its filtered arrays on every call; an abstract key scans `registry.classesBy(injectableDef)` every
  time (`container.ts` near 620). Cache the entry and the scope per class, frozen at `lock`;
  `CallInstances.find` (`di/call-instances.ts` near 39) becomes a `Map` lookup.
- [109][hot] **Create the handler's logger once**: `invoke` (`handler/compile.ts`) calls
  `logger.named(cls)` on every call (`log/logger.ts` near 222 makes a new `Logger`); take it in
  `compileHandler`. Check the other per-call allocations of `invoke` (the interceptor chain built
  with `reduceRight`, the `settle` / `release` / `finish` closures, `new Map(fieldsOf(...))` per
  object in `output.ts` near 211) for what can move to compile time.
- [110][hot] **Wrap service methods, not only handlers**: `defineInterceptor` wraps handlers
  only, while [43]-[46] (`@CircuitBreaker`, `@Retryable`, `@Transactional`, `@Cacheable`) need to
  wrap any method of an `@Injectable`. Build that once (a method interceptor of the registry, with
  its order and its context), then [43]-[46] are built on it instead of each wrapping methods its
  own way.
- [111][hot] **Sweep every repository for the process-ending family** of leyyo/server-mono [30] and
  leyyo/scheduler-mono [14]: a `void` promise without a final catch, an `on('upgrade')`,
  `on('error')` or stream listener without a try/catch, a timer callback that can reject. Each
  found case fails the operation and logs it, never the process.
- [112][hot] **Decide the test isolation of the core**: about 50 module-level singletons
  (`container`, `registry`, `lifecycle`, `config`, `asl`, ...), 36 `globalThis` uses and 29
  `Symbol.for` keys; tests depend on `$testReset` in 35 files. Decide whether a test (or a second
  application in one process) may get its own container and registry, or whether the global model
  stays and the test kit's resets are the one way; write the decision in the design.
- [113][hot] **Guard the `Symbol.metadata` polyfill** (`polyfill.ts`): it must be the first
  import, and a library that sets another `Symbol.metadata` before it splits the metadata silently.
  Check at the first decorator that `Symbol.metadata` is the one the core set (or that metadata
  written by the core is readable), and fail with a developer error otherwise.
- [114][hot] **Bring `docs/nestjs-comparison.md` up to date and keep it on one yardstick**
  (written 2026-11-14, before the type reflection work).
  - Add what was built since (`docs/type-reflection.md`): interfaces and type aliases known at
    runtime as shapes (`leyyo gen`, `@Infer`, `defineShape<T>`), validated and cast like a class
    with `@Field`s, where Nest needs a class for every DTO; rules written on the type
    (`string & leyyo.MaxLength<200>`) and format types with options (`Iban<{ countries: ['TR'] }>`)
    of `@leyyo/rule-types`, one declaration feeding validation, pipes and OpenAPI, where Nest
    writes `@IsString`, `@MaxLength` and `@ApiProperty({ maxLength })`; `Partial`, `Pick`, `Omit`,
    `Required`, `NonNullable` and `A & B` over DTOs by FQN; unions read by their discriminant;
    handler signatures recorded by FQN; `ExtraMode`, `InputConfig`, `@ServerSet`, `Secret<T>`.
  - Compare on one axis at a time: design against design (Leyyo's model against Nest's normal
    use), defects against defects (Leyyo's open audit items against Nest's everyday pitfalls:
    `@ValidateNested` / `@Type` forgotten, `Can't resolve dependencies`, `forwardRef`, leaking
    output without `ClassSerializerInterceptor`, `REQUEST` scope bubbling, generics in Swagger by
    hand, `emitDecoratorMetadata` under esbuild / SWC).
  - Weigh the call scope against Nest's `REQUEST` scope: Leyyo's cost is a lookup ([108]), Nest's
    rebuilds the dependency chain on every request.
  - Learning load in two parts: the first endpoint (Nest shorter) and a complete service (Nest
    adds class-validator, class-transformer, the swagger plugin, nestjs-cls, nestjs-i18n,
    terminus, CASL, modules and `forwardRef`; Leyyo has them in one model).
  - Measured claims stay claims until [78] runs: "ahead in correctness", the cold start, the
    throughput of the call scope.
  - The example it quotes shows DI and the test kit (`useTestApp`, `app.call`)
    (leyyo/playbook-mono [6]); the build step (`leyyo fill`, `leyyo gen`) is named as part of the
    model, with what it gives (types written once, interfaces at runtime).

## Phase 6 (last): documentation and adoption, after the platform itself (user, 2026-11-06)

- [67][low] Generate the Dart models of the monorepo rules from `types.json` instead of quicktype,
  with their checks; last of all (user, 2026-11-15).
- [20][low] Write detailed examples: an example service built on every part (the former
  "starter").
- [21][low] Write a playbook: how to build, run and operate a Leyyo service, decision by decision.
- [22][low] Build the corporate website of Leyyo.
  - A product of its own (see "Products"): `{domain}` and `docs.{domain}` (documents per major
    version), Angular with prerendered pages; radar's notifications link to its changelog and
    migration pages, its tutorials open their blueprint in studio.
- [23][low] Write tutorials and a getting-started guide.

## Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [115][mid] `docs/hooks.md` section 7.4 joins `HUB_MESSAGING_COMMANDS` with `,` (`broker,queue`);
  the field is a `List`, so `;` (`broker;queue`), as the app-hub README has it.
- [116][mid] `docs/hooks.md` section 1 marks refusing routes under `/leyyo/` as to do; it is built
  (`server-mono/workspaces/base/src/server/reserved-path.ts`).
- [117][mid] `docs/orm-adapters.md` names the decorator `@InSearch`; leyyo/orm-mono exports
  `Search`.
- [118][mid] `docs/STATUS.md` (Phase 3-3) says a list answer is a plain array with `Total-Count` and
  `Result-Offset` headers; `workspaces/http/src/list.ts` sends `{ items, pagination }` and no paging
  headers.
- [119][mid] `docs/nestjs-comparison.md` section 19 quotes `toFailWith(NotFoundError, { ... })`,
  which does not exist; the test kit has `testKit.assertFailure(outcome, ErrorClass, params)`.
- [120][mid] `docs/hooks.md` 6.1.1 and 6.3 put `localEvents` in `@leyyo/core`; it moved to
  `@leyyo/app-events` (leyyo/app-mono).

## Unions (user, 2026-11-17)

- [121][hot] Build the discriminators of `docs/type-reflection.md` ("Unions"): the member's own
  literal field read with the type checker (other files and packages, parent types, enum members,
  literals by value; replaces `discriminantOf` of leyyo/cli-mono, which reads the same file only
  and takes the first candidate); `variants.define(field, list, map)` read by `leyyo gen` from the
  source and registered by the core (one class: `Variants` / `variants`, `define`, `defineKeys`,
  `of`; what `$testReset` clears is to be decided); `@Discriminator(field, map?)` and `@DiscriminatorKeys(map)` (a conflicting pair in the registry); `Discriminated<field, map>` and `DiscriminatedKeys<map>` in
  `@leyyo/rule-types` (leyyo/rule-mono); a union's field chosen among its members' (several common
  fields: the union names one, else an error with the candidates); members told apart by a required
  key of their own when no field is common (`by: 'key'`, `variants.defineKeys`); conflicts (same: fine, different: a
  developer error, no silent precedence) checked by `leyyo gen` and at the start, a late
  registration a `LateSetupError`; the input walk, OpenAPI `oneOf` with `discriminator` and
  `mapping` (leyyo/doc-mono), `SampleBuilder` and GraphQL unions (leyyo/graphql-mono) from the same
  declaration.
- [122][hot] Make a union member whose values fall inside another member a developer error: a
  format with its own primitive (`string | Email`, `number | Integer`, `string | PlainText`) and
  two spellings of one type (`List<T> | T[]`); reported by `leyyo gen` and `leyyo fill`
  (leyyo/cli-mono) and by the core when it parses the type expression, with what the union means
  and the fix. Note in the docs of unions that JSON input never gives the `Set` of
  `string[] | Set<string>` or the `Map` of `Record | Map`, and that formats are tried in the
  written order.

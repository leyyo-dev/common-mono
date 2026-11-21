# Roadmap

The work left across the leyyo repositories, by phase. Each item names the repository that owns
it; the details live in that repository's own `docs/todo.md` where it has one. What is done is in
`docs/STATUS.md`.

## Phase 2

### cli

- [4][low] Grow `leyyo convert nest` (user, 2026-11-08; the first version built 2026-11-20 in
  leyyo/cli-mono, named `convert` by the user since `migrate` is for data) while the NestJS
  projects move to impala-rd: what is left is in cli-mono's `docs/todo.md` [3].

## Phase 4

### cqrs and event sourcing

- [15][nth] Add event sourcing: the state of a record built from its stored events, with
  snapshots.

## From Spring (user, 2026-11-15)

What Spring has and Leyyo lacks.

- [47][low] Add a state machine (Spring Statemachine): states, transitions and guards, tied to an
  entity's status field.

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

- [65][nth] Compile a class's checks into one function at its first use (as ajv and typia do),
  instead of walking it field by field; fits the lazy design (`docs/type-reflection.md`). Measured
  2026-11-18: `parseInput` of a DTO with 7 fields and a list of 5 items takes 28.5 µs a call, about
  class-validator's; worth it only with a measured need (user, `nth`).
- [66][low] Check Angular forms with the rules of the records of a `-types` package
  (`formOf<T>()`, a typed `FormGroup`), with browser copies of the format checks; with
  Precognition (leyyo/rule-mono [8]). Postponed (user, 2026-11-15).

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
  given in `defineNamespace(..., { pairs: [...] })`, where `@Fqn` takes `Impl` off the class name
  and a `default-prefix` class gives its FQN itself (`@Fqn(FQN.of('Order'))`, the extractor warning
  when it is missing); names off the pattern only warned about (an
  ESLint `warn`, the extractor, `leyyo doctor`), never an error; they just make no pair.
  - The `namespace` level (the user, 2026-11-20; see "Stereotypes and cards" in
    `docs/site-home.md`): the list of namespaces (every FQN prefix, nested) and queries by prefix,
    the objects classified under their namespace.
- [60][low] Add namespaces to portal: an account owns FQN scope roots and npm scopes, proven by a
  DNS TXT record, GitHub (`io.github.<user>`) or npm; `leyyo.*` and `@leyyo` reserved; needed
  before the first publish, not to sign up; the catalog and market accept objects only under owned
  scopes, `leyyo new` only warns (`docs/products.md`, "Namespaces").
  - The root an account owns is the top `namespace` (the user, 2026-11-20): one concept, [60]
    owns the root, the catalog ([59]) classifies by every namespace below it.
- [61][low] Lead the users of Leyyo to literals instead of enums and interfaces instead of classes
  (types only, erased by `import type`): `type-only` / `runtime` marks in the catalog, interface
  first in the documents, `leyyo generate` and studio writing only literals and interfaces,
  `leyyo doctor` reporting enums, value imports of types and class imports where an interface
  exists, `consistent-type-imports` and no enums in the ESLint config of `leyyo new`
  (`docs/products.md`, "Literals over enums, interfaces over classes").

## From the notes (user, 2026-11-17)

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
- [101][low] The **pools reach their internals through a `$leyyo` view** (y:nam.1.6), not by casting
  to the Impl (`brokers as BrokerPoolImpl` in `setup.ts` and `host.ts`); the 17 `pool.ts` files stop
  exporting `XPoolImpl` (C7, the user, 2026-11-17).

## Phase 6 (last): documentation and adoption, after the platform itself (user, 2026-11-06)

- [67][low] Generate the Dart models of the monorepo rules from `types.json` instead of quicktype,
  with their checks; last of all (user, 2026-11-15).
- [20][low] Write detailed examples: an example service built on every part (the former
  "starter").
- [21][low] Write a playbook: how to build, run and operate a Leyyo service, decision by decision.
- [136][low] Document and refactor the example applications of leyyo/playbook-mono (user,
  2026-11-20: all of it in this phase). With it, the acknowledgement of `shared` polls on its hook
  server (`docs/hooks.md` section 3; the transport side is in `@leyyo/http` 2.0.16): leases per
  group, `POST /leyyo/hooks/{channel}/ack`, `HOOK_ACK_LEASE_MS` (30 s), `HOOK_MAX_DELIVERIES` (5).
  It was built and tested on 2026-11-20 and kept out of the repository; the diff is in
  `playbook-mono/_backup/hook-ack-2026-11-20.patch` (`git apply` it, then update `@leyyo/http`).
- [22][low] Finish the corporate website of Leyyo in leyyo/site (Astro and Starlight, static, on
  Cloudflare Workers; its skeleton with the landing page and six cards was built 2026-11-18 and is
  live on `leyyo-site.mustafayelmer.workers.dev` since 2026-11-19).
  - Add `leyyo.net` and `docs.leyyo.net` to the Worker `leyyo-site` once the domain is bought.
  - Move the other cards of `docs/site-home.md` into `src/data/cards.ts`, after the checks listed
    there ("Before publishing").
  - The documents per line of the platform from one source (`docs.leyyo.net/v3/...`: `minVer` /
    `maxVer` per page, `<Since>` / `<Until>` blocks; "Versions of the docs" in
    `docs/site-home.md`); radar's notifications link to its changelog and migration pages, its
    tutorials open their blueprint in studio.
  - Write a page of its own for each of these topics (the user, 2026-11-21), in the sidebar group
    "Platform", like `/personal-data/` (built 2026-11-21): examples that run against the built
    packages through a generator of `commands/` (`pii.cjs` is the model), real outputs, the NestJS
    12.5 way at the end of each section:
    - the call context (ASL): how a context starts, its fields and their rules (`pii`, `propagate`,
      `setOnce`, `render`, `attribute`); the other pages link to it ("asl her yerde", the user);
    - carrying the correlation id and the caller's values across calls (HTTP, broker, MQTT);
    - reading headers (leyyo/caller-mono);
    - dependency injection;
    - lazy loading;
    - types: generics, unions (or), intersections (and), tuples;
    - rules;
    - the overrider;
    - decorator utilities: defining, tagging, filtering, clearing;
    - config;
    - settings;
    - security middlewares and JWT: what core has today (`check` middlewares in a fixed order,
      `@Authenticate`, `@ApiKey`, `@CheckIssuer`, `@CheckAudience`, `@RequireScope`, 401 / 403);
      grows with the security rewrite and IAM, which wait for the user's own design
      (`~/.claude/notes/leyyo-iam.md`).
  - The rest of the code, a page each (from a pass over core and every repository, the user,
    2026-11-21), in the same way, grouped as the sidebar groups them:
    - Platform (core): errors (classes and groups, `where` / `why` / `fix` of developer errors,
      `MultipleError`, `$sensitive`, texts in the caller's language, errors across services);
      logging (levels per class while running, silenced warnings, `.TODO.md`, schemas, writers of
      leyyo/log-mono); handlers and middleware (endpoints, middleware kinds, time limits,
      durations, streams); DTOs (views and groups, mapped types, `@Strict` and extra fields,
      variants, dynamic options); lifecycle and shutdown (hooks, `drainNeeds`, tasks; app-mono);
      providers and connections (areas, attach, retry and backoff, network errors); the hub
      (changing a running service on every pod, signing; app-mono hub); health, metrics and
      traces (core infra, app-mono otel); stereotypes and FQNs (the registry, the manifest; with
      "The stereotypes menu" of `docs/site-home.md`); editor support (the tsserver plugin of
      `@leyyo/cli-ts`: env keys and context fields); testing (the test kit, the Velo dictionary,
      handler calls without a server; leyyo/test-mono).
    - HTTP and transports: the HTTP API (lists and filters, routes, versions by media type, files;
      common-mono http); the HTTP server and serverless (server-mono); outgoing HTTP and the typed
      client (http-mono); caller middleware beyond headers (limits, CSRF, sessions, origin, geo;
      caller-mono); GraphQL (graphql-mono); gRPC (grpc-mono); WebSocket (websocket-mono); API
      documents (OpenAPI, AsyncAPI, Swagger UI; doc-mono).
    - Data: data sources (the shared contract, choosing a driver); SQL and NewSQL; document
      stores; wide-column; columnar; time series; graph; vector; search; object storage
      (bucket-mono); caches and cache-aside; entities (entity-mono: a full API from one entity,
      portions, projections, isolation, trash); migrations and seeds (migrate-mono); ORM adapters
      (orm-mono); record history (history-mono).
    - Messaging and jobs: brokers (dead letters, retries); pub/sub; job queues; MQTT; CQRS;
      sagas; scheduled jobs (scheduler-mono).
    - Security and data protection: the key ring (rotating keys, encrypted cookies and fields;
      protect-mono), beside the security page above.
    - Tools: the leyyo CLI (`new`, `generate`, `doctor`, `dev`, `convert nest`, the cascade
      publish; cli-mono); texts and languages (i18n-mono); templates (template-mono); LLMs
      (llm-mono); utilities (util-mono: Either, builder, circuit breaker, retry, cloak, uuid);
      text tools (text-mono).
    - email-mono, sms-mono and payment-mono get a page once they hold code (only plans today);
      samples-mono and playbook-mono belong to the tutorials of [23].
- [23][low] Write tutorials and a getting-started guide.

## Impala products (user, 2026-11-21)

Products built in impala-rd that a leyyo service hooks into. Each is first a to-do of impala-rd
(written there); once it is built, the leyyo side below starts: the client, the hook channels,
the settings, what changes while running, and its page on the site (todo [22]). The products of
the same name in samet-it are their model (read with the user's leave).

- [137][low] Once impala-rd's i18n-mono is built, connect leyyo to it: the texts of every service
  are managed there (leyyo/i18n-mono is its client); write its site page.
- [138][low] Once impala-rd's config-mono is built, connect leyyo to it: config and secret values,
  bundles read at start (`@leyyo/app-config-client`, app-mono todo [4]); write its site page.
- [139][low] Once impala-rd's oidc-mono is built, connect leyyo to it: the OpenID Connect provider
  whose tokens the security middlewares check; write its site page.
- [140][low] Once impala-rd's iam-mono is built, connect leyyo to it: roles, permissions and
  scopes per app (the user's own IAM design, `~/.claude/notes/leyyo-iam.md`); write its site page.
- [141][low] Once impala-rd's registry-mono is built, connect leyyo to it: the identity card of
  every project (its manifest, stereotypes, FQNs); write its site page.
- [142][low] Once impala-rd's resource-mono (new) is built, connect leyyo to it: the data sources
  of the services managed in one place (SQL, NewSQL, document, search, cache, object storage,
  brokers and the other areas of leyyo); write its site page.
- [143][low] Confirm with the user which other impala products get such an item: gateway,
  scheduler, history, trash, search (id search), messages (SMS and email), notifications
  (WebSocket, inbox), file storage, schema catalog (its PII labels, linked from
  `/personal-data/`), launchpad, users, devices; later, once they hold code: ingest, data lake,
  AI (LLM, MCP), business rules, push, export.

## From the SDK list (user, 2026-11-18)

- [121][low] Create **leyyo/notify-mono**: one contract for notifications beside email-mono and
  sms-mono; push (FCM, APNs, Web Push, Expo, OneSignal) and chat (Slack, Microsoft Teams, Discord,
  Telegram, WhatsApp Business); a notification class with its template (leyyo/template-mono), sent
  at once or through a queue.
- [122][low] Add a shared **cloud credentials** package: the AWS credential chain, Azure identity
  (`DefaultAzureCredential`) and Google's application default credentials, with workload identity
  on Kubernetes; today each aws / azure / gcp workspace (broker, bucket, search, graphdb, ...) builds
  its own.

## Velo in docs and tests (user, 2026-11-18)

- [125][mid] Move the example domain of the docs to the Velo bicycle shop where it reads
  naturally: an order of a bike, `Product` → `Bike` (`velo.catalog.Bike` of `veloFqns`). The
  names are Velo's already (`velo.*` FQNs, `@velo`); tests move to the dictionary only when they
  change for another reason.

## From the card check against NestJS 12.5 (user, 2026-11-20)

- [134][low] Leave the internal entries out of `asl.snapshot()` (`asl/asl.ts` near 325): it shows
  `leyyo.core.di.CallInstances` with its private fields (`_items`, `_byKey`, `_isReleased`).
- [135][low] Give `Integer` and `PlainText` messages for a range open on one side
  (`pipeline/validators.ts` near 189 and 217, `assets/i18n/*.json`): with only `min` the text reads
  "Must be an integer from 18 to any"; "at least 18" / "at most 9".

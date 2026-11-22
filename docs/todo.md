# Roadmap

The work left across the leyyo repositories, by phase. Each item names the repository that owns
it; the details live in that repository's own `docs/todo.md` where it has one. What is done is in
`docs/STATUS.md`.

## Phase 2

### cli

- [4][low] Grow `leyyo convert nest` (user, 2026-11-08; the first version built 2026-11-20 in
  leyyo/cli-mono, named `convert` by the user since `migrate` is for data; the constructs of its
  list converted 2026-11-22) while the NestJS projects move to impala-rd: run it on them and turn
  every fix done by hand into a rule (cli-mono `docs/todo.md` [3]).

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
    code, typed calls between services, a local dashboard. Encore.ts (user, 2026-11-22): its local
    development dashboard, service catalog and traces, as ideas for `leyyo dev`.
  - AdonisJS (Node.js, close to Laravel), Moleculer (microservices, resilience built in),
    LoopBack 4, FeathersJS.
  - Django (the admin panel), Ruby on Rails, Phoenix (channels, Presence, supervision trees),
    Axon Framework (CQRS, event sourcing, sagas), Temporal (durable workflows), go-kit and
    Kratos.
  - TypeScript frameworks born as answers to NestJS (user, 2026-11-22): Deepkit (runtime types,
    the same line as Leyyo's type reflection), Elysia with Eden (a typed client and its speed; a
    yardstick for the benchmark, [78]) and Effect (typed errors, DI in layers).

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

- [78][low] Write a benchmark of Leyyo against NestJS (NestJS findings, 2026-11-14).
- [83][low] Decide what happens to the staged entries of the root `~/projects/leyyo` repo (old
  component links).
- [84][low] Decide about `Fener77!!` committed in 13 repos (tests, `playbook/hook/.env.example`)
  before any of them goes public.
- [86][low] Decide the `@leyyo` proxy of Verdaccio to npmjs while the npm scope `@leyyo` is not
  the org's; with it, whether `create-leyyo` goes to npmjs and what happens to the 32 old
  `@leyyo/*` packages there (deprecate or leave).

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
    packages through `commands/examples.cjs` (a curated file per page), real outputs, the NestJS
    12.5 way at the end of each section:
    - Grow the security page (`/platform/security/`, built 2026-11-21 from leyyo/security-mono:
      JWT, schemes, permissions, claims, policies, field rules) with gates, record rules
      (`@AuthorizeQuery`, `@AuthorizeRecord`) and facets, and with the security rewrite and IAM,
      which wait for the user's own design (`~/.claude/notes/leyyo-iam.md`).
  - The rest of the code, a page each (from a pass over core and every repository, the user,
    2026-11-21), in the same way, grouped as the sidebar groups them:
    - Platform (core): on the errors page (built 2026-11-21), error groups and `MultipleError`;
      on the logging page (built 2026-11-21), `.TODO.md` of developer machines and the schemas
      (ECS, the index template); the stereotypes menu of
      `docs/site-home.md`: a page for every stereotype like those of validators and pipes, one
      by one (the user, 2026-11-21: "the stereotypes screen is thin"), then a page per object
      `/o/<fqn>/` and per namespace; the platform page on stereotypes and FQNs was built
      2026-11-21.
    - HTTP and transports (the HTTP group: server, remote client and the two together built
      2026-11-21; caller middleware on reading headers and on cookies, sessions and limits):
      serverless and the HTTP frameworks of server-mono; GraphQL (graphql-mono); gRPC
      (grpc-mono); WebSocket (websocket-mono); API documents (OpenAPI, AsyncAPI, Swagger UI; doc-mono).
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
    - Fill the gateway page (`/platform/behind-a-gateway/`, a placeholder since 2026-11-21) with
      examples that run, once the gateway of impala-rd exists (see [143]).
    - Messaging to people and payments (the code is built since 2026-11-22): e-mail
      (email-mono: 19 drivers, provider templates), SMS (sms-mono: 17 drivers, `senderChars`, the
      Turkish senders) and payments (payment-mono: 15 drivers, hosted checkout, verified
      notifications, no card data), and the cloud credentials beside them (cloud-mono:
      cloud-aws, cloud-azure, cloud-gcp); handed to the leyyo-site session on 2026-11-22.
      samples-mono and playbook-mono belong to the tutorials of [23].
- [23][low] Write tutorials and a getting-started guide.

## Impala products (user, 2026-11-21)

Products built in impala-rd that a leyyo service hooks into. Each is first a to-do of impala-rd
(written there); once it is built, the leyyo side below starts: the client, the hook channels,
the settings, what changes while running, and its page on the site (todo [22]).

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

## From the NestJS comparison (user, 2026-11-22)

- [145][hot] Stop handlers from failing open when they have no input type: with no `@Input` and no
  signature in `types.json`, `handler/compile.ts` (near 177) hands the handler `ctx.raw` unchecked,
  and with no output type nothing is whitelisted (near 208); `signatureOf` (`pipeline/type-records.ts`
  near 142) returns `undefined` quietly. Refuse it at startup or warn, like the route checks of
  leyyo/server-mono.
- [146][hot] Give `HandlerContext` an `AbortSignal` and let timeouts stop the work: `@Timeout`
  (`handler/duration.ts` near 134) only races the call, so after the 504 the call-scoped instances
  get `fail` and `release` (`compile.ts` near 288) while the handler still runs (a released
  transaction used); a lifecycle hook past its timeout is not cancelled and is still called with
  `timeoutMs` 0 after the deadline (`lifecycle.ts` near 779, 861). Join the client-disconnect
  signal of leyyo/server-mono [27].
- [147][mid] Fix three DI defects of `di/container.ts`: an async factory reached through a class
  that calls `inject()` on another async factory fails with `not-ready` instead of being awaited
  (near 974, 912), and such a loop shows as `not-ready`, not `cycle` (the check covers factories only,
  near 499); a failed async factory stays in `_pending`, so later reads report `not-ready` instead
  of its error (near 868, 999); `inject()` inside a `useFactory` run during another class's
  construction is charged to that class (the global `constructions` stack, near 222, 1072).
- [148][mid] Check the order of class-level middleware across a class chain:
  `entries.reverse()` in `handler/compile.ts` (near 411) also reverses parent and subclass entries
  and those added with `registry.assign`, so a subclass's middleware may run before its parent's.
  Add a test either way.
- [149][mid] Map errors per error class (Nest's exception filters): today every error goes through
  `toErrorResult` (`handler/compile.ts` near 275), and input is parsed before the interceptors (near
  177), so no interceptor sees a validation or check error.
- [150][mid] Make `testTool.lifecycle()` check the real registry: it creates `new Registry()`
  (`testing/test-tool.ts` near 274), which is empty, so `registry.lock()` and `check()` in a test
  lifecycle validate nothing.
- [151][low] Export the dependency graph of an application (providers, units, routes, middleware)
  as JSON and Mermaid from the registry and the container, as nestjs-spelunker and Nest Devtools
  do.

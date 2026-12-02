# Todo

The open work of every leyyo project, in one file (the user, 2026-11-22). Each item is
`- [<project>-<n>][<level>]`: the project is its folder without `-mono` (`server` for
leyyo/server-mono), the number is never changed or reused. A bare `todo [17]` in a project's code
or docs means that project's item (`server-17` in leyyo/server-mono). The rules are the leyyo `tdo` rules: one
section per project, and a project's `hot`, `mid` and `low` items weighed together when it is
worked on, so it is tested and committed once per cycle.

## common

The work of leyyo/common-mono and what belongs to no single repository, by phase. What is done
is in `docs/STATUS.md`.

- [common-1583][low] Load the optional groups of `@leyyo/core` on use, without an API change, if the last 2.7 ms of its bundled import are worth it (measured 2026-11-30 with all of them stubbed out: 30.5 to 27.8 ms; the bundle itself took the import from 63 to 25 ms): the hub runtime (keep a light area registry, packages call `hub.area` at import; load the runtime on `use` / `useTopics` / signing), isolated workers (the stop hook registered on the first `entry`), the catalog and lazy units (on the first `defineUnit` / `@Lazy`), the variants (on the first `@Discriminator`). Each sits behind a synchronous API (decorators, `hub.use`, the input pipeline's variant resolution), so on-use loading needs an `import()` started on the first use and awaited by `lifecycle.start`, and a use after the start would have to fail or wait; decide that before building it. Their `$testReset`s are already registered by their own modules (catalog, source hooks, hub, isolated), so `registry/core-resets.ts` holds none of them in the start.
- [common-1460][mid] Bring `docs/nestjs-comparison.md` up to date (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`): the measured results of leyyo-dev/nest-vs-leyyo-mono (26 scenarios) with the claims Nest disproved (A7, A9, A26, A28) and weakened (A1, A11, A24); section 26 "Defects against defects", whose leyyo items are fixed or moved; federation exists (no router of its own); Node `>=24`; the trade-offs and the pros-and-cons pages of the site.

- [common-1429][low] Field-path errors for async checks on routes without an entity (the user, 2026-11-26, from the NestJS comparison): entity-610 covers CRUD through the repository hooks; a custom route has only an input-stage `defineCheck`, one error, not a field-path 422 joined with the others.
  - A `stage` option on enrichers: `request` (the default, before the input pipeline: the fetch depends on context values such as the caller or the tenant) and `input` (after the DTO is checked: the fetch depends on the input, ids or a coupon code).
  - A check or rule reports field-path errors into the same 422, in the body shape of the input pipeline and entity-610.
  - Fetches over arrays (`lines[].productId`) are one fetch, not one per item. Uniqueness stays at the write (common-1391 decision A, sql-282).

- [common-1416][low] Say why an empty text is refused in a `PlainText` list: it fails as "Expected leyyo.core.PlainText at $.extras[0], got string", with no hint that it was empty (found by leyyo-site, 2026-11-26).

- [common-1414][low] Let a test drop one config section (a reset per section), so an `@Infer` config section can be shown beside others in one process (found by leyyo-site, 2026-11-26).

- [common-1392][low] Prove end to end what only unit tests cover today (NestJS complaint sweep, 2026-11-26; `~/.claude/orgs/leyyo/notes/nestjs-complaints-2026-11-26.md`):
  - leyyo/server-mono: `?active=false` through a route is `false` (only `cast`: common-t1098); a field `T | undefined` against `T | null` with `null` sent (common-t1102); a request in flight finishes during the shutdown drain (server-t124 covers the close only).
  - leyyo/common-mono: a default interceptor (`wraps: 'handler'`) does not see a 401 of a check, `wraps: 'call'` does (common-t672 to t674 cover the 422).
  - leyyo/broker-mono and leyyo/queue-mono: `@Injectable({ scope: 'call' })` gives one instance per message (`listener.ts` near 240, `worker.ts` near 242); the language of the call travels with a message and a job.
  - leyyo/websocket-mono: `@Authenticate` right on an `@OnConnect` handler.
  - leyyo/graphql-mono: a refused operation logs at debug for 4xx and at error for 5xx (`graphql-engine.ts` near 645).
  - leyyo/cli-mono: `leyyo update` and `leyyo doctor` (`base/src/commands.ts` near 750 and 837).
- [common-1512][low] Run a `leyyo run` task in a context of its own (found with entity-632,
  2026-11-27): core runs it inside the lifecycle's `app` context at the `lock` stage, so writers see
  `{ kind: 'app', source: 'lock' }`; give it kind `task` and `callHandler.source` = the task name
  for every package, then drop entity-mono's own detection in `workspaces/base/src/context.ts`.
- [common-1525][low] Check classes that arrive after the start without a unit (a plain `import()`
  outside the catalog): `catalog.onLoaded` (2026-11-28) sees only unit loads, so the security checks
  never see them; a registry hook on classes linked after the lock would; also run core's own start
  checks (`variants.check`, `checkRecordRules`, `metadataKey.check`) on late units, and log a
  refused load once (the catalog and the area both log it today).
- [common-1526][low] Let a lazily loaded class resolve in a container given its own `classes`
  (`testTool.lifecycle([...])`, an app's own list): a lazy controller or listener loads but answers
  `leyyo.core.di.no-provider` (found by doc-mono and leyyo-site, 2026-11-28; test-154 is the testKit
  side).
- [common-1567][low] Let `backgroundWork.every` and `retryLater` count their running run in
  `pending` (opt-in), so the stop waits for a tick's I/O without the
  `backgroundWork.defer(work.catch(() => undefined))` line that about ten packages repeat since
  common-1549 (2026-11-28); then drop those lines.
- [common-1568][low] Check flow-mono's `workspaces/engine/src/task-timers.ts` and
  `workspaces/saga/src/saga-delayer.ts` for plain timers that belong on `backgroundWork` (not in
  the common-1549 sweep, 2026-11-28).
- [webhook-135][low] Drop `@leyyo/core` from `webhook-mono/workspaces/types/package.json`: a
  `-types` package may not depend on core (`one.1.1.3`; found 2026-11-28).
- [common-1550][low] Add the leyyo-build steps to every repo (2026-11-28, `leyyo-build coverage` and
  `assets --module` are built): `json-summary` in the coverage reporters (`vitest.shared.ts`),
  `leyyo-build coverage` after coverage and the build in prepublish (a monorepo runs coverage once
  at the root, then the command per published workspace before `mono-publish.cjs`); doc-mono's
  viewers list their files in `leyyo.bundleFiles` (`swagger-ui-dist`, `@asyncapi/react-component`)
  and the fix of `leyyo.doc.viewer.not-installed` names it.

### Review 2 (2026-12-01), after the six criticals

- [common-1594][hot] Finish what is left of the ACLs and the tenant in durable work (review 2, 2026-12-01, `~/Downloads/Leyyo-Inceleme-Raporu-2*.pdf`; hot, the user 2026-12-02; 05c-19, 05a-02, 05c-31, 12b-37, 12b-38, 11b-41, 11b-50 and the tenant of delayed jobs done 2026-12-02).
  - Peer floors at the commit: `@leyyo/flow-entity` on `@leyyo/flow-engine` (`FlowIsolation`, `FlowEngineParts.isolation`) and `@leyyo/flow-saga` stays on `@leyyo/entity` `^2.0.8` (uses only `runIn`, `isolation`, `repositories.list`); `@leyyo/delayed-entity` on the next `@leyyo/delayed` (`DelayedIsolation`, `useIsolation`; today `^0.1.3`); `@leyyo/app-bulk` on the next `@leyyo/server` (`dispatch(request, { maxBytes })`, `StreamBufferTooLargeError`; today `^2.0.0`).
  - Docs to leyyo-site: `p-security-entity.md` (a `recordAcls.set` keeps what it leaves out; `null`, `[]`, `{}` remove), the history route's `isolation`, the websocket close on a refused `auth` and on the expiry of claims verified on connect, `FlowIsolation` / `entityRunIsolation`, the saga run's `isolation`; and of 2026-12-02: run reads by id in their tenant (flow-engine, flow-saga), a resumed saga stopped on a 401/403 (flow-saga), a renewed token clears the fields it lacks (security-jwt), `delayedJobs.useIsolation` / `entityJobIsolation` (delayed, delayed-entity), `dispatch` `maxBytes` (server) and the bulk entry's `peer` and stream limit (app-bulk).
- [common-1597][acc] Run the two sandbox checks of review 2 (2026-12-01, `~/Downloads/Leyyo-Inceleme-Raporu-2*.pdf`; the fixes are in, 2026-12-02, tested against recorded answers): PayTR (16a-20), `curl -i -X POST` with a test store's keys to `odeme/api/get-token`, `odeme/durum-sorgu` and `odeme/iade`, for a success and an error, to read the real `Content-Type`; Mollie (16b-20), a test-mode payment of 10.00 EUR, `GET /v2/payments/{id}` read for `amount`, `amountRemaining` and `amountRefunded`, then a full refund through the driver (leyyo/payment-mono, the "Tests" sections of the paytr and mollie READMEs).
- [common-1598][hot] Finish the docs that promise what a defect breaks (review 2, 2026-12-01, `~/Downloads/Leyyo-Inceleme-Raporu-2*.pdf`; hot, the user 2026-12-02; the 20 sentences, the first `limits.md`, the generator version in the header and the promise check of `leyyo doctor` done 2026-12-02):
  - Rebuild and republish the 26 repos whose lock holds `@leyyo/build` below 2.0.37 (no `## Pitfalls`, no `## Signatures`, no `### Limits`): at 2.0.34 caller, cloud, cqrs, delayed, email, flow, graphql, grpc, history, http, i18n, llm, log, playbook (private), rule, scheduler, security, sms, test, text, util, websocket; at 2.0.35 common, protect, scanner, webhook. The `limits.md` of delayed, webhook, flow, http, rule and core reach `llms.md` only then. Every other repo needs the release after 2.0.50 for the generator version in the header.
  - Then the site (leyyo-site): copy the `p-*.md` again, and let `commands/package-docs.cjs` refuse a `llms.md` whose header names no generator or one below 2.0.37 (today it asks for `^2.0.32`).
  - Link the other promise sentences to their tests as their packages are worked on: 1388 sentences in 437 READMEs carry no test id (`leyyo doctor`, 2026-12-02); a promise a known defect breaks goes to the package's `limits.md`.
  - 13b-19: the "field rules work as in HTTP" sentence of `@leyyo/graphql` becomes true with the subscription fix of common-1594 (in progress in graphql-mono); link it to that fix's test when it lands.
  - The review's other proposal, not built: a warning of `leyyo-build manifest` when an open `hot` item of `docs/todo.md` names a package that has no `limits.md`.

### Phase 2

#### core

- Found by leyyo-site (2026-11-28): the order cannot work with the publish tools as they are: `npm run build` starts with `rimraf dist` and every publish path builds again (`x:prepublish`, `mono-publish.cjs`, `leyyo publish`), so a `dist/leyyo.coverage.json` written before is deleted. Let the publish tools run `leyyo-build coverage` after their build (or `build` run it, skipping without a summary).
- [common-1475][hot] Lazy by manifest: let a decorated class stay lazy with its declaration on the class (the user, 2026-11-27: hot, phase 2). `leyyo gen` reads the decorators statically and writes what start needs into the manifest (`assets/leyyo/types.json` or a sibling), keyed by FQN with the file to import; at start core and the areas read the manifest instead of importing the class, and import the file on first use. Covers: scheduled jobs (`@Scheduler({ pattern })` stays on the class, lazy without `scheduler.lazy(...)`; reworks the one-source rule of scheduler-230), listeners (broker-309: topic, group and options from the decorator), controllers (routes known at start, the controller's file loaded on its first request), and `@Isolated` workers (common-1463). Unit entries become generated. Guard: a class whose record is missing or stale (no `leyyo gen`) is imported as today, and a class marked lazy that loads at start says so (`leyyo gen` was not run). To weigh: the manifest becomes part of the build (CI and `leyyo dev` keep it fresh), a stale manifest must be detected (a hash of the source per record), and start-time checks that need the class (DTO shapes, decorator conflicts) move to `leyyo gen` or to first use.
  - Decided (the user, 2026-11-27): a generated TS module (`leyyo.lazy.gen.ts`, literal `() => import('./x.ts')` entries, typed `LazyEntry` exports, the records' data), not JSON paths; opt-in `@Lazy()` on the class, `leyyo.core.lazy.loaded-at-start` when one loads at start; staleness by `leyyo gen --check` in the hook and CI, `leyyo dev` regenerating, and a check at first load (`leyyo.core.lazy.stale-record`); route, decorator and pattern checks move to gen, DTO checks to first use; `LEYYO_LAZY=off` loads everything at start for tests; order: scheduler (the one-source rule of scheduler-230 goes), listeners, server controllers, `@Isolated`; phase 4.
  - Left (2026-11-28): `leyyo gen` does not apply the `@ClearProto` rules of a base class when it reads the `@On...` methods of the base classes (the registry drops the entries they clear); the `leyyo new --mono` template runs no `leyyo gen`, so a library with `@Lazy()` classes has no `leyyo gen --check` in its hook. Decided as built (the user, 2026-11-27): dot-case warning keys (`leyyo.core.lazy.loaded.at.start`, `.stale.record`); the hash covers the declaration (kind and decorator data), not the source file; a `@Lazy()` class takes literal options only; `scheduler.lazy` stays; an app's gen does not merge its dependencies' lazy records; gen does not check cron patterns (mount does, from the record).
- [common-1463][hot] Run rarely used code in a worker thread that is terminated after its work, so what it loaded is really unloaded (the user, 2026-11-27: hot, phase 2, not now): in-process modules can never be unloaded (core `catalog/unit.ts`; Nest's `LazyModuleLoader` the same, nvl-68), but a `worker_threads` Worker has its own V8 isolate, and `terminate()` frees everything it imported. An opt-in "isolated" mode for lazy jobs (scheduler-230) and units: start the worker, run, terminate. To solve: its start cost (about 30–50 ms plus the imports), data passed as messages (structured clone), the worker's own DI container, logger and config, and the call's context (correlation id, caller, language) carried across. For whole jobs a Kubernetes CronJob (`@leyyo/scheduler-k8s` one-job mode) already keeps the code out of the application's pods; say so beside it in the docs. Carrying the context (2026-11-27): plain data only, rebuilt in the worker, with the codecs already used for outgoing HTTP and broker calls: the correlation id, the caller's claims and grants, the language, the tenant, `traceparent` and the deadline (absolute) go along, and the worker opens a call scope with them (`asl.run`); an abort of the call is a message that aborts the worker's own signal; connections are the worker's own (opened on first use, broker-308); log lines and metrics go back to the main thread as messages, so there is one writer and one `/metrics`; errors cross in leyyo's error envelope and are revived by FQN; arguments and results by structured clone, DTOs rebuilt on the other side. Config behaves differently inside a worker or child process (the user, 2026-11-27): core's config sees it runs there (`isMainThread === false` or leyyo's marker in `workerData`) and reads a "parent" source instead of the environment and files; the main thread hands it the resolved config at start, memory to memory (`workerData`, or the first IPC message of a child process), so `config.get(X)` stays synchronous and developer code does not change; a change while running (`@OnConfigChange`, a value from a hook) is forwarded as a message, so the two never drift; secrets never go back into `process.env` (`@Secret` removed them there), and the worker's config is read-only (sealed keys included).

#### cli

- Left (2026-11-27): the core foundation is built (`@Isolated()`, `isolated.entry(fqn, url).run(...)`, context, abort, logs, metrics, errors, DTOs and config handed over; about 70 ms a call). Next: a resolvable `url` and an `isolated` flag in the lazy records (`leyyo gen`), then the scheduler, listeners and controllers running an isolated record. Open: settings and hub log-level changes are not forwarded to workers; no child-process variant; app-infra or app-config imported in a worker start their extensions (worker mode or skip their bootstrap); the main stop does not call `isolated.terminateAll()`; whether `@Isolated` implies `@Injectable`; metrics sent one message per measurement. Decided (the user, 2026-11-28, "sen devam et" to the proposal): inside a worker the messaging producers (broker `publish`, queue `add`, pubsub and mqtt `publish`) do not open connections of their own; a relay sends them to the main thread as messages, which publishes on its open connection and answers the result or the error (as logs and metrics go); HTTP remote clients stay the worker's own (`HttpClient` in the worker, context carried, keep-alive lost). Planned stereotypes: scheduler jobs, then listeners, workers, subscribers and controllers (the handler in the worker, the input and result DTOs crossing; no streams, uploads or SSE); never websocket gateways, lifecycle hooks, providers, middleware or guards. The relay is built (2026-11-28: `isolated.relay`, the producers of broker, queue, pubsub and mqtt; about 25 µs per publish). Left of it: `brokers.get('x').publish(...)` in a worker still needs the broker attached (the pool could return a relaying stub); a relayed publish already running on the main thread is not stopped by an abort; `ensureTopics`, `replay`, queue `listFailed` / `retryFailed` / `findJob`, mqtt `clearRetained` are not relayed; a nested `isolated.run` has no relay handlers; whether doctor/build repeat gen's `@Isolated` check.
- [cli-468][low] Bring the template of `leyyo new <name> --mono` up to the rules (found with leyyo/delayed-mono, 2026-11-25): without `--scope` the packages are named `delayed`, not `@leyyo/delayed`; `leyyo g fqn` writes `defineNamespace('delayed')` instead of `leyyo.delayed`; `knip.json` lacks `ignoreDependencies: ["vitest"]` for a base package with `/testing`.
- [cli-459][low] See `BucketSftpConfig` (leyyo/bucket-mono `workspaces/sftp/src/config/sftp.config.ts:37`,
  `forkConfig`) as a fork in the manifest's class chain, like the 16 other `forkConfig` sections;
  its base is probably not exported, so the site can't link the forked keys.

### Phase 4

#### cqrs and event sourcing

- [common-15][nth] Add event sourcing: the state of a record built from its stored events, with
  snapshots.

### Comparisons with other frameworks (user, 2026-11-15)

Done so far: NestJS (`docs/nestjs-comparison.md`), Spring, ASP.NET Core and Laravel (the sections
above).

- [common-51][nth] Compare Leyyo with the other frameworks and add what is worth taking to this list, in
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
    yardstick for the benchmark, common-78) and Effect (typed errors, DI in layers).
  - Hono (user, 2026-11-22), built for serverless and the edge: Web Standard `Request` /
    `Response`, one code on Cloudflare Workers, Deno, Bun, AWS Lambda and Node.js, a tiny bundle
    and a fast cold start, its typed RPC client (`hc`) and OpenAPI from zod; set against the
    serverless providers of leyyo/server-mono and Leyyo's Node.js-only target.

### Type reflection (user, 2026-11-15)

The design is `docs/type-reflection.md`; the scanner is cli-4, the format types
rule-9.

- [common-65][nth] Compile a class's checks into one function at its first use (as ajv and typia do),
  instead of walking it field by field; fits the lazy design (`docs/type-reflection.md`). Measured
  2026-11-18: `parseInput` of a DTO with 7 fields and a list of 5 items takes 28.5 µs a call, about
  class-validator's; worth it only with a measured need (user, `nth`).
- [common-66][low] Check Angular forms with the rules of the records of a `-types` package
  (`formOf<T>()`, a typed `FormGroup`), with browser copies of the format checks; with
  Precognition (rule-8). Postponed (user, 2026-11-15).

### Products (user, 2026-11-15)

Applications of Leyyo itself, designed like the impala-rd ones (backend services and Angular UIs)
but built in leyyo on Leyyo's own packages; each on its own subdomain of the corporate domain (not
chosen yet, written `{domain}` here). The design, their links and the open questions are in
`docs/products.md`. The site (`{domain}`, `docs.{domain}`) is site-1 and site-2.

- [common-52][low] Build `portal-mono`, the shared base of the products: one machine-readable list of
  the Leyyo packages (purpose, peers, area, kind) that radar, market, studio and the site all
  read, the accounts and teams, and the Angular shell (`portal-ng`). Sign-in (`id.{domain}`) and
  authorization are impala-rd's OIDC server and IAM, not written in leyyo (user, 2026-11-15); the
  gateway is at `api.{domain}`. One monorepo per product besides it (`docs/products.md`). When
  the domain is chosen, also fill `domains` in leyyo's `placeholders.md` (`bugs.email`,
  `author.email` of g:npm).
- [common-53][low] Build radar (`radar.{domain}`, `radar-mono`): a developer adds projects by their
  `package.json` name with their `@leyyo/*` packages, or pastes a `package.json` /
  `dependencies` / `package-lock.json`; only the `@leyyo/*` entries are kept. Notifies of new
  features, version raises (by semver part, against the declared range), vulnerabilities,
  deprecated and migrated packages, compatibility (which packages to raise together), `engines`
  and peer changes, end of support and yanked versions; by email, webhook, Slack/Teams, RSS, with
  digests and snoozing; `leyyo doctor` can sync a project from CI with a token.
- [common-54][low] Build market (`market.{domain}`, `market-mono`): a catalog of community npm packages
  built on Leyyo (plugins) and of apps in git repositories (showcase); metadata read from npm or
  the repository, never code run; a `leyyo` field in `package.json` (`provides`, `area`, `name`)
  for plugin manifests, `leyyo-plugin` keyword for discovery; badges `official`, `verified`,
  `unverified`; compatibility from the peer ranges, OSV scan, reports and takedown. "hub" is not
  a possible name (`@leyyo/app-hub`).
  - Outside review (2026-11-24): a capability card per package from its manifest (the env keys it reads, the hosts it calls, whether it adds global middleware), shown by market and `leyyo info`; domain kits (an error set, literals, rules and texts of one domain) as a category beside single objects; a `verified` badge from the shared conformance suites only once they can run in a sandbox.
- [common-55][low] Build studio (`studio.{domain}`, `studio-mono`): build a project by drag and drop
  (a blueprint; not "playbook", which is leyyo/playbook-mono); the blueprint is a manifest that the
  same generator as `leyyo new` / `leyyo generate` turns into code, as a zip or with
  `leyyo new --from <blueprint-id>`; community plugins of market in its palette.
  - Outside review (2026-11-24): keep the blueprint in the repository (`leyyo.blueprint.json`), edit the code both ways with ts-morph (studio updates only the decorators and fields it owns, the hand-written code stays), group the palette by intent (data and types, validation and pipes, storage and queries, security and privacy), and open the result in a coding agent.
- [common-56][low] Decide whether to run an own npm registry (`registry.{domain}`): build-number and
  beta versions for early users, a mirror of npmjs, closed distribution of paid packages. If so,
  write it as a Leyyo service (tokens from `id`, tarballs on leyyo/bucket-mono, publish events to
  radar) instead of a hosted Verdaccio.
- [common-57][low] Add a status page (`status.{domain}`) once radar's API or studio are used from outside:
  the state of every product, incidents, planned maintenance, subscriptions; on infrastructure
  apart from the products (Uptime Kuma, Gatus or Upptime).
- [common-58][low] Decide how paid packages are sold: a public package with a license key checked at
  runtime (no registry needed), or closed distribution through the registry of common-56; and, for paid
  plugins of others in market, whether market takes the payment and issues the license.
- [common-59][low] Build the object catalog of portal: every enum, literal, decorator, class, error,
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
  - The site's `o-` and `n-` pages (built 2026-11-25) read `objects` of
    `src/data/catalogs.generated.json` of the site (`commands/manifest-catalogs.cjs`), made from
    today's manifests; a richer catalog only has to reach that file.
- [common-60][low] Add namespaces to portal: an account owns FQN scope roots and npm scopes, proven by a
  DNS TXT record, GitHub (`io.github.<user>`) or npm; `leyyo.*` and `@leyyo` reserved; needed
  before the first publish, not to sign up; the catalog and market accept objects only under owned
  scopes, `leyyo new` only warns (`docs/products.md`, "Namespaces").
  - The root an account owns is the top `namespace` (the user, 2026-11-20): one concept, common-60
    owns the root, the catalog (common-59) classifies by every namespace below it.
  - The npm scope can be the proof of a root (outside review, 2026-11-24): `@acme` owns `acme.*`, so the trademark question stays with npm; fix how a dash maps (`@velo-bikes` -> `velo-bikes.*` or `velobikes.*`, as `leyyo new --scope` derives it), and give unscoped packages no root.
- [common-61][low] Lead the users of Leyyo to literals instead of enums and interfaces instead of classes
  (types only, erased by `import type`): `type-only` / `runtime` marks in the catalog, interface
  first in the documents, `leyyo generate` and studio writing only literals and interfaces,
  `leyyo doctor` reporting enums, value imports of types and class imports where an interface
  exists, `consistent-type-imports` and no enums in the ESLint config of `leyyo new`
  (`docs/products.md`, "Literals over enums, interfaces over classes").

### From the notes (user, 2026-11-17)

- [common-78][low] Write a benchmark of Leyyo against NestJS (NestJS findings, 2026-11-14).
- [common-83][low] Decide what happens to the staged entries of the root `~/projects/leyyo` repo (old
  component links).
- [common-84][low] Phase 2 (the user, 2026-11-28): rewrite a repo's git history to drop the old local test password `Fener77!!`
  right before that repo goes public, one repo at a time (the user, 2026-11-28): a backup first,
  then `git filter-repo --replace-text`, a force push (allowed for this by the user), and the other
  sessions told to fetch again. 21 repos hold it in their history (broker, cache, cli, columnar,
  common, docker-compose, document, email, history, legacy, mqtt, nest-vs-leyyo, newsql, playbook,
  pubsub, queue, samples, scanner, search, site, sql); nest-vs-leyyo-mono first (public around
  2027-01-01). No working tree holds it since 2026-11-28 (leyyo dck.2.5).
- [common-86][low] Decide the `@leyyo` proxy of Verdaccio to npmjs while the npm scope `@leyyo` is not
  the org's; with it, whether `create-leyyo` goes to npmjs and what happens to the 32 old
  `@leyyo/*` packages there (deprecate or leave).

### Phase 6 (last): documentation and adoption, after the platform itself (user, 2026-11-06)

- [common-67][low] Generate the Dart models of the monorepo rules from `types.json` instead of quicktype,
  with their checks; last of all (user, 2026-11-15).
- [common-20][low] Write detailed examples: an example service built on every part (the former
  "starter").
- [common-21][low] Write a playbook: how to build, run and operate a Leyyo service, decision by decision.

### Impala products (user, 2026-11-21)

Products built in impala-rd that a leyyo service hooks into. Each is first a to-do of impala-rd
(written there); once it is built, the leyyo side below starts: the client, the hook channels,
the settings, what changes while running, and its page on the site (site-1).

- [common-137][low] Once impala-rd's i18n-mono is built, connect leyyo to it: the texts of every service
  are managed there (leyyo/i18n-mono is its client); write its site page.
- [common-138][low] Once impala-rd's config-mono is built, connect leyyo to it: config and secret values,
  bundles read at start (`@leyyo/app-config-client`, app-4); write its site page.
- [common-139][low] Once impala-rd's oidc-mono is built, connect leyyo to it: the OpenID Connect provider
  whose tokens the security middlewares check; write its site page.
- [common-140][low] Once impala-rd's iam-mono is built, connect leyyo to it: roles, permissions and
  scopes per app (the user's own IAM design, `~/.claude/notes/leyyo-iam.md`); write its site page.
- [common-141][low] Once impala-rd's registry-mono is built, connect leyyo to it: the identity card of
  every project (its manifest, stereotypes, FQNs); write its site page.
- [common-142][low] Once impala-rd's resource-mono (new) is built, connect leyyo to it: the data sources
  of the services managed in one place (SQL, NewSQL, document, search, cache, object storage,
  brokers and the other areas of leyyo); write its site page.
- [common-143][low] Confirm with the user which other impala products get such an item: gateway,
  scheduler, history, trash, search (id search), messages (SMS and email), notifications
  (WebSocket, inbox), file storage, schema catalog (its PII labels, linked from
  `/personal-data/`), launchpad, users, devices; later, once they hold code: ingest, data lake,
  AI (LLM, MCP), business rules, push, export.

### From the SDK list (user, 2026-11-18)

- [common-121][low] Create **leyyo/notify-mono**: one contract for notifications beside email-mono and
  sms-mono; push (FCM, APNs, Web Push, Expo, OneSignal) and chat (Slack, Microsoft Teams, Discord,
  Telegram, WhatsApp Business); a notification class with its template (leyyo/template-mono), sent
  at once or through a queue.

### From the NestJS comparison (user, 2026-11-22)

- [common-151][low] Export the dependency graph of an application (providers, units, routes, middleware)
  as JSON and Mermaid from the registry and the container, as nestjs-spelunker and Nest Devtools
  do.
- [common-155][low] Tidy `docs/standards.md` (found by the site session, 2026-11-22): 24 standards
  have no `@see` in any source (AMQP 0-9-1, MQTT, Prometheus, W3C Baggage, RFC 7519, PCI DSS, ...;
  the list is in `~/.claude/orgs/leyyo/notes/site-pipes-2026-11-20.md`): add the tag where the code
  follows them or drop the row; the RFC 9110 row names a package `openapi` that does not exist
  (likely `doc-openapi`).

### Edge readiness (user, 2026-11-22)

- [common-217][low] Add the small portable helpers to leyyo/core and use them in every repository (`docs/edge.md`, "After 1.0"): a `timerTool` whose `unref` does nothing where timers are numbers, `ReturnType<typeof setTimeout>` instead of `NodeJS.Timeout`, `TextEncoder`/`Uint8Array` helpers instead of `Buffer` inside, a crypto port (WebCrypto on edge), a pure `isIP`, `queueMicrotask` instead of `process.nextTick`, the global `performance`, an own table instead of `STATUS_CODES` of `node:http`, and `exports` conditions that keep the `node:*` imports of core out of edge bundles.
- [common-218][low] Add cron and alarm hosts for edge that call the public rounds: `OutboxRelay.runOnce()`, `EntityWorker.purgeTrash()`, `sagas.recover()`, the scheduler's `runDue` (`docs/edge.md`, "After 1.0").
- [common-219][low] Mark every Node.js-only package (a keyword and a line in its README) so the site and `leyyo doctor` can tell (`docs/edge.md`, "Node.js only by nature").

### From the NestJS comparison, part 2 (user, 2026-11-22)

- [common-223][mid] Finish the release documents (`docs/release.md`, weeks 9–10): `SECURITY.md` is in every repo and `leyyo commit` writes `CHANGELOG.md` (2026-11-28); left: the versioning and deprecation policy and the Node.js requirement written out on the site (leyyo-site), and the org's `SECURITY.md` moved from `docs/SECURITY.org.md` to a `leyyo-dev/.github` repository once the user creates it.
- [common-224][mid] Phase 2 (the user, 2026-11-28): run a first-hour test after cli-413: a developer who knows NestJS and not Leyyo writes a small service from the docs alone, without help, the screen recorded; every place they get stuck becomes a docs or default item.
- [common-225][low] Let the contract of `@HttpApi` catch a controller that narrows its input: TypeScript checks method parameters bivariantly, so a controller may take a narrower DTO than the API without a compile error (nestia generates from the real signatures); a startup check or a lint rule.
- [common-226][low] Allow plain per-call services: the call scope takes only classes that implement `CallScoped` (`di/call-instances.ts` near 61), so a service that only holds per-request state needs the full contract.
- [common-227][low] Run independent lifecycle hooks in parallel: today they run one after another in dependency order (`lifecycle/lifecycle.ts`), so the start takes the sum of the hooks that need not wait for each other.

### AI-assisted development (user, 2026-11-22)

- [common-228][mid] Add an "AI first hour" test next to common-224: fixed tasks (a CRUD service, an event, a scheduled job, a remote call) given to coding agents with only the Leyyo docs; measured: does it build, do NestJS patterns leak in, do the tests pass. Run it again for every release as a regression check.

### Release, more proposals (user, 2026-11-22)

- [common-231][mid] Secure the supply chain of the release (with common-223): `leyyo-build sbom` is built (2026-11-28, CycloneDX into `dist/`); left: run it in every repo's release steps after the last build (with common-1550), npm provenance (publishing from GitHub Actions, with the devops topic), 2FA on the npm account (the user), an OpenSSF Scorecard of the public repositories.
- [common-1289][low] Refuse a route path with a partial param (`:name.ext`, `:a-:b`) when
  `@leyyo/common-http`'s `routesOf` reads it (today it reads `name.ext` as a param name);
  server-mono already closes such routes at start (2026-11-22).
- [common-1292][low] Write text log lines instead of JSON on a developer machine (the app of `leyyo
new` under `npm run dev`), and keep the ".env not found. Continuing without it." line of
  `--env-file-if-exists` out of a newcomer's first run (leyyo-site, getting-started, 2026-11-22).
- [common-1296][low] Record `since` on every object when it is first defined (the user, 2026-11-24): like the deprecation (common-230), per FQN: error classes, services, DTOs and their fields, literals and their values, config, settings and environment keys, events, routes. The manifest records it, `llms.md` of cli-416 prints it, the catalogs show it (site-28); what exists today is `since 2.0.0` (below).
  - Decided (the user, 2026-11-24): the build fills `since` itself, as the `major.minor` of the version being built, comparing the FQNs with the manifest of the package's last published version (a new FQN takes the version being built), instead of a hand-written JSDoc `@since` that can be forgotten or mistyped; a hand-written one stays only for an object that moved between packages.
  - Decided (the user, 2026-11-24): every object of today is `since 2.0.0`, in every package (also the 62 below 2.x), not taken from the git history (it starts with the move into the monorepos, 2026-10-25, with no tags). Objects added later take the `major.minor` of the version that brings them, the versions that reach npm (npm.1.4), never a build number that stays on Verdaccio.
- [common-1294][low] Name the hint of a developer error and warning the same in its params and in the text log: the params say `hint`, the block of the text log prints it as `why:`; one word for both (or a note where the formatter renames it), so code that reads `error.params` finds what a developer saw.
- [common-1304][nth] Let a `@Config` or `@Settings` field say what its value varies by, so devops
  can lay out the Secrets, ConfigMaps and Helm values from the manifest (`@VariesBy(...)`, a literal
  list: `platform`, `project`, `environment`, `region`, `cluster`, `namespace`, `tenant` (a tenant
  installed in a namespace of its own), `deployment`, `release`). Several combine: `project` and
  `environment` is a value every app of a monorepo shares in one environment. A field with a default
  and no mark stays out of the values; one without a default goes in, by `environment` when
  unmarked. A value that never changes is a constant in code, one changed while running is a
  `@Settings` value; a value of the pod (`HOSTNAME`, a StatefulSet ordinal) comes from Kubernetes,
  not the values. Secret or ConfigMap comes from `@Secret` already (the user, 2026-11-25).
- [common-1337][low] Reword the message of `leyyo.core.PlainText` with a length rule: "Must be a text of 3 to 20 characters on any lines" reads oddly (`lines: any`).
- [common-1338][low] Decide how a branded type of a shared interface (`Email`) is passed by a client of the remote: today a plain string needs a cast (`as Email`) (leyyo-site tutorial, 2026-11-25).

### From impala IAM (user, 2026-11-25)

### Security review (common-221, 2026-11-27)

See `docs/security-review-2026-11.md`.

- [common-1457][low] Make the date cast strict: `"2020-02-30"` becomes 2020-03-01 and `"2021-02-29"` 2021-03-01, and a date-time without an offset (`"2020-01-01T10:00"`) is read in the server's time zone while a date alone is UTC (`workspaces/core/src/types/builtins.ts` near 305–312). Check that the parsed year, month and day equal the text, and read a missing offset as UTC (or require one).
- [common-1458][low] Let `learnPii` learn the strings inside a `@Pii` list or record too: it returns unless the value is a string (`workspaces/core/src/pipeline/input.ts` near 177–187), so `@Pii() emails: string[]` never reaches `knownPii` and a later bare copy (an echoed database error) is not masked. Walk the items and values with `fieldMasker.each`.
- [common-1459][low] Bound and document the untyped parts of an input: `unknown`, `any` and `object` fields and `allow` extras keep own `__proto__` and `constructor` keys and have no depth or key limits, so application code that does `Object.assign(target, dto.meta)` or a deep merge sets prototypes, and the comment of server-mono's input suite ("the input pipeline drops the keys a type does not declare") does not hold for them; `cast`/`tryCast` default `maxItems`/`maxKeys` to `Infinity` (`workspaces/core/src/types/walk.ts` near 238–239), only `parseInput` applies the `INPUT_*` limits. Apply `maxDepth`/`maxKeys` to those payloads in the walk, and say it in the docs of `unknown` and `allow`.
- [common-1658][low] Cap the length of a text before the bigint cast, as the number cast now does (400 characters): `/^\s*[+-]?\d+\s*$/` is linear but `BigInt(value.trim())` is not (`workspaces/core/src/types/builtins.ts` near 318): one million digits take about 50 ms, four million about 280 ms (measured 2026-12-02), so a 1 MiB body spends about 50 ms per such value. (Left from common-1450.)
- [common-1659][low] Give the response copy the depth limit the log copy got: `transform(dto, 'response')` of a DTO with a 4,000-deep `unknown` field throws `RangeError` (`workspaces/core/src/pipeline/output.ts`, `copy()` near 101–165, `[Deep]` only in log mode), so a handler that echoes such an input answers 500; a crash, not a leak (checked 2026-12-02; left from common-1454). Also cap the violations `checkRule` collects (`pipeline/input.ts` near 259–278) like `maxIssues`.
- [common-1495][low] Log the steps of a stop at info/debug: consumers leaving, the worker stopping,
  connections closing; today only "shutting down" and "application stopped" (leyyo-site,
  /tutorial-production/, 2026-11-27)
- [common-1496][low] Smaller start and info points: routes answer before "application started" is
  logged (the hub starts after the server listens); the hub's broadcast consumer reads only messages
  after it joined, so a level change sent at start is lost (`HUB_LOGGER_SHOULD_FETCH_ON_START` needs
  someone to answer); `/infra/info` `coreVersion` is the resolved version (leyyo-site,
  /tutorial-production/, 2026-11-27)
- [common-1503][low] Mark a `connections` entry open when a dependent driver opens its shared root
  with `connect()` directly (the search/vector/pubsub/timeseries forks over cache-redis or
  sql-postgres): the root stays idle in `connections`, so its health check skips the ping until
  something calls `ensureOpen` (broker-308, 2026-11-27).

## app

- [app-163][low] Let a listener of the local events (`@leyyo/app-events`) take a pattern over dotted event names: `*` one segment, `**` any number (`order.*`, `**`), matched when the listener registers, as `@nestjs/event-emitter` (EventEmitter2) allows; keep the failure isolation of app-t72 (one failing listener is logged, the others still run) (from the NestJS comparison, 2026-11-27).
- [app-168][low] Let the parent read from the message's `traceparent` win in `OtelCallTracer.start`
  when an instrumentation span (around the pg-boss or Kafka loop) is already active, so a job joins
  its producer's trace (found with broker-329, 2026-11-27).

### Infra

- [app-2][low] Add an option to serve the `/infra` routes on a port of their own (proposed
  2026-11-10; `management.server.port` of Spring Boot Actuator): the probes of Kubernetes and
  Prometheus call that port, the Service opens only the main one, so `/infra` cannot be reached
  from outside whatever stands in front of the service. One port stays the default. Decide
  whether it belongs here or to `@leyyo/server` of leyyo/server-mono (a second listener of the
  HTTP server provider).

### Config

- [app-4][low] Build the config server in impala-rd, with how a service and the server prove who they
  are (postponed by the user on 2026-11-13 to the end, with the other impala-rd work). The leyyo
  side is built: `@leyyo/app-config-client`, the contract of `@leyyo/app-types`, the hub channels
  (`docs/design.md`, section 1).

### From the notes (user, 2026-11-17)

- [app-9][low] **Config and hub answers**: `config-client/src/config-server.ts` near 146 lets a `null`
  answer through (`body.version` throws a TypeError) and throws a wrong server answer as a
  `DeveloperError` (a runtime failure, g:err.1.3); `_applyLate` (near 165) applies values without
  comparing their version with the hub's; `hub/src/logger/logger-area.ts` near 67, 86 and
  `config/config-area.ts` near 111 mark a version applied before applying it; `errors/error-hub.ts`
  near 425 takes any number as a version (`hubData.isVersioned`); `events/src/local-events.ts` near
  76 awaits listeners without a time limit (audit 3, C7, S5-S7, C8).

### From the SDK list (user, 2026-11-18)

- [app-12][low] Add **feature flags on OpenFeature** (the CNCF standard): one `@leyyo/app-flags` contract
  (`flags.boolean(key, default)`, `string`, `number`, `object`) whose evaluation context comes
  from the call (user, tenant, language, the caller's fields); providers for flagd, LaunchDarkly,
  Unleash, GrowthBook and PostHog through their OpenFeature providers, and an in-memory one for
  tests. Flag changes reach every pod like config changes.
- [app-13][low] Add **secret sources** for the secret fields of config: AWS Secrets Manager, GCP Secret
  Manager, Azure Key Vault and HashiCorp Vault / OpenBao, each a source next to the environment and
  the mounted files (the config server never stores secrets); refresh on rotation, and a secret
  never reaches logs, `configChanges.schema()` or the hub.
- [app-14][low] Add a **Sentry exporter** for the watched errors (`hubAreas.errors`): a folded error
  goes to Sentry with its params (PII redacted), the call's context and the release. Datadog, New
  Relic, Axiom and Honeycomb need no package: they read OTLP from `@leyyo/app-otel`; say so in
  its README and in `docs/use-cases.md`.
- [app-15][low] Add a **product analytics sink**: events of `@leyyo/app-events` chosen by name sent
  to PostHog, Segment, Mixpanel or Amplitude, with the user from the call and PII left out.

### From the NestJS comparison (user, 2026-11-22)

- [app-18][low] Export metrics through the OpenTelemetry metrics SDK (OTLP) next to Prometheus; `otel`
  exports traces only.

### Open standards (user, 2026-11-22)

- [app-19][low] Send the log lines through the **OpenTelemetry logs** bridge (OTLP) next to the ECS,
  pino and stdout writers of leyyo/log-mono, joined to the span of the call; with app-18, Leyyo
  exports traces, metrics and logs over OTLP.

### Edge readiness (user, 2026-11-22)

- [app-36][low] Add `@leyyo/app-otel-edge`: tracing with a fetch exporter, for runtimes without the `--import` loader of app-otel (`docs/edge.md`, "After 1.0").

## broker

- [broker-308][mid] Open every outbound client on its first use, not at bootstrap (the user, 2026-11-27: lazy by default, `eager: true` on request; widened the same day from the broker publisher to a shared rule): at start the config and the addresses are still checked (a wrong config still stops the start), but no connection opens and the driver's library is not imported (`await import(...)` in the driver); the first call loads it and connects, concurrent calls wait on one open; `.configure({ eager: true })` keeps today's open. Readiness counts a never-opened client as healthy (not connected yet). Scope: the publishers of broker-mono, pubsub-mono and mqtt-mono (a publish-only client), the enqueue side of queue-mono, the outbound WebSocket client of websocket-mono, the clients of email-mono, sms-mono, payment-mono and llm-mono (heavy SDKs: OCI, AWS, Mistral, Stripe), and the other data source drivers (bucket, search, vector, cache, ...). Listeners (consumers, subscribers, workers, a WebSocket server, an embedded broker) still open at start. Write the exception into the datasource rule (`dsr`, "the connection opens at bootstrap") with the user's decision; the docs say the first call pays the connect and a wrong secret shows there. Direction (the user, 2026-11-27): every driver declares a literal `'inbound' | 'outbound' | 'mixed'` (http-remote, email, sms, payment, llm, bucket, search, vector, cache, a WebSocket client: outbound; http-server, grpc, websocket server, graphql, an embedded MQTT broker, scheduler: inbound; broker, queue, pubsub, an MQTT client, sql: mixed). The open is decided at run time: a connection opens at start when something inbound is mounted on it (a consumer, a worker, a subscriber), else on its first outbound use; so one driver is eager in one application and lazy in another with nothing written. The developer forces it with `eager: true` (the setup's `.configure({ eager: true })`, and an env key such as `BROKER_KAFKA_EAGER` so operations can force it without code); not a decorator, since what is forced is a connection, not a class. The manifest and the site show the direction; a listener mounted on an outbound driver is a developer error at start. Inbound may be held back too (the user, 2026-11-27, on Claude's proposal): there is no first use for a listener, so `lazy: true` (setup) means not started at start, started by `listeners.start(...)` or a command; an env key such as `BROKER_KAFKA_LISTENERS=off` lets one image run web pods without consumers and worker pods with them; a held-back listener is logged once at start (`info`) and readiness shows it as waiting, so it never stays silent.
  - Decided (the user, 2026-11-27): the literal `ConnectionDirection` in core (`provider/connections.ts`), declared as `static direction` on each base and overridden by drivers; env keys per driver (`BROKER_KAFKA_EAGER`, `BROKER_KAFKA_LISTENERS`) and per area (`BROKER_EAGER`, `BROKER_LISTENERS`), the area keys win; drivers load their library with `await import()` in `open()`; phase 2, broker first, then one repo per release.
- [broker-305][low] Fix the hint of `leyyo.broker.invalid-data-version` (`workspaces/base/src/base.ts` near 1675): consumers drop only an invalid version, not every other one (README near 119) (found by leyyo-site, 2026-11-26).

- [broker-298][low] Read the lag of the consumers at the health check on the other drivers, each in one cheap call (`WireConsumer.lag`; Kafka and memory have it since 2026-11-26): RabbitMQ the `messageCount` of a passive declare of the group's queue, NATS the `num_pending` of the consumer info, SQS `ApproximateNumberOfMessages`, Service Bus the `activeMessageCount` of the subscription; Pub/Sub has none without Cloud Monitoring. The same in leyyo/queue-mono (`WireProcessor.waiting`; BullMQ and memory have it): pg-boss the queue size, SQS its approximate count. Decide whether pubsub-mono and mqtt-mono check their readers too (the shared messaging rules).

- [broker-3][acc] **AWS and Azure against real servers** (2026-11-08): `@leyyo/broker-aws` was last run
  against LocalStack before the `dsr` migration; `localstack/localstack:latest` now asks for an
  account token (`LOCALSTACK_AUTH_TOKEN`), so `ly-localstack` does not start without `LOCALSTACK_AUTH_TOKEN` in `test-containers/.env` of leyyo/docker-compose. Run its suite with
  `BROKER_AWS_ENDPOINT` (LocalStack with a token, or a real account). `@leyyo/broker-azure` has
  not run against Service Bus or its emulator; run it with `BROKER_AZURE_CONNECTION_STRING`. Their
  replay (`isKept`: the SQS queue and the `dead-letters` subscription of `<topic>.dlq`, 2026-11-12)
  has not run on a server either.
- [broker-347][low] Log the base's retry and stop warnings inside the consumer span (`_inEvent`), so
  they carry the `traceId` too (found with broker-329, 2026-11-27); the same in queue-mono,
  pubsub-mono and mqtt-mono.
- [broker-352][low] Re-check the poll-interval limit of the Kafka driver after its partition reader
  (broker-326, 2026-11-27): `eachMessage` now returns at once, so polling no longer waits for a
  message's tries; what still binds them is a revoke, which waits for the messages in hand within
  the `rebalanceTimeout`. Decide whether `leyyo.broker.kafka.handling-too-long` (`checkHandling`,
  `POLL_INTERVAL_MS`) and the README bullet on `max.poll.interval.ms` should speak of the rebalance
  instead (asked by leyyo-site).
- [broker-356][low] Test what the docs of the producer relay state from the code (found by
  leyyo-site, 2026-11-28), in broker, queue, pubsub and mqtt alike: the calls that are not relayed,
  the order across publishes of one worker, the trace (`traceparent`) reaching the main thread's
  publish, mqtt `text`/`binary` data crossing as it is; and add a bench for the relay's cost (about
  25 µs over a direct publish, measured by hand).

### From the notes (user, 2026-11-17)

- [broker-6][low] The replay timer (`base/src/base.ts` near 948) overwrites a timer `onAssigned` → `idle()`
  may have set, so a replay can end early (audit 3, L6).

### From the NestJS comparison (user, 2026-11-22)

- [broker-9][low] Add a consumer inbox: a dedup table per handler keyed by message id, so handlers need
  not be idempotent on their own (`base.ts` near 70 asks them to be).

### Open standards (user, 2026-11-22)

- [broker-10][low] Add a **CloudEvents** mode to the broker (CNCF CloudEvents 1.0): the binary and the
  structured mode on Kafka, AMQP, NATS and MQTT, `ce-type` from the event's FQN, `ce-source` from the
  service, `ce-id` from the outbox id, `ce-dataschema` with the data version; consumers read both
  Leyyo's own envelope and CloudEvents. The AsyncAPI documents of leyyo/doc-mono name the
  binding. The HTTP side (event triggers) is server-36.
- [broker-11][low] Check payloads against a **schema registry** (Confluent Schema Registry, Apicurio, AWS
  Glue): Avro, Protobuf or JSON Schema, the schema id in the message, the schema registered from
  the event's DTO at startup or by `leyyo-build`, compatibility checked before a deploy.
- [broker-13][low] Refuse a topic with a version segment (`rentals.rental-created.v2`): `nam.9.2`
  says a topic never carries a version, but the check lets extra dotted segments through (it must
  for `.dlq` and `leyyo.*`) (found by the site session, 2026-11-22).
- [broker-14][low] Load `@leyyo/broker/testing` in a plain Node process: it imports vitest at load
  through its suite ("Vitest failed to access its internal state"); a separate `/testing/suite`
  entry or a lazy import (found by the site session, 2026-11-22; entity has the same).

### Edge readiness (user, 2026-11-22)

## bucket

### Later

- [bucket-278][low] Make the gaps of the shared `bucketSuite` apply again: it reads the gap key with `^\[\d+\.([\d.]+)\]`, which never matches titles like `[bucket-t47]`, and SeaweedFS still declares its gap as `'1.3'`; so bucket-t47 fails on ly-seaweedfs although a gap is declared (found 2026-11-27). Key gaps by test id and check the sibling suites (`serverSuite`, the other `*Suite`s) for the same pattern.
- [bucket-1][acc] **Real servers.** The S3 drivers have run on local MinIO, Garage, SeaweedFS and Ceph
  RGW only (Ceph not since the vendor packages, 2026-11-08), GCS on fake-gcs-server only, Azure on
  Azurite only. Run the suites of `@leyyo/bucket-aws` (`BUCKET_AWS_NAME`, `_REGION`), `-r2`, `-b2`,
  `-wasabi` and `-spaces` (their `BUCKET_{VENDOR}_*` keys) with accounts, a GCS bucket with a
  service account (`GOOGLE_APPLICATION_CREDENTIALS` also runs the link tests) and an Azure storage
  account (also once with `url` and a token credential, for the user delegation links).
- [bucket-2][acc] **Atomic put on the other vendors.** Wasabi, DigitalOcean Spaces, Ceph and B2 are not
  known to keep `If-None-Match: *` on a put. When a run shows that one does, override
  `hasConditionalPut` in its package, so its `canOverwrite: false` becomes atomic without the
  check first.
- [bucket-3][nth] **`canOverwrite: false` with a stream.** It is refused
  (`leyyo.bucket.stream-create-only`) because the multipart upload of S3 has no `If-None-Match`;
  GCS and Azure could do it.
- [bucket-4][nth] **Azure batch delete.** `deleteMany` deletes blob by blob (100 at a time); the Blob
  Batch API sends 256 in one request but Azurite does not have it.
- [bucket-5][nth] **Multipart limits.** A stream upload to S3 uses the 5 MB parts of `Upload`, so an
  object ends at about 50 GB (10 000 parts); Azure uses 8 MB blocks (about 400 GB). A
  `.bucket({ partSizeBytes })` option when an application needs more.
- [bucket-6][low] **CDN.** Links point at the storage itself; a CDN in front of public objects (signed
  CDN URLs) is not in the first phase. Left for the end of the leyyo work (the user, 2026-11-13).

#### From the notes (user, 2026-11-17)

- [bucket-8][low] sftp: `_final` of the writer waits for the remote `'close'` without a time limit
  (`sftp/src/files.ts` near 137); gridfs never sweeps the chunks of a killed upload (audit 3, L2,
  L9).

### Edge readiness (user, 2026-11-22)

- [bucket-23][low] Add a driver over the native R2 binding of Cloudflare Workers (`docs/edge.md`, "After 1.0").

## cache

- [cache-153][low] Write leyyo/cache-mono's `docs/design.md`: why cache-aside with negative entries and one read per key (the `cas` rule), the tiers, what `@CacheEvict` reaches across pods, what is out of scope; today its "why" is only in leyyo/entity-mono's design, section 16 (found by leyyo-site, 2026-11-26).

- [cache-2][nth] **More drivers**: the rest of `workspaces.md` (Valkey, an in-process cache, L1/L2).
- [cache-3][nth] Take **cache-aside revisions from Redis** instead of the pods' clocks, so clock skew
  between pods can't keep an old value: a counter per key bumped inside the compare-and-set
  script, the source record's own version, or at least Redis `TIME` inside the script.

### From the notes (user, 2026-11-17)

### From the SDK list (user, 2026-11-18)

- [cache-6][low] Add **Upstash Redis** over HTTP (`@upstash/redis`) as a cache driver, and as a store of
  `@leyyo/caller-limit` (leyyo/caller-mono).

### From the NestJS comparison (user, 2026-11-22)

- [cache-7][low] Add a response cache for HTTP routes (Nest's `CacheInterceptor`, `@CacheKey`,
  `@CacheTTL`), keyed by route, query and the caller's isolation, with `ETag` and
  `Cache-Control`; `@Cacheable` works on methods only.

### Edge readiness (user, 2026-11-22)

- [cache-18][low] Keep single flight per request on edge (`workspaces/aside/src/cache-aside.ts` near 166), as a promise of another request may not be awaited there (`docs/edge.md`, "After 1.0").
- [cache-19][low] Add edge drivers: Upstash Redis REST (`EVAL` keeps `writeIfNewer` atomic), Cloudflare KV and Deno KV (eventual) (`docs/edge.md`, "After 1.0").

## caller

### From the notes (user, 2026-11-17)

- [caller-7][low] Put the **session store** behind a cache-aside layer with a negative cache
  (`session/src/store.ts` near 99; g:cas.1.1, the user, 2026-11-17).

### From the NestJS comparison (user, 2026-11-22)

### Edge readiness (user, 2026-11-22)

- [caller-28][low] Add a `RateLimitStore` (a Durable Object or REST Redis on edge) and a `GeoLookup` (`request.cf.country` on edge) behind `@RateLimit` and `@leyyo/caller-geo` (`docs/edge.md`, "After 1.0").

### From the NestJS comparison, part 2 (user, 2026-11-22)

- [caller-200][low] Fall back on `Origin` and `Sec-Fetch-Site` in the CSRF guard when the token is missing, as a second line of defence (`workspaces/csrf/src/csrf-guard.ts`).

### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`.

- [caller-213][low] Name the session cookie `__Host-sid` when it is `Secure` with no `Domain`, as the CSRF cookie already does (`csrf-guard.ts` near 127): today it is plain `sid` (`session/src/config/session.config.ts` line 10), the cookie parser keeps the first of two cookies with one name and browsers send the longer path first, so a hostile sibling subdomain plants its own signed `sid` with `Path=/specific` and forces the victim into its session (login CSRF). Add a `sessions.signIn(ctx)` that regenerates, or warn when `caller.userId` changes without a `regenerate()`.
- [caller-214][low] Refuse an unbound CSRF token while a session cookie is present: `_isBound` answers `true` when the call has no `caller.sessionId` (`workspaces/csrf/src/csrf-guard.ts` near 158), which happens when an application uses `@CallerSession` without `@CallerSessionId`, and the CSRF cookie is plain `csrf` when Secure is off or `CALLER_COOKIE_DOMAIN` is set; then the classic double-submit tossing works (a token fetched by the attacker, planted as a cookie from a sibling subdomain, sent in the form). Make `@CallerSession` without `@CallerSessionId` a start error or warning.
- [caller-215][low] Sign the name with the value of an `s:` cookie (`name=value`), with a verify-old fallback while rotating: `cookie-jar.ts` near 166 signs the value only, so one cookie's signed value is accepted as another cookie (no exploit found today; the `p:` form already binds the name through `forPurpose(name)`).
- [caller-216][low] Key the session store by the SHA-256 of the session id instead of the id itself (`workspaces/session/src/store.ts` near 205–226), so a read-only leak of the database or a backup does not hand over live sessions; look up by the raw id as a fallback for one TTL.
- [caller-217][low] Keep signed-in sessions when the memory session store is full: it evicts the oldest record (`store.ts` near 165–176), so an attacker who opens 100,000 anonymous sessions that store something (a cart) signs everyone out; evict anonymous sessions first, or document the limit beside the warning it already logs outside a local run.
- [caller-218][low] Add an allow-list mode to the origin check (`allowOnly: 'known'`) and make a WebSocket upgrade require a known or local `Origin`: `CallerOriginCheck` refuses only `forbidden` hosts, and an upgrade is a GET (a safe method), so cross-site WebSocket hijacking is not covered.
- [caller-301][low] Publish the id of a session only once it is stored: `load()` publishes the id of a new, unsaved session (`workspaces/session/src/sessions.ts` near 263), so `rateLimiter.consume(ctx, { by: 'session' })` called after `@CallerSession` loaded counts a fresh random id on every call and the limit is bypassed (`@RateLimit` itself runs before, so it is safe; left from caller-212, 2026-12-02). Each random cookie now costs one store read: give the lookup of `identify` a negative cache (caller-7). IPv4-compatible (`::a.b.c.d`) and IPv4-translated (`::ffff:0:a.b.c.d`) addresses all fall into one /64 bucket of the limiter; read them as IPv4.

## cli

- [cli-1][low] Generate the hand-written units (`defineUnit`) of `@leyyo/build` from the manifest too
  (user, 2026-11-06); a `@Lazy()` class already gets its unit from `leyyo gen`'s
  `leyyo.lazy.gen.ts` (common-1475, 2026-11-27).
- [cli-2][nth] Port what is left of the legacy `@leyyo/leyyo-cli`: the package.json rule engine
  (`apply`; the rules and their sessions do it now), `init`, `assets` (`copy-assets.cjs`), `minify`
  (terser, javascript-obfuscator) and the changelog writer.
- [cli-529][low] Add `WebHost` of `@leyyo/app-web` to the application `leyyo new` makes (app-152
  asks for it, 2026-11-28).
- [cli-538][low] Add `leyyo hub sign <channel> <json>`: signs a hub message with `hubSigning.sign`
  of `@leyyo/core` (`HUB_SIGNING_KEY`, or a key file option) and prints it, for an operator who
  sends a level change by hand (e.g. through the Kafka console producer); the production tutorial
  uses a `node -e` one-liner until it ships (asked by leyyo-site, 2026-11-28).

### `leyyo convert nest` (user, 2026-11-08; named `convert` on 2026-11-20)

- [cli-3][low] Run `leyyo convert nest` (`workspaces/base/src/convert/`) on the NestJS projects that
  move to impala-rd: every fix done by hand there becomes a rule of the converter (`nest-tables.ts`
  and its helpers), the counts of `manual` and `unknown` per reason feed its next version.

### Type reflection (user, 2026-11-15)

- [cli-16][low] Type reflection, step E, what is left (done 2026-11-17: the `leyyo.fill` settings
  `ignore` and `replace`, notes on a union of formats, a redundant tag, a format named like a global
  and a setting that never matched, JSDoc `@deprecated`, `@example` and `@since` in the records,
  `leyyo gen --watch`; 2026-11-18 the warnings of `leyyo gen` and `leyyo fill` on what is said
  twice: a validator the format implies, `@ServerSet()` / `@Secret()` on `ServerSet<T>` /
  `Secret<T>`, a `@Field` repeating the type of an `@Infer` field, a tag written twice, `@Dto()` of
  an `@Infer` class, `@Strict()` with `@Dto({ extra: 'reject' })`): `leyyo doctor` offering a class
  for `@Infer` when its record matches its `@Field`s, and `--fix` removing redundant validators
  (never pipes); a note on a redundant pipe only when safe; the JSDoc tags in the catalog; the tests
  of a project generating `types.json` first (a Vitest global setup the templates of `leyyo new`
  write).
- [cli-17][low] Type reflection, step F, what is left (done 2026-11-17: shapes of other packages found
  by their `types.json` and put into the `packages` map; an application's merged file with the
  records it reaches, `merged: true`; 2026-11-18 the merged file goes next to a bundle with
  `leyyo-build assets`): the types of libraries without records flattened into the record with a
  note.

### Editor support (user, 2026-11-15)

`@leyyo/cli-ts`, `@leyyo/cli-eslint`, `@leyyo/cli-schemas` and `leyyo editor` are built
(2026-11-18), with the editor entries of core, common-i18n, server, entity and grpc.

- [cli-25][low] Try the editor support in a real VS Code and IntelliJ on a project prepared with
  `leyyo editor`: the completions, warnings and fixes of `@leyyo/cli-ts` and the area entries,
  the ESLint rules, the JSON schemas and the tasks / run configurations (only tested through a
  tsserver started in a test so far); `typescript.tsserver.nodePath` when the editor's Node is
  older than 26.
- [cli-26][low] Add `@leyyo/cli-eslint` (its `configs.recommended`) and `@leyyo/cli-ts` to the Leyyo
  repositories; none loads them yet, only the projects of `leyyo new`. Swap the
  `// claude-ignore sty.3` marker of scheduler-mono (`workspaces/http/src/api.ts`, `SchedulerApi`)
  for `// eslint-disable-next-line leyyo/max-endpoints -- ...` once it loads the plugin.
- [cli-27][low] Clean up what the dry run of the new ESLint rules found (2026-11-18): 49 FQNs typed by
  hand (`leyyo/prefer-fqn-of`; grpc-mono, playbook-mono), 14 `DeveloperError` keys that are not
  literals (`leyyo/developer-error-key`; core's err.2.12 exceptions, entity, orm, sql and others),
  2 warning keys in core and 3 config classes outside `src/config/` (sql-mono
  `migrate/src/config.ts`, doc-mono `api-doc.config.ts`).
- [cli-28][low] Rename the FQNs of leyyo/playbook-mono's `orders` from `leyyo.playbook.orders.*` to
  `velo.orders.*` (y:prd.8.2), and fix the five `leyyo.fqn.name` findings of `@leyyo/cli-ts` in
  `workspaces/orders/src/orders/orders.api.ts` (`@Fqn('leyyo.playbook.orders.Order')` on
  `OrderDto` and four like it); update `docs/nestjs-comparison.md` of leyyo/common-mono, which
  quotes them.

### From the notes (user, 2026-11-17)

- [cli-10][low] Decide the topic-name check (nam.9) per driver: MQTT topics use `/`, Pub/Sub has
  topics and subscriptions (`~/.claude/notes/leyyo-cli.md`, transport kinds).
- [cli-11][low] **`leyyo commit` and `leyyo bump`**: `commit` stages the version files (`git add`)
  before the guard runs and does not restore the index when it fails (`base/src/local/release.ts`
  near 113); `bump` alone writes the package.json files before it parses `package-lock.json`
  (`version.ts` near 359), so a broken lock leaves them half written; `npx buf` runs without
  `--no-install` (`local/proto.ts` near 96) (deep audit; audit 3, 4.5).
- [cli-12][low] An **app template for `leyyo new`** (it makes library monorepos only;
  `assets/templates/` has `mono/`), with the first real leyyo app (`~/.claude/notes/leyyo-cli.md`).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

### `leyyo dev` (user, 2026-11-18)

- [cli-22][low] Run several services together with `leyyo dev`: the applications of a monorepo or the
  services of a playbook, each with its servers (one container per server, shared), their
  addresses given to each other (the URL of one service in the `.env` of those that call it) and
  their logs merged in one terminal, each line with its service. v1 runs one service (design in
  `docs/design.md`).

### From the card check against NestJS 12.5 (user, 2026-11-20)

- [cli-30][low] Write the first sentence of an entry's JSDoc into `leyyo.manifest.json` (`doc`) and
  record the kinds the manifest misses today (services and entities registered without a decorator
  it reads: 4 services, 2 entities, 1 type on 2026-11-20); both for the stereotypes menu of the
  site (common-mono `docs/site-home.md`, "The stereotypes menu"; `@leyyo/build`, `leyyo-build
manifest`).

### From the NestJS comparison (user, 2026-11-22)

- [cli-31][low] Let applications write CLI commands on the DI container (a command stereotype with
  typed options from a DTO, run as `node dist/main.js <command>`), as nest-commander does; the
  arguments of `leyyo` itself are parsed by hand (`workspaces/base/src/commands.ts` near 1144).

### Moved from common (2026-11-22)

- [cli-32][low] Grow `leyyo convert nest` (user, 2026-11-08; the first version built 2026-11-20 in
  leyyo/cli-mono, named `convert` by the user since `migrate` is for data; the constructs of its
  list converted 2026-11-22) while the NestJS projects move to impala-rd: run it on them and turn
  every fix done by hand into a rule (cli-3). (Was common-4.)
- [cli-539][hot] Turn imports used only as types into `import type` when `leyyo convert nest` moves a project to ES modules: `import { Product }` of an interface stays a value import and Node stops with `SyntaxError: ... does not provide an export named 'Product'` (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02).
- [cli-540][hot] Give a converted project the toolchain of `leyyo new`: `tsconfig.json` stays on CommonJS, no dev or check scripts and no tsx, vitest or eslint are added, and the project cannot start since Node does not run standard decorators (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02).
- [cli-541][hot] Rename the headers a converted class reads: a guard keeps `headers['x-api-key']` while leyyo reads `X-Api-Key` as `api-key` (RFC 6648 aliases), so it refuses every call, and no item names it (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02).
- [cli-542][hot] Convert a `ConfigService` dependency of a pipeline class (a guard): today it becomes `container.get(ConfigService).get('SHOP_API_KEY')`, keeps the `@nestjs/config` import and gets no item (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02).
- [cli-543][hot] Report `APP_GUARD` (and the other `APP_*` tokens) as `pipeline.use(...)`, as the converter's README gives for `useGlobalGuards`, not as `manual custom-provider` with `token<T>('shop.APP_GUARD')` (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02).
- [cli-544][low] Let `leyyo add` take several names (or refuse the extra ones): `leyyo add a b c` adds `a` and silently ignores the rest, and the `packages` fix line of `convert nest` writes it that way (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02).
- [cli-545][low] Correct the `contract error-body` text of `convert nest`: it says the statuses stay, but `ValidationPipe`'s 400 becomes 422 (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02).
- [cli-546][low] Small `convert nest` findings (found by leyyo-site's "from NestJS" tutorial with cli 2.0.93, 2026-12-02): FQNs written as strings trip `prefer-fqn-of`; doctor's `leyyo/file-name` message calls `api-key.guard.ts` a `*.service.ts` file; the `env-keys` item appears only when `.env` has no earlier marker.
- [cli-547][low] Drop "0.x" from the stability line of experimental packages: the README line the CLI writes (common-222, cli-mono `workspaces/base/README.md` near 124) reads `Stability: experimental — 0.x, no stability promise yet.` while almost every such package is at 2.x (found by leyyo-site in `@leyyo/scheduler-records` 2.0.0, 2026-12-02); write `Stability: experimental, no stability promise yet.` (caller-mono writes `the API may still change`), then rewrite the line in every README (~250) in one pass.

### Release (user, 2026-11-22)

- [cli-414][low] Add `leyyo explain <target>` (the user, 2026-11-22): what applies to a handler, a class or a field, on one screen, so "where does this behaviour come from?" has an answer. For `leyyo explain OrdersController.create`: its route and transport, the middleware in the order they run (app, class, method; enrichers, checks, interceptors) and where each was declared, the security (schemes, roles, policies, `@Public`), the input and output types with their rules, views, masks and PII fields, the call-scoped dependencies, timeouts, retries, circuits and caches, the errors it may throw (`@Throws`); for a class its stereotype, FQN, scope and dependencies; for a field its rules and pipes. Read from the registry and the container after the lock, as JSON (`--json`) for tools and the editor, and as text.

### AI-assisted development (user, 2026-11-22)

- [cli-417][low] Add `leyyo mcp`, a Model Context Protocol server run by the CLI, so coding agents ask the project instead of guessing: search over the installed packages' `llms.md`, `leyyo explain` (cli-414), the catalog of decorators, stereotypes and FQNs from the registry, `leyyo generate`, and the `DeveloperError`s of the last run with their hint and fix.
- [cli-418][low] Publish a Leyyo plugin for Claude Code (skills over the same `llms.md` content and `leyyo mcp`), and look at the other agents' equivalents.

### Release, more proposals (user, 2026-11-22)

- [cli-419][low] Add `leyyo update`: raise the leyyo packages of a project together to versions that fit each other, and turn the code over breaking changes with codemods on the ts-morph base of `leyyo convert nest` (as `ng update` does).
- [cli-420][low] Add `leyyo new --template`: `crud` (entity, sql, a controller), `events` (outbox, a broker), `serverless` (a function provider), `scheduler`; each runs one use case end to end.

### Moved from the common section (2026-11-22)

- [cli-435][low] Let the namespace quick fix of `@leyyo/cli-ts` offer `defineNamespace()` without an
  argument (derived from the package, common-220) besides an explicit prefix (2026-11-22).

### From an outside review of the site (user, 2026-11-24)

- [cli-437][low] Keep the agent context of an application current: after `leyyo add` and `leyyo update`, list the `dist/llms.md` of the installed `@leyyo/*` packages in `AGENTS.md` (or a file it points to), so an agent reads the docs of the versions installed and of nothing else.
- [cli-438][low] Add `leyyo mcp`, an MCP server for coding agents: the routes, config keys and manifest of the project, `leyyo doctor` and `leyyo fill` with their findings as JSON, and the search of cli-439.
- [cli-439][low] Add `leyyo search <words> [--kind driver|validator|pipe|literal|error|config]`: find in the manifests of the published `@leyyo/*` packages (later market's catalog, common-54) what a project can use, with its FQN, package and site page, and `--json` for agents; `leyyo add` installs what it found.
- [cli-461][low] `leyyo g error` writes the message with its params (`Bike taken: {{bikeId}}, {{rentalId}}`) into both the class and `en.json`; without the i18n package the answer takes the `@ErrorDef` message, so the `en.json` copy is unused there. Decide which one the generator writes.
- [cli-462][low] When a generator refuses an existing file (`g fqn` after `leyyo new` wrote `src/namespace.ts`), say that it exists and how to change it.
- [cli-464][low] `leyyo.namespace.prefix` of package.json keeps the old value after a given prefix replaces it, and `doctor` does not see it; `g dto` writes `@Fqn(FQN)`, which is the intended short form (the class name is added), not a bug.

### From impala IAM (user, 2026-11-25)

- [cli-470][low] Add `leyyo generate` kinds for a security provider (a subclass of a provider of `@leyyo/security-*`, with `@Fqn(FQN)`) and a policy (leyyo-site `/tutorial-security/`, 2026-11-25).

### Test containers (2026-11-28)

## cloud

### Accounts (2026-11-22)

- [cloud-4][acc] Run the credential chains on real accounts, which the tests reach only through the
  clouds' libraries with fakes: AWS profiles, assumed roles and IRSA (web identity) on EKS; Azure
  managed identity and AKS workload identity, and Cosmos DB's data plane with Entra ID; Google
  Cloud impersonation and Gmail's domain-wide delegation (`subject`), with ADC on GKE.

## columnar

- [columnar-222][low] Bring decision 8 of `docs/design.md` section 11 up to date: it still describes a `.columnar(...)` method and "the driver's own methods", which decision 22 (the `dsr` rule) replaced (found by leyyo-site, 2026-11-27).
- [columnar-1][nth] **Query labels**: `.columnar({ labels })` for BigQuery labels, Snowflake query tags and
  ClickHouse `log_comment`.
- [columnar-2][acc] **Real accounts**: the Snowflake, Redshift Data API and Databricks suites have not run
  against a real account yet, and BigQuery only on the emulator; run them once credentials exist.
  - The records (`[n.5]`, 2026-11-20) need it most: Snowflake's create is a `MERGE` that must take
    the table lock even when it only inserts, Databricks counts on Delta conflicts of two `MERGE`s
    (`delta.isolationLevel = 'Serializable'`, deletion vectors off), BigQuery on its DML conflicts (a `MERGE` with a `WHEN MATCHED ... DELETE` that never fires,
    so it counts as mutating; the emulator counts no DML rows), Redshift on `LOCK` under snapshot
    isolation and on the counts of a Data API batch;
    `[n.5.4]` (four takers, one wins) tells. A ClickHouse cluster (ReplicatedMergeTree, Cloud) checks
    the deduplication through Keeper and `select_sequential_consistency` of the read-back.
- [columnar-3][nth] **Druid ingestion**: an `insert` through an MSQ task
  (`INSERT ... SELECT ... FROM TABLE(EXTERN(inline))`, waiting for the task), if a use needs it.
- [columnar-4][nth] **BigQuery Storage Write API**: a faster and cheaper `insert` than `insertAll`, with
  column defaults.
- [columnar-5][nth] **Snowflake pool**: one connection today; snowflake-sdk's `createPool` when one is not
  enough.
- [columnar-6][nth] **Streams and pages**: large selects as a stream or page by page; until then through
  `native`.
- [columnar-7][nth] **Async jobs as objects**: a BigQuery job, a Snowflake async query or a Redshift Data
  API statement started and awaited later; `execute` waits for them today.
- [columnar-8][nth] **Bulk loads from files**: `COPY`, stages, `read_parquet`; through `native` and
  `execute`.
- [columnar-9][nth] **ClickHouse `affected`**: the summary of a command has `written_rows`; mutations
  (`ALTER ... UPDATE`) run in the background and tell nothing.

### From the notes (user, 2026-11-17)

- [columnar-10][low] databricks: `new DBSQLClient({ logger: silent })` with no `'error'` listener
  (`databricks/src/databricks.ts` near 164) silences its errors (audit 3, L8).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [columnar-11][low] `docs/design.md` puts metrics out of scope; `base/src/metrics.ts` makes them.
- [columnar-12][low] Let `insert` of `@leyyo/columnar-duckdb` fill `DATE` and `TIMESTAMP` columns
  from plain JSON values: `_appendRow` hands an ISO date text to the appender as it is (`input is
not a DuckDBDateValue`), which ClickHouse takes (found by the site session).

### Edge readiness (user, 2026-11-22)

- [columnar-24][low] Add `@clickhouse/client-web` and Snowflake SQL REST drivers for edge (`docs/edge.md`, "After 1.0").

## cqrs

### From the notes (user, 2026-11-17)

- [cqrs-2][low] `queue/src/cqrs-queue-worker.ts` near 94 calls `commands.receive(...)` without a
  `signal`, and nothing warns when a worker has no `authorize` (audit 3, L12, L17).

## delayed

The delayed jobs of leyyo/delayed-mono (2026-11-25): one-off jobs at a time, in a store the
application attaches, tied to records; see its `docs/design.md`. Nothing is open (2026-11-26).

## doc

- [doc-132][low] Show the key rules of a DTO or an interface (`RequiresAny`, `BanKeysEvery`, ...) in OpenAPI, as field rules are (`x-leyyo-rules`); and give `EntityApi`'s create body as a `$ref` to its derived component (`velo.orders.OrderCreate`) instead of inline, unless inline is meant (found by leyyo-site, 2026-11-26).
- [doc-146][low] Include lazy classes in the AsyncAPI document and the hub's API-doc declaration:
  lazy listeners, workers, subscribers and socket gateways are missing (`registry.classesBy`),
  unlike the served OpenAPI document, which loads lazy controllers first (`httpServer.loadLazy`,
  2026-11-28); needs a `loadLazy()` per area or a shared one in core.
- [doc-150][low] Give `@leyyo/app-web` the path of the human API page (Swagger UI) for the API
  catalog's `service-doc` and `llms.txt`: put the page path on the served document, or register
  doc-mono's links with app-web when it is present (found with app-152, 2026-11-28).
- [doc-152][low] Remove `@leyyo/doc`'s own `Deprecated(reason?)` in 3.0 (deprecated since 2.0.17
  with core's `@Deprecated`, 2026-11-28; it warns `leyyo.core.deprecated.used` on first use).

### Later

### From the notes (user, 2026-11-17)

- [doc-6][low] Read `LEYYO_CLI_REQUEST` through the env of `@leyyo/core`, not `process.env`
  (`api-doc-cli.ts`, y:env.1.2).

### From the validator page (user, 2026-11-20)

- [doc-8][low] Read the class-level rules of a DTO (`classRulesOf` of `@leyyo/core`) in `SchemaBuilder`
  of `@leyyo/doc`: today it reads the rules of fields only, so `RequiresAny`, `RequiresEvery`,
  `BanKeysAny` and `BanKeysEvery` on a DTO class never reach the OpenAPI document (their
  `json-schema` part, e.g. `anyOf: [{ required: ['email'] }, ...]`, belongs on the object's schema).
  When fixed, the JSON Schema box of the cross-field cards of the site changes (leyyo/site
  `npm run validators:generate`).

### From the NestJS comparison, part 2 (user, 2026-11-22)

## document

- [document-2][nth] **More drivers**: the rest of `workspaces.md`; CouchDB only when a project needs one
  (`docs/design.md` D6).
- [document-4][acc] **Cosmos DB against an account**: the shared suite of `@leyyo/document-cosmos` passes
  on the Linux emulator (`vnext-preview`, 2026-11-07; now `ly-cosmos`), which is a separate
  implementation on PostgreSQL. Run it once on a real account (`DOCUMENT_COSMOS_ENDPOINT`,
  `DOCUMENT_COSMOS_KEY`): the ETag on a batch delete, the read checks by patch (`docs/design.md`
  section 3) and `BETWEEN` in parentheses were seen only there.
- [document-5][low] **DynamoDB through indexes**: queries on a global secondary index (`Query` instead of
  `Scan`) when a condition names its key; `ensureIndex` creates nothing until then.

### From the notes (user, 2026-11-17)

### Edge readiness (user, 2026-11-22)

- [document-20][low] Add a Firestore driver over REST for edge (`docs/edge.md`, "After 1.0").
- [document-203][low] Drop `DNS_ONLY_CODES` of `workspaces/mongodb/src/mongodb.ts` once
  `@leyyo/core` with `ETIMEOUT` and `ESERVFAIL` in its network codes (common-t1300) is published
  (2026-11-24).
- [document-220][mid] Never run a caller's regular expression on a backtracking engine in `@leyyo/document` either: `queryCheck.pattern` (`workspaces/base/src/query.ts` near 564–667) has the `_isNested` check entity-mono had, so on a condition with `isRegexAllowed` it takes `/a*a*a*a*a*a*a*b/` and `/(a?){28}a{28}/`; `test` runs the expression on `RegExp` in the scan path (`documentMatcher`: DynamoDB, Firestore, the in-process rest of other drivers) and `atomicSource` is the expression as written for `$regexMatch` of MongoDB (`workspaces/mongodb/src/filter.ts` near 152) and `RegexMatch` of Cosmos DB (`workspaces/cosmos/src/sql.ts` near 176), both PCRE. Since 2026-12-02 entity-mono lets only a linear subset through (`linearPattern`, `workspaces/base/src/store/linear-pattern.ts` of leyyo/entity-mono: no groups, one unbounded repeat after `^`, at most 16 × 100 steps per character on a backtracking engine, and a state machine for its own in-process stores), so its callers are bounded, but still run on `RegExp` in the scan path, and a service that hands `@leyyo/document` a caller's expression itself is not bounded at all. Move the subset and the state machine here (one copy, entity-mono then takes it from `@leyyo/document`), and run every `/.../` of the subset on it in the scan path. (Was entity-718.)
- [document-221][low] Set `maxTimeMS` on MongoDB finds and aggregations with a regular expression (`$regexMatch`, `workspaces/mongodb/src/filter.ts`), from the time left of the call: PCRE stops at its match limit on its own (`match limit exceeded`), but only per document. (Was entity-718.)

## email

### Mail (user, 2026-11-15)

- [email-1][low] Add mail classes like Laravel's Mailables: a class per mail (`OrderShippedMail`) with
  its recipients, subject, body from a template of leyyo/template-mono (HTML and text) and its
  attachments; sent through the provider of the area (`workspaces.md`), or put on a queue
  (leyyo/queue-mono) and sent later; a preview of the rendered mail in development.

### Future providers (2026-11-21)

Clouds that send e-mail but have no public HTTP API to send it; SMTP (`@leyyo/email-smtp`) reaches
those with an SMTP host. Each becomes a driver once its cloud publishes a send API.

- [email-2][np] Add a Huawei Cloud driver once KooMessage has a public e-mail send API. Today: KooMessage
  e-mail is sent from its console or by SMTP (`sg-smtp.koomessage.7k2k1.cn`, 465 SSL or 587
  STARTTLS, an account from KooMessage's staff; the smtp README); its APIs (`huaweicloud-sdk-go-v3`
  `services/koomessage`: `aim`, `aim-sa`, `sms`, `vms`) send no e-mail, and Simple Message
  Notification (SMN) only mails a topic's subscribers. Checked 2026-11-21 (`docs/design.md`
  decision 21).
- [email-3][np] Add an IBM Cloud driver once IBM has a send API of its own. Today: IBM Cloud's Email
  Delivery is SendGrid's service sold through IBM's catalog (SMTP or SendGrid's API with the
  credentials IBM provisions), so `@leyyo/email-sendgrid` or SMTP already sends through it; IBM has
  no API of its own.
- [email-4][np] Add a DigitalOcean driver once DigitalOcean offers an e-mail service. Today: none;
  DigitalOcean points to third-party senders (SendGrid, Postmark, Mailgun: drivers here), and
  outbound SMTP (port 25) is blocked on new Droplets.
- [email-5][np] Add a Hetzner driver once Hetzner offers a transactional e-mail service. Today: only the
  mailboxes of its web hosting (konsoleH), reached by SMTP; no send API.
- [email-6][np] Add an OVHcloud driver once OVHcloud publishes a send API. Today: its mail products
  (MX Plan, Email Pro, Exchange, the e-mail scripts of web hosting) send by SMTP; the OVHcloud API
  manages them but sends no message.
- [email-7][np] Add an Akamai (Linode) driver once Akamai offers an e-mail service. Today: none; SMTP
  ports are closed on new Linodes until support opens them, and Akamai points to third-party
  senders.

### Accounts (2026-11-22)

- [email-8][acc] Run the live tests on real accounts (`EMAIL_{DRIVER}_*` and the test recipient of each
  README): every driver moved off its SDK (Tencent, ACS, Alibaba on `@leyyo/http-signers`) and
  every driver on `@leyyo/cloud-*` (SES and Yandex, Azure Graph and ACS with Entra ID, Gmail with
  domain-wide delegation and `subject`) has run only against fakes.
- [email-22][low] Give the email drivers the `errorReasonOf` hook of payment-mono and sms-mono, so
  the provider's error code goes as `reason` of the mapped error class (the README does not promise
  it yet; 2026-11-22).

### Edge readiness (user, 2026-11-22)

- [email-23][low] Put a `MimeWriter` behind gmail and oracle (nodemailer's `MailComposer` on Node.js, `gmail.ts` near 27, `oracle.ts` near 19) (`docs/edge.md`, "After 1.0").

## entity

Postponed on 2026-11-01 while designing (see `design.md`).

- [entity-711][mid] Give `RecordCollection` what the moved stores reach past it for (found moving webhook-mono onto the layer, 2026-12-02): `find` with an `offset` and a `count` for paged lists, and a time option on `claimDue` and `expire` for stores whose contract passes the time in; then webhook-records and scheduler-records stop reaching into the entity store's collection. Two races the moved stores work around belong here too (found moving scheduler-mono, 2026-12-02): `ensure()` of two pods at once fails on PostgreSQL's catalog (`pg_type_typname_nsp_index`, `type ... already exists`) instead of counting the object as made, and two inserts of one key at once on MySQL end one as `SqlDeadlockError` instead of `insertIfAbsent` reading again; scheduler-records retries both itself (its design 6.1.5).
- [entity-712][mid] Run `recordStoreSuite` of `@leyyo/entity-records` and the feature store suites on it (webhook-records, lock-records, caller-idempotency-records, scheduler) against SQL Server and Oracle on `my-mssql` and `my-oracle` (found 2026-12-02 by leyyo-site: today they run only on memory, PostgreSQL, MySQL, MongoDB and Couchbase; SQL Server and Oracle are checked only through their statements). Cosmos DB, Firestore and DynamoDB wait for an account; then drop the "not yet run" note of the webhook-records README.
- [entity-713][low] Add `entityContext.isolationValues()` to `@leyyo/entity`, the isolation values of the current call (never the identity), and drop the three ~20-line copies of that capture in flow-entity, flow-saga and delayed-entity (`entityJobIsolation`), found 2026-12-02 by common-1594.
- [entity-681][hot] Build the system record layer (the user, 2026-12-02, on Claude's proposal): `@leyyo/entity-records` in entity-mono, a thin API over `EntityStore` and its adapters (postgres, mysql, mssql, oracle, clickhouse, mongodb, couchbase, cosmos, dynamodb, firestore) without the entity's meanings (no cache, events, outbox, history, trash, isolation): typed record collections with indexes and a TTL; insert-if-absent, update/remove by revision (CAS), get, query by indexed fields, claim the due records atomically (`FOR UPDATE SKIP LOCKED` where native, a CAS fallback), expire, and the store's clock (`now()`), the last three as store capabilities each adapter gives natively or by fallback. Users, one by one: caller-idempotency (server-40) first, then delayed, file chunked and the entity outbox, each dropping its own SQL/document drivers; newsql and widecolumn then come by adding an adapter once. Names (the user, 2026-12-02): every system table and collection starts with a prefix, `leyyo_` by default and configurable (a config key such as `LEYYO_TABLE_PREFIX`); a feature gives its short name (`jobs`, `deliveries`) and the layer writes `leyyo_delayed_jobs`; about 22 feature tables today lack it (delayed, chunked uploads, flow and saga, the outbox, sessions), each renamed by a one-time migration when it moves onto the layer; the drivers' marker tables already use `leyyo_`.
- [entity-654][low] Fill `UnitDimension` (`@leyyo/entity-types`, a placeholder since 2026-11-30, the user): a decorator like `@Exchange` that stores a quantity in every unit of its kind (`{ unit, quantity, values }`, no day of rates: units convert at fixed factors), with the unit lists and their factors (weight, length, volume, ...).
- [entity-628][low] Say a required field is required in the 422 of an insert: a missing required `Integer` field is reported as "Expected leyyo.core.Integer | undefined at $.bikes" (the insert input is checked as a partial type), and the `| undefined` misleads; report the field's own type, or a missing-field error (found by leyyo-site, 2026-11-27).

- [entity-604][low] Read lookups with only the lookup fields: `Repo.lookups` (`workspaces/base/src/repo.ts` near 2606) reads them through `_getMany`, so the SQL store selects the whole `d."value"` although `lookupSelect()` (near 1165) exists and the store can cut records in SQL (found by leyyo-site, 2026-11-26).
- [entity-605][low] Fix the JSDoc of `select` (`workspaces/base/src/repo.ts` near 199): it says views need whole records, but views on picked records work (the site's portions-pairs-fields example) (found by leyyo-site, 2026-11-26).
- [entity-648][low] Decide the edge side of entity-mono's loops and stores (2026-11-28:
  `connectionScope` and `EntityLoop.tick` on `scheduledRounds` are built): under
  `isolateBackgroundWorkHost`, should started loops (outbox relay, trash purge) still run their own
  loop (waits due at `runDue`) or only through `tick`; should `tick` be required on `EntityLoop`;
  which entity adapters run `request` (with sql-22) and whether `EntityStoreHost` opens a
  request-scoped store per request (with sql-23).

### Later

- [entity-6][low] Run **Cosmos DB partitions per isolation** on an account (built offline on 2026-11-13:
  `.isolationKeys(true)` and `cosmosEntityPartitions.partitioner`, design 6.1): the repository
  tests of `workspaces/base` on `DOCUMENT_COSMOS_ENDPOINT` with both on, and a way to move the
  documents of an existing store to the keys that start with the isolation.
- [entity-12][nth] Add **storage per tenant**: a collection or scope per isolation value.
- [entity-24][low] Build a **trash component** under entity (a workspace of its own; decided
  2026-11-16) and give it the search tombstones and the order of search writes:
  - Tombstones: `searchIndexHook` writes `{index}_tombstone` on every removal and never cleans
    it; purge those older than the longest redelivery window, on their own age (not the trash
    retention), also for entities without a trash.
  - Order of writes: two processes writing the same record at once can still land out of order
    in search (`docs/search.md` section 4); `@leyyo/search` has no conditional write, so this
    needs external versioning per engine (OpenSearch/Elasticsearch `version_type=external`) or a
    lock per record.

### Lifecycle hooks and notifications (user, 2026-11-15)

- [entity-23][low] Add **lifecycle hooks** of a record, like Laravel's model events and observers:
  `beforeInsert`, `afterInsert`, `beforeUpdate`, `afterUpdate`, `beforeTrash`, `afterTrash`,
  `beforeRecover`, `afterRecover`, `beforeRemove`, `afterRemove`, on the entity class or in an
  observer class.
  - A `before*` hook runs inside the write (in its transaction where the store has one): it may
    change the record or refuse the write with an error.
  - An `after*` hook runs after the write is committed, so it never sees a record that was rolled
    back; one that must not be lost goes through the outbox, like the record events.
  - **Notifications** are built on the `after*` hooks: a notification class (`OrderShipped`) sent
    to its recipients on the channels each one chooses (mail of leyyo/email-mono, SMS of
    leyyo/sms-mono, websocket, a database inbox), as Laravel's `notify()`.

### From the notes (user, 2026-11-17)

- [entity-26][low] Cache "not found" in the **lookup cache** (`base/src/relations.ts` near 204 and 295;
  g:cas.1.1, the user, 2026-11-17); it skips it on purpose today.

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [entity-29][low] `docs/design.md` section 9 reads trashed records through `repo.trashed(trashId)`, which
  `base/src/repo.ts` does not have; it also still lists the `restrict` and `detach` cascades, left
  out by section 4.3.3 (`OnDeleteItems` is `keep`, `mark`, `cascade`).
- [entity-30][low] `docs/design.md` section 11.1 lists `filter`, `count`, `set` and `unset` as `Repo`
  methods; the code has `list`, `setInternal`, and `unset` as an option of `update`.
- [entity-31][low] `docs/design.md` section 15 calls route subsets a later phase; they were built on
  2026-11-12 (`{ routes }`, `{ except }`). Its examples still write `@Field('text')`.

### From the card check against NestJS 12.5 (user, 2026-11-20)

### From the NestJS comparison (user, 2026-11-22)

- [entity-36][low] Let a list skip its count and page by cursor: every list runs `find` and `count` in
  parallel (`workspaces/base/src/repo.ts` near 913), costly on large tables; add an option that
  answers `more` instead of `total` (`pag.3.2`), and keyset pagination over the sort fields.

### Open standards (user, 2026-11-22)

- [entity-37][low] Take **JSON Merge Patch** (RFC 7396, `application/merge-patch+json`) and **JSON Patch**
  (RFC 6902, `application/json-patch+json`) on the PATCH routes of the entity controllers: `null`
  clears a field, each operation passes the field rules (`@CanUpdate`, `@CanClear`) and the
  record's checks, and the OpenAPI documents name both media types.
- [entity-38][low] Load `@leyyo/entity/testing` in a plain Node process: it imports vitest at load
  through its suite; a separate `/testing/suite` entry or a lazy import (found by the site session,
  2026-11-22; broker has the same).

### Edge readiness (user, 2026-11-22)

- [entity-79][low] Set the edge defaults: a short time to live of the local cache with the shared cache authoritative, as the hub cannot reach every isolate (`entity-cache-clear.ts`) (`docs/edge.md`, "After 1.0").

### From impala IAM (user, 2026-11-25)

- [entity-551][low] Publish an entity store on SQLite (`@leyyo/entity-sqlite`) for tutorials and small services; the rentals tutorial of the site uses plain `@leyyo/sql-sqlite` with migrations for lack of it.
- [entity-633][low] Plan an index for a nested ref path that is `@Filterable`
  (`brand.country.id`), as `entity.schema` does for a relation (`brand.id`) (leyyo-site,
  /tutorial-entities/, 2026-11-27)
- [entity-634][low] Create the PostgreSQL schema named in `.schema('velo_fleet')` in `entity.schema`
  when it is missing (leyyo-site, /tutorial-entities/, 2026-11-27)

### Security review (common-221, part 2, 2026-12-02)

See `common-mono/docs/security-review-2026-11.md`. The binding of an encrypted field to its record id found there is protect-5.

- [entity-715][low] Finish the purposes of protected values built from parts (the record side is done, 2026-12-02: `entity` > `record` > FQN > field in `workspaces/base/src/encrypted-fields.ts`, old payloads read through a fallback): (1) the history value still has the one text `entity.history.<FQN>.<field>`, which the readers of the events build themselves (documented in the README of `@leyyo/entity` and on the site, used in history-mono's `workspaces/service/test/app.test.ts`); change it to a chain (`entity` > `history` > FQN > field) together with them, with a versioned read; (2) take the fallback read of `entity.<FQN>.<field>` out of `open` once no record holds such a payload: it needs a job that writes every record with `@Encrypted` fields again (any write seals with the chain), and until then the payload of the record of an entity `history.X` and the history value of `X` can still be swapped by someone who may write the store; (3) a reader of history values builds `<name>#sha256=<hex>` for an isolation value whose `<name>=<value>` passes 256 characters, as the writer does since entity-716.
- [entity-730][low] Answer a store's own limit on a regular expression as a client error: an expression of the linear subset (entity-718) against a very long text ends in MongoDB with `match limit exceeded` (`DocumentStoreError`) and in MySQL with `Timeout exceeded in regular expression match` (`SqlDatabaseError`), a 500 (seen 2026-12-02 with `/^a*a?a?a?a?b$/` against 200 000 characters); map both to `InvalidFilterError` in `list` and `report`. MSSQL, Oracle, Cosmos DB and Couchbase not run with it.
- [entity-731][low] Search of a caller with hidden fields (entity-719, `EntityIdSearch.hidden`): (1) `searchIndexHook` searches the fields one by one (`{index}_fields`), so a text whose words stand in two visible fields finds nothing; an engine that can limit a query to fields would keep them together; (2) a hook of the application or a server behind a transport that ignores `hidden` still answers by hidden texts, and the repository cannot see it: let an answerer say that it narrows (a flag on the hook, a field of the answer) and refuse the `query` otherwise; (3) the texts by field are written only while a security package is installed, so installing one later needs `repo.reindex()` per entity: say so at start (a developer warning) or write them always.

## file

The flows of files over HTTP: a new monorepo, leyyo/file-mono (the user, 2026-11-26). It builds on `@leyyo/server` (the routes) and `@leyyo/bucket` (where a file ends), and holds the upload rules and the probe too: `@leyyo/bucket-upload` and `@leyyo/bucket-probe` moved here as `@leyyo/file-upload` and `@leyyo/file-probe` (the user, 2026-11-26). bucket-mono keeps the storages only.

- [file-1][mid] Run the chunk limit of MariaDB (16 MiB − 64 KiB, `max_allowed_packet`) for
  `@leyyo/file-chunked-sql` once a MariaDB container is at hand; the leyyo catalog has none.
- [file-2][low] Move the temp-folder storage of uploads (server-375) to share its code with file-1 if both need it, one copy.

## flow

The flows of leyyo/flow-mono (2026-11-25): `@leyyo/flow-fsm`, `@leyyo/flow-saga` (moved from
leyyo/saga-mono), `@leyyo/flow-entity` and the planned flow engine; see its `docs/design.md`.

- [flow-216][low] Let `move()` of the entity machines (`workspaces/entity/src/entity-machines.ts` near 80) return `Stored<D>` like the repository methods (entity 2.0.44), so callers need no cast (found by leyyo-site, 2026-11-26).

Nothing is open (2026-11-26).

## graphdb

- [graphdb-1][acc] **Neptune on a real cluster** (postponed by the user, 2026-11-07):
  `@leyyo/graphdb-neptune` is tested only against a fake server; run `graphSuite` with
  `GRAPHDB_NEPTUNE_URL` (and `GRAPHDB_NEPTUNE_REGION` for IAM) once a cluster is at hand. With it, check the records (the records tests of `graphSuite`, 2026-11-20): that Neptune takes the openCypher of `getRecord` / `setRecordIf` (`OPTIONAL MATCH … WHERE e IS NULL CREATE`, `count` after `DELETE`) and that concurrent writers are serialized or fail with `ConcurrentModificationException`; the fake server answers one request at a time and cannot show a race.
- [graphdb-3][acc] **Neptune Gremlin with IAM**: `@leyyo/graphdb-gremlin` connects to Neptune without IAM
  today; a signer of the WebSocket handshake (SigV4 headers, refreshed on reconnect) would add it,
  in `@leyyo/graphdb-neptune` on top of the Gremlin driver.
- [graphdb-4][nth] **Neptune over Bolt**: openCypher over Bolt with a SigV4 auth token, if HTTPS is ever
  too slow; it would make the Neptune driver depend on `@leyyo/graphdb-neo4j`.
- [graphdb-5][low] **Dgraph writes in `execute`**: an upsert block run and committed by `execute`; today
  mutations go through `native` (`design.md` section 11). Then `transaction` with `newTxn()`.
- [graphdb-6][low] **Streams**: large answers as a stream (Neo4j `session.run` as a stream, ArangoDB
  batches, Gremlin `client.stream`).
- [graphdb-7][nth] **More databases**: JanusGraph and Cosmos DB need nothing of their own (Gremlin);
  TigerGraph, NebulaGraph or FalkorDB as drivers of their own when a project needs them.
- [graphdb-8][nth] **An entity layer for graphs** (the user, 2026-11-11): a model of nodes and edges with
  their properties, like `@leyyo/entity` for documents (or an ORM), that a project writes to once
  and every graph driver runs (Memgraph, Neo4j, Neptune, Gremlin, ArangoDB, Dgraph), compiling the
  queries per driver. Until then a project that queries a graph picks one query language (the
  openCypher family) and its graph drivers are fixed; with it, the others become options.
  - Its commands, named like the repository of `@leyyo/entity` (`get` throws, `find` returns
    `undefined`): nodes `insertNode`, `upsertNode`, `getNode` / `findNode`, `updateNode` (set and
    unset properties), `removeNode` (with its edges), `listNodes(label, where, { limit, offset })`;
    edges `link`, `upsertLink`, `unlink`, `hasLink`, `linksOf(node, { type, direction })`,
    `listLinks(type, where, { limit, offset })`; walks `reachable(from, { types, direction,
maxDepth, where })`, `hasPath(from, to, { types, maxDepth })`, `ancestors` / `descendants`,
    `wouldCycle(from, type, to)`; `match(pattern)` (hops with a type, a direction, a repeat range
    and an edge filter, returning chosen node and edge fields); `count`, `batch(ops)` in one
    transaction, and `run(query)` as the escape hatch.
  - Edge properties are filterable in every walk (an owner, an expiry), since products scope
    their graphs by them.

### From the notes (user, 2026-11-17)

- [graphdb-9][low] dgraph parses an answer with `JSON.parse` unguarded (`dgraph/src/dgraph.ts` near 135); a
  non-JSON 2xx becomes a native `SyntaxError` (defect catalog D5).

### Edge readiness (user, 2026-11-22)

- [graphdb-22][low] Add a dgraph driver over HTTP (`dgraph-js-http`) for edge (`docs/edge.md`, "After 1.0").

## graphql

The decisions are in `docs/design.md`; this file lists what is still to build or to decide.

### Later

- [graphql-2][low] Write the Angular client: the GraphQL client over `HttpClient`, with the enum
  translation link. Postponed 2026-11-06; on 2026-11-22 the user kept it waiting: leyyo has no
  Angular project yet (no library, no application), so the client has no package to live in (the
  org's Angular library would hold it with the interceptors and the translation layer) and no
  application to use it. Write it with the first leyyo Angular application (e.g. `portal-ng` of
  the products) or the org's Angular library, whichever comes first.

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [graphql-5][low] `docs/design.md` mentions `@defer` / `@stream` only in the gateway-bulk note (they work
  over HTTP `multipart/mixed` and WebSocket), does not list `@GraphqlSubscription`, and shows
  `EntityResolver(Bike)` without `@GraphqlResolver(Bike)`.

### From the NestJS comparison (user, 2026-11-22)

- [graphql-7][low] Add a cost analysis per field (weights, list sizes from `first` / `limit`) next to the
  depth and field-count limits (`workspaces/base/src/graphql-engine.ts` near 636), and persisted
  queries.
- [graphql-9][low] Add an error filter hook, as the HTTP server has, and keep the items of an
  `isShown` 5xx in the answer (they are dropped today) (found by the site session, 2026-11-22).

## grpc

### Later

- [grpc-9][low] Add the gRPC port to the Kubernetes yaml and the gateway (the devops topic).
- [grpc-12][np] Fill `peer` of `GRPC_CALL` with Connect (its handler context does not give the
  client's address).

### From the notes (user, 2026-11-17)

- [grpc-16][low] Make the Connect test `grpc-t95` (`duration.test.ts`) stable under load; it fails on
  timing (NestJS findings, 2026-11-14).
- [grpc-17][low] `_paramsOf` (`base/src/wire/status.ts` near 268) parses a remote `ErrorInfo` with
  `JSON.parse` unguarded; a bad one gives a native `SyntaxError` (audit 3, 1.7).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [grpc-18][low] `docs/design.md` says "Plaintext only"; TLS and mutual TLS exist (`tls` in `.grpc(...)`
  and the client options, checked by `grpcTlsTool`). It also leaves out the code-first contracts
  (`@GrpcApi`, `@Rpc`, `ProtoNumbers`), health and reflection, `GrpcMethodOptions.each` and
  `grpcMetrics`.

### Services defined once (user, 2026-11-19)

- [grpc-20][low] Let `GrpcClient` take a service of `@RemoteService` (`@leyyo/util-remote`, decided
  2026-11-19 with http-14): its address, its token sent as `authorization` metadata, its
  time limit, retry and circuit (one circuit per service, named after its FQN, shared with the
  HTTP clients), and its `remote` name. The definition has only an HTTP `baseUrl` yet: add the
  gRPC target to it.
- [grpc-21][low] Add an error filter hook, as the HTTP server has, and send the `time` and
  `services` of an error answer, which gRPC drops today (found by the site session, 2026-11-22).

## history

The open work of leyyo/history-mono; the decisions are in `design.md`.

### Later (design section 6)

- [history-1][low] Show **protected values** in clear to callers with a permission, through a key ring of
  `@leyyo/protect` (the purpose `entity.history.<FQN>.<field>` and one nested purpose per
  isolation value); until then they are answered as the payloads they came as.
- [history-2][low] Put **permissions on the routes** with `@leyyo/security`, once the service runs behind
  the gateway; today `HistoryApi` is open.
- [history-3][low] Add a **retention purge** (`HISTORY_RETENTION_DAYS`) as a scheduled job of
  `@leyyo/scheduler`: the only delete of the table, by `at`.
- [history-4][low] Take **the entities from the hub** instead of `HISTORY_ENTITIES`, subscribing to the
  topics of an entity when it appears.

## http

### Later

- [http-8][low] Bring the hooks of the old `@leyyo/client` (`@OnHttpRequest`, `@OnHttpSuccess`,
  `@OnHttpError`) as middleware of the `http-client` context.
- [http-10][low] Let `HttpClient` carry requests that graphdb-mono's ArcadeDB and Neptune drivers need
  (2026-11-16), so `graphHttp` moves from the `http-client` provider onto `HttpClient`: a request
  signer or an own `Authorization` scheme (Neptune signs with SigV4; htp.5.2 reserves the header
  and only `Bearer` and `Basic` are written), and a raw-reply mode that returns an error status
  with its body instead of an `HttpError` (the drivers map the database's own answer; htp.6.2,
  htp.6.4).

### From the notes (user, 2026-11-17)

- [http-11][low] got relies on `body.once('error', reject)` (`got/src/got.ts` near 131); give it a
  permanent listener as superagent has (audit 3, 1.11).

### Edge readiness (user, 2026-11-22)

- [http-37][low] Move `nodeBodyOf` out of the client base into a helper the axios, got, superagent and undici providers import, so the base and `http-fetch` carry no `node:stream` (`workspaces/base/src/provider.ts` near 394) (`docs/edge.md`, "After 1.0").

### Security review (common-221, part 2, 2026-12-02)

See `common-mono/docs/security-review-2026-11.md`.

## i18n

- [i18n-2][low] Add plural texts: a text that takes a `count` and has one form per plural category of
  the language (`one`, `other`, and `few`, `many`, `two`, `zero` where the language has them),
  chosen with `Intl.PluralRules` ("1 order" / "3 orders"; Turkish needs one form, Arabic six).
  Asked on 2026-11-13 while writing the helpers of leyyo/template-mono.
  - The catalogs, `texts.find` of `@leyyo/common-i18n` and the `t` helper of `@leyyo/template`
    (`TemplateHelpers`) take it together; the export format of the catalogs carries the forms.

### From the notes (user, 2026-11-17)

- [i18n-3][low] `void listening.then((l) => l?.stop())` in `client/src/text-hub.ts` near 303 has no
  `.catch` (audit 3, 1.10).

## legacy

### Later

- [legacy-1][nth] **SMTP** (sending mail) is not a legacy system; it belongs to a mail repo of its own if
  needed.
- [legacy-2][acc] **Real servers**: LDAP has run on lldap only (modify refused, a duplicate add answered
  with code 1), not on OpenLDAP or Active Directory, and StartTLS never on a server; IMAP's
  STARTTLS and XOAUTH2 not on a server; FTP's implicit FTPS not on a server; SOAP only on its
  in-process server.
- [legacy-3][low] IMAP's own **`NET_CODES`** (`imap/src/imap.ts`) gives way to `network-errors.ts` of
  `@leyyo/core` (audit of 2026-11-15, section 7).

#### From the notes (user, 2026-11-17)

- [legacy-4][low] ssh: a timed-out exec keeps running on the server (`ssh/src/ssh.ts` near 578 closes the
  channel, sends no `signal('KILL')`); export a quoting helper (`_quote` is private, near 496);
  `base/src/host.ts` near 34 opens with `Promise.all`, so a failed start can leave connects running
  (audit 3, 3.3, 4.3, 1.8).

#### Flaky tests (user, 2026-11-20)

- [legacy-6][low] Make sftp test `legacy-t139` (a write on a server that went silent times out) stable: it
  fails about 1 run in 3 (2 of 5 on 2026-11-20) at `workspaces/sftp/test/sftp.test.ts` near 375,
  where the write's rejection is not a `LegacyTimeoutError`; the `timeoutMs: 300` and
  `keepaliveIntervalMs: 100` race with `dead.freeze()`. Find what it rejects with instead.

## llm

- [llm-1][acc] **Suites against the real providers**: not run yet for OpenAI, Qwen, Anthropic, Google,
  Mistral and Bedrock, nor for the new Azure OpenAI driver (no keys on the developer machine). Run
  them with the `LLM_{DRIVER}_*` keys of `CONTRIBUTING.md` and fix what the providers answer
  differently.
- [llm-6][low] **`@leyyo/llm-computer`**: a workspace that drives a computer for the computer calls of
  `@leyyo/llm-openai` (`openaiComputer`): runs their actions and takes the screenshots (e.g. with
  Playwright for the `browser` environment), and gives `run` a handler for them.

- [llm-9][nth] **More drivers**: DeepSeek, Groq, xAI and Together run through `@leyyo/llm-openai` with
  a `baseUrl` today; own packages if their differences grow. Cohere, Vertex AI's Anthropic models.
- [llm-287][low] Make `[llm-t225]` (mistral, a server that stalls after its headers times out)
  stable: it failed once in `leyyo publish` with someOf and passed on retry (found by leyyo-site,
  2026-11-28).

### From the notes (user, 2026-11-17)

- [llm-12][low] `base/src/host.ts` near 34 opens with `Promise.all`, so a failed start can leave
  connects running (audit 3, 1.8).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [llm-13][low] `workspaces.md` writes `baseURL`; the config field is `baseUrl`.

### From the SDK list (user, 2026-11-18)

- [llm-15][low] Add **rerank** as a capability (`hasRerank`, `rerank(query, documents)`) with Cohere,
  Voyage and Jina, and Voyage's embeddings; named presets for the OpenAI-compatible servers of llm-9
  (`baseUrl` and defaults by name: Groq, Together, OpenRouter, DeepSeek, xAI).

### From the NestJS comparison (user, 2026-11-22)

- [llm-16][low] Serve tools as an MCP server (Model Context Protocol): handlers marked as tools, their
  input schema from the DTO, on the same pipeline and security, as @rekog/mcp-nest does for Nest.

### Open standards (user, 2026-11-22)

- [llm-17][low] Speak the **Agent2Agent (A2A)** protocol after the MCP server of llm-16: an agent card
  from the service's handlers, tasks on the same pipeline and security, and a client to call
  other agents.

## lock

A new monorepo, leyyo/lock-mono (the user, 2026-12-02): one lease and fence for every repo that holds a claim (review 2 finding family 5.1).

- [lock-2][mid] Move the hand-written leases onto `@leyyo/lock` once it ships: delayed-mono (claims, fixed 19-01), webhook-mono (sender), flow-mono (run leases, flow-228), scheduler-mono (runs), migrate-mono (its own `lease.ts`), entity-mono (the outbox relay's claim: `claimedBy`, `claimedUntil`, `leaseMs`) and file-mono (a chunked upload's completion claim, `claimed_until_ms`); one fence and one clock rule instead of seven copies. Not candidates: provider-native leases (SQS visibility in broker-mono aws) and a store's own atomic write (`SET NX` in the Redis drivers of search, vector and timeseries).

## log

### Edge readiness (user, 2026-11-22)

- [log-6][low] Add a `ConsoleWriter` provider for runtimes without `process.stdout` (`docs/edge.md`, "After 1.0").

## migrate

- [migrate-1][low] Register `$testReset` of `createStepBooks` with `testResets` of `@leyyo/core`, as
  the pools do, so the steps of one test app go with `app.stop()` and a later app may define the
  same version (`leyyo.migrate.duplicate-version` today) (found by the site session).

### Edge readiness (user, 2026-11-22)

## mqtt

- [mqtt-1][acc] **AWS IoT against an account**: `@leyyo/mqtt-aws` runs the shared suite against
  Mosquitto (`MQTT_AWS_AUTH=none`); X.509, SigV4 and custom authorizers are tested only by their
  types until an account is at hand. A refused subscription of aws-crt is untested too (Mosquitto
  grants every filter).
- [mqtt-2][acc] **Azure** (`@leyyo/mqtt-azure`, when needed): Event Grid's MQTT broker works with the
  MQTT.js driver already; the IoT Hub device SDK (`azure-iot-device-mqtt`) fits devices, not
  services, so it waits for a need.
- [mqtt-3][low] **Broker over WebSocket**: Aedes listens on TCP only; WebSocket (for browsers and
  devices behind proxies) through `ws`, on a port of its own or on the `http-server`.
- [mqtt-4][np] **Broker on MQTT 5**: Aedes speaks MQTT 3.1 and 3.1.1 only; when it supports MQTT 5, the
  in-process tests cover the headers too.
- [mqtt-5][low] **Broker clustering**: Aedes keeps its subscriptions and retained messages in memory;
  several pods need `aedes-persistence-redis` and `mqemitter-redis`, on `@leyyo/cache-redis`.
- [mqtt-6][nth] **A connection inside the broker**: services in the same process as the broker connect
  over TCP today; a driver on the broker's own `publish` / `subscribe` would skip the socket.
- [mqtt-8][low] **Instances by token**: `@MqttSubscriber({ mqtt })` and `@MqttPublisher({ mqtt })` take
  a name; a DI token and the instance are the other forms of `prv.6.3`.

## newsql

- [newsql-106][low] After `@leyyo/sql` with `SqlDuplicateError.fields` is published (sql-282): set `fields: 'reported'` (CockroachDB, YugabyteDB) or `'declared'` (TiDB, Spanner) in each `sqlSuite` dialect and pass `uniques` to `.uniques(...)`, so sql-t283 runs instead of being skipped; optionally read the table of a Spanner clash ("in table X").

- [newsql-1][nth] **More drivers**: OceanBase (MySQL protocol, like TiDB), SingleStore (MySQL protocol),
  YDB (its own SDK) and Aurora DSQL (PostgreSQL protocol, IAM tokens as passwords), when a use
  needs them.
- [newsql-3][nth] **YugabyteDB smart driver**: `@yugabytedb/pg`, which spreads the connections over the
  nodes; one host per connection today.
- [newsql-4][low] **Spanner**: the PostgreSQL dialect (`$1` parameters), the emulator without the
  environment variable (`emulatorHost` in `.sql(...)`), partitioned DML, mutations and stale
  reads; until then through `native`.
- [newsql-5][acc] **Real clusters**: the suites ran only against local containers (CockroachDB,
  YugabyteDB, TiDB) and the Spanner emulator; run them on real clusters, the migrations (`migrateCheck`)
  included: CockroachDB's advisory lock across nodes, Spanner's lease row and schema changes on a
  real instance.

### From the notes (user, 2026-11-17)

- [newsql-7][low] cockroachdb maps `40003` to a plain `SqlUnavailableError`
  (`cockroachdb/src/cockroachdb.ts` near 29); mark it ambiguous, so a caller that retries a 503 does
  not write twice (audit 3, L5).

## nvl

The NestJS comparison repository leyyo-dev/nest-vs-leyyo-mono (private until leyyo is on npm).

- [nvl-76][mid] Rewrite the results of nvl-9 and nvl-68 like for like, with percentages (the user, 2026-11-27, through the vs-nestjs session: "elma ile elmayı karşılaştırıp değerleri de yüzdelik vermek lazım"; level left empty): add a leyyo eager row to nvl-68's area app (the 20 areas imported at start, no units), so areas have an eager-vs-eager line as jobs do (361 vs 391 ms); headline tables lazy vs lazy (leyyo units vs `LazyModuleLoader`) and eager vs eager, never leyyo lazy against Nest eager; every difference as (Nest − leyyo) / Nest next to the raw values with the spread, "equal" inside overlapping ranges. Check the vs-nestjs session's figures from today's data (nvl-9 lazy: modules −57%, heap −11%, first 200 16%, first area call equal; nvl-68 lazy: modules −56%, heap −9%, first 200 11%, all called equal, after a week modules −23%, heap −3%; jobs lazy: modules −54%, heap −14%, first 200 14%; jobs eager: modules −26%, heap −7%, first 200 8%). The same shape for every later nvl item, nvl-75 first. Results go to leyyo-site and the vs-nestjs session.
- [nvl-75][mid] Measure the first minute as a serverless function lives it (the user, 2026-11-27, through the vs-nestjs session: "yada ilk 1 dk, çünkü serverless'te önemli olan o"; level left empty; extends nvl-68's curve and nvl-14's cold start). The 20-area app of nvl-68, rows leyyo units, Nest eager, Nest `LazyModuleLoader`. The waking request: spawn to the answer of the first request, with a light (rentals), a heavy (billing/stripe) and the heaviest (admin/exceljs) first request. The first 60 s of nvl-68's per-minute traffic at 1, 10, 30 and 60 s: total time answering, p50/p99 per request, modules, heap and RSS. On a function-shaped machine too (one vCPU, 512 MB and 1024 MB, a container limit is fine), built as plain `node dist` and bundled into one file with esbuild; Lambda's own init and snapshotting are not measured unless a real Lambda can run. What each side writes to be bundled. Keep the raw JSON output this time. Results go to leyyo-site and the vs-nestjs session.
- [nvl-6][mid] A fourth round of scenarios for the advantages only asserted today (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`): duplicate framework copies (`packageGuard` against two `@nestjs/core`); translated validation messages; the raw body next to the parsed JSON for a webhook signature; config validation reporting every error at once, and config apart from `process.env` in tests; the size of a test's setup (override one provider); `forRoot`/`forRootAsync` against the provider chain; an `APP_GUARD` in a feature module turning global; WS and SSE listener cleanup; a remote error revived as its class across services (Nest: a plain `HttpException` or axios error). Nest as its docs say, real processes, every disproved claim reported. Overlaps nvl-35 (two services, one using the other's SDK).
- [nvl-7][mid] Turn on the CI of the scenarios (the schedule and push triggers commented out in `.github/workflows/scenarios.yml`) once the leyyo packages are on a registry GitHub Actions can reach (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`).
- [nvl-8][mid] Run the scenarios again after the fixes ship and update the README table (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`): server-370 → samples-t19, graphql-210 → nvl-t3 and t4, broker-8 → the Kafka rows, server-375 → a new upload scenario against multer `diskStorage`.
- [nvl-13][mid] Measure rules (parametric bases): the same CRUD-ish behaviour for 3 entities through `extends Crud({...})` / `rules(A(), B())`; Nest rows: hand-written mixins, and `@nestjsx/crud` (unmaintained, say so). Measure the code per entity and whether validation, output and errors stay the same across the three. (requested 2026-11-27 through the vs-nestjs session; named by the user; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-14][mid] Measure cold start: process start to the first answer for the same app at about 50 and 200 routes, eager on both sides, unbundled and bundled, plus the heap after start; apart from nvl-9 (lazy) and common-78 (throughput). (requested 2026-11-27 through the vs-nestjs session; named by the user; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session. Overlaps nvl-75 (the first minute of a serverless function).
- [nvl-15][mid] Measure the HTTP API contract: one `@HttpApi` contract giving the server and the typed `@Remote` client; Nest rows: a controller plus a hand-written client (`HttpService`/axios), and nestia. Measure the code and how many places change when a route or DTO changes. (requested 2026-11-27 through the vs-nestjs session; named by the user; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-16][mid] Measure context without passing `req` (ASL): the correlation id, the caller and the language from an HTTP request through a service, an outgoing HTTP call and a Kafka publish to the consumer's log; Nest rows: `req` by hand, `REQUEST` scope (instances per request, latency cost), and nestjs-cls. (requested 2026-11-27 through the vs-nestjs session; named by the user; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session. Overlaps nvl-31, which follows only the correlation id across every hop.
- [nvl-17][mid] Measure decorator utilities: all classes with decorator X, methods of category Y, a decorator where it doesn't belong, two conflicting decorators, an alias that narrows; Nest: `DiscoveryService` + `Reflector` + `applyDecorators`. Measure the code and which mistakes each side catches at start versus never. (requested 2026-11-27 through the vs-nestjs session; named by the user; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-18][mid] Measure server and client staying in sync: the server renames a field, makes one required, adds an error class; does the client fail at compile time, at start or only at runtime, and is a server error revived as its class (leyyo) or a plain HttpException/axios error (Nest)? (requested 2026-11-27 through the vs-nestjs session; named by the user; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session. Overlaps nvl-35 (two services, one using the other's SDK).
- [nvl-19][mid] Measure generics: `Page<T>` with `items: T[]` and `pagination` for two item types; is every item validated, the output whitelisted, the OpenAPI schema right without hand work? Nest rows: a mixin factory (`PaginatedDto(ItemDto)`, `@ApiExtraModels` + `getSchemaPath` + `allOf`), and typia/nestia. (requested 2026-11-27 through the vs-nestjs session; named by the user; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-20][mid] Measure interfaces as DTOs: `interface CreateBike { email: Email; ... }` validated as is; Nest rows: a class with class-validator decorators, and typia (faster today; say so). (requested 2026-11-27 through the vs-nestjs session; proposed by the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-21][mid] Measure PII: a `@Pii` field in a log line, in an error's params and in a cause chain three levels deep; Nest row: pino `redact` paths. Measure what leaks where. (requested 2026-11-27 through the vs-nestjs session; proposed by the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-22][mid] Measure multi-tenancy: a handler that forgets the tenant filter and a cache key without the tenant; does tenant A's data reach tenant B? Nest rows: a hand-written filter, and a Prisma extension or MikroORM filter. (requested 2026-11-27 through the vs-nestjs session; proposed by the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-23][mid] Measure a unique conflict after sql-282 ships: a duplicate email on insert; leyyo answers 409 with `{ field }`; what does Nest's default (TypeORM or Prisma) answer, a 500 or the driver's message on the wire? (requested 2026-11-27 through the vs-nestjs session; proposed by the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-24][mid] Measure a rate limit across transports: the same limit on HTTP, GraphQL, WebSocket and gRPC; Nest row: `@nestjs/throttler` with the custom guards its docs ask for on GraphQL/WS. Measure the code and whether all four are limited. (requested 2026-11-27 through the vs-nestjs session; proposed by the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-25][mid] Measure many start-time mistakes at once: three config errors, one missing provider and one decorator conflict in one app; how many does each side report in one start, and how clear is each message? (requested 2026-11-27 through the vs-nestjs session; proposed by the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Nest as its docs tell a normal team, the common community package as its own row; real processes, built output; count what each side writes (files, lines); report what was not measured and every row where Nest is equal or ahead. Results and code excerpts go to leyyo-site and the vs-nestjs session. Overlaps nvl-37, which rates each single message.
- [nvl-26][mid] Measure two classes with the same name in the API documents (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27): two `Address` DTOs, billing (`taxId`) and shipping (`floor`), both in routes and in broker events of one app. OpenAPI: how many `Address` schemas come out and does each route point to the right one (Nest: `@nestjs/swagger`, by class name, does one silently overwrite the other; leyyo: `contractNames` by FQN, a true clash refused with `leyyo.core.contract.name-clash`). AsyncAPI the same (Nest: `nestjs-asyncapi`; leyyo: `@leyyo/doc-asyncapi`). A generated client (the same tool, e.g. openapi-generator, for both): two distinct types or one merged or wrong type? Report the exact output on each side; if Nest's current version handles the clash, say so. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-27][mid] Measure turning some logging off while running, through a hook: a fake hook sets `velo.billing` to `warn` and `velo.reports` to `silent`; check that only those loggers change, on every pod (two processes), the others keep their levels, and the change is audited and can be reverted. Nest row: `Logger` levels are global and set at start; is there a per-logger runtime path without custom code? (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Simulate it with a fake hook server or sender in the test, no real config or text server. Where Nest cannot do it, the row says plainly that Nest has no such feature, and states what it would take (the community package if one exists, or roughly how much hand-written code), without building it. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-28][mid] Measure changing texts while running (i18n OTA), through a hook: a fake hook pushes a new text for an error key and a validation message; the next answer, in the caller's language, uses it without a restart, and the change is validated first (a missing placeholder is refused). Nest row: nestjs-i18n, which only watches local files. (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Simulate it with a fake hook server or sender in the test, no real config or text server. Where Nest cannot do it, the row says plainly that Nest has no such feature, and states what it would take (the community package if one exists, or roughly how much hand-written code), without building it. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-29][mid] Measure changing config while running, through a hook: a fake hook pushes a new value (a limit); `@OnConfigChange` runs, an invalid value or a handler that fails or times out rolls back, each pod reports its result, a `@Sealed` key is refused. Nest row: `ConfigService` is read once at start. (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Simulate it with a fake hook server or sender in the test, no real config or text server. Where Nest cannot do it, the row says plainly that Nest has no such feature, and states what it would take (the community package if one exists, or roughly how much hand-written code), without building it. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-30][mid] Measure secrets read from `process.env`: the same secret (a DB password, an API key) in both apps; after start, is it still in `process.env`; does a config dump, a startup log, an error's params or a validation error print it; is it masked in a report? Nest row: `ConfigService` on `process.env` as documented; leyyo row: `@Secret` (masked, removed from the environment). (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Simulate it with a fake hook server or sender in the test, no real config or text server. Where Nest cannot do it, the row says plainly that Nest has no such feature, and states what it would take (the community package if one exists, or roughly how much hand-written code), without building it. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-31][mid] Measure the correlation id's round trip (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27; wider than nvl-16, which covers the whole ASL context, this follows only the correlation id across every hop and two services): services A and B on each side; `Correlation-Id: X` enters A; follow X through A's handler log, an HTTP call to B and B's logs, a gRPC call to B, a Kafka event published by B and its consumer in A, a queue job, a WebSocket message, a GraphQL resolver and a scheduled job triggered by the call; it comes back in the response header and in an error body. Also: no incoming id (one is made and echoed), a malformed id (replaced, not passed on), a very long id (refused or cut). Report present / missing / changed per hop and side. Nest rows: as documented (hand-written middleware plus passing it on), and nestjs-cls with the usual interceptors; count the code each side needs for the same coverage; where Nest can't do a hop without custom code, the row says so. Results and code excerpts go to leyyo-site and the vs-nestjs session.
- [nvl-32][mid] Measure log fields in Kibana (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27): the same requests on both sides (a success, a 422, a 500 with a cause, a Kafka consumer, a cron run) shipped to Elasticsearch on the catalog's containers. Leyyo: `@leyyo/log-ecs` with its index template; Nest: `ConsoleLogger` json as documented, and nestjs-pino with ecs-pino-format. Measure which fields arrive as filterable keywords with the same names on every hop (correlation id, route, status, error class, logger name, user, service, trace and span ids), whether PII is masked, whether one error is logged once with its cause chain, and how many filters find one request's lines across two services. Kibana screenshots of both sides for the site. Results go to leyyo-site and the vs-nestjs session.
- [nvl-33][mid] Measure Prometheus metrics out of the box (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27): both apps run the same mix (HTTP routes, a Kafka consumer, a queue job, a DB connection, a cache, a cron) and are scraped. Measure which metric families fill with no developer code, their names and labels (`nam.10`: base units, no unbounded labels), the series count, and what the developer writes for the rest. Nest rows: as documented (no built-in metrics), `@willsoto/nestjs-prometheus`, and `@nestjs/observe` if it exists for 12.x (say so if it fills metrics); leyyo: the built-in metrics behind the token-protected `/metrics`. Results go to leyyo-site and the vs-nestjs session.
- [nvl-34][mid] Measure large uploads, 500 MB and 1 GB (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Rows: Nest `FileInterceptor` with multer's default memory storage; Nest with multer `diskStorage`; Nest with `@tus/server`; leyyo plain multipart with `uploadStorage` temp or `{ spillBytes }` (server-375, shipped in server 2.0.41); leyyo chunked over tus (`@leyyo/file-chunked`, `file-chunked-sql`). Per row and size: peak RSS and heap, total time, success; the same in a container limited to 512 MB (OOM-killed?); a size limit below the file size (refused early, while streaming, or after all was received); a connection cut at 60 % (resume and from where, chunked rows only; partial or temp files cleaned up); three uploads at once (peak memory, others slowed or failed); `.exe` bytes sent as `image/png` (caught? say whether leyyo's magic-byte check of server-41 was built at the run). A not-measured list; name the rows where Nest is equal (diskStorage may match leyyo's temp storage). Results go to leyyo-site and the vs-nestjs session.
- [nvl-35][mid] Measure two microservices, one using the other's SDK (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27; overlaps nvl-18 and nvl-6's remote error revived as its class, told from the client developer's seat): `orders` calls `inventory` through the SDK package `inventory` publishes (contract, DTOs, error classes such as `OutOfStockError` with `{ sku, available }`). Rows: leyyo (the contract package, a `@Remote` client from the `@HttpApi` the controller implements, errors shared by FQN); Nest as documented (a shared library plus a hand-written `HttpService`/axios client); nestia's generated SDK. Measure: when `inventory` renames a route, makes a field required or adds an error, does `orders` fail at compile time, at start or at runtime, and how many places do the SDK author and the caller change; does `e instanceof OutOfStockError` hold in `orders` with its params and status, also from a third service behind `inventory` (C → B → A); is the message in the caller's language; does a 5xx hide its details on the wire but keep the cause in `inventory`'s log; what each side writes (files, lines). If nestia or the shared library gets `instanceof` or compile-time breaks, say so. Results go to leyyo-site and the vs-nestjs session.
- [nvl-36][mid] Measure circular dependencies (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27; among the most common Nest complaints; leyyo has only unit tests today, common-t436, t427, t428, t440). The same services on both sides, per case: (1) two services that use each other (`OrdersService` ↔ `PaymentsService`) in two files; (2) a three-service ring; (3) a file-level ESM import cycle where a class is still `undefined` when the other file's decorators run (Nest's "can't resolve dependencies … at index [0]"); (4) a cycle only on Nest's module level (`OrdersModule` ↔ `PaymentsModule`), and what the same split looks like in leyyo; (5) a cycle through eager resolution (Nest constructor injection without `forwardRef`, leyyo `inject()` at construction, which must refuse it with the chain "A → B → A"); (6) a cycle between async factories. Report whether it starts, the error as shown and when (compile, start, first request), what the developer adds (`forwardRef` on both sides, `ModuleRef`, moved imports; leyyo `lazyRef` only where the ES module order needs it), the lines changed, and whether a later rename or move breaks it again. If Nest 12 handles a case well (a clear hint), say so. Results go to leyyo-site and the vs-nestjs session.
- [nvl-37][mid] Measure what a developer sees after a mistake (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27; overlaps nvl-25, which counts many mistakes in one start; this one rates each single message). Ten everyday mistakes on both sides: a provider not registered or imported, a decorator on the wrong target, two conflicting decorators, a DTO field with no type, a route declared twice, an env key missing or malformed, a secret left in a log call, a handler returning an undeclared field, a circular output, a second copy of the framework in node_modules. Per mistake: when it surfaces (compile, start, first request, never); the message as shown; whether it says where (file, class, member), why, how to fix it, and a stable searchable key (leyyo's `leyyo.core.…` keys with `hint`/`fix`, the site's /developer-errors/); whether the client sees internals (a plain 500) while the log has the key and the cause; and on a developer machine whether it is also written to `.TODO.md` (the tdo rule; say whether leyyo implements it). Nest row: its default messages, with the "Potential solutions" of DI errors; where Nest's message is as good, say so. Results go to leyyo-site and the vs-nestjs session. Also merged from the everyday list: the message quality of common mistakes.
- [nvl-38][mid] Measure a new CRUD endpoint from zero (`Bike`): DTO, validation, controller, service, repository, OpenAPI, test, client; count the files, lines and generate commands. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-39][mid] Measure adding a field to an entity (`Bike.color`): how many places change (DTO, entity, migration, OpenAPI, client type, front-end type), which fail to compile when forgotten and which stay silent. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-40][mid] Measure renaming a field (`price` → `priceCents`): the places touched and what breaks in the client. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-41][mid] Measure a list endpoint with paging, filters and sort: are only the allowed fields and operators accepted, and is the OpenAPI right? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-42][mid] Measure protecting a route by role and reaching the current user inside a service without passing `req`. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-43][mid] Measure calling another service's API with types and catching its error by class. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-44][mid] Measure translating an error message to Turkish and validation messages in the caller's language. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-45][mid] Measure reading a typed config value with a default and adding a secret. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-46][mid] Measure a job every night at 02:00 that runs once across pods. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-47][mid] Measure an e-mail after sign-up with a template, the language, a queue and retries. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-48][mid] Measure a unit test of a service with three dependencies: the lines to mock them. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-49][mid] Measure an e2e test of a protected route: making a token and giving it a role. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-50][mid] Measure a 500 in production: can one log line lead to the cause (the cause chain, the correlation id, the handler name, PII masking)? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-51][mid] Measure zero to the first endpoint: `npm create leyyo` against `nest new`, steps and minutes to the first 200. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-52][mid] Measure save to running: the watch loop, including the cost of `leyyo gen`. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-53][mid] Measure the IDE experience: from a route to its service, from a DTO to its uses; is a misplaced decorator a compile error? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-54][mid] Measure soft delete and restore. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-55][mid] Measure "who changed this record, and when?" (history). (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-56][mid] Measure a migration after a schema change. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-57][mid] Measure the database down at start: does the app come up (DEGRADED), what does readiness say, does it recover by itself? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-58][mid] Measure a downstream service that hangs for 30 s: timeouts, retries with jitter, the circuit breaker, requests piling up and memory. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-59][mid] Measure the client leaving mid-request: is the handler's DB or HTTP work aborted (AbortSignal)? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-60][mid] Measure a slow client (slowloris): how long connections stay open and how many choke the server. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-61][mid] Measure mass assignment and per-caller write rights: `role: "admin"` sent in an update where `role` is a DTO field (Nest: whitelist lets it through; leyyo: `fieldGuard.authorizeWrite`). (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-62][mid] Measure a lost update: two concurrent updates of one record; is one silently lost or is the answer a 409 (revision)? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-63][mid] Measure input DoS: an array of 1 million items, JSON 10 thousand levels deep, an object with 100 thousand keys; CPU, memory and the answer. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-64][mid] Measure idempotency: the same POST twice (a double charge) with `Idempotency-Key`; first check whether leyyo has it everywhere or only in payment. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-65][mid] Measure SSE backpressure: a slow reader; does the server's memory grow? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-66][mid] Measure a soak test: one hour of steady load; does the RSS grow? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-67][mid] Measure the honest cost: build and type-check time, `leyyo gen` + tsc against `nest build`, for the same app. (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
- [nvl-27 nvl-28 nvl-29 nvl-30 ][] Measure turning some logging off while running, through a hook: a fake hook sets `velo.billing` to `warn` and `velo.reports` to `silent`; check that only those loggers change, on every pod (two processes), the others keep their levels, and the change is audited and can be reverted. Nest row: `Logger` levels are global and set at start; is there a per-logger runtime path without custom code? (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Simulate it with a fake hook server or sender in the test, no real config or text server. Where Nest cannot do it, the row says plainly that Nest has no such feature, and states what it would take (the community package if one exists, or roughly how much hand-written code), without building it. Results and code excerpts go to leyyo-site and the vs-nestjs session.

## orm

The order and the decisions are in leyyo/common-mono's `docs/orm-adapters.md` (2026-11-08).

### `@leyyo/orm-mikroorm`

- [orm-1][low] **SQL Server metrics** (its pool is MikroORM's own) and **Oracle** (MikroORM's Oracle
  connection sets the session schema itself).

### `@leyyo/orm-drizzle`

- [orm-2][np] **SQL Server and Oracle** when Drizzle has drivers for them.

### From the NestJS comparison (user, 2026-11-22)

- [orm-4][low] Join TypeORM, Prisma and Drizzle to `@Transactional` of leyyo/sql-mono: none of their
  packages reads `sqlTransactionScope`, so a method marked `@Transactional` does not cover their
  writes (@nestjs-cls/transactional has adapters for all three).
- [orm-5][low] Refuse field types that are no type names of the platform: `@Field('text')` and
  `@Field('integer')` are accepted without a word, read as `unknown` and mapped to JSON by every
  adapter (`@Field('integer') @PrimaryKey({ generated: 'increment' })` fails on SQLite); fix the 16
  READMEs that write them (found by the site session).
- [orm-6][low] Bootstrap the adapter hosts (e.g. `OrmTypeormHost`) after the search engine (`after:
[SearchHost]`, or `SqlHost` when sharing), so `.search()` does not make its index before the
  engine is open (`SearchUnavailableError ... (ensure-index)` at start; the tests hide it by
  connecting the engine first) (found by the site session).

### Edge readiness (user, 2026-11-22)

- [orm-15][low] Support the edge adapters of Drizzle (neon-http, d1, libsql) and Prisma's driver adapters (`docs/edge.md`, "After 1.0").

## payment

### Future providers (2026-11-21)

- [payment-2][np] Add the Turkish banks' virtual POS (Garanti BBVA Sanal POS, İş Bankası Sanal POS, Yapı
  Kredi Posnet) only if a model without card data on the server appears: their 3-D Secure models
  post the card number, the expiry and the CVC from the merchant, which decision 4 rules out (PCI
  DSS beyond SAQ A). Their cards are taken through Craftgate and PayTR meanwhile.
- [payment-4][low] Add an Alipay+ (Antom) driver: its requests carry `client-id`, `request-time` and
  `signature: algorithm=RSA256, keyVersion=…, signature=…` (SHA256withRSA of
  `<METHOD> <URI>\n<client-id>.<request-time>.<body>` with the merchant's private key), headers of
  their own that `HttpClient` can send; answers and notifications are checked with Antom's public
  key. Needs an Antom merchant account. Alipay is also a method of Stripe and Adyen.
- [payment-6][low] Add drivers for the other providers of `workspaces.md` as they are asked for: the global
  ones (Worldpay, Authorize.Net, 2Checkout / Verifone, CyberSource, Airwallex, Payoneer,
  FastSpring, Lemon Squeezy, Skrill, NETELLER), the Turkish ones (Sipay, Param, Moka, Hepsipay),
  North America, Europe (Klarna, Viva Wallet, Nexi, Worldline, Trustly, ...), Asia Pacific (Cashfree,
  Paytm, PhonePe, Xendit, ...), Latin America (PagSeguro, dLocal, EBANX, ...) and the Middle East and
  Africa (PayTabs, Tap, Paymob, Flutterwave, Paystack, ...); each checked against decisions 4 and 11
  first.

### The base (2026-11-21)

- [payment-8][low] Add the URL (or the query) of a notification to `PaymentNotification`, so
  `@leyyo/payment-mercadopago` checks the `data.id` of the query that Mercado Pago signs, not the
  one of the body.
- [payment-9][low] Let a payment of an asynchronous modification have no amount (or a `PaymentModification`
  answer), so `@leyyo/payment-adyen` gets `cancel` (`/cancels`, `/reversals`) and a full refund
  through `/reversals`.

### Later phases (2026-11-21)

- [payment-12][low] Add subscriptions and billing (the scope of Laravel Cashier): Stripe Billing, Paddle
  Billing, Mollie subscriptions, and the billing services Chargebee, Recurly, Zuora, Maxio,
  Lago, Orb and Polar (plans, trials, coupons, invoices, dunning), as an area of its own.
- [payment-13][low] Add payouts (Stripe payouts, PayPal Payouts, Adyen transfers, Razorpay X).
- [payment-14][low] Add marketplaces and split payments (Stripe Connect, Adyen for Platforms, PayPal
  partner payments, Mangopay, Craftgate and iyzico sub-merchants).
- [payment-15][low] Add disputes and chargebacks: their notification events in `PaymentEvent`, and reading
  and answering a dispute.
- [payment-16][low] Add saved cards and customers (Stripe customers and PaymentMethods, PayPal vault,
  Braintree vault, Craftgate card storage `POST /payment/v1/cards`, Mollie mandates), then `create`
  for PayPal with `vault_id`.

### Drivers (2026-11-21)

- [payment-17][low] `@leyyo/payment-adyen`: allow a manual capture on hosted sessions once Adyen's docs
  confirm it (refused now).
- [payment-18][low] `@leyyo/payment-checkoutcom`: check Checkout.com's digits of every currency against ISO
  4217 (ISO is assumed now), its error codes `payment_not_found` and `idempotency_key_reused`, and
  the refund's `reason` and `metadata`.
- [payment-19][low] `@leyyo/payment-square`: a partial capture through `UpdatePayment` before `complete`,
  and the metadata of the order of a payment link (up to 10 entries).
- [payment-21][low] `@leyyo/payment-mollie`: send `lines` from the items (Klarna, in3, Billie, Riverty,
  vouchers need them), and drop the classic webhook path once Mollie opens next-gen events of
  payments to every account.
- [payment-22][low] `@leyyo/payment-braintree`: `verify` of `bt_signature` / `bt_payload` (HMAC-SHA1 keyed
  by SHA-1 of the private key, base64 XML that needs a parser), mapping `transaction_settled`,
  `transaction_settlement_declined` and `transaction_disbursed`; and one connection for several
  merchant accounts (a map from the currency to `merchantAccountId`).
- [payment-23][low] `@leyyo/payment-razorpay`: Orders with a `client` action for `checkout.js`, and its S2S
  payment APIs if they open without Razorpay's approval; check three-decimal currencies (KWD, BHD,
  OMR) on a test account.
- [payment-24][low] `@leyyo/payment-mercadopago`: the identification types of each country for
  `nationalId`, and its newer Orders API (`/v1/orders`).
- [payment-25][low] `@leyyo/payment-paddle`: catalog prices and Paddle customers (`ctm_`), and a pinned
  `Paddle-Version`.
- [payment-26][low] `@leyyo/payment-craftgate`: check on a sandbox account what its login-only docs hide
  (the statuses of errors, the unit of `eventTimestamp`, `payloadId` of each event, `returnBackUrl`,
  the unit of `ttl`, the page language, cancel through the refund API, a partial `paidPrice` on
  post-auth), then map `expiresAt` to `ttl` and `locale`; partial refunds of payments with several
  transactions; 3-D Secure on `create` (`3ds-init`, `3ds-complete` and its callback hash).
- [payment-27][low] `@leyyo/payment-paytr`: show pending and failed payments in `get` once PayTR documents
  them (they read as not found now), its bank-transfer iFrame, and check on a test store whether a
  reused `merchant_oid` is refused and the texts of its errors.

### Accounts (2026-11-21)

- [payment-28][acc] Run the live tests on sandbox and test accounts (`PAYMENT_{DRIVER}_*`, each README) and
  check what the fakes could only guess: Adyen's `/sessions` answer and its code of an idempotency
  conflict, Square's status of a decline, PayPal's issue names and the event
  `PAYMENT.CAPTURE.DECLINED`, Mollie's answer of a released authorization, Braintree's decline
  codes (2000 to 3000) and a reused `apiRequestKey`, Razorpay's answers of an unknown id and its
  `refund.*` and `payment_link.*` payloads, Mercado Pago's error body and `expiration_date_to`,
  Paddle's error statuses and digits of each currency, PayTR's `returns` and its `TL`; iyzico's
  signature of an answer with a missing field (signed as empty text now), its HTTP status of each
  error and the result of an unpaid form; Amazon Pay's sandbox; WeChat Pay's error codes and the
  H5 `redirect_url` (API v3 has no sandbox: a merchant id is needed); a Checkout.com key of the
  previous platform (`sk_test_<uuid>`, sent without `Bearer`).

### Drivers (2026-11-22)

- [payment-29][low] `@leyyo/payment-amazonpay`: add `verify` for Amazon Pay's notifications (IPN), which
  come through Amazon SNS: the signature of the SNS message checked with the certificate of its
  `SigningCertURL` (a host allow-list of `sns.<region>.amazonaws.com`, the certificate cached),
  the subscription confirmation answered, then the charge or the refund read with `get`.
- [payment-30][low] `@leyyo/payment-iyzico`: refund a basket of several items (iyzico's refund v1 per item,
  by its `paymentTransactionId`), refused now with `reason: several-items`.

## playbook

### hook (`workspaces/hook`)

- [playbook-1][low] **Modules of later areas**: entity (the search documents of leyyo/entity-mono, which
  `deliver` and must not be lost) and i18n, each a module of its own on `hookChannels`. Left for
  the end of the leyyo work (the user, 2026-11-13).
- [playbook-3][low] **Persistence**: everything is in memory and one process serves everything. A real
  server keeps the registry and the channels in a store and shares the shared-poll cursors between
  its replicas.
- [playbook-4][low] **Kafka**: the broker side supports NATS and RabbitMQ; Kafka (`@leyyo/broker-kafka`)
  needs its native module, left out for now.

### With the modules of later areas, at the end of the leyyo work (user, 2026-11-20)

Same phase as playbook-1; no level yet (the user: "same phase as playbook, not now").

- [playbook-8][low] Add routes that queue the maintenance commands `http.maintenance-on` and
  `http.maintenance-off` (an operator credential, signed like the others); the channels are only
  reserved so far (`src/maintenance/maintenance-module.ts`).
- [playbook-9][low] Sign with a key per area on the server (`HUB_ERRORS_SIGNING_KEY`, `HUB_LOGGER_SIGNING_KEY`,
  ...) like the services can verify per area; the server signs everything with `HUB_SIGNING_KEY`.

### From the notes (user, 2026-11-17)

- [playbook-5][low] Load **`@leyyo/app-otel`** in the playbook services (y:inf; deep audit, group 10).

### Moved from common (2026-11-22)

- [playbook-10][low] Document and refactor the example applications of leyyo/playbook-mono (user,
  2026-11-20: all of it in this phase). With it, the acknowledgement of `shared` polls on its hook
  server (`docs/hooks.md` section 3; the transport side is in `@leyyo/http` 2.0.16): leases per
  group, `POST /leyyo/hooks/{channel}/ack`, `HOOK_ACK_LEASE_MS` (30 s), `HOOK_MAX_DELIVERIES` (5).
  It was built and tested on 2026-11-20 and kept out of the repository; the diff is in
  `playbook-mono/_backup/hook-ack-2026-11-20.patch` (`git apply` it, then update `@leyyo/http`). (Was common-136.)
  - Make `leyyo gen -w hook` write every type: it leaves 10 open (`leyyo.cli.gen.open`), as
    `PageQuery`, `HttpRequest` and `HookPollResponse` have no FQN in their packages and the `void` of
    `HooksController.send` has no type expression (2026-11-24).

## protect

### Keys

- [protect-1][low] Add master keys in a KMS: AWS KMS, Google Cloud KMS, Azure Key Vault and Vault Transit
  wrap and unwrap the data keys instead of `PROTECT_MASTER_KEYS` (the user, 2026-11-18), one driver
  package each (`@leyyo/protect-aws`, ...), chosen per application; the stored keys keep their
  format with the KMS key in `masterId`. See `design.md` section 8.
- [protect-2][low] Tell the other pods of a new or revoked key through a broker (`keyRing.onChange` to
  publish, a broadcast consumer that calls `keyRing.refresh()`), so a revocation reaches every pod
  at once instead of within `refreshMs`.
- [protect-3][low] Authenticate the revocation in the store (a MAC of `revokedAt` by the master key), so
  someone who may write the store cannot lift a revocation.
- [protect-4][nth] Purge keys that are expired and revoked for a set time (`keyRing.purge(before)`),
  with a report of what it would delete first.

### Users

- [protect-5][low] Bind an `@Encrypted` field of leyyo/entity-mono to its record id too (a nested purpose),
  so a payload cannot be moved between two records of the same tenant; needs a migration of the
  stored values.
- [protect-6][low] Encrypt the stored values of a field that becomes `@Encrypted` (a bulk job like
  `upgradeStored` of `@leyyo/entity`); until then such records fail to read.
- [protect-7][nth] One-time tokens: a payload that is refused after its first use (a record of used ids
  until their end).

### From the NestJS comparison, part 2 (user, 2026-11-22)

- [protect-45][low] Let encrypted fields be searched: a blind index (an HMAC of the value under a key of the ring) next to an `@Encrypted` field that is marked searchable, with leyyo/entity-mono.
- [protect-47][low] Add `@leyyo/protect-sql`: a key store on a SQL pool with its own host ordered after the pool and its migrations and before `ProtectionHost`, as `@leyyo/protect-entity` does for entity stores; today the application writes that host itself (README "A store of your own", 2026-11-25).

### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`. The unauthenticated revocation flag found there is protect-3.

- [protect-50][low] Stop protecting with an expired default key after a grace period: `_default` falls back to the expired candidates (`key-ring.ts` near 377–382) and warns once per key (near 253–263), so while refreshes keep failing new payloads go under a key past its lifetime with no end. Throw `ProtectionKeyNotFoundError` once the default key is expired by more than a set time (`renewBeforeMs`), and warn periodically.
- [protect-51][low] Read the stored keys of `EntityKeyStore.list` in a fixed order: it pages by offset without a sort (`workspaces/entity/src/entity-key-store.ts` near 50–58), so with more than 100 keys a store without a stable default order may skip a key (its payloads then fail as an unknown key) and `_insert`'s `max + 1` may miss the highest id. Pass `orderBy: [{ name: 'id', direction: 'asc' }]` or page by `id`.
- [protect-52][low] Refuse texts with lone surrogates (`!text.isWellFormed()`) in `checkPurpose`, `sign` and `verify` (`protector.ts` near 94, 149, 166, `crypto.ts` near 291): `Buffer.from(x, 'utf8')` turns `"\uD800"`, `"\uDFFF"` and `"�"` into the same bytes, so a signature of one verifies for the others and two purposes that differ only there share keys.
- [protect-58][low] Refuse to start, or at least create no key, when the newest active key does not unwrap while older ones do: the check of protect-49 is only "no key unwraps" (`workspaces/base/src/key-ring.ts` near 313–331), so with a stale master list in a rotation `_need` answers `'now'` and `refresh` makes a new key (near 156–175 and 407–416), and the payloads of the skipped key fail as unknown (checked 2026-12-02).

## pubsub

- [pubsub-186][low] Add push delivery to pubsub-mono as broker-mono has it since 2026-11-28
  (`docs/edge.md` E10; broker's `listeners.useMode('push')`, `listeners.deliver`, `DeliveryOutcome`,
  `RetryMode`; queue's `workers.deliver`), following the shared messaging rules; mqtt has no push
  model.

### From the notes (user, 2026-11-17)

- [pubsub-2][low] NATS reconnect loop (`nats/src/nats.ts` near 183): when `open()` is reached by another
  path (the core probe) while the loop waits, the loop sees `isConnected` and exits without
  subscribing the listeners again (deep audit).

## queue

### From the notes (user, 2026-11-17)

- [queue-8][low] bullmq throws a bare `BaseError` (`bullmq/src/bullmq.ts` near 406); give it a class
  (g:err.1.2).

## rule

### Named properties and scopes

- [rule-1][low] Add, once leyyo/core has them: a pipe's mode chosen at use, as `dir` was
  (`@Trim({ mode: 'response' })`), if needed; nested scopes (items of items).

### Validators on zod

- [rule-2][low] Add more of zod's formats (CIDR, MAC, ISO durations, JWT, ...) when a use needs them.

### Formats on the validator library

- [rule-3][low] Add the formats left out: `Folder` (own path code, no library), `Utf8` (buffers),
  `LocaleDate` (free date formats), until a use needs them.
- [rule-4][low] Add a Turkish citizen number (TCKN) validator: it is not in the validator library;
  with format-based PII types later.

### Texts

- [rule-5][low] Add the texts in other languages.

### Open

- [rule-6][low] Handle the pipes that are not idempotent. `Multiply` and `Divide`: leyyo/core runs
  every pipe of a field once per `parseInput`, so they are safe on plain fields; a DTO inside a
  union may be visited for more than one member, so keep them off fields of such DTOs. No
  `idempotent` flag for now.
  - `Escape` and `Unescape` of `@leyyo/rule-format` are not idempotent either, like `Multiply`.
  - `Substring` and `Extract` may change their own result again (`Substring({ start: 1 })`).

### Precognition (user, 2026-11-15)

- [rule-8][low] Run the validators and the pipes of an input without running its handler, like
  Laravel's Precognition: a front end asks for one field or the whole input while the user fills a
  form and gets the same errors the real call would give.
  - The call is the handler's own route with a header (`Precognition: true`, and
    `Precognition-Validate-Only` for the fields); the server answers 204 or the validation
    errors and never reaches the handler (leyyo/server-mono).
  - Checks of the `request` stage (authentication, authorization) still run.

### Format types (user, 2026-11-15)

- [rule-10][low] Add the new format types and their validators (split from rule-9, user, 2026-11-17), in
  this order:
  - `DotParts` (kebab-case parts joined by `.`) and the named formats on it, each with its own FQN:
    `KafkaTopic` (two parts, never `.dlq`), `ConsumerGroup` (two parts), `I18nKey` (three or more);
    `RedisKey` (parts joined by `:`, three or more, the last one free); `MetricName`
    (`Cased<'snake'>` and `_total` for counters); `Fqn` with its own validator.
  - the basics (`Natural`, `Decimal<{ scale }>`, `Percent`, `Money` in minor units); safety
    (`SafePath`: relative, no `..`; `FileName`; `Password<{ minLength, classes }>`; `Otp`); time
    (`TimeZone`, `IsoDuration`, `YearMonth`, `UnixTimestamp`, `CronExpression`); identifiers
    (`Ulid`, `Cuid2`, `NanoId`, `Slug`, `Urn`, `Fqn`);
  - Everything of one country lives in one package of that country, its types, validators and
    pipes together (user, 2026-11-17): `workspaces/tr` is `@leyyo/rule-tr` (`Tckn`, `Vkn` with their
    check digits, `MersisNo`, their canonical pipes; personal data), FQNs `leyyo.rule.tr.*`; its
    types also in the dependency-free subpath `@leyyo/rule-tr/types` for `-types` packages and
    Angular. Another country is another workspace (`rule-de`, ...). Formats shared by countries
    stay generic with a country option (`PostalCode<{ country }>`, `VatNumber`, `PhoneNumber`,
    `Iban<{ countries }>`).
  - then as needed: commerce (`Gtin` / `Ean13` / `Upc`, `Isbn`, `Isin`, `Lei`, `VatNumber`,
    `PostalCode<{ country }>`, `CardExpiry`; no CVV), network (`IpCidr`, `Hostname`, `Jwt`,
    `Base64`, `Base64Url`, `JsonText`, `HttpHeaderName`), i18n (`LanguageCode`, `Subdivision`).

### Standard Schema (user, 2026-11-18)

- [rule-14][low] Add a rule that takes any **Standard Schema** value (`~standard.validate`: Valibot,
  ArkType, TypeBox, zod) and runs it in the field pipeline like `@leyyo/rule-zod`: its issues
  become items of the one `ValidationError` with their paths, and the JSON Schema comes from the
  library when it gives one. The API is not decided; `@leyyo/rule-zod` stays for zod's texts and
  its one copy.

### From the validator inventory (user, 2026-11-20)

- [rule-16][low] Give `IsTrimmed` a text per side (`validator/src/string.ts` near 225,
  `validator/src/assets/i18n/en.json` near 33): with its default side `'both'` it says "Must have no
  white space at the both".

### From the validator page (user, 2026-11-20)

- [rule-18][low] Add validators that compare two fields of one object (`confirm` equals `password`,
  `endedAt` after `startedAt`, `max` at least `min`): none exists today (`compare.ts` compares with
  constants; the key rules `RequiresAny` / `BanKeys*` look only at which keys are present), so a
  project writes its own `defineValidator` with `targets: ['field', 'class']`. With their tags in
  `@leyyo/rule-types` for the interface form, their JSON Schema part, and a card on the site's
  validator page (card 60 says leyyo has none).

### Open standards (user, 2026-11-22)

- [rule-19][low] Expose Leyyo's DTOs and rules as **Standard Schema** (`~standard.validate` and the types
  of input and output), the outward side of rule-14: form libraries and typed clients that take a
  Standard Schema then run the same rules as the server, with the issues' paths and texts of the
  one `ValidationError`.

## scanner

### Later (user, 2026-11-26)

- [scanner-106][acc] Run the suites of `@leyyo/scanner-aws` and `@leyyo/scanner-azure` against the real
  services: a bucket protected by GuardDuty Malware Protection for S3 with tagging on, and a storage
  account with Defender for Storage malware scanning (index tags and an Event Grid topic). Today
  they run on MinIO and Azurite with the tag written by the test, and the events only from the
  samples of the docs; check the object key encoding of the EventBridge event (`objectKey`) and the
  exact CloudEvents form of Defender's event there (`SCANNER_AWS_*` without `_ENDPOINT`,
  `SCANNER_AZURE_*`, `dsr.7.1`).

## scheduler

Postponed on 2026-11-06 while designing (see `design.md`).

- [scheduler-272][low] Cover the isolated job paths without a test (found by leyyo-site,
  2026-11-28): a dry run, a cancel aborting the worker, the termination after one heartbeat,
  `LEYYO_LAZY=off` running an isolated job on the main thread, and
  `leyyo.scheduler.isolated-error-lost`.

### Later

- [scheduler-10][low] **Hooks: `request` of a transport** (2026-11-08, `design.md` sections 7 and 8): the
  commands come only through `consume`; `request` is not used (no command needs an answer back
  yet).

### From the notes (user, 2026-11-17)

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [scheduler-16][low] `docs/design.md` still says "draft ... no code yet"; every package is built.

### From the NestJS comparison (user, 2026-11-22)

- [scheduler-17][low] Pass a fencing token (the lease's revision) to the job, so a job that writes elsewhere
  can refuse a stale run: the lease is a time lease (`updated_at < now - staleMs`,
  `workspaces/sql/src/sql-store.ts` near 304), and a long pause can still let two runs overlap.

## search

- [search-1][acc] Run the **Algolia suite**: not run yet; no account here. Run it with
  `SEARCH_ALGOLIA_APP_ID` and `SEARCH_ALGOLIA_API_KEY`.
- [search-2][acc] Run the **Azure AI Search suite**: not run yet; no service here and no emulator. Run it
  with `SEARCH_AZURE_ENDPOINT` and `SEARCH_AZURE_API_KEY`.

### From the notes (user, 2026-11-17)

- [search-12][low] manticore parses a 2xx answer with `JSON.parse` unguarded (`manticore/src/manticore.ts`
  near 541) (audit 3, L6; defect catalog D5).
- [search-13][acc] Test `search-t258` fails on a real Atlas cluster, also at HEAD; fix it and rerun the suite
  on the account (deep audit).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [search-14][low] `docs/design.md` is out of date: it says seven drivers (16 exist); facets, highlights,
  synonyms, analyzers and ranking out of scope (they exist); conditions joined only with AND (`or` /
  `and` groups exist); out-of-range paging a `DeveloperError` (it is corrected; user mistakes are
  `SearchRequestError`, 422); skipping the write wait to do (`isWaiting`, `batchSize` exist);
  metrics out of scope (`search_operations_total` exists).
- [search-15][low] End a `snippetWords` cut outside a tag of the text: a cut inside `</b>` leaves
  `&lt;/b` without its `&gt;` (`base/src/highlighter.ts`; safe, as it is escaped, but a broken
  token) (found by the site session).

### Edge readiness (user, 2026-11-22)

- [search-28][low] Add OpenSearch and Elasticsearch over a fetch transport, and Typesense, for edge (`docs/edge.md`, "After 1.0").

## security

- [security-217][low] Register the gates of a `@GateHandler` class in a unit loaded after the start:
  registration runs only at start, so a late `@Gate` naming it fails the load with
  `leyyo.security.gate.unknown` (fail closed since 2026-11-28, not a feature).

### From the notes (user, 2026-11-17)

- [security-3][low] Make **`@LoadPermissions` and `@LoadSubject` enrichers**: they are checks
  (`defineCheck`, `workspaces/base/src/security.ts`) but write the context
  (`~/.claude/notes/leyyo-iam.md`, "Open" 2), with the result applied by a replaceable `setApply`
  (the user, 2026-11-17). Done with security-4 (2026-11-22): `loadPermissions` of the security
  provider answers a result (`{ permissions, roles, groups, ... }`) that the decorator writes.
- [security-5][low] **Passport** for federated sign-in (strategies by name) and a **claims mapper per
  identity provider** (Keycloak `realm_access` / `resource_access`, Auth0 `permissions` into roles,
  permissions and groups for IAM); layers 3 and 4 of the call-security design
  (`~/.claude/notes/leyyo-iam.md`).
- [security-6][low] **`@ApiKey` per route**: where the key is read
  (`{ in: 'header' | 'query' | 'cookie', name }`), and the same option feeds the OpenAPI security
  scheme of doc-mono, so it is never passed by hand (`~/.claude/notes/leyyo-iam.md`, the user,
  2026-11-17).
- [security-7][low] **`basic` only over TLS**: refuse a Basic request that did not come over TLS, judged by
  the trusted `Forwarded` / `X-Forwarded-Proto` of core (TLS ends at the ingress); on a developer
  machine only a warning (the user, 2026-11-17).
- [security-8][nth] An **`mtls` scheme** (client certificates), when a partner needs it without a service
  mesh; service-to-service trust stays with the mesh and the tokens (the user, 2026-11-17).

### From the NestJS comparison (user, 2026-11-22)

- [security-177][low] Add a `@leyyo/security/testing` entry with a test security provider (a fixed
  subject, permissions and claims per call), so applications and leyyo packages test secured routes
  without a JWT (security-4 cycle, 2026-11-22).
- [security-185][low] Let record rules (`@Authorize` with `@Policy`) work on interface DTOs: today they need a record class, so a project with DTOs as interfaces (types.json) writes the rule as SQL by hand (leyyo-site `/tutorial-security/`, 2026-11-25).
- [security-186][low] Let field rules (`@CanView`, `@DenyView`) reach interface DTOs: a tag of `@leyyo/rule-types` or a rule of `defineShape`, so a field is hidden from a caller who may not see it (leyyo-site `/tutorial-security/`, 2026-11-25).

### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`.

- [security-200][low] Answer 401, not 503, for a token whose `alg` does not fit the key: with `SECURITY_JWT_SECRET` and `SECURITY_JWT_ALGORITHMS` holding an asymmetric algorithm (`RS256;HS256`), a token with `alg: RS256` makes jose throw a `TypeError`, which `!(e instanceof errors.JOSEError)` maps to `ServiceUnavailableError` (`workspaces/jwt/src/jwt-security-provider.ts` near 189–200 and 404–411; jose 6.2.17, proved 2026-11-27); clients retry a 503 and alerts fire. Refuse algorithms that do not fit the key type in `_checkTrust` (`ConfigValueError`), and map any other non-JOSE error of `jwtVerify` to `TokenInvalidError` (`RemoteKeySet` already wraps its fetch failures as `KeySetUnavailableError`).
- [security-201][low] Require `https:` for `SECURITY_JWT_JWKS_URL` outside a local run, or behind an explicit opt-in (`jwt-security-provider.ts` near 375 checks only `URL.canParse`): over plain HTTP someone on the path to the identity provider serves their own key and signs any token.
- [security-202][low] Keep `jwksUrl`, `kid` and `status` of `KeySetUnavailableError` out of the public params (`workspaces/jwt/src/remote-key-set.ts` near 103–212): `toPublicJSON` of core sends params to the client, so a 503 tells the internal identity provider's host, path and query and echoes the `kid`; move them to `$sensitive` and leave `reason` public.
- [security-203][low] Find the policy of a record by its prototype, `Object.getPrototypeOf(record)?.constructor`, not `record.constructor` (`workspaces/base/src/policy.ts` near 324): a record with an own data key `constructor` (a plain row, or an instance filled with `Object.assign` from stored data) makes `policyOf` throw a `DeveloperError`, and in `list: 'filter'` mode one such record fails the whole list for everyone (whether a store can hand such a record is not checked).
- [security-204][low] Look names up only among own keys: `gates.ts` near 172 (`this._provided()[name]`, names from grants) and the `boundaries` object of `record-markers.ts` near 74–89, indexed in `record-access.ts` near 260 by model names of the IAM `RecordSubject`, reach `Object.prototype` members for names such as `constructor`; IAM data is set by admins, and the gate fails closed, but a model `constructor` gives a condition whose path is a function. Use `Object.hasOwn`, `Object.create(null)` or a `Map`.
- [security-205][low] Check the field rules of new elements of a `Set<Dto>` field on writes: `Set` is classified as a list (`workspaces/base/src/field-access.ts` near 158–167) but `entriesOf` reads only arrays (near 195), so when the value reaching `authorizeWrite` is already a `Set` the rules of its elements' fields are skipped (whether the input pipeline hands a `Set` there is not checked yet).
- [security-220][low] Judge a caller passed explicitly for another viewer by that caller only: since security-198 `_scopeOf` answers every token other than the grants from the active call (`workspaces/base/src/field-access.ts` near 558), so a rule that reads the claims or `AUTH_SCHEME` judges the person of the current call, not the given viewer; keep the call's tokens only when the given caller is the call's own. With no provider, `permissionEvaluation.denies` calls `SecurityProvider.prototype.hasPermission` instead of `denyPermission` (`permission-evaluation.ts` near 76; harmless today) (checked 2026-12-02).

## server

- [server-410][low] Answer the provider's other errors outside a route inside a call context too, as server-387 did for 404, 405 and the `OPTIONS` 204 (`unmatchedReply`, `_unmatchedInCall`): a refused request target, a body that cannot be read before the route runs, and a CORS preflight; each gets a correlation id in the header and the body, its log line, metrics with `route=""` and the access log. Cost of the context measured 2026-11-27: about +3 µs in memory, +5 µs over `node:http`.
- [server-395][low] Add what leyyo/file-mono needs of the routes (reported 2026-11-26): a body limit per route (over `bodyLimitBytes`/`uploadLimitBytes`), an optional streamed body handed to the handler unread, a route that answers `OPTIONS` itself (before the 204 with `Allow` of `unmatchedReply`), and a `HEAD` route method in `@leyyo/common-http` (leyyo/http-mono) beside the fall-back to `GET`.

### Workspaces

- [server-1][low] Add `@leyyo/server-koa` (npm `koa`)
- [server-2][low] Add `@leyyo/server-hono` (npm `hono`)
- [server-3][low] Add `@leyyo/server-elysia` (npm `elysia`)
- [server-4][acc] Add `@leyyo/server-yandex`: Serverless Containers
- [server-5][acc] Add `@leyyo/server-aliyun`: Function Compute, Serverless App Engine
- [server-6][acc] Add `@leyyo/server-oci`: OCI Functions
- [server-7][acc] Add `@leyyo/server-cloudflare`: Workers
- [server-8][acc] Add `@leyyo/server-vercel`: Vercel Functions
- [server-9][acc] Add `@leyyo/server-netlify`: Netlify Functions
- [server-10][acc] Add `@leyyo/server-tencent`: Serverless Cloud Function
- [server-11][acc] Add `@leyyo/server-huawei`: FunctionGraph
- [server-12][acc] Add `@leyyo/server-digital-ocean`: App Platform
- [server-13][acc] Add `@leyyo/server-scaleway`: Serverless Containers
- [server-14][acc] Add `@leyyo/server-ibm`: Code Engine

### Route checks at startup (user, 2026-11-15)

Every check runs once, as the route table is built; nothing is added to a call. A problem never
stops the application (the developer-problem rule of the global rules): it is a developer warning
at startup, also written to `.TODO.md` on a developer machine.

- [server-24][low] Warn, the route running as usual: a handler answering an entity instead of a DTO
  (internal fields may leak), a `GET` answering a plain array instead of `{ items, pagination }`
  (the `pag` rules), both on the types of the type reflection (common-62); paths
  against the naming rules (`nam.6`: lowercase kebab-case parts, a plural resource first, no verbs
  such as `/getUsers`), a prefix written twice (`/api/api/...`), two paths that differ only in
  case.

### From the audit (user, 2026-11-16)

- [server-28][low] Let the GCP functions take the trace through `@leyyo/app-otel` / the core propagation
  instead of parsing `traceparent` themselves (`workspaces/gcp/src/functions.ts`, y:inf).
- [server-29][low] Find why `server-t115` (an unreadable path) hung once; no cause known (deep audit, stage
  7).
- [server-34][low] Add the **platform catalog**: one list of platforms as data (name, kind, support, the
  package, the variable that shows it, the reason when unsupported), read by the READMEs, the site,
  portal's package catalog and the CLI. `@leyyo/platform` with a subpath per container platform
  (`@leyyo/platform/fly`), each only `config.preset` calls for the platform's proxy headers and
  settings, every platform name in `keywords`; it replaces server-4, server-12-server-14. At start a platform seen
  by its own variable (`FLY_APP_NAME`) without its preset gives a developer warning; `leyyo doctor`
  checks the same and `leyyo new --platform fly` writes the preset (leyyo/cli-mono).
- [server-35][low] Add `@leyyo/server-fetch`: a provider from a standard `Request` to a Leyyo call and its
  answer to a `Response`, passing `serverSuite`; server-2, server-3 and server-7-server-9 become thin wrappers over it.
- [server-36][low] Add a **CloudEvents binding**: `ce-*` headers and the JSON envelope mapped to Leyyo's
  messages (`id` and the correlation id, `dataschema` and the data version, `source` and `type` and
  the topic), so event triggers (Eventarc, Event Grid, Knative) run through the handler pipeline of
  a broker message.

### From the NestJS comparison (user, 2026-11-22)

- [server-40][hot] Finish `@leyyo/caller-idempotency` (caller-mono; it, `@leyyo/caller-testing` and the records store `@leyyo/caller-idempotency-records` are uncommitted, 2026-12-02). Left: queue and broker consumers with the key from message metadata; the `leyyo.IdempotencyKey` type mark; drop the `@leyyo/server` peer once `HTTP_RESPONSE` moves to `@leyyo/common-http`. Maybe: metrics, uploaded files in the fingerprint, an anonymous caller's scope by session.
- [server-436][low] Write `Cache-Status` (RFC 9211) where a cached answer is served (the idempotency store, cache-aside answers) (the user, 2026-12-02: low; ask the user while developing, the user has things to add). Where (the user, 2026-12-02): caller-idempotency for its replays, cache-mono for cache-aside answers.
- [server-441][low] Read the call deadline (`Request-Timeout`, core's `callDeadline.fromInbound`, 2026-12-02) in the gRPC, WebSocket and broker transports as server-mono does for HTTP, so a deadline holds on every call; decided 2026-12-02 that reading stays in core and the transports, not in caller-mono (caller middleware are opt-in and never see broker calls).
- [server-41][low] Close the smaller HTTP gaps against Nest: wildcard and regex path parameters, URI and
  header versioning next to the media type (`media-version.ts`), and a check of an upload's type by its first bytes, not the client's
  MIME type (`server.ts` near 935).

### Edge readiness (user, 2026-11-22)

- [server-73][low] Add `@leyyo/server-fetch` (`fetch(Request, env, ctx) → Response`) with what it needs inside the base (`docs/edge.md`, "After 1.0"): a `MultipartParser` (busboy on Node.js, `Request.formData()` on edge), a `ReplyCompressor` (zlib, or `CompressionStream` with gzip and deflate) and the ETag hash, a `StaticSource`, and `shouldBufferStreams` on the function provider.

### From the NestJS comparison, part 2 (user, 2026-11-22)

- [server-330][low] Read headers and cookies into an interface input too: a tag type that `leyyo
gen` records marks a field as a header or a cookie (interface inputs take path, query and body
  since server-314, 2026-11-22).
- [server-331][low] Replace `@Input('unknown')` in the tests that ignore their input with
  `@NoInput()` now that core 2.0.77 is published (the server-mono cycle typed them to pass on both
  cores, 2026-11-22).
- [server-338][low] Align compressed bodies: the GCP Functions Framework decompresses gzip, deflate
  and br bodies before Leyyo sees them, so GCP takes a valid gzip JSON body while the providers on a
  port read the compressed bytes and answer 400 (found with server-329, 2026-11-24).

### Security review (common-221, part 2, 2026-12-02)

- [server-452][low] Prove the peer of the GCP provider once on a deployed function: `_peerOf` takes the right-most `X-Forwarded-For` entry (`workspaces/gcp/src/functions.ts` near 136), which Google's front end appends and a client cannot forge (from Google's docs, not checked live; send a forged header and compare). Write in `gcp/README.md` that the Functions Framework run outside Google (a local run, GKE, a VM) has a fully client-chosen `X-Forwarded-For` and no setting to read the socket, so `peer` is forgeable there; add such a setting, or refuse to start outside Cloud Functions and Cloud Run without one.

## site

### Moved from common (2026-11-22)

- [site-38][low] Draw the flows of the planned impala servers (config, i18n, error, log and IAM) once those are built (the user approved in the leyyo-site session, 2026-11-27).
- [site-40][low] Show the `eager-request` and `request-inbound` refusals with run examples on the
  site once a driver that supports `connectionScope: 'request'` ships (e.g. an HTTP-based SQL or
  Redis driver for edge runtimes): `eager-request` on the sql page, `request-inbound` and an
  accepted push reader on the brokers page; the other connection-scope pages link them. Until then
  the site shows only `unsupported-scope` in examples and the two refusals in text. Phase 2 (the
  user, 2026-11-28).
- [site-41][mid] Before the launch of 2027-01-01, close what is left of running on serverless
  functions (the user, 2026-11-28): the home page foreword says Leyyo runs "in Kubernetes pods,
  serverless functions, scheduled jobs and isolated workers". It holds for HTTP on Node.js function
  platforms: `@leyyo/server-aws`, `-azure` and `-gcp` pass their 229 tests, and the site has
  `/serverless-functions/` (2026-11-30). Left:
  - Run on a real Lambda, function app and Cloud Run function (or locally in the AWS Lambda image,
    `public.ecr.aws/lambda/nodejs:24` with its runtime interface emulator, added to the leyyo
    catalog first).
  - A fetch provider for Workers (server-35, server-73).
  - The providers pass no `waitUntil`, so work of `asl.defer` is not kept alive after the answer on
    a function.
  - Handlers for triggers that are not HTTP (SQS, EventBridge, Service Bus, Pub/Sub).
- [site-1][low] Finish the corporate website of Leyyo in leyyo/site (Astro and Starlight, static, on
  Cloudflare Workers, live since 2026-11-19); every topic page and card of `docs/site-home.md` is
  built (2026-11-25, site 0.1.69) but card 10 (off on purpose) and card 25 (waits for the text
  server). What is left waits for something else:
  - The documents per line of the platform from one source (`leyyo.dev/v3/...`: `minVer` /
    `maxVer` per page, `<Since>` / `<Until>` blocks; "Versions of the docs" in
    `docs/site-home.md`), once a second line exists, like site-30; radar's notifications link to
    its changelog and migration pages, its tutorials open their blueprint in studio.
  - The security rewrite and IAM on the security page, once the user's design is done
    (`~/.claude/notes/leyyo-iam.md`).
  - The gateway's side of `/behind-a-gateway/`, once the gateway of impala-rd exists (common-143).
- [site-2][low] Write the tutorials (the getting-started guide is done, 2026-11-24). (Was common-23.)

### From the NestJS comparison, part 2 (user, 2026-11-22)

### From an outside review of the site (user, 2026-11-24)

- [site-28][low] Show the rest of the versions per API on the site, from the manifest: a "since 2.1" mark on every object (waits for common-1296), and a deprecated mark on every object of the catalogs (error, literal, environment key, ...) with a page of every deprecated object, its replacement and removal version, and the removed ones from `dist/leyyo.removed.json` of each published package (built 2026-11-28, common-230); the package docs at `/p-<name>.md` show the latest version only, and version folders wait for the first major after 1.0 (the user, 2026-11-24). Removed and moved objects, env keys and developer error keys keep their pages (done 2026-11-25, ledger `src/data/removed.json` of the site).
  - Whoever removes or renames an FQN, an env key or a developer error key publishes the package with its version raised before the site regenerates: the ledger records the local version as "removed in".
- [site-30][low] Add a version selector at the top right (the user, 2026-11-24), once a second line exists: the lines of the platform (`current`, `/v2/...`), Starlight's header overridden with a component of its own (the pages are `.astro` pages, so the `starlight-versions` plugin, which versions `src/content/docs`, does not cover them); on an `o-`, `n-` or `e-` page it leads to the same address in the other line, or says "removed in" / "added in" from `removed.json` and `since` (site-28); older lines point their canonical to the current page. Older lines keep only the `.md` twins of the reference pages (`e-`, `o-`, `n-`, `c-`; the user, 2026-11-25): one line of them is about 9000 files, and Cloudflare serves at most 20000 per version.

### AI-assisted development (user, 2026-11-22)

- [site-9][low] Register the docs with the services agents read docs from (Context7 and the like), once site-8 is live.

### Release, more proposals (user, 2026-11-22)

- [site-33][low] Record the runs against real servers per repo in `docs/real-runs.json` (the site's `/package-status/` "Last real run" column is built, 2026-11-25): `{ "runs": [ { "package": "@leyyo/graphdb-neptune", "target": "Amazon Neptune 1.4", "kind": "account", "date": "2026-11-25", "result": "pass", "tests": 41 } ] }`, append-only (the site keeps the newest line per package and target); `kind` is `account` (a cloud service or a paid plan), `server` (a real server the team runs), `container` (an image of the Docker catalog) or `emulator`; `result` is `pass` or `fail`, `date` `YYYY-MM-DD`, `tests` optional.
  - A helper in `@leyyo/test` (or the shared suites) appends a line when a suite that needs a real server ran, only when its env keys were set, so a skipped suite writes nothing.
  - Then the runs known already: Couchbase on `ly-couchbase` (container), the emulator runs of Bigtable, Azurite and the Pub/Sub emulator.
- [site-12][low] Let people try Leyyo in the browser (StackBlitz, WebContainers), after checking that they run Node.js 24 (the floor since 2026-11-25). It also needs leyyo 2.x on the public npm registry (registry.npmjs.org has `@leyyo/core` 1.1.3); publishing there is the user's decision.

## sms

### Future providers (2026-11-21)

- [sms-2][np] Add a Google Cloud driver once Google offers a general SMS send service. Today: none;
  Identity Platform / Firebase `accounts.sendVerificationCode` sends only sign-in codes whose text
  cannot be set. Checked 2026-11-21.
- [sms-3][low] Add a Yandex Cloud driver for Cloud Notification Service SMS (GA in Q2 2026): its
  SNS-compatible `Publish` at `https://notifications.yandexcloud.net/` (`PhoneNumber` in E.164,
  Russian numbers only, `MessageAttributes` `AWS.SNS.SMS.SenderID` and `AWS.SNS.SMS.SMSType`),
  with an IAM token as Bearer (`tokenProvider`, refreshed) or static keys with SigV4 through
  `@aws-sdk/client-sns` and its endpoint; a sandbox sends only to verified numbers, an own sender
  takes 2 to 4 weeks to register. Checked 2026-11-21.
- [sms-4][low] Add a Bird driver (`@leyyo/sms-bird`) on the Bird platform
  (`https://{us1|eu1}.platform.bird.com/v1/sms/messages` or `/v1/sms/batches`, `Authorization:
Bearer bk_...` through `tokenProvider`; `id` and `segments.count` in the answer), not on the
  legacy MessageBird API (`rest.messagebird.com/messages`, `Authorization: AccessKey <key>` only,
  which `HttpClient` cannot send; `messagebird` npm 4.0.1 unmaintained since 2023-01). Checked
  2026-11-21.
- [sms-5][low] Add the SMS channel of the Sinch Conversation API: Sinch put its standalone SMS REST
  API (the driver's) on end of sale on 2026-04-15; new projects are pointed to the Conversation
  API.

### The HTTP client (2026-11-21)

- [sms-8][low] Add `client_secret_post` to `oidcClientCredentials` of `@leyyo/http`, so
  `@leyyo/sms-infobip` can take an OAuth token (`POST /auth/1/oauth2/token` takes the client id and
  secret in the form body).

### Features (2026-11-21)

- [sms-290][low] Read the delivery reports of the remaining drivers with `reportsOf` (done 2026-11-26 for
  Twilio, Plivo, Telnyx, Vonage, Infobip, Sinch, Alibaba, Huawei, İleti Merkezi, Verimor), each from
  its provider's docs, which could not be read then:
  - ClickSend: its developer docs answered 404 and the help center has no delivery receipt page.
  - Azure Communication Services: the event (`Microsoft.Communication.SMSDeliveryReportReceived`,
    `deliveryStatus` `Delivered` / `Failed`) is known; the Event Grid validation handshake
    (`SubscriptionValidationEvent`, `validationCode`) needs an answer `report` cannot give.
  - AWS End User Messaging: the events reach a webhook only through SNS; check its signature
    (SignatureVersion 2, the certificate's host, the string to sign) from the SNS pages.
  - Tencent: the page of the status callback was not found.
  - Netgsm: its docs page shows no report push.
  - Mutlucell: its API page failed TLS verification.
  - Mobildev: its domain did not resolve.
  - Vonage's signed receipts (`sig`): check them with sms-12. Telnyx: check whether the portal key
    is the 32 bytes or an SPKI (the driver takes both).
- [sms-10][low] Add verification (OTP) through the providers' verify APIs (Twilio Verify, Vonage
  Verify, Infobip 2FA, Sinch Verification) as an area of its own (`sendCode`, `checkCode`), not on
  `SmsBase`: the provider keeps the code, the channel may be voice or e-mail, the errors differ.
- [sms-11][low] Count the parts with the national language shift tables of 3GPP TS 23.038 (Turkish
  first) in `smsSegmentTool`, as an option, so the Turkish drivers report what the operators bill.
- [sms-12][low] Add signed requests to `@leyyo/sms-vonage` (`signatureSecret`, `signatureMethod`) for
  accounts that require them, after settling how the string to sign is built (the docs and
  Vonage's SDK differ).
- [sms-13][low] Map Netgsm's templates (`POST /sms/v3/send/template`) in `@leyyo/sms-netgsm`.
- [sms-14][low] Send Alibaba Cloud templates to the Chinese mainland from international-site accounts
  through `SendMessageWithTemplate` (Dysmsapi 2018-05-01).
- [sms-15][low] Let `@leyyo/sms-mutlucell` send to numbers outside Turkey once Mutlucell documents
  their form.
- [sms-16][low] Send Plivo's bulk `dst` (up to 1,000 numbers, `<`-joined) in one call once Plivo
  documents that the uuids follow the order of the numbers.
- [sms-17][low] Add an `encoding` option to `@leyyo/sms-telnyx` (`auto`, `gsm7`, `ucs2`).

### Accounts (2026-11-21)

- [sms-18][acc] Run the live tests on real accounts (`SMS_{DRIVER}_*` and `SMS_{DRIVER}_TEST_TO`, each
  README), and check what the fakes could only guess: which reason AWS answers for a bad number
  (`ValidationException` / `ConflictException`), ACS's codes besides 400 and 401, Plivo's error
  texts, Vonage's answer to wrong Basic credentials, the per-message statuses of ClickSend, the
  answers of Mutlucell and Verimor, and whether Huawei takes the base64 of the raw digest as
  `PasswordDigest` (`E000105` means it wants the hex form; then `huaweiWsseSigner` of
  leyyo/http-mono needs that form as an option; `docs/design.md` decision 15).

### Drivers (2026-11-22)

- [sms-19][low] Move `@leyyo/sms-mobildev` to Mobildev's JSON API (`/v1/transactional/send`, an API
  key and an HMAC-SHA256 signature in `X-Signature`, a `signer` of `HttpClient`) once Mobildev
  settles its request and answer (its document shows both XML and JSON examples and placeholder
  answers).
- [sms-20][low] Check Mobildev's `EDate` on a real account: the driver sends it as the end of the
  validity (`sendAt` or now, plus `validityMs`), inferred from its name and Mutlucell's `bitis`;
  Mobildev documents it nowhere.
- [sms-21][low] Send Infobip's API key (`Authorization: App <key>`) in `@leyyo/sms-infobip` through a
  `signer` of `HttpClient`, beside Basic (`docs/design.md` decision 11).
- [sms-22][low] Check BTK's board decision 398/2025 (alphanumeric sender ids of 3 to 11 characters, no
  leading, trailing or double spaces, no letters that imitate digits) from its PDF, and apply what
  it says to the Turkish drivers only (Netgsm, İleti Merkezi, Verimor, Mutlucell, Mobildev), not to
  the base. Found only in search excerpts on 2026-11-22; the PDF on btk.gov.tr did not open.

## sql

- [sql-3][np] **Parameter rewriting**: one placeholder style for every database, if it is ever needed;
  today every database keeps its own (`design.md` section 7).
- [sql-315][low] Build a setup left without `.attach()` in an app without `SqlHost` (found with
  newsql-107, 2026-11-28): only `SqlHost`'s `sqls.$leyyo.verify()` attaches leftovers, so
  `sqls.list()` is empty there while the `.attach()` form lists the connection; check the other
  data-source areas for the same.

### From the notes (user, 2026-11-17)

- [sql-5][low] oracle: `commit` closes the connection unguarded after `connection.commit()`
  (`oracle/src/oracle.ts` near 339; `run` near 297 too), so a failed close is reported as a failed
  commit (audit 3, L2).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [sql-6][low] `docs/design.md` section 1 puts transactions, streams, batches, metrics and pings out of
  scope; `SqlBase` has `transaction` (isolation, read-only, deadlock retries), `stream`, `batch`,
  `ping` and `sqlMetrics`.

### From the SDK list (user, 2026-11-18)

- [sql-8][low] Add the **serverless drivers**: Neon (`@neondatabase/serverless`, Postgres over
  HTTP / WebSocket), PlanetScale (`@planetscale/database`, MySQL over HTTP) and libSQL / Turso
  (`@libsql/client`, beside `workspaces/sqlite`).

### Ids and seeds (user, 2026-11-18)

- [sql-9][low] Give `SqlResult` an `insertId?: number | bigint | string`, filled where the driver
  tells it: mysql2's `insertId` and `node:sqlite`'s `lastInsertRowid`, today lost by `execute`;
  PostgreSQL, SQL Server and SQLite 3.35+ already give the id as a row (`RETURNING`,
  `OUTPUT INSERTED`). Add Oracle's `RETURNING ... INTO` (an out bind), which `execute` cannot read
  today.
  - Then name `insertId` in "Ids the database makes" of the README of `@leyyo/sql-migrate`, which
    reads MySQL's and Oracle's ids back by their natural key today (2026-11-27).

### From the NestJS comparison (user, 2026-11-22)

- [sql-11][low] Add the `nested` propagation (a savepoint inside the running transaction) to
  `@Transactional`; `SqlPropagationItems` has six modes.

### Edge readiness (user, 2026-11-22)

- [sql-22][mid] Decide whether leyyo/legacy-mono and leyyo/scanner-mono get the `connectionScope` option
  that every other data source and messaging base has since 2026-12-01 (`{Area}ConnectionScope`,
  `connectionScopes` of the driver, `leyyo.<area>.unsupported-scope`, `leyyo.<area>.eager-request`;
  sql-mono `docs/design.md` section 5, `docs/edge.md` E9). Both open every connection at bootstrap
  and have no `eager` and no open on the first call, so `request` (never open at start) needs that
  lazy open first.
  - Decided (the user, 2026-11-28): no driver gets `request` until the edge provider (common-218),
    which settles which drivers take it; `eager: true` with `request` is a developer error, and
    `request` is refused while an inbound user (consumer, worker, subscriber) is mounted on the
    connection.
- [sql-23][low] Connect on the first call instead of at `@OnBootstrap` where the scope is a request; `connect()` is already idempotent (`base.ts` near 293) (`docs/edge.md`, "After 1.0").
- [sql-24][low] Add edge drivers: Neon serverless (an optional client factory for `pg.Pool` in `postgres.ts` near 24), PlanetScale, D1, libsql/Turso, TiDB serverless (`docs/edge.md`, "After 1.0").
- [sql-313][low] Find why knex `[sql-t123]` (knex on the pool of Oracle) times out on one of its
  pools against `ly-oracle`; it fails without the changes of 2026-11-27.
- [sql-314][low] Decide whether the knex and Kysely layers open lazily too: they still open at their
  bootstrap and re-export `knex` / `kysely` from their main entries, because `kx.native` is
  synchronous (broker-308, 2026-11-27).

## template

- [template-1][low] Write the other engines of the `template` area as providers (moved from
  leyyo/common-mono's template-26 on 2026-11-13; `@leyyo/template` and `@leyyo/template-mustache`
  are built), in this order: `@leyyo/template-nunjucks` (layouts, macros, filters),
  `@leyyo/template-handlebars` (the `hbs` templates of NestJS projects move as they are),
  `@leyyo/template-liquid` (templates edited by someone who is not a developer),
  `@leyyo/template-pug`.
  - No EJS and no Eta (decided 2026-11-10): their templates run any JavaScript; a template gets
    only the data it is given.
  - Each one escapes HTML by default and gives the helpers of `TemplateHelpers` (`t`, `date`,
    `number`, `config`, `context`, `app`, `user`) and the added ones (`helpers.extras`, such as
    `source` of `@leyyo/template-sources`) in its own syntax.

### Phase 2: editor support (user, 2026-11-15; moved to phase 2, 2026-11-19)

- [template-2][low] Bring the editor features of `@leyyo/template` through `"leyyo": { "editor" }` of
  leyyo/cli-mono (its template-7): complete template names in `render('…')` from the templates
  folder and go to the `.mustache` file, warn on a missing one; check `{{field}}` of a template
  against its `TemplateDataMap` entry and the helpers against `templateHelpers.names` and the
  added ones; the same check as `leyyo template check` for the terminal and CI. Completion inside
  the `.mustache` file needs a VS Code extension and an IntelliJ plugin; later.

- [template-4][low] Complete inside the `.mustache` files (field names of the template's `TemplateDataMap`
  entry, the helpers, the partials) through a VS Code extension and an IntelliJ plugin; the
  TypeScript plugin of template-2 does not see these files (the user, 2026-11-19).

### From the notes (user, 2026-11-17)

- [template-3][low] Read `LEYYO_CLI_REQUEST` through the env of `@leyyo/core`, not `process.env`
  (`template-cli.ts`, y:env.1.2).

### Edge readiness (user, 2026-11-22)

## test

- [test-153][low] Run the lazy part of `dataSourceContractSuite` (`lazy: { setup, native, hold }`,
  test-mono 2026-11-27) in every data-source area that opens on first use (graphdb, search,
  timeseries, columnar, widecolumn, bucket, llm, vector, document, cache, broker, ...), trimming the
  area's own lazy tests to what stays area-specific; add an optional `listen` part for held
  listeners.
- [test-154][low] Let `testKit.app(...)` run a class that a unit loads lazily (found by leyyo-site,
  2026-11-27): with a fixed `classes` list the container never sees the class `lazyHost` loads, so a
  lazy listener or job fails with `leyyo.core.di.no-provider` and the site's example builds its own
  `Container` by hand; e.g. an option that lets units add their classes.

### Next

- [test-1][low] Move the repos to the shared Vitest helper for the **`module` condition** (dropped for
  the AWS SDK and the LLM SDKs): `vitestConditions.of(mode, sourceCondition)` of
  `@leyyo/test/vitest` exists, but no repo's `vitest.shared.ts` uses it yet; the 14 repos still copy
  it (audit of 2026-11-15, section 7).

### From an outside review of the site (user, 2026-11-24)

- [test-129][low] Give `@leyyo/test` a waiting helper (`testKit.until(check, { timeoutMs })`) for what arrives later (a message consumed, a job run): the examples of pub/sub, queues and MQTT on the site each write their own loop.

## timeseries

- [timeseries-1][nth] **Add TDengine and Apache IoTDB**: here (not in mqtt-mono), in a much later phase
  (2026-11-07); their Node.js clients are weak.
- [timeseries-2][nth] **Range in Redis and VictoriaMetrics, in the database**: both read raw samples and the
  base aggregates them (`design.md` 7a). `TS.MRANGE ... AGGREGATION` and `*_over_time` with a step
  could do it there, if large ranges need it; their buckets and windows differ from the epoch
  buckets of `range`, so it needs care.
- [timeseries-3][low] **Range options**: empty buckets filled (`fill`), several fields at once, `limit`.
- [timeseries-4][low] **Retention and downsampling rules** as setup options (Redis `RETENTION`, Timescale
  policies), if they are wanted in Leyyo and not in migrations.
- [timeseries-5][nth] **VictoriaMetrics export**: `/api/v1/export` answers JSON lines with a JSON content
  type, which `HttpClient` cannot parse; raw samples are read with a range selector (`m[30d]`) for
  now.

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [timeseries-6][low] `docs/design.md` never mentions metrics; `base/src/metrics.ts` makes them.
- [timeseries-7][low] Count the rows of `range` after `rangeTool.seriesOf` buckets them, not the raw
  points `fetch` gave: on Redis, VictoriaMetrics and the memory database (no native aggregation)
  `maxRows` refuses an aggregated query the README says fits (`base/src/base.ts`) (found by the site
  session).

## util

- [util-195][low] Add reserved UUIDs to `@leyyo/uuid` (the user, 2026-11-27: low): a reserved id is all zeros but its last x hex digits (`00000000-0000-0000-0000-0000000xxxxx`), x set by the project (`UUID_RESERVED_DIGITS`, a default such as 5), for fixed records a project seeds (a system user, a root tenant). `uuidTool.reserved(n)` gives one (n out of range is a developer error), `uuidTool.isReserved(id)` tells one; a project names its own (`const SYSTEM_USER = uuidTool.reserved(1)`). Their version digit is 0, so a v4 or v7 generator can never make one: no collision, and one check is exact. Validators that ask for a version (a v7 id) accept reserved ids too, or a seeded record fails its own check; entity-mono's `'uuid'` id type the same. A create that brings a reserved id from a client is refused (entity-mono, the write path), reading one is fine. A generated id that falls in the reserved range is made again silently, at most 5 times; if all 5 are reserved, the generator is broken: a developer error `leyyo.uuid.reserved-only` (the user, 2026-11-27). v4 and v7 cannot produce one, so the check costs one comparison and guards other generators.
- [util-1][low] One **wildcard matcher** (`*`, `?`, `/regex/` of the `matches` operator, g:pag.2.5):
  document-mono `base/src/query.ts` and entity-mono `base/src/store/query.ts` have one each
  (audit of 2026-11-15, section 7).

### From the notes (user, 2026-11-17)

- [util-2][low] `enveloper/src/enveloper.ts` near 125 checks `mapped instanceof Promise`, so a non-native
  thenable slips through; use `_isPromise` (audit 3, S2).

## vector

- [vector-1][acc] **Pinecone suite**: not run yet. Pinecone Local does not take the API version of
  `@pinecone-database/pinecone` 9 (2026-07); run it against Pinecone with
  `VECTOR_PINECONE_API_KEY`. The index is created with the `indexes` API and a dense vector field
  named `values`; check that the data plane writes `values` into it.
- [vector-2][nth] **Couchbase vector indexes**: the suite passes on Couchbase 8 (2026-11-08) with exact
  queries; later the Hyperscale / Composite vector indexes of Couchbase 8 with
  `APPROX_VECTOR_DISTANCE`, instead of exact queries.
- [vector-3][acc] **S3 Vectors suite**: not run yet (no emulator); run it with `VECTOR_AWS_BUCKET` and AWS
  credentials, and check that the euclidean distance is the L2 distance, not its square.
- [vector-4][nth] **OR filters and nested conditions**: a filter tree once a use needs it.
- [vector-5][nth] **Hybrid search, sparse vectors, reranking**: through `native` until then.
- [vector-6][nth] **Batches**: `upsert` sends one request; large loads split by the application.
- [vector-7][nth] **Index options**: HNSW parameters (`m`, `efConstruction`, `ef`) per collection.
- [vector-8][acc] **Weaviate suite** (2026-11-08): not run after the `dsr` migration; `cr.weaviate.io` did
  not resolve on the developer machine, so the image could not be pulled. Run it on `ly-weaviate` with
  `VECTOR_WEAVIATE_HTTP_HOST`, `_HTTP_PORT`, `_GRPC_PORT`.
- [vector-9][nth] **SQLite sharing**: `VectorSqlite` always opens its own connection, since sqlite-vec
  needs `allowExtension` in `.native(...)` and `shareOf` never shares a root with `.native(...)`.
  Sharing would need `shareOf` to compare the `.native(...)` options too (`dsr.5.5` allows it).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [vector-10][low] `docs/design.md` puts metrics out of scope (they exist) and its errors table misses
  `VectorTimeoutError`.

## webhook

Webhooks of leyyo/webhook-mono (2026-11-26): sending to URLs that users register, and the signature
check of received ones; see its `docs/design.md`. Nothing is open (2026-11-26).

## websocket

- [websocket-167][low] Refuse an unauthenticated WebSocket upgrade with 401 when the credentials come with the upgrade request (a header or a cookie), instead of accepting it and closing with 1008 (`ws/server.ts` near 1150) (the user, 2026-11-26, from the NestJS comparison).
  - Keep the 1008 path for authentication by the first message (`@OnAuthenticate`) and its timeout: a browser cannot set headers and cannot read an upgrade's status, so it learns of a refusal only by a close.
  - A token in the query is still never read (decided 2026-11-15: credentials never travel in a URL).
  - Both adapters (ws, Socket.IO) and their suites.

### Workspaces

- [websocket-1][nth] Add `@leyyo/websocket-uws` (npm > uWebSockets.js); it is not on npm and opens its own
  server, so it cannot share the port of the `http-server` provider.
- [websocket-2][acc] Add `@leyyo/websocket-aws` (API Gateway WebSocket APIs); connections live in the
  gateway, the function only sees messages.

### Later

- [websocket-3][low] Socket.IO long polling: needs the HTTP provider to hand on the raw requests of its path
  too.
- [websocket-8][low] `leyyo generate ws-controller` in leyyo/cli-mono (the `ws` kind of its "later" list).

### From the notes (user, 2026-11-17)

- [websocket-11][low] Make the test `websocket-t102` stable; it fails now and then (deep audit, stage 7).

### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

- [websocket-12][low] `docs/design.md` writes `pubSubRelay()` once (the export is `pubsubRelay()`) and its
  package table leaves out `@leyyo/websocket-pubsub`.

### From the NestJS comparison (user, 2026-11-22)

- [websocket-13][low] Limit the messages per connection per time window, next to the cap on handlers in
  flight (`workspaces/base/src/ws/server.ts` near 583).
- [websocket-14][low] Add an error filter hook to the WebSocket server, as the HTTP server has
  (`httpErrorFilters`, `@ErrorFilter`), so an application changes the answer of an error class on
  every transport (found by the site session, 2026-11-22).

### Edge readiness (user, 2026-11-22)

- [websocket-31][low] Add a WebSocket host on Durable Objects (serializable sessions, alarms instead of timers, `WsRelay` as forwarding between objects), shared with graphql-ws (`docs/edge.md`, "After 1.0").

## widecolumn

- [widecolumn-133][low] Fix `docs/design.md:247` ("the base has no check-and-set"): the base has `putIf` and `deleteIf` (`workspaces/base/src/base.ts:642`) (found by leyyo-site, 2026-11-27).
- [widecolumn-1][low] **Versions and timestamps**: reading older versions of a cell, writing with a timestamp,
  the number of versions a family keeps (one today, set by `createTable`).
- [widecolumn-2][low] **TTL**: a time to live per cell or per family (Cassandra `USING TTL`, the GC rules of
  Bigtable, `TTL` of an HBase family); Azure Table Storage has none.
- [widecolumn-3][low] **Counters and conditional writes**: `increment` (Bigtable `ReadModifyWriteRow`, HBase
  increments, Cassandra counter tables) and check-and-put (Bigtable `CheckAndMutateRow`, HBase
  `checkAndPut`, Cassandra lightweight transactions).
- [widecolumn-4][low] **Reading many rows by key**: `findMany(table, keys)` in one call where the database has
  one.
- [widecolumn-5][low] **Streams and pages**: large scans as a stream or page by page; `scan` reads up to
  `limit` rows today.
- [widecolumn-6][low] **Bulk writes**: many rows in one call (Bigtable `mutateRows`, HBase multi-row cell
  sets); `put` writes one row.
- [widecolumn-7][acc] **Real accounts**: Bigtable has run only on the emulator, Azure only on Azurite,
  Cassandra only on ScyllaDB; run their suites once credentials or a cluster exist
  (`WIDECOLUMN_BIGTABLE_PROJECT_ID` and `_INSTANCE_ID` without `_API_ENDPOINT`,
  `WIDECOLUMN_AZURE_CONNECTION_STRING`, `WIDECOLUMN_CASSANDRA_*`).
- [widecolumn-8][acc] **HBase on a real server**: the HBase suite has run only on the fake REST server of its
  tests; `dajobe/hbase` (amd64 only) did not start under emulation on an arm64 machine
  (2026-11-07). Run it with `WIDECOLUMN_HBASE_URL` against a cluster or on an amd64 machine; the
  statuses and texts HBase gives for an unknown family and an empty scan are what the fake
  assumes, not yet seen.
- [widecolumn-9][nth] **Alibaba Cloud Tablestore**: `@leyyo/widecolumn-aliyun` when a project needs it.

### Edge readiness (user, 2026-11-22)

- [widecolumn-21][low] Add a driver over the Astra Data API for edge (`docs/edge.md`, "After 1.0").
- [delayed-78][low] Mount delayed jobs from the application's container (`containerOf(this).classesBy(def)`), not the registry (`delayed-jobs.ts` near 356, `job-catalog.ts` near 91), as common-152 and common-156 did for the other hosts (found 2026-11-28).

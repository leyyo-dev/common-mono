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

- [common-1790][mid] Bound the context fields that go into `baggage` (the user, 2026-12-10):
  - Every field marked `propagate` has a bounded size: a free text its `maxLength`, an array its
    `maxItems`, a map or record its item count and the `maxLength` of its keys, nested DTOs
    the same; numbers, booleans, dates, literals, enums and fixed-length formats (UUID, country
    and currency codes) are bounded by their type.
  - The worst case is counted in bytes of the header, not in characters: JSON first, then
    percent-encoding, so a UTF-16 unit counts 9 bytes (a control character `\u001f` is 8, a
    3-byte UTF-8 character 9), plus each entry's key (its FQN), `=` and `,`.
  - The sum over every propagated field of every rule set of the process (dependencies too) must
    fit a budget of its own, `PROPAGATION_MAX_BYTES` (4096 by default): the header also carries
    OpenTelemetry's entries and those of the services before; W3C asks for 8192 bytes and 64
    members.
  - At start, an unbounded field or a sum past the budget is a developer error naming each field
    and its bytes; `leyyo doctor` makes the same count from the manifest (cli-727). The guard of
    `toHeaders` that leaves an entry out past 8192 bytes stays, with a warning.
- [common-1583][low] Load the optional groups of `@leyyo/core` on use, without an API change, if the last 2.7 ms of its bundled import are worth it (measured 2026-11-30 with all of them stubbed out: 30.5 to 27.8 ms; the bundle itself took the import from 63 to 25 ms): the hub runtime (keep a light area registry, packages call `hub.area` at import; load the runtime on `use` / `useTopics` / signing), isolated workers (the stop hook registered on the first `entry`), the catalog and lazy units (on the first `defineUnit` / `@Lazy`), the variants (on the first `@Discriminator`). Each sits behind a synchronous API (decorators, `hub.use`, the input pipeline's variant resolution), so on-use loading needs an `import()` started on the first use and awaited by `lifecycle.start`, and a use after the start would have to fail or wait; decide that before building it. Their `$testReset`s are already registered by their own modules (catalog, source hooks, hub, isolated), so `registry/core-resets.ts` holds none of them in the start.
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

- [common-1805][mid] Let a controller or a handler drop middleware of the levels above it, as `@Public` drops security (the user, 2026-12-11): `@Skip(Timeout, RateLimit)` on a handler leaves the app's and the class's uses of them out of its chain (on a class, the app's), when the chain is planned (`planMiddleware`), never while a call runs; a use of its own then sets its value (`@Skip(Timeout) @Timeout(60_000)` for a report). Nothing is dropped without it: the levels still add up. Middleware tagged `security` cannot be skipped (a developer error); only `@Public` opens a route.
  - The level of a use reaches its callback (the user, 2026-12-11): `{ level: 'app' | 'class' | 'method', target: { cls, member } }` beside `ctx` and the options (`PlannedMiddleware.scope` holds it already), so a counter can be keyed by its controller or handler. The level is only the default of an option that says the behavior (`@RateLimit(100, { per: 'endpoint' })`; without `per`, the level it was put on), so a reader sees what a use does. A use reaches no wider than its level: on a handler only `per: 'endpoint'`, on a class `controller` or `endpoint`, on the app any; a wider one is a developer error when the chain is planned.

### Review 2 (2026-12-01), after the six criticals

- [common-1687][low] Give every connection its `ConnectionDirection` (left from broker-308, 2026-12-02): the ORM drivers of orm-mono share no base class and need their own `static direction` (mixed or outbound per driver); the entity stores of entity-mono and `ConfigServer` of app-mono call `connections.open` without a direction, so they show `mixed`.
- [common-1597][acc] Run the two sandbox checks of review 2 (2026-12-01, `~/Downloads/Leyyo-Inceleme-Raporu-2*.pdf`; the fixes are in, 2026-12-02, tested against recorded answers): PayTR (16a-20), `curl -i -X POST` with a test store's keys to `odeme/api/get-token`, `odeme/durum-sorgu` and `odeme/iade`, for a success and an error, to read the real `Content-Type`; Mollie (16b-20), a test-mode payment of 10.00 EUR, `GET /v2/payments/{id}` read for `amount`, `amountRemaining` and `amountRefunded`, then a full refund through the driver (leyyo/payment-mono, the "Tests" sections of the paytr and mollie READMEs).

### Phase 2

#### core

- Found by leyyo-site (2026-11-28): the order cannot work with the publish tools as they are: `npm run build` starts with `rimraf dist` and every publish path builds again (`x:prepublish`, `mono-publish.cjs`, `leyyo publish`), so a `dist/leyyo.coverage.json` written before is deleted. Let the publish tools run `leyyo-build coverage` after their build (or `build` run it, skipping without a summary).
- [cli-652][low] Apply a base class's `@ClearProto` rules when `leyyo gen` reads the inherited `@On...` methods of a lazy class (common-1475's leftover, 2026-12-02): the registry drops the entries they clear, the generated records keep them.
- [common-1665][low] Add `@Lazy()` to websocket gateways (the same `lazyHost` shape as controllers), then gRPC and GraphQL handlers, whose schema is built at start from the classes (common-1475's leftover, 2026-12-02).

#### cli

- [cli-468][low] Bring the template of `leyyo new <name> --mono` up to the rules (found with leyyo/delayed-mono, 2026-11-25): without `--scope` the packages are named `delayed`, not `@leyyo/delayed`; `leyyo g fqn` writes `defineNamespace('delayed')` instead of `leyyo.delayed`; `knip.json` lacks `ignoreDependencies: ["vitest"]` for a base package with `/testing`; and its hook runs no `leyyo gen --check`, so a library with `@Lazy()` classes is never checked for stale records (common-1475's leftover, 2026-12-02).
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
- [common-1791][low] Build the UI designer in studio (common-55), when studio comes: drag and drop
  on the UI descriptor of a DTO (`uiOf` of `@leyyo/doc`), saving only an overlay
  (`src/assets/leyyo/ui-overlay/<fqn>.json`, `UiOverlay` of `@leyyo/doc-types`): groups and their
  order, parents and layouts, the order of the fields, a widget among the field's `widgets`, the
  text keys, the list and card views, narrower modes; never the base the DTO defines, which
  `uiOf` refuses (`leyyo.doc.ui-overlay`) (the user, 2026-12-10: "sonra todo'ya ekle, studio
  gelince").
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
  - Learned 2026-12-02 on nest-vs-leyyo-mono: a rewrite plus a force push is not enough on GitHub, which keeps the old commits reachable by their SHA (`repos/<org>/<repo>/commits/<sha>` answered for 480adcd, 45cdc51 and f1352c1 after the push). Before a rewritten repo goes public it is either deleted and recreated from the clean history, or GitHub Support purges its unreachable objects ("remove cached views and dereferenced commits"); then verify with requests for the old SHAs, never with a clone. nest-vs-leyyo-mono is done: recreated from a fresh single-branch clone of the clean history (`main` at `7cd4e5a`), the old repo deleted, the old SHAs 404 anonymously, public again on 2026-12-02. The method for the other 20 repos: rewrite locally, create a NEW repo from a fresh single-branch clone of the clean history, delete the old one, check the old SHAs anonymously (web 404, API 422), then make it public.
    right before that repo goes public, one repo at a time (the user, 2026-11-28): a backup first,
    then `git filter-repo --replace-text`, a force push (allowed for this by the user), and the other
    sessions told to fetch again. 20 repos hold it in their history (broker, cache, cli, columnar,
    common, docker-compose, document, email, history, legacy, mqtt, newsql, playbook, pubsub, queue,
    samples, scanner, search, site, sql). nest-vs-leyyo-mono was rewritten and force-pushed on
    2026-12-02 (`filter-branch --tree-filter`, as git-filter-repo is not installed; its mirror backup
    is its `_backup/history-2026-12-02.git`). No working tree holds it since 2026-11-28 (leyyo dck.2.5).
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

- [common-137][imp] Once impala-rd's i18n-mono is built, connect leyyo to it: the texts of every service
  are managed there (leyyo/i18n-mono is its client), fetched at the first start and over the air
  (hub changes) where the server sends them; write its site page.
- [common-138][imp] Once impala-rd's config-mono is built, connect leyyo to it: config and secret values,
  bundles fetched at the first start and over the air where the server supports it
  (`@leyyo/app-config-client`, app-4); write its site page.
- [common-139][imp] Once impala-rd's oidc-mono is built, connect leyyo to it: the OpenID Connect provider
  whose tokens the security middlewares check; write its site page.
- [common-140][imp] Once impala-rd's iam-mono is built, connect leyyo to it: roles, permissions and
  scopes per app (the user's own IAM design, `~/.claude/notes/leyyo-iam.md`); write its site page.
- [common-141][imp] Once impala-rd's registry-mono is built, connect leyyo to it: the identity card of
  every project (its manifest, stereotypes, FQNs); write its site page.
- [common-142][imp] Once impala-rd's resource-mono (new) is built, connect leyyo to it: the data sources
  of the services managed in one place (SQL, NewSQL, document, search, cache, object storage,
  brokers and the other areas of leyyo); write its site page.
- [common-1731][imp] Once impala-rd's log server is built, connect leyyo to it: log levels changed
  remotely (`logger.levels-changed` downstream, every pod; `logger.levels` answered at start;
  `logger.declared` upstream, `docs/hooks.md` 6.5); the leyyo side is built. Write its site page.
  (the user, 2026-12-03, through leyyo-site)
- [common-1732][imp] Once impala-rd's error server is built, connect leyyo to it: errors watched
  remotely (`errors.watch-changed` downstream, `errors.watched` answered at start) and the raised
  ones sent up (`errors.raised`, the `onRaised` hook, `docs/hooks.md` 6.8); the leyyo side is
  built. Write its site page. (the user, 2026-12-03, through leyyo-site)
- [common-1734][imp] Once impala-rd's schema catalog is built, connect leyyo to it: the PII labels
  of the fields (`@Pii` and the masker of the core) and the records of `leyyo gen`, linked from
  `/personal-data/`; no hook sends them today (registry-mono of common-141 holds the manifest), so
  ask the user where the leyyo/impala split lies when impala's side exists. Write its site page.
  (the user, 2026-12-03, through leyyo-site)
- [common-1735][imp] Once impala-rd's launchpad is built, connect leyyo to it: leyyo has no code for
  it, so the work is expected in impala; ask the user where the leyyo/impala split lies when
  impala's side exists. (the user, 2026-12-03, through leyyo-site)
- [common-1736][imp] Once impala-rd's users product is built, connect leyyo to it: leyyo has no code
  for it beyond the caller (leyyo/caller-mono) and the security middlewares, so the work is expected
  in impala; ask the user where the leyyo/impala split lies when impala's side exists. (the user,
  2026-12-03, through leyyo-site)
- [common-1737][imp] Once impala-rd's devices product is built, connect leyyo to it: leyyo has no
  code for it (leyyo/mqtt-mono carries messages, not a device registry), so the work is expected in
  impala; ask the user where the leyyo/impala split lies when impala's side exists. (the user,
  2026-12-03, through leyyo-site)
- [common-1738][imp] Once impala-rd's ingest product holds code, connect leyyo to it: leyyo has no
  code for it, so the work is expected in impala; ask the user where the leyyo/impala split lies
  when impala's side exists. (the user, 2026-12-03, through leyyo-site)
- [common-1739][imp] Once impala-rd's data lake holds code, connect leyyo to it: leyyo has no code
  for it, so the work is expected in impala; ask the user where the leyyo/impala split lies when
  impala's side exists. (the user, 2026-12-03, through leyyo-site)
- [common-1740][imp] Once impala-rd's push product holds code, connect leyyo to it: leyyo has no
  code for push notifications, so the work is expected in impala; ask the user where the
  leyyo/impala split lies when impala's side exists. (the user, 2026-12-03, through leyyo-site)
- [common-1743][imp] Flag what in leyyo defines its own tables or collections: it may move to
  impala, most likely done through impala's SDKs; ask the user where the split lies when its time
  comes (the user, 2026-12-03, through leyyo-site). Most go through `RecordCollection.define` of
  `@leyyo/record` (tables `leyyo_{namespace}_{name}`, record-mono
  `workspaces/base/src/record-collection.ts`). The list, 2026-12-03:
  - entity-mono: the outbox `outbox` and the trash `trashes` (`workspaces/base/src/repo.ts`, indexes
    in `entity-schema.ts`), the search indexes `entity_search`, `_suggest`, `_tombstone`, `_fields`
    (`search-index-hook.ts`), `leyyo_clock` of the Firestore store.
  - caller-mono: `leyyo_caller_idempotency` (`idempotency-records`), `leyyo_caller_sessions`
    (`session-records`); the rate-limit keys `caller-limit:*` in the cache (`limit`).
  - lock-mono: `leyyo_lock_leases` (`records`); the keys `lock:{key}` and `lock:{key}:fence`
    (`cache`).
  - delayed-mono: `leyyo_delayed_jobs`, `leyyo_delayed_job_refs` (`records`).
  - scheduler-mono: `leyyo_scheduler_runs`, `leyyo_scheduler_controls` (`records`).
  - webhook-mono: `leyyo_webhook_endpoints`, `_messages`, `_deliveries`, `_attempts` (`records`).
  - file-mono: `leyyo_file_uploads`, `_upload_chunks`, `_upload_parts` (`chunked-records`).
  - flow-mono: `leyyo_flow_runs`, `leyyo_flow_run_signals` (`records`); the entities
    `flow_blueprints`, `flow_tasks`, `flow_tables` (`entity`); `saga_runs`, `saga_runs_replies`
    (`saga`).
  - protect-mono: the entity `protection_keys` (`entity`).
  - server-mono: `signed_link_uses` and its index (`link-sql`, `link-document`).
  - history-mono: the table `histories` and its migrations V001 to V006
    (`service/src/assets/migrations`).
  - The migration history `leyyo_migrations` (or the record `leyyo-migrate:history`) of the
    `migrate` workspace of sql-, document-, vector-, search-, widecolumn-, columnar-, graphdb- and
    timeseries-mono.
  - The record stores of the drivers: `leyyo_columnar_records`, `leyyo_graphdb_records` (and
    `LeyyoRecord` nodes), `leyyo_search_records`, `leyyo_timeseries_records`, `leyyo_vector_markers`
    and `leyyo_vector_collections`.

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
- [common-1774][low] Open the other doors to outside work in `@OnServe` (after common-1759,
  2026-12-04): the HTTP server and the gRPC server listen there and the health of `@leyyo/app-infra`
  reports started there, but the triggers of leyyo/flow-mono and the consumers of the messaging
  areas still start taking work in `@OnReady`, before the verify hooks and the start checks.
- [common-1775][low] Take the remaining start checks into the one report of `StartCheckError`
  (after common-1721, 2026-12-04): with a config error the class checks run too (catalog, registry,
  metadata keys, variants, record rules), but a missing provider and the route checks need the
  bootstrap hooks and still fail the start on their own.
- [common-1776][low] Find a cycle through a token in `inject()` at the start (after common-1714,
  2026-12-04): `leyyo gen` records only `inject(Class)` and `inject(lazyRef(() => Class))` in
  `injects` of types.json; `inject(TOKEN)` of a token a factory provides is not followed.
- [common-1777][mid] Trust the baggage of a service, not of every HTTP caller (nvl-t151, nvl-t366,
  vs-nestjs 2026-12-04): `SERVER_IS_BAGGAGE_TRUSTED=true` or `PROPAGATION_TRUSTED_KINDS=http` on a
  service trusts every caller of its server, so an outside caller of an inner service gets
  `services` again. Decided (the user, 2026-12-04): the baggage is trusted when the call carries
  a service token (the machine token of `@RequireM2m`); a call with a user token or none is
  outside, whatever the network; trusting the network stays as an explicit option of its own.
- [common-1778][mid] Make the inject() cycle check work as first written (nvl-t100, nvl-t101,
  vs-nestjs 2026-12-04): it fires only with `@Fqn` on both classes (`leyyo g service` and the core
  README write `@Injectable()` alone) and the namespace in `src/namespace.ts` (in a subfolder `leyyo gen`
  exits 1 and writes no `injects`, and the app starts with nothing saying the records are missing);
  the fix line names FQNs (`@Inject(velo.shop.OrdersService)`, does not compile) instead of class
  names, names the other class than the first-request error, and has no `where`.
- [common-1779][low] Close the gaps of the start report (nvl-t446, vs-nestjs 2026-12-04):
  `leyyo.core.decorator.requires-class` still comes alone at the next start though the core README
  lists it among the gathered checks; `StartCheckError` has no hint or fix of its own; an
  `@OnBootstrap()` on a class with no class decorator that nothing injects never runs, silently; a
  misspelled format in `@Field('leyyo.core.PlainTxt')` on an `@Output` DTO starts fine.

- [common-1715][low] Name `lazyRef` when two files with `@Inject` import each other (nvl-36,
  nvl-t89, nvl-t93, nvl-t95): Node stops the import with its own `ReferenceError` ("Cannot access
  'X' before initialization") in the decorator's argument, which `@Inject` cannot catch. A
  `leyyo doctor` / lint check for an `@Inject(X)` whose file imports the file of X, or the start
  wrapper turning that `ReferenceError` into a developer error with the fix
  (`@Inject(lazyRef(() => X))` on both sides, nvl-t91). The core README's "Services that need each
  other" says it today.
- [common-1717][low] Name the cycle when a typed `@Output` meets a circular output (nvl-37, through
  the vs-nestjs session 2026-12-03): the output DTO walk runs before `serialize`, so the developer
  sees a deep type mismatch instead of the cycle that an untyped output names since core 2.0.160
  (`path` `$.shop.bikes[0].shop`, `target` `$.shop`). Track the objects on the path in the output
  walk too and throw the same developer error.
- [common-1718][low] Point `where` of a developer error at the source line, not at the helper lines
  tsc writes into `dist` (`__decorate`, `__esDecorate`, `__runInitializers`) (nvl-37): read the
  source map of the frame when the process has one (`process.sourceMapsEnabled`,
  `--enable-source-maps`) and skip the helper frames otherwise.
- [common-1719][mid] Write every developer error and warning of a developer machine to `.TODO.md`
  (tdo.1.2, nvl-37, nvl-25): today only some reach it, so a mistake that fails a call (a missing
  provider, an output that cannot be written) is only in the log. One sink for `DeveloperError`
  and `developerWarnings` on a developer machine, with the key, the params, the hint and the fix.
- [common-1720][low] Name the file of the class in `leyyo.core.di.no-provider` (nvl-37): the error
  names the key, `requiredBy` and the accessor, but no class keeps the file it was defined in.
  Record it on a developer machine only (the first frame outside core when `@Injectable` or
  `@Inject` decorates, as `namespaceTool.fromCaller` reads it) and add a `file` param; never on a
  server, where the stack costs at every decoration.

### Edge readiness (user, 2026-11-22)

- [common-217][low] Add the small portable helpers to leyyo/core and use them in every repository (`docs/edge.md`, "After 1.0"): a `timerTool` whose `unref` does nothing where timers are numbers, `ReturnType<typeof setTimeout>` instead of `NodeJS.Timeout`, `TextEncoder`/`Uint8Array` helpers instead of `Buffer` inside, a crypto port (WebCrypto on edge), a pure `isIP`, `queueMicrotask` instead of `process.nextTick`, the global `performance`, an own table instead of `STATUS_CODES` of `node:http`, and `exports` conditions that keep the `node:*` imports of core out of edge bundles.
- [common-218][low] Add cron and alarm hosts for edge that call the public rounds: `OutboxRelay.runOnce()`, `EntityWorker.purgeTrash()`, `sagas.recover()`, the scheduler's `runDue` (`docs/edge.md`, "After 1.0").
  - leyyo/legacy-mono and leyyo/scanner-mono open on the first use since 2026-12-02 (`eager`,
    `LEGACY_EAGER`, `SCANNER_EAGER`) but have no `connectionScope`; decide with the edge provider
    whether their drivers take `request` (the user, 2026-11-28: none before it).
- [common-219][low] Mark every Node.js-only package (a keyword and a line in its README) so the site and `leyyo doctor` can tell (`docs/edge.md`, "Node.js only by nature").

### From the NestJS comparison, part 2 (user, 2026-11-22)

- [common-224][acc] Phase 2 (the user, 2026-11-28): run a first-hour test after cli-413: a developer who knows NestJS and not Leyyo writes a small service from the docs alone, without help, the screen recorded; every place they get stuck becomes a docs or default item. (the user, 2026-12-02: phase 2, done at the same time as the acc items)
- [common-225][low] Let the contract of `@HttpApi` catch a controller that narrows its input: TypeScript checks method parameters bivariantly, so a controller may take a narrower DTO than the API without a compile error (nestia generates from the real signatures); a startup check or a lint rule.
- [common-226][low] Allow plain per-call services: the call scope takes only classes that implement `CallScoped` (`di/call-instances.ts` near 61), so a service that only holds per-request state needs the full contract.
- [common-227][low] Run independent lifecycle hooks in parallel: today they run one after another in dependency order (`lifecycle/lifecycle.ts`), so the start takes the sum of the hooks that need not wait for each other.

### AI-assisted development (user, 2026-11-22)

### Release, more proposals (user, 2026-11-22)

- [common-231][acc] Secure the supply chain of the release (with common-223): `leyyo-build sbom` is built (2026-11-28, CycloneDX into `dist/`); left: run it in every repo's release steps after the last build (with common-1550), npm provenance (publishing from GitHub Actions, with the devops topic), 2FA on the npm account (the user), an OpenSSF Scorecard of the public repositories. (the user, 2026-12-02: acc, needs an npm account)
- [common-1289][low] Refuse a route path with a partial param (`:name.ext`, `:a-:b`) when
  `@leyyo/common-http`'s `routesOf` reads it (today it reads `name.ext` as a param name);
  server-mono already closes such routes at start (2026-11-22).
- [common-1292][low] Write text log lines instead of JSON on a developer machine (the app of `leyyo
new` under `npm run dev`), and keep the ".env not found. Continuing without it." line of
  `--env-file-if-exists` out of a newcomer's first run (leyyo-site, getting-started, 2026-11-22).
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
- [common-1706][low] Make the `prefix` of the shared test suites unique per call: broker, queue,
  mqtt, pubsub and cache build it from the process id and `Date.now()` only, so two suites set up
  in one process in the same millisecond share their topics, channels or keys. Add a counter of the
  process and update each testing README, which now describes `t<pid>x<ms>` (common-1598,
  2026-12-03).

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [common-1727][mid] Stop a body of many keys early (nvl-t221): 100,000 keys (852 KB, inside the
  1 MiB default) are refused with 422 after about 67 ms with the event loop blocked about 66 ms,
  JSON.parse is about 18 ms of it; NestJS's 100 KB default stops it in 2 ms. Measured 2026-12-03
  (Node 26): `maxKeys` already fails first, at `$`, but listing the keys of an object of 100,000
  keys costs about 8.5 ms whichever way (`Object.keys` or a `for...in` that stops at the limit), so
  the refusal costs 8.7 ms in `parseInput`; the other ~40 ms are in the server's path (find which
  passes list the body's keys again: log copy, PII learning, extras) and in the body limit. Cut
  those passes for a refused input, and look at a smaller default body limit.
- [common-1728][low] Find the classes whose only decorators are on members (nvl-t169, nvl-t175):
  `registry.classesBy(def)` misses them and `leyyo.core.decorator.repeated` names the method without
  its class, as a member decorator never sees its class. Link the class without an initializer per
  instance (a DTO is made per call): `leyyo generate` records, or the metadata object kept by the
  member decorator and matched to its class when one is queried. Conflicts on one member are found
  since core 2.0.160 when the second decorator is applied.
- [common-1729][low] Say in the top message of a 422 why a value failed (nvl-t218, nvl-t220): "Expected
  Array<…> at $.tags, got array" hides the reason, which is only in the params (an item, a length, a
  key).
- [common-1730][low] Say what a remote's answer broke in the `causes` of the 502 (nvl-t153): a renamed
  answer field gives the caller a bare 502 whose JSON `causes` entry says "Input is not valid" with
  no items; an answer is not an input, and the items name the field.
- [common-1746][mid] Resolve every type of a handler's input and output at the start (nvl-t531,
  nvl-t535): a stale FQN in `@Field('velo.shop.Extra[]')` after a rename, or a type whose module is
  only `import type`d, passes `tsc`, the manifest and the start, and fails the first request with
  `leyyo.core.type.unknown` (500); the OpenAPI document is served with `"items": {}` and no log
  line. Fail the start with the class, the field and the FQN (and the fix: the import of the
  module), and never serve an empty schema silently.
- [common-1747][mid] Keep the own fields and the frames of a wrapped error that is not a Leyyo error
  (nvl-t485): the `causes` entry of a `node:net` error is only `{ name, message }`; its `code`,
  `errno`, `syscall`, `address`, `port` and its stack frames are lost from the log line (`BaseError.from`
  says they move to `sensitive`; the README does not say a `code` leaves the log).
- [common-1748][low] Name the class in `leyyo.core.decorator.conflict` and in "@Field() of x has no
  type yet" (nvl-t108, nvl-t172, nvl-t111): the conflict names only the member, and `where` points at
  the `__esDecorate` helper; the no-type fix suggests `@Field('Record<string, number>')` for a string
  field instead of an example of the field's own type.
- [common-1749][low] Give the 422 of the depth limit the path where the limit was passed (nvl-t219):
  it says `$.options.a`, the first level of the free object, and the depth only in `params.reason`.
- [common-1750][low] Say when an incoming `Correlation-Id` is replaced (nvl-t501): one that is not
  well-formed (2,000 characters, `<b>`) gets a new UUID with no log line, so the caller's id is in
  no line and no answer; log it at debug (cut and escaped) and write what "well-formed" means in the
  README of `@leyyo/core`.
- [common-1751][low] Fix the docs of the dropped-field warning (nvl-t350, nvl-t354): it is logged once a
  minute per DTO class and side (`EXTRA_LOG_MS`), not at each request; and decide whether a `null`
  for an optional boolean that is dropped (nvl-t201: 201 with the handler's default) is logged.
- [common-1752][mid] Let a middleware say that the nearest scope wins (user, 2026-12-03): app middleware
  (`pipeline.use`), class and method ones are added up today, so `@Timeout` on the app and on a
  method are two timeouts; a definition option (`scope: 'nearest'`) makes the method's replace the
  class's and the app's, as `@Public` already drops the security of its ancestors. Then check at
  the start which middleware may be used app-wide at all (authentication, language, rate limits,
  timeouts) and refuse the route-only ones there. No app-wide `@Public` (decided 2026-12-03): the
  usual default is security for the whole app with `@Public()` on the open routes.
- [common-1756][mid] Let readiness try a required connection that never opened instead of reporting it `UP` while idle (nvl-t687, nvl-t689): before the first statement a database that is down reads `UP` (200), critical or not; only the full report says `"connection":"idle"`.
- [common-1757][mid] Try an eager connection again at start before the start fails (nvl-t690): `SqlHost.connect` fails the start on the first `ECONNREFUSED` (exit code 1), while a database that comes up seconds later (a pod beside it) is common; a few tries with the backoff of `@leyyo/util-retry`, each logged, then the failure.
- [common-1758][mid] Fail the start when an `@Output` or `@Input` names a type no loaded module defines (migration finding 6): with the DTO module imported only as a type the application starts, and the first request is a 500 `leyyo.core.type.unknown`, `Unknown type "velo.shop.Bike"`; the start check of the handlers can resolve every named type once.
- [common-1760][low] Tell a queue job apart from a broker event in the call kind (nvl-t726): a queue worker's call kind is `event`, like Kafka's, so `PROPAGATION_TRUSTED_KINDS` cannot trust one and not the other.
- [common-1761][low] Do not warn about a key of an area the application does not use (nvl, context finding): `CACHE_REDIS_URL` in the environment raises the warning `leyyo.core.config.unmatched` in an application without a cache; a shared environment (a Kubernetes namespace, a `.env` of several services) holds such keys.

### From the ChatGPT review (taken over 2026-12-07)

- [common-1784][low] Pass the abort signal of a shared first open (`CONNECTIONS_OPEN_TIMEOUT_MS`) to the drivers of the SQL, document and broker families, as the cache host and the Redis drivers do: today only leyyo/cache-mono takes it, so a timed-out open of another family keeps its socket until the library's own timeout.
- [common-1785][low] Name the adapter whose close timed out in the data-source hosts (bucket, graphdb, search, timeseries, vector, widecolumn, cache): their shutdown gives up after `callTimeoutMs` with a warning that does not say which connection hung, unlike the messaging hosts.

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

- [app-4][imp] Build the config server in impala-rd, with how a service and the server prove who they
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

### From the nvl measurements (vs-nestjs session, 2026-12-03)

## broker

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

### From the ChatGPT review (taken over 2026-12-07)

- [broker-431][low] Say in the README of `@leyyo/broker` what happens before the activation: a pushed delivery answers an unacknowledged unavailable outcome so the platform retries, a pull driver defers its first receive on `activationOutcome`, and Kafka replaces a consumer after a retryable start failure in the same group (`docs/pitfalls.md` of leyyo/common-mono has the text).

### Stores (the user, 2026-12-07)

- [broker-433][low] Decide the inbox of a consumer: drop a second copy of a message by its
  `event-id` with a store of its own (`BrokerInboxRecords`, `docs/stores.md`) or through
  `@Idempotent` of `@leyyo/caller-idempotency`, which reads a key from the data today.

## bucket

### Impala products (user, 2026-12-03)

- [bucket-316][imp] Once impala-rd's file storage server is built, connect leyyo to it:
  leyyo/bucket-mono and leyyo/file-mono have the drivers, uploads and downloads, but no hook for a
  managing server (quotas, a catalog of the files), so ask the user where the leyyo/impala split
  lies when impala's side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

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
- [bucket-319][low] Give `putPart` (and the other writes) of `@leyyo/bucket` an abort signal passed to the driver's SDK call: leyyo/file-mono's chunked completion bounds a hung part write by its stall deadline (2026-12-10) but can only leave the write behind, which may still land late.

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

### Impala products (user, 2026-12-03)

- [caller-357][imp] Once impala-rd's gateway is built, let it fill the caller: the gateway writes
  the `Caller` header with `@leyyo/caller-gateway` and the services read it (`CallerFromGateway`);
  the leyyo side is built. Write the gateway side of `/behind-a-gateway/` (site-1). (the user,
  2026-12-03, through leyyo-site)

### From the notes (user, 2026-11-17)

- [caller-7][low] Put the **session store** behind a cache-aside layer with a negative cache
  (`SessionStore` of `session/src/store.ts` near 23, before `recordsSessionStore` of `@leyyo/caller-session-records`; g:cas.1.1, the user, 2026-11-17).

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
- [caller-216][low] Key the session store by the SHA-256 of the session id instead of the id itself (`workspaces/session-records/src/records-session-store.ts`, the table `leyyo_caller_sessions`), so a read-only leak of the database or a backup does not hand over live sessions; look up by the raw id as a fallback for one TTL.
- [caller-217][low] Keep signed-in sessions when the memory session store is full: it evicts the oldest record (`session/src/store.ts` near 138–147), so an attacker who opens 100,000 anonymous sessions that store something (a cart) signs everyone out; evict anonymous sessions first, or document the limit beside the warning it already logs outside a local run.
- [caller-218][low] Add an allow-list mode to the origin check (`allowOnly: 'known'`) and make a WebSocket upgrade require a known or local `Origin`: `CallerOriginCheck` refuses only `forbidden` hosts, and an upgrade is a GET (a safe method), so cross-site WebSocket hijacking is not covered.
- [caller-356][low] Refuse `Set-Cookie` (and `Authorization`) in `CALLER_IDEMPOTENCY_KEPT_HEADERS` of `@leyyo/caller-idempotency` at start: a replayed answer would hand one caller's cookie to another (found by common-1598, 2026-12-03; today in its `limits.md`, `answer-codec.ts:97`, and the JSDoc at `idempotency.config.ts:70` claims it is never kept).

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [caller-360][low] Decide whether `@Idempotent` may keep a 5xx (nvl-t566): a 500 after the side effect
  frees the key, so the retry charges again; the README now names the way around it (an outbox, or
  work that is idempotent itself); NestJS's chapter has `storeIf`.

### Stores (the user, 2026-12-07)

- [caller-361][mid] Attach the idempotency store with `IdempotencyRecords` (`docs/stores.md`)
  instead of `idempotency.use(...)`.
- [caller-362][mid] Attach the session store with `SessionRecords` (`docs/stores.md`) instead of
  `sessions.useStore(recordsSessionStore(...))`.

## cli

- [cli-727][mid] Show the context fields in `leyyo.manifest.json` and `leyyo list asl` (the user,
  2026-12-10):
  - Every field of a `defineAslRules` set gets its flags in the manifest: `propagate`, `pii`,
    `render`, `attribute`, `kinds` (today only name, type, optional, secret).
  - A field's type is written as its FQN; the properties of a DTO are never copied (they are in
    the DTO's own entry, maybe in another package's manifest). Only an unnamed inline type
    (`{ id: string }`) or a type without a manifest gets its shape inline.
  - A field marked `propagate` gets how it travels: its `baggage` key (`leyyo.core.Call.locale`),
    the encoding (percent-encoded JSON) and how an inbound value is taken (trusted or suggested,
    `PROPAGATION_TRUSTED_KINDS`). No separate propagation list: it is a filter of the fields.
  - `leyyo list asl` lists the fields with their flags; `--expand` opens a DTO type from the
    manifests (`--deps` already reads them), `--propagated` shows only what goes into `baggage`.
  - `leyyo doctor` warns on a field that is both `pii` and `propagate` (personal data in a
    header to every service, OpenTelemetry advises against it) and on a propagated type whose
    size has no bound (common-1790).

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
- [cli-705][low] Catch a decorator on the wrong target before the start (nvl-37, through the
  vs-nestjs session 2026-12-03): `@Get` on a class compiles with some TypeScript settings and fails
  only when the class is decorated. Add the check to `leyyo doctor` and the lint rules of
  `leyyo new` (route, `@Field`, `@Inject` decorators each on the targets they take).

### Moved from common (2026-11-22)

- [cli-32][low] Grow `leyyo convert nest` (user, 2026-11-08; the first version built 2026-11-20 in
  leyyo/cli-mono, named `convert` by the user since `migrate` is for data; the constructs of its
  list converted 2026-11-22) while the NestJS projects move to impala-rd: run it on them and turn
  every fix done by hand into a rule (cli-3). (Was common-4.)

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
- [cli-671][low] Record a parent with type arguments in `leyyo gen` (`cli-mono/workspaces/manifest/src/gen.ts` near 863 says "a parent with type arguments is not recorded yet", while common-mono `docs/type-reflection.md` near 222 describes it as working; found by the vs-nestjs session, 2026-12-02); fix the code, or the doc until it is built.

### Test containers (2026-11-28)

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [cli-709][low] Let `leyyo doctor` find controllers that no module imports (nvl-t509): `leyyo g
controller` / `resource` import the controller in `src/main.ts` since 2026-12-03, but one written
  by hand or moved is still served nowhere while `npm run check` passes and the doctor says healthy.
- [cli-710][low] Complete and underline the type names of `@Field('…')` in the editor (nvl-t537,
  nvl-t538, nvl-t539) through `@leyyo/cli-ts`: a misspelled `'leyyo.core.Intger'` or
  `'velo.shop.Extras[]'` is neither completed nor marked, and a decorator on a wrong target
  (`@Post()` on a field) is not underlined; `token<PriceList>(FQN.of(''))` offers the constant's
  name, not the type's.
- [cli-712][low] Name the full package in the fix of `leyyo.cli.start.which-app` when short names clash (nvl-t679): in nest-vs-leyyo-mono the fix reads `leyyo run -w leyyo`, a short name many workspaces share; `-w @leyyo/nest-vs-leyyo-migration-leyyo` works.

### From the ChatGPT review (taken over 2026-12-07)

- [cli-722][low] Keep `leyyo generate --dir` inside `src`: `folderOf()` joins the value onto `workspace.src(dir)` without checking the result (`workspaces/base/src/generate/kind.ts`, `workspace.ts`), so `--dir ../../x` writes a new file outside the workspace. Resolve it and refuse a path outside `src` (`leyyo.cli.generate.dir-outside`), on the real path, so a symbolic link does not escape either.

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

### From the ChatGPT review (taken over 2026-12-07)

- [columnar-252][low] Read the `sslmode` of a `connectionString` given in `.native(...)` for the transport report of the cluster mode of `@leyyo/columnar-redshift`, as sql-353 does for postgres: the string wins over `ssl` in pg, so `sslmode=disable` is reported as verified TLS.

## cqrs

### From the notes (user, 2026-11-17)

- [cqrs-2][low] `queue/src/cqrs-queue-worker.ts` near 94 calls `commands.receive(...)` without a
  `signal`, and nothing warns when a worker has no `authorize` (audit 3, L12, L17).

## delayed

### Impala products (user, 2026-12-03)

- [delayed-103][imp] Once impala-rd's delayed-queue server is built, connect leyyo to it: the leyyo
  side has `DelayedJobHook` (`finished` only); what else a managing server needs (the jobs waiting,
  cancel, retry) has no hook today, so ask the user where the leyyo/impala split lies when impala's
  side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

The delayed jobs of leyyo/delayed-mono (2026-11-25): one-off jobs at a time, in a store the
application attaches, tied to records; see its `docs/design.md`.

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [cli-706][low] List the routes of a controller on a rule in `dist/leyyo.manifest.json` (nvl-t135):
  it has `"routes": []` for them, and the start shows only a count.
- [cli-707][low] Record only the interfaces a DTO needs in `leyyo gen` (nvl types): every exported
  interface is recorded today, also those that are no DTO.
- [cli-720][low] Remove or flag the TODO line `leyyo g controller` writes above the class once a
  route has `@Public()` or another access decorator (nvl-t513, vs-nestjs 2026-12-04): it stays
  and nothing says it is out of date.

### Stores (the user, 2026-12-07)

- [delayed-107][mid] Attach the delayed store with `DelayedRecords` (`docs/stores.md`) instead of
  `delayedJobs.use(recordsDelayedStore(...))`.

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

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [doc-173][low] Describe an `@Input` typed by a type expression in the OpenAPI document (nvl-t137,
  nvl-t134, nvl-t191): `@leyyo/doc-openapi` 2.0.30 leaves out `parameters`, `requestBody` and the
  422 for `intersectionType(generic('Partial', Dto), toNode(IdDto))`, which the server validates;
  and writes an import body in place instead of a `$ref`.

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

## email

### Impala products (user, 2026-12-03)

- [email-288][imp] Once impala-rd's messages server is built, connect the mails to it:
  leyyo/email-mono sends through its drivers and has no hook for a managing server (templates, a log
  of what was sent, the provider chosen centrally), so ask the user where the leyyo/impala split
  lies when impala's side exists; the SMS side is sms-326. Write its site page. (the user,
  2026-12-03, through leyyo-site)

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

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [email-289][low] Keep one `Message-ID` over the retries of a mail (nvl-t613): every try makes a new one, so a receiver that took an earlier try gets the mail twice; derive it from the job's id (or a key the caller gives) and name it in the README.

## entity

Postponed on 2026-11-01 while designing (see `design.md`).

- [entity-815][mid] Mark the lookup tree in the OpenAPI document: `x-leyyo` of `GET {api}/lookup-nodes` says it is the lookup tree of the entity, and the description of each lookup option says that an empty value asks for the records without one, so the `tree` widget of `@leyyo/doc-types` can check the lookup it names (needs a way for `@leyyo/entity-http` to give an operation and a parameter their doc without depending on `@leyyo/doc`). The routes are built (`@leyyo/entity-http` 2.0.52, 2026-12-11): `lookupOptions` and `lookup-nodes` for an entity with a `@Filterable` `parent` relation to itself.
- [entity-816][mid] Tell a list whether the caller may create a record of the entity (asked by a UI client, 2026-12-10): a list-level `actions` next to `pagination` (`['create']`), the way each item's `_actions` says edit and delete; clone follows create.
- [entity-824][mid] Add the traits of an entity (the user, 2026-12-11): what kind of model it is, as a list (`@Entity({ traits: [...] })`, an option of `@Entity`, not a decorator of its own), since traits do not exclude each other. Only a trait that changes what runs is written; the others are derived from the fields and shown. `entityMeta` gives the list, written and derived together, and the OpenAPI document shows it in `x-leyyo` of the entity's schema. An entity without traits is a plain one. `standalone` (holds no relation) was dropped: it changes nothing, an entity without relations does no ref work already.
- [entity-825][mid] Add the trait `immutable` (entity-824): records that are never changed or deleted (a ledger, an audit log); no `PUT`, `PATCH`, `DELETE` or trash routes, the repository refuses updates and deletes, no trash, the cache may keep a record long. Not `historical`: `mode: 'historical'` already means how others embed it.
- [entity-827][mid] Add a polymorphic parent (the user, 2026-12-11): a record that is the child of records of several entities (comments of 20 tables), only by a URN (`urn:velo:order:7`), which names the entity; a type key with an id, or a bare UUID, is not supported (a UUID names no table, so a lookup, a cascade or a ref check would search all of them). Decided 2026-12-11 (the user):
  - Targets are open by default: every entity the service knows (its repositories and declared remotes) is one, so a new entity of the service is a target without rework; a URN of an entity it does not know is 422. A closed list (`targets: [Order, Product]`) narrows them; writes check the URN against it and the OpenAPI document lists them. Not open to unknown entities: their delete events could not be heard.
  - The delete of a parent follows the `onDelete` of relations (`keep`, `mark`, `cascade`), `cascade` by default as for a `parent` relation. `keep` leaves it to the developer, who listens to the target's `{entity}.record-trashed` and `.record-removed` events; nothing new for it. For `mark` and `cascade` the worker needs the delete topics of every target, also of entities that units loaded later bring (as it follows new repositories today).
- [entity-828][mid] Add `when: 'read'` to `@Derived` (the user, 2026-12-11; Airtable's formula field): a value computed from other fields while the answer is made, never stored (`@Derived((d) => yearsSince(d.birthDate), { from: ['birthDate'], when: 'read' })` gives `age`). Computed only when the answer holds the field (`fields`, a view); `from` is read even when `fields` names the derived field alone; `readOnly` in the OpenAPI document, ignored in a write body; with `@Filterable` or `@Sortable` a developer error (the store has no value to filter or sort by). One decorator for computed values: the other `when` values store them as today. `@Rollup` takes the same `when` (the user, 2026-12-11: one way for both to say stored or not): `read` is never stored, `always` is stored and computed again when a source changes. The defaults differ on purpose (the user, 2026-12-11): `always` for `@Derived`, so a `@Derived` without `when` stays stored, and `read` for `@Rollup`.
- [entity-829][mid] Add `@Rollup` with `when: 'read'` (its default), computed while the answer is made (the user, 2026-12-11; Airtable's rollup and count fields): an aggregate of the records of another entity that point to this one, `@Rollup(() => Product, { via: 'catalog', where: [{ name: 'isActive', op: 'true' }], fn: 'avg', name: 'price' })` (the active products' average price of a catalog); `where` is a filter's, without `orderBy`; `fn` one of the report's (`count`, `sum`, `avg`, `min`, `max`). A page is computed with one report per rollup field, grouped by `via` over the page's ids (as `hasChildren` of `lookup-nodes`), never a read per record. In a list only when asked (`fields`, a view), in `GET /:id` by default. It goes through the repository's report, so the field rules and the record rules of the caller hold. No filter or sort by a rollup (the store cannot do it).
- [entity-830][mid] Store a rollup (`@Rollup(..., { when: 'always' })`, the `when` of `@Derived`; after entity-829; the user, 2026-12-11): the definition stays, the value is a field of the record; `insert` and `if-empty` mean nothing for a rollup and are a developer error. The rollups are gathered on their target (the entity of the counted records), and every insert, update and delete of a target record computes the rollups of the records it points to again, simply (the whole aggregate, not a step): of the old and the new `via` when an update moves it, and also when it starts or stops matching the `where`. After the write, through the entity's events, so a remote target counts too; two writes at once end with the last count.
- [entity-746][acc] Run `recordStoreSuite` of `@leyyo/record-testing` and the feature store suites on it (webhook, lock, caller idempotency and sessions, scheduler, delayed, file-chunked, flow) on Cosmos DB, Firestore and DynamoDB once an account is at hand (`DOCUMENT_COSMOS_*`, the Firestore and DynamoDB keys); memory, PostgreSQL, MySQL, SQL Server, Oracle, MongoDB and Couchbase pass (2026-12-02). Then drop their "not yet run" notes in the READMEs of the record stores. (Was entity-712.)
- [entity-713][low] Add `entityContext.isolationValues()` to `@leyyo/entity`, the isolation values of the current call (never the identity), and drop the three ~20-line copies of that capture in flow-entity, flow-saga and delayed-entity (`entityJobIsolation`), found 2026-12-02 by common-1594.
- [entity-654][low] Fill `UnitDimension` (`@leyyo/entity-types`, a placeholder since 2026-11-30, the user): a decorator like `@Exchange` that stores a quantity in every unit of its kind (`{ unit, quantity, values }`, no day of rates: units convert at fixed factors), with the unit lists and their factors (weight, length, volume, ...).
- [entity-628][low] Say a required field is required in the 422 of an insert: a missing required `Integer` field is reported as "Expected leyyo.core.Integer | undefined at $.bikes" (the insert input is checked as a partial type), and the `| undefined` misleads; report the field's own type, or a missing-field error (found by leyyo-site, 2026-11-27).

- [entity-604][low] Read lookups with only the lookup fields: `Repo.lookups` (`workspaces/base/src/repo.ts` near 2606) reads them through `_getMany`, so the SQL store selects the whole `d."value"` although `lookupSelect()` (near 1165) exists and the store can cut records in SQL (found by leyyo-site, 2026-11-26).
- [entity-605][low] Fix the JSDoc of `select` (`workspaces/base/src/repo.ts` near 199): it says views need whole records, but views on picked records work (the site's portions-pairs-fields example) (found by leyyo-site, 2026-11-26).
- [entity-648][low] Decide the edge side of entity-mono's loops and stores (2026-11-28:
  `connectionScope` and `EntityLoop.tick` on `scheduledRounds` are built): under
  `isolateBackgroundWorkHost`, should started loops (outbox relay, trash purge) still run their own
  loop (waits due at `runDue`) or only through `tick`; should `tick` be required on `EntityLoop`;
  which entity adapters run `request` (with common-218) and whether `RecordStoreHost` opens a
  request-scoped store per request (with sql-23).

### Later

- [entity-6][acc] Run **Cosmos DB partitions per isolation** on an account (built offline on 2026-11-13:
  `.isolationKeys(true)` and `cosmosEntityPartitions.partitioner`, design 6.1): the repository
  tests of `workspaces/base` on `DOCUMENT_COSMOS_ENDPOINT` with both on, and a way to move the
  documents of an existing store to the keys that start with the isolation. (the user, 2026-12-02: acc, needs a Cosmos DB account)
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
- [entity-730][low] Answer MySQL's limit on a regular expression as a client error: an expression of the linear subset (entity-718) against a very long text ends with `Timeout exceeded in regular expression match` (`SqlDatabaseError`), a 500 (seen 2026-12-02 with `/^a*a?a?a?a?b$/` against 200 000 characters); map it to `StoreRegexLimitError` in the SQL adapter, which `list` and `report` already answer as `InvalidFilterError` (MongoDB's `DocumentRegexLimitError` is mapped since 2026-12-02, entity-t747, entity-t748). MSSQL, Oracle, Cosmos DB and Couchbase not run with it.
- [entity-731][low] Search of a caller with hidden fields (entity-719, `EntityIdSearch.hidden`): (1) `searchIndexHook` searches the fields one by one (`{index}_fields`), so a text whose words stand in two visible fields finds nothing; an engine that can limit a query to fields would keep them together; (2) a hook of the application or a server behind a transport that ignores `hidden` still answers by hidden texts, and the repository cannot see it: let an answerer say that it narrows (a flag on the hook, a field of the answer) and refuse the `query` otherwise; (3) the texts by field are written only while a security package is installed, so installing one later needs `repo.reindex()` per entity: say so at start (a developer warning) or write them always.
- [entity-745][low] Judge the outbox relay's claims by the store's clock: `OutboxRelay._claim` uses `Date.now()` of the pod, so pods with skewed clocks disagree on when a claim ended, unlike the records stores that take `now()` of the store (found with lock-2, 2026-12-02).
- [entity-759][low] Make `MemoryRecordStore` (`@leyyo/record/testing`) usable without `.connect()`, or fail its first call at once with a developer error naming the fix: without it the first test timed out after 5 s and the next one failed with `StoreUnavailableError` (ensureCollection) (AI first hour, 2026-12-03, task job).

### Impala products (user, 2026-12-03)

- [entity-760][imp] Once impala-rd's search product is built, connect the entities to it: the
  search documents sent after every write (`documentUpserted`, `documentDeleted` of `EntityHook`,
  over a transport on `entity.{event}`) and the id search answered there (`entity.search-ids`); the
  leyyo side is built. Write its site page. (the user, 2026-12-03, through leyyo-site)
- [entity-761][imp] Once impala-rd's history product is built, connect the updates to it: there is
  no hook set for it; the attach point is the lifecycle events every write puts in the outbox
  (`record-updated` and the rest, with the `@InHistory` fields), which leyyo/history-mono reads
  today from their topics; decide then whether history-mono stays as the reference service. Write its site page. (the user, 2026-12-03,
  through leyyo-site)
- [entity-764][imp] Once impala-rd's trash server is built, connect leyyo to it: leyyo has no hook
  for it today; leyyo's own trash component is planned (entity-24, not built), and an outside server
  can only read `record-trashed` / `record-removed` from the lifecycle topics; ask the user where
  the leyyo/impala split lies when impala's side exists. Write its site page. (the user, 2026-12-03,
  through leyyo-site)

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [entity-775][low] Compare a `_revision` in the body of a `PUT` instead of dropping it (nvl-t706): a body with `_revision: 1` replaces a record at revision 3 (200), with only the warning of the dropped field.
- [entity-776][low] Name the current revision in a 409 and a 412 and answer an `ETag` (nvl-t707): the params are `{ entity, id }`, so a client must read the record again to know what it lost to.
- [entity-778][low] Write several records in one transaction, and change many records in one write (nvl-t647, nvl-t649): after a failed second write the first stays with its history entry; a discount is a loop of `update`.
- [entity-779][low] Decide what the history keeps of a changed field without `@InHistory` (nvl-t645): it is named in `fields` with no values, and the created entry leaves it out.
- [entity-791][low] Index the trash list (after entity-774, 2026-12-04): `repo.listTrash` filters
  on the isolation and `_trashId` and sorts by `updatedAt`, but `entitySchema` indexes only
  `_trashId`, so a large trash is sorted without an index.
- [entity-792][low] Retry `trash` and `remove` without a revision on a store's transaction
  conflict (a Mongo write conflict), like `update` and `replace` since entity-777 (2026-12-04).
- [entity-793][low] Fix entity-t416 and entity-t419 on `ly-postgres` and `ly-mongo`, and
  entity-t635 on `ly-postgres` (found 2026-12-04; they fail without the changes of that day too).
- [entity-794][mid] Stop the retry of entity-777 from hiding a lost update (nvl-t716, vs-nestjs
  2026-12-04): a handler that reads, computes `stock - 1` and calls `repo.update(id, { stock })`
  without a revision now gets 20 x 201 for 20 sales at once and stock 99 (19 lost, no error);
  entity 2.0.72 answered most with 409. `requireRevision` covers only the HTTP and GraphQL routes.
  Needs the user's decision: keep last-write-wins and say it loudly, let `requireRevision` cover
  the repository, or retry only a conflict of the repository's own read (not a caller's stale value).
- [entity-795][low] Say in the README that the retry of an unconditional write is bounded (nvl-t719):
  50 writers at once give 1-2 x 409, 100 give 12-16 x 409 `RevisionConflictError` though no
  revision was sent; nothing is lost.
- [entity-780][mid] Make the tables of `@leyyo/protect` in `LEYYO_TASK=entity.schema` before its bootstrap hook reads them (nvl-t657): on an empty schema `ProtectionHost.load` fails with `relation "protection_keys" does not exist`, so the deploy step cannot make the table it needs.
- [entity-781][mid] Plan the tables of every entity in `entity.schema`, also of a repository nothing constructed yet (history finding 3): only `outbox` and `protection_keys` were made, and the first write failed until `BikeRepo` was `@Injectable({ eager: true })`.
- [entity-782][low] Show in the README how `main.ts` hands an injectable handler to `new OutboxRelay({ handlers })` (history finding 8): `inject()` throws there and `registry.get(HistoryKeeper)` does not type-check; `container.get(HistoryKeeper)` works.

### From the ChatGPT review (taken over 2026-12-07)

- [entity-799][low] Stop logging the raw ids and the isolation of `repo.across()` at `info` (`workspaces/base/src/repo.ts`): with `ids: 'given'` an id can be personal data (an email, a phone number) and the log masks only the fields it knows. Log the entity, the count, the caller and the isolation scope's names; put the ids at `debug`, or as a keyed digest when a correlation is needed.

### Records contract (the user, 2026-12-07)

### Outbox (the user, 2026-12-07)

- [entity-800][mid] Move the outbox relay of `@leyyo/entity` onto the engine of `@leyyo/outbox`
  through an `OutboxStore` of its store (the contract and `outboxStoreSuite` are built), keeping
  its event shape and the order by record revision; the last step of the outbox work.

## file

- [file-236][mid] Lower the CPU of a chunked upload (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): 2.6 s / 5.4 s against tus 474 / 923 ms, about 81–84 ms of CPU a chunk against 16; a small request while chunking waits 7–8 ms against 2.
- [file-233][mid] Keep the bytes of an open chunk on a graceful stop (vs-nestjs, nest-vs-leyyo-mono b4b470f, `@leyyo/file-chunked` 0.2.14 with the sample's file store, 2026-12-10): a SIGTERM while a chunk is arriving waits 9.0 s, exits 0, and after the restart `HEAD` answers the last whole chunk (24 MiB), although a connection cut at the same point keeps those bytes (nvl-t876); end the open chunk as a cut does before the process stops (one run by hand, not in the suite). SIGTERM between chunks exits in about 7 ms with nothing lost (nvl-t983); NestJS was still running 40 s after the signal.
- [file-234][mid] Keep the bytes of an open chunk across a kill (vs-nestjs, nest-vs-leyyo-mono b4b470f, `@leyyo/file-chunked` 0.2.14 with the sample's file store, 2026-12-10): SIGKILL 4.8 MiB into the fourth 8 MiB chunk, and after the restart `HEAD` answers 25165824 (the last whole chunk), so the client sends the 4.8 MiB again; tus answers 30198988, the byte the client stood at (nvl-t984 against nvl-t986). No data is lost and the files are equal; the cost is at most one chunk sent again. Needs the store to write an open chunk as it arrives (a file store, file-231).
- [file-231][mid] Add a chunk store on the file system to leyyo/file-mono (`@leyyo/file-chunked`,
  like tus's FileStore): the upload records and chunks in a folder, durable across restarts, for a
  service without a database; `memoryChunkStore()` is refused in production
  (`leyyo.file.chunked.memory-in-production`), so today such a service has no store for chunked
  uploads (vs-nestjs large-upload, 2026-12-10; the user set mid). Say in its docs that pods share
  it only on a shared volume.
  - The sample of vs-nestjs had to write its own: 252 lines over the 17 calls of `ChunkStore`, a
    queue per upload, write-then-rename; it keeps the record and the waiting chunk, and survives
    SIGTERM and SIGKILL (the upload resumes at its offset). It is
    `workspaces/large-upload/leyyo/src/videos/file-chunk-store.ts` in nest-vs-leyyo-mono;
    `@tus/file-store` needs none of it.

### Impala products (user, 2026-12-03)

- Measured with the sample's store (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): tus is about five times faster (1000 MB in 942 ms against 5.3 s; per 8 MiB chunk about 44 ms and 80 ms of CPU against 8 ms and 16 ms) and 117–129 MiB lower at the peak; find where the time of a chunk goes (copies, the checksum, the store's writes).
  - Also (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): three uploads at once 6.9 s against 1.0 s; peak RSS 478–501 against 349–384 MiB.
- [file-173][imp] Once impala-rd's export product holds code, connect leyyo to it: leyyo/file-mono
  writes downloads (`xlsx`, chunked) inside a service and has no hook for an export run elsewhere,
  so ask the user where the leyyo/impala split lies when impala's side exists. Write its site page.
  (the user, 2026-12-03, through leyyo-site)

The flows of files over HTTP: a new monorepo, leyyo/file-mono (the user, 2026-11-26). It builds on `@leyyo/server` (the routes) and `@leyyo/bucket` (where a file ends), and holds the upload rules and the probe too: `@leyyo/bucket-upload` and `@leyyo/bucket-probe` moved here as `@leyyo/file-upload` and `@leyyo/file-probe` (the user, 2026-11-26). bucket-mono keeps the storages only.

- [file-2][low] Move the temp-folder storage of uploads (server-375) to share its code with file-1 if both need it, one copy.

### From the ChatGPT review (taken over 2026-12-07)

- [file-175][low] Make the per-caller limit of `@leyyo/file-chunked` atomic: `countActive` and then `create` (`workspaces/chunked/src/upload-flow.ts`, `store.ts`) let concurrent posts of one caller all see a count under the limit (10 by default) and all open an upload. Reserve the slot in the store (a conditional insert or a transaction) and give it back when the multipart start fails.

### Stores (the user, 2026-12-07)

- [file-181][mid] Attach the chunk store with `ChunkedRecords` (`docs/stores.md`) and let
  `ChunkedUploader` name it instead of taking the store in `.store(...)`.

## flow

### Impala products (user, 2026-12-03)

- [flow-265][imp] Once impala-rd's flow engine server is built, connect leyyo to it: leyyo/flow-mono
  runs flows and sagas inside a service (`engine`, `saga`, `saga-temporal`) and has no hook for a
  managing server (the flows running, their history, a restart), so ask the user where the
  leyyo/impala split lies when impala's side exists. Write its site page. (the user, 2026-12-03,
  through leyyo-site)
- [flow-266][imp] Once impala-rd's state machine server is built, connect leyyo to it:
  `workspaces/fsm` of leyyo/flow-mono defines machines and their docs (`machine-json`,
  `machine-docs`) and has no hook for a managing server, so ask the user where the leyyo/impala
  split lies when impala's side exists. Write its site page. (the user, 2026-12-03, through
  leyyo-site)

The flows of leyyo/flow-mono (2026-11-25): `@leyyo/flow-fsm`, `@leyyo/flow-saga` (moved from
leyyo/saga-mono), `@leyyo/flow-entity` and the planned flow engine; see its `docs/design.md`.

- [flow-216][low] Let `move()` of the entity machines (`workspaces/entity/src/entity-machines.ts` near 80) return `Stored<D>` like the repository methods (entity 2.0.44), so callers need no cast (found by leyyo-site, 2026-11-26).
- [flow-263][nth] Wait for the same event several times in one wait (the user, 2026-12-03): a `count` on `SagaWait` (`waitFor: { event, key, count, timeoutMs }`, `workspaces/saga/src/saga.ts`) and on the `Wait` node of the engine (`workspaces/engine/src/logic-nodes.ts`, `_runWait`); the step's result or the node's output is then the list of the data of the signals, in the order they came, and the timeout says how many came. Today it takes a `Foreach` or `While` around a `Wait` in the engine, and one waiting step per event in a saga. Decide first whether two signals with the same data count twice (a sender that retries) or need an id of their own.
- [flow-264][nth] Match a waiting run by a condition on the signal's data beside its key (the user, 2026-12-03): a `where` on `SagaWait` and on the `Wait` node, in the filter operators of `pag` (data, never a function: the run is kept in a store and another pod may take the signal), checked after the runs are found by the key (`saga-waits.ts` `signal`, `flow-engine.ts` `signal`); a signal that does not match leaves the run waiting. Today the sender checks before it signals, or an `If` node after the `Wait` does, which cannot go back to waiting without a loop.

### From the ChatGPT review (taken over 2026-12-07)

- [flow-268][low] Give connectors an `AbortSignal` that the step's timeout aborts: a connector keeps running after its step timed out and only the retry knows (`workspaces/engine/src/step-runner.ts`), so a remote call has no way to stop. Pass the signal in the connector's call and document the step's key as the remote side's idempotency key (`docs/pitfalls.md` of leyyo/common-mono).

### Stores (the user, 2026-12-07)

- [flow-269][mid] Attach the stores of the flow engine with setups (`docs/stores.md`): runs,
  blueprints, tasks and tables (`FlowRecords`, the stores of `@leyyo/flow-entity`) instead of
  `flowEngine.use({ ... })` and `flowTasks.use(...)`.
- [flow-270][mid] Give the saga's `RunStore` a records backend and a setup (`docs/stores.md`):
  today it is kept in memory only (`sagas.use({ ... })`).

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

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [history-44][low] Offer the history store and reader as packages (history finding 1): only `@leyyo/history-contracts` and `-types` are on the registry, `@leyyo/history-service` is a private application that needs a broker; on PostgreSQL alone the handler, the table and the route are written by hand.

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

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [http-322][low] Let the README's idiom pass typescript-eslint (nvl contract):
  `remote.one({ orderId })` and plain rows where the contract names DTO classes fail
  `no-unsafe-class-instance-assignment` (22 reports in nest-vs-leyyo-mono). Either the remote types
  take a plain shape of the DTO, or the README says what to write.
- [http-323][low] Check whether the other errors of a call carry `url`, `durationMs` and
  `durationKind` to the caller when a handler passes them on (nvl-t151): a revived error keeps
  them in `$` params, but a status error of an unknown body is built with them as
  plain params.

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [http-324][mid] Pass the call's `ctx.signal` to an outgoing call by default (nvl-t547, nvl-t543): the
  client reads the call's deadline (`Request-Timeout`) from the context but not its signal, so a
  `@Timeout` or a client that left does not cancel a call that got no `signal`; the docs say "a
  handler that waits on something long passes it on". A canceled call after the caller went away
  is logged at debug since core 2.0.162 (nvl-t549).

## i18n

- [i18n-141][mid] Take the variations of a read from the call's context fields, the way log-69 takes levels (the user, 2026-12-11): today the application writes a function (`variations: () => ({ tenant: [currentTenant()] })`); instead it names the dimensions by the fields of the `defineAslRules` sets, `variations: { tenant: 'tenant.id', device: 'client.device' }` (a primitive by its value, a DTO by a dotted path), and the client reads them from the call, once per call, kept in its context. The function stays for what no field holds.
  - A `secret` field can't be a dimension (a developer error at setup): its value would go into the query of the read.
  - A `pii` field is a developer error too, and so is a field whose values are unbounded (`user.id`): every value would be a variation of its own in the client's cache and on the text server.
  - A dimension on a `propagate` field gives the same texts in every service the call passes; on another field only where the call enters, which `leyyo doctor` warns about (with cli-727's flags in the manifest).
  - A call without the field reads without that dimension, as today without a value.

- [i18n-2][low] Add plural texts: a text that takes a `count` and has one form per plural category of
  the language (`one`, `other`, and `few`, `many`, `two`, `zero` where the language has them),
  chosen with `Intl.PluralRules` ("1 order" / "3 orders"; Turkish needs one form, Arabic six).
  Asked on 2026-11-13 while writing the helpers of leyyo/template-mono.
  - The catalogs, `texts.find` of `@leyyo/common-i18n` and the `t` helper of `@leyyo/template`
    (`TemplateHelpers`) take it together; the export format of the catalogs carries the forms.

### From the notes (user, 2026-11-17)

- [i18n-3][low] `void listening.then((l) => l?.stop())` in `client/src/text-hub.ts` near 303 has no
  `.catch` (audit 3, 1.10).

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [i18n-140][mid] Decide what `callLanguage.set` does with a language the service does not accept, in a worker (nvl-t616): it throws `leyyo.core.language.invalid` and the job is tried four times without a mail; either negotiate it (`languagePolicy.negotiate`, the nearest accepted language) or keep the throw and say in the READMEs of the queue and the template that a worker negotiates first.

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

### Impala products (user, 2026-12-03)

- [llm-310][imp] Once impala-rd's AI product (LLM, MCP) holds code, connect leyyo to it:
  leyyo/llm-mono calls the models inside a service and has no hook for a managing server (keys,
  budgets, prompts kept centrally), so ask the user where the leyyo/impala split lies when impala's
  side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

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

### Stores (the user, 2026-12-07)

- [lock-47][mid] Attach the lock stores with setups (`docs/stores.md`): `LockRecords` and
  `LockCache` (`.create(name?).configure({ store | cache }).attach()`), `locks.attach(name, store)`
  and `locks.attachMemory`; drop `locks.use(...)`, `recordsLockStore` and `cacheLockStore`.

## log

- [log-69][mid] Add levels per call, by the call's context fields (`@leyyo/log-levels`; the user, 2026-12-11): a call whose context matches gets a more verbose level in every logger, with no logger name or FQN in the rule ("debug for the calls of tenant 42", "trace for this user's requests").
  - A list of its own beside the name rules: `logLevels.ota.setCallLevels([{ when: { 'tenant.id': '42' }, level: 'debug', ttlMs }], { actor, reason })`, in code `logLevels.setCallLevels`, in the environment `LOG_LEVELS_CALL=tenant.id:42=debug`. `when` names fields of the `defineAslRules` sets: a primitive by its value, a DTO by a dotted path (`user.id`); all conditions hold (AND), a list of values means one of them.
  - Matched once per call, when its context is made; the result is one level in the call's context, and a line uses the more verbose of its logger's level and the call's. Several matching rules: the most verbose. No call rules: no level in the context and no extra step on a line.
  - Only more verbose, never quieter (a context can't hide a tenant's lines); the audit loggers (`leyyo.audit` and below) are left out, as for OTA.
  - `ttlMs` is required, with an upper bound; an optional `sample` (0 to 1) turns it on for part of the matching calls, decided where the call enters and carried in `baggage`, so one call has one level in every service.
  - A `secret` field can't be a condition (a developer error, a rejected OTA entry); a `pii` field's value is kept as a hash, so the audit line of the change holds no personal data. A change is written through `leyyo.audit.LogLevels` before it applies, and counts in the OTA limit of 1000 rules.
  - A rule on a `propagate` field holds in every service the call passes; on another field only where the call enters, which `leyyo doctor` warns about (with cli-727's flags in the manifest).
  - The logger area of `@leyyo/app-hub` carries the call rules like the name rules.

### Edge readiness (user, 2026-11-22)

- [log-6][low] Add a `ConsoleWriter` provider for runtimes without `process.stdout` (`docs/edge.md`, "After 1.0").

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [log-66][low] Decide what the request lines say (nvl-t788, nvl-t791): the access line (`SERVER_SHOULD_LOG_ACCESS`, off by default) has the status, the handler's own line has none, and a 422 is logged only at debug (`handler refused the call`); a status on the handler's line, or the access line on by default with `log-ecs`.
- [log-68][low] Complete `ecs.buildTemplate()` (nvl-t799): it lacks `messaging.destination.partition.id` and `messaging.kafka.offset`, and returns no template name or index pattern.

## migrate

- [migrate-1][low] Register `$testReset` of `createStepBooks` with `testResets` of `@leyyo/core`, as
  the pools do, so the steps of one test app go with `app.stop()` and a later app may define the
  same version (`leyyo.migrate.duplicate-version` today) (found by the site session).

### Edge readiness (user, 2026-11-22)

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [migrate-27][low] Add what a team coming from TypeORM looks for (nvl-t666, nvl-t671): a `leyyo generate` kind for a migration, a list of pending steps and a dry run; a `down` only if the forward-only design is reopened.
- [migrate-29][low] Warn in every process when the history has steps the code does not (nvl-t675): `An applied step no longer exists` shows only where the migrations run, so a pod of an older image says nothing about a schema ahead of it.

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

- [nvl-75][mid] Measure the first minute on a function-shaped machine (the user, 2026-11-27, through the vs-nestjs session: "yada ilk 1 dk, çünkü serverless'te önemli olan o"). The developer machine is measured (2026-12-10, `workspaces/first-minute` of nest-vs-leyyo-mono, `results/first-minute-2026-12-10.json`); left: the same command in a container with one vCPU and 512 MB, then 1024 MB (`docker run --cpus=1 --memory=512m ...`, `--suffix linux-512m`; the README of the topic has the command), about 80 minutes each or more, and its tables in the README and on the site. Lambda's own init and snapshotting are not measured unless a real Lambda can run.
- [nvl-6][mid] A fourth round of scenarios for the advantages only asserted today (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`): duplicate framework copies (`packageGuard` against two `@nestjs/core`); translated validation messages; the raw body next to the parsed JSON for a webhook signature; config validation reporting every error at once, and config apart from `process.env` in tests; the size of a test's setup (override one provider); `forRoot`/`forRootAsync` against the provider chain; an `APP_GUARD` in a feature module turning global; WS and SSE listener cleanup; a remote error revived as its class across services (Nest: a plain `HttpException` or axios error). Nest as its docs say, real processes, every disproved claim reported. Overlaps nvl-35 (two services, one using the other's SDK).
- [nvl-7][acc] Turn on the CI of the scenarios (the schedule and push triggers commented out in `.github/workflows/scenarios.yml`) once the leyyo packages are on a registry GitHub Actions can reach (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`). (the user, 2026-12-02: acc, needs an npm publish)
- [nvl-822][low] Measure Kafka partitions handled at once (proposed by the vs-nestjs session, 2026-12-03, from the nvl-8 re-run: the rows A22 to A24 of `workspaces/messaging` use one key on one partition, so nothing measures broker-8's partition reader): a failing message that retries on one partition and a good one on another, is the good one handled while the first still retries, and does the order within each partition hold; Nest as documented (`@nestjs/microservices` on kafkajs) plus the usual community row; real processes on `ly-kafka-test`, a new test id.
- [nvl-66][mid] Measure a soak test: one hour of steady load; does the RSS grow? (proposed by the vs-nestjs session, set to mid by the user's "hepsine mid yaz", 2026-11-27). Nest as documented plus the community row, real processes, the code counted; for each step, what is checked automatically and what silently breaks if forgotten; where Nest has no such feature, the row says so and what it would take; rows where Nest is equal or ahead reported. Results go to leyyo-site and the vs-nestjs session.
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

## outbox

Decided by the user, 2026-12-07: an outbox area of its own in leyyo/outbox-mono (not in leyyo/core),
attached like a data source, several by name; queue and entity move onto it, entity last.

- [outbox-3][mid] Let `@leyyo/outbox-sql` claim with `FOR UPDATE SKIP LOCKED` on PostgreSQL and
  MySQL 8 instead of one conditional update per message, when a measurement shows the claims cost.
- [outbox-5][mid] Write `@leyyo/outbox-document` on a connection of leyyo/document-mono, in the
  write's transaction; a driver without transactions is refused at attach.
- [outbox-63][mid] Make `core.schema --dry-run` show the outbox table (nvl-t620): with the table missing it printed `outbox --dry-run: nothing changed`, so the plan of the step sees no SQL outbox there (`outboxes.planSchema` walks the attached outboxes; check whether `leyyo run` attaches them before the step). The start check is done (`leyyo.outbox.missing-table`, outbox 2.0.5, outbox-sql 0.1.4); the table still has no schema or env key.
- [outbox-64][mid] Wake the relay when an SQL outbox write commits (nvl-t618: median 630 ms from the answer to the delivery, against 6-32 ms adding the job directly): register `tx.afterCommit(() => relay.wake())` in the SQL store's write, as the memory store wakes it, and `NOTIFY` in the same transaction for the other pods (PostgreSQL delivers it at the commit), with `OutboxSettings.intervalMs` kept as the fallback.
- [outbox-65][mid] Keep the README's promise for the queue target: a relayed job sent twice (its row's delete failed, another pod sent it again after the lease) runs twice today (nvl-t619), since `enqueue` takes no key from the outbox id while `emit` and `call` do. Give the job the outbox id as its unique id (BullMQ `jobId`, a pg-boss id or a key that holds until finished), or let the worker drop a job whose `event-id` it finished; where pg-boss runs on the record's PostgreSQL, consider inserting the job in the caller's transaction with no relay.

## payment

### Future providers (2026-11-21)

- [payment-2][np] Add the Turkish banks' virtual POS (Garanti BBVA Sanal POS, İş Bankası Sanal POS, Yapı
  Kredi Posnet) only if a model without card data on the server appears: their 3-D Secure models
  post the card number, the expiry and the CVC from the merchant, which decision 4 rules out (PCI
  DSS beyond SAQ A). Their cards are taken through Craftgate and PayTR meanwhile.
- [payment-4][acc] Add an Alipay+ (Antom) driver: its requests carry `client-id`, `request-time` and
  `signature: algorithm=RSA256, keyVersion=…, signature=…` (SHA256withRSA of
  `<METHOD> <URI>\n<client-id>.<request-time>.<body>` with the merchant's private key), headers of
  their own that `HttpClient` can send; answers and notifications are checked with Antom's public
  key. Needs an Antom merchant account. Alipay is also a method of Stripe and Adyen. (the user, 2026-12-02: acc, needs an Antom merchant account)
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
- [payment-23][acc] `@leyyo/payment-razorpay`: Orders with a `client` action for `checkout.js`, and its S2S
  payment APIs if they open without Razorpay's approval; check three-decimal currencies (KWD, BHD,
  OMR) on a test account. (the user, 2026-12-02: acc, needs a Razorpay test account)
- [payment-24][low] `@leyyo/payment-mercadopago`: the identification types of each country for
  `nationalId`, and its newer Orders API (`/v1/orders`).
- [payment-25][low] `@leyyo/payment-paddle`: catalog prices and Paddle customers (`ctm_`), and a pinned
  `Paddle-Version`.
- [payment-26][acc] `@leyyo/payment-craftgate`: check on a sandbox account what its login-only docs hide
  (the statuses of errors, the unit of `eventTimestamp`, `payloadId` of each event, `returnBackUrl`,
  the unit of `ttl`, the page language, cancel through the refund API, a partial `paidPrice` on
  post-auth), then map `expiresAt` to `ttl` and `locale`; partial refunds of payments with several
  transactions; 3-D Secure on `create` (`3ds-init`, `3ds-complete` and its callback hash). (the user, 2026-12-02: acc, needs a Craftgate sandbox account)
- [payment-27][acc] `@leyyo/payment-paytr`: show pending and failed payments in `get` once PayTR documents
  them (they read as not found now), its bank-transfer iFrame, and check on a test store whether a
  reused `merchant_oid` is refused and the texts of its errors. (the user, 2026-12-02: acc, needs a PayTR test store)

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

### Stores (the user, 2026-12-07)

- [protect-60][mid] Attach the key store with `ProtectEntity` (`docs/stores.md`) instead of
  `dataProtection.configure({ store: new EntityKeyStore() })`.

## pubsub

- [pubsub-186][low] Add push delivery to pubsub-mono as broker-mono has it since 2026-11-28
  (`docs/edge.md` E10; broker's `listeners.useMode('push')`, `listeners.deliver`, `DeliveryOutcome`,
  `RetryMode`; queue's `workers.deliver`), following the shared messaging rules; mqtt has no push
  model.

### From the notes (user, 2026-11-17)

- [pubsub-2][low] NATS reconnect loop (`nats/src/nats.ts` near 183): when `open()` is reached by another
  path (the core probe) while the loop waits, the loop sees `isConnected` and exits without
  subscribing the listeners again (deep audit).

### From the ChatGPT review (taken over 2026-12-07)

- [pubsub-220][low] Say in the README of `@leyyo/pubsub` that the start is an at-most-once gap: a subscriber may be registered before the activation but drops what its callback receives until the start succeeds, and a pushed delivery is counted `dropped` then; a subscriber that must replay uses a durable transport (`docs/pitfalls.md` of leyyo/common-mono).

## queue

### From the notes (user, 2026-11-17)

- [queue-8][low] bullmq throws a bare `BaseError` (`bullmq/src/bullmq.ts` near 406); give it a class
  (g:err.1.2).

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [queue-277][low] Shorten how long the job of a killed pg-boss worker waits on the defaults (nvl-t612): it waits for `QUEUE_PGBOSS_JOB_TIMEOUT_MS` (15 minutes); the test passes only with `QUEUE_PGBOSS_HEARTBEAT_SECONDS=10`. Turn the heartbeat on by default, or name it in the README.
- [queue-279][low] Show the caller of a dispatcher in the README (signup-email finding 10): an object literal as the job's data fails `@typescript-eslint/no-unsafe-class-instance-assignment`, so the sample builds the input instance.
- [queue-289][low] Run the outbox of `.outbox({ sql })` on SQL Server, Oracle and Spanner (after
  queue-278, 2026-12-04): only PostgreSQL, MySQL and SQLite have its statements and DDL.
- [queue-290][low] Let the outbox relay run in edge ticks (`scheduledRounds`), as `EntityLoopHost`
  does (after queue-278, 2026-12-04): today `QueueHost` starts it as a loop at bootstrap.
- [queue-291][mid] Create the outbox table at the start, not with the first job (nvl, vs-nestjs
  2026-12-04): on a database without `leyyo_queue_outbox` the first sign-up races the relay's
  `CREATE TABLE` (12 of 16 fresh starts failed: 409 `SqlDuplicateError` on `pg_class` / `pg_type`, 500
  "already exists"), the record not saved. Also give the table a schema step and an env key, so two
  applications in one database with the connection `main` never relay each other's jobs.

### From the ChatGPT review (taken over 2026-12-07)

- [queue-295][low] Let `queues.start()` after a `stop()` that timed out start again: it does nothing today, so a host restarted in the same process keeps its workers stopped. Clear the stop's state when its wait gave up, as `connections.resume()` of leyyo/core does since common-t1783.

## rule

### Impala products (user, 2026-12-03)

- [rule-225][imp] Once impala-rd's business rules product holds code, connect leyyo to it:
  leyyo/rule-mono checks and converts values inside a service and has no hook for rules managed
  elsewhere, so ask the user where the leyyo/impala split lies when impala's side exists. Write its
  site page. (the user, 2026-12-03, through leyyo-site)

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

### From the ChatGPT review (taken over 2026-12-07)

- [rule-226][low] Bound the patterns of `Matches` / `NotMatch` (`workspaces/validator/src/string.ts`; `options.ts` of the base only checks that a pattern compiles): a developer's pattern with nested quantifiers runs on the caller's text in the backtracking engine and can block the event loop on a short input. Refuse patterns that are not linear-time at definition (a safe subset or a check such as `safe-regex2`), or run them on RE2 where it is installed; say in the README that a `MaxLength` before the pattern helps but is not enough.
- [rule-227][low] Let the developer pick the mode of a pipe where it is used (the user, 2026-12-11; vs-nestjs found `@Lowercase` of `@leyyo/rule-pipe` runs on input only, 2026-12-10): today `definePipe` fixes one `mode` (`Trim`, `Lowercase`: `beforeValidate`), so the same change in an answer needs a second pipe. In `@leyyo/core`, a pipe's definition names the modes it may run in and its default (`modes: ['beforeValidate', 'response']`, default the first); a use picks one with a second argument shared by every pipe, `@Trim('both', { mode: 'response' })`, `@Lowercase(undefined, { mode: 'response' })`, so a pipe's own options keep their type; a mode the definition does not allow is a developer error at the definition (`REMOVE` on input, a log mask in an answer). No `response` twins. Then give the text pipes of `@leyyo/rule-pipe` their modes, and fix the README example that reads as if `@Lowercase` worked on output.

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

### Impala products (user, 2026-12-03)

- [scheduler-314][imp] Once impala-rd's scheduler server is built, connect leyyo to it: the server
  keeps the registry of jobs and their runs and sends the commands; the leyyo side is built
  (`SchedulerHook`: `announced`, `started`, `progressed`, `finished`, `beat`, `controlChanged`,
  attached with `schedulers.hook(h)`, the broker and HTTP plugs; `docs/hooks.md` 5). Write its site
  page. (the user, 2026-12-03, through leyyo-site)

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
- [scheduler-312][low] Let a job's result type be an interface: `SchedulerResult` is `Record<string, unknown>`, so an interface without an index signature fails with TS2344 (AI first hour, 2026-12-03, task job).

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [scheduler-317][low] Carry the caller, the language and the correlation id of a call into a run it triggers (nvl-t736, nvl-t752, nvl-t754): `scheduler.trigger(Job)`, the default form, drops the correlation id (documented), and no scheduled run has the caller or the language.
- [scheduler-326][low] Let `clear(runId)` close a run through the store's `abandon` (after
  scheduler-316, 2026-12-04): it still reads and `update`s, so a heartbeat that lands between the
  read and the write is overwritten.
- [scheduler-327][mid] Free the run lock before the entity store closes at a stop (vs-nestjs
  2026-12-04): a SIGTERM in the milliseconds a run ends closes the store first ("the lock of a run
  could not be freed", `StoreUnavailableError`), so `scheduler:running:<job>` stays 30 s and the
  next times and the misfire make-up are skipped; 3 of 14 stops.

### Stores (the user, 2026-12-07)

- [scheduler-331][mid] Attach the scheduler store with `SchedulerRecords` (`docs/stores.md`)
  instead of `.scheduler({ store })` of the timing providers; `schedulers.attachMemory` for tests.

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
- [security-221][low] Say why a JWT provider has no key instead of answering 500 `leyyo.core.InternalError` (found by leyyo-site, 2026-12-02): a WebSocket example that set `process.env.SECURITY_JWT_SECRET` after the config was loaded and before `JwtSecurityProvider.create()` got a 500 at its first `auth` and the connection closed; passing `secret` in `.jwt({...})` works. A provider without a secret or key set should stop the start (or its first use) with a developer error naming `SECURITY_JWT_SECRET` and the option, and the docs say that config is read at load, never from `process.env` later.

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
- [server-505][nth] Add **UpCloud** to the platform catalog (server-34; the user, 2026-12-07): no
  serverless product (no functions, no serverless containers, per a 2026-10 review; upcloud.com
  refused the check), so `@leyyo/server-node` in a container on Cloud Servers or Managed Kubernetes;
  its object storage is S3-compatible (the S3 driver of leyyo/bucket-mono, not tried).
- [server-506][nth] Add **OVHcloud** to the platform catalog (server-34; the user, 2026-12-07):
  "Serverless - Functions and Containers" announced for 2026-12 on labs.ovhcloud.com; once it is out,
  check whether it needs a provider of its own or runs `@leyyo/server-node` / `@leyyo/server-fetch`.
- [server-508][nth] Add **Heroku** to the platform catalog (server-34; the user, 2026-12-07): no
  functions (Heroku Functions was retired), apps run in dynos that listen on `PORT`, so
  `@leyyo/server-node` as it is; the preset trusts the router's `X-Forwarded-For` and
  `X-Forwarded-Proto`, and `DYNO` shows the platform. Scale to zero only on Eco (dyno sleeping).
- [server-509][nth] Add **Fly.io** to the platform catalog (server-34; the user, 2026-12-07): machines
  that listen on `internal_port` and may stop when idle, so `@leyyo/server-node`; the preset trusts
  `Fly-Client-IP` (and `X-Forwarded-For` from Fly's proxy), `FLY_APP_NAME` shows the platform.
- [server-510][nth] Add **Railway** to the platform catalog (server-34; the user, 2026-12-07): a
  container on `PORT` that may sleep when idle, so `@leyyo/server-node`; the preset trusts the
  edge's `X-Forwarded-For`, `RAILWAY_ENVIRONMENT` shows the platform.
- [server-511][nth] Add **Render** to the platform catalog (server-34; the user, 2026-12-07): a web
  service on `PORT` (the free plan spins down when idle), so `@leyyo/server-node`; the preset trusts
  the proxy's `X-Forwarded-For`, `RENDER` shows the platform.
- [server-512][nth] Add **Akamai Cloud (Linode)** to the platform catalog (server-34; the user,
  2026-12-07): plain servers and Linode Kubernetes Engine, so `@leyyo/server-node` in a container,
  like DigitalOcean.
- [server-513][np] Add **Fastly Compute** to the platform catalog as unsupported (server-34; the
  user, 2026-12-07): JavaScript runs inside WebAssembly (StarlingMonkey), not Node.js; only WASI
  modules, no `node:` modules and no file system, so neither `@leyyo/core` nor
  `@leyyo/server-fetch` runs there. Look again if server-479 removes the core's `node:` imports.
- [server-514][np] Add **Akamai EdgeWorkers** and **Akamai Functions** to the platform catalog as
  unsupported (server-34; the user, 2026-12-07): EdgeWorkers runs ES modules on Akamai's own engine
  without Node.js (a dependency tree of height 5 at most, only Akamaized hosts and EdgeKV);
  Akamai Functions runs WebAssembly through Spin. Neither has `node:` modules.
- [server-515][nth] Add `@leyyo/server-naver`: **Naver Cloud** Cloud Functions (Korea; the user,
  2026-12-07): Node.js, Python and Java runtimes, deployable with the Serverless Framework
  (`serverless-navercloud`); check its Node.js version (leyyo needs 24) and its HTTP trigger's
  event shape before writing the provider. Needs an account to test on.
- [server-516][nth] Add `@leyyo/server-nhn`: **NHN Cloud** Cloud Functions (Korea; the user,
  2026-12-07): Node.js 20.16 and 22.5 in its docs, a zip of at most 100 MiB; waits for a Node.js 24
  runtime. Needs an account to test on.
- [server-517][nth] Add `@leyyo/server-stackit`: **STACKIT Functions** (Germany, the Schwarz group;
  the user, 2026-12-07): functions run only in German and Austrian data centers; check its runtimes
  and trigger shape first. Needs an account to test on.
- [server-518][nth] Check **KT Cloud** (Korea; the user, 2026-12-07): "Serverless Code·App Run" was
  launched in 2022; find out whether it still exists and whether it runs functions or containers,
  then add it to the platform catalog (server-34) or as a provider.
- [server-519][nth] Add **Magalu Cloud** to the platform catalog (server-34; Brazil; the user,
  2026-12-07): Kubernetes and a container registry since 2026-01, so `@leyyo/server-node` in a
  container; no functions yet (it bought Movestax in 2025-12 for serverless): look again once one
  is out, as for OVHcloud (server-506).
- [server-520][nth] Add **IONOS Cloud** to the platform catalog (server-34; Germany; the user,
  2026-12-07): servers and Managed Kubernetes, no functions found (only the AI Model Hub), so
  `@leyyo/server-node` in a container.
- [server-521][nth] Add **Hetzner** to the platform catalog (server-34; Germany; the user,
  2026-12-07): servers only, no serverless product (not checked against its site), so
  `@leyyo/server-node` on a server or in a self-run Kubernetes.
- [server-522][nth] Add **T Cloud Public** (formerly Open Telekom Cloud) to the platform catalog
  (server-34; Germany; the user, 2026-12-07): Cloud Container Engine (Kubernetes) runs
  `@leyyo/server-node`; it is built on Huawei's stack, so check whether it offers FunctionGraph and
  whether `@leyyo/server-huawei` (server-11) would cover it.
- [server-36][low] Add a **CloudEvents binding**: `ce-*` headers and the JSON envelope mapped to Leyyo's
  messages (`id` and the correlation id, `dataschema` and the data version, `source` and `type` and
  the topic), so event triggers (Eventarc, Event Grid, Knative, and AWS EventBridge, which has no Leyyo driver; left from server-464) run through the handler pipeline of
  a broker message.

### From the NestJS comparison (user, 2026-11-22)

- [server-453][low] Close two gaps of `@leyyo/caller-idempotency` (caller-mono; left from server-40, 2026-12-02): an anonymous caller (no `caller.userId` or `clientId`) shares the keys of a route with every other anonymous one, so scope it by its session (`caller.sessionId`) when it has one; and uploaded files are not part of the fingerprint, so a repeat with other files but the same fields replays the first answer (both written in its README, "Scope" and "The request").
- [server-436][low] Write `Cache-Status` (RFC 9211) where a cached answer is served (the idempotency store, cache-aside answers) (the user, 2026-12-02: low; ask the user while developing, the user has things to add). Where (the user, 2026-12-02): caller-idempotency for its replays, cache-mono for cache-aside answers.
- [server-441][low] Read the call deadline (`Request-Timeout`, core's `callDeadline.fromInbound`, 2026-12-02) in the gRPC, WebSocket and broker transports as server-mono does for HTTP, so a deadline holds on every call; decided 2026-12-02 that reading stays in core and the transports, not in caller-mono (caller middleware are opt-in and never see broker calls).
- [server-41][low] Close the smaller HTTP gaps against Nest: wildcard and regex path parameters, URI and
  header versioning next to the media type (`media-version.ts`), and a check of an upload's type by its first bytes, not the client's
  MIME type (`server.ts` near 935).

### Edge readiness (user, 2026-11-22)

- [server-479][low] Run `@leyyo/server-fetch` on a runtime without `node:` modules (Vercel's edge runtime): it runs on workerd with `nodejs_compat`, Bun 1.4 and Deno 2.9 (server-73, server-t478, 2026-12-03), all through their `node:` modules. Needs web versions behind the base's ports (`docs/edge.md`, "After 1.0"): multipart through `Request.formData()`, compression through `CompressionStream`, the ETag hash through `crypto.subtle`, and the `node:` imports of `@leyyo/core` (`async_hooks`, `fs`, `worker_threads`, ...). Static files on Workers come from the platform's assets, not `httpStatic`.
  - The platform catalog (server-34) lists **Bun** and **Deno** (and Deno Deploy) as partly
    supported until this is done: `@leyyo/server-fetch` runs through their `node:` modules (the
    user, 2026-12-07).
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

- [server-452][acc] Prove the peer of the GCP provider once on a deployed function: `_peerOf` takes the right-most `X-Forwarded-For` entry (`workspaces/gcp/src/functions.ts` near 136), which Google's front end appends and a client cannot forge (from Google's docs, not checked live; send a forged header and compare). Write in `gcp/README.md` that the Functions Framework run outside Google (a local run, GKE, a VM) has a fully client-chosen `X-Forwarded-For` and no setting to read the socket, so `peer` is forgeable there; add such a setting, or refuse to start outside Cloud Functions and Cloud Run without one. (the user, 2026-12-02: acc, needs a GCP account)

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [server-489][mid] Close the connection of a refused body past the drain limit (nvl-t805): the README says the socket is destroyed past `BODY_DRAIN_LIMIT_BYTES` (8 MiB), but `drain` destroys the `Readable.from` wrapper of `body.ts`, not the request; the 413 goes out with `Connection: keep-alive`, the socket stays open and unread, and a client that keeps writing waits until its own timeout. Destroy the request's socket and answer `Connection: close`.
- [server-491][low] Check the content of an upload against `types` (nvl-t807): the declared media type is trusted, so text sent as `image/png` is kept; an opt-in check of the first bytes (magic numbers) for the common types, as NestJS's `FileTypeValidator` does on memory storage.
- [server-500][low] Give `@Upload` a count per field, like Multer's `fields()` `maxCount` (after
  server-490, 2026-12-04): today only the field, its size and the form's 100 files are checked;
  it needs `UploadOptions` in `@leyyo/common-http`.

### Stores (the user, 2026-12-07)

- [server-523][mid] Attach the signed link stores with `SignedLinkSql` and `SignedLinkDocument`
  (`docs/stores.md`) instead of `signedLinks.use(sqlSignedLinkStore('main'))`.

- [server-566][hot] Free a reader of a source that cannot be paused (a shared ticker) sooner in SSE (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): 48.6 MiB for 5.3 s against about 3 MiB for 0.5 s; a reader that reads nothing is freed after 5.3 s against 0.5 s. Readers that keep up and stalled readers of a pausable source are equal or ahead now (0.2 MiB 5 s after the last event, NestJS 544 MiB).
  - Read 2026-12-11: the events pile up in the producer's own queue (`on` of node:events in the sample), which the server cannot see; it holds the producer by backpressure and cuts the reader only after `eventStreamWriteStallMs` (5 s). NestJS now has a limit in characters queued per reader (`RouterResponseController`: "The client is not reading its events"). Lead: for `text/event-stream`, read the items ahead into a queue of the server, count its bytes, and cut the reader past a byte limit (`SERVER_EVENT_STREAM_MAX_QUEUED_BYTES`, about 1 MiB?), keeping the time limit as well; a pausable source then queues up to that limit instead of waiting in the producer.
- [server-562][hot] Find what the first minute adds (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): p99 at 60 s 4.00 against 2.95 ms (plain eager) and 4.15 against 3.21 (units, bundled); RSS grows 16–33 MB over the minute against 4–22; the first call of billing on the bundled eager row 3.1 ms median against 1.2.
  - Read 2026-12-11: the periodic work in the first minute is small (the loop watch ticks every 100 ms; `endpoint-memory` refresh; retries only on failures); the candidates are work done at the first call of a route (type expressions of types.json, the output plan, metrics children, lazy units) and the JIT. Needs a profile of the first minute (`--cpu-prof` and heap snapshots at 5 s and 60 s), run only when vs-nestjs is not measuring on the machine.
- [server-563][hot] Lower the RSS of an upload that goes to disk (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): about 300 MiB (307–355) for a file that is written to disk, on both sides; a lower stream high-water mark may lead.
  - Read 2026-12-11: the upload honors backpressure (`UploadSpool.write` false pauses busboy's file stream, `onDrain` resumes). In the 2026-12-10 results the disk rows peak at 294–435 MiB RSS from about 122 with only 28 MiB heap and 11–80 MiB array buffers, so about 150–250 MiB is native memory outside both (allocator, socket and fs buffers); NestJS shows the same. A lower high-water mark would trim the array buffers only. Next: one run with `--trace-gc` and `process.memoryUsage().external` sampled, and one on Linux (glibc) to see whether it is macOS's allocator keeping freed pages.
- [server-564][hot] Limit the connections that are still sending headers per address (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): 8.1 kB a held connection against 8.9 (Node's own cost, equal); a count per address would be a lead, not a fix.
  - Read 2026-12-11: `headersTimeout` is 60 s (Node's default) and there is only `maxConnections`. A count per address is weak in production: behind an ingress or a gateway every connection comes from its address, so a limit there would cut real clients; the edge (ingress, load balancer) is where slow headers are stopped. Leads: a lower default `headersTimeoutMs` (nginx's `client_header_timeout` is 60 s, HAProxy's `timeout http-request` often 10 s), and a per-address count only for connections not from a trusted proxy.
- [server-532][hot] Find and cut the fixed cost per request: p50 of a later request 1.47–1.52 ms against 0.99–1.19 ms (first-minute), `GET /parts/top` 0.37–0.40 against 0.20–0.29 ms (slow-client), +137 µs per list route on the first call against +78/+50 (cold-start); cut so far (2026-12-10): the correlation header read the config section on every request (1.7 µs, now 0.1 µs) and `registry.decoratorsOf` rebuilt the effective decorators on every read (now kept until the registry changes, common-t1788); the output check of 100 000 DTOs of six fields (`cast` 360 → 171 ms, `transform` 165 → 94 ms, `serialize` 155 → 82 ms, a bench of core 2.0.171 bundled as published): the bundle's `keepNames` named a closure per field of every object cast (a `defineProperty` each), `extraModeOf` read the registry three times per object, `setOwn` used `defineProperty` for every field, `transform` copied fields it then dropped and looked for `@Secret` per object, `serialize` built a path text per value; the nine `asl.bind` per call became one `asl.capture` (server 2.0.84, about 6 µs and 3.7 KiB a call); left: re-measure, the closures named per call in `compile.ts` (12, `keepNames`), and the context set-up (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
  - Re-measured on 2.0.82 (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): a normal request before the slow clients 0.44–0.51 ms against 0.27–0.32 (Express) and 0.21–0.29 (Fastify); first-minute p50 too noisy that run, repeated on core 2.0.171.
  - On core 2.0.171 (vs-nestjs, core 2.0.171, server 2.0.82, `~/.claude/orgs/leyyo/notes/nvl-scratch/loop171.cjs`, 2026-12-10): `GET /parts/top` on one keep-alive connection p50 0.216 ms against 0.129 (Express) and 0.120 (Fastify), p99 0.681 against 0.222 / 0.260; on a new connection per request 0.43–0.54 ms, unchanged.
  - On 2.0.86 (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): requests after the first in the first minute p50 higher in all six comparisons by 0.34–0.89 ms (all three runs of the day); slow-client's normal request median 0.28–0.43 against 0.19–0.29 ms; a small request on keep-alive beside `GET /parts` p50 0.19 against 0.12 ms; server 2.0.87 no longer reads a request without a body (`isWithoutBody`); re-measure.
- [server-533][hot] Lower the cost of a route at start: start to first answer grows +654 µs per route as built and +434 µs bundled against +255/+124 µs (Express) and +301/+195 µs (Fastify), so the lead at 50 routes is gone at about 200; cut so far (2026-12-10, a profile of `main-200`): the router sorted every route again on each add (now a binary insert, server-t550) and the effective decorators were rebuilt on every read (`classesBy` at start; now kept, common-t1788); left: re-measure, then the input plans built per route (`compileHandler`, `parseInput`); RSS at first answer at 200 routes 9–11 % above Express (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
  - Re-measured (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): per route 535 / 316 µs (built / bundled) against 237 / 122 (Express) and 344 / 152 (Fastify), was 654 / 434; heap per route 48.7 / 36.7 KB against 23.5 / 17.9; at 200 routes the bundle is now level with Express (184 against 189 ms); the first GET of forty lists 27.7 / 29.0 ms against 15.2 / 15.4 (Express) and 11.4 / 12.0 (Fastify), unchanged by the fixes.
  - Also (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): RSS per route 159 / 142 KB against 74 / 83, RSS at 200 routes as built 136 against 127 MB; the first GET of a list costs 0.69–0.91 ms against 0.28–0.53 (the plans of a route made at its first call); the lead at 50 routes (34–100 ms) is used up at 200 by the per-route cost.
  - On 2.0.86 (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86), unchanged: a route costs 512 / 312 µs of start against 232 / 119 (Express) and 359 / 176 (Fastify); the first GET of forty lists 26 ms against 15 (Express) and 11 (Fastify); RSS at 200 routes as built 135 against 124 MB.
- [server-534][hot] Bring the process size down: 318–363 MB against 227–254 MB (slow-client app) after one whole `GET /parts` (100 000 parts, 11 MB through `@Output`), one `GET /parts/feed` (NDJSON) and 20 `GET /parts/top`, then 1 s (`ps -o rss=`; `workspaces/slow-client/commands/measure.cjs`, `countRun`); the start alone is 124 MB (2026-12-10), so it is what those two answers leave behind; re-measure after server-525's bytes answer, then a heap snapshot after both; RSS grows 22–34 MB over the first minute against 13–21 MB while the heap grows 1.2–1.5 MB (first-minute) (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
  - The outgoing HTTP client too (vs-nestjs, hung-downstream repeat of 2026-12-10, a warehouse that hangs 30 s, 20 calls/s for 40 s; core 2.0.168, server 2.0.78, util-retry/util-circuit 2.0.13): the first 30 outgoing calls add about 37 MiB (111.6 → 148–150.6 MiB; NestJS stays the same size); peak RSS with a time limit 234.2 against 186.8 MiB (+83.6 against +56.6 under load), with 2 retries 275.4 against 251–253, with the breaker 206.5 against 187.1 while holding 42 requests against 122; find the cause (the connection pool, the per-call context, undici).
  - Keep the lead there: the breaker refuses from 2.2 s against 11.4 s, 53 requests reach the warehouse against 690, 1010 bytes of log per call against 17716. Still open: every call an open breaker refuses writes 2093 bytes at `error` (opossum writes none), and all 800 breaker calls answer 503, also those that waited a time limit.
  - The same whole `GET /parts` holds the event loop: `leyyo.http.LoopWatch` warned "the event loop was held" 2201 ms under a load average of 13–25 (vs-nestjs, 2026-12-10, server 2.0.80). Measured against NestJS (load average 28–47): one `GET /parts` holds the loop 346–397 ms in one piece against 20–27 ms (Express) and 25 ms (Fastify); a `GET /parts/top` 5 ms later waits 339–390 ms; six at once 2.1–2.2 s against 0.10–0.13 s. A CPU profile puts it in the `@Output` check and copy of core (`toPlain`, `copy`, `setOwn`); writing the JSON is about 13 ms. Cut by about half in core 2.0.171 (see server-532); re-measure. Make the output check cheaper (a path for a type already known to be plain, no copy when nothing changes) or yield between items of a large list; weigh an opt-out per route (NestJS checks nothing on the way out).
  - Re-measured (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): 297–303 MB against 212–253 MB after two reads of the catalog, though Leyyo starts smaller (107–113 against 118–125 MB): the two reads add 189–195 MB against 94–129; an unread whole answer held 23.7 MB a client against 19.3 (Express) and 21.5 (Fastify), was 36.2; with 20 `GET /parts` at once the loop watch logged a hold of 6367, 1687 and 1968 ms (three runs). Core 2.0.171 halves the output check; re-measure.
  - On core 2.0.171 (vs-nestjs, core 2.0.171, server 2.0.82, `~/.claude/orgs/leyyo/notes/nvl-scratch/loop171.cjs`, 2026-12-10): one whole `GET /parts` holds the loop 150.5 ms (127.7–172.6), was 346–397, against 31.1 (Express) and 25.9 (Fastify); six at once 852 ms, was 2.1–2.2 s, against 161 / 156. RSS after two reads 339.6 MB against 211.7 / 224.7, each read adding 96–135 MB against 38–57 (Express); 297–303 MB on 2.0.170 by another script (it read `/parts`, `/parts/feed` and 20 `/parts/top`), checked the same day: not core, two reads of 100 000 parts in one process peak at 352–465 MB RSS on 2.0.171 against 506 MB on 2.0.170 and fall back to the same heap after a GC (47 MB, no leak); a read makes about 170 MB of garbage for 12 MB of JSON (the cast copy, the `transform` copy, the plain copy of `serialize`, the string), so the next step is fewer copies; core 2.0.172 shares in the response form what nothing changes (`transformShared`, `serialize` copies again): cast to plain 340–380 → 290–300 ms and peak heap 550 → 465 MB for 100 000 parts; left: the cast copy and the plain copy (write the JSON while walking).
  - On 2.0.86 (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): one `GET /parts` holds the loop 120 ms (108–141) against 14 (Express) and 19 (Fastify), six at once 1.1 s (0.74–1.9) against 134 ms; no LoopWatch line with 20 at once, heap 43 MB on that row (was 116–147); an unread whole answer 21.5 MB a client (Fastify 21.7, Express 17.5); the process after the catalog was read 284–368 MB (two groups about 70 MB apart) against 214–255; an idle connection on Express 6 s against 73 s; a silent connection 9.8 kB, now equal with NestJS (was 7.5).
  - Cut in core 2.0.177 (2026-12-10, a bench of 100 000 parts of three fields, as `GET /parts` of the slow-client app): cast 68 → 46–48 ms (a DTO field without a field runner is walked by its type alone, no closure and no field info per field; the defs of a walk kept by node), `transformShared` 20 → 13 ms (a plan per class per walk; only copies and objects with objects below are remembered), `serialize` 20 ms and `JSON.stringify` 10 ms unchanged. A profile of the app on 2.0.86 put 97 of about 130 ms of one `GET /parts` in the output pipeline. Core 2.0.178 adds compiled output plans (`pipeline/output-plan.ts`): a list of field steps per DTO class writes the body in one pass, 100 000 parts in about 12.5 ms against 80 ms of cast, transform and serialize, the same JSON. Core 2.0.179: an answer is cast without validators, input pipes or record rules, so the plan has none to run; it runs `response` pipes of scalar fields and leaves out per call the fields of another view, secrets and fields the guard hides. It gives up, and the pipeline answers from the start, on a conversion, an extra or missing field, a default, a pipe on an object or one answering an object, a wire field, a generic or a type it does not compile (Map, tuple, literal, intersection, a union beyond `T | null | undefined`); the handler logs `leyyo.core.handler.output-pipeline` at debug once when it does. Measured by vs-nestjs on core 2.0.180 / server 2.0.87 (100 000 parts, 11.2 MB): one `GET /parts` holds the loop 29 ms (NestJS Express 34, Fastify 26; was 120); six at once 234 ms against 169 and 140 (was 1.1 s); with a `response` pipe on a field 52 ms against 134 and 112, six at once 235 against 705 and 685; both answered by the plan. Left: six at once (1.4 to 1.7 times), the small request beside them (p50 0.20 to 0.23 ms against 0.12 to 0.16), RSS after the run; widen the plan to literals, enums, dates and pipes on objects.
- [server-537][hot] (repeat with `node workspaces/first-minute/commands/measure.cjs --only wake --rows leyyo-lazy,nest-lazy --runs 20` and `--only minute --rows leyyo-eager,nest-eager --builds bundled` in nest-vs-leyyo-mono) Make lazy routes wake as fast when bundled (`@Lazy()` 154 → 201 ms on `/ping`, units 166 → 203 ms) and find what the first call of a loaded route still builds (first billing call 7.1–9.3 ms against 0.8–2.0 ms on the eager row) (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
  - Re-measured (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): still `@Lazy()` rentals 157 → 201 ms and units 158 → 198 and 166 → 201 ms when bundled; NestJS's lazy row gets slower in none.
  - Also (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): bundling takes 40–73 ms off a Leyyo start against 70–104 off NestJS; `dist/` 1.9 against 0.5 MB; the bundle needs `keepNames` (it costs about a third of `cast`, core 2.0.171 took the hot closures out); a missing banner shows only at the start.
  - Unchanged on 2.0.86 (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): bundling still slows the `@Lazy()` rows on a light first request.

## site

### Moved from common (2026-11-22)

- [site-38][imp] Draw the flows of the planned impala servers (config, i18n, error, log and IAM) once those are built (the user approved in the leyyo-site session, 2026-11-27).
  - The impala side is item [8] of `~/projects/impala/docs/todo.md` (the flows of the impala servers on the site; written 2026-12-10).
- [site-40][low] Show the `eager-request` and `request-inbound` refusals with run examples on the
  site once a driver that supports `connectionScope: 'request'` ships (e.g. an HTTP-based SQL or
  Redis driver for edge runtimes): `eager-request` on the sql page, `request-inbound` and an
  accepted push reader on the brokers page; the other connection-scope pages link them. Until then
  the site shows only `unsupported-scope` in examples and the two refusals in text. Phase 2 (the
  user, 2026-11-28).
- [site-41][acc] Before the launch of 2027-01-01, close what is left of running on serverless
  functions (the user, 2026-11-28): the home page foreword says Leyyo runs "in Kubernetes pods,
  serverless functions, scheduled jobs and isolated workers". It holds for HTTP on Node.js function
  platforms: `@leyyo/server-aws`, `-azure` and `-gcp` pass their 229 tests, and the site has
  `/serverless-functions/` (2026-11-30). Left:
  - Run on a real function app and Cloud Run function; Lambda's own runtime passes through its
    interface emulator (`ly-lambda`, server-t471 and server-t472, 2026-12-03), a real Lambda
    waits for an account.
  - A handler for EventBridge events is server-36 (the CloudEvents binding), which needs no
    account (moved out on 2026-12-03, when this item became `acc`).
- [site-1][imp] Finish the corporate website of Leyyo in leyyo/site (Astro and Starlight, static, on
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
  - What it waits for from impala is item [9] of `~/projects/impala/docs/todo.md` (card 25, the security rewrite and IAM, the gateway's side; written 2026-12-10).

### From the NestJS comparison, part 2 (user, 2026-11-22)

### From an outside review of the site (user, 2026-11-24)

- [site-30][low] Add a version selector at the top right (the user, 2026-11-24), once a second line exists: the lines of the platform (`current`, `/v2/...`), Starlight's header overridden with a component of its own (the pages are `.astro` pages, so the `starlight-versions` plugin, which versions `src/content/docs`, does not cover them); on an `o-`, `n-` or `e-` page it leads to the same address in the other line, or says "removed in" / "added in" from `removed.json` and `since` (site-28); older lines point their canonical to the current page. One line per major only (the user, 2026-12-04): a minor or a patch release never opens a line, it overwrites the pages of its major's line, so "a second line" means the next major, and the `since` marks of site-28 tell a minor apart on a page. Older lines keep only the `.md` twins of the reference pages (`e-`, `o-`, `n-`, `c-`; the user, 2026-11-25): one line of them is about 9000 files, and Cloudflare serves at most 20000 per version.

### AI-assisted development (user, 2026-11-22)

- [site-9][acc] Register the docs with the services agents read docs from (Context7 and the like), once site-8 is live. (the user, 2026-12-02: acc, needs a Context7 registration)

### Release, more proposals (user, 2026-11-22)

- [site-33][low] Record the runs against real servers per repo in `docs/real-runs.json` (the site's `/package-status/` "Last real run" column is built, 2026-11-25): `{ "runs": [ { "package": "@leyyo/graphdb-neptune", "target": "Amazon Neptune 1.4", "kind": "account", "date": "2026-11-25", "result": "pass", "tests": 41 } ] }`, append-only (the site keeps the newest line per package and target); `kind` is `account` (a cloud service or a paid plan), `server` (a real server the team runs), `container` (an image of the Docker catalog) or `emulator`; `result` is `pass` or `fail`, `date` `YYYY-MM-DD`, `tests` optional.
  - A helper in `@leyyo/test` (or the shared suites) appends a line when a suite that needs a real server ran, only when its env keys were set, so a skipped suite writes nothing.
  - Then the runs known already: Couchbase on `ly-couchbase` (container), the emulator runs of Bigtable, Azurite and the Pub/Sub emulator.
- [site-12][acc] Let people try Leyyo in the browser (StackBlitz, WebContainers), after checking that they run Node.js 24 (the floor since 2026-11-25). It also needs leyyo 2.x on the public npm registry (registry.npmjs.org has `@leyyo/core` 1.1.3); publishing there is the user's decision. (the user, 2026-12-02: acc, later)

## sms

### Impala products (user, 2026-12-03)

- [sms-326][imp] Once impala-rd's messages server is built, connect the SMS to it: leyyo/sms-mono
  sends through its drivers and has no hook for a managing server, so ask the user where the
  leyyo/impala split lies when impala's side exists; the mail side is email-288. Write its site
  page. (the user, 2026-12-03, through leyyo-site)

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
- [sms-20][acc] Check Mobildev's `EDate` on a real account: the driver sends it as the end of the
  validity (`sendAt` or now, plus `validityMs`), inferred from its name and Mutlucell's `bitis`;
  Mobildev documents it nowhere. (the user, 2026-12-02: acc, needs a Mobildev account)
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

- [sql-23][low] Connect on the first call instead of at `@OnBootstrap` where the scope is a request; `connect()` is already idempotent (`base.ts` near 293) (`docs/edge.md`, "After 1.0").
- [sql-24][low] Add edge drivers: Neon serverless (an optional client factory for `pg.Pool` in `postgres.ts` near 24), PlanetScale, D1, libsql/Turso, TiDB serverless (`docs/edge.md`, "After 1.0").
- [sql-313][low] Find why knex `[sql-t123]` (knex on the pool of Oracle) times out on one of its
  pools against `ly-oracle`; it fails without the changes of 2026-11-27.
- [sql-314][low] Decide whether the knex and Kysely layers open lazily too: they still open at their
- [sql-336][low] Read the ssl settings of a pg `connectionString` given in `.native(...)` into the transport report of `@leyyo/sql-postgres`, or refuse the connection string there: its `sslmode`, `ssl=0` or `sslcert` override leyyo's `ssl` option, so the report could show TLS that pg does not use (found 2026-12-03; nothing in leyyo uses a pg connection string today).
  bootstrap and re-export `knex` / `kysely` from their main entries, because `kx.native` is
  synchronous (broker-308, 2026-11-27).

### From the ChatGPT review (taken over 2026-12-07)

- [sql-353][low] Read the `sslmode` of a `connectionString` given in `.native(...)` for the transport report of `@leyyo/sql-postgres`: pg's parse of the string wins over `ssl` (`sslmode=disable` turns TLS off, `no-verify` takes any certificate), while `_sslOf` reports what the options say (`workspaces/postgres/src/postgres.ts`), so the policy reads `verified` for a plain connection. Report the string's mode, or refuse a string with `sslmode` next to `ssl`. The same in `@leyyo/columnar-redshift` (columnar-252).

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

### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [template-83][low] Show a render outside a call in the README (signup-email finding 9): a worker that renders a mail needs `TemplateMustache.create().attach()` and the language of the job, which only a source comment shows.
- [template-85][low] Decide whether `texts.find` outside a template (the subject of a mail) warns about a missing text as a template does (vs-nestjs, 2026-12-10): today the warning of template-82 comes once per key and language per process from a template only, so a missing subject goes out as its key without a line in the logs.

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
- [test-157][low] Type the body of `app().call(...)` by the handler's output, so tests need no cast (`result.body as BikeView`) (AI first hour, 2026-12-03, task crud).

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

### From the ChatGPT review (taken over 2026-12-07)

- [webhook-163][low] Warn when `@VerifyWebhook` runs on its default in-memory id store in a deployment with more than one replica: a signed delivery that reaches two pods runs its handler twice (GitHub and Shopify sign the body without a timestamp). Point to a shared store with an atomic claim (`workspaces/receiver/src/verify-webhook.ts`, `webhook-id-store.ts`; the README says it already, nothing tells the developer at run time).

### Stores (the user, 2026-12-07)

- [webhook-164][mid] Attach the webhook store with `WebhookRecords` (`docs/stores.md`) instead of
  `webhooks.use(recordsWebhookStore(...))`.
- [webhook-165][mid] Give the receiver a durable `WebhookIdStore` on the records
  (`WebhookReceiverRecords`, `docs/stores.md`): today only the memory store exists, which serves
  one pod, and the README leaves Redis or a table to the application.

## websocket

### Impala products (user, 2026-12-03)

- [websocket-189][imp] Once impala-rd's notifications server is built (WebSocket, inbox), connect
  leyyo to it: leyyo/websocket-mono has the sockets, the live events and the pub/sub relay, but no
  inbox and no hook for a managing server, so ask the user where the leyyo/impala split lies when
  impala's side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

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

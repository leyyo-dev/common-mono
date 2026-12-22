# Todo

The open work of every leyyo project, in one file (the user, 2026-11-22). Each item is
`- [<project>-<n>][<level>]`: the project is its folder without `-mono` (`server` for
leyyo/server-mono), the number is never changed or reused. A bare `todo [17]` in a project's code
or docs means that project's item (`server-17` in leyyo/server-mono). The rules are the leyyo `tdo` rules. The
items are grouped in four phases (the user, 2026-12-18): phase 1 until the launch of 2027-02-01 (moved from 2027-01-01 by the user, 2026-12-23),
phase 2 after it (1.0 on npm), phase 3 later, phase 4 last; inside a phase, one section per project, and a project's `hot`, `mid` and `low` items weighed together when it is
worked on, so it is tested and committed once per cycle.

## Phase 1: until the launch of 2027-02-01

### common

The work of leyyo/common-mono and what belongs to no single repository, by phase. What is done
is in `docs/STATUS.md`.

- [common-2007][low] Decide whether the DTO extras (`mapped`, the rule sets) still leave core, the last
  item of the core slimming of 2026-11-11 (`prd.3`; `hub.ts` split and baggage kept in core on
  2026-12-18, `docs/core-audit.md`): they have users in cli-mono, doc-mono, entity-mono, rule-mono
  and the nest-vs-leyyo-mono samples, so moving them changes core's exports and five repos.
- [common-1550][low] Add the leyyo-build steps to every repo (2026-11-28, `leyyo-build coverage` and
  `assets --module` are built): `json-summary` in the coverage reporters (`vitest.shared.ts`),
  `leyyo-build coverage` after coverage and the build in prepublish (a monorepo runs coverage once
  at the root, then the command per published workspace before `mono-publish.cjs`); doc-mono's
  viewers list their files in `leyyo.bundleFiles` (`swagger-ui-dist`, `@asyncapi/react-component`)
  and the fix of `leyyo.doc.viewer.not-installed` names it.

#### Review 2 (2026-12-01), after the six criticals

- [common-1597][acc] Run the two sandbox checks of review 2 (2026-12-01, `~/Downloads/Leyyo-Inceleme-Raporu-2*.pdf`; the fixes are in, 2026-12-02, tested against recorded answers): PayTR (16a-20), `curl -i -X POST` with a test store's keys to `odeme/api/get-token`, `odeme/durum-sorgu` and `odeme/iade`, for a success and an error, to read the real `Content-Type`; Mollie (16b-20), a test-mode payment of 10.00 EUR, `GET /v2/payments/{id}` read for `amount`, `amountRemaining` and `amountRefunded`, then a full refund through the driver (leyyo/payment-mono, the "Tests" sections of the paytr and mollie READMEs).

#### Comparisons with other frameworks (user, 2026-11-15)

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

#### Type reflection (user, 2026-11-15)

The design is `docs/type-reflection.md`; the scanner is cli-4, the format types
rule-9.

- [common-65][nth] Compile a class's checks into one function at its first use (as ajv and typia do),
  instead of walking it field by field; fits the lazy design (`docs/type-reflection.md`). Measured
  2026-11-18: `parseInput` of a DTO with 7 fields and a list of 5 items takes 28.5 µs a call, about
  class-validator's; worth it only with a measured need (user, `nth`).

#### Products (user, 2026-11-15)

Applications of Leyyo itself, designed like the impala-rd ones (backend services and Angular UIs)
but built in leyyo on Leyyo's own packages; each on its own subdomain of the corporate domain (not
chosen yet, written `{domain}` here). The design, their links and the open questions are in
`docs/products.md`. The site (`{domain}`, `docs.{domain}`) is site-2.

#### From the notes (user, 2026-11-17)

- [common-78][low] Write a benchmark of Leyyo against NestJS (NestJS findings, 2026-11-14).
- [common-86][low] Clear the `@leyyo` scope on npmjs before the first publish of 2.x (the scope is the
  user's; the second maintainer stays, the user, 2026-12-18): 36 old `@leyyo/*` 1.x packages
  (`builder` 3.x, `http` has a 2.0.1) and the unscoped `create-leyyo` 4.1.53. npm unpublishes a
  package older than 72 hours only with one maintainer, so the 36 are deprecated instead
  (`npm deprecate @leyyo/<name> "Replaced by @leyyo 2.x"`; `core`, `cache`, `entity` and `http`
  only for `<2`, since 2.x goes on the same names); `create-leyyo` has one maintainer and may be
  unpublished (then no new version for 24 hours, and `4.1.53` never usable again) or deprecated
  the same way. Verdaccio keeps no proxy for `@leyyo/*` and `create-leyyo` until 2.x is on npmjs.
- [common-2010][low] Publish leyyo 2.x to the public npm registry (registry.npmjs.org has `@leyyo/core` 1.1.3
  today), after the scope is cleared (common-86): the packages of every repository, in dependency
  order, by the user's hand or on their word (the publish itself stays the user's decision,
  `npm.1.3`); then give Verdaccio its proxy for `@leyyo/*` and `create-leyyo` back. Postponed by the
  user on 2026-12-02 ('npm acc ve sonra'); phase 1 since 2026-12-18.

#### Impala products (user, 2026-11-21)

Products built in impala-rd that a leyyo service hooks into. Each is first a to-do of impala-rd
(written there); once it is built, the leyyo side below starts: the client, the hook channels,
the settings, what changes while running, and its page on the site.

- [common-121][imp] Once zebu-dev's notify-mono (one contract for notifications, chat: Slack, Microsoft
  Teams, Discord, Telegram, WhatsApp Business) and push-mono (FCM, APNs, Web Push, Expo, OneSignal)
  are built, connect leyyo to them beside email-mono and sms-mono; moved to zebu-dev (user,
  2026-12-18).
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
  `/personal-data/`; no hook sends them today (the project registry, moved to the zebu platform on 2026-12-18, holds the manifest), so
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

#### Release, more proposals (user, 2026-11-22)

- [common-231][acc] Secure the supply chain of the release (with common-223): `leyyo-build sbom` is built (2026-11-28, CycloneDX into `dist/`); left: run it in every repo's release steps after the last build (with common-1550), npm provenance (publishing from GitHub Actions, with the devops topic), 2FA on the npm account (the user), an OpenSSF Scorecard of the public repositories. (the user, 2026-12-02: acc, needs an npm account)
- [common-1304][nth] Let a `@Config` or `@Settings` field say what its value varies by, so devops
  can lay out the Secrets, ConfigMaps and Helm values from the manifest (`@VariesBy(...)`, a literal
  list: `platform`, `project`, `environment`, `region`, `cluster`, `namespace`, `tenant` (a tenant
  installed in a namespace of its own), `deployment`, `release`). Several combine: `project` and
  `environment` is a value every app of a monorepo shares in one environment. A field with a default
  and no mark stays out of the values; one without a default goes in, by `environment` when
  unmarked. A value that never changes is a constant in code, one changed while running is a
  `@Settings` value; a value of the pod (`HOSTNAME`, a StatefulSet ordinal) comes from Kubernetes,
  not the values. Secret or ConfigMap comes from `@Secret` already (the user, 2026-11-25).
- [common-1338][low] Decide how a branded type of a shared interface (`Email`) is passed by a client of the remote: today a plain string needs a cast (`as Email`) (leyyo-site tutorial, 2026-11-25).

#### Security review (common-221, 2026-11-27)

See `docs/security-review-2026-11.md`.

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [common-1892][mid] Cut the short-lived garbage of a request (soak of 2026-12-11, nvl-66,
  `nest-vs-leyyo-mono` `workspaces/soak/results/soak-2026-12-11.json`, core 2.0.196 / server 2.0.101):
  heapUsed starts at 59 MiB under load and heapTotal settles near 200 MiB against about 60 MiB of
  NestJS; RSS grows 208 -> 304 MiB in the first 30 min, then +3.7 MiB/h. The heapUsed floor is flat
  (22 -> 24 MiB): no leak. A sampling profile of the shop (core 2.0.212) gives per request: a list
  of 20 about 53 KiB (core 2.0.213), a read 38, a write 54, a refused write 105, a missing route 28. Left: an answer the compiled output plan gives up (a type it does not compile, a value it
  would convert) is still walked twice, cast to its DTOs and made plain again. A present scalar of
  `T | undefined` that is a `T` as it is skips the check walk since 2026-12-14 (`isValue`,
  common-t1918; six such fields 2.75 -> 1.91 µs a cast). Measured 2026-12-14 on the first-minute app of
  nest-vs-leyyo-mono (coupons, billing, rentals in turn, a sampling profile that keeps collected
  objects): 48.9 KiB a request against 25.2 (NestJS); luxon is 6.3 of both, Leyyo's own about 37. Cut the same day: `headerAliases.find` reads the lower-case name at once and scans without
  an array or a text per header (six reads 2.0 -> 0.9 µs, common-t1920); a union's members are
  sorted once, not per visit; a small walk resolves its refs without a map of its own; the
  walk's memory of objects is a `Map` made at the first container (common-t1921); a cast deletes
  absent fields from the last back, so trailing optional fields leave the instance fast (a DTO of
  five fields 2.02 -> 1.49 µs and 5.0 -> 3.8 KB a cast); the `node:http` answers share their
  listeners and arm the stall timer only with bytes still in the socket (server-t590 to t593).
  The output plan of a large list (`GET /parts` of slow-client, 2026-12-14): a scalar field
  skips the date check of `plainOf` and a field met in the order of `Object.keys` skips its
  `hasOwn`; 100 000 parts 8.6 -> 6.4 ms (`JSON.stringify` of them 8.3). Reading the keys with
  `for…in` instead of `Object.keys` saves the array an item but was slower (about 10 ms), so the
  7 MB of keys stay. Writing the JSON from the plan instead of `JSON.stringify` (as
  fast-json-stringify does) is 3 to 4 times slower on Node 26: 24–34 ms against 8.8 for the same
  100 000 parts; not built.
  Later the same day: `asl.run` makes the maps of `suggest`, `memo` and `freeze` at their first use
  (2530 -> 2010 bytes a run, common-t1922) and `asl.capture` takes the core's own store (see
  server-532); a request of the memory server 10.8 -> 9.0 KB and 7.5 -> 6.4 µs against core
  2.0.227. The answer control of `_answerRoute` stays four closures: `cookieJar.wrap` of
  leyyo/caller-mono and the idempotency middleware spread it (`{ ...control }`), which drops the
  methods of a class. Cut then (server, not yet measured): `_handleCall` takes version 1 of a
  route without `mediaVersion.pick` when neither header has a parameter (its object and arrays),
  a route keeps its loop-watch name and `undefined` for no deprecation (no text and no
  `Object.keys` a call), the stream closures of `_answerRoute` are made only for a stream, and the
  `Content-Language` scan reads no key array. Left, by size: the answer's own head and body
  (`write`, 3.3 KiB, as Express's 3.0), `_answerRoute` and the call set-up in `_handleCall` (about
  4 KiB together before these cuts); measure again when the machine is quiet.
  - 2026-12-18 (common-t2011 to t2014, server-t638): 18% less allocated per request on every kind
    (a read 31.4 -> 25.8 KiB; NestJS on Express 18.6), from lazy asl texts and maps, a handler
    without interceptors started at once, `resolveForward` returning at once, one stack capture per
    error, cached log key checks, and the server listening in its module's async context (a request
    no longer inherits the bootstrap hook's stores). Left by size: `_answer` / `_answerRoute`
    closures and spreads (2.7 KiB), the compiled `run` frames (2 KiB), `parseInput` of a path
    parameter (1.6 KiB), the asl frame's `values` Map growing 4 -> 8 -> 16 (1.2 KiB; presize it or
    make it flat).
- [common-1893][mid] Bring the latency of a plain request to NestJS's (same soak): p50 / p99 Leyyo
  1.1 / 3.3 ms, NestJS on Express 0.8 / 1.8 ms, on Fastify 0.6 / 1.3 ms. First suspect: the garbage
  of common-1892; profile the CPU of one request after it.
  - 2026-12-18: a read is level with NestJS on Express (p50 0.120 against 0.134 ms; Fastify 0.107),
    a list +3.5 µs CPU. The gap is in refused calls: a 404 takes 49.6 µs against 22.4; about 10 µs
    and 9.5 KiB of it is the `info` "handler finished" line of every refused call (log-66; to
    decide), the rest the stack capture, `paramTool.build` / `flatten`, `toErrorResult` and the
    masking of the error reply. Next: run the soak (nvl-66) again on the new builds.

### app

#### From the SDK list (user, 2026-11-18)

- [app-13][low] Run the secret stores and the analytics sinks against real servers (built 2026-12-18:
  `@leyyo/app-config` with `config-aws`, `config-gcp`, `config-azure`, `config-vault`;
  `@leyyo/app-analytics` with PostHog, Segment, Mixpanel, Amplitude; tested with fakes): the clouds
  and the analytics services once an account is at hand; Vault / OpenBao and PostHog once the docker
  catalog has their containers.

### broker

- [broker-3][acc] **AWS and Azure against real servers** (2026-11-08): `@leyyo/broker-aws` was last run
  against LocalStack before the `dsr` migration; `localstack/localstack:latest` now asks for an
  account token (`LOCALSTACK_AUTH_TOKEN`), so `ly-localstack` does not start without `LOCALSTACK_AUTH_TOKEN` in `test-containers/.env` of leyyo/docker-compose. Run its suite with
  `BROKER_AWS_ENDPOINT` (LocalStack with a token, or a real account). `@leyyo/broker-azure` has
  not run against Service Bus or its emulator; run it with `BROKER_AZURE_CONNECTION_STRING`. Their
  replay (`isKept`: the SQS queue and the `dead-letters` subscription of `<topic>.dlq`, 2026-11-12)
  has not run on a server either.

#### Open standards (user, 2026-11-22)

- [broker-11][low] Check payloads against a **schema registry** (Confluent Schema Registry, Apicurio, AWS
  Glue): Avro, Protobuf or JSON Schema, the schema id in the message, the schema registered from
  the event's DTO at startup or by `leyyo-build`, compatibility checked before a deploy.

#### Stores (the user, 2026-12-07)

- [broker-433][low] Decide the inbox of a consumer: drop a second copy of a message by its
  `event-id` with a store of its own (`BrokerInboxRecords`, `docs/stores.md`) or through
  `@Idempotent` of `@leyyo/caller-idempotency`, which reads a key from the data today.

### bucket

#### Impala products (user, 2026-12-03)

- [bucket-316][imp] Once impala-rd's file storage server is built, connect leyyo to it:
  leyyo/bucket-mono and leyyo/file-mono have the drivers, uploads and downloads, but no hook for a
  managing server (quotas, a catalog of the files), so ask the user where the leyyo/impala split
  lies when impala's side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

#### Later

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

### cache

- [cache-2][nth] **More drivers**: the rest of `workspaces.md` (Valkey, an in-process cache, L1/L2).
- [cache-3][nth] Take **cache-aside revisions from Redis** instead of the pods' clocks, so clock skew
  between pods can't keep an old value: a counter per key bumped inside the compare-and-set
  script, the source record's own version, or at least Redis `TIME` inside the script.

### caller

#### Impala products (user, 2026-12-03)

- [caller-357][imp] Once impala-rd's gateway is built, let it fill the caller: the gateway writes
  the `Caller` header with `@leyyo/caller-gateway` and the services read it (`CallerFromGateway`);
  the leyyo side is built. Write the gateway side of `/behind-a-gateway/`. (the user,
  2026-12-03, through leyyo-site)

#### From the NestJS comparison, part 2 (user, 2026-11-22)

- [caller-392][low] Drop the fallbacks for what was stored before 2026-12-14, once the longest session lifetime has passed after the update is deployed: `shouldReadRawIds` of `@leyyo/caller-session-records` (unhashed session keys, caller-216; every `set` costs one more read meanwhile) and `CALLER_COOKIE_SHOULD_READ_UNBOUND_SIGNATURES` of `@leyyo/caller-cookie` (`s:` cookies signed over the value only, caller-215).

#### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`.

### cli

- [cli-1][low] Generate the hand-written units (`defineUnit`) of `@leyyo/build` from the manifest too
  (user, 2026-11-06); a `@Lazy()` class already gets its unit from `leyyo gen`'s
  `leyyo.lazy.gen.ts` (common-1475, 2026-11-27).
  - Needs the user (2026-12-19): nothing says which classes form a unit. Proposed:
    `@Lazy({ unit: 'RentalsUnit' })` groups classes and `leyyo gen` writes one `defineUnit` per name
    into `leyyo.lazy.gen.ts`; without the option nothing changes.
- [cli-2][nth] Port what is left of the legacy `@leyyo/leyyo-cli`: the package.json rule engine
  (`apply`; the rules and their sessions do it now), `init`, `assets` (`copy-assets.cjs`), `minify`
  (terser, javascript-obfuscator) and the changelog writer.

#### Type reflection (user, 2026-11-15)

- [cli-16][low] Type reflection, step E, what is left: the JSDoc tags in the catalog (after common-59
  builds it), and the canonical pipe note for core's own formats (`Email` / `ToEmail`): it is built
  (2026-12-19, cli-manifest 2.0.102: `canonical` of a `defineValidator` spec is a `cover` relation)
  and rule-mono is rebuilt with it (lock on cli-manifest 2.0.102; `@leyyo/rule-validator` carries
  the four relations from its next publish), but common-mono still builds with `@leyyo/build` 2.0.55
  / cli-manifest 2.0.76: `npm update @leyyo/build @leyyo/cli-eslint` stops with ERESOLVE there
  (cli-eslint's peer on `@leyyo/core` against the workspace's own core), so its manifests also lack
  `modes`.

#### Editor support (user, 2026-11-15)

`@leyyo/cli-ts`, `@leyyo/cli-eslint`, `@leyyo/cli-schemas` and `leyyo editor` are built
(2026-11-18), with the editor entries of core, common-i18n, server, entity and grpc.

- [cli-25][low] Try the editor support in a real VS Code and IntelliJ on a project prepared with
  `leyyo editor`: the completions, warnings and fixes of `@leyyo/cli-ts` and the area entries,
  the ESLint rules, the JSON schemas and the tasks / run configurations (only tested through a
  tsserver started in a test so far); `typescript.tsserver.nodePath` when the editor's Node is
  older than 26.
- [cli-26][low] Add `@leyyo/cli-ts` to the Leyyo repositories (a dev dependency, then `leyyo editor`
  puts its plugin into `compilerOptions.plugins`); only common-mono, grpc-mono, entity-mono and
  server-mono install it, and none loads it in a tsconfig yet. `@leyyo/cli-eslint` is loaded by all
  58 since 2026-12-17's check. scheduler-mono's `// claude-ignore sty.3` marker
  (`workspaces/http/src/api.ts`, `SchedulerApi`) is the developer's to swap; `leyyo/max-endpoints`
  does not report the contract today.

#### From the notes (user, 2026-11-17)

- [cli-10][low] Decide the topic-name check (nam.9) per driver: MQTT topics use `/`, Pub/Sub has
  topics and subscriptions (`~/.claude/notes/leyyo-cli.md`, transport kinds).

#### `leyyo dev` (user, 2026-11-18)

- [cli-22][low] Run several services together with `leyyo dev`: the applications of a monorepo or the
  services of a playbook, each with its servers (one container per server, shared), their
  addresses given to each other (the URL of one service in the `.env` of those that call it) and
  their logs merged in one terminal, each line with its service. v1 runs one service (design in
  `docs/design.md`).

#### From the card check against NestJS 12.5 (user, 2026-11-20)

#### From the NestJS comparison (user, 2026-11-22)

- [cli-31][low] Let applications write CLI commands on the DI container (a command stereotype with
  typed options from a DTO, run as `node dist/main.js <command>`), as nest-commander does; the
  arguments of `leyyo` itself are parsed by hand (`workspaces/base/src/commands.ts` near 1144).
  - Needs the user (2026-12-19): core's `tasks` reads its request only from `LEYYO_TASK`, so this
    needs a core change. Does the command stereotype live in `@leyyo/core` beside `tasks`, or in a
    new `@leyyo/cli-command`? Proposed: in core, `@Command({ name, description, options: Dto })`
    resolved from the container and registered as a task, argv cast through the DTO; cli-mono then
    adds `leyyo g command` and the manifest listing.

#### AI-assisted development (user, 2026-11-22)

- [cli-418][low] Publish a Leyyo plugin for Claude Code (skills over the same `llms.md` content and `leyyo mcp`), and look at the other agents' equivalents.

#### Release, more proposals (user, 2026-11-22)

- [cli-419][low] Add the first release codemod to the `codemods` registry of `@leyyo/cli`
  (`workspaces/base/src/local/codemods.ts`) with the first breaking release: `leyyo update` runs the
  codemods whose release its raises cross (built 2026-12-19, cli 2.0.148, `--no-codemods` skips);
  the registry holds only `formats`, without a release.
- [cli-420][low] Add the `events` template to `leyyo new --template` (`crud`, `scheduler` and `serverless`
  are built, 2026-12-19). Decide first how it runs at once: the memory broker is a test helper that
  `main.ts` never imports, so it needs either an exception to that rule or a broker in a container
  (NATS) for `npm run dev`.

#### From an outside review of the site (user, 2026-11-24)

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

### cloud

#### Accounts (2026-11-22)

- [cloud-4][acc] Run the credential chains on real accounts, which the tests reach only through the
  clouds' libraries with fakes: AWS profiles, assumed roles and IRSA (web identity) on EKS; Azure
  managed identity and AKS workload identity, and Cosmos DB's data plane with Entra ID; Google
  Cloud impersonation and Gmail's domain-wide delegation (`subject`), with ADC on GKE.

### columnar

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

#### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

### delayed

#### Impala products (user, 2026-12-03)

- [delayed-103][imp] Once impala-rd's delayed-queue server is built, connect leyyo to it: the leyyo
  side has `DelayedJobHook` (`finished` only); what else a managing server needs (the jobs waiting,
  cancel, retry) has no hook today, so ask the user where the leyyo/impala split lies when impala's
  side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

The delayed jobs of leyyo/delayed-mono (2026-11-25): one-off jobs at a time, in a store the
application attaches, tied to records; see its `docs/design.md`.

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [cli-706][low] Decide whether the start of an application lists its routes (nvl-t135): it
  shows only a count, where NestJS logs a line per route. The manifest part is done (2026-12-16,
  cli-manifest 2.0.93: `dist/leyyo.manifest.json` lists the routes of the rules a controller
  extends); `leyyo list routes` reads them. Needs the user's decision: a line per route at start
  (noise in production logs) or only on a developer machine.

### doc

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [doc-222][low] Fill the `values` of the `-wide` widgets on the backend (`MoneyWide`, `UnitWide`,
  `DateWide` of `@leyyo/caller-types`, 2026-12-11): a helper that, on save, writes the amount in the
  `selected` currencies (from a rate source of the service), the units (from the unit lookup) and
  the time in the IANA zones, and drops values sent by a client; today each service fills them.

### document

(`docs/design.md` D6).

- [document-4][acc] **Cosmos DB against an account**: the shared suite of `@leyyo/document-cosmos` passes
  on the Linux emulator (`vnext-preview`, 2026-11-07; now `ly-cosmos`), which is a separate
  implementation on PostgreSQL. Run it once on a real account (`DOCUMENT_COSMOS_ENDPOINT`,
  `DOCUMENT_COSMOS_KEY`): the ETag on a batch delete, the read checks by patch (`docs/design.md`
  section 3) and `BETWEEN` in parentheses were seen only there.
- [document-5][low] **DynamoDB through indexes**: queries on a global secondary index (`Query` instead of
  `Scan`) when a condition names its key; `ensureIndex` creates nothing until then.

### email

#### Impala products (user, 2026-12-03)

- [email-288][imp] Once impala-rd's messages server is built, connect the mails to it:
  leyyo/email-mono sends through its drivers and has no hook for a managing server (templates, a log
  of what was sent, the provider chosen centrally), so ask the user where the leyyo/impala split
  lies when impala's side exists; the SMS side is sms-326. Write its site page. (the user,
  2026-12-03, through leyyo-site)

#### Future providers (2026-11-21)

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

#### Accounts (2026-11-22)

- [email-8][acc] Run the live tests on real accounts (`EMAIL_{DRIVER}_*` and the test recipient of each
  README): every driver moved off its SDK (Tencent, ACS, Alibaba on `@leyyo/http-signers`) and
  every driver on `@leyyo/cloud-*` (SES and Yandex, Azure Graph and ACS with Entra ID, Gmail with
  domain-wide delegation and `subject`) has run only against fakes.

### entity

Postponed on 2026-11-01 while designing (see `design.md`).

- [entity-746][acc] Run `recordStoreSuite` of `@leyyo/record-testing` and the feature store suites on it (webhook, lock, caller idempotency and sessions, scheduler, delayed, file-chunked, flow) on Cosmos DB, Firestore and DynamoDB once an account is at hand (`DOCUMENT_COSMOS_*`, the Firestore and DynamoDB keys); memory, PostgreSQL, MySQL, SQL Server, Oracle, MongoDB and Couchbase pass (2026-12-02). Then drop their "not yet run" notes in the READMEs of the record stores. (Was entity-712.)
- [entity-987][low] Confirm the shape of `@leyyo/entity-trash` 0.1.0 (experimental, built 2026-12-19
  without a written design beyond "a workspace of its own"): `EntityTrash` is an `EntityLoop` beside
  the worker, whose own purge stays on by default (`purgesTrash`); search tombstones are purged after
  `SearchTombstoneSettings.retentionDays`, default 7; the order of search writes is a lock per record
  (`searchWriteTurn()` of `@leyyo/entity-trash/lock`, `waitMs` 10 s, `leaseMs` 30 s), not external
  versioning (2 of the 18 engines have it).
  - Needs the user: the defaults (7 days, both purges on) and the lock over versioning.
- [entity-648][low] Decide the edge side of entity-mono's loops and stores (2026-11-28:
  `connectionScope` and `EntityLoop.tick` on `scheduledRounds` are built): under
  `isolateBackgroundWorkHost`, should started loops (outbox relay, trash purge) still run their own
  loop (waits due at `runDue`) or only through `tick`; should `tick` be required on `EntityLoop`;
  which entity adapters run `request` (with common-218) and whether `RecordStoreHost` opens a
  request-scoped store per request (with sql-23).
  - Proposed (2026-12-19): under `isolateBackgroundWorkHost` started loops run only through `tick`;
    `tick` becomes required on `EntityLoop` (`EntityTrash` of `@leyyo/entity-trash` has it); the
    adapter and request-scoped store questions wait for common-218 and sql-23.

#### Later

- [entity-6][acc] Run **Cosmos DB partitions per isolation** on an account (built offline on 2026-11-13:
  `.isolationKeys(true)` and `cosmosEntityPartitions.partitioner`, design 6.1): the repository
  tests of `workspaces/base` on `DOCUMENT_COSMOS_ENDPOINT` with both on, and a way to move the
  documents of an existing store to the keys that start with the isolation. (the user, 2026-12-02: acc, needs a Cosmos DB account)
- [entity-12][nth] Add **storage per tenant**: a collection or scope per isolation value.

#### Lifecycle hooks and notifications (user, 2026-11-15)

#### From impala IAM (user, 2026-11-25)

#### Security review (common-221, part 2, 2026-12-02)

See `common-mono/docs/security-review-2026-11.md`. The binding of an encrypted field to its record id found there is protect-5.

- [entity-715][low] Take the fallback read of `entity.<FQN>.<field>` out of `open` and `reseal`
  (`workspaces/base/src/encrypted-fields.ts`) once no record holds such a payload (written before
  2026-12-02; `encryptStored` / `reseal` rebinds them). The history value is a chain since
  2026-12-19 (`entity` > `history` > FQN > field, entity 2.0.123; history-mono's `HistoryReveal`
  reads the old one text as a fallback), so a swap is only possible with history values written
  before that day.
  - Needs the user (2026-12-19): remove both fallbacks outright? Proposed: yes, leyyo is unpublished
    and only development data predates the change.
- [entity-731][low] Decide whether the texts by field of a search (`{index}_fields`) are written
  always or only with a warning: today only while a security package is installed
  (`fieldGuard.hasHook`). The rest is built (2026-12-19, entity 2.0.123: a multi-word text of a
  caller with hidden fields is searched word by word, at most 8 words, candidates from the first
  1000 documents of the rarest word; a field-limited query in `@leyyo/search` would do it in one
  search).
  - Needs the user (2026-12-19). Proposed: keep it, and log one developer warning when a narrowed
    search meets an entity whose records have `parts: 0`, pointing to `repo.reindex()`.

#### Impala products (user, 2026-12-03)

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

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [entity-778][low] Write several records in one transaction, and change many records in one write (nvl-t647, nvl-t649): after a failed second write the first stays with its history entry; a discount is a loop of `update`.
  - Needs the user (2026-12-19), new API. Proposed: `repositories.transaction(async (tx) => ...)`
    over one store, and `repo.updateMany(filter, patch)` as a bulk job with one event per record.
- [entity-779][low] Decide what the history keeps of a changed field without `@InHistory` (nvl-t645): it is named in `fields` with no values, and the created entry leaves it out.
  - Proposed (2026-12-19): keep naming it in `fields` without values (it says "changed" without
    leaking) and leave `record-created` as it is.

#### Records contract (the user, 2026-12-07)

- [record-16][np] Add `@leyyo/record-firebird` to leyyo/record-mono on `@leyyo/sql-firebird` (sql-387) once Firebird ships JSON functions (the user, 2026-12-16). Firebird 5 has no JSON type and no JSON functions, so a condition or an index on a property of the stored JSON is not possible; `JSON_VALUE`, `JSON_QUERY`, `JSON_EXISTS` and `JSON_TABLE` are pull requests for Firebird 6 (JSON kept as text), not confirmed released (checked 2026-12-16). With them, the store keeps the `(key, value, cas)` table of the other SQL stores and indexes properties with `COMPUTED BY` indexes. A store on Firebird 5 that scans every query in the process (no property or unique indexes) was weighed and turned down; it waits for Firebird 6 (the user, 2026-12-17).

### error

Error reporting to outside trackers (leyyo/error-mono; the error classes stay in `@leyyo/core`). One driver per tracker, each waiting for an account (the user, 2026-12-16). GlitchTip and self-hosted Sentry take the Sentry protocol, and Datadog, New Relic, Axiom and Honeycomb read OTLP from `@leyyo/app-otel`; they need no driver.

- [error-1][acc] Add Rollbar `@leyyo/error-rollbar` (`rollbar`, the item API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-2][acc] Add Bugsnag (SmartBear Insight Hub) `@leyyo/error-bugsnag` (`@bugsnag/js`, the event API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-3][acc] Add Honeybadger `@leyyo/error-honeybadger` (`@honeybadger-io/js`, the notice API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-4][low] Add Airbrake `@leyyo/error-airbrake` (`@airbrake/node`, the notice API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a local Errbit, which takes the same API and runs from Docker (`errbit/errbit` with MongoDB, the `ly-mongo` container), so no account is needed; add it to the ly-* containers of leyyo/docker-compose.
- [error-5][acc] Add Raygun `@leyyo/error-raygun` (`raygun`, the crash reporting API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-6][acc] Add AppSignal `@leyyo/error-appsignal` (`@appsignal/nodejs`, its error reporting without its own instrumentation) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-8][acc] Add Azure Application Insights `@leyyo/error-azure` (exception telemetry through the Azure Monitor exporter or the ingestion API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-9][acc] Add Google Cloud Error Reporting `@leyyo/error-gcp` (`@google-cloud/error-reporting`, or a log entry of the reported-error form) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-10][low] Add Exceptionless `@leyyo/error-exceptionless` (`@exceptionless/node`) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a local server: Exceptionless is self-hosted from its Docker image (`exceptionless/exceptionless`), so no account is needed; add it to the ly-* containers of leyyo/docker-compose.

### file

- [file-236][mid] Lower the CPU of a chunked upload (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): 2.6 s / 5.4 s against tus 474 / 923 ms, about 81–84 ms of CPU a chunk against 16; a small request while chunking waits 7–8 ms against 2.
  - Profile of 2026-12-13 (12 chunks of 8 MiB, the large-upload sample): the bytes were hashed three times, the chunk's SHA-256 (the repeat check, about 3 ms a chunk), the part's MD5 (`writePart`, about 12 ms) and the MD5 of the whole object again at the completion (`writeObject`, about 11 ms). Cut (bucket-fs, bucket-t323): the completed object takes S3's multipart etag from the parts' MD5s, so the second MD5 is gone. Left: vs-nestjs to re-measure against tus.
- [file-233][mid] Measure the graceful stop of a chunk being sent by hand (vs-nestjs large-upload, not in the suite): since 2026-12-11 the drain of `ChunkedUploadHost` runs after the HTTP server's and waits for the chunks being written (`uploadFlow.settle`, file-t239); a SIGTERM 4.8 MiB into a chunk should exit after the server's drain time with `HEAD` answering the bytes that arrived, as a cut does (nvl-t876). Needs `@leyyo/server` with server-t553 (a cut tus body kept) in file-mono's lock; 2.0.47 there has none.

#### Impala products (user, 2026-12-03)

- Measured with the sample's store (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): tus is about five times faster (1000 MB in 942 ms against 5.3 s; per 8 MiB chunk about 44 ms and 80 ms of CPU against 8 ms and 16 ms) and 117–129 MiB lower at the peak; find where the time of a chunk goes (copies, the checksum, the store's writes).
  - Also (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): three uploads at once 6.9 s against 1.0 s; peak RSS 478–501 against 349–384 MiB.
- [file-173][imp] Once impala-rd's export product holds code, connect leyyo to it: leyyo/file-mono
  writes downloads (`xlsx`, chunked) inside a service and has no hook for an export run elsewhere,
  so ask the user where the leyyo/impala split lies when impala's side exists. Write its site page.
  (the user, 2026-12-03, through leyyo-site)

The flows of files over HTTP: a new monorepo, leyyo/file-mono (the user, 2026-11-26). It builds on `@leyyo/server` (the routes) and `@leyyo/bucket` (where a file ends), and holds the upload rules and the probe too: `@leyyo/bucket-upload` and `@leyyo/bucket-probe` moved here as `@leyyo/file-upload` and `@leyyo/file-probe` (the user, 2026-11-26). bucket-mono keeps the storages only.

### flow

#### Impala products (user, 2026-12-03)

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

- [flow-263][nth] Wait for the same event several times in one wait (the user, 2026-12-03): a `count` on `SagaWait` (`waitFor: { event, key, count, timeoutMs }`, `workspaces/saga/src/saga.ts`) and on the `Wait` node of the engine (`workspaces/engine/src/logic-nodes.ts`, `_runWait`); the step's result or the node's output is then the list of the data of the signals, in the order they came, and the timeout says how many came. Today it takes a `Foreach` or `While` around a `Wait` in the engine, and one waiting step per event in a saga. Decide first whether two signals with the same data count twice (a sender that retries) or need an id of their own.
- [flow-264][nth] Match a waiting run by a condition on the signal's data beside its key (the user, 2026-12-03): a `where` on `SagaWait` and on the `Wait` node, in the filter operators of `pag` (data, never a function: the run is kept in a store and another pod may take the signal), checked after the runs are found by the key (`saga-waits.ts` `signal`, `flow-engine.ts` `signal`); a signal that does not match leaves the run waiting. Today the sender checks before it signals, or an `If` node after the `Wait` does, which cannot go back to waiting without a loop.

### graphdb

- [graphdb-1][acc] **Neptune on a real cluster** (postponed by the user, 2026-11-07):
  `@leyyo/graphdb-neptune` is tested only against a fake server; run `graphSuite` with
  `GRAPHDB_NEPTUNE_URL` (and `GRAPHDB_NEPTUNE_REGION` for IAM) once a cluster is at hand. With it, check the records (the records tests of `graphSuite`, 2026-11-20): that Neptune takes the openCypher of `getRecord` / `setRecordIf` (`OPTIONAL MATCH … WHERE e IS NULL CREATE`, `count` after `DELETE`) and that concurrent writers are serialized or fail with `ConcurrentModificationException`; the fake server answers one request at a time and cannot show a race.
- [graphdb-3][acc] **Neptune Gremlin with IAM**: `@leyyo/graphdb-gremlin` connects to Neptune without IAM
  today; a signer of the WebSocket handshake (SigV4 headers, refreshed on reconnect) would add it,
  in `@leyyo/graphdb-neptune` on top of the Gremlin driver.
- [graphdb-4][nth] **Neptune over Bolt**: openCypher over Bolt with a SigV4 auth token, if HTTPS is ever
  too slow; it would make the Neptune driver depend on `@leyyo/graphdb-neo4j`.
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

### grpc

#### Later

- [grpc-9][low] Add the gRPC port to the Kubernetes yaml and the gateway (the devops topic).
- [grpc-12][np] Fill `peer` of `GRPC_CALL` with Connect (its handler context does not give the
  client's address).

### history

The open work of leyyo/history-mono; the decisions are in `design.md`.

#### Later (design section 6)

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [history-44][low] Offer the history store and reader as packages (history finding 1): only `@leyyo/history-contracts` and `-types` are on the registry, `@leyyo/history-service` is a private application that needs a broker; on PostgreSQL alone the handler, the table and the route are written by hand.
  - Since 2026-12-18 (history-2) the service needs a security provider to start, and history-1 a
    key ring of `@leyyo/protect`; decide with the boundaries how a deployment and a developer
    machine (`leyyo start`) attach them (today only code before `lifecycle.start()` can).

### http

#### Later

#### Security review (common-221, part 2, 2026-12-02)

See `common-mono/docs/security-review-2026-11.md`.

### legacy

#### Later

- [legacy-1][nth] **SMTP** (sending mail) is not a legacy system; it belongs to a mail repo of its own if
  needed.
- [legacy-2][acc] **Real servers**: LDAP has run on lldap only (modify refused, a duplicate add answered
  with code 1), not on OpenLDAP or Active Directory, and StartTLS never on a server; IMAP's
  STARTTLS and XOAUTH2 not on a server; FTP's implicit FTPS not on a server; SOAP only on its
  in-process server.

##### From the notes (user, 2026-11-17)

- [legacy-4][low] ssh: a timed-out exec keeps running on the server (`ssh/src/ssh.ts` near 578 closes the
  channel). Needs the user (2026-12-16): ssh2 sends no `signal('KILL')` once the command's stdin
  ended (`Channel.signal` checks `writable`), and every exec ends its stdin; the ways are ssh2's
  private `_client._protocol.signal`, or a pty (`pty: true`, so the server hangs the command up,
  but stdout and stderr merge). `shellQuote` is exported since legacy-ssh 2.0.21.

### llm

#### Impala products (user, 2026-12-03)

- [llm-310][imp] Once impala-rd's AI product (LLM, MCP) holds code, connect leyyo to it:
  leyyo/llm-mono calls the models inside a service and has no hook for a managing server (keys,
  budgets, prompts kept centrally), so ask the user where the leyyo/impala split lies when impala's
  side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

- [llm-1][acc] **Suites against the real providers**: not run yet for OpenAI, Qwen, Anthropic, Google,
  Mistral and Bedrock, nor for the new Azure OpenAI driver (no keys on the developer machine). Run
  them with the `LLM_{DRIVER}_*` keys of `CONTRIBUTING.md` and fix what the providers answer
  differently.

- [llm-9][nth] **More drivers**: DeepSeek, Groq, xAI and Together run through `@leyyo/llm-openai` with
  a `baseUrl` today; own packages if their differences grow. Cohere, Vertex AI's Anthropic models.

#### From the SDK list (user, 2026-11-18)

- [llm-15][low] Run rerank, the embeddings and the chat of `@leyyo/llm-cohere`, `@leyyo/llm-voyage` and
  `@leyyo/llm-jina` (built 2026-12-18, tested on fakes) against real accounts.

#### From the NestJS comparison (user, 2026-11-22)

#### Open standards (user, 2026-11-22)

### lock

A new monorepo, leyyo/lock-mono (the user, 2026-12-02): one lease and fence for every repo that holds a claim (review 2 finding family 5.1).

### migrate

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

### mqtt

- [mqtt-1][acc] **AWS IoT against an account**: `@leyyo/mqtt-aws` runs the shared suite against
  Mosquitto (`MQTT_AWS_AUTH=none`); X.509, SigV4 and custom authorizers are tested only by their
  types until an account is at hand. A refused subscription of aws-crt is untested too (Mosquitto
  grants every filter).
- [mqtt-2][acc] **Azure** (`@leyyo/mqtt-azure`, when needed): Event Grid's MQTT broker works with the
  MQTT.js driver already; the IoT Hub device SDK (`azure-iot-device-mqtt`) fits devices, not
  services, so it waits for a need.
- [mqtt-4][np] **Broker on MQTT 5**: Aedes speaks MQTT 3.1 and 3.1.1 only; when it supports MQTT 5, the
  in-process tests cover the headers too.
- [mqtt-5][low] **Broker clustering**: Aedes keeps its subscriptions and retained messages in memory;
  several pods need `aedes-persistence-redis` and `mqemitter-redis`, on `@leyyo/cache-redis`.
- [mqtt-6][nth] **A connection inside the broker**: services in the same process as the broker connect
  over TCP today; a driver on the broker's own `publish` / `subscribe` would skip the socket.

### newsql

- [newsql-1][nth] **More drivers**: OceanBase (MySQL protocol, like TiDB), SingleStore (MySQL protocol),
  YDB (its own SDK) and Aurora DSQL (PostgreSQL protocol, IAM tokens as passwords), when a use
  needs them.
- [newsql-3][nth] **YugabyteDB smart driver**: `@yugabytedb/pg`, which spreads the connections over the
  nodes; one host per connection today.
- [newsql-5][acc] **Real clusters**: the suites ran only against local containers (CockroachDB,
  YugabyteDB, TiDB) and the Spanner emulator; run them on real clusters, the migrations (`migrateCheck`)
  included: CockroachDB's advisory lock across nodes, Spanner's lease row and schema changes on a
  real instance.

### nvl

The NestJS comparison repository leyyo-dev/nest-vs-leyyo-mono (private until leyyo is on npm).

- [nvl-75][mid] Measure the first minute on a function-shaped machine (the user, 2026-11-27, through the vs-nestjs session: "yada ilk 1 dk, çünkü serverless'te önemli olan o"). The developer machine is measured (2026-12-10, `workspaces/first-minute` of nest-vs-leyyo-mono, `results/first-minute-2026-12-10.json`); left: the same command in a container with one vCPU and 512 MB, then 1024 MB (`docker run --cpus=1 --memory=512m ...`, `--suffix linux-512m`; the README of the topic has the command), about 80 minutes each or more, and its tables in the README and on the site. Lambda's own init and snapshotting are not measured unless a real Lambda can run.
- [nvl-6][mid] A fourth round of scenarios for the advantages only asserted today (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`): duplicate framework copies (`packageGuard` against two `@nestjs/core`); translated validation messages; the raw body next to the parsed JSON for a webhook signature; config validation reporting every error at once, and config apart from `process.env` in tests; the size of a test's setup (override one provider); `forRoot`/`forRootAsync` against the provider chain; an `APP_GUARD` in a feature module turning global; WS and SSE listener cleanup; a remote error revived as its class across services (Nest: a plain `HttpException` or axios error). Nest as its docs say, real processes, every disproved claim reported. Overlaps nvl-35 (two services, one using the other's SDK).
- [nvl-7][acc] Turn on the CI of the scenarios (the schedule and push triggers commented out in `.github/workflows/scenarios.yml`) once the leyyo packages are on a registry GitHub Actions can reach (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`). (the user, 2026-12-02: acc, needs an npm publish)
- [nvl-822][low] Measure Kafka partitions handled at once (proposed by the vs-nestjs session, 2026-12-03, from the nvl-8 re-run: the rows A22 to A24 of `workspaces/messaging` use one key on one partition, so nothing measures broker-8's partition reader): a failing message that retries on one partition and a good one on another, is the good one handled while the first still retries, and does the order within each partition hold; Nest as documented (`@nestjs/microservices` on kafkajs) plus the usual community row; real processes on `ly-kafka-test`, a new test id.
- [nvl-27 nvl-28 nvl-29 nvl-30 ][] Measure turning some logging off while running, through a hook: a fake hook sets `velo.billing` to `warn` and `velo.reports` to `silent`; check that only those loggers change, on every pod (two processes), the others keep their levels, and the change is audited and can be reverted. Nest row: `Logger` levels are global and set at start; is there a per-logger runtime path without custom code? (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Simulate it with a fake hook server or sender in the test, no real config or text server. Where Nest cannot do it, the row says plainly that Nest has no such feature, and states what it would take (the community package if one exists, or roughly how much hand-written code), without building it. Results and code excerpts go to leyyo-site and the vs-nestjs session.

### orm

The order and the decisions are in leyyo/common-mono's `docs/orm-adapters.md` (2026-11-08).

#### `@leyyo/orm-mikroorm`

#### `@leyyo/orm-drizzle`

- [orm-2][np] **SQL Server and Oracle** when Drizzle has drivers for them.

#### From the NestJS comparison (user, 2026-11-22)

### outbox

Decided by the user, 2026-12-07: an outbox area of its own in leyyo/outbox-mono (not in leyyo/core),
attached like a data source, several by name; queue and entity move onto it, entity last.

### payment

#### Future providers (2026-11-21)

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

#### The base (2026-11-21)

#### Later phases (2026-11-21)

- [payment-12][low] Add subscriptions and billing (the scope of Laravel Cashier): Stripe Billing, Paddle
  Billing, Mollie subscriptions, and the billing services Chargebee, Recurly, Zuora, Maxio,
  Lago, Orb and Polar (plans, trials, coupons, invoices, dunning), as an area of its own.
- [payment-13][low] Add payouts (Stripe payouts, PayPal Payouts, Adyen transfers, Razorpay X).
  - Needs the user (2026-12-19): is a payout "pay a third party" (PayPal Payouts, Razorpay X) or
    "settle my balance" (Stripe payouts)? Proposed: third parties only, in a package of its own.
- [payment-14][low] Add marketplaces and split payments (Stripe Connect, Adyen for Platforms, PayPal
  partner payments, Mangopay, Craftgate and iyzico sub-merchants).
- [payment-15][low] Add disputes to the drivers left: Mollie (its `chargeback.*` / `dispute.*` events are in
  beta, on request), Mercado Pago, iyzico, Craftgate, PayTR, Amazon Pay, WeChat Pay, and reading and
  answering for Adyen (its Disputes API is another service and key) (built 2026-12-19, payment 0.1.39:
  `getDispute`, `answerDispute`, dispute events; Stripe, Checkout.com, Square, Braintree, PayPal,
  Razorpay, Adyen events, Paddle events; all against fakes only).
- [payment-16][low] Add saved customers and methods to the drivers left: Adyen, Checkout.com, Mercado Pago,
  iyzico, and Craftgate (its card API takes the card number, which design decision 4 rules out) (built
  2026-12-19, payment 0.1.39: `saveCustomer`, `saveMethod`, `listMethods`, `customerId` on `create`;
  Stripe, Square, Braintree, PayPal methods only, Mollie customers only).

#### Drivers (2026-11-21)

- [payment-17][low] `@leyyo/payment-adyen`: allow a manual capture on hosted sessions once Adyen's docs
  confirm it (refused now).
- [payment-18][low] `@leyyo/payment-checkoutcom`: check its error codes `payment_not_found` and
  `idempotency_key_reused` on an account (the digits of each currency and the refund's reason are
  built, 2026-12-18).
- [payment-21][low] `@leyyo/payment-mollie`: drop the classic webhook path once Mollie opens next-gen
  events of payments to every account (`lines` built 2026-12-18).
  - Note 2026-12-19: Mollie's page lists the `payment.*` events as supported on all accounts but still
    recommends classic webhooks for payments; look at a live Dashboard before dropping the path.
- [payment-22][low] `@leyyo/payment-braintree`: one connection for several merchant accounts (a map from
  the currency to `merchantAccountId`; the config shape is the user's), and the mapping of
  `transaction_settled`, `transaction_settlement_declined` and `transaction_disbursed` (`verify`
  built 2026-12-18).
  - Needs the user (2026-12-19): the config shape; the event mapping is built. Proposed:
    `merchantAccounts: { EUR: 'id', USD: 'id' }`, env `PAYMENT_BRAINTREE_MERCHANT_ACCOUNTS=EUR:id,USD:id`,
    `currency` + `merchantAccountId` stay the default pair, a currency outside the map is refused.
- [payment-23][acc] `@leyyo/payment-razorpay`: Orders with a `client` action for `checkout.js`, and its S2S
  payment APIs if they open without Razorpay's approval; check three-decimal currencies (KWD, BHD,
  OMR) on a test account. (the user, 2026-12-02: acc, needs a Razorpay test account)
- [payment-24][low] `@leyyo/payment-mercadopago`: the identification types of each country for
  `nationalId`, and its newer Orders API (`/v1/orders`).
- [payment-26][acc] `@leyyo/payment-craftgate`: check on a sandbox account what its login-only docs hide
  (the statuses of errors, the unit of `eventTimestamp`, `payloadId` of each event, `returnBackUrl`,
  the unit of `ttl`, the page language, cancel through the refund API, a partial `paidPrice` on
  post-auth), then map `expiresAt` to `ttl` and `locale`; partial refunds of payments with several
  transactions; 3-D Secure on `create` (`3ds-init`, `3ds-complete` and its callback hash). (the user, 2026-12-02: acc, needs a Craftgate sandbox account)
- [payment-27][acc] `@leyyo/payment-paytr`: show pending and failed payments in `get` once PayTR documents
  them (they read as not found now), its bank-transfer iFrame, and check on a test store whether a
  reused `merchant_oid` is refused and the texts of its errors. (the user, 2026-12-02: acc, needs a PayTR test store)

#### Accounts (2026-11-21)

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

#### Drivers (2026-11-22)

### playbook

#### hook (`workspaces/hook`)

- [playbook-3][low] **Persistence**: everything is in memory and one process serves everything. A real
  server keeps the registry and the channels in a store and shares the shared-poll cursors between
  its replicas.

#### With the modules of later areas, at the end of the leyyo work (user, 2026-11-20)

Same phase as playbook-1; no level yet (the user: "same phase as playbook, not now").

#### From the notes (user, 2026-11-17)

### protect

#### Keys

- [protect-1][low] Add master keys in a KMS: AWS KMS, Google Cloud KMS, Azure Key Vault and Vault Transit
  wrap and unwrap the data keys instead of `PROTECT_MASTER_KEYS` (the user, 2026-11-18), one driver
  package each (`@leyyo/protect-aws`, ...), chosen per application; the stored keys keep their
  format with the KMS key in `masterId`. See `design.md` section 8.
- [protect-3][low] Authenticate the revocation in the store (a MAC of `revokedAt` by the master key), so
  someone who may write the store cannot lift a revocation.
  - Needs the user (2026-12-16): a MAC (or rewrapping with `revokedAt` in the binding of
    `_binding`) catches a removed `revokedAt`, but not a writer who puts back the whole record of
    before the revocation (the old `wrapped` stays valid under the master key). Against that only a
    new master key after a revocation (`rewrap`), or a signed list of the revoked ids checked against
    something the store cannot write, helps. Pick one.
- [protect-4][nth] Purge keys that are expired and revoked for a set time (`keyRing.purge(before)`),
  with a report of what it would delete first.

#### Users

- [protect-7][nth] One-time tokens: a payload that is refused after its first use (a record of used ids
  until their end).

#### From the NestJS comparison, part 2 (user, 2026-11-22)

#### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`. The unauthenticated revocation flag found there is protect-3.

### queue

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

### rule

#### Impala products (user, 2026-12-03)

- [rule-225][imp] Once impala-rd's business rules product holds code, connect leyyo to it:
  leyyo/rule-mono checks and converts values inside a service and has no hook for rules managed
  elsewhere, so ask the user where the leyyo/impala split lies when impala's side exists. Write its
  site page. (the user, 2026-12-03, through leyyo-site)

#### Named properties and scopes

- [rule-1][low] Add nested scopes (items of items) to the rules, once leyyo/core has them.

#### Validators on zod

#### Formats on the validator library

#### Texts

- [rule-5][low] Add the texts in other languages.
  - Needs the user (2026-12-19): which languages, and who checks the translations? Every workspace
    has only `en.json` (txt.1.1). Proposed: `tr.json` first, with a test that each language file has
    the keys of `en.json`.

#### Format types (user, 2026-11-15)

- [rule-10][low] Add the country packages of the format types (split from rule-9, user, 2026-11-17; the
  generic formats are all built: dot-part names 2026-12-17, basics, safety, time and identifiers
  2026-12-18, commerce, network and i18n 2026-12-19): everything of one country lives in one package
  of that country, its types, validators and pipes together. `workspaces/tr` is `@leyyo/rule-tr`
  (`Tckn`, `Vkn` with their check digits, `MersisNo`; personal data), FQNs `leyyo.rule.tr.*`; its
  types also in the dependency-free subpath `@leyyo/rule-tr/types` for `-types` packages and
  Angular. Another country is another workspace (`rule-de`, ...). Formats shared by countries stay
  generic with a country option (`PostalCode<{ country }>`, `VatNumber`, `PhoneNumber`,
  `Iban<{ countries }>`).
  - Needs the user (2026-12-19), with the proposals: (1) do `IsTckn` / `Tckn` leave rule-validator and
    rule-types under a new FQN? Proposed: yes, straight to `leyyo.rule.tr.IsTckn`, no alias (leyyo is
    unpublished). (2) Does `Tckn` have a canonical pipe? Proposed: no, eleven digits have one form;
    `Vkn` alike; `MersisNo` only if a spaced or dashed form is taken. (3) Where do the generated tags
    live? Proposed: in `@leyyo/rule-tr/types`, written by the same `rule-types.cjs` per workspace.

### scanner

#### Later (user, 2026-11-26)

- [scanner-106][acc] Run the suites of `@leyyo/scanner-aws` and `@leyyo/scanner-azure` against the real
  services: a bucket protected by GuardDuty Malware Protection for S3 with tagging on, and a storage
  account with Defender for Storage malware scanning (index tags and an Event Grid topic). Today
  they run on MinIO and Azurite with the tag written by the test, and the events only from the
  samples of the docs; check the object key encoding of the EventBridge event (`objectKey`) and the
  exact CloudEvents form of Defender's event there (`SCANNER_AWS_*` without `_ENDPOINT`,
  `SCANNER_AZURE_*`, `dsr.7.1`).

### scheduler

#### Impala products (user, 2026-12-03)

- [scheduler-314][imp] Once impala-rd's scheduler server is built, connect leyyo to it: the server
  keeps the registry of jobs and their runs and sends the commands; the leyyo side is built
  (`SchedulerHook`: `announced`, `started`, `progressed`, `finished`, `beat`, `controlChanged`,
  attached with `schedulers.hook(h)`, the broker and HTTP plugs; `docs/hooks.md` 5). Write its site
  page. (the user, 2026-12-03, through leyyo-site)

Postponed on 2026-11-06 while designing (see `design.md`).

#### Later

- [scheduler-10][low] **Hooks: `request` of a transport** (2026-11-08, `design.md` sections 7 and 8): the
  commands come only through `consume`; `request` is not used (no command needs an answer back
  yet).

### search

#### From the notes (user, 2026-11-17)

- [search-13][acc] Test `search-t258` fails on a real Atlas cluster, also at HEAD; fix it and rerun the suite
  on the account (deep audit).

#### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

### security

#### From the notes (user, 2026-11-17)

- [security-8][nth] An **`mtls` scheme** (client certificates), when a partner needs it without a service
  mesh; service-to-service trust stays with the mesh and the tokens (the user, 2026-11-17).

#### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`.

### server

#### Workspaces

- [server-4][acc] Add `@leyyo/server-yandex`: Serverless Containers
- [server-5][acc] Add `@leyyo/server-aliyun`: Function Compute, Serverless App Engine
- [server-6][acc] Add `@leyyo/server-oci`: OCI Functions
- [server-8][acc] Add `@leyyo/server-vercel`: Vercel Functions
- [server-9][acc] Add `@leyyo/server-netlify`: Netlify Functions
- [server-10][acc] Add `@leyyo/server-tencent`: Serverless Cloud Function
- [server-11][acc] Add `@leyyo/server-huawei`: FunctionGraph
- [server-12][acc] Add `@leyyo/server-digital-ocean`: App Platform
- [server-13][acc] Add `@leyyo/server-scaleway`: Serverless Containers
- [server-14][acc] Add `@leyyo/server-ibm`: Code Engine

#### Route checks at startup (user, 2026-11-15)

Every check runs once, as the route table is built; nothing is added to a call. A problem never
stops the application (the developer-problem rule of the global rules): it is a developer warning
at startup, also written to `.TODO.md` on a developer machine.

#### From the audit (user, 2026-11-16)

- [server-28][low] Let the GCP functions take the trace through `@leyyo/app-otel` / the core propagation
  instead of parsing `traceparent` themselves (`workspaces/gcp/src/functions.ts`, y:inf).
  - Looked at 2026-12-16: the provider reads the trace id only to use it as the correlation id of a
    call that has none (`correlateTraceId`), before a context exists. Core cannot answer that today:
    `tracing.extract` keeps an opaque parent in the running context and `CallTracer` has no way to
    name its ids, nothing works without a tracer plugged in, and the W3C propagator of
    `@leyyo/app-otel` does not read `X-Cloud-Trace-Context`. Needs first: `tracing.idsOf(headers)`
    in core (with `CallTracer.idsOf`), and a decision whether the correlation by trace id stays
    without `@leyyo/app-otel` (then the two patterns stay here as the fallback).
  - Built 2026-12-19: `tracing.idsOf(headers)` with the optional `CallTracer.idsOf` in core, and the
    GCP provider asks it first (server-t653). `@leyyo/app-otel` implements `idsOf` with the global propagator (2026-12-19). Left: decide
    whether the W3C `traceparent` parse moves into core as the no-tracer fallback (proposed) or
    correlation by trace id needs app-otel.
- [server-34][low] Finish the **platform catalog** in the CLI (`@leyyo/platform` with `platformCatalog`,
  the presets `@leyyo/platform/fly`, `/heroku`, `/railway`, `/render` and the start warning
  `leyyo.platform.preset.missing` are done, 2026-12-17): `leyyo doctor` runs the same check from
  `platformCatalog` and reminds of `CALLER_IP_TRUSTED_PROXIES`, `leyyo new --platform fly` writes the
  preset import (leyyo/cli-mono). Decide with the user: the presets name only the client header,
  since none of Fly, Heroku, Railway and Render publishes the address range of its proxy, so until
  a deployment sets `CALLER_IP_TRUSTED_PROXIES` the caller is the proxy; and whether Express,
  Fastify, Koa, Hono and Elysia import `@leyyo/platform` too (only `@leyyo/server-node` does).
- [server-505][nth] Add **UpCloud** to the platform catalog (server-34; the user, 2026-12-07): no
  serverless product (no functions, no serverless containers, per a 2026-10 review; upcloud.com
  refused the check), so `@leyyo/server-node` in a container on Cloud Servers or Managed Kubernetes;
  its object storage is S3-compatible (the S3 driver of leyyo/bucket-mono, not tried).
- [server-506][nth] Add **OVHcloud** to the platform catalog (server-34; the user, 2026-12-07):
  "Serverless - Functions and Containers" announced for 2026-12 on labs.ovhcloud.com; once it is out,
  check whether it needs a provider of its own or runs `@leyyo/server-node` / `@leyyo/server-fetch`.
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

#### From the NestJS comparison (user, 2026-11-22)

- [server-436][low] Write `Cache-Status` (RFC 9211) where a cached answer is served (the idempotency store, cache-aside answers) (the user, 2026-12-02: low; ask the user while developing, the user has things to add). Where (the user, 2026-12-02): caller-idempotency for its replays, cache-mono for cache-aside answers.
  - Needs the user (2026-12-23): both are written already: the replays of caller-idempotency
    (`idempotency.ts`) and the answers of caller-cache (`response-cache.ts`, with `Age` and `ETag`);
    what is left is what the user wanted to add.
- [server-441][low] Give broker and queue messages an absolute deadline when a use needs it: a `deadline` header holding a time (given per publish as an option, never taken over from the call's `callDeadline` on its own, since a job enqueued by a request is meant to outlive it), read at delivery into `callDeadline`, a message past it not run; `Request-Timeout` is the time left when it was written, so read at delivery it would grow by the time the message waited. gRPC is done (grpc 2.0.54). WebSocket is left out (the user, 2026-12-16): the context of `open` lives as long as the connection, and a browser sets no header on the upgrade.
  - Built 2026-12-19: core (`callDeadline.toMessage` / `fromMessage`, header `Deadline` in ISO 8601 UTC) and
    the `deadline` option of queue 2.0.90, mqtt 2.0.76, pubsub 2.0.72 and broker 2.0.87; 2026-12-23:
    `publish` and `enqueue` of outbox 2.0.11 keep it and hand it on. Delayed jobs and scheduler
    commands need none: a delayed job is stored, not in transit, and skips itself
    (`findSkipReason`); a scheduler command comes through a transport's consume, with that
    transport's deadline. Left: the AWS and Azure broker suites and QStash were not run.
  - Needs the user: one rule for a late message? Today queue ends it `failed`
    (`QueueJobExpiredError`, own counter), mqtt acknowledges and drops (result `expired`), pubsub
    drops (`dropped` and an own counter), broker dead-letters it untried (`BrokerDeadlinePassedError`;
    a replay leaves late letters in the DLQ). And whether mqtt sets the MQTT 5 Message Expiry Interval
    from the deadline.
- [server-41][low] Decide whether a version may also travel in the URI (`/v{n}`) or a header (`Api-Version`), next
  to the media type (`media-version.ts`); Nest offers both.
  - Needs the user (2026-12-23): it reverses the decision of 2026-11-06 in `workspaces/http/README.md`
    ("The version travels in the media types, never in the path or a header of its own"). The costs: a
    URI prefix makes each version a route of its own (today the versions of a path are one route, with
    406 and 415 for a version nobody has), the place of `/v{n}` against the context path, `Vary` for a
    header, and the remote client, which must send the same form. Keep the decision, or open it?
  - Wildcard and pattern path parameters (`*path`, `:id(\d+)`) are done (2026-12-23).

#### Security review (common-221, part 2, 2026-12-02)

See `common-mono/docs/security-review-2026-11.md`. The binding of an encrypted field to its record id found there is protect-5.

- [entity-715][low] Take the fallback read of `entity.<FQN>.<field>` out of `open` and `reseal`
  (`workspaces/base/src/encrypted-fields.ts`) once no record holds such a payload (written before
  2026-12-02; `encryptStored` / `reseal` rebinds them). The history value is a chain since
  2026-12-19 (`entity` > `history` > FQN > field, entity 2.0.123; history-mono's `HistoryReveal`
  reads the old one text as a fallback), so a swap is only possible with history values written
  before that day.
  - Needs the user (2026-12-19): remove both fallbacks outright? Proposed: yes, leyyo is unpublished
    and only development data predates the change.
- [entity-731][low] Decide whether the texts by field of a search (`{index}_fields`) are written
  always or only with a warning: today only while a security package is installed
  (`fieldGuard.hasHook`). The rest is built (2026-12-19, entity 2.0.123: a multi-word text of a
  caller with hidden fields is searched word by word, at most 8 words, candidates from the first
  1000 documents of the rarest word; a field-limited query in `@leyyo/search` would do it in one
  search).
  - Needs the user (2026-12-19). Proposed: keep it, and log one developer warning when a narrowed
    search meets an entity whose records have `parts: 0`, pointing to `repo.reindex()`.

#### Impala products (user, 2026-12-03)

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

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [entity-778][low] Write several records in one transaction, and change many records in one write (nvl-t647, nvl-t649): after a failed second write the first stays with its history entry; a discount is a loop of `update`.
  - Needs the user (2026-12-19), new API. Proposed: `repositories.transaction(async (tx) => ...)`
    over one store, and `repo.updateMany(filter, patch)` as a bulk job with one event per record.
- [entity-779][low] Decide what the history keeps of a changed field without `@InHistory` (nvl-t645): it is named in `fields` with no values, and the created entry leaves it out.
  - Proposed (2026-12-19): keep naming it in `fields` without values (it says "changed" without
    leaking) and leave `record-created` as it is.

#### Records contract (the user, 2026-12-07)

- [record-16][np] Add `@leyyo/record-firebird` to leyyo/record-mono on `@leyyo/sql-firebird` (sql-387) once Firebird ships JSON functions (the user, 2026-12-16). Firebird 5 has no JSON type and no JSON functions, so a condition or an index on a property of the stored JSON is not possible; `JSON_VALUE`, `JSON_QUERY`, `JSON_EXISTS` and `JSON_TABLE` are pull requests for Firebird 6 (JSON kept as text), not confirmed released (checked 2026-12-16). With them, the store keeps the `(key, value, cas)` table of the other SQL stores and indexes properties with `COMPUTED BY` indexes. A store on Firebird 5 that scans every query in the process (no property or unique indexes) was weighed and turned down; it waits for Firebird 6 (the user, 2026-12-17).

### error

Error reporting to outside trackers (leyyo/error-mono; the error classes stay in `@leyyo/core`). One driver per tracker, each waiting for an account (the user, 2026-12-16). GlitchTip and self-hosted Sentry take the Sentry protocol, and Datadog, New Relic, Axiom and Honeycomb read OTLP from `@leyyo/app-otel`; they need no driver.

- [error-1][acc] Add Rollbar `@leyyo/error-rollbar` (`rollbar`, the item API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-2][acc] Add Bugsnag (SmartBear Insight Hub) `@leyyo/error-bugsnag` (`@bugsnag/js`, the event API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-3][acc] Add Honeybadger `@leyyo/error-honeybadger` (`@honeybadger-io/js`, the notice API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-4][low] Add Airbrake `@leyyo/error-airbrake` (`@airbrake/node`, the notice API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a local Errbit, which takes the same API and runs from Docker (`errbit/errbit` with MongoDB, the `ly-mongo` container), so no account is needed; add it to the ly-* containers of leyyo/docker-compose.
- [error-5][acc] Add Raygun `@leyyo/error-raygun` (`raygun`, the crash reporting API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-6][acc] Add AppSignal `@leyyo/error-appsignal` (`@appsignal/nodejs`, its error reporting without its own instrumentation) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-8][acc] Add Azure Application Insights `@leyyo/error-azure` (exception telemetry through the Azure Monitor exporter or the ingestion API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-9][acc] Add Google Cloud Error Reporting `@leyyo/error-gcp` (`@google-cloud/error-reporting`, or a log entry of the reported-error form) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-10][low] Add Exceptionless `@leyyo/error-exceptionless` (`@exceptionless/node`) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a local server: Exceptionless is self-hosted from its Docker image (`exceptionless/exceptionless`), so no account is needed; add it to the ly-* containers of leyyo/docker-compose.

### file

- [file-236][mid] Lower the CPU of a chunked upload (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): 2.6 s / 5.4 s against tus 474 / 923 ms, about 81–84 ms of CPU a chunk against 16; a small request while chunking waits 7–8 ms against 2.
  - Profile of 2026-12-13 (12 chunks of 8 MiB, the large-upload sample): the bytes were hashed three times, the chunk's SHA-256 (the repeat check, about 3 ms a chunk), the part's MD5 (`writePart`, about 12 ms) and the MD5 of the whole object again at the completion (`writeObject`, about 11 ms). Cut (bucket-fs, bucket-t323): the completed object takes S3's multipart etag from the parts' MD5s, so the second MD5 is gone. Left: vs-nestjs to re-measure against tus.
- [file-233][mid] Measure the graceful stop of a chunk being sent by hand (vs-nestjs large-upload, not in the suite): since 2026-12-11 the drain of `ChunkedUploadHost` runs after the HTTP server's and waits for the chunks being written (`uploadFlow.settle`, file-t239); a SIGTERM 4.8 MiB into a chunk should exit after the server's drain time with `HEAD` answering the bytes that arrived, as a cut does (nvl-t876). Needs `@leyyo/server` with server-t553 (a cut tus body kept) in file-mono's lock; 2.0.47 there has none.

#### Impala products (user, 2026-12-03)

- Measured with the sample's store (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): tus is about five times faster (1000 MB in 942 ms against 5.3 s; per 8 MiB chunk about 44 ms and 80 ms of CPU against 8 ms and 16 ms) and 117–129 MiB lower at the peak; find where the time of a chunk goes (copies, the checksum, the store's writes).
  - Also (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): three uploads at once 6.9 s against 1.0 s; peak RSS 478–501 against 349–384 MiB.
- [file-173][imp] Once impala-rd's export product holds code, connect leyyo to it: leyyo/file-mono
  writes downloads (`xlsx`, chunked) inside a service and has no hook for an export run elsewhere,
  so ask the user where the leyyo/impala split lies when impala's side exists. Write its site page.
  (the user, 2026-12-03, through leyyo-site)

The flows of files over HTTP: a new monorepo, leyyo/file-mono (the user, 2026-11-26). It builds on `@leyyo/server` (the routes) and `@leyyo/bucket` (where a file ends), and holds the upload rules and the probe too: `@leyyo/bucket-upload` and `@leyyo/bucket-probe` moved here as `@leyyo/file-upload` and `@leyyo/file-probe` (the user, 2026-11-26). bucket-mono keeps the storages only.

### flow

#### Impala products (user, 2026-12-03)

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

- [flow-263][nth] Wait for the same event several times in one wait (the user, 2026-12-03): a `count` on `SagaWait` (`waitFor: { event, key, count, timeoutMs }`, `workspaces/saga/src/saga.ts`) and on the `Wait` node of the engine (`workspaces/engine/src/logic-nodes.ts`, `_runWait`); the step's result or the node's output is then the list of the data of the signals, in the order they came, and the timeout says how many came. Today it takes a `Foreach` or `While` around a `Wait` in the engine, and one waiting step per event in a saga. Decide first whether two signals with the same data count twice (a sender that retries) or need an id of their own.
- [flow-264][nth] Match a waiting run by a condition on the signal's data beside its key (the user, 2026-12-03): a `where` on `SagaWait` and on the `Wait` node, in the filter operators of `pag` (data, never a function: the run is kept in a store and another pod may take the signal), checked after the runs are found by the key (`saga-waits.ts` `signal`, `flow-engine.ts` `signal`); a signal that does not match leaves the run waiting. Today the sender checks before it signals, or an `If` node after the `Wait` does, which cannot go back to waiting without a loop.

### graphdb

- [graphdb-1][acc] **Neptune on a real cluster** (postponed by the user, 2026-11-07):
  `@leyyo/graphdb-neptune` is tested only against a fake server; run `graphSuite` with
  `GRAPHDB_NEPTUNE_URL` (and `GRAPHDB_NEPTUNE_REGION` for IAM) once a cluster is at hand. With it, check the records (the records tests of `graphSuite`, 2026-11-20): that Neptune takes the openCypher of `getRecord` / `setRecordIf` (`OPTIONAL MATCH … WHERE e IS NULL CREATE`, `count` after `DELETE`) and that concurrent writers are serialized or fail with `ConcurrentModificationException`; the fake server answers one request at a time and cannot show a race.
- [graphdb-3][acc] **Neptune Gremlin with IAM**: `@leyyo/graphdb-gremlin` connects to Neptune without IAM
  today; a signer of the WebSocket handshake (SigV4 headers, refreshed on reconnect) would add it,
  in `@leyyo/graphdb-neptune` on top of the Gremlin driver.
- [graphdb-4][nth] **Neptune over Bolt**: openCypher over Bolt with a SigV4 auth token, if HTTPS is ever
  too slow; it would make the Neptune driver depend on `@leyyo/graphdb-neo4j`.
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

### grpc

#### Later

- [grpc-9][low] Add the gRPC port to the Kubernetes yaml and the gateway (the devops topic).
- [grpc-12][np] Fill `peer` of `GRPC_CALL` with Connect (its handler context does not give the
  client's address).

### history

The open work of leyyo/history-mono; the decisions are in `design.md`.

#### Later (design section 6)

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

- [history-44][low] Offer the history store and reader as packages (history finding 1): only `@leyyo/history-contracts` and `-types` are on the registry, `@leyyo/history-service` is a private application that needs a broker; on PostgreSQL alone the handler, the table and the route are written by hand.
  - Since 2026-12-18 (history-2) the service needs a security provider to start, and history-1 a
    key ring of `@leyyo/protect`; decide with the boundaries how a deployment and a developer
    machine (`leyyo start`) attach them (today only code before `lifecycle.start()` can).

### http

#### Later

#### Security review (common-221, part 2, 2026-12-02)

See `common-mono/docs/security-review-2026-11.md`.

### legacy

#### Later

- [legacy-1][nth] **SMTP** (sending mail) is not a legacy system; it belongs to a mail repo of its own if
  needed.
- [legacy-2][acc] **Real servers**: LDAP has run on lldap only (modify refused, a duplicate add answered
  with code 1), not on OpenLDAP or Active Directory, and StartTLS never on a server; IMAP's
  STARTTLS and XOAUTH2 not on a server; FTP's implicit FTPS not on a server; SOAP only on its
  in-process server.

##### From the notes (user, 2026-11-17)

- [legacy-4][low] ssh: a timed-out exec keeps running on the server (`ssh/src/ssh.ts` near 578 closes the
  channel). Needs the user (2026-12-16): ssh2 sends no `signal('KILL')` once the command's stdin
  ended (`Channel.signal` checks `writable`), and every exec ends its stdin; the ways are ssh2's
  private `_client._protocol.signal`, or a pty (`pty: true`, so the server hangs the command up,
  but stdout and stderr merge). `shellQuote` is exported since legacy-ssh 2.0.21.

### llm

#### Impala products (user, 2026-12-03)

- [llm-310][imp] Once impala-rd's AI product (LLM, MCP) holds code, connect leyyo to it:
  leyyo/llm-mono calls the models inside a service and has no hook for a managing server (keys,
  budgets, prompts kept centrally), so ask the user where the leyyo/impala split lies when impala's
  side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

- [llm-1][acc] **Suites against the real providers**: not run yet for OpenAI, Qwen, Anthropic, Google,
  Mistral and Bedrock, nor for the new Azure OpenAI driver (no keys on the developer machine). Run
  them with the `LLM_{DRIVER}_*` keys of `CONTRIBUTING.md` and fix what the providers answer
  differently.

- [llm-9][nth] **More drivers**: DeepSeek, Groq, xAI and Together run through `@leyyo/llm-openai` with
  a `baseUrl` today; own packages if their differences grow. Cohere, Vertex AI's Anthropic models.

#### From the SDK list (user, 2026-11-18)

- [llm-15][low] Run rerank, the embeddings and the chat of `@leyyo/llm-cohere`, `@leyyo/llm-voyage` and
  `@leyyo/llm-jina` (built 2026-12-18, tested on fakes) against real accounts.

#### From the NestJS comparison (user, 2026-11-22)

#### Open standards (user, 2026-11-22)

### lock

A new monorepo, leyyo/lock-mono (the user, 2026-12-02): one lease and fence for every repo that holds a claim (review 2 finding family 5.1).

### migrate

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

### mqtt

- [mqtt-1][acc] **AWS IoT against an account**: `@leyyo/mqtt-aws` runs the shared suite against
  Mosquitto (`MQTT_AWS_AUTH=none`); X.509, SigV4 and custom authorizers are tested only by their
  types until an account is at hand. A refused subscription of aws-crt is untested too (Mosquitto
  grants every filter).
- [mqtt-2][acc] **Azure** (`@leyyo/mqtt-azure`, when needed): Event Grid's MQTT broker works with the
  MQTT.js driver already; the IoT Hub device SDK (`azure-iot-device-mqtt`) fits devices, not
  services, so it waits for a need.
- [mqtt-4][np] **Broker on MQTT 5**: Aedes speaks MQTT 3.1 and 3.1.1 only; when it supports MQTT 5, the
  in-process tests cover the headers too.
- [mqtt-5][low] **Broker clustering**: Aedes keeps its subscriptions and retained messages in memory;
  several pods need `aedes-persistence-redis` and `mqemitter-redis`, on `@leyyo/cache-redis`.
- [mqtt-6][nth] **A connection inside the broker**: services in the same process as the broker connect
  over TCP today; a driver on the broker's own `publish` / `subscribe` would skip the socket.

### newsql

- [newsql-1][nth] **More drivers**: OceanBase (MySQL protocol, like TiDB), SingleStore (MySQL protocol),
  YDB (its own SDK) and Aurora DSQL (PostgreSQL protocol, IAM tokens as passwords), when a use
  needs them.
- [newsql-3][nth] **YugabyteDB smart driver**: `@yugabytedb/pg`, which spreads the connections over the
  nodes; one host per connection today.
- [newsql-5][acc] **Real clusters**: the suites ran only against local containers (CockroachDB,
  YugabyteDB, TiDB) and the Spanner emulator; run them on real clusters, the migrations (`migrateCheck`)
  included: CockroachDB's advisory lock across nodes, Spanner's lease row and schema changes on a
  real instance.

### nvl

The NestJS comparison repository leyyo-dev/nest-vs-leyyo-mono (private until leyyo is on npm).

- [nvl-75][mid] Measure the first minute on a function-shaped machine (the user, 2026-11-27, through the vs-nestjs session: "yada ilk 1 dk, çünkü serverless'te önemli olan o"). The developer machine is measured (2026-12-10, `workspaces/first-minute` of nest-vs-leyyo-mono, `results/first-minute-2026-12-10.json`); left: the same command in a container with one vCPU and 512 MB, then 1024 MB (`docker run --cpus=1 --memory=512m ...`, `--suffix linux-512m`; the README of the topic has the command), about 80 minutes each or more, and its tables in the README and on the site. Lambda's own init and snapshotting are not measured unless a real Lambda can run.
- [nvl-6][mid] A fourth round of scenarios for the advantages only asserted today (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`): duplicate framework copies (`packageGuard` against two `@nestjs/core`); translated validation messages; the raw body next to the parsed JSON for a webhook signature; config validation reporting every error at once, and config apart from `process.env` in tests; the size of a test's setup (override one provider); `forRoot`/`forRootAsync` against the provider chain; an `APP_GUARD` in a feature module turning global; WS and SSE listener cleanup; a remote error revived as its class across services (Nest: a plain `HttpException` or axios error). Nest as its docs say, real processes, every disproved claim reported. Overlaps nvl-35 (two services, one using the other's SDK).
- [nvl-7][acc] Turn on the CI of the scenarios (the schedule and push triggers commented out in `.github/workflows/scenarios.yml`) once the leyyo packages are on a registry GitHub Actions can reach (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`). (the user, 2026-12-02: acc, needs an npm publish)
- [nvl-822][low] Measure Kafka partitions handled at once (proposed by the vs-nestjs session, 2026-12-03, from the nvl-8 re-run: the rows A22 to A24 of `workspaces/messaging` use one key on one partition, so nothing measures broker-8's partition reader): a failing message that retries on one partition and a good one on another, is the good one handled while the first still retries, and does the order within each partition hold; Nest as documented (`@nestjs/microservices` on kafkajs) plus the usual community row; real processes on `ly-kafka-test`, a new test id.
- [nvl-27 nvl-28 nvl-29 nvl-30 ][] Measure turning some logging off while running, through a hook: a fake hook sets `velo.billing` to `warn` and `velo.reports` to `silent`; check that only those loggers change, on every pod (two processes), the others keep their levels, and the change is audited and can be reverted. Nest row: `Logger` levels are global and set at start; is there a per-logger runtime path without custom code? (the user, 2026-11-27, through the vs-nestjs session; mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27). Simulate it with a fake hook server or sender in the test, no real config or text server. Where Nest cannot do it, the row says plainly that Nest has no such feature, and states what it would take (the community package if one exists, or roughly how much hand-written code), without building it. Results and code excerpts go to leyyo-site and the vs-nestjs session.

### orm

The order and the decisions are in leyyo/common-mono's `docs/orm-adapters.md` (2026-11-08).

#### `@leyyo/orm-mikroorm`

#### `@leyyo/orm-drizzle`

- [orm-2][np] **SQL Server and Oracle** when Drizzle has drivers for them.

#### From the NestJS comparison (user, 2026-11-22)

### outbox

Decided by the user, 2026-12-07: an outbox area of its own in leyyo/outbox-mono (not in leyyo/core),
attached like a data source, several by name; queue and entity move onto it, entity last.

### payment

#### Future providers (2026-11-21)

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

#### The base (2026-11-21)

#### Later phases (2026-11-21)

- [payment-12][low] Add subscriptions and billing (the scope of Laravel Cashier): Stripe Billing, Paddle
  Billing, Mollie subscriptions, and the billing services Chargebee, Recurly, Zuora, Maxio,
  Lago, Orb and Polar (plans, trials, coupons, invoices, dunning), as an area of its own.
- [payment-13][low] Add payouts (Stripe payouts, PayPal Payouts, Adyen transfers, Razorpay X).
  - Needs the user (2026-12-19): is a payout "pay a third party" (PayPal Payouts, Razorpay X) or
    "settle my balance" (Stripe payouts)? Proposed: third parties only, in a package of its own.
- [payment-14][low] Add marketplaces and split payments (Stripe Connect, Adyen for Platforms, PayPal
  partner payments, Mangopay, Craftgate and iyzico sub-merchants).
- [payment-15][low] Add disputes to the drivers left: Mollie (its `chargeback.*` / `dispute.*` events are in
  beta, on request), Mercado Pago, iyzico, Craftgate, PayTR, Amazon Pay, WeChat Pay, and reading and
  answering for Adyen (its Disputes API is another service and key) (built 2026-12-19, payment 0.1.39:
  `getDispute`, `answerDispute`, dispute events; Stripe, Checkout.com, Square, Braintree, PayPal,
  Razorpay, Adyen events, Paddle events; all against fakes only).
- [payment-16][low] Add saved customers and methods to the drivers left: Adyen, Checkout.com, Mercado Pago,
  iyzico, and Craftgate (its card API takes the card number, which design decision 4 rules out) (built
  2026-12-19, payment 0.1.39: `saveCustomer`, `saveMethod`, `listMethods`, `customerId` on `create`;
  Stripe, Square, Braintree, PayPal methods only, Mollie customers only).

#### Drivers (2026-11-21)

- [payment-17][low] `@leyyo/payment-adyen`: allow a manual capture on hosted sessions once Adyen's docs
  confirm it (refused now).
- [payment-18][low] `@leyyo/payment-checkoutcom`: check its error codes `payment_not_found` and
  `idempotency_key_reused` on an account (the digits of each currency and the refund's reason are
  built, 2026-12-18).
- [payment-21][low] `@leyyo/payment-mollie`: drop the classic webhook path once Mollie opens next-gen
  events of payments to every account (`lines` built 2026-12-18).
  - Note 2026-12-19: Mollie's page lists the `payment.*` events as supported on all accounts but still
    recommends classic webhooks for payments; look at a live Dashboard before dropping the path.
- [payment-22][low] `@leyyo/payment-braintree`: one connection for several merchant accounts (a map from
  the currency to `merchantAccountId`; the config shape is the user's), and the mapping of
  `transaction_settled`, `transaction_settlement_declined` and `transaction_disbursed` (`verify`
  built 2026-12-18).
  - Needs the user (2026-12-19): the config shape; the event mapping is built. Proposed:
    `merchantAccounts: { EUR: 'id', USD: 'id' }`, env `PAYMENT_BRAINTREE_MERCHANT_ACCOUNTS=EUR:id,USD:id`,
    `currency` + `merchantAccountId` stay the default pair, a currency outside the map is refused.
- [payment-23][acc] `@leyyo/payment-razorpay`: Orders with a `client` action for `checkout.js`, and its S2S
  payment APIs if they open without Razorpay's approval; check three-decimal currencies (KWD, BHD,
  OMR) on a test account. (the user, 2026-12-02: acc, needs a Razorpay test account)
- [payment-24][low] `@leyyo/payment-mercadopago`: the identification types of each country for
  `nationalId`, and its newer Orders API (`/v1/orders`).
- [payment-26][acc] `@leyyo/payment-craftgate`: check on a sandbox account what its login-only docs hide
  (the statuses of errors, the unit of `eventTimestamp`, `payloadId` of each event, `returnBackUrl`,
  the unit of `ttl`, the page language, cancel through the refund API, a partial `paidPrice` on
  post-auth), then map `expiresAt` to `ttl` and `locale`; partial refunds of payments with several
  transactions; 3-D Secure on `create` (`3ds-init`, `3ds-complete` and its callback hash). (the user, 2026-12-02: acc, needs a Craftgate sandbox account)
- [payment-27][acc] `@leyyo/payment-paytr`: show pending and failed payments in `get` once PayTR documents
  them (they read as not found now), its bank-transfer iFrame, and check on a test store whether a
  reused `merchant_oid` is refused and the texts of its errors. (the user, 2026-12-02: acc, needs a PayTR test store)

#### Accounts (2026-11-21)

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

#### Drivers (2026-11-22)

### playbook

#### hook (`workspaces/hook`)

- [playbook-3][low] **Persistence**: everything is in memory and one process serves everything. A real
  server keeps the registry and the channels in a store and shares the shared-poll cursors between
  its replicas.

#### With the modules of later areas, at the end of the leyyo work (user, 2026-11-20)

Same phase as playbook-1; no level yet (the user: "same phase as playbook, not now").

#### From the notes (user, 2026-11-17)

### protect

#### Keys

- [protect-1][low] Add master keys in a KMS: AWS KMS, Google Cloud KMS, Azure Key Vault and Vault Transit
  wrap and unwrap the data keys instead of `PROTECT_MASTER_KEYS` (the user, 2026-11-18), one driver
  package each (`@leyyo/protect-aws`, ...), chosen per application; the stored keys keep their
  format with the KMS key in `masterId`. See `design.md` section 8.
- [protect-3][low] Authenticate the revocation in the store (a MAC of `revokedAt` by the master key), so
  someone who may write the store cannot lift a revocation.
  - Needs the user (2026-12-16): a MAC (or rewrapping with `revokedAt` in the binding of
    `_binding`) catches a removed `revokedAt`, but not a writer who puts back the whole record of
    before the revocation (the old `wrapped` stays valid under the master key). Against that only a
    new master key after a revocation (`rewrap`), or a signed list of the revoked ids checked against
    something the store cannot write, helps. Pick one.
- [protect-4][nth] Purge keys that are expired and revoked for a set time (`keyRing.purge(before)`),
  with a report of what it would delete first.

#### Users

- [protect-7][nth] One-time tokens: a payload that is refused after its first use (a record of used ids
  until their end).

#### From the NestJS comparison, part 2 (user, 2026-11-22)

#### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`. The unauthenticated revocation flag found there is protect-3.

### queue

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

### rule

#### Impala products (user, 2026-12-03)

- [rule-225][imp] Once impala-rd's business rules product holds code, connect leyyo to it:
  leyyo/rule-mono checks and converts values inside a service and has no hook for rules managed
  elsewhere, so ask the user where the leyyo/impala split lies when impala's side exists. Write its
  site page. (the user, 2026-12-03, through leyyo-site)

#### Named properties and scopes

- [rule-1][low] Add nested scopes (items of items) to the rules, once leyyo/core has them.

#### Validators on zod

#### Formats on the validator library

#### Texts

- [rule-5][low] Add the texts in other languages.
  - Needs the user (2026-12-19): which languages, and who checks the translations? Every workspace
    has only `en.json` (txt.1.1). Proposed: `tr.json` first, with a test that each language file has
    the keys of `en.json`.

#### Format types (user, 2026-11-15)

- [rule-10][low] Add the country packages of the format types (split from rule-9, user, 2026-11-17; the
  generic formats are all built: dot-part names 2026-12-17, basics, safety, time and identifiers
  2026-12-18, commerce, network and i18n 2026-12-19): everything of one country lives in one package
  of that country, its types, validators and pipes together. `workspaces/tr` is `@leyyo/rule-tr`
  (`Tckn`, `Vkn` with their check digits, `MersisNo`; personal data), FQNs `leyyo.rule.tr.*`; its
  types also in the dependency-free subpath `@leyyo/rule-tr/types` for `-types` packages and
  Angular. Another country is another workspace (`rule-de`, ...). Formats shared by countries stay
  generic with a country option (`PostalCode<{ country }>`, `VatNumber`, `PhoneNumber`,
  `Iban<{ countries }>`).
  - Needs the user (2026-12-19), with the proposals: (1) do `IsTckn` / `Tckn` leave rule-validator and
    rule-types under a new FQN? Proposed: yes, straight to `leyyo.rule.tr.IsTckn`, no alias (leyyo is
    unpublished). (2) Does `Tckn` have a canonical pipe? Proposed: no, eleven digits have one form;
    `Vkn` alike; `MersisNo` only if a spaced or dashed form is taken. (3) Where do the generated tags
    live? Proposed: in `@leyyo/rule-tr/types`, written by the same `rule-types.cjs` per workspace.

### scanner

#### Later (user, 2026-11-26)

- [scanner-106][acc] Run the suites of `@leyyo/scanner-aws` and `@leyyo/scanner-azure` against the real
  services: a bucket protected by GuardDuty Malware Protection for S3 with tagging on, and a storage
  account with Defender for Storage malware scanning (index tags and an Event Grid topic). Today
  they run on MinIO and Azurite with the tag written by the test, and the events only from the
  samples of the docs; check the object key encoding of the EventBridge event (`objectKey`) and the
  exact CloudEvents form of Defender's event there (`SCANNER_AWS_*` without `_ENDPOINT`,
  `SCANNER_AZURE_*`, `dsr.7.1`).

### scheduler

#### Impala products (user, 2026-12-03)

- [scheduler-314][imp] Once impala-rd's scheduler server is built, connect leyyo to it: the server
  keeps the registry of jobs and their runs and sends the commands; the leyyo side is built
  (`SchedulerHook`: `announced`, `started`, `progressed`, `finished`, `beat`, `controlChanged`,
  attached with `schedulers.hook(h)`, the broker and HTTP plugs; `docs/hooks.md` 5). Write its site
  page. (the user, 2026-12-03, through leyyo-site)

Postponed on 2026-11-06 while designing (see `design.md`).

#### Later

- [scheduler-10][low] **Hooks: `request` of a transport** (2026-11-08, `design.md` sections 7 and 8): the
  commands come only through `consume`; `request` is not used (no command needs an answer back
  yet).

### search

#### From the notes (user, 2026-11-17)

- [search-13][acc] Test `search-t258` fails on a real Atlas cluster, also at HEAD; fix it and rerun the suite
  on the account (deep audit).

#### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

### security

#### From the notes (user, 2026-11-17)

- [security-8][nth] An **`mtls` scheme** (client certificates), when a partner needs it without a service
  mesh; service-to-service trust stays with the mesh and the tokens (the user, 2026-11-17).

#### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`.

### server

#### Workspaces

- [server-4][acc] Add `@leyyo/server-yandex`: Serverless Containers
- [server-5][acc] Add `@leyyo/server-aliyun`: Function Compute, Serverless App Engine
- [server-6][acc] Add `@leyyo/server-oci`: OCI Functions
- [server-8][acc] Add `@leyyo/server-vercel`: Vercel Functions
- [server-9][acc] Add `@leyyo/server-netlify`: Netlify Functions
- [server-10][acc] Add `@leyyo/server-tencent`: Serverless Cloud Function
- [server-11][acc] Add `@leyyo/server-huawei`: FunctionGraph
- [server-12][acc] Add `@leyyo/server-digital-ocean`: App Platform
- [server-13][acc] Add `@leyyo/server-scaleway`: Serverless Containers
- [server-14][acc] Add `@leyyo/server-ibm`: Code Engine

#### Route checks at startup (user, 2026-11-15)

Every check runs once, as the route table is built; nothing is added to a call. A problem never
stops the application (the developer-problem rule of the global rules): it is a developer warning
at startup, also written to `.TODO.md` on a developer machine.

#### From the audit (user, 2026-11-16)

- [server-28][low] Let the GCP functions take the trace through `@leyyo/app-otel` / the core propagation
  instead of parsing `traceparent` themselves (`workspaces/gcp/src/functions.ts`, y:inf).
  - Looked at 2026-12-16: the provider reads the trace id only to use it as the correlation id of a
    call that has none (`correlateTraceId`), before a context exists. Core cannot answer that today:
    `tracing.extract` keeps an opaque parent in the running context and `CallTracer` has no way to
    name its ids, nothing works without a tracer plugged in, and the W3C propagator of
    `@leyyo/app-otel` does not read `X-Cloud-Trace-Context`. Needs first: `tracing.idsOf(headers)`
    in core (with `CallTracer.idsOf`), and a decision whether the correlation by trace id stays
    without `@leyyo/app-otel` (then the two patterns stay here as the fallback).
  - Built 2026-12-19: `tracing.idsOf(headers)` with the optional `CallTracer.idsOf` in core, and the
    GCP provider asks it first (server-t653). `@leyyo/app-otel` implements `idsOf` with the global propagator (2026-12-19). Left: decide
    whether the W3C `traceparent` parse moves into core as the no-tracer fallback (proposed) or
    correlation by trace id needs app-otel.
- [server-34][low] Finish the **platform catalog** in the CLI (`@leyyo/platform` with `platformCatalog`,
  the presets `@leyyo/platform/fly`, `/heroku`, `/railway`, `/render` and the start warning
  `leyyo.platform.preset.missing` are done, 2026-12-17): `leyyo doctor` runs the same check from
  `platformCatalog` and reminds of `CALLER_IP_TRUSTED_PROXIES`, `leyyo new --platform fly` writes the
  preset import (leyyo/cli-mono). Decide with the user: the presets name only the client header,
  since none of Fly, Heroku, Railway and Render publishes the address range of its proxy, so until
  a deployment sets `CALLER_IP_TRUSTED_PROXIES` the caller is the proxy; and whether Express,
  Fastify, Koa, Hono and Elysia import `@leyyo/platform` too (only `@leyyo/server-node` does).
- [server-505][nth] Add **UpCloud** to the platform catalog (server-34; the user, 2026-12-07): no
  serverless product (no functions, no serverless containers, per a 2026-10 review; upcloud.com
  refused the check), so `@leyyo/server-node` in a container on Cloud Servers or Managed Kubernetes;
  its object storage is S3-compatible (the S3 driver of leyyo/bucket-mono, not tried).
- [server-506][nth] Add **OVHcloud** to the platform catalog (server-34; the user, 2026-12-07):
  "Serverless - Functions and Containers" announced for 2026-12 on labs.ovhcloud.com; once it is out,
  check whether it needs a provider of its own or runs `@leyyo/server-node` / `@leyyo/server-fetch`.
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

#### From the NestJS comparison (user, 2026-11-22)

- [server-436][low] Write `Cache-Status` (RFC 9211) where a cached answer is served (the idempotency store, cache-aside answers) (the user, 2026-12-02: low; ask the user while developing, the user has things to add). Where (the user, 2026-12-02): caller-idempotency for its replays, cache-mono for cache-aside answers.
  - Needs the user (2026-12-23): both are written already: the replays of caller-idempotency
    (`idempotency.ts`) and the answers of caller-cache (`response-cache.ts`, with `Age` and `ETag`);
    what is left is what the user wanted to add.
- [server-441][low] Give broker and queue messages an absolute deadline when a use needs it: a `deadline` header holding a time (given per publish as an option, never taken over from the call's `callDeadline` on its own, since a job enqueued by a request is meant to outlive it), read at delivery into `callDeadline`, a message past it not run; `Request-Timeout` is the time left when it was written, so read at delivery it would grow by the time the message waited. gRPC is done (grpc 2.0.54). WebSocket is left out (the user, 2026-12-16): the context of `open` lives as long as the connection, and a browser sets no header on the upgrade.
  - Built 2026-12-19: core (`callDeadline.toMessage` / `fromMessage`, header `Deadline` in ISO 8601 UTC) and
    the `deadline` option of queue 2.0.90, mqtt 2.0.76, pubsub 2.0.72 and broker 2.0.87; 2026-12-23:
    `publish` and `enqueue` of outbox 2.0.11 keep it and hand it on. Delayed jobs and scheduler
    commands need none: a delayed job is stored, not in transit, and skips itself
    (`findSkipReason`); a scheduler command comes through a transport's consume, with that
    transport's deadline. Left: the AWS and Azure broker suites and QStash were not run.
  - Needs the user: one rule for a late message? Today queue ends it `failed`
    (`QueueJobExpiredError`, own counter), mqtt acknowledges and drops (result `expired`), pubsub
    drops (`dropped` and an own counter), broker dead-letters it untried (`BrokerDeadlinePassedError`;
    a replay leaves late letters in the DLQ). And whether mqtt sets the MQTT 5 Message Expiry Interval
    from the deadline.
- [server-41][low] Close the smaller HTTP gaps against Nest: wildcard and regex path parameters, and URI and
  header versioning next to the media type (`media-version.ts`).
  - Decide first (2026-12-18): the syntax of wildcard and regex parameters (`*`, `*name` or
    `{*path}`; `:id(\d+)`), translated alike by every provider and a new node of the route index; the
    URI prefix (`/v{n}`), the header (`Api-Version`) and the order against the media-type version.
    Proposed: Nest-like defaults, media type first, then header, then URI, each on in the settings.

#### Security review (common-221, part 2, 2026-12-02)

- [server-452][acc] Prove the peer of the GCP provider once on a deployed function: `_peerOf` takes the right-most `X-Forwarded-For` entry (`workspaces/gcp/src/functions.ts` near 136), which Google's front end appends and a client cannot forge (from Google's docs, not checked live; send a forged header and compare). Write in `gcp/README.md` that the Functions Framework run outside Google (a local run, GKE, a VM) has a fully client-chosen `X-Forwarded-For` and no setting to read the socket, so `peer` is forgeable there; add such a setting, or refuse to start outside Cloud Functions and Cloud Run without one. (the user, 2026-12-02: acc, needs a GCP account)

#### Stores (the user, 2026-12-07)

- [server-562][hot] Find what the first minute adds (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): p99 at 60 s 4.00 against 2.95 ms (plain eager) and 4.15 against 3.21 (units, bundled); RSS grows 16–33 MB over the minute against 4–22; the first call of billing on the bundled eager row 3.1 ms median against 1.2.
  - The RSS part read 2026-12-14 from the preload pass of `first-minute-2026-12-12-226.json`: the
    heap kept after a full collection grows 1.2 MB over the minute on both sides (Leyyo 45.4 ->
    46.6, NestJS 47.1 -> 47.9 MB, plain build), so nothing is kept; the larger RSS growth without a
    forced collection is the garbage of each request waiting for its collection (48.9 against 25.2
    KiB a request): common-1892.
  - Read 2026-12-11: the periodic work in the first minute is small (the loop watch ticks every 100 ms; `endpoint-memory` refresh; retries only on failures); the candidates are work done at the first call of a route (type expressions of types.json, the output plan, metrics children, lazy units) and the JIT. Needs a profile of the first minute (`--cpu-prof` and heap snapshots at 5 s and 60 s), run only when vs-nestjs is not measuring on the machine.
  - On one vCPU (vs-nestjs, nest-vs-leyyo-mono 09ab8a0, core 2.0.184, server 2.0.92, `--cpus=1`, 512 MB, 2026-12-11): Leyyo wakes faster plain (`@Lazy()` 282–568 against 505–781 ms, ahead in 8 of 8), but the lead is spent within the minute: later requests 17–454 ms more by the medians in all 12 comparisons, time answering at 60 s from a bundle 1,825–1,979 against 1,466–1,676 ms, p99 at 60 s 5.17–5.77 against 4.12–4.57 ms (NestJS ahead in 7 of 12), the first call of billing on the eager row 4.4–17.1 against 1.1–7.7 ms, RSS at 60 s 3–9 MB more. Bundled, NestJS's lazy row gains 170–443 ms and the waking lead is gone. The per-request cost (server-532) shows more on one core.
  - 2026-12-18: the first call is about 60–67 µs at 200 routes against about 20 µs later: JIT warm-up
    and the first-use plans (types.json expressions, the output plan), which `SERVER_SHOULD_WARM_UP`
    covers in production; left: re-measure the first minute in vs-nestjs with the cuts of server-532.
- [server-532][hot] Find and cut the fixed cost per request: p50 of a later request 1.47–1.52 ms against 0.99–1.19 ms (first-minute), `GET /parts/top` 0.37–0.40 against 0.20–0.29 ms (slow-client), +137 µs per list route on the first call against +78/+50 (cold-start); cut so far (2026-12-10): the correlation header read the config section on every request (1.7 µs, now 0.1 µs) and `registry.decoratorsOf` rebuilt the effective decorators on every read (now kept until the registry changes, common-t1788); the output check of 100 000 DTOs of six fields (`cast` 360 → 171 ms, `transform` 165 → 94 ms, `serialize` 155 → 82 ms, a bench of core 2.0.171 bundled as published): the bundle's `keepNames` named a closure per field of every object cast (a `defineProperty` each), `extraModeOf` read the registry three times per object, `setOwn` used `defineProperty` for every field, `transform` copied fields it then dropped and looked for `@Secret` per object, `serialize` built a path text per value; the nine `asl.bind` per call became one `asl.capture` (server 2.0.84, about 6 µs and 3.7 KiB a call); left: re-measure, the closures named per call in `compile.ts` (12, `keepNames`), and the context set-up (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
  - Profile of 2026-12-12 (core 2.0.214, server 2.0.105, the soak app, 30 000 keep-alive reads with `--cpu-prof`, 8 connections): about 30 µs of CPU a read, `writev` 4.5 of it, no leyyo function above 0.8 µs self; the `$leyyo` view of `HandlerContext` no longer makes three named closures a call (reads +4%, about 40k -> 42k req/s). Left: a re-measure against NestJS by vs-nestjs on core 2.0.214. `asl.capture` takes the core's own store, no longer `AsyncLocalStorage.snapshot` (2026-12-14, the user asked again after keeping it on 2026-12-13): 0.03 against 0.59 µs and 180 against 610 bytes a call (Node 26); the context of another library goes along through `asl.carry({ capture, run })`, which `@leyyo/app-otel` uses for the OpenTelemetry context (common-t1923, app-t207).
  - Re-measured on 2.0.82 (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): a normal request before the slow clients 0.44–0.51 ms against 0.27–0.32 (Express) and 0.21–0.29 (Fastify); first-minute p50 too noisy that run, repeated on core 2.0.171.
  - On core 2.0.171 (vs-nestjs, core 2.0.171, server 2.0.82, `~/.claude/orgs/leyyo/notes/nvl-scratch/loop171.cjs`, 2026-12-10): `GET /parts/top` on one keep-alive connection p50 0.216 ms against 0.129 (Express) and 0.120 (Fastify), p99 0.681 against 0.222 / 0.260; on a new connection per request 0.43–0.54 ms, unchanged.
  - On 2.0.86 (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86): requests after the first in the first minute p50 higher in all six comparisons by 0.34–0.89 ms (all three runs of the day); slow-client's normal request median 0.28–0.43 against 0.19–0.29 ms; a small request on keep-alive beside `GET /parts` p50 0.19 against 0.12 ms; server 2.0.87 no longer reads a request without a body (`isWithoutBody`); re-measure.
  - Profile of 2026-12-11 (core 2.0.184, server 2.0.92, the slow-client app, 40 000 keep-alive `GET /parts/top` with `--cpu-prof` on a busy machine, so rough; scripts and profiles were in the leyyo-refactor scratchpad): about 43 µs of CPU a request against 23 (NestJS), GC 204 against 37 ms over the run, so allocation is much of it. Cut (2026-12-11, core 2.0.188): an absent value of a union that allows it is that member at once, and a failed trial records one shared marker instead of an error (common-t1855, common-t1856): `parseInput` of a DTO with five absent optional fields and a `null` 93 → 4.2 µs a call. Cut (2026-12-11, core 2.0.191): `HandlerContext` follows a source without the `signal` option of `addEventListener`, which cost 2.4 of the 2.6 µs (common-t1858); the two `AbortController`s cost 0.05 µs together and stay. Cut (2026-12-11, core 2.0.192): a call of a compiled handler makes no named closure (`HandlerCall` methods, `toBody` per handler, the checks passed inline), so the bundle's `keepNames` names none per call; a bare call 4.2 → 2.9 µs. Cut (2026-12-11, server 2.0.99): `_answerRoute` reads what the call left (locale, `Prefer`) in one `inScope` run with module functions, the cookie `Map` only when a cookie is set, five closures fewer. The cuts left, by expected gain: (5) the prepare callback: measured again on 2026-12-11 at about 1.8 µs without the `follow` listener (cut (3)), each step 0.15–0.25 µs and `httpCall.setAll` 0.49 µs (core 2.0.191); left only if a profile still shows it; (6) core output view options: the caller is read only with a field guard since core 2.0.193; the `VIEW` lookup and the spreads are left (small); (8) `new URL`: since server 2.0.95 a plain target is split by hand (`requestTarget.split`, 0.03 against 0.2 µs, server-t582); `requestTarget.check` is left; (9) about 14 async layers a request, three cut in server 2.0.100 (no `await` of a mounted route's load, of the content look without files, or of `replyFinisher.finish` without compression, server-t584); left: no `readBody` without a body, the `_answer` wrapper (1–1.5 µs); (10) per-route work per request (`headersOf` is one loop and `bodyLimitsOf` is kept per route since server 2.0.94): `mediaVersion.pick` (headers without parameters return version 1 at once since common-http 2.0.73, common-t1874), the `loopWatch.enter` label, config reads (`isBaggageTrusted`, the access log), the answer listeners about 0.9 µs (about 2.5 µs together). The first call of a route (server-537) builds the types.json expressions, the output plan, the DTO field plans, the metric children and the controller; they could be built in `setImmediate` chunks after `listen`, behind an option.
  - Cut 2026-12-18 (core 2.0.262, server 2.0.130): one call body per handler, the handler's per-handler
    arrows as methods of one `steps` object, no closures per log line, error stack or input field, a
    route index per method instead of a regex scan, `_answer` in one frame; micro read call 2.05 ->
    1.7–1.9 µs and 8.5 -> 6.8 KB, soak read 25.9 -> 23.3 KiB a request, list 35.7 -> 31.7. Left: the asl
    Map growing at the 9th key (+490 B), CALL_INSTANCES, HandlerContext, the invoke chain and the
    AbortController per call, the `_answerRoute` control closures; re-measure in vs-nestjs.
- [server-533][hot] Lower the cost of a route at start: start to first answer grows +654 µs per route as built and +434 µs bundled against +255/+124 µs (Express) and +301/+195 µs (Fastify), so the lead at 50 routes is gone at about 200; cut so far (2026-12-10, a profile of `main-200`): the router sorted every route again on each add (now a binary insert, server-t550) and the effective decorators were rebuilt on every read (`classesBy` at start; now kept, common-t1788); cut (2026-12-11, server 2.0.102, core 2.0.199; a vitest bench of 40 controllers and 200 routes, mount 68 → 45 ms): a route problem made a `DeveloperError` with its stack also for a route it did not close (every route without security), and `compileHandler` found the default view set by catching an error per handler; and the route warnings of a mount read one stack for their `where`, not one each (server 2.0.103, 45 → 31 ms); left: re-measure, then the input plans built per route (`compileHandler`, `parseInput`); RSS at first answer at 200 routes 9–11 % above Express (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
  - Re-measured (vs-nestjs, server 2.0.82, core 2.0.170, file-chunked 0.2.14, 2026-12-10): per route 535 / 316 µs (built / bundled) against 237 / 122 (Express) and 344 / 152 (Fastify), was 654 / 434; heap per route 48.7 / 36.7 KB against 23.5 / 17.9; at 200 routes the bundle is now level with Express (184 against 189 ms); the first GET of forty lists 27.7 / 29.0 ms against 15.2 / 15.4 (Express) and 11.4 / 12.0 (Fastify), unchanged by the fixes.
  - Also (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): RSS per route 159 / 142 KB against 74 / 83, RSS at 200 routes as built 136 against 127 MB; the first GET of a list costs 0.69–0.91 ms against 0.28–0.53 (the plans of a route made at its first call); the lead at 50 routes (34–100 ms) is used up at 200 by the per-route cost.
  - On 2.0.86 (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono 10021fe, core 2.0.175, server 2.0.86), unchanged: a route costs 512 / 312 µs of start against 232 / 119 (Express) and 359 / 176 (Fastify); the first GET of forty lists 26 ms against 15 (Express) and 11 (Fastify); RSS at 200 routes as built 135 against 124 MB.
  - On 2.0.216 (vs-nestjs, 2026-12-12): 397 / 234 µs against 212 / 108 (Express) and 243 / 152 (Fastify). A profile of `main-50` and `main-200` (2026-12-12) splits a route of the build as about half Node.js loading and compiling the 7 files of a resource (NestJS: 6, both ESM), a third running their decorators, the rest mounting; the bundle leaves out the loading, so Leyyo's own part is about the 126 µs the bundles differ by. Cut then (core 2.0.221, server 2.0.106; start of `main-200` about 5–10 ms less, inside the noise of 15 runs): `classesBy` reads one index of all decorators instead of every class per ask, `registry.check` skips a class that passed in the same registry state (common-t1906), the router splits each path once. Cut then (core 2.0.228, common-t1914): a mount of 40 controllers and 200 routes reads `decoratorsOf` 3779 times, about 3 of its 30 ms; a read of a linked class no longer walks its chain, and a member's entries come from an index kept with the effective entries (0.33 -> 0.14 µs a read). Cut then (core 2.0.229, common-t1018): decorating 200 controllers of five routes and their DTOs took 16.2 ms, about a fifth of it in the conflict checks, which went through every conflict pair for every entry; a decorator named in no conflict is now skipped at once (11.4 ms, about 5 µs a route). Re-measured on core 2.0.229 (vs-nestjs, 2026-12-13, 20 starts a row, load 3): 363 / 203 µs a route (built / bundled; 398 / 210 on 2.0.226) against 211 / 118 (Express) and 243 / 154 (Fastify), still about 1.7x Express; the whole start stays ahead of Express (+34% / +19% as built). Left: the rest of the per-route gap, about half of it Node.js loading the files of a resource (see the profile above).
  - On core 2.0.224 / server 2.0.109 (vs-nestjs, 2026-12-12, load 2.1–3.6): 383 / 206 µs a route against 215 / 106 (Express) and 270 / 148 (Fastify), within the ranges of the morning; RSS per route 146 KB against 66 KB as built.
  - Profile of the bundled `main-200` (2026-12-12, core 2.0.224): of 247 ms, Node compiles the 3.1 MB bundle 34 ms; the first decoration loads `CommonConfig`, whose `TZ` check (`Intl.DateTimeFormat`, loading the zone data) took 9.6 ms; mounting 200 routes 15 ms (`compileHandler` 5.9). Cut (core 2.0.225, common-t1910): the default `UTC` is taken without `Intl`.
  - Cut 2026-12-18 (same release): mount at 1000 routes 40.8 -> 37.3 µs and 12.6 -> 11.3 KB a route,
    first call 53.6 -> 33.5 µs. Left: the `once()` closures of common-http `routesOf` (about 2.5 KB a
    route), router add (1.2 KB) and `_addVersion` (1.1 KB); mount CPU is now `compileHandler`,
    `planMiddleware`, `decoratorsOf` and the route checks.
  - Cut 2026-12-19: `routesOf` of common-http builds route instances with prototype getters, no
    `once()` closures a route (common-t2019); not measured yet.

### site

#### Moved from common (2026-11-22)

- [site-41][acc] Before the launch of 2027-02-01, close what is left of running on serverless
  functions (the user, 2026-11-28): the home page foreword says Leyyo runs "in Kubernetes pods,
  serverless functions, scheduled jobs and isolated workers". It holds for HTTP on Node.js function
  platforms: `@leyyo/server-aws`, `-azure` and `-gcp` pass their 229 tests, and the site has
  `/serverless-functions/` (2026-11-30). Left:
  - Run on a real function app and Cloud Run function; Lambda's own runtime passes through its
    interface emulator (`ly-lambda`, server-t471 and server-t472, 2026-12-03), a real Lambda
    waits for an account.
  - A handler for EventBridge events is server-36 (the CloudEvents binding), which needs no
    account (moved out on 2026-12-03, when this item became `acc`).

#### AI-assisted development (user, 2026-11-22)

- [site-9][acc] Register the docs with the services agents read docs from (Context7 and the like), once site-8 is live. (the user, 2026-12-02: acc, needs a Context7 registration)

#### Release, more proposals (user, 2026-11-22)

- [site-33][low] Record the runs against real servers per repo in `docs/real-runs.json` (the site's `/package-status/` "Last real run" column is built, 2026-11-25): `{ "runs": [ { "package": "@leyyo/graphdb-neptune", "target": "Amazon Neptune 1.4", "kind": "account", "date": "2026-11-25", "result": "pass", "tests": 41 } ] }`, append-only (the site keeps the newest line per package and target); `kind` is `account` (a cloud service or a paid plan), `server` (a real server the team runs), `container` (an image of the Docker catalog) or `emulator`; `result` is `pass` or `fail`, `date` `YYYY-MM-DD`, `tests` optional.
  - A helper in `@leyyo/test` (or the shared suites) appends a line when a suite that needs a real server ran, only when its env keys were set, so a skipped suite writes nothing.
  - Recorded by hand on 2026-12-16 (`docs/real-runs.json` of document-mono, widecolumn-mono and broker-mono): Couchbase 8.0.3 on `ly-couchbase` (39 tests), Azurite Table (43), the Bigtable emulator (37) and the Pub/Sub emulator (`ly-pubsub-emulator`, 14). Left: the helper.

### sms

- [sms-986][low] Make the root `npm run check` of sms-mono pass on the default Node heap: typed ESLint over
  the workspaces runs out of memory in the lint step. Measured 2026-12-20 (Node 26, 46 workspaces): the
  root lint peaks at 6.4 GB and passes from a heap of 6144 MB in about 28 s; lint per workspace needs
  no heap setting (0.6 GB each) and takes 66 s one after another.
  - Needs the user: a heap of 8192 in the `lint` scripts (proposed, the smaller change), or lint per
    workspace.

#### Impala products (user, 2026-12-03)

- [sms-326][imp] Once impala-rd's messages server is built, connect the SMS to it: leyyo/sms-mono
  sends through its drivers and has no hook for a managing server, so ask the user where the
  leyyo/impala split lies when impala's side exists; the mail side is email-288. Write its site
  page. (the user, 2026-12-03, through leyyo-site)

#### Future providers (2026-11-21)

- [sms-2][np] Add a Google Cloud driver once Google offers a general SMS send service. Today: none;
  Identity Platform / Firebase `accounts.sendVerificationCode` sends only sign-in codes whose text
  cannot be set. Checked 2026-11-21.
  Bearer bk_...`through`tokenProvider`; `id`and`segments.count` in the answer), not on the
legacy MessageBird API (`rest.messagebird.com/messages`, `Authorization: AccessKey <key>`only,
which`HttpClient`cannot send;`messagebird` npm 4.0.1 unmaintained since 2023-01). Checked
  2026-11-21.

#### Features (2026-11-21)

- [sms-290][low] Read the delivery reports of Mutlucell, Mobildev and Yandex with `reportsOf` once each has a
  posted report: Mutlucell and Mobildev document only a report query, Yandex Cloud Notification Service
  only logs to Cloud Logging (checked 2026-12-20; every other driver reads its reports).
- [sms-15][low] Let `@leyyo/sms-mutlucell` send to numbers outside Turkey once Mutlucell documents
  their form.
- [sms-16][low] Send Plivo's bulk `dst` (up to 1,000 numbers, `<`-joined) in one call once Plivo
  documents that the uuids follow the order of the numbers.

#### Accounts (2026-11-21)

- [sms-18][acc] Run the live tests on real accounts (`SMS_{DRIVER}_*` and `SMS_{DRIVER}_TEST_TO`, each
  README), and check what the fakes could only guess: which reason AWS answers for a bad number
  (`ValidationException` / `ConflictException`), ACS's codes besides 400 and 401, Plivo's error
  texts, Vonage's answer to wrong Basic credentials, the per-message statuses of ClickSend, the
  answers of Mutlucell and Verimor, and whether Huawei takes the base64 of the raw digest as
  `PasswordDigest` (`E000105` means it wants the hex form; then `huaweiWsseSigner` of
  leyyo/http-mono needs that form as an option; `docs/design.md` decision 15).

#### Drivers (2026-11-22)

- [sms-1107][low] Confirm the shape of the verification area: `/verify` entries in the driver packages
  instead of new packages, the area key `smsverify` (no dash, for the metric names), a wrong code as an
  answer (`pending`, `failed`, `expired`) and never an error.
  - Needs the user: built so on 2026-12-20; say if packages of their own or another key are wanted.

- [sms-19][low] Move `@leyyo/sms-mobildev` to Mobildev's JSON API (`/v1/transactional/send`, an API
  key and an HMAC-SHA256 signature in `X-Signature`, a `signer` of `HttpClient`) once Mobildev
  settles its request and answer (its document shows both XML and JSON examples and placeholder
  answers).
- [sms-20][acc] Check Mobildev's `EDate` on a real account: the driver sends it as the end of the
  validity (`sendAt` or now, plus `validityMs`), inferred from its name and Mutlucell's `bitis`;
  Mobildev documents it nowhere. (the user, 2026-12-02: acc, needs a Mobildev account)

#### Drivers to build: SMS gateways (the user, 2026-12-16)

The catalog of <https://wp-sms-pro.com/gateways/>, by its regions; a gateway listed in several
regions stands under the first and names the others. Left out: the providers that have a driver
(Twilio, Plivo, Infobip, Nexmo as Vonage, ClickSend, Sinch, Telnyx, Verimor) and MessageBird
(sms-4).

##### Global

- [sms-333][driver] Add the WhatsApp Business driver (business.whatsapp.com). WhatsApp, not SMS: decide whether it belongs here.
- [sms-336][driver] Add the Isms driver (isms.com.my).
- [sms-348][driver] Add the Textmarketer driver (textmarketer.co.uk).
- [sms-349][driver] Add the Smslive247 driver (smslive247.com).
- [sms-351][driver] Add the Ssdindia driver (ssdindia.com).
  - Note: did not answer on 2026-12-18; check again.
- [sms-360][driver] Add the Ismartsms driver (ismartsms.net).
- [sms-366][driver] Add the SMS Misr driver (smsmisr.com).
- [sms-369][driver] Add the 4jawaly driver (4jawaly.net).
- [sms-371][driver] Add the SMSCountry driver (smscountry.com).
  - Note: its docs need a real browser (2026-12-18).
- [sms-372][driver] Add the RouteSMS driver (routesms.com).
- [sms-374][driver] Add the Sendhub driver (sendhub.com).
- [sms-376][driver] Add the Orange driver (orange.com).
- [sms-379][driver] Add the Springedge driver (springedge.com).
- [sms-383][driver] Add the SendPulse driver (sendpulse.com).
- [sms-385][driver] Add the Tiniyo driver (tiniyo.com).
  - Note: did not answer on 2026-12-18; check again.
- [sms-386][driver] Add the Vatansms driver (vatansms.com).
- [sms-387][driver] Add the Smsmessenger driver (smsmessenger.co.za).
- [sms-389][driver] Add the Teletopiasms driver (teletopiasms.no).
- [sms-390][driver] Add the LINK Mobility (Norway) driver (linkmobility.no).
  - Note: its docs render only with JavaScript and ids come from its support (2026-12-18).
- [sms-391][driver] Add the Smspoh driver (smspoh.com).
- [sms-392][driver] Add the Reach Interactive driver (reach-interactive.com). Also listed under United Kingdom.
- [sms-394][driver] Add the EXPERTTEXTING driver (experttexting.com).
- [sms-395][driver] Add the Fortytwo driver (fortytwo.com).
- [sms-400][driver] Add the 1s2u driver (1s2u.com).
- [sms-401][driver] Add the Easysendsms driver (easysendsms.com).
- [sms-405][driver] Add the Cheapglobalsms driver (cheapglobalsms.com).
- [sms-407][driver] Add the Mobtexting driver (mobtexting.com).
- [sms-409][driver] Add the Unisender driver (unisender.com).
- [sms-410][driver] Add the Uwaziimobile driver (uwaziimobile.com).
- [sms-411][driver] Add the Whatsappmessagesbywaapi driver (whatsappmessagesbywaapi.co). WhatsApp, not SMS: decide whether it belongs here.
- [sms-414][driver] Add the Sendapp SMS driver.
- [sms-415][driver] Add the Sendapp WhatsApp driver. WhatsApp, not SMS: decide whether it belongs here.

##### Africa

- [sms-416][driver] Add the Jusibe driver (jusibe.com).
- [sms-417][driver] Add the Montymobile driver (montymobile.com).
- [sms-418][driver] Add the Ebulksms driver (ebulksms.com).
- [sms-419][driver] Add the Africa's Talking driver (africastalking.com).
- [sms-420][driver] Add the Smsnation driver (smsnation.co.rw).
- [sms-421][driver] Add the Alchemymarketinggm driver (alchemymarketinggm.com).

##### Arabic

- [sms-422][driver] Add the Kwtsms driver (kwtsms.com).
- [sms-423][driver] Add the Taqnyat driver (taqnyat.sa).
- [sms-424][driver] Add the Mobishastra driver (mobishastra.com).
- [sms-425][driver] Add the Brqsms driver (brqsms.com).
- [sms-426][driver] Add the Msegat driver (msegat.com).
- [sms-427][driver] Add the Oursms driver (oursms.net).
- [sms-428][driver] Add the Gateway driver (gateway.sa).
- [sms-429][driver] Add the Jawalbsms driver (jawalbsms.ws).
- [sms-430][driver] Add the Resalaty driver (resalaty.com).
- [sms-431][driver] Add the Unifonic driver (unifonic.com).
- [sms-432][driver] Add the Asr3sms driver (asr3sms.com).
- [sms-433][driver] Add the Infodomain driver (infodomain.asia).
- [sms-434][driver] Add the Mobile driver (mobile.net.sa).
- [sms-435][driver] Add the Zain driver (zain.im).
- [sms-436][driver] Add the Malath driver (malath.net.sa).
- [sms-437][driver] Add the Safa-sms driver (safa-sms.com).
- [sms-438][driver] Add the Bareedsms driver (bareedsms.com).

##### Australia

- [sms-439][driver] Add the Smsbroadcast driver (smsbroadcast.com.au).
- [sms-440][driver] Add the Textteam driver (textteam.com.au).
- [sms-441][driver] Add the MessageMedia driver (messagemedia.com/au).
- [sms-442][driver] Add the Smscentral driver (smscentral.com.au).
- [sms-443][driver] Add the Slinteractive driver (slinteractive.com.au).
- [sms-444][driver] Add the Smssolutionsaustralia driver (smssolutionsaustralia.com.au).

##### Austria

- [sms-445][driver] Add the Sms-gateway driver (sms-gateway.at).

##### Bangladesh

- [sms-446][driver] Add the Dianahost driver (dianahost.com).
- [sms-447][driver] Add the Bulksmsbd driver (bulksmsbd.com).
- [sms-448][driver] Add the Btssms driver (btssms.com).
- [sms-449][driver] Add the Greenweb driver (greenweb.com.bd).
- [sms-450][driver] Add the Ajuratech driver (smpp.ajuratech.com).

##### Belgium

- [sms-451][driver] Add the SMSBox driver (smsbox.be).

##### Brazil

- [sms-452][driver] Add the Sonoratecnologia driver (sonoratecnologia.com.br).

##### Chile

- [sms-453][driver] Add the Altiria driver (altiria.com). Also listed under Colombia, Mexico, Peru, Spain.

##### Cyprus

- [sms-454][driver] Add the Websms driver (websms.com.cy).
- [sms-455][driver] Add the Sms.net.gr driver (sms.net.gr). Also listed under Greece.

##### Denmark

- [sms-456][driver] Add the Cpsms driver (cpsms.dk).
- [sms-457][driver] Add the Suresms driver (suresms.com).

##### France

- [sms-458][driver] Add the Oxemis driver (oxemis.com).
- [sms-459][driver] Add the Spot-Hit driver (spot-hit.fr).

##### French

- [sms-460][driver] Add the LINK Mobility (France) driver (linkmobility.fr).
- [sms-461][driver] Add the Primotexto driver (primotexto.com).
- [sms-462][driver] Add the Mtarget driver.

##### Germany

- [sms-463][driver] Add the Gtx-messaging driver (gtx-messaging.com).
- [sms-464][driver] Add the Engy driver (engy.solutions).

##### Ghana

- [sms-465][driver] Add the Eazismspro driver (eazismspro.com).

##### Greece

- [sms-466][driver] Add the Liveall driver (liveall.eu).

##### India

- [sms-467][driver] Add the Bulksmsgateway driver (bulksmsgateway.in).
- [sms-468][driver] Add the Bulksmshyderabad driver (bulksmshyderabad.co.in).
- [sms-469][driver] Add the Smsbharti driver (smsbharti.com).
- [sms-470][driver] Add the Tubelightcommunications driver (tubelightcommunications.com).
- [sms-471][driver] Add the Shreesms driver (shreesms.net).
- [sms-472][driver] Add the Ozonesmsworld driver (ozonesmsworld.com).
- [sms-473][driver] Add the SMSGatewayHub driver (smsgatewayhub.com).
- [sms-474][driver] Add the Smsgatewaycenter driver (smsgatewaycenter.com).
- [sms-475][driver] Add the Pridesms driver (pridesms.in).
- [sms-476][driver] Add the Ozonesms driver (ozonesms.com).
- [sms-477][driver] Add the Msgwow driver (msgwow.com).
- [sms-478][driver] Add the Tripadasmsbox driver (tripadasmsbox.com).
- [sms-479][driver] Add the Callifony driver (callifony.com). Also listed under United Arab Emirates.

##### Indonesia

- [sms-480][driver] Add the Espay driver (espay.id).

##### Iran

- [sms-481][driver] Add the Mehrafraz driver (mehrafraz.com/fa).
- [sms-482][driver] Add the Iransmspanel driver (iransmspanel.ir).
- [sms-483][driver] Add the Chaparpanel driver (chaparpanel.ir).
- [sms-484][driver] Add the Markazpayamak driver (markazpayamak.ir).
- [sms-485][driver] Add the Adpdigital driver (adpdigital.com).
- [sms-486][driver] Add the Hostiran driver (hostiran.net).
- [sms-487][driver] Add the Sunwaysms driver (sunwaysms.com).
- [sms-488][driver] Add the Farapayamak driver (farapayamak.com).
- [sms-489][driver] Add the Smsde driver (smsde.ir).
- [sms-490][driver] Add the Payamakde driver (payamakde.ir).
- [sms-491][driver] Add the Panizsms driver (panizsms.com).
- [sms-492][driver] Add the Sepehritc driver (sepehritc.com).
- [sms-493][driver] Add the Payameavval driver (payameavval.com).
- [sms-494][driver] Add the Smsclick driver (smsclick.ir).
- [sms-495][driver] Add the Persiansms driver (persiansms.com).
- [sms-496][driver] Add the Ariaideh driver (ariaideh.com).
- [sms-497][driver] Add the Modiresms driver (modiresms.com).
- [sms-498][driver] Add the Sadat24 driver (sadat24.ir).
- [sms-499][driver] Add the Smscall driver (smscall.ir).
- [sms-500][driver] Add the Tablighsmsi driver (tablighsmsi.com).
- [sms-501][driver] Add the Paaz driver (paaz.ir).
- [sms-502][driver] Add the Textsms driver (textsms.ir).
- [sms-503][driver] Add the Jahanpayamak driver (jahanpayamak.info).
- [sms-504][driver] Add the Opilo driver (opilo.com).
- [sms-505][driver] Add the Barzinsms driver (barzinsms.ir).
- [sms-506][driver] Add the Smsmart driver (smsmart.ir).
- [sms-507][driver] Add the Loginpanel driver (loginpanel.ir).
- [sms-508][driver] Add the Imencms driver (imencms.com).
- [sms-509][driver] Add the Tcisms driver (tcisms.com).
- [sms-510][driver] Add the Caffeweb driver (caffeweb.com).
- [sms-511][driver] Add the NasrPayam driver (nasrpayam.ir).
- [sms-512][driver] Add the Sms-bartar driver (sms-bartar.com).
- [sms-513][driver] Add the Fayasms driver (fayasms.ir).
- [sms-514][driver] Add the Payam-resan driver (payam-resan.com).
- [sms-515][driver] Add the IPPanel driver (ippanel.com).
- [sms-516][driver] Add the Payameroz driver (payameroz.ir).
- [sms-517][driver] Add the Niazpardaz driver (niazpardaz.com). Its old and new APIs are listed apart; cover both or the new one.
- [sms-518][driver] Add the Hi-sms driver (hi-sms.ir).
- [sms-519][driver] Add the 051sms driver (051sms.ir).
- [sms-520][driver] Add the Mediana driver (mediana.ir).
- [sms-521][driver] Add the Arad-sms driver (arad-sms.ir).
- [sms-522][driver] Add the Webdade driver (webdade.com).
- [sms-523][driver] Add the 2345 driver (2345.ir).
- [sms-524][driver] Add the Aradpayamak driver (aradpayamak.net).
- [sms-525][driver] Add the Sarabsms driver (sarabsms.ir).
- [sms-526][driver] Add the Ponishasms driver (ponishasms.ir).
- [sms-527][driver] Add the Payamakalmas driver (payamakalmas.ir).
- [sms-528][driver] Add the Sms.ir driver (sms.ir). Its old and new APIs are listed apart; build on the new one.
- [sms-529][driver] Add the Popaksms driver (popaksms.ir).
- [sms-530][driver] Add the Novin1sms driver (novin1sms.ir).
- [sms-531][driver] Add the 500sms driver (500sms.ir).
- [sms-532][driver] Add the Mat-in driver (smspanel.mat-in.ir).
- [sms-533][driver] Add the Iranspk driver (iranspk.ir).
- [sms-534][driver] Add the Freepayamak driver (freepayamak.ir).
- [sms-535][driver] Add the Itpayamak driver (itpayamak.ir).
- [sms-536][driver] Add the Irsmsland driver (irsmsland.ir).
- [sms-537][driver] Add the Avalpayam driver (avalpayam.com).
- [sms-538][driver] Add the Smstoos driver (smstoos.ir).
- [sms-539][driver] Add the Smsmaster driver (smsmaster.ir).
- [sms-540][driver] Add the Ssmss driver (ssmss.ir).
- [sms-541][driver] Add the Isun driver (isun.company).
- [sms-542][driver] Add the Idehpayam driver (idehpayam.com).
- [sms-543][driver] Add the Smsarak driver (smsarak.ir).
- [sms-544][driver] Add the Novinpayamak driver (novinpayamak.com).
- [sms-545][driver] Add the Melipayamak driver (melipayamak.ir).
- [sms-546][driver] Add the Postgah driver (postgah.net).
- [sms-547][driver] Add the Smsfa driver (smsfa.net).
- [sms-548][driver] Add the Rayanbit driver (rayanbit.net).
- [sms-549][driver] Add the Smsmelli driver (smsmelli.com).
- [sms-550][driver] Add the Smsban driver (smsban.ir).
- [sms-551][driver] Add the Smsroo driver (smsroo.ir).
- [sms-552][driver] Add the Navid-soft driver (navid-soft.ir).
- [sms-553][driver] Add the Afe driver (afe.ir).
- [sms-554][driver] Add the Smshooshmand driver (smshooshmand.com).
- [sms-555][driver] Add the Asanak driver (asanak.ir).
- [sms-556][driver] Add the Payamak-panel driver (payamak-panel.com).
- [sms-557][driver] Add the Barmanpayamak driver (barmanpayamak.ir).
- [sms-558][driver] Add the Farazpayam driver (farazpayam.com).
- [sms-559][driver] Add the 0098sms driver (0098sms.com).
- [sms-560][driver] Add the Amansoft driver (amansoft.ir).
- [sms-561][driver] Add the Faraed driver (faraed.com).
- [sms-562][driver] Add the Spadsms driver (spadsms.ir).
- [sms-563][driver] Add the Bandarit driver (bandarit.ir).
- [sms-564][driver] Add the Tgfsms driver (tgfsms.ir).
- [sms-565][driver] Add the Payamgah driver (payamgah.net).
- [sms-566][driver] Add the Sabasms driver (sabasms.biz).
- [sms-567][driver] Add the Chapargah driver (chapargah.ir).
- [sms-568][driver] Add the Yashil-sms driver (yashil-sms.ir).
- [sms-569][driver] Add the Isms driver (isms.ir).
- [sms-570][driver] Add the Wifisms driver (wifisms.ir).
- [sms-571][driver] Add the Razpayamak driver (razpayamak.com).
- [sms-572][driver] Add the Bestit driver (bestit.co).
- [sms-573][driver] Add the Pegah-payamak driver (pegah-payamak.ir).
- [sms-574][driver] Add the Adspanel driver (adspanel.ir).
- [sms-575][driver] Add the Mydnspanel driver (mydnspanel.com).
- [sms-576][driver] Add the Esms24 driver (esms24.ir).
- [sms-577][driver] Add the Payamakaria driver (payamakaria.ir).
- [sms-578][driver] Add the Sitralweb driver (sitralweb.com).
- [sms-579][driver] Add the Tsms driver (tsms.ir).
- [sms-580][driver] Add the Parsasms driver (parsasms.com).
- [sms-581][driver] Add the Modiranweb driver (modiranweb.net).
- [sms-582][driver] Add the Smsline driver (smsline.ir).
- [sms-583][driver] Add the Iransms driver (iransms.co).
- [sms-584][driver] Add the Arkapayamak driver (arkapayamak.ir).
- [sms-585][driver] Add the Smsservice driver (smsservice.ir).
- [sms-586][driver] Add the Api driver (api.ir).
- [sms-587][driver] Add the Firstpayamak driver (firstpayamak.ir).
- [sms-588][driver] Add the Kavenegar driver (kavenegar.com).
- [sms-589][driver] Add the 18sms driver (18sms.ir).
- [sms-590][driver] Add the Eshare driver (eshare.com).
- [sms-591][driver] Add the Abrestan driver (abrestan.com).
- [sms-592][driver] Add the Sabanovin driver (sabanovin.com).
- [sms-593][driver] Add the Candoosms driver (candoosms.com).
- [sms-594][driver] Add the Hiro-sms driver (hiro-sms.com).
- [sms-595][driver] Add the Onlinepanel driver (onlinepanel.ir).
- [sms-596][driver] Add the Rayansmspanel driver (rayansmspanel.ir).
- [sms-597][driver] Add the Farazsms driver (farazsms.com).
- [sms-598][driver] Add the Raygansms driver (raygansms.com).

##### Italy

- [sms-599][driver] Add the Smshosting driver (smshosting.it).
- [sms-600][driver] Add the Sms4marketing driver (sms4marketing.it).
- [sms-601][driver] Add the Comilio driver (comilio.it).
- [sms-602][driver] Add the Aruba driver (aruba.it).

##### Kenya

- [sms-603][driver] Add the Hostpinnacle driver (hostpinnacle.co.ke).

##### Latvia

- [sms-604][driver] Add the Texti driver (texti.fi).

##### Malaysia

- [sms-605][driver] Add the Onewaysms driver (onewaysms.com).

##### Mexico

- [sms-606][driver] Add the Smsmasivos driver (smsmasivos.com.mx).

##### Pakistan

- [sms-607][driver] Add the Sendpk driver (sendpk.com).

##### Palestine

- [sms-608][driver] Add the Htd driver (htd.ps).

##### Poland

- [sms-609][driver] Add the SMSEagle driver (smseagle.eu).

##### Polish

- [sms-610][driver] Add the SMSAPI (Poland) driver (smsapi.pl).

##### Romania

- [sms-611][driver] Add the Sendsms driver (sendsms.ro).
- [sms-612][driver] Add the Smschef driver (smschef.com).
- [sms-613][driver] Add the Nobelsms driver (nobelsms.com).

##### Russia

- [sms-614][driver] Add the Sigmasms driver (sigmasms.ru).
- [sms-615][driver] Add the TurboSMS driver (turbosms.ua).

##### Slovakia

- [sms-616][driver] Add the Eurosms driver (eurosms.com).

##### Spain

- [sms-617][driver] Add the Afilnet driver (afilnet.com).
- [sms-618][driver] Add the LabsMobile driver (labsmobile.com).
- [sms-619][driver] Add the Mensatek driver (mensatek.com).

##### Sri Lanka

- [sms-620][driver] Add the Notify.lk driver (notify.lk).

##### Switzerland

- [sms-621][driver] Add the ASPSMS driver (aspsms.com).

##### Turkey

- [sms-622][driver] Add the Bulutfon driver (bulutfon.com).

##### Ukraine

- [sms-623][driver] Add the SMSC.ua driver (smsc.ua).

##### United Kingdom

- [sms-624][driver] Add the FireText driver (firetext.co.uk).
- [sms-625][driver] Add the Textplode driver (textplode.com).
- [sms-626][driver] Add the Textanywhere driver (textanywhere.net).

##### Uzbekistan

- [sms-627][driver] Add the Eskiz driver (eskiz.uz).

### sql

- [sql-3][np] **Parameter rewriting**: one placeholder style for every database, if it is ever needed;
  today every database keeps its own (`design.md` section 7).

#### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

#### Edge readiness (user, 2026-11-22)

### template

- [template-1][low] Write the other engines of the `template` area as providers (moved from
  leyyo/common-mono's template-26 on 2026-11-13; `@leyyo/template` and `@leyyo/template-mustache`
  are built; Handlebars and Liquid built 2026-12-18): decide `@leyyo/template-nunjucks` (no
  sandbox; its docs call templates of users unsafe: allow it for templates of developers only, or
  patch its property lookup) and `@leyyo/template-pug` (its templates run any JavaScript, as EJS and
  Eta, so dropping it is proposed).
  - No EJS and no Eta (decided 2026-11-10): their templates run any JavaScript; a template gets
    only the data it is given.
  - Each one escapes HTML by default and gives the helpers of `TemplateHelpers` (`t`, `date`,
    `number`, `config`, `context`, `app`, `user`) and the added ones (`helpers.extras`, such as
    `source` of `@leyyo/template-sources`) in its own syntax.

### timeseries

- [timeseries-1][nth] **Add TDengine and Apache IoTDB**: here (not in mqtt-mono), in a much later phase
  (2026-11-07); their Node.js clients are weak.
- [timeseries-2][nth] **Range in Redis and VictoriaMetrics, in the database**: both read raw samples and the
  base aggregates them (`design.md` 7a). `TS.MRANGE ... AGGREGATION` and `*_over_time` with a step
  could do it there, if large ranges need it; their buckets and windows differ from the epoch
  buckets of `range`, so it needs care.
- [timeseries-5][nth] **VictoriaMetrics export**: `/api/v1/export` answers JSON lines with a JSON content
  type, which `HttpClient` cannot parse; raw samples are read with a range selector (`m[30d]`) for
  now.

#### Docs out of date (user, 2026-11-17)

Found while writing `docs/use-cases.md`; the code is right, the docs follow it.

step)`of the other drivers need the step's offset and end-exclusive bounds checked. Counting
  after bucketing instead was refused: the drivers stop the raw read at`maxRows + 1` to bound
memory.

### vector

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

### webhook

Webhooks of leyyo/webhook-mono (2026-11-26): sending to URLs that users register, and the signature
check of received ones; see its `docs/design.md`. Nothing is open (2026-11-26).

### websocket

#### Impala products (user, 2026-12-03)

- [websocket-189][imp] Once impala-rd's notifications server is built (WebSocket, inbox), connect
  leyyo to it: leyyo/websocket-mono has the sockets, the live events and the pub/sub relay, but no
  inbox and no hook for a managing server, so ask the user where the leyyo/impala split lies when
  impala's side exists. Write its site page. (the user, 2026-12-03, through leyyo-site)

#### Workspaces

- [websocket-1][nth] Add `@leyyo/websocket-uws` (npm > uWebSockets.js); it is not on npm and opens its own
  server, so it cannot share the port of the `http-server` provider.
- [websocket-2][acc] Add `@leyyo/websocket-aws` (API Gateway WebSocket APIs); connections live in the
  gateway, the function only sees messages.

#### Later

- [websocket-3][low] Socket.IO long polling: needs the HTTP provider to hand on the raw requests of its path
  too.

### widecolumn

- [widecolumn-1][low] **Versions and timestamps**: reading older versions of a cell, writing with a timestamp,
  the number of versions a family keeps (one today, set by `createTable`).
- [widecolumn-2][low] **TTL**: a time to live per cell or per family (Cassandra `USING TTL`, the GC rules of
  Bigtable, `TTL` of an HBase family); Azure Table Storage has none.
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

## Phase 2: after the launch (1.0 on npm)

### cli

- [cli-789][low] Report in `leyyo doctor` the value imports of types (an `import` where `import type`
  would do) and the class imports where an interface exists (`docs/products.md`, "Literals over enums, interfaces over classes").
- [cli-790][low] Report enums as such in `leyyo doctor` (today it reports only enums and literals without
  a registration) (`docs/products.md`, "Literals over enums, interfaces over classes").
- [cli-791][low] Let `leyyo generate` write only literals and interfaces: `leyyo generate enum` still
  exists (its help already prefers a literal); studio (common-55) writes the same (`docs/products.md`, "Literals over enums, interfaces over classes").
- [cli-792][low] Mark each object of the catalog `type-only` or `runtime` in the manifest
  (`docs/products.md`, "Literals over enums, interfaces over classes").
- [cli-793][low] Ban enums in the ESLint config of `leyyo new` (`consistent-type-imports` is there
  already) (`docs/products.md`, "Literals over enums, interfaces over classes").
- [cli-32][low] Grow `leyyo convert nest` (user, 2026-11-08; the first version built 2026-11-20 in
  leyyo/cli-mono, named `convert` by the user since `migrate` is for data; the constructs of its
  list converted 2026-11-22) while the NestJS projects move to impala-rd: run it on them and turn
  every fix done by hand into a rule (cli-3). (Was common-4.)
- [cli-3][low] Run `leyyo convert nest` (`workspaces/base/src/convert/`) on the NestJS projects that
  move to impala-rd: every fix done by hand there becomes a rule of the converter (`nest-tables.ts`
  and its helpers), the counts of `manual` and `unknown` per reason feed its next version.

### common

#### Products (user, 2026-12-18: phase 2)

- [common-2008][low] Open the local Verdaccio to the team for free (postponed by the user, 2026-12-10).
  Options discussed: a Cloudflare Tunnel in front of Verdaccio (auth by Verdaccio's htpasswd, not
  Cloudflare Access, which npm cannot pass); Verdaccio on a free VM (Oracle Always Free, GCP
  e2-micro); Azure Artifacts (keeps the `@leyyo` scope); GitHub Packages (needs a GitHub
  organization named `leyyo` for the scope). Then move `http://localhost:4873` in the rules, the
  `.npmrc` files and the `publish:verdaccio` scripts.
- [common-56][low] Decide whether to run an own npm registry (`registry.{domain}`): build-number and
  beta versions for early users, a mirror of npmjs, closed distribution of paid packages. If so,
  write it as a Leyyo service (tokens from `id`, tarballs on leyyo/bucket-mono, publish events to
  radar) instead of a hosted Verdaccio.

#### core

- Found by leyyo-site (2026-11-28): the order cannot work with the publish tools as they are: `npm run build` starts with `rimraf dist` and every publish path builds again (`x:prepublish`, `mono-publish.cjs`, `leyyo publish`), so a `dist/leyyo.coverage.json` written before is deleted. Let the publish tools run `leyyo-build coverage` after their build (or `build` run it, skipping without a summary).

#### cli

- [cli-468][low] Bring the template of `leyyo new <name> --mono` up to the rules (found with leyyo/delayed-mono, 2026-11-25): without `--scope` the packages are named `delayed`, not `@leyyo/delayed`; `leyyo g fqn` writes `defineNamespace('delayed')` instead of `leyyo.delayed`; and its hook runs no `leyyo gen --check`, so a library with `@Lazy()` classes is never checked for stale records (common-1475's leftover, 2026-12-02). Checked 2026-12-14: the template makes no `/testing` folder and leyyo/delayed-mono keeps its suite in a `testing` workspace, so the `knip` part is gone. Left, each a decision of the user: the default scope and namespace when `--scope` is not given (a project outside the org is not `@leyyo`), and whether the hook (one content for every repo, checked by `leyyo doctor`) or `leyyo guard` runs `leyyo gen --check`.

#### Products (user, 2026-11-15)

- [common-52][low] Build `portal-mono`, the shared base of the products: one machine-readable list of
  the Leyyo packages (purpose, peers, area, kind) that radar, market, studio and the site all
  read, the accounts and teams, and the Angular shell (`portal-ng`). Sign-in (`id.{domain}`) and
  authorization are impala-rd's OIDC server and IAM, not written in leyyo (user, 2026-11-15); the
  gateway is at `api.{domain}`. One monorepo per product besides it (`docs/products.md`). When
  the domain is chosen, also fill `domains` in leyyo's `placeholders.md` (`bugs.email`,
  `author.email` of g:npm).
- [common-55][low] Build studio (`studio.{domain}`, `studio-mono`): build a project by drag and drop
  (a blueprint; not "playbook", which is leyyo/playbook-mono); the blueprint is a manifest that the
  same generator as `leyyo new` / `leyyo generate` turns into code, as a zip or with
  `leyyo new --from <blueprint-id>`; community plugins of market in its palette. (Awaited by common-1791, site-12.)
  - Outside review (2026-11-24): keep the blueprint in the repository (`leyyo.blueprint.json`), edit the code both ways with ts-morph (studio updates only the decorators and fields it owns, the hand-written code stays), group the palette by intent (data and types, validation and pipes, storage and queries, security and privacy), and open the result in a coding agent.
- [common-1791][ref] (after common-55, then low) Build the UI designer in studio (common-55), when studio comes: drag and drop
  on the UI descriptor of a DTO (`uiOf` of `@leyyo/doc`), saving only an overlay
  (`src/assets/leyyo/ui-overlay/<fqn>.json`, `UiOverlay` of `@leyyo/doc-types`): groups and their
  order, parents and layouts, the order of the fields, a widget among the field's `widgets`, the
  text keys, the list and card views, narrower modes; never the base the DTO defines, which
  `uiOf` refuses (`leyyo.doc.ui-overlay`) (the user, 2026-12-10: "sonra todo'ya ekle, studio
  gelince").
- [common-59][low] Build the object catalog of portal: every enum, literal, decorator, class, error,
  config schema, i18n catalog, bundle and the like as an object with its FQN, per package version;
  `dist/leyyo.catalog.json` written at build from the TypeScript compiler and a dump of the
  registry; FQNs of non-class objects derived from the scope and the export name (today each is
  given by hand, `defineLiteral(..., FQN.of('X'))`), `@fqn` / `@movedFrom` only for renames; API
  differences between versions for radar (`docs/products.md`, "The object catalog"); a class
  and its interface one object with one FQN, paired by the patterns the project chose,
  one or more of `i-prefix`, `like-suffix`, `impl-suffix`, `interface-suffix`, `default-prefix`,
  given in `defineNamespace(..., { pairs: [...] })`, where `@Fqn` takes `Impl` off the class name
  and a `default-prefix` class gives its FQN itself (`@Fqn(FQN.of('Order'))`, the extractor warning
  when it is missing); names off the pattern only warned about (an
  ESLint `warn`, the extractor, `leyyo doctor`), never an error; they just make no pair. Two
  objects with one FQN are already reported by `leyyo gen` (`leyyo.core.fqn.duplicated`), and the
  site's `o-` and `n-` pages (namespaces, queries by prefix) read `objects` of its
  `catalogs.generated.json`; a richer catalog only has to reach that file.

#### From the notes (user, 2026-11-17)

- [common-84][low] Phase 2 (the user, 2026-11-28): rewrite a repo's git history to drop the old local test password `Fener77!!`
  - Learned 2026-12-02 on nest-vs-leyyo-mono: a rewrite plus a force push is not enough on GitHub, which keeps the old commits reachable by their SHA (`repos/<org>/<repo>/commits/<sha>` answered for 480adcd, 45cdc51 and f1352c1 after the push). Before a rewritten repo goes public it is either deleted and recreated from the clean history, or GitHub Support purges its unreachable objects ("remove cached views and dereferenced commits"); then verify with requests for the old SHAs, never with a clone. nest-vs-leyyo-mono is done: recreated from a fresh single-branch clone of the clean history (`main` at `7cd4e5a`), the old repo deleted, the old SHAs 404 anonymously, public again on 2026-12-02. The method for the other 20 repos: rewrite locally, create a NEW repo from a fresh single-branch clone of the clean history, delete the old one, check the old SHAs anonymously (web 404, API 422), then make it public.
    right before that repo goes public, one repo at a time (the user, 2026-11-28): a backup first,
    then `git filter-repo --replace-text`, a force push (allowed for this by the user), and the other
    sessions told to fetch again. 20 repos hold it in their history (broker, cache, cli, columnar,
    common, docker-compose, document, email, history, legacy, mqtt, newsql, playbook, pubsub, queue,
    samples, scanner, search, site, sql). nest-vs-leyyo-mono was rewritten and force-pushed on
    2026-12-02 (`filter-branch --tree-filter`, as git-filter-repo is not installed; its mirror backup
    is its `_backup/history-2026-12-02.git`). No working tree holds it since 2026-11-28 (leyyo dck.2.5).

#### Edge readiness (user, 2026-11-22)

- [common-217][low] Add the small portable helpers to leyyo/core and use them in every repository (`docs/edge.md`, "After 1.0"): a `timerTool` whose `unref` does nothing where timers are numbers, `ReturnType<typeof setTimeout>` instead of `NodeJS.Timeout`, `TextEncoder`/`Uint8Array` helpers instead of `Buffer` inside, a crypto port (WebCrypto on edge), a pure `isIP`, `queueMicrotask` instead of `process.nextTick`, the global `performance`, an own table instead of `STATUS_CODES` of `node:http`, and `exports` conditions that keep the `node:*` imports of core out of edge bundles.
- [common-218][low] Add cron and alarm hosts for edge that call the public rounds: `OutboxRelay.runOnce()`, `EntityWorker.purgeTrash()`, `sagas.recover()`, the scheduler's `runDue` (`docs/edge.md`, "After 1.0").
  - leyyo/legacy-mono and leyyo/scanner-mono open on the first use since 2026-12-02 (`eager`,
    `LEGACY_EAGER`, `SCANNER_EAGER`) but have no `connectionScope`; decide with the edge provider
    whether their drivers take `request` (the user, 2026-11-28: none before it).

#### From the NestJS comparison, part 2 (user, 2026-11-22)

- [common-224][acc] Phase 2 (the user, 2026-11-28): run a first-hour test after cli-413: a developer who knows NestJS and not Leyyo writes a small service from the docs alone, without help, the screen recorded; every place they get stuck becomes a docs or default item. (the user, 2026-12-02: phase 2, done at the same time as the acc items)

#### Type reflection (user, 2026-11-15; phase 2, 2026-12-18)

- [common-66][low] Check Angular forms with the rules of the records of a `-types` package
  (`formOf<T>()`, a typed `FormGroup`), with browser copies of the format checks; with
  Precognition (rule-8). Postponed (user, 2026-11-15).
- [common-67][low] Generate the Dart models of the monorepo rules from `types.json` instead of quicktype,
  with their checks; last of all (user, 2026-11-15).
- [common-15][low] Add event sourcing: the state of a record built from its stored events, with
  snapshots.

#### Documentation and adoption, after the platform itself (user, 2026-11-06)

- [common-20][low] Write detailed examples: an example service built on every part (the former
  "starter").
- [common-21][low] Write a playbook: how to build, run and operate a Leyyo service, decision by decision.
- [common-1972][low] Open the second line of the packages (the next major, 3.0) once breaking changes are gathered for it: the branch or tag policy of the repositories, the dist-tags on the registry, the support window of the line before it (the support policy page). (Awaited by site-30.)

### app

#### Edge readiness (user, 2026-11-22)

- [app-36][low] Add `@leyyo/app-otel-edge`: tracing with a fetch exporter, for runtimes without the `--import` loader of app-otel (`docs/edge.md`, "After 1.0").

- [app-12][low] Add **feature flags on OpenFeature** (the CNCF standard): one `@leyyo/app-flags` contract
  (`flags.boolean(key, default)`, `string`, `number`, `object`) whose evaluation context comes
  from the call (user, tenant, language, the caller's fields); providers for flagd, LaunchDarkly,
  Unleash, GrowthBook and PostHog through their OpenFeature providers, and an in-memory one for
  tests. Flag changes reach every pod like config changes.

### bucket

#### Edge readiness (user, 2026-11-22)

- [bucket-23][low] Add a driver over the native R2 binding of Cloudflare Workers (`docs/edge.md`, "After 1.0").
- [bucket-6][low] **CDN.** Links point at the storage itself; a CDN in front of public objects (signed
  CDN URLs) is not in the first phase. Left for the end of the leyyo work (the user, 2026-11-13).

### cache

#### Edge readiness (user, 2026-11-22)

- [cache-19][low] Add edge drivers: Cloudflare KV and Deno KV (eventual; Upstash Redis REST is `@leyyo/cache-upstash`) (`docs/edge.md`, "After 1.0").

### caller

#### Edge readiness (user, 2026-11-22)

- [caller-28][low] Add a `RateLimitStore` (a Durable Object or REST Redis on edge) and a `GeoLookup` (`request.cf.country` on edge) behind `@RateLimit` and `@leyyo/caller-geo` (`docs/edge.md`, "After 1.0").

### columnar

#### Edge readiness (user, 2026-11-22)

- [columnar-24][low] Add `@clickhouse/client-web` and Snowflake SQL REST drivers for edge (`docs/edge.md`, "After 1.0").

### document

#### Edge readiness (user, 2026-11-22)

- [document-20][low] Add a Firestore driver over REST for edge (`docs/edge.md`, "After 1.0").

### email

#### Edge readiness (user, 2026-11-22)

- [email-23][low] Put a `MimeWriter` behind gmail and oracle (nodemailer's `MailComposer` on Node.js, `gmail.ts` near 27, `oracle.ts` near 19) (`docs/edge.md`, "After 1.0").

### entity

#### Edge readiness (user, 2026-11-22)

- [entity-79][low] Set the edge defaults: a short time to live of the local cache with the shared cache authoritative, as the hub cannot reach every isolate (`entity-cache-clear.ts`) (`docs/edge.md`, "After 1.0").

### graphdb

#### Edge readiness (user, 2026-11-22)

- [graphdb-22][low] Add a dgraph driver over HTTP (`dgraph-js-http`) for edge (`docs/edge.md`, "After 1.0").

### graphql

- [graphql-2][low] Write the Angular client: the GraphQL client over `HttpClient`, with the enum
  translation link. Postponed 2026-11-06; on 2026-11-22 the user kept it waiting: leyyo has no
  Angular project yet (no library, no application), so the client has no package to live in (the
  org's Angular library would hold it with the interceptors and the translation layer) and no
  application to use it. Write it with the first leyyo Angular application (e.g. `portal-ng` of
  the products) or the org's Angular library, whichever comes first.

### http

#### Edge readiness (user, 2026-11-22)

- [http-37][low] Move `nodeBodyOf` out of the client base into a helper the axios, got, superagent and undici providers import, so the base and `http-fetch` carry no `node:stream` (`workspaces/base/src/provider.ts` near 394) (`docs/edge.md`, "After 1.0"). Do it with the rest of the edge split of the base (2026-12-16): its index also loads `node:dns` and `node:net` (`address-guard.ts`), `node:crypto` (`oidc-token-exchange.ts`) and `node:async_hooks` (`hook-transport.ts`), so a `./node` export of the base taking them all is the step; moving `nodeBodyOf` alone frees nothing.

### llm

- [llm-6][low] **`@leyyo/llm-computer`**: a workspace that drives a computer for the computer calls of
  `@leyyo/llm-openai` (`openaiComputer`): runs their actions and takes the screenshots (e.g. with
  Playwright for the `browser` environment), and gives `run` a handler for them.

### orm

#### Edge readiness (user, 2026-11-22)

- [orm-15][low] Support the edge adapters of Drizzle (neon-http, d1, libsql) and Prisma's driver adapters (`docs/edge.md`, "After 1.0").

### playbook

- [playbook-10][low] Document and refactor the example applications of leyyo/playbook-mono (user,
  2026-11-20: all of it in this phase). With it, the acknowledgement of `shared` polls on its hook
  server (`docs/hooks.md` section 3; the transport side is in `@leyyo/http` 2.0.16): leases per
  group, `POST /leyyo/hooks/{channel}/ack`, `HOOK_ACK_LEASE_MS` (30 s), `HOOK_MAX_DELIVERIES` (5).
  It was built and tested on 2026-11-20 and kept out of the repository; the diff is in
  `playbook-mono/_backup/hook-ack-2026-11-20.patch` (`git apply` it, then update `@leyyo/http`). (Was common-136.)
  - Make `leyyo gen -w hook` write every type: it leaves 10 open (`leyyo.cli.gen.open`), as
    `PageQuery`, `HttpRequest` and `HookPollResponse` have no FQN in their packages and the `void` of
    `HooksController.send` has no type expression (2026-11-24).
- [playbook-1][low] **Modules of later areas**: entity (the search documents of leyyo/entity-mono, which
  `deliver` and must not be lost) and i18n, each a module of its own on `hookChannels`. Left for
  the end of the leyyo work (the user, 2026-11-13).

### scheduler

- [scheduler-364][low] Write the Kubernetes CronJob yaml of `@leyyo/scheduler-k8s` with `leyyo generate`
  (leyyo/cli-mono), from the patterns of `jobs` of `K8sCronJobProvider`: `schedule`, `timeZone`,
  `LEYYO_TASK=scheduler.run-job`, `LEYYO_TASK_ARGS` with the job's FQN, `concurrencyPolicy: Forbid`,
  `startingDeadlineSeconds`, `backoffLimit`; and give it its place in the Helm chart. The provider
  and its one-job mode are built (2026-11-13, `docs/design.md` of leyyo/scheduler-mono, section
  3.3); only the yaml and its place in the chart are left (postponed by the user, 2026-11-06).

### search

#### Edge readiness (user, 2026-11-22)

- [search-28][low] Add OpenSearch and Elasticsearch over a fetch transport, and Typesense, for edge (`docs/edge.md`, "After 1.0").
- [search-1][acc] Run the **Algolia suite**: not run yet; no account here. Run it with
  `SEARCH_ALGOLIA_APP_ID` and `SEARCH_ALGOLIA_API_KEY`.
- [search-2][acc] Run the **Azure AI Search suite**: not run yet; no service here and no emulator. Run it
  with `SEARCH_AZURE_ENDPOINT` and `SEARCH_AZURE_API_KEY`.

### server

#### Edge readiness (user, 2026-11-22)

- [server-479][low] Run `@leyyo/server-fetch` on a runtime without `node:` modules (Vercel's edge runtime): it runs on workerd with `nodejs_compat`, Bun 1.4 and Deno 2.9 (server-73, server-t478, 2026-12-03), all through their `node:` modules. Needs web versions behind the base's ports (`docs/edge.md`, "After 1.0"): multipart through `Request.formData()`, compression through `CompressionStream`, the ETag hash through `crypto.subtle`, and the `node:` imports of `@leyyo/core` (`async_hooks`, `fs`, `worker_threads`, ...). Static files on Workers come from the platform's assets, not `httpStatic`.
  - The platform catalog (server-34) lists **Bun** and **Deno** (and Deno Deploy) as partly
    supported until this is done: `@leyyo/server-fetch` runs through their `node:` modules (the
    user, 2026-12-07).
    gen` records marks a field as a header or a cookie (interface inputs take path, query and body
    since server-314, 2026-11-22).

### site

#### Moved from common (2026-11-22)

- [site-40][ref] (after sql-24, then low) Show the `eager-request` and `request-inbound` refusals with run examples on the
  site once a driver that supports `connectionScope: 'request'` ships (e.g. an HTTP-based SQL or
  Redis driver for edge runtimes): `eager-request` on the sql page, `request-inbound` and an
  accepted push reader on the brokers page; the other connection-scope pages link them. Until then
  the site shows only `unsupported-scope` in examples and the two refusals in text. Phase 2 (the
  user, 2026-11-28).
- [site-50][low] Check the pages of the site for "interface first" (the site's part of cli-789 to cli-793): where
  an example or a text shows a class or an enum and an interface or a literal would do (a DTO as a
  type, a contract, a value list), show the interface or the literal first and the class only where
  it is needed at run time; list the pages that change. The decision is in `docs/products.md`,
  "Literals over enums, interfaces over classes".
- [site-30][ref] (after common-1972, then low) Add a version selector at the top right (the user, 2026-11-24), once a second line exists: the lines of the platform (`current`, `/v2/...`), Starlight's header overridden with a component of its own (the pages are `.astro` pages, so the `starlight-versions` plugin, which versions `src/content/docs`, does not cover them); on an `o-`, `n-` or `e-` page it leads to the same address in the other line, or says "removed in" / "added in" from `removed.json` and `since` (site-28); older lines point their canonical to the current page. One line per major only (the user, 2026-12-04): a minor or a patch release never opens a line, it overwrites the pages of its major's line, so "a second line" means the next major, and the `since` marks of site-28 tell a minor apart on a page. Older lines keep only the `.md` twins of the reference pages (`e-`, `o-`, `n-`, `c-`; the user, 2026-11-25): one line of them is about 9000 files, and Cloudflare serves at most 20000 per version.
  - The documents per line of the framework from one source (`leyyo.dev/v3/...`: `minVer` /
    `maxVer` per page, `<Since>` / `<Until>` blocks; "Versions of the docs" in `docs/site-home.md`).
- [site-12][ref] (after common-55, then low) Let people try Leyyo in the browser (StackBlitz,
  WebContainers), done together with studio (common-55), after checking that they run Node.js 24
  (the floor since 2026-11-25). It also needs leyyo 2.x on the public npm registry (common-2010).
  (the user, 2026-12-02; ref to studio, 2026-12-18)

### sql

#### Edge readiness (user, 2026-11-22)

- [sql-24][low] Add the serverless and edge drivers: Neon (`@neondatabase/serverless`, Postgres over HTTP / WebSocket; an optional client factory for `pg.Pool` in `postgres.ts` near 24), PlanetScale (`@planetscale/database`, MySQL over HTTP), D1, libSQL / Turso (`@libsql/client`, beside `workspaces/sqlite`) and TiDB serverless (`docs/edge.md`, "After 1.0"; sql-8 merged in, 2026-12-16). (Awaited by site-40.)

### template

#### Editor support (user, 2026-11-15; moved to phase 2, 2026-11-19)

- [template-2][low] Bring the editor features of `@leyyo/template` through `"leyyo": { "editor" }` of
  leyyo/cli-mono (its template-7): complete template names in `render('…')` from the templates
  folder and go to the `.mustache` file, warn on a missing one; check `{{field}}` of a template
  against its `TemplateDataMap` entry and the helpers against `templateHelpers.names` and the
  added ones; the same check as `leyyo template check` for the terminal and CI. Completion inside
  the `.mustache` file needs a VS Code extension and an IntelliJ plugin; later.

- [template-4][low] Complete inside the `.mustache` files (field names of the template's `TemplateDataMap`
  entry, the helpers, the partials) through a VS Code extension and an IntelliJ plugin; the
  TypeScript plugin of template-2 does not see these files (the user, 2026-11-19).

### websocket

#### Edge readiness (user, 2026-11-22)

- [websocket-31][low] Add a WebSocket host on Durable Objects (serializable sessions, alarms instead of timers, `WsRelay` as forwarding between objects), shared with graphql-ws (`docs/edge.md`, "After 1.0").

### widecolumn

#### Edge readiness (user, 2026-11-22)

- [widecolumn-21][low] Add a driver over the Astra Data API for edge (`docs/edge.md`, "After 1.0").

## Phase 3: later

### common

#### Products (user, 2026-11-15)

- [common-57][ref] (after common-53, then low) Add a status page (`status.{domain}`) once radar's API or studio are used from outside:
  the state of every product, incidents, planned maintenance, subscriptions; on infrastructure
  apart from the products (Uptime Kuma, Gatus or Upptime).
- [common-53][low] Build radar (`radar.{domain}`, `radar-mono`): a developer adds projects by their
  `package.json` name with their `@leyyo/*` packages, or pastes a `package.json` /
  `dependencies` / `package-lock.json`; only the `@leyyo/*` entries are kept. Notifies of new
  features, version raises (by semver part, against the declared range), vulnerabilities,
  deprecated and migrated packages, compatibility (which packages to raise together), `engines`
  and peer changes, end of support and yanked versions; by email, webhook, Slack/Teams, RSS, with
  digests and snoozing; `leyyo doctor` can sync a project from CI with a token. (Awaited by common-57.)
- [common-54][low] Build market (`market.{domain}`, `market-mono`): a catalog of community npm packages
  built on Leyyo (plugins) and of apps in git repositories (showcase); metadata read from npm or
  the repository, never code run; a `leyyo` field in `package.json` (`provides`, `area`, `name`)
  for plugin manifests, `leyyo-plugin` keyword for discovery; badges `official`, `verified`,
  `unverified`; compatibility from the peer ranges, OSV scan, reports and takedown. "hub" is not
  a possible name (`@leyyo/app-hub`).
  - Outside review (2026-11-24): a capability card per package from its manifest (the env keys it reads, the hosts it calls, whether it adds global middleware), shown by market and `leyyo info`; domain kits (an error set, literals, rules and texts of one domain) as a category beside single objects; a `verified` badge from the shared conformance suites only once they can run in a sandbox.
- [common-60][low] Add namespaces to portal: an account owns FQN scope roots and npm scopes, proven by a
  DNS TXT record, GitHub (`io.github.<user>`) or npm; `leyyo.*` and `@leyyo` reserved; needed
  before the first publish, not to sign up; the catalog and market accept objects only under owned
  scopes, `leyyo new` only warns (`docs/products.md`, "Namespaces").
  - The root an account owns is the top `namespace` (the user, 2026-11-20): one concept, common-60
    owns the root, the catalog (common-59) classifies by every namespace below it.
  - The npm scope can be the proof of a root (outside review, 2026-11-24): `@acme` owns `acme.*`, so the trademark question stays with npm; fix how a dash maps (`@velo-bikes` -> `velo-bikes.*` or `velobikes.*`, as `leyyo new --scope` derives it), and give unscoped packages no root.

## Phase 4: last

### common

#### Products (user, 2026-12-18: phase 4)

- [common-58][low] Decide how paid packages are sold: a public package with a license key checked at
  runtime (no registry needed), or closed distribution through the registry of common-56; and, for paid
  plugins of others in market, whether market takes the payment and issues the license.

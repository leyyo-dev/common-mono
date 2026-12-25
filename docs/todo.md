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

- [common-86][npm] Clear the `@leyyo` scope on npmjs before the first publish of 2.x (the scope is the
  user's; the second maintainer stays, the user, 2026-12-18): 36 old `@leyyo/*` 1.x packages
  (`builder` 3.x, `http` has a 2.0.1) and the unscoped `create-leyyo` 4.1.53. npm unpublishes a
  package older than 72 hours only with one maintainer, so the 36 are deprecated instead
  (`npm deprecate @leyyo/<name> "Replaced by @leyyo 2.x"`; `core`, `cache`, `entity` and `http`
  only for `<2`, since 2.x goes on the same names); `create-leyyo` has one maintainer and may be
  unpublished (then no new version for 24 hours, and `4.1.53` never usable again) or deprecated
  the same way. Verdaccio keeps no proxy for `@leyyo/*` and `create-leyyo` until 2.x is on npmjs.
- [common-2010][npm] Publish leyyo 2.x to the public npm registry (registry.npmjs.org has `@leyyo/core` 1.1.3
  today), after the scope is cleared (common-86): the packages of every repository, in dependency
  order, by the user's hand or on their word (the publish itself stays the user's decision,
  `npm.1.3`); then give Verdaccio its proxy for `@leyyo/*` and `create-leyyo` back. Postponed by the
  user on 2026-12-02 ('npm acc ve sonra'); phase 1 since 2026-12-18.
  - Then let `leyyo new` name the Claude Code plugin of cli-mono (`plugins/leyyo`, 2026-12-24), once
    the repository is public.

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

#### Security review (common-221, 2026-11-27)

See `docs/security-review-2026-11.md`.

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

### app

#### From the SDK list (user, 2026-11-18)

- [app-13][acc] Run the cloud secret stores and the analytics sinks against real services, once an account
  is at hand (`config-vault` is verified on the catalog's Vault 2.2, 2026-12-23): `config-aws`,
  `config-gcp`, `config-azure`; `@leyyo/app-analytics` with PostHog, Segment, Mixpanel, Amplitude
  (PostHog's self-host is a stack too heavy for the catalog). OpenBao should run the Vault suite
  unchanged; not run.

### broker

- [broker-3][acc] **AWS and Azure against real servers** (2026-11-08): `@leyyo/broker-aws` was last run
  against LocalStack before the `dsr` migration; `localstack/localstack:latest` now asks for an
  account token (`LOCALSTACK_AUTH_TOKEN`), so `ly-localstack` does not start without `LOCALSTACK_AUTH_TOKEN` in `test-containers/.env` of leyyo/docker-compose. Run its suite with
  `BROKER_AWS_ENDPOINT` (LocalStack with a token, or a real account). `@leyyo/broker-azure` has
  not run against Service Bus or its emulator; run it with `BROKER_AZURE_CONNECTION_STRING`. Their
  replay (`isKept`: the SQS queue and the `dead-letters` subscription of `<topic>.dlq`, 2026-11-12)
  has not run on a server either.

#### Open standards (user, 2026-11-22)

- [broker-11][acc] Schema registry, what is left (`@leyyo/broker-schema-registry`; fourth round built
  2026-12-24, broker-mono design 31, by proposal: Avro and Protobuf, AWS Glue, `schemaRegistryBuild`):
  - Only on fakes, they wait for an AWS account or a LocalStack licence (protect-115) and an Azure
    account: AWS Glue, the binary refusal of SNS and SQS, binary messages of Service Bus.
  - Decided by proposal (2026-12-24): the skip trusts that the DTO's rules (`@Input`) and the JSON Schema of
    the same DTO agree; a rule only the schema has no longer stops a `@Publish` payload at the
    publisher (a consumer with `shouldValidate` still refuses it).

#### Stores (the user, 2026-12-07)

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

#### Security review (common-221, 2026-11-27)

See `common-mono/docs/security-review-2026-11.md`.

### cli

- [cli-2][nth] Port what is left of the legacy `@leyyo/leyyo-cli`: the package.json rule engine
  (`apply`; the rules and their sessions do it now), `init`, `assets` (`copy-assets.cjs`), `minify`
  (terser, javascript-obfuscator) and the changelog writer.

#### Type reflection (user, 2026-11-15)

#### Editor support (user, 2026-11-15)

`@leyyo/cli-ts`, `@leyyo/cli-eslint`, `@leyyo/cli-schemas` and `leyyo editor` are built
(2026-11-18), with the editor entries of core, common-i18n, server, entity and grpc.

#### From the notes (user, 2026-11-17)

#### `leyyo dev` (user, 2026-11-18)

#### From the card check against NestJS 12.5 (user, 2026-11-20)

#### From the NestJS comparison (user, 2026-11-22)

#### AI-assisted development (user, 2026-11-22)

#### Release, more proposals (user, 2026-11-22)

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

### doc

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

### document

(`docs/design.md` D6).

- [document-4][acc] **Cosmos DB against an account**: the shared suite of `@leyyo/document-cosmos` passes
  on the Linux emulator (`vnext-preview`, 2026-11-07; now `ly-cosmos`), which is a separate
  implementation on PostgreSQL. Run it once on a real account (`DOCUMENT_COSMOS_ENDPOINT`,
  `DOCUMENT_COSMOS_KEY`): the ETag on a batch delete, the read checks by patch (`docs/design.md`
  section 3) and `BETWEEN` in parentheses were seen only there.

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

#### Later

- [entity-6][acc] Run **Cosmos DB partitions per isolation** on an account (built offline on 2026-11-13:
  `.isolationKeys(true)` and `cosmosEntityPartitions.partitioner`, design 6.1): the repository
  tests of `workspaces/base` on `DOCUMENT_COSMOS_ENDPOINT` with both on, and a way to move the
  documents of an existing store to the keys that start with the isolation. (the user, 2026-12-02: acc, needs a Cosmos DB account)
  - The composite index of a sort (`(path, k)` in one direction, document-mono) too: the emulator sorts
    right in both directions without any (2026-12-24), so only an account shows the refusal and that
    one index serves both directions.
- [entity-12][nth] Add **storage per tenant**: a collection or scope per isolation value.

#### Lifecycle hooks and notifications (user, 2026-11-15)

#### From impala IAM (user, 2026-11-25)

#### Security review (common-221, part 2, 2026-12-02)

See `common-mono/docs/security-review-2026-11.md`. The binding of an encrypted field to its record id found there is protect-5.

#### Impala products (user, 2026-12-03)

- [entity-760][imp] Once impala-rd's search product is built, connect the entities to it: the
  search documents sent after every write (`documentUpserted`, `documentDeleted` of `EntityHook`,
  over a transport on `entity.{event}`) and the id search answered there (`entity.search-ids`); the
  leyyo side is built. Write its site page. (the user, 2026-12-03, through leyyo-site)
- [entity-761][imp] Once the history product is built, connect the updates to it: the attach
  point is the lifecycle events a write puts in the outbox for a declared reader
  (`entities.hook({ lifecycle: { hasValues: true } })`, with the `@InHistory` fields). Write its
  site page. (the user, 2026-12-03, through leyyo-site; leyyo keeps no history service, rule
  `prd.11`)
- [entity-764][imp] Once the trash product is built, connect leyyo to it: it reads
  `record-trashed` / `record-removed` (with the `@InHistory` values for a reader with `hasValues`)
  and keeps and restores what was deleted itself; leyyo only marks and purges (the user,
  2026-12-23, rule `prd.11.5`). Write its site page. (the user, 2026-12-03, through leyyo-site)

#### From the nvl measurements (vs-nestjs session, 2026-12-03)

#### Records contract (the user, 2026-12-07)

- [record-16][np] Add `@leyyo/record-firebird` to leyyo/record-mono on `@leyyo/sql-firebird` (sql-387) once Firebird ships JSON functions (the user, 2026-12-16). Firebird 5 has no JSON type and no JSON functions, so a condition or an index on a property of the stored JSON is not possible; `JSON_VALUE`, `JSON_QUERY`, `JSON_EXISTS` and `JSON_TABLE` are pull requests for Firebird 6 (JSON kept as text), not confirmed released (checked 2026-12-16). With them, the store keeps the `(key, value, cas)` table of the other SQL stores and indexes properties with `COMPUTED BY` indexes. A store on Firebird 5 that scans every query in the process (no property or unique indexes) was weighed and turned down; it waits for Firebird 6 (the user, 2026-12-17).

### error

Error reporting to outside trackers (leyyo/error-mono; the error classes stay in `@leyyo/core`). One driver per tracker, each waiting for an account (the user, 2026-12-16). GlitchTip and self-hosted Sentry take the Sentry protocol, and Datadog, New Relic, Axiom and Honeycomb read OTLP from `@leyyo/app-otel`; they need no driver.

- [error-1][acc] Add Rollbar `@leyyo/error-rollbar` (`rollbar`, the item API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-2][acc] Add Bugsnag (SmartBear Insight Hub) `@leyyo/error-bugsnag` (`@bugsnag/js`, the event API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-3][acc] Add Honeybadger `@leyyo/error-honeybadger` (`@honeybadger-io/js`, the notice API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.

- [error-5][acc] Add Raygun `@leyyo/error-raygun` (`raygun`, the crash reporting API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-6][acc] Add AppSignal `@leyyo/error-appsignal` (`@appsignal/nodejs`, its error reporting without its own instrumentation) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-8][acc] Add Azure Application Insights `@leyyo/error-azure` (exception telemetry through the Azure Monitor exporter or the ingestion API) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.
- [error-9][acc] Add Google Cloud Error Reporting `@leyyo/error-gcp` (`@google-cloud/error-reporting`, or a log entry of the reported-error form) as a driver of leyyo/error-mono (`ErrorReportTarget`, beside `@leyyo/error-sentry`), tried against a real account.

### file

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

- [grpc-9][acc] Add the gRPC port to the Kubernetes yaml and the gateway (the devops topic).
- [grpc-12][np] Fill `peer` of `GRPC_CALL` with Connect (its handler context does not give the
  client's address).

### Without a hook, nothing happens

- [common-2069][acc] "Without a hook, nothing happens" (rule `prd.11`), what is left (built
  2026-12-23: entity lifecycle events only for a reader, no recovery and no trash list, core's
  endpoint memory keeps nothing without a consumer and a late one reads the areas again through
  `registerSource`, registered by server, http, grpc, websocket, broker, queue, pubsub, mqtt):
  - Decided by the user on 2026-12-24: `configChanges.audit` left (`@leyyo/app-config`); the reference
    hook server of playbook-mono is a sample receiver now; the notifications inbox
    of `@leyyo/entity`, the config client, the i18n publisher, the error trackers, the analytics
    sinks and the scheduler's run history stay.
  - Doctor of the cli (built 2026-12-23/24: config files, presets and packages loaded through
    another package are read without running the project; a config-file value by section path is
    mapped through `configPath`, `keyCase`, `isConfigKey` and `configKey` of the manifest;
    manifests of older builds stay "not seen statically" until their next publish). Decided by proposal
    (2026-12-24): `CallerIpConfig`, `PropagationConfig` and `LogConfig` get no `path`: no section of
    a leyyo package has one, since the sections of a file are the application's own layout; the
    environment keys fill them.
  - Not run: the endpoint source of broker on AWS, Azure and Redpanda (broker-t569 runs there with
    their keys).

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

- [llm-15][acc] Run rerank, the embeddings and the chat of `@leyyo/llm-cohere`, `@leyyo/llm-voyage` and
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

- [nvl-75][per] Put the first minute on a function-shaped machine on the site (the user, 2026-11-27, through the vs-nestjs session: "yada ilk 1 dk, çünkü serverless'te önemli olan o"). Measured in nest-vs-leyyo-mono `workspaces/first-minute`: the developer machine (2026-12-10) and a container of one vCPU with 512 MB and 1024 MB (2026-12-11 on `@leyyo/core` 2.0.184, again 2026-12-24 on 2.0.277, 5851a0b; the tables are in the README of the topic). Left: the tables on the site (leyyo-site). Lambda's own init and snapshotting are not measured unless a real Lambda can run.
- [nvl-1012][per] Run the soak again (nest-vs-leyyo-mono `workspaces/soak`, 60 min at 250 requests a second, the Leyyo row; the NestJS rows of 2026-12-24, 02:00–05:00, stand) on `@leyyo/core` 2.0.282 and `@leyyo/server` 2.0.147, at 20:00 on 2026-12-24 (the user), for common-1892, common-1893 and server-532. The leyyo-refactor session holds its work from the START to the END. Then the RSS, `heapTotal`, p50 and p99 against NestJS go into the README of the topic and to leyyo-refactor.
- [nvl-1013][low] Take the import conditions of every `vitest.config.ts` of nest-vs-leyyo-mono from `vitestConditions.of(mode, sourceCondition)` of `@leyyo/test/vitest` (README of `@leyyo/test`, "vitestConditions.of"), not from a list of its own: the leftover of common-2070 (leyyo-refactor, 2026-12-24).
- [nvl-7][acc] Turn on the CI of the scenarios (the schedule and push triggers commented out in `.github/workflows/scenarios.yml`) once the leyyo packages are on a registry GitHub Actions can reach (the user, 2026-11-27: mid, the user's "hepsine mid yaz" through the vs-nestjs session, 2026-11-27, to be set later; from the NestJS comparison, `~/.claude/orgs/leyyo/notes/nestjs-advantages-2026-11-27.md` and `nestjs-complaints-2026-11-26.md`). (the user, 2026-12-02: acc, needs an npm publish)

#### Measured against NestJS (the user, 2026-12-24: in the scope of nvl)

The work is led by the comparison session; the code they change is in server-mono and core.

- [server-532][per] Find and cut the fixed cost per request: p50 of a later request 1.47–1.52 ms against 0.99–1.19 ms (first-minute), `GET /parts/top` 0.37–0.40 against 0.20–0.29 ms (slow-client), +137 µs per list route on the first call against +78/+50 (cold-start); cut so far (2026-12-10): the correlation header read the config section on every request (1.7 µs, now 0.1 µs) and `registry.decoratorsOf` rebuilt the effective decorators on every read (now kept until the registry changes, common-t1788); the output check of 100 000 DTOs of six fields (`cast` 360 → 171 ms, `transform` 165 → 94 ms, `serialize` 155 → 82 ms, a bench of core 2.0.171 bundled as published): the bundle's `keepNames` named a closure per field of every object cast (a `defineProperty` each), `extraModeOf` read the registry three times per object, `setOwn` used `defineProperty` for every field, `transform` copied fields it then dropped and looked for `@Secret` per object, `serialize` built a path text per value; the nine `asl.bind` per call became one `asl.capture` (server 2.0.84, about 6 µs and 3.7 KiB a call); left: re-measure, the closures named per call in `compile.ts` (12, `keepNames`), and the context set-up (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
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
  - 2026-12-23, server-mono's own share cut (benches `npm run bench` in server-mono, numbers in its
    `docs/design.md`; Apple M3 Max, Node.js 26.12, loaded machine): a GET of one record through
    the memory server 4.49 -> 3.68 µs built (-18 %), a list 5.80 -> 5.06, a POST 6.86 -> 5.88;
    over node:http the gain is inside the noise (22–23 µs busy CPU a request, `writev` and Node's
    HTTP most of it). server-mono is down to about 0.6 µs a request, no line of it above 0.4 %.
    What is left is `@leyyo/core` (45 % of a memory request): read the frame once per `asl.set` /
    `httpCall.setAll` (43 `getStore` a request, 24 from context writes), drop one of the two
    `als.run`, give `headerAliases.find` a fast path for lowercase names, take `performance.now`
    only when read, the correlation id's `randomUUID` (1.5 %), the header scans of
    `viaHeader.fromInbound` / `httpPrefer.fromInbound` in common-http (about 1 %). Not measured
    in the comparison repository.
  - 2026-12-23, core 2.0.276 (core's own bench `workspaces/core/bench/request.bench.ts`, source
    through Vitest, 3 stash pairs at load 3.5–4.8): a call 6.79 -> 5.57 µs (-18 %), 5.26 µs when
    the server reads through the new `after` of `invoke` (the server side is being built);
    `getStore` 38 -> 16 a call; a refused call 21.4 -> 4.56 µs (its `info` line is gone, the
    user's decision of 2026-12-23). Stopped under 2 %: `performance.now` (two a call, public
    fields), `randomUUID` (30 ns, kept for the id's guarantees). Left: `finish` reads the context
    twice, `scope.set(CALL_INSTANCES)` and `callHandler.set('name')` are separate reads; the rest
    is Node's (`als.run`, `performance.now`). Not measured through the server or the comparison
    repository: rerun the soak (nvl-66) on core 2.0.279 and server 2.0.145.
  - 2026-12-24: no single cut above 2 % of a read is left among those tried; the rest is spread over
    context, validation, output plan and metrics. Close it with the same soak.
- [server-533][per] Lower the cost of a route at start: start to first answer grows +654 µs per route as built and +434 µs bundled against +255/+124 µs (Express) and +301/+195 µs (Fastify), so the lead at 50 routes is gone at about 200; cut so far (2026-12-10, a profile of `main-200`): the router sorted every route again on each add (now a binary insert, server-t550) and the effective decorators were rebuilt on every read (`classesBy` at start; now kept, common-t1788); cut (2026-12-11, server 2.0.102, core 2.0.199; a vitest bench of 40 controllers and 200 routes, mount 68 → 45 ms): a route problem made a `DeveloperError` with its stack also for a route it did not close (every route without security), and `compileHandler` found the default view set by catching an error per handler; and the route warnings of a mount read one stack for their `where`, not one each (server 2.0.103, 45 → 31 ms); left: re-measure, then the input plans built per route (`compileHandler`, `parseInput`); RSS at first answer at 200 routes 9–11 % above Express (vs-nestjs, nvl measurements of 2026-12-10, core 2.0.168, server 2.0.78, server-node 2.0.23; the user, 2026-12-10: "geri kalanları da hot yap").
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
  - 2026-12-23, measured in server-mono (`start.bench.ts`, built): start to first answer 9.5 /
    18 / 41 ms at 10 / 100 / 500 routes, so 58–93 µs a route on a floor of about 9 ms, and about
    24 KB of heap a route. server-mono's share is about 15 µs a route (a path is now compiled
    once for its three routers; the gain is at the edge of noise). What is left is `@leyyo/core`:
    `fieldsOf` / `buildField` 8 µs, `compileHandler` 11.6 µs, `_checkConstraints` 3 µs and 17–30
    µs to decorate a route; and `ProviderSetup._callerPackage`, which reads an `Error` stack at
    every provider `create()`: 0.33 ms in a plain process, 17–30 ms at start under
    `--enable-source-maps` or tsx (replace it with `util.getCallSites()`).
  - 2026-12-23, core 2.0.276: decorating 100 handlers of 20 hosts 497 -> 341 µs (-31 %), with
    `compileHandler` 1198 -> 869 µs (-27 %); on the built core 8.4–8.8 -> 6.6–7.0 µs to decorate a
    route and 11.1–11.7 -> 8.4–9.6 µs to compile it (by hand, 1000 routes). The attach guard reads
    call sites (`util.getCallSites`), not an `Error` stack: a provider `create()` 142 -> 23–25 µs
    under `--enable-source-maps`, 26 -> 8 µs plain. What is left is flat in the profile (no
    function above 1.5 µs a route). Rerun the start comparison (nvl) on the new builds before
    closing this.
  - 2026-12-24, rerun on those builds (vs-nestjs, core 2.0.279, server 2.0.145, load 4–5): a route
    costs 397 / 212 µs of start (built / bundled) against 239 / 103 (Express) and 271 / 186
    (Fastify), was 654 / 434 at the beginning. Leyyo answers first at 200 routes too: 210 against 256
    ms built, 148 against 173 ms bundled (Express); by the per-route costs the lead ends at about 490
    routes built and 430 bundled. The answer time does not grow with the routes.
- [server-562][per] Find what the first minute adds (vs-nestjs list of 2026-12-10, nest-vs-leyyo-mono b4b470f, server 2.0.82): p99 at 60 s 4.00 against 2.95 ms (plain eager) and 4.15 against 3.21 (units, bundled); RSS grows 16–33 MB over the minute against 4–22; the first call of billing on the bundled eager row 3.1 ms median against 1.2.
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
  - 2026-12-23, measured in server-mono (`first-minute.bench.ts`, built, and a real 60 s over
    node:http at 10 requests a second, one run): the minute adds only the first calls (4.0 ms the
    first of the process, 0.76 ms a second route, 0.25 ms a third; 6.5 / 1.5 / 1.6 ms through
    node:http) and nothing periodic: the profile is 97.5 % idle, timers and the loop watch 0.14 %,
    RSS flat at 95–116 MB, heap 21–26 MB. Left, in `@leyyo/core`: the config section built at the
    first `@Injectable` read (about 5 ms at import) and the first `randomUUID` (0.5 ms). The p99
    and RSS growth of the list above were not reproduced here; rerun the comparison (nvl) on the
    new builds before closing this.
  - 2026-12-23, core: the config section at the first `@Injectable` is not a cost of its own (the
    first decoration plus `config.load()` take 5.5–5.8 ms in either order: the same first run);
    nothing cut.
  - 2026-12-24, measured again in the 1-vCPU container (vs-nestjs, core 2.0.277, server 2.0.143;
    512 MB and 1024 MB): the start-up ratios of 2026-12-11 hold (plain eager 18-21 %, lazy 29-56 %
    in favour of Leyyo, bundled equal). NestJS stays ahead at 512 MB: RSS at 60 s 4-5 % more on
    Leyyo on every row, p99 at 60 s of the eager plain row 1.24 against 1.05 ms (was 5.17-5.77
    against 4.12-4.57), "time answering at 30 s" from a bundle 7-8 % longer.
  - 2026-12-24, 1 vCPU / 512 MB again (vs-nestjs, core 2.0.279, server 2.0.145): p99 at 60 s level
    on every row but the plain eager one (1.24 against 1.08 ms), bundled level on all; RSS 3–7 % more,
    level on the bundled `@Lazy()` row only; the heap is equal (45.1 MB both). Left:
    the RSS outside the heap, and the p99 of the plain eager row.
  - 2026-12-24, the RSS outside the heap found (vs-nestjs, core 2.0.282, server 2.0.147, the eager
    plain row in the 1-vCPU / 512 MB container, 10 requests a second, a new connection each,
    bytes only): both sides hold about 125 MB from 1 s to 50 s, then RSS steps up once between 50
    and 55 s, Leyyo +12.5 to 14 MB, NestJS +7.5 to 8 MB; the heap grows 0.7 MB, code space 0.5 MB,
    `external` and V8's malloced memory not at all. With `--no-maglev` the step is gone (123.6 MB
    flat); without TurboFan (`--no-opt`) it stays, and `MALLOC_ARENA_MAX=1` makes it larger. So it
    is Maglev tiering up every per-request function at once after about 500 calls (50 s at 10 a
    second): 187 functions in that burst on Leyyo against 109 on NestJS (212 against 131 in
    51 to 54 s; 714 against 577 Maglev compilations in the whole run), and the compile memory stays
    with the process. The extra RSS is the number of distinct functions a request runs. Among the
    ones only Leyyo tiers up: the `AbortSignal` and `EventTarget` path of Node.js
    (`validateThisAbortSignal`, `isEventTarget`, `getEventsMap`, `validateEventListenerOptions`,
    `cloneEventListenerArray`, `Listener`), `serializeUUID` (`randomUUID`), `Socket._getpeername` /
    `remoteAddress`, and Leyyo's own `_handleCall`, `_answerRoute`, `_answer`, `AnswerControl`,
    `HandlerCall`, `_HandlerContext`, `CallInstances`, `_ContextValues`, `invoke`, `runInScope`,
    `resolveForward`, `fromInbound`, `toHeaders`, `writeReply`, `replyPayload`, `preflight`,
    `checkUploads`. Next: make no `AbortController` and attach no listener per call until the
    signal is read, read the peer address only when asked, and fold the small per-call steps
    together; measure the step again the same way (bytes, no START needed).
  - 2026-12-24, cut in core (common-t2121 to t2123): the handler context makes its
    `AbortController` and the `abort` listeners of its sources only when `ctx.signal` is first read
    or the call is aborted, and `callSignal` keeps the context and reads its signal on demand. A
    call of core's bench 5.56 -> 5.25 to 5.39 µs (two pairs, load 3.6 to 4.7); the step 12.6 / 14.0
    -> 11.5 / 12.3 MB (two runs each), about 15 fewer Maglev compilations. Left: the server's own
    `signalOf` (an `AbortController` and a `close` listener per request; `HttpRequest.signal` is
    copied by the spreads of the request in `@leyyo/server`, so it cannot be made lazy without
    them), and the rest of the per-request functions (server-532).
- [common-1892][per] Cut the short-lived garbage of a request (soak of 2026-12-11, nvl-66,
  `nest-vs-leyyo-mono` `workspaces/soak/results/soak-2026-12-11.json`, core 2.0.196 / server 2.0.101):
  heapUsed starts at 59 MiB under load and heapTotal settles near 200 MiB against about 60 MiB of
  NestJS; RSS grows 208 -> 304 MiB in the first 30 min, then +3.7 MiB/h. The heapUsed floor is flat
  (22 -> 24 MiB): no leak. A sampling profile of the shop (core 2.0.212) gives per request: a list
  of 20 about 53 KiB (core 2.0.213), a read 38, a write 54, a refused write 105, a missing route 28. A present scalar of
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
  - 2026-12-24, soak again (vs-nestjs, core 2.0.277, server 2.0.143, 60 min at 250 req/s a row, all
    900,000 answered on every row): RSS 131.6 -> 215.2 MiB (was 208.1 -> 306.9 on core 2.0.196),
    highest heapTotal 162.8 MiB (200.2), heap floor flat at 23.8-25.1 MiB: no leak. NestJS on
    Express 139 -> 152 MiB with a heapTotal of 62, on Fastify 146 -> 139 with 65. Left then: heapTotal, about 2.6 times NestJS's.
  - 2026-12-24, found and cut (core 2.0.279, server 2.0.145): process-long `WeakMap`s (the lazy stack
    and masked params of an error, the running handler, the mark of a JSON body) kept each refused
    call alive through the young collections. In a mixed load heapTotal 101 -> 67 MiB (NestJS on
    Express 60), GC 0.60 -> 0.31 ms per 1000 requests; a refused write 137 -> 67 MiB (61). Close it
    after one soak (nvl-66) on these builds; asked of vs-nestjs.
  - 2026-12-24, bytes counted by V8 (`total_allocated_bytes`), through the memory server: a read
    12.5 -> 11.6 KB, a list of ten 12.8 -> 11.9, a create 14.2 -> 13.3, the CPU unchanged (core 2.0.282). The
    values of a context are two flat lists up to 16 of them (a `Map` grew twice a call), a call
    without call-scoped instances makes no map for them (common-t2118, common-t2119).
  - 2026-12-24, the answer walked twice: one `null` in an optional field, as in every empty column of
    a database, sent the whole answer through the pipeline. The output plan answers it now, and an
    empty text (common-t2120): 20 rows with a `null` 46 -> 12 µs and 111 -> 5.7 KB. Still the
    pipeline's: a conversion, an unknown key, a missing field with a default, tuples and
    intersections. What is left of a request is flat; Node's own store copies its map in each
    `AsyncLocalStorage.run` (0.7 KB).
- [common-1893][per] Bring the latency of a plain request to NestJS's (same soak): p50 / p99 Leyyo
  1.1 / 3.3 ms, NestJS on Express 0.8 / 1.8 ms, on Fastify 0.6 / 1.3 ms. First suspect: the garbage
  of common-1892; profile the CPU of one request after it.
  - 2026-12-18: a read is level with NestJS on Express (p50 0.120 against 0.134 ms; Fastify 0.107),
    a list +3.5 µs CPU. The gap is in refused calls: a 404 takes 49.6 µs against 22.4; about 10 µs
    and 9.5 KiB of it is the `info` "handler finished" line of every refused call (log-66; the
    user decided on 2026-12-23: back to `debug`, core 2.0.276: a refused call 21.4 -> 4.56 µs in core's bench), the rest the stack capture, `paramTool.build` / `flatten`, `toErrorResult` and the
    masking of the error reply. Next: run the soak (nvl-66) again on the new builds.
  - 2026-12-24, the same soak: p99 2.0 / 1.8 ms (was 3.3 / 2.9) against 1.2 / 1.1 (NestJS on
    Express) and 1.0 (Fastify). Left then: about 0.8 ms of p99.
  - 2026-12-24, GC ruled out by a trace: 3 of the 756 slowest requests overlapped a collection
    (NestJS 27 of 680), and the p99 without them is the same; the client's timer sends 2-3 requests
    together and the later ones queue, for every framework. Left: the CPU of refused calls (refused
    write 66 us against 49, missing route 33 against 22, unknown id 40 against 30); close it after
    the soak on core 2.0.279, or keep only that.
  - 2026-12-24, the refused calls: each field that did not fit captured a stack of core's own walk,
    3 µs apiece, beside the frames of its `ValidationError`. Such items capture none now
    (`@ErrorDef({ hasFrames: false })`, common-t2117; `RouteNotFoundError` too): a refused write with
    three wrong fields 45 -> 35 µs through the memory server, a missing route 8.0 -> about 5.7. What is
    left of a refused call is flat in the profile, but for the one capture of an error a handler
    throws (3.4 µs), which stays: it says where.

#### NestJS ahead in the comparisons (the user, 2026-12-24)

From the vs-nestjs list of 2026-12-24: every case where NestJS is ahead, on a feature Leyyo supports, that is not one of the deliberate trade-offs (`/trade-offs/` of the site) and not by design (trash, restore and history are attached by the product). R:n is a Scoreboard line of nest-vs-leyyo-mono's root README; W:topic:n is a line of `workspaces/<topic>/README.md`. Cases already covered by server-532, server-533, server-562, common-1892, common-1893 and nvl-1012 are not repeated.

- [nvl-1014][per] cycles: When the generated `types.json` is missing, the build passes and the app starts, then answers 500 to every request; only a dev machine gets a warning (R:104). NestJS fails at the start. Fail the start instead.
  - 2026-12-24, decided (the user left it to the session's proposal): outside `development` and
    `test` an application with `@Injectable` classes and no `types.json` fails its start with
    `leyyo.core.di.records.missing` (a build without `leyyo gen` is a broken build); on a developer
    machine it stays a warning.
  - 2026-12-24, done in `@leyyo/core` 2.0.292 (common-t2134), as proposed above after an
    objection of the session that works the todo (2.0.289 had only written an error line):
    outside `development` and `test` the start fails with `leyyo.core.di.records.missing`. An edge
    bundle has the records too (`BundledAssetSource` of `leyyo-build assets`), so no platform is
    left out. Allowed with `DI_RECORDS_MISSING_REASON` (`prd.12`), logged once; a test runner's
    process (`NODE_ENV=test`) is exempt, also when a test loads `production`. Left: the applications
    of leyyo/nest-vs-leyyo-mono build without `leyyo gen` (52 of 58) and are measured with
    `NODE_ENV=production`, so their builds get `leyyo gen` when their lock moves past core 2.0.291;
    measure nvl-t101 then.
- [nvl-1015][per] mistakes: A decorator on the wrong target stops only at import, with its source line since core 2.0.202. NestJS reports it at compile time (TS1238, file and line) (R:109). Type standard decorators by their context so tsc refuses them.
  - 2026-12-24, decided by the user: type the standard decorators by their context, so tsc refuses
    a decorator on a wrong target.
  - 2026-12-24, done in `@leyyo/core` 2.0.290 (common-t2135 to common-t2137): `def.decorate()` is
    `UniversalDecorator<K>` of the definition's targets, so tsc refuses the core's decorators, the
    validators and the pipes on a wrong target (TS1238, TS1240, TS1241). Five repositories had to
    follow (wrappers typed as a plain `UniversalDecorator`, validators of a class without their
    targets, tests of a wrong target): leyyo/rule-mono (`@leyyo/rule-validator` 2.0.30, and its
    `commands/rule-types.cjs` reads only the first type argument), leyyo/file-mono
    (`@leyyo/file-upload` 0.1.7), leyyo/entity-mono (`@leyyo/entity` 2.0.145), leyyo/cqrs-mono
    (`@leyyo/cqrs` 2.0.19), leyyo/doc-mono (`@leyyo/doc` 2.0.54); every other repository compiled
    against it unchanged (checked against the declarations before the publish).
  - 2026-12-24, the sweep is done: every definition with an explicit option type names its
    targets in security, orm, graphql, util, sql, server, payment, http, entity, doc, sms,
    widecolumn, websocket, vector, timeseries, search, scanner, llm, legacy, graphdb, email, grpc,
    app, columnar and bucket (each published, its lock on core 2.0.292 or later); the
    `RecordCollection.define<...>` calls of record, caller, webhook, lock and broker define no
    decorator.
  - Left: the context `onDecorate` gets is still the wide `DecoratorContext` with a K given, so a
    `context.kind === 'method'` check stays (app-mono's local events); narrow it by K in the
    registry. Measure nvl-t109 again after the soak.
- [nvl-1016][per] mistakes: Five mistakes at once: Leyyo reports one per start and runs at the 4th start; NestJS reports 3 in the first start and runs at the 3rd (R:115-116). Collect every start error and report them in one run.
  - 2026-12-24, cut in `@leyyo/core` 2.0.287 (common-t2132): a start whose config fails names
    every `@Inject` accessor without a provider too, so the sample's starts go 1, 3, 1 -> 1, 4: it
    runs at the third start with all five reported, as NestJS runs at its third with four. Left:
    the conflict of a decorator is still thrown at the import (its source line comes with it),
    so it is a start of its own; measure nvl-t123 and nvl-t124 again after the soak.
- [nvl-1017][per] input: A field added later without a rule is open (200); CASL refuses a new `creditCents` until it is allowed (403) (R:118). Offer deny by default for fields without a rule.
  - 2026-12-24, decided (the session's proposal): the default stays open; a class or the
    application may turn its fields without a rule to deny (`@FieldAccess({ default: 'deny' })`, a
    setting of the field access). Deny for every class by default would refuse the fields of every
    DTO that has no rules at all.
  - 2026-12-24, done in `@leyyo/security` 2.0.52 (security-t292 to security-t294):
    `@FieldAccess({ default: 'deny' })` on a class and `SECURITY_FIELD_ACCESS_DEFAULT=deny` for the
    application (a class says `{ default: 'open' }` to stay open). Under deny only a `Can*` rule or
    a `@Facet` opens a field; a key stays open. Left: a nvl scenario that measures it against CASL
    (R:118) once the nest-vs lock moves.
- [nvl-1018][per] input: 100,000 keys on the default limits: Leyyo answers 422 after 67.5 ms and blocks the event loop meanwhile (1 MiB limit); NestJS answers 413 in 2.0 ms (100 KB limit) (R:123). Fix the default limit and the cost of a wide body.
  - 2026-12-24, cut in `@leyyo/server` 2.0.148 (server-t718 to t721, leyyo/server-mono
    `docs/design.md`): a route tells the most root keys of a JSON body before it surely refuses it
    (`INPUT_MAX_KEYS` and its fields of other sources), and `readBody` scans a body over 64 bytes a
    key for its distinct root keys and gives the input a stand-in of `limit + 1` keys instead of
    parsing it: the request of 100,000 keys 24.3 ms -> 1.9 to 2.2 ms (median of 25, load 26). Left:
    measure nvl-t221 again once the lock of nest-vs-leyyo-mono moves past the soak of 2026-12-24
    20:00, and arrays past `INPUT_MAX_ITEMS` inside a field are still parsed first.
- [nvl-1019][per] rules: Rules cost 79 lines in 2 files, 29–33 per entity; NestJS 70 lines in 1 file, 26–30 (R:131). At start Leyyo logs a count of the routes; NestJS logs one line per route (R:133). `@leyyo/doc-openapi` writes no `id` parameter and no body for a `PATCH` whose input is a type expression (R:135). The community row is `@dataui/crud` 5.3.4 (R:2676).
- [nvl-1020][per] contract: The contract takes 13 files and 147 lines; nestia takes 6 files and 105 (R:137). A renamed answer field gives a 502 that keeps the field only in the log; nestia's 500 names it to the caller (R:141). The sample needs a disable of `no-unsafe-class-instance-assignment` (R:142).
- [nvl-1021][per] decorators: The team's own decorators take 38 lines against 21 (R:148). The messages of a conflict or a repeat name the method without its class (R:150).
- [nvl-1022][per] types: typia/nestia need fewer lines and no generated file (R:2693-2694). Cut the lines; the generated file itself is the `build-step` trade-off.
- [nvl-1023][per] secrets: A plain row that is no DTO writes `taxNo` in clear until `LOG_PII_KEYS` names it; nestjs-pino `redact` masks it (R:2697). The sample takes 209 and 178 lines against 148 and 134 (R:174).
- [nvl-1024][per] tenancy: MikroORM refuses `tenant: string | undefined` at compile time; Leyyo decides only at run time, with a 403 (R:2710). Give the tenant key a compile-time check.
- [nvl-1025][per] api-docs: A fix per class costs +3 −1 lines against +2 −1 (R:191). Bodies are written in place, where NestJS gives a named schema. Two classes left alike answer 500, where NestJS serves the document (R:192). A broker is needed at the start (R:193). The clash message names `"Address.Response"`, which is in no source, and names no route or file (R:2713).
- [nvl-1026][per] live: Texts that change while running need a text server, a client, a webhook route and a secret; nestjs-i18n needs one option, `watch: true` (R:197). An unfilled placeholder renders raw (`{{orderNo}}`); nestjs-i18n renders it empty. The sample takes 289 lines against 182 (R:198).
- [nvl-1027][per] conflict: The default 409 sends the constraint, the table, the columns and the connection name to the caller; NestJS's 500 sends nothing (R:203). An unhandled conflict writes no line at the default level; NestJS writes an ERROR line (R:205). The sample takes 125 lines against 106 and 99 (R:206).
  - 2026-12-24, the first part cut: `@ErrorDef({ internalParams })` of core 2.0.285 (common-t2124,
    common-t2125) keeps a class's params in `params` and the log and out of every answer, and
    `@leyyo/sql` 2.0.56 names `connection`, `driver`, `database`, `constraint`, `table` and
    `fields` (sql-t475, sql-t476): the default 409 is `{ op }` with "SQL database rejected the
    statement: the key is taken (insert)". The 21 sibling repos whose errors name `{{connection}}`
    follow the same way. Left: measure nvl-t302 again after the lock moves (it stays on core 2.0.282
    until the soak of 2026-12-24 20:00 is done) and update the conflict README; the missing line at
    the default level follows the user's decision of 2026-12-23 (a refused call writes nothing at
    `info`) and is not changed; the line count is the ORM's.
- [nvl-1028][per] rate-limit: On GraphQL no rate-limit header is sent, only `retryAfterSeconds` inside the error; the throttler sends `X-RateLimit-*` and `Retry-After` (R:208, R:2728).
  - 2026-12-24, done in `@leyyo/caller-limit` 2.0.27 and `@leyyo/graphql-http` 2.0.34
    (caller-t432, graphql-t261): the error of a refused call carries `Retry-After`, `RateLimit` and
    `RateLimit-Policy`, and GraphQL over HTTP sends the headers of the first error with its status.
    The names are the IETF draft's, not `X-RateLimit-*`. Left: measure nvl-t323 again after the
    soak, then drop the item.
- [nvl-1029][per] crud: The sample takes 198 lines against 131, and 232 against 191 with the document and the client (R:222). The generated routes answer 500 until they are written and given access, and the generator writes `PUT` where NestJS writes `PATCH` with `PartialType` (R:223). A forgotten field decorator answers 500 but stores the record, and from then on the list fails (R:227). A rename with a stale client gives 502 on every read (R:228).
- [nvl-1030][per] sdk: The SDK takes 14 files and 171 lines, against 10 and 147 (a shared library) or 7 and 120 (nestia) (R:234). A renamed field gives a 502 with the field only in the log; nestia's 500 names it (R:235). The language between two Leyyo services needs `SERVER_IS_BAGGAGE_TRUSTED`.
- [nvl-1031][per] list: A refused field answers `Bad Request` with params; NestJS names the allowed fields (R:247). The document requires `limit` and `offset`, takes any text as a filter name, and shows an example the route refuses (R:248). Errors mix 422 and 400; NestJS answers 400 always (R:249). The filter runs on an array, where nestjs-paginate filters in the database from one config (R:250).
  - 2026-12-24, cut in `@leyyo/common-http` 2.0.88 and 2.0.89 (common-t2128, t2129, doc-t253): a
    refused filter is one `ValidationError` (422) with an item per refusal at its path of the body
    (`$.where[0].name`), a refused name, operator or direction names the allowed ones
    (`ChoiceMismatchError`), values say what the operator takes; `limit` and `offset` carry their
    defaults into the document, so it marks them optional. leyyo/playbook-mono follows (422).
    Left: the names, operators and directions of a route's filter as enums in its document (and
    the example it then gives), the filter of `httpListFilter` in a database (the repository of
    leyyo/entity-mono already filters there; the comparison could add that row), and measuring
    nvl-t388 to nvl-t400 again once the lock of nest-vs-leyyo-mono moves past the soak.
- [nvl-1032][per] roles: `@HasRole('admn')` starts and refuses everyone, with no log line; NestJS's enum makes it a compile error (R:255). `getAllAndOverride` lets a method replace its class's role, while Leyyo only adds rules. NestJS warns at the start about a job it cannot register (R:2761).
  - 2026-12-24, decided by the user and done in `@leyyo/security` 2.0.51 (security-t290, t291): the
    role and group names are declared in `SecurityNames` (declaration merging) and a misspelt one
    does not compile. Left: a method that replaces the role of its class (`getAllAndOverride`),
    the warning about a job that cannot be registered, measuring nvl-t411 after the soak.
- [nvl-1033][per] texts: A text that is no error has no fallback and answers `Content-Language: de`, against English, unless `@leyyo/i18n-locale` is added (R:273). There are no plurals (R:274). The sample takes 16 files and 220 lines against 8 and 145 (R:275). A missing text or key is silent; NestJS writes a WARN line (R:277). Text keys are not typed and give no compile error (R:278).
  - 2026-12-24, cut in `@leyyo/common-i18n` 2.0.60 (common-t2133): an error told in another
    language than the call's is warned about once per text and language, as `texts.show` does. An
    error whose text is in no file stays quiet on purpose: the message of its class is its text,
    where NestJS answers the raw key. Left: the fallback of a text that is no error, plurals, the
    lines of the sample, typed keys.
- [nvl-1034][per] config: `.env` is left to a Node.js flag, and the message names ".env" although the file is not read (R:284). `config.get` is refused at import (R:286). The sample takes 27 lines against 15 and 18, and 150 against 93–142 (R:288). Joi's messages are plainer: "is required" against "Expected leyyo.core.PlainText at $.supplierUrl, got undefined" (R:2770). An empty value takes the default silently, where Joi refuses it (R:2771).
  - 2026-12-24, decided by the user: an empty value takes the default, as now. Left: the plainer
    messages and the `.env` wording.
- [nvl-1035][per] options: A NestJS app passes code values to `forRoot` (a function, an object of another package); Leyyo needs a provider through `attach` (W:options/suite:80).
- [nvl-1036][per] testing: A test token takes 8 lines against 3 (R:298). There is no documented way to test a role without a token; NestJS has `overrideGuard` (R:299). The runner config takes 25 lines against 7 (R:300). A missing or a fourth dependency runs the real one, where the NestJS test fails loudly and names the class (R:2777-2778).
  - 2026-12-24, decided (the session's proposal): a test container that fails loudly and names the
    class for a dependency the test did not give, opt-in (`strict`), so the tests that rely on the
    real classes keep running. Built in `@leyyo/core` 2.0.293 (`new Container({ classes, strict })`,
    `testTool.lifecycle(classes, { strict: true })`, common-t2138 to t2140).
  - 2026-12-24, the other three built (the session's proposal, as decided above):
    - the token: `jwtTesting.token({ roles: ['manager'] })` of `@leyyo/security-jwt/testing` 2.0.27
      signs with the attached provider's secret, first issuer and audience and `typ`, one line
      (security-t295, security-t296);
    - a role without a token: a provider whose `isStandIn()` answers `true`, attached by the test
      first, takes the place of the one the application attaches (`@leyyo/core` 2.0.294,
      common-t2141, common-t2142); `TestSecurityProvider` with `isStandIn: true` of
      `@leyyo/security/testing` 2.0.54 is the `overrideGuard` counterpart (security-t297,
      security-t298);
    - the runner config: `export default leyyoVitest.config()` of `@leyyo/test/vitest-config`
      2.0.46 (test-t182, test-t183); `leyyo new` writes it (`@leyyo/cli` 2.0.170).
  - Left: after the soak, when the nest-vs lock moves, rewrite the leyyo side of
    leyyo/nest-vs-leyyo-mono `workspaces/testing` with the four (strict, the token, a stand-in
    velo-t38 counterpart, the config), rerun nvl-t462, nvl-t464, nvl-t467, nvl-t468, nvl-t470 and
    nvl-t473, and update its README.
- [nvl-1037][per] trace: A 503 tells the caller `Service unavailable`; NestJS passes the application's message (R:314). nestjs-pino logs the method, URL, query, headers and address on every line (R:2789). The sample takes 198 lines against 161 (R:317).
- [nvl-1038][per] first-endpoint: The generated `GET /bikes` answers 500 until 2 lines are written (R:323). The built route needs `@Public()` and its import (R:324). `npm install` is a step of its own (R:326).
- [nvl-1039][per] ide: The references of a nested DTO find 3 of 5 (R:337). Renaming it is not followed and the start is refused; since cli-ts of 2026-12-24 the editor underlines it (R:340). Renaming a path parameter gives a warning and the route answers 500 (R:341). `import type` is not underlined (R:343). A wrong target is caught in the editor only for `@Inject`, against 5 of 6 (R:345).
- [nvl-1040][per] abort: A call that must outlive its caller needs a signal of its own; NestJS needs nothing (R:350).
- [nvl-1041][per] idempotency: There is no `storeIf` option for a failure after the side effect (R:361).
- [nvl-1042][per] nightly-job: When the pod dies, the night is lost by default; at-least-once is opt-in (R:375). The `repeating-jobs` trade-off promises a takeover. `waitForCompletion` is one option in NestJS, against a run on a run.
- [nvl-1043][per] signup-email: On the default language the mail carries the keys (R:387). A refused address gives the error class name, where NestJS gives the SMTP text (R:389, R:2821). A killed worker needs `QUEUE_PGBOSS_HEARTBEAT_SECONDS`, else it waits 15 min, against a 30 s lease (R:391). The outbox table at the start: the first sign-up answers 500 in 17 of 48 starts (R:392). It needs an outbox, pg-boss and a third table, against one store (R:396). Copies carry two `Message-ID`s and there is no text part (R:397).
  - 2026-12-24, cut in `@leyyo/queue-pgboss` 2.0.55 (queue-t154, queue-t163): a running job beats
    every 30 seconds by default (`QUEUE_PGBOSS_HEARTBEAT_SECONDS`, `0` turns it off), so a killed
    worker's job is taken again within about half a minute, as NestJS's 30 s lease, not after
    16 min 45 s. 2026-12-24, measured again: the first sign-up on an empty database answered 201
    in 48 of 48 starts (fixed since `@leyyo/outbox` 2.0.6, finding 11). Left: the mail on the
    default language, the class name of a refused address (deliberate: the SMTP text is internal),
    the three tables, the two `Message-ID`s and the text part.
- [nvl-1044][per] soft-delete: The start takes 67 lines against 25 (R:410). The community row takes 194 lines against 81 (R:412). Trash, restore and the deleted list are by design (hooks); the foreign key and the typed columns are the `document-entities` trade-off.
- [nvl-1045][per] history: The entry is there when the relay passes, where NestJS writes it inside the transaction (R:420). The past state holds only the `@InHistory` fields, against the whole row (R:421). There is no package on PostgreSQL alone (R:422). The history store itself is attached by the product (hooks).
- [nvl-1046][per] migration: There is no migration generator (R:435), no command for drift and pending migrations (R:436), no revert, only forward (R:437). The failing statement is not printed (R:438). There is no setting for TypeORM's all-or-nothing (R:2840).
- [nvl-1047][per] db-down: Readiness on the defaults answers 200 `DEGRADED`, against 503 (R:448). With a wrong setup Leyyo listens before it has connected (R:453). The last waits are 8–16 s, against every 3 s (R:458). The wait takes only a number of tries, with no delay setting (R:459).
  - 2026-12-24, cut in `@leyyo/core` 2.0.286 (common-t2130, t2131): the waits between the start
    tries stop at `CONNECTIONS_START_MAX_WAIT_MS` (4000 by default, a wait 2 to 4 s) and
    `CONNECTIONS_START_TRIES` is 9: 13.5 to 27 s in all, and a database that comes up late is
    found within 4 s, against the 8 to 16 s of the last wait before. Left: readiness on the
    defaults (200 `DEGRADED`), listening before connected with a wrong setup, and measuring
    nvl-t458 and nvl-t459 again once the lock of nest-vs-leyyo-mono moves past the soak.
- [nvl-1048][per] lost-update: Above 6 writers at once that name no revision, some get 409 by timing; TypeORM accepts them all (R:471). Express adds a weak `ETag` to every JSON answer by default (R:2853). TypeORM writes a partial `UPDATE`.
- [nvl-1049][per] context: A timeout planned by the call has no caller (R:477). The language stops at service A unless `SERVER_IS_BAGGAGE_TRUSTED` and `PROPAGATION_TRUSTED_KINDS` are set (R:478). Saying why the scheduler may keep runs in memory takes four lines (R:2855).
- [nvl-1050][per] metrics: Made-up requests are counted in one series per method and status; NestJS counts none (R:489). The built-in metric names are fixed, where NestJS uses the team's own (R:2859-2860).
- [nvl-1051][per] logs: The access line is off by default, so there is no status field and no line for a 201 or a 422 (R:494). Causes are one JSON text, not nested keyword fields (R:496).
  - 2026-12-24, decided (the session's proposal): the access line is on in `development` and `test`
    and stays off elsewhere by default, where a platform's proxy or gateway already logs requests.
  - 2026-12-24, done in `@leyyo/server` 2.0.151 (server-t725), narrower than the proposal above: on
    in `development` only; `test` stays off, since Vitest sets `NODE_ENV=test` and the logs of every
    repository's tests would change. Left: the causes as nested fields.
- [nvl-1052][per] upload: Text declared as `image/png` is taken unless `@leyyo/file-probe` is imported; make that the default or document it (R:510). Below 1000 parts there are no count limits (R:511). NestJS keeps the connection of a client slower than 5 s (R:2865).
  - 2026-12-24, decided (the session's proposal): the start warns when an upload route declares
    media types and `@leyyo/file-probe` is not loaded; the probe itself stays an import.
  - 2026-12-24: the warning was there already: a route whose upload fields have `types` is warned
    of at mount without `@leyyo/file-probe` (`leyyo.http.upload.content.unchecked`, server-t552).
    Left: the count limits below 1000 parts, the slow client.
- [nvl-1053][per] lazy-curve: Twenty first calls on the eager rows take 61 ms against 38 (R:521-528). On the eager row, the first payouts run takes 1.8 ms against 0.0 and the first daily report 4.5 against 3.7. The worker's first runs take 15.1 against 12.3, 26.5 against 24.4 and 26.1 against 24.5 ms. RSS after a day on units is 166 MB against 150, and after a week on the worker rows 258 MB against 240 and 242.
- [nvl-1054][per] cold-start: Bundling gains only 28–53 ms, against 56–79 (R:540). `dist/` is 2.0 MB against 0.5 (R:541). A resource takes 150 lines against 94, and 200 routes 6,089 against 3,928 (R:535). A missing banner fails at the first request; NestJS fails at its start (R:2869). The cost per route, the RSS and the heap are server-533.
- [nvl-1055][per] first-minute: A bundle without `keepNames` answers 500 on every area of the lazy rows, with a message that does not name the cause (R:553). The sample takes 659, 660 and 722 lines against 514 and 614 (R:554). The first call of an area on the eager row takes 8.5–12.1 ms against 1.6–3.0, and on one vCPU 4.5–17.1 against 1.2–3.9 (R:557, R:570); `SERVER_SHOULD_WARM_UP=true` makes it equal, but it is off by default. From a bundle, the first call on the lazy rows takes 17.1 ms against 14.0 (R:560), and answering at 1 s on bundled `@Lazy()` 227 ms against 217 (R:561). Bundling makes `@Lazy()` wake 32–44 ms later (R:562, R:571). The RSS and the p99 are server-562.
  - 2026-12-24, decided (the session's proposal): `SERVER_SHOULD_WARM_UP` is on by default outside
    `development` and `test`, off on a developer machine, where a fast start matters more.
  - 2026-12-24, done in `@leyyo/server` 2.0.150 (server-t724). Left: the bundle without
    `keepNames` and its message, the lines, measuring the first calls again after the soak.
- [nvl-1056][per] large-upload: A chunk costs 574–643 ms of CPU against 325–386. 500 MB and 1000 MB take 2.6 s and 5.4 s against 474 and 923 ms, CPU 4.8 s and 10.0 s against 0.9 and 1.9, peak RSS 433 and 488 MiB against 334 and 370. `@leyyo/server` holds a chunk whole (R:589).
- [nvl-1057][per] watch-loop: A type error is served with no word, and after a syntax error nothing answers until the next save (R:599-603). An edit takes 7, 15 and 3 lines against 4, 10 and 2. From save to the first answer takes 920–938 ms against 537–588, of which `leyyo gen` is 351–477 ms.
- [nvl-1058][per] hung-downstream: The sample takes 199 lines in 13 files against 126 in 9 (R:607). A refused call writes an error line with a stack, 2093 bytes a call, where NestJS writes nothing. With a time limit, the highest memory is 234.2 MiB against 186.8, and 148–150 against 127–130 before the load (R:607-610).
- [nvl-1059][per] slow-client: An idle connection is kept 72 s against 5 (R:619). The socket timeout is set by hand on `native`, where NestJS has `connectionTimeout`. Six catalogs at once take 234 ms against 169 and 140. An unread answer holds 16.2 MB of RSS against 12.7 on Express (R:619-623, R:642). The small request is server-532.
  - 2026-12-24, the session's own reading: the idle 72 s is a deliberate trade-off, not a gap
    (leyyo/server-mono server-536, `keepAliveTimeoutMs`: longer than the 60 s idle timeout of
    the load balancers in front, so they never reuse a connection the server is closing; 5 s is
    one option away). Left as per: the socket timeout as an option, six catalogs at once, the
    RSS of an unread answer and the small request.
- [nvl-1060][per] sse: With no pausing and nothing written, 49.3 MiB is held and the connection is cut after 5.1 s, against 3.4 MiB after 0.4 s, unless `source: 'push'` is used (R:644). The head of the answer is written with the first event, or after 15 s, where NestJS writes it at once. A reader that leaves needs `ctx.signal`. A reader that reads nothing is dropped after 5.1 s against 0.4 (R:644-650).
- [nvl-1061][per] soak: The sample takes 183 lines in 11 files against 148 in 8 (R:658). `@leyyo/caller-ip` holds about 104 MiB of geo data. The RSS, the heap and the latency are nvl-1012, common-1892 and common-1893.
- [nvl-1062][per] build-cost: A wrong target passes the build, and a misspelt name is found only at the start (R:669-679). The sample is 174 lines with 7,198 kB of output, against 96 lines and 1,563 kB. A cold build takes 2.02 s and 5.26 s, against 1.02 s and 2.09 s with tsc and 0.56 s and 0.94 s with SWC. The type check at 200 areas takes 1.45 s against 1.02. Peak memory is 445 MB against 388 and 274, and 625 MB against 518 and 320 at 200 areas. The compiler alone at 200 areas takes 2.08 s against 1.55 (W:build-cost:425).
- [nvl-1063][per] footprint: `node_modules` with the dev tooling is 164.5 MB against 140.3, from the template's tooling (W:footprint:57-80).
- [nvl-1064][per] Work the cases where both sides are equal, to get Leyyo ahead, once the NestJS-ahead items above are done (the user, 2026-12-24). Only parity that comes from NestJS's own engineering counts; parity that Node.js itself sets gets no work. These are the vs-nestjs list of 2026-12-24, Scoreboard rows of nest-vs-leyyo-mono's root README (R):
  - validation 73, 78; others 92, 93; cycles 103, 105, 107; mistakes 108, 110, 111, 112; input 120; rules 130, 132, 134, 136; decorators 149, 152; types 160–163, 168–171; secrets 178; tenancy 185, 186; live 200; conflict 204; rate-limit 209–215; list 246; roles 256, 257; texts 279, 280; config 289–296; testing 304–310; trace 315; first-endpoint 325, 327, 329.
  - abort 351; idempotency 359, 367–372; nightly-job 378, 380; signup-email 388, 390, 393 (the mail's latency 7–44 against 6–13 ms), 394, 395, 400–408; soft-delete 411, 417–419; history 424, 425; migration 439–442; db-down 449–451, 460–464; lost-update 466–470, 472; context 479, 480; metrics 488; logs 495, 497–500; upload 505–509.
  - lazy 517 (first `/reports` 32.3 against 27.9 ms); lazy-curve 526, 531, 534; cold-start 552; first-minute 556, 579–581; large-upload 590, 592, 597, 598; hung-downstream 611–614; slow-client 635, 638, 639; sse 653 (7.3 against 5.6 and 6.5 MiB), 656; soak 661–663.
  - Open on both sides (a lead to take): others 90; input 117, 119; contract/sdk 139, 140, 243–245; decorators 153; secrets 173; tenancy 184; api-docs 190; live 199; roles 258; texts 276; config 287; trace 316; ide 348; history 426–429; lost-update 465; context 481; watch-loop 605, 606; build-cost 673.

#### From the audit's NestJS comparison (report 05 of 2026-12-24, checked against the code at 23:50; the user, 2026-12-24: all of them)

- [nvl-1065][per] Finish the lock move of nest-vs-leyyo-mono to the latest Leyyo packages (core 2.0.295, uncommitted in nest-vs since 2026-12-25: `leyyo gen` in 50 app builds, the topics fixed): 8 tests wait for three fixes of another session that are not published yet, common-t2207 (an app's `types.json` filed under its package name, `leyyo.core.di.records.missing` in production: cold-start nvl-t842, t845, t848..t850, nightly-job nvl-t585, t586), common-t2211 (a class mistake hides the `StartCheckError`: config nvl-t446) and doc-t257 (`Partial<X>` bodies empty in the OpenAPI document: rules nvl-t134, t137 assert the empty schema and change with it); move the lock again, run the check alone, commit. Then measure again, alone and by the protocol (nvl-1068), the timing rows whose NestJS side was measured on 12.6.3 (cold-start, first-minute, lazy, soak, build-cost, watch-loop, ...) and the official rows marked "to measure alone".
- [nvl-1066][per] Rows of the audit's list (report 05 §6.3) still to check and rewrite in nest-vs: options A19 (`forRootAsync` in two feature modules), list-first-written and list-or-groups, trace-json-params, hung-downstream's two setups (a hand-wrapped retry of a POST, the breaker outside the retry), crud's client rows, history-package-start and history-delete-entry; and a "NestJS, Standard Schema (zod)" row for types (needs zod in `workspaces/types/nest`). Done 2026-12-25: abort, logs, websocket, live, soak, roles, validation A7, context, types, upload, graphql, ide, testing.
- [nvl-1069][mid] A script that makes or checks the Scoreboard: the Margin computed, the date and core version of each figure, a column for "documented" against "best package", duplicate marks found, rows for webhook, duplicate and options.
- [nvl-1070][mid] Hand leyyo-site the rewrite of its "NestJS: none" claims (45; by the report 12 hold, 10 have an official package, 23 are partial) and of 5 cards, and the 35 large NestJS-ahead rows to show. Also the Margin rule of nvl-1067: a gap one documented option closes is at most `clear`, the row naming the option (the Scoreboard and its Margin list are leyyo-site's).
- [nvl-1072][per] Test Leyyo's known weak cases in the scenarios too, or write their scope down: a hung or half-open connection, two pods with one idempotency store, the nightly job at SIGTERM, a list of an entity.
- [nvl-1073][per] Give "AI first hour" a NestJS arm (the model recorded, ≥ 5 runs, failed runs kept, a hidden acceptance test), and write the 9 places the agent got stuck as todo items.
- [nvl-1076][low] A missing timeout and a wrong `@Remote` setup fail at every call instead of at the start (leyyo/http-mono).
- [nvl-1077][low] The drain of a stop is cut at about 9 s (server-mono-base-9 of the audit); check it against `LIFECYCLE_STOP_TIMEOUT_MS`.
- [nvl-1078][low] `Last-Event-ID` is not read by the server-sent events, while the site claims it (#44): build it or correct the site.
- [nvl-1079][low] Check the docs of the soft delete against `retentionMs` (5 minutes, leyyo/entity-mono `trash.settings.ts`); the audit names a "30 days" text that was not found at 23:50.
- [nvl-1080][low] Correct `nestjs-comparison.md` (§20 "Nest has none", §24, §8, the summaries) and split "Where NestJS is ahead or equal" into ahead, equal and fixed.
- [nvl-1081][low] `interface X extends PageQuery` drops `limit` and `offset` without a word (the audit's agent run, report 01 §10). Cause (2026-12-25): `leyyo gen` reads only the manifests of the packages in the project's package.json (`dependencyManifests`, leyyo/cli-mono `workspaces/manifest/src/deps.ts`); `@leyyo/http` comes in through `@leyyo/common-http` and is not in the template's package.json, so `PageQuery` is "another package's type; left out" with a WARN (`_fqnOf` of `fill.ts`), gen passes and the record has no `limit`/`offset`. Make a parent type that cannot be read a problem (gen fails), and an import from a package that is not a dependency a problem with the fix "add it to dependencies"; or list `@leyyo/http` in the template. Waits for the uncommitted work in cli-mono `workspaces/manifest` of another session.
- [nvl-1082][low] `@leyyo/file-chunked` 0.2.33 with `file-chunked-files` 0.1.11 (file-236) keeps the bytes under a part in memory for up to 1 s before writing them: a SIGKILL in the middle of a chunk loses them and the client sends up to a part again (nest-vs large-upload nvl-t984, NestJS with tus is ahead again). Decide whether the second is worth it, or write the gathered bytes before a part is full when the process is asked to stop.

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

#### The base (2026-11-21)

#### Later phases (2026-11-21)

- [payment-14][acc] Marketplaces on PayPal, what is left after 2026-12-24 (splits: Stripe, Adyen,
  PayPal with one seller, Craftgate, iyzico; release and hold: Stripe with several sellers,
  Craftgate, iyzico; all against fakes only). Both need an account of an approved PayPal partner:
  - Several sellers in one payment: PayPal may capture only some of them (HTTP 207,
    `PARTIALLY_COMPLETED`), and the payment must not read as `succeeded` then; no `PaymentStatus` says
    it yet. Until then several sellers are refused (`splits`).
  - Delayed disbursement and its release: the guide shows no fields of the release's answer.
  - Decided by proposal (2026-12-24): a refund or a partial capture without `splits` follows the
    provider's own rule instead of being refused: on Stripe the platform pays the whole refund, on
    Adyen a partial capture is booked to the platform, on iyzico a partial refund comes out of the
    first seller's item.
- [payment-15][acc] Disputes, what is left after 2026-12-23 (read and answer: Stripe, Checkout.com, Square,
  Braintree, PayPal, Razorpay, Amazon Pay; events: Adyen, Paddle, Mercado Pago; all against fakes
  only). Each point needs an account or a provider's change:
  - Mollie: its Disputes API and the `chargeback.*` / `dispute.*` events once they leave the private
    beta (on request today).
  - Mercado Pago: `get-dispute` once an account shows what `coverage_applied` and
    `documentation_status` are while a chargeback is open and after it is decided (its guide and its
    reference disagree); answering is files only.
  - Adyen: accept and defend through its Disputes API (another host, documents under a defense
    reason code, no read of a dispute; its live address is not in its docs).
  - Amazon Pay: check on a sandbox account that an accept takes `resolution: BuyerWon` and a text of
    the evidence type `Other`, and whether the `ObjectId` of a `CHARGEBACK` notification is the
    dispute's id (then add the dispute event).
  - iyzico, PayTR: no dispute API or notification in their docs. Craftgate: its docs need a login.
    WeChat Pay: consumer complaints are no disputes; nothing to build.

- [payment-16][acc] Saved customers and methods, what is left after 2026-12-23 (built: Stripe, Square,
  Braintree, PayPal methods, Mollie customers, Checkout.com, Adyen methods under the merchant's own
  shopper id, Mercado Pago customers and cards; all against fakes only):
  - iyzico: listing and deleting stored cards and paying with `cardUserKey` / `cardToken`, once
    iyzico documents saving a card through its Checkout Form (on request today; its card storage
    call takes the card number, design decision 4).
  - Craftgate: nothing while its card API takes the card number (decision 4).
  - Adyen: read the `recurring.token.created` webhook in `verify`, so a card stored with a payment
    (`storePaymentMethod`) is known without `native`.
  - Checkout.com: the fields of a merchant-initiated payment (`payment_type`, `merchant_initiated`,
    `previous_payment_id`) for a saved instrument.
  - To check on accounts: Checkout.com's `customer_email_already_exists`; the error answers of
    Adyen's `/storedPaymentMethods`; Mercado Pago's `DELETE /v1/customers/{id}` (in its SDK, not in
    its reference) and the body of its customers errors (code 101).

#### Drivers (2026-11-21)

- [payment-17][acc] `@leyyo/payment-adyen`: allow a manual capture on hosted sessions once Adyen's docs
  confirm it (refused now).
- [payment-18][acc] `@leyyo/payment-checkoutcom`: check its error codes `payment_not_found` and
  `idempotency_key_reused` on an account (the digits of each currency and the refund's reason are
  built, 2026-12-18).
- [payment-21][acc] `@leyyo/payment-mollie`: drop the classic webhook path once Mollie opens next-gen
  events of payments to every account (`lines` built 2026-12-18).
  - Note 2026-12-19: Mollie's page lists the `payment.*` events as supported on all accounts but still
    recommends classic webhooks for payments; look at a live Dashboard before dropping the path.

- [payment-23][acc] `@leyyo/payment-razorpay`: Orders with a `client` action for `checkout.js`, and its S2S
  payment APIs if they open without Razorpay's approval; check three-decimal currencies (KWD, BHD,
  OMR) on a test account. (the user, 2026-12-02: acc, needs a Razorpay test account)
- [payment-24][acc] `@leyyo/payment-mercadopago`: its newer Orders API (`/v1/orders`: `create` with
  `transactions.payments`, Checkout Pro as an order with `checkout_url`, `capture`, `cancel`,
  `refund`, the `order` webhook, `errors[{ code, message }]`), as a second API of the driver beside
  the Payments API, which Mercado Pago calls legacy but keeps running. Its docs disagree in places
  (what `reimbursed` means, `canceled` or `canceled_transaction`), so the status table needs a test
  account. (The identification type of `nationalId` is built, 2026-12-23: the option
  `identificationType`.)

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

#### With the modules of later areas, at the end of the leyyo work (user, 2026-11-20)

#### From the notes (user, 2026-11-17)

### protect

#### Keys

- [protect-115][acc] Run the remaining KMS drivers of protect-mono against real services (Vault is
  done on `ly-vault`, 2026-12-23, and it showed a defect the fakes hid): `@leyyo/protect-aws` on
  LocalStack KMS (encryption context, wrong context refused, key by ARN) once `ly-localstack`
  starts again: it stops with "License activation failed" and needs `LOCALSTACK_AUTH_TOKEN` in
  `test-containers/.env` of leyyo/docker-compose, then a recreate (`kms` is in its `SERVICES`
  since 2026-12-23); `@leyyo/protect-gcp` and `@leyyo/protect-azure` on accounts.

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

#### Validators on zod

#### Formats on the validator library

#### Format types (user, 2026-11-15)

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

#### Security review (common-221, part 2, 2026-12-02)

- [server-452][acc] Prove the peer of the GCP provider once on a deployed function: `_peerOf` takes the right-most `X-Forwarded-For` entry (`workspaces/gcp/src/functions.ts` near 136), which Google's front end appends and a client cannot forge (from Google's docs, not checked live; send a forged header and compare). Write in `gcp/README.md` that the Functions Framework run outside Google (a local run, GKE, a VM) has a fully client-chosen `X-Forwarded-For` and no setting to read the socket, so `peer` is forgeable there; add such a setting, or refuse to start outside Cloud Functions and Cloud Run without one. (the user, 2026-12-02: acc, needs a GCP account)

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

- [site-33][acc] Record the runs against real servers, what is left (`vitestKit.useRealRun` of
  `@leyyo/test` is in about 420 gated suites of 38 repos since 2026-12-23; it writes
  `docs/real-runs.json` when `LEYYO_REAL_RUNS=1`):
  - Recording runs are done in 35 repos against the catalog's containers (2026-12-23); the suites
    that need LocalStack, a Service Bus emulator, Temporal or an account are unrun.
  - entity-mono's base tests are recorded on all ten stores (2026-12-24).
  - Targets still loose: images on `latest` carry no version (the catalog pins none); Mercado
    Pago's test cannot tell a test user's token from a real one.

### sms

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

- [sms-290][acc] Read the delivery reports of Mutlucell, Mobildev and Yandex with `reportsOf` once each has a
  posted report: Mutlucell and Mobildev document only a report query, Yandex Cloud Notification Service
  only logs to Cloud Logging (checked 2026-12-20; every other driver reads its reports).
- [sms-15][acc] Let `@leyyo/sms-mutlucell` send to numbers outside Turkey once Mutlucell documents
  their form.
- [sms-16][acc] Send Plivo's bulk `dst` (up to 1,000 numbers, `<`-joined) in one call once Plivo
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

- [sms-19][acc] Move `@leyyo/sms-mobildev` to Mobildev's JSON API (`/v1/transactional/send`, an API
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

### widecolumn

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

#### Moved from phase 1 (user, 2026-12-24)

- [cli-419][low] Add the first release codemod to the `codemods` registry of `@leyyo/cli`
  (`workspaces/base/src/local/codemods.ts`) with the first breaking release: `leyyo update` runs the
  codemods whose release its raises cross (built 2026-12-19, cli 2.0.148, `--no-codemods` skips);
  the registry holds only `formats`, without a release.
- [cli-25][low] Try the editor support in a real VS Code and IntelliJ on a project prepared with
  `leyyo editor`: the completions, warnings and fixes of `@leyyo/cli-ts` and the area entries,
  the ESLint rules, the JSON schemas and the tasks / run configurations (only tested through a
  tsserver started in a test so far); `typescript.tsserver.nodePath` when the editor's Node is
  older than 26.
- [cli-16][low] Type reflection, step E, what is left: the JSDoc tags in the catalog (after common-59
  builds it).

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
- [entity-648][low] Finish the edge side of the stores and the relay (entity-mono's own loops and
  the relay of `@leyyo/outbox` are done: the stored-encryption job of `EntityWorker` runs at ticks under `isolateBackgroundWorkHost`
  and resumes by keyset, 2026-12-23):
  - Not run: the tick-only relay of `@leyyo/outbox` on a real edge runtime (on PostgreSQL and MySQL it
    ran 2026-12-24, outbox-t122). On an isolate a write is sent at the next tick, the user's
    decision of 2026-12-23; a memory outbox there runs by its reason, `prd.12`.
  - Moved from phase 1 (the user, 2026-12-24): waits for the edge provider, as common-218. Until
    then `request` stays refused at the start (`leyyo.record.store.unsupported-scope`). Decide then: which `@leyyo/record-<database>` drivers run `connectionScope: 'request'`
    (`PooledRecordStore.connectionScopes`, with common-218), and whether `RecordStoreHost` of
    `@leyyo/record` opens a request-scoped store per request or only the driver's connection does.
  - Decided by proposal (2026-12-24): the stored-encryption job keeps no resume place in a store; an
    isolate that ends starts over, records already
    encrypted are read again but not written, and a big table is run
    once from a Node process.
  - Not run on a real edge runtime: the resume of `encryptStored` and `reindex`
    (`BulkOptions.progress`); both resumed on real stores 2026-12-24 (entity-t1101, entity-t1103).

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

### payment

#### Moved from phase 1 (user, 2026-12-24)

- [payment-6][low] Add drivers for the other providers of `workspaces.md` as they are asked for: the global
  ones (Worldpay, Authorize.Net, 2Checkout / Verifone, CyberSource, Airwallex, Payoneer,
  FastSpring, Lemon Squeezy, Skrill, NETELLER), the Turkish ones (Sipay, Param, Moka, Hepsipay),
  North America, Europe (Klarna, Mangopay, Viva Wallet, Nexi, Worldline, Trustly, ...), Asia Pacific (Cashfree,
  Paytm, PhonePe, Xendit, ...), Latin America (PagSeguro, dLocal, EBANX, ...) and the Middle East and
  Africa (PayTabs, Tap, Paymob, Flutterwave, Paystack, ...); each checked against decisions 4 and 11
  first.
- [payment-12][low] Subscriptions and billing, what is left: the billing services Chargebee, Recurly,
  Zuora, Maxio, Lago, Orb and Polar as they are asked for, like the providers of payment-6.
  - The live tests payment-t530 to payment-t532 wait for sandboxes: `BILLING_STRIPE_SECRET_KEY`;
    `BILLING_PADDLE_API_KEY` with `BILLING_PADDLE_TEST_PRICE_ID`; `BILLING_MOLLIE_API_KEY` with
    `BILLING_MOLLIE_TEST_CUSTOMER_ID` (a customer with a mandate). Mollie does not explain its status
    `suspended`; it is mapped to `unpaid`.

### playbook

- [playbook-10][low] Document and refactor the example applications of leyyo/playbook-mono (user,
  2026-11-20: all of it in this phase). (Was common-136.)

### rule

#### Moved from phase 1 (user, 2026-12-24)

- [rule-5][low] Add the texts in other languages.
  - Decided (the user, 2026-12-23): English first; other languages wait. Nothing to build until a language is named.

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

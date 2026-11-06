# Roadmap

The work left across the leyyo repositories, by phase. Each item names the repository that owns
it; the details live in that repository's own `docs/todo.md` where it has one. What is done is in
`docs/STATUS.md`.

## Phase 2

### db-manager

- leyyo/entity-mono: PostgreSQL (`jsonb`), MongoDB and ClickHouse drivers (its `docs/todo.md`,
  "Phase 2"); trash purge, date parts and exchange amounts were built on 2026-11-06.
- leyyo/sql-mono later phases: MySQL, MSSQL and Oracle drivers, transactions, streams, batches
  (its `docs/todo.md`).

### cron

#### scheduler

- Cron transport: handlers run on a schedule, in a `cron` context; their host classes are
  `scheduler`s (`defineHost({ context: 'cron', stereotype: 'scheduler' })`).
- Event transport: handlers of broker messages, in an `event` context; their host classes are
  `listener`s (with leyyo/broker-mono).

### infra

- Logs of the call fields (leyyo rule ctx.9): the log schema maps the transports' call sets by
  default, and the developer's `mapContext` adds only their own fields; `@leyyo/log-ecs` gets
  fields for them (`http.route`, `messaging.destination.name`, `rpc.method`...) in its template.

- OpenTelemetry: traces and metrics, the correlation id and the context fields carried into spans.
- Health endpoints for Kubernetes: liveness, startup and readiness probes, the checks of the
  dependencies, the metrics endpoint (`@leyyo/app-infra` of leyyo/app-mono, rule `inf`).

### websocket

- WebSocket transport: the `ws` area and its providers, handlers in a `ws` context, sharing the
  port of the `http-server` provider.

### cli

- `leyyo list errors | enums | literals | decorators | controllers | remotes | config | providers`
  on the stereotypes: tables, JSON or Markdown.
- `leyyo new` and `leyyo generate` (27 kinds, file names and suffixes from the stereotypes).
- `leyyo info`, `leyyo update`, `leyyo doctor`.
- `@leyyo/build`: the ts-morph manifest the listings read, and `leyyo-build check`.

## Phase 3

### graphql

- Done in leyyo/graphql-mono (`@leyyo/graphql`, `@leyyo/graphql-http` 4.1.14): resolvers in a
  `graphql` context, the schema, the `/graphql` endpoint. Validators and pipes give no `graphql`
  named properties: the schema builder reads their `json-schema` parts (decided 2026-11-06, its
  `docs/design.md`, "Rules and documents"). What is left is in its `docs/todo.md`.

### iam-manager

- `@leyyo/caller-auth` in leyyo/caller-mono: authentication and the JWT middleware.
- The security middleware of leyyo/core written again with it: `@Authenticate`, `@ApiKey`,
  `@CheckIssuer`, `@CheckAudience`, `@RequireScope`, `@LoadPermissions`, the permission, role and
  group checks, `@Public`.
- Their stereotypes, an idea to settle then: `check:security` and `enricher:security`, a `policy`
  kind for `@Policy` classes, an `access` kind for the field access decorators.

### test

- A test kit for applications: a test context, providers swapped, handlers called without a
  server, ready assertions for errors and responses.

## Phase 4

### http next providers

- leyyo/http-mono: undici, got, ky, superagent and node-fetch providers; `propagate` context
  fields through `propagation` of the core (together with leyyo/server-mono; leyyo/broker-mono
  and leyyo/pubsub-mono carry them already); streams; retries (its `docs/todo.md`).

### server next

Decided on 2026-11-06 (where each goes):

- Compression of answers (gzip, Brotli, zstd by `Accept-Encoding`, a size threshold and the
  media types from config): built into leyyo/server-mono's `@leyyo/server`, next to CORS and the
  security headers; mostly for services exposed directly and the function platforms.
- Server-Sent Events: a streamed route (`text/event-stream`, `Last-Event-ID`) marked in the
  contract of leyyo/common-mono's `@leyyo/common-http`, served by `@leyyo/server`, read by the
  remote of leyyo/http-mono.
- Rate limiting: `@leyyo/caller-limit`, a new workspace of leyyo/caller-mono: a `check`
  middleware (`@RateLimit({ points, windowMs, by })`, by IP, user, client or API key) for every
  context (http, ws, graphql, grpc); counters in Redis of leyyo/cache-mono (`cas.1.3`: losing
  them only restarts the window), in memory for tests and a single pod.
- API versioning by media type (user, 2026-11-06): `application/json; version=2` in
  `Content-Type` (the body) and `Accept` (the answer); the answer names its version in its
  `Content-Type`; no version means 1, so old clients never break. A route declares its version in
  the contract of `@leyyo/common-http` (`@Version(2)`); `@leyyo/server` picks the route by it (an
  unknown version is 406 for `Accept`, 415 for `Content-Type`); the remote of leyyo/http-mono
  sends it; the OpenAPI document shows each version. Topics keep `dataVersion` (`nam.9.2`).

### cqrs and event sourcing

- CQRS: commands and queries with their handlers, apart from each other (user, 2026-11-06).
- Event sourcing: the state of a record built from its stored events, with snapshots.

## Phase 5

### iam-server

- `@leyyo/common-i18n`: texts changed over the air, a text server.
- Language mapping: an unsupported language to a supported one (`pt` → `es`, `az` → `tr`), a
  locale to its language, the default language (leyyo/entity-mono `docs/design.md`, 5.4).

### config/secret and kubernetes

- The settings server is the config server (decided on 2026-11-06): one remote source for config
  and settings. The `k8s` rule already mounts the settings (`k8s.8`).

## Phase 6 (last)

Documentation and adoption, after the platform itself (user, 2026-11-06):

- Detailed examples: an example service built on every part (the former "starter").
- A playbook: how to build, run and operate a Leyyo service, decision by decision.
- The corporate website of Leyyo.
- Tutorials and a getting-started guide.

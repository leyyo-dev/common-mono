# Roadmap

The work left across the leyyo repositories, by phase. Each item names the repository that owns
it; the details live in that repository's own `docs/todo.md` where it has one. What is done is in
`docs/STATUS.md`.

## Phase 2

### db-manager

- [1][low] Add transactions, streams and batches to leyyo/sql-mono (its `docs/todo.md`).

### infra

- [2][low] Log the call fields (leyyo rule ctx.9): the log schema maps the transports' call sets
  by default, and the developer's `mapContext` adds only their own fields; `@leyyo/log-ecs` gets
  fields for them (`http.route`, `messaging.destination.name`, `rpc.method`...) in its template.
- [3][hot] Add OpenTelemetry: traces and metrics, the correlation id and the context fields
  carried into spans.

### cli

- [4][low] Write `leyyo migrate nest` (user, 2026-11-08): a ts-morph codemod from NestJS to
  Leyyo, a report first (`--dry-run`); after the refactor, grown while the NestJS projects move to
  impala-rd (its `docs/todo.md`).

### developer errors that guide (user, 2026-11-08)

- [5][mid] Make every developer error tell the developer what to do, not only what went wrong.
  Each one has four parts:
  1. What happened: one sentence with the application's own class and method names.
  2. Where: file and line, both ends when there are two (where the FQN was read and where it is
     set).
  3. Why: the rule in one sentence.
  4. How to fix it: a snippet to copy, or the choices.

  ```text
  OrderController.get returned a value that doesn't match its @Output(OrderDto).
    total: expected number, got string ("12.50")
  The handler's return value is cast to OrderDto; fields not in OrderDto are dropped.
  Fix: return a number in `total`, or change the field's type in OrderDto.
  ```

  - The message stays the kebab-case key (the leyyo error rule); the text goes into params
    (`hint`, `fix`). The `text` log format of a developer machine prints them readably, and
    `.TODO.md` gets them too; the JSON log of a server keeps them as plain fields.
  - First the errors a newcomer meets: `leyyo.core.handler.invalid-output`,
    `leyyo.core.fqn.read-before-set`, `leyyo.core.unit.cycle`, `entry-missing`, `lifecycle-busy`,
    a setup never attached, a middleware without its callback, a middleware of another context,
    the config load errors (keys and sources, never values), the DI factory cycles.
  - After the refactor, while the APIs stand still.

### setups without a required attach (user, 2026-11-08)

- [6][low] Publish leyyo/cli-mono with the setups without a required `.attach()` (its change is
  committed and pushed; the README examples start with `configure(...)` or `named(name)` since
  2026-11-09).

## Phase 3

### iam-manager

- [7][mid] Write `@leyyo/caller-auth` in leyyo/caller-mono: authentication and the JWT middleware.
- [8][mid] Write the security middleware of leyyo/core again with it: `@Authenticate`, `@ApiKey`,
  `@CheckIssuer`, `@CheckAudience`, `@RequireScope`, `@LoadPermissions`, the permission, role and
  group checks, `@Public`.
  - Their stereotypes, an idea to settle then: `check:security` and `enricher:security`, a
    `policy` kind for `@Policy` classes, an `access` kind for the field access decorators.

## Phase 4

### http next providers

- [9][low] Add to leyyo/http-mono: undici, got, ky, superagent and node-fetch providers;
  `propagate` context fields through `propagation` of the core (together with leyyo/server-mono;
  leyyo/broker-mono and leyyo/pubsub-mono carry them already); streams; retries (its
  `docs/todo.md`).

### server next

Decided on 2026-11-06 (where each goes):

- [10][low] Add compression of answers (gzip, Brotli, zstd by `Accept-Encoding`, a size threshold
  and the media types from config): built into leyyo/server-mono's `@leyyo/server`, next to CORS
  and the security headers; mostly for services exposed directly and the function platforms.
- [11][low] Add Server-Sent Events: a streamed route (`text/event-stream`, `Last-Event-ID`) marked
  in the contract of leyyo/common-mono's `@leyyo/common-http`, served by `@leyyo/server`, read by
  the remote of leyyo/http-mono.
- [12][mid] Add rate limiting: `@leyyo/caller-limit`, a new workspace of leyyo/caller-mono: a
  `check` middleware (`@RateLimit({ points, windowMs, by })`, by IP, user, client or API key) for
  every context (http, ws, graphql, grpc); counters in Redis of leyyo/cache-mono (`cas.1.3`:
  losing them only restarts the window), in memory for tests and a single pod.
- [13][low] Add API versioning by media type (user, 2026-11-06): `application/json; version=2` in
  `Content-Type` (the body) and `Accept` (the answer); the answer names its version in its
  `Content-Type`; no version means 1, so old clients never break. A route declares its version in
  the contract of `@leyyo/common-http` (`@Version(2)`); `@leyyo/server` picks the route by it (an
  unknown version is 406 for `Accept`, 415 for `Content-Type`); the remote of leyyo/http-mono
  sends it; the OpenAPI document shows each version. Topics keep `dataVersion` (`nam.9.2`).

### cqrs and event sourcing

- [14][low] Add CQRS: commands and queries with their handlers, apart from each other (user,
  2026-11-06).
- [15][nth] Add event sourcing: the state of a record built from its stored events, with
  snapshots.

## Phase 5

### iam-server

- [16][mid] Add to `@leyyo/common-i18n`: texts changed over the air, a text server.
- [17][mid] Let the i18n service tell the services when texts change (user, 2026-11-08; leyyo
  rule `nam.3`, which has the table). Each message names its model in `fqn`:
  - `{enum FQN}.i18n-enum-changed` ("enum" is an enum or a literal), `{ fqn, keys? }`: holders of
    the pairs clear those values' pairs, all of the enum's without `keys` (leyyo/entity-mono);
  - `{project FQN}.i18n-errors-changed`, `{ fqn, names? }` (the project's FQN, the class names of
    the errors): services clear those error texts from core's `errorTexts`, all of the project's
    without `names`;
  - `{entity FQN}.i18n-meta-changed`, `{ fqn }`: the texts that describe the entity (its name,
    the labels and descriptions of its properties, the names of its actions) are cleared;
  - `{entity FQN}.i18n-resource-changed`, `{ fqn, id, ...fields }` (rarely used): the only one
    with texts, each changed text field of the record in every language,
    `{ fqn, id: '42', name: { tr: '...', en: '...' } }`; the owner takes them into the record,
    holders of its pairs clear that record's pair.
  - Consuming each is a setting of the project, `false` by default, like
    `RelationSettings.pairEvents` of leyyo/entity-mono for `{entity}.pair-changed`.
  - Nothing produces or consumes them yet.
- [18][mid] Add language mapping: an unsupported language to a supported one (`pt` → `es`,
  `az` → `tr`), a locale to its language, the default language (leyyo/entity-mono
  `docs/design.md`, 5.4).

### config/secret and kubernetes

- [19][mid] Build the settings server as the config server (decided on 2026-11-06): one remote
  source for config and settings. The `k8s` rule already mounts the settings (`k8s.8`).

## Phase 6 (last)

Documentation and adoption, after the platform itself (user, 2026-11-06):

- [20][low] Write detailed examples: an example service built on every part (the former
  "starter").
- [21][low] Write a playbook: how to build, run and operate a Leyyo service, decision by decision.
- [22][low] Build the corporate website of Leyyo.
- [23][low] Write tutorials and a getting-started guide.

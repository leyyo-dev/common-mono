# Roadmap

The work left across the leyyo repositories, by phase. Each item names the repository that owns
it; the details live in that repository's own `docs/todo.md` where it has one. What is done is in
`docs/STATUS.md`.

## Phase 2

### db-manager

- [1][low] Add transactions, streams and batches to leyyo/sql-mono (its `docs/todo.md`).

### cli

- [4][low] Write `leyyo migrate nest` (user, 2026-11-08): a ts-morph codemod from NestJS to
  Leyyo, a report first (`--dry-run`); after the refactor, grown while the NestJS projects move to
  impala-rd (its `docs/todo.md`).

### rules

- [24][mid] Go over the leyyo rules that take a gateway for granted (the user, 2026-11-10: Leyyo
  has no gateway): `inf.1.5` (no HTTP request metrics, the gateway collects them), `inf.2.6` (the
  gateway has no context path), `inf.2.9` (`/infra` never through the public gateway), `k8s.5.1`
  (no Ingress, an api-gateway is in front), `log.1.3` (no request logger, the gateway writes the
  access logs). Without a gateway a service has no request metrics and no access log from
  anywhere: decide what Leyyo gives itself and what is left to whatever stands in front.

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

- [9][low] Add streams (upload and download) and retries outside `@Remote` to leyyo/http-mono
  (its `docs/todo.md`).

### server next

Decided on 2026-11-06 (where each goes):

- [11][low] Add Server-Sent Events: a streamed route (`text/event-stream`, `Last-Event-ID`) marked
  in the contract of leyyo/common-mono's `@leyyo/common-http`, served by `@leyyo/server`, read by
  the remote of leyyo/http-mono.
- [12][low] Run `@RateLimit` of `@leyyo/caller-limit` (done for HTTP on 2026-11-09) in the ws,
  graphql and grpc contexts too.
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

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

### errors

## Phase 3

### iam-manager

- [8][mid] Write the security middleware again in `@leyyo/security` of leyyo/security-mono (moved
  out of leyyo/core on 2026-11-11, the core keeps the caller's values and the `permissionCheck` /
  `fieldGuard` hooks): `@Authenticate` (with the schemes of `authSchemes`), `@CheckIssuer`, `@CheckAudience`,
  `@RequireScope`, `@LoadPermissions`, the permission, role and group checks, `@Public`.
  - Their stereotypes, an idea to settle then: `check:security` and `enricher:security`, a
    `policy` kind for `@Policy` classes, an `access` kind for the field access decorators.
  - Permission names `<scope>:<action>` (the user, 2026-11-10): `glo:` for every service, a
    project group's name for the services of that group (`gateway` for `gateway-service` and
    `gateway-manager`), an entity for one entity. In code `this:<action>` stands for the group of
    the service, so the code stays the same in every service of the group, while IAM and the
    token always hold the full name (`gateway:set-immutable`). Not `self:`, which usually means
    the caller's own data. Where a service takes its group from is open (postponed by the user,
    2026-11-10): the monorepo's project name was proposed, written into the manifest by the
    build, since a running image has no monorepo. Not every team uses a monorepo (the user), so
    the group must also be given another way (package.json, config), the monorepo only a
    default. The first user:
    entity-mono todo [17].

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

### templates

Asked by the user on 2026-11-10 (the controllers answer JSON, text and files today, no rendered
page):

### cqrs and event sourcing

- [14][low] Add CQRS: commands and queries with their handlers, apart from each other (user,
  2026-11-06).
- [15][nth] Add event sourcing: the state of a record built from its stored events, with
  snapshots.

## Phase 5

The settings and config server is leyyo/app-mono's todo [4].

## Phase 6 (last)

Documentation and adoption, after the platform itself (user, 2026-11-06):

- [20][low] Write detailed examples: an example service built on every part (the former
  "starter").
- [21][low] Write a playbook: how to build, run and operate a Leyyo service, decision by decision.
- [22][low] Build the corporate website of Leyyo.
- [23][low] Write tutorials and a getting-started guide.

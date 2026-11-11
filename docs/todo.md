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

- [28][low] Add size recommendations for the code of a service (the user, 2026-11-10), warned,
  never failed:
  - at most 10 endpoints in a controller; beyond that, a child controller;
  - at most 10 public methods in a service; beyond that, split it into smaller classes, each with
    its own named logger, so a level set from the hub (`com.acme.invoice.InvoiceService: debug`)
    opens only what is needed;
  - the same for the other building blocks where it fits (listeners, producers, remotes).
  - First `DeveloperWarning` in `@leyyo/core`: the parts of `DeveloperError` (a key as its
    message, `where`, the `hint` and `fix` params) without extending `Error` and never thrown;
    logged once per key and place as `warn`, printed as the same block on a developer machine.
    Like Node's `process.emitWarning`, Angular's dev-mode `NG0xxx` warnings, React's and Vue's.
  - Then the checks: at startup (the registry knows the endpoints and the methods) and in
    `leyyo doctor` of leyyo/cli-mono; a justified exception is marked with `claude-ignore`.

### errors

- [25][mid] Answer the errors of a `@Render` route with an HTML page (the user, 2026-11-10),
  after `@Render` of todo [27]. The error filters, the status text and the RFC 9457 filter are
  in `@leyyo/server` 4.1.46 (HTTP only, decided by the user, 2026-11-11); what is left:
  - A plain page of Leyyo with the fields of `ErrorResponse` (the name, the message, the
    correlation, the time), every value escaped, written by `@leyyo/server` itself, so it needs
    no engine of leyyo/template-mono ([26]); the error template of [27] replaces it.
  - Only on a `@Render` route (decided by the user, 2026-11-10); every other error is JSON,
    whatever `Accept` says, also a route that is not found.

### hub

- [32][low] Answer a `@Render` route that is off for maintenance with an HTML body (the user,
  2026-11-10): 503 with the page the command brings, or the application's maintenance template;
  after todo [27].
- [33][low] Widen `/infra/info` of leyyo/app-mono (the user, 2026-11-10; no package inventory on
  the hub): always the package name and version; optional, by a default Leyyo sets and the
  developer may override, the dependencies, as package.json names them or as the lock file
  resolved them.
- [34][low] Add optional connections and show them in the readiness report (the user,
  2026-11-10):
  - Every connection is required by default, caches too (clearer); the developer says
    `.optional()` where the connection is defined, on purpose:
    `CacheRedis.configure({ ... }).optional()`. There is no `.required()`. The probes read it;
    the developer writes nothing into them or into the Kubernetes yaml.
  - A required connection that cannot open stops the start, as today (`/infra/startup` stays
    503). An optional one does not (today a down Redis keeps the pod from coming up: the hosts
    open their connections with `Promise.all` at bootstrap): a warning, then new tries in the
    background; its operations fail with the area's unavailable error meanwhile, which a
    repository already answers from the store.
  - Logged on a change of state only, never per operation: once when it goes down (or cannot
    open), once when it is back. While it is known to be down its operations fail at once, without
    waiting for a network timeout. Today a repository of leyyo/entity-mono warns on every cache
    call while the cache is down (`_cacheCall` in `repo.ts`); it changes the same way.
  - `/infra/ready` shows `required: true | false` for each connection, and what uses it, found
    without the developer's work (the store of an entity's `Repo`, the broker of a `@Listener`,
    the queue of an `@OnJob`). The checks stay non-critical: a shared dependency that is down
    must not take every pod out of the service at once; the monitoring reads `required`.
    Turning the required ones into `critical` is a setting, off by default.

## Phase 3

### iam-manager

- [7][mid] Finish the authentication of leyyo/security-mono (the JWT check moved there from
  `@leyyo/caller-auth` on 2026-11-11 as `@leyyo/security-jwt`): the schemes of [38].
- [8][mid] Write the security middleware again in `@leyyo/security` of leyyo/security-mono (moved
  out of leyyo/core on 2026-11-11, the core keeps the caller's values and the `permissionCheck` /
  `fieldGuard` hooks): `@Authenticate`, `@ApiKey`, `@CheckIssuer`, `@CheckAudience`,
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
- [35][mid] Make the permission check pluggable (the user, 2026-11-11): `@HasPermission` and
  `@DenyPermission` ask a registered evaluator instead of comparing strings, so a permission can
  be a verb on an entity with conditions (gates) of the grant that gave it. Add `@Resource(name)`
  on a class, so its methods name only the verb (`@HasPermission('confirm')`). The string
  comparison stays the default evaluator.
  - Packages read the permissions of the asl only through
    `permissionCheck.has(action, resource, { fallback })`, never with `includes`; the naming
    (`<scope>:<action>`, `glo:`) lives in the default evaluator. With no hook and no security
    provider it answers silently `fallback`, `true` by default (entity-mono todo [19] passes
    `false`).
- [36][mid] Add a field resolver to field access (the user, 2026-11-11): `@Facet(name)` marks a
  field whose view / set / update / clear is decided by a registered resolver (by data, not by
  code), closed when no resolver allows it. The `Can*` / `Deny*` rules stay as they are.
- [37][mid] Add the claim decorators (the user, 2026-11-11): `@AllowClaim(name, ...values)`,
  `@DenyClaim(name, ...values)`, `@RequireClaim(name)`, `@SkipClaim(name)` and
  `@CheckClaim(name, predicate)` on `AUTH_CLAIMS` (not tied to JWT).
  - Strict equality, no coercion; an array claim matches when one element matches; dotted names
    for nested claims; a missing claim fails.
  - Values OR inside one decorator, decorators AND; class and method stack like the other rules.
  - One error class each (`ClaimRequiredError`, `ClaimDeniedError`) with the claim name in its
    params, never the value.
- [38][mid] Add the token checks with [7] (the user, 2026-11-11): `@AllowOwnAudience`,
  `@AllowClient` (`azp`), `@AllowM2m` / `@DenyM2m`, `@DenyDelegation` (`act`, with `may_act`),
  `@RequireAcr`, `@RequireAmr`, `@MaxAuthAge` (`auth_time`), `@RequireBoundToken` (`cnf`: mTLS or
  DPoP), `@RequireAuthorizationDetails` (RAR), and a `Skip*` for each family.
  - Always on, no decorator: `exp`, `nbf`, `iat` with clock skew; an `alg` allow list, never
    `none`; keys only from the JWKS by `kid`, never from `jku`, `x5u` or `x5c`; `typ: at+jwt`;
    unknown `crit` fails.
  - Hooks for `sid` (revoked sessions) and `jti` (replay, single use).
  - Conflicting combinations fail at start (an M2M route with an `acr` check, a route that skips
    authentication and keeps a check).
- [39][mid] Add gates (the user, 2026-11-11): `@GateHandler(name)` registers a named check of the
  call (time, recent MFA, a second approver, ...); `@Gate(name)` runs one on a route; the
  evaluator of [35] runs the gates attached to a grant. An unknown gate fails.
- [40][mid] Add record markers, metadata only (the user, 2026-11-11): `@Owner`, `@Parent`,
  `@Contains(Record)`, `@Classification` and `@Boundary(model)` on record classes; their meaning
  comes from registered providers (record-level checks and filters).
- [41][mid] Authorize lists in the query (the user, 2026-11-11): `@Authorize` filters a list after
  loading it, which breaks `limit`, `offset` and `total`. Add `@AuthorizeQuery(action)` that
  adds the caller's conditions to the list query (entity-mono todo [18]) and
  `@AuthorizeRecord(action)` for one record; `@Authorize` stays for single results.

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

- [26][low] Create leyyo/template-mono: the `template` area and its engines as providers. The
  name is `template`, not `view` or `render`: the same engines write pages, the bodies of emails
  (leyyo/email-mono), messages and generated files.
  - `@leyyo/template` in `workspaces/base`: the area, its contract (a template by its name and
    the data, the text back) and a memory provider for tests. No workspace is named `template`
    (`ast.2.1`).
  - The engines, in this order: `@leyyo/template-mustache` (the format of the texts of
    leyyo/i18n-mono; the contract settles with it), `@leyyo/template-nunjucks` (layouts, macros,
    filters), `@leyyo/template-handlebars` (the `hbs` templates of NestJS projects move as they
    are), `@leyyo/template-liquid` (templates edited by someone who is not a developer),
    `@leyyo/template-pug`.
  - No EJS and no Eta (decided 2026-11-10): their templates run any JavaScript; a template
    gets only the data it is given. The area is open, an application may write its own provider;
    the README says why.
  - Every provider escapes HTML by default, whatever the engine's own default is.
  - Templates are files of `src/assets/templates/` (`ast.2.1`), read from `dist/assets`; texts
    come from `texts.find` of `@leyyo/common-i18n`, in the caller's language.
- [27][low] Add `@Render` to leyyo/server-mono, next to `@Download`, on the `template` area of
  [26]: `@Render('order-detail')` gives the answer of the handler (after `@Output`) to the
  template and answers `text/html`. It works on the handler context, so on every provider
  (Express, Fastify, serverless).
  - What a template gets (talked over 2026-11-10): one object with fixed roots, never the answer
    spread at the root: `data` (the answer of the handler after `@Output`), `ctx` (the fields of
    the context that may leave the service) and `app` (the service). An array is `data` like an
    object, and no field of an answer meets a name of Leyyo. The error template gets the same
    object with `error` in place of `data`.
  - `@Output` is required on a `@Render` route (a developer error at startup without it), so a
    template sees what the API would send as JSON, nothing else.
  - A handler answers a DTO, an array of DTOs or nothing (a page of texts only). A `Buffer`, a
    `Uint8Array`, a stream, a ready string or a single value (a number, a boolean) is a
    developer error; `@Render` never goes with `@Download`, a stream or `setContentType`.
  - `app` is a standard structure of Leyyo (the name, the version, the environment; from
    `serviceInfoReader` of leyyo/app-mono, narrower than `/infra/info`) that the application
    may extend or change (the user, 2026-11-10): once at the setup, merged over the defaults,
    plain values only. What changes per call belongs to `data` or `ctx`.
  - `ctx`: the application already declares its context fields (`defineAslRules`, `ctx.5`). A
    field goes to templates when its declaration says so, next to `propagate` (`render: true`,
    the user, 2026-11-10; off by default; the correlation id and the language of Leyyo are on). A `pii`
    field with it is a developer error.
  - A template calls nothing: no globals and no asynchronous filters of an engine are open to
    the application; texts come through a helper of Leyyo (`texts.find`, the caller's
    language), dates stay ISO texts and are formatted by helpers of Leyyo (the caller's
    language and time zone).
  - Later: the CSRF token of `@leyyo/caller-csrf` for pages with forms; the name of the user
    in `ctx` (after [7]); a template picked by the answer, as `fileName` of `@Download`.
  - An error template (the user, 2026-11-10): when a `@Render` route fails, the server renders
    it in place of the error body, with the status of the error. It is a ready error filter of
    [25], not a mechanism of its own: the filter takes the context of the call (ASL) and the
    error and gives the template its data.
  - Decided by the user (2026-11-10): the template sees only what may leave the service. The
    ready filter gives it the error as the `ErrorResponse` of [25] (never the
    stack, the cause or `sensitive`) and of the context the fields that may leave the service
    (the correlation id, the language). An application that wants more writes its own filter.
  - Without an error template, or when it fails itself, the standard error body is answered and
    the failure is logged; an error page never hides the error.
  - Later: a template per status or per error name (`404`, `RecordNotFoundError`); a redirect
    (`@Redirect`) and static files, which the page of leyyo/doc-mono's todo [4] needs too.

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

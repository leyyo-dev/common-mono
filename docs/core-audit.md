# `@leyyo/core` audit against `prd.3`

Date: 2026-11-11. Read-only audit; no code changed. Scope: `workspaces/core/src` (about 24,400 lines in 17 folders, tests excluded). Security (`auth/`, `security/`) is left out, as it is already moving.

Test: `prd.3.1` (the base keeps the contract: values, questions, hooks with a silent default), `prd.3.2` (anything comprehensive lives higher), `prd.3.3` (a feature few applications use becomes an optional package when moving it breaks nothing), `prd.3.4` (contract and hooks first, then users move, then old code goes).

How "who uses it" was found: grep of `~/projects/leyyo/*-mono` source (no `node_modules`, `dist`, tests) for the exported symbols. Sizes are lines of non-test source. Nothing in `~/projects/impala-rd` imports `@leyyo/core` yet. "Zero users" means zero outside core itself.

## Summary, ordered by how much they would shrink core

| #   | Candidate                                                             | Lines in core                 | Users outside core                                                                       | Recommendation                                                                                            |
| --- | --------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1   | Central-application hub and its reports (`hook/`)                     | about 2,000                   | `http-mono`, the four messaging monos, the data-source monos, `server`/`websocket` bases | Keep the hook contract; move hub, error hub, local events, commands and policy to a new `@leyyo/hub`      |
| 2   | Config engine: OTA, remote sources, audit                             | about 1,300 to 1,800 of 2,710 | every data-source mono (`.configure`), `common-mono/i18n`                                | Keep sources, sections and `get`; move OTA, the audit and the remote-source loader to `@leyyo/config-ota` |
| 3   | Logger: level rules, OTA layers, PII-key layers                       | about 450 of 1,240            | none for levels/OTA/PII keys                                                             | Keep one level plus `levelOf(name)`; move to `@leyyo/log-levels` (known candidate)                        |
| 4   | Logger value shaping: masking, limits, stack shortening, text, schema | about 900                     | log writers in `log-mono` (pino, stdout, ecs)                                            | Keep the record and the writer contract; move shaping to `@leyyo/log-format`                              |
| 5   | Field and record access: `pipeline/access.ts`, `policy/`              | about 740                     | `graphql-mono/base` only                                                                 | Treat as part of the security move; do not leave in core                                                  |
| 6   | DTO toolkit: `mapped`, `dynamic`, rule sets, extra validators         | about 1,100                   | `cli-mono`, `vector`, `widecolumn`, `util`, `common-mono/legacy-ported`                  | Keep `@Dto`, `@Field`, cast; move derived DTOs and extra validators to `@leyyo/dto-extras`                |
| 7   | Tracing, propagation, correlation header settings (`asl/`)            | about 450                     | `http`, `grpc`, `server`, `websocket` bases, `app-mono/otel`                             | Keep the span contract and `tracing.plug`; move propagation and header config to `@leyyo/app-otel`        |
| 8   | HTTP-status error catalog (`errors/http.errors.ts`)                   | 391                           | about 15 monos use it                                                                    | Keep `BaseError`; move the catalog to a new `@leyyo/http-errors` (breaking, many users)                   |
| 9   | Handler duration and middleware kinds                                 | about 460                     | `http`, `grpc`, `graphql` bases                                                          | Leave in core; it is a contract the servers fill                                                          |
| 10  | Smaller items                                                         | about 600                     | mixed                                                                                    | See the last section                                                                                      |

The rest of core (registry, types, DI, lifecycle, asl base, errors base, provider pool, handler compile) is the contract of the platform and stays.

## Share of applications (threshold: about 5% or fewer, the user, 2026-11-11)

A feature that about 5% or fewer of leyyo applications would use is an optional-package candidate. The shares below are my estimates from what the leyyo monos import and from what kind of application needs the feature; no real application census exists, since all projects run only locally. "Application" means a service, a function or a CLI built on leyyo.

| Candidate                                                  | Estimated share                           | Reading                                                                                                                                                                                                                           |
| ---------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Hub (areas, channels, error watch, commands)            | about 10%                                 | Only apps in a deployment with a central application. Above the line, but it is comprehensive (`prd.3.2`), so it moves anyway. The report shapes stay (messaging apps about 15%, servers about 60%, data-source users about 50%). |
| 1. Local events (`@OnLocalEvent`)                          | under 5%                                  | No user outside core.                                                                                                                                                                                                             |
| 2. Config OTA, audit, rotation, `SettingsEngine`           | under 5%                                  | Needs a settings server, which is not built; no mono calls it. Sources, sections and `get` are 100% and stay.                                                                                                                     |
| 3. Logger per-name level rules, OTA layers                 | under 5%                                  | One level is enough for nearly every app. 100% need the single level, which stays.                                                                                                                                                |
| 4. Masking by key list, size limits                        | about 100%                                | Safety net; a minimal part stays in core.                                                                                                                                                                                         |
| 4. Stack shortening, known-PII cache, `mapContext` schemas | under 5%                                  | Only a team with its own log pipeline (the ECS schema in `log-mono`) uses them.                                                                                                                                                   |
| 4. Readable text line                                      | about 100% on developer machines          | Stays as the default line.                                                                                                                                                                                                        |
| 5. Field access (`@CanView` and the like), `@Policy`       | under 5%                                  | One user (`graphql-mono/base`); `@Policy` has none. Also IAM.                                                                                                                                                                     |
| 6. `@Url`, `@Port` validators                              | about 35%                                 | Every data-source and transport app. Stays.                                                                                                                                                                                       |
| 6. `mapped`, `dynamic`, rule sets (`@Expose`, `@Groups`)   | about 5%                                  | Borderline: `cli`, `vector`, `widecolumn`. Move only when nothing else needs them.                                                                                                                                                |
| 7. Tracing contract                                        | about 60% (every server)                  | Stays.                                                                                                                                                                                                                            |
| 7. Baggage propagation                                     | about 30% (apps that call other services) | Stays for now; not a candidate by this threshold.                                                                                                                                                                                 |
| 7. Correlation header settings                             | about 60%                                 | Stays.                                                                                                                                                                                                                            |
| 8. HTTP-status errors                                      | about 90%                                 | Stays.                                                                                                                                                                                                                            |
| 9. Handler duration, middleware kinds                      | about 60%                                 | Stays.                                                                                                                                                                                                                            |
| 10. `catalog/unit.ts`                                      | under 5%                                  | CLI only.                                                                                                                                                                                                                         |
| 10. `@Overrider`, call-scoped instances                    | under 5%                                  | CLI only.                                                                                                                                                                                                                         |
| 10. `package-assets`                                       | about 5%                                  | Borderline: `entity`, `i18n`.                                                                                                                                                                                                     |

Effect on the recommendations: the threshold confirms #1 (for the hub and local events), #2, #3, #4 (all but masking and limits) and #5. It does not support moving the propagation in #7 or the validators in #6, and it keeps #8 and #9 in core. #6 `mapped`/rule sets and the small `package-assets` and `Overrider` items sit on the line; decide them case by case.

## Second criterion: code that waits for another package (`prd.3.6`)

Code of core that does something only when another package is installed does not belong in core; core keeps the hook. Each piece below is flagged with the package it waits for. Several are the same files as the 5% candidates; items marked "(only 3.6)" are not caught by the usage threshold.

| Piece in core                                                                                                                                                                                                           | Waits for                                                                                                                  | Core keeps                                               | Moves to                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------ |
| OTA in `config/engine.ts` (47 mentions), `config/settings.ts` (26), `config/decorators.ts` (17), `config/inject.ts`, `config/log.config.ts` note, `errors/http.errors.ts` (`OtaRejectedError`, `OtaRolledBackError`, 6) | a remote source that pushes changes: the settings/config server (common-19 of `docs/todo.md`, done or dropped since)       | see "OTA in detail" below                                | `@leyyo/config-ota`, later the settings-server client  |
| `logger.ota`, `otaLevels`, `otaPiiKeys` in `log/logger.ts` (33 mentions), `logger-hub.ts`                                                                                                                               | the same settings/hub push                                                                                                 | `levelOf(name)` hook and a change signal                 | `@leyyo/log-levels`                                    |
| `hub.ts`, `error-hub.ts`, `logger-hub.ts`, `messaging-commands.ts`, `hook-set.ts` emit side, `local-events.ts`                                                                                                          | a hub transport (the HTTP transport in `http-mono/base/hook-transport.ts`) and a central application                       | `HookSet` emit/listen hook and the report shapes         | `@leyyo/hub`                                           |
| `messaging-policy.ts` guardrail (refuses a reader or writer outside `access`)                                                                                                                                           | a messaging mono (`broker`, `queue`, `pubsub`, `mqtt`) that declares endpoints, and policy data from a central application | the `MessagingPolicy` shape                              | `@leyyo/hub` or the messaging bases                    |
| `call-endpoint.ts` and `source-hook.ts` reporting (digests with the hub's HMAC key)                                                                                                                                     | transports and data-source monos that report, and a hub that holds the key                                                 | the report shapes and a `report` hook                    | `@leyyo/hub`                                           |
| `pipeline/access.ts`, `policy/policy.ts`                                                                                                                                                                                | IAM data: permissions, roles, groups of the caller (`caller-auth`)                                                         | the `fieldGuard` hook of `auth/auth.ts` (default: allow) | the security package                                   |
| `log/schema.ts` `mapContext` and the `log-schema` provider area wiring                                                                                                                                                  | a schema provider (`log-mono/ecs`)                                                                                         | `LogSchemaProvider` contract                             | `log-mono` or `@leyyo/log-format`                      |
| `asl/propagation.ts` baggage with `traceparent`                                                                                                                                                                         | writes baggage alone, and `traceparent` only with a tracer                                                                 | `tracing` plug (already the pattern)                     | stays; only the `traceparent` part waits (small, keep) |
| `catalog/unit.ts` (only 3.6)                                                                                                                                                                                            | the CLI build (`@leyyo/build`) that reads the units                                                                        | `defineUnit` as a registry call                          | `@leyyo/build` or `cli-mono/base`                      |

Not flagged, although they look similar: `asl/language.ts` (a value core keeps and a middleware sets, which is the contract), `tracing.ts` (already hook plus silent default), the provider pool, `handler/middleware.ts` kinds and `lifecycle` hooks (these are the hooks themselves).

### OTA in detail (the concrete case from the user)

Where OTA lives in core today (non-test source):

- `config/engine.ts`: `config.ota.apply`, the `OTA_RANK` layer, `_ota` values, rotation (`isRotation`), the audit (`config.audit`), rollback, `OtaOptions`, `OtaRejectedError`/`OtaRolledBackError` handling, `OnConfigChange` listener runs.
- `config/settings.ts`: `settings.ota.apply`, the `ota` state, the `ota` layer in the merge, the serialized apply queue and `runInScope('ota', ...)`. The `remote` layer (`RemoteSettingsSource`) is the same family: it does nothing without a settings server.
- `config/decorators.ts`: `OtaTransform`, the `ota` and `otaTransform` options of `@ConfigKey`, `@OnConfigChange`, `changeHooksOf`.
- `config/inject.ts`, `config/log.config.ts` (the doc note that OTA wins), `config/commit-signal.ts` (a change signal; this one stays, see below).
- `log/logger.ts` and `log/logger-hub.ts`: `logger.ota.setLevels`/`setPiiKeys`, `otaLevels`, `otaPiiKeys`, `OtaChange`, the `ota` source in `LevelSource` and `PiiKeySource`.
- `errors/http.errors.ts`: `OtaRejectedError` (422) and `OtaRolledBackError`.
- `index.ts` exports of all of the above.

Who uses it outside core: nobody in source. Only core's own tests (`config.test.ts`, `config-paths.test.ts`, `settings.test.ts`) and `i18n/test/texts.test.ts` exercise it. Nothing in the other monos calls `ota.apply`, `@OnConfigChange` or `otaTransform`. Estimated share of applications: under 5% (it needs the settings server, which does not exist yet).

What core would keep (`prd.3.1`):

- Sections, sources, validation, `config.get`, `report()`, `@Config`, `@ConfigKey` (without `ota` and `otaTransform`), `@Secret`, `@ClearEnv`.
- A one-line contract: "a section's values may change while the process runs". In code, `config.get(Section)` is read when needed (it already says so), and one change signal. `commit-signal.ts` already is that signal and stays.
- One change hook with a silent default: `config.onChange(listener)` / a `ConfigChangeHook` that receives `(section, next, previous)`. Silent default: nothing calls it, since nothing changes values.
- A layer hook: the engine asks `layers()` for extra layers above the sources; the default list is empty. This is what the OTA package fills with its `ota` layer, and the settings-server package with its `remote` layer.
- `OtaTransform` type is not needed in core.

What moves to `@leyyo/config-ota` (a package between core and the settings server, per `prd.3.6`):

- `ota.apply`, the OTA layer and rank, rotation, audit, rollback, the apply queue, `@OnConfigChange` (the decorator and `changeHooksOf`), the `ota` and `otaTransform` options (added by module augmentation of `ConfigKeyOptions`, as stereotypes already are), `OtaRejectedError`, `OtaRolledBackError`, and the `RemoteSettingsSource` loader.
- From the logger: `logger.ota`, `otaLevels`, `otaPiiKeys`, the `ota` source value. These go with `@leyyo/log-levels`, which listens to the change hook; the OTA package drives them through the config change signal, not through a logger-specific API.

Breaks: no outside source user, so nothing breaks outside core. Inside core, three config test files and one in `i18n` move. Public exports change: `OtaTransform`, `OtaOptions`, `OtaChange`, `OtaRejectedError`, `OtaRolledBackError`, `OnConfigChange`. Order per `prd.3.4`: add the layer hook and the change hook, build `@leyyo/config-ota` on them, then delete the code from `engine.ts`, `settings.ts` and `decorators.ts`.

Risk: `engine.ts` has the OTA rollback woven through the load path (a failed listener puts every value back), so the split needs a design before code. Recommendation: do #2 as part of the OTA move above, together with #3 (logger levels), since the two share the change signal.

## 1. Central-application hub and reports (`hook/`, about 2,000 lines of 2,458)

What it is: the "hub" is the central application a service reports to and takes orders from. Files:

- `hub.ts` (544): areas, channels, resync, dispatch.
- `error-hub.ts` (220): watched errors, `errors.watch-changed`, `errors.raised`.
- `local-events.ts` (167): in-process events and `@OnLocalEvent`; `lifecycle.ts` attaches them.
- `messaging-hook.ts` (291), `messaging-policy.ts` (129), `messaging-commands.ts` (200): endpoints, topic policy and pause/resume of readers.
- `call-endpoint.ts` (214): which routes a service serves or calls.
- `source-hook.ts` (312): data-source reports, with HMAC digests of secrets.
- `hook-transport.ts`, `hook-reply.ts`, `logger-hub.ts` (92).

Who uses it: `MessagingEndpoint`, `MessagingPolicy` and the commands are used by `broker`, `queue`, `pubsub` and `mqtt` bases. `CallEndpoint` is used by `http`, `server` and `websocket` bases. `SourceHook` is used by about ten data-source bases (sql, document, graphdb, search, vector, llm and others). `http-mono/base` has the hub transport. `errorHub`, `localEvents` and `loggerHub` have no user outside core. Only `hook/hub.ts` has tests; the rest of the hub files have none.

Contract that would stay in core (`prd.3.1`): `HookSet` (the silent default: nothing is sent), the report shapes the monos fill (`MessagingEndpoint`, `CallEndpoint`, `SourceReport`), and a tiny "emit upstream / listen downstream" pair of hooks. Core keeps no transport, no area registry and no commands.

Moves to: a new `@leyyo/hub` package, which fills the hooks (areas, channels, resync, error watching, reader commands, local events). The apps that want a central application install it; a serverless function loads none of it.

Breaks anything: yes for the symbols exported today (`errorHub`, `localEvents`, `defineLocalEvent`, `OnLocalEvent`, `Hub*`). The first three have no users but `lifecycle.ts` calls `localEvents` internally, so that call must become a hook. The report shapes stay, so the messaging, call and data-source monos are unaffected. `prd.3.4` order: add the hooks in core, make `@leyyo/hub` fill them, then delete the old code.

Recommendation: do it; it is the largest single saving and most of it has no outside user.

Status 2026-12-18 (common-2007): `hub.ts` stays in core (option C of 2026-11-11: moving it would touch the tests of about ten repos), split by concern with the same exports: `hub.ts` (the `Hub` contract and `HubImpl`, which only delegates), `hub-area.ts` (the area types), `hub-area-runner.ts` (channels, resync, declarations, channel retries), `hub-topic-router.ts` (domain topics: needs, subscriptions, the topic types), `hub-signature-gate.ts` (the key check at start and the signature of downstream messages), `hub-call-guard.ts` (`HUB_CALL_TIMEOUT_MS`), `hub-retry.ts` and `hub-slots.ts` (a default and one per area).

## 2. Config engine: OTA, remote sources, audit (`config/`, 2,710 lines)

Done on 2026-11-11, with the `onChange` model the user decided: changes while running, remote sources, rotation, the audit and the settings servers are in `@leyyo/app-config` of leyyo/app-mono; the core keeps the registration (`onChange`, `@OnConfigChange`, `@Sealed`, `validate`) and `config.$leyyo.useChanges()` / `settings.$leyyo.useChanges()`. `@Settings` and `settings.get` stay in the core (used by entity-mono, i18n-mono, test-mono, cli-mono).

What it is: `engine.ts` (1,300) loads sections from sources (env, file) and also does OTA changes (`config.ota.apply`, rollback, audit, rotation), rank layers and remote sources. `settings.ts` (486) is the settings server layer (`RemoteSettingsSource`, `SettingsEngine`). `source-settings.ts` (143) is the `.configure(...)` of data sources. `decorators.ts` (415) has `@Config`, `@ConfigKey`, `@Secret`, `@ClearEnv`, `@OnConfigChange`.

Who uses it: `@Config` and `.configure` are used by every data-source mono; `common-mono/i18n` reads `RemoteSettingsSource`. No mono calls `config.ota.apply`, `settings` or the audit directly (the callers are `legacy-ported` and the settings server, which is not built yet).

Stays in core: sources (`env`, `file`), sections, typed validation, `config.get`, `report()` and `@Config`/`@ConfigKey`/`@Secret`/`@ClearEnv`. A hook `onLoad(sources)` and a change signal.

Moves: OTA apply, rollback, audit, rotation, `@OnConfigChange` runtime and `SettingsEngine` to `@leyyo/config-ota` (or into the future settings-server client, decided 2026-11-06).

Breaks: `OtaTransform` and `@ConfigKey({ ota })` options are on the decorator surface, so those become options added by the package. `commit-signal.ts` (used by the logger levels) already is a hook-like signal and stays.

Recommendation: do it after the hub (#1), because the settings server arrives through the hub. The split inside `engine.ts` needs a design first; it is a large, tangled file.

## 3. Logger: level rules and OTA layers (`log/logger.ts`, `logger-hub.ts`, `config/log.config.ts`)

What it is: about 450 of the 1,240 lines of `logger.ts` are level layers (`LevelSource` default/env/code/ota, `LevelRule`, `currentRules`, `matchRule` with `prefix.*`, `patchLevels`, `setLevels`, `resetLevels`, `logger.ota.setLevels`/`setPiiKeys`, `LogStatus`, the PII-key layers `PiiKey`, `addPiiKeys`, `otaPiiKeys`). `logger-hub.ts` (92) carries the `logger.levels-changed` channel. `LogConfig` has `LOG_LEVELS` and `LOG_PII_KEYS`. (The 450 is an estimate from the symbols; I did not count it line by line.)

Who uses it outside core: nobody. A grep of `setLevels`, `resetLevels`, `logger.ota`, `LOG_LEVELS`, `addPiiKeys`, `setPiiKeys` and `LOG_PII_KEYS` finds nothing in the other repos. `LogWriterProvider`/`LogSchemaProvider` are used by `log-mono`, which is item 4. The `logger.*` methods and `LogLevel` are used everywhere and stay.

Contract that stays: one `LogLevel` for the process (`LOG_LEVEL`), `isLevelOn`, and a `levelOf(name): LogLevel` hook whose silent default returns that one level. The logger asks the hook once per logger instance and again after a change signal.

Moves to: `@leyyo/log-levels` (new, or a part of `log-mono`): per-name rules, prefix matching, env/code/OTA layers, the status report and the `logger.levels-changed` area. It fills `levelOf`. The PII-key layers (`addPiiKeys`, OTA keys) go with `@leyyo/log-format` (item 4), not here.

Breaks: no outside user, so nothing breaks outside core. Inside core, the 9 logger test files test the layers and move with it; `LogConfig.levels` and `LOG_LEVELS` leave `LogConfig`.

Recommendation: do it first; it is small, has zero users and sets the pattern for #1 and #2.

## 4. Logger value shaping (`log/value.ts`, `stack.ts`, `text.ts`, `schema.ts`, `uncaught.ts`, `pipeline/known-pii.ts`)

What it is: masking by key list (`value.ts`, 396), limits (`LOG_MAX_*`), stack shortening with scopes and prefixes (`stack.ts`, 132 plus the `StackShortener` wiring in `logger.ts`), the readable text line (`text.ts`, 133), `mapContext` schemas (`schema.ts`, 144), the recently-seen-PII cache (`known-pii.ts`, 57) and the uncaught handler (54).

Who uses it: `log-mono` writers (pino, stdout, ecs) use `LogWriterProvider` and `LogSchemaProvider`, `renderText` and `mapContext`. Nobody outside core uses `StackShortener`, `LOG_SHORTCUTS`, `LOG_STACK_*`, `LOG_PII_KEYS` or `known-pii`. `@Pii`/`@Secret` are used by about ten data-source monos and by `util-mono/cloak`.

Contract that stays: `LogRecord`, `LogLine`, the writer and schema provider contracts, a `maskValue` hook with the default that passes values through, and the `@Pii`/`@Secret` markers (they are metadata). The default text line stays so that a bare app logs something readable.

Moves to: `@leyyo/log-format` (masking, limits, stack shortening, pretty text, known-PII safety net).

Breaks: masking by default is a safety property; a bare app would log unmasked values until the package is installed. That is a policy decision, not a technical one: either `@leyyo/core` keeps a minimal key-list mask (about 40 lines) or the app must install the package. I recommend keeping the minimal mask in core and moving the rest.

Recommendation: do after #3. Medium risk because of the masking default.

## 5. Field and record access (`pipeline/access.ts` 293, `policy/policy.ts` 445)

What it is: `@CanView`/`@CanSet`/`@CanUpdate`/`@DenyClear` per field, and `@Policy`/`@Allow` per record. Both read the caller's permissions, roles and groups, which come from `auth/auth.ts`.

Who uses it: only `graphql-mono/base` uses the field decorators; no mono uses `@Policy`. `pipeline/output.ts` and `handler/compile.ts` call the guards through `auth/auth.ts`.

This is IAM by `prd.3.2`, the same family as the security move already under way. Core keeps the `fieldGuard` hook in `auth/auth.ts` (silent default: allow); the decorators and the policy engine move to the security package.

Breaks: `graphql-mono/base` must import from the new place. Do it in the same step as the security move so the users change once.

Recommendation: fold into the security move; it needs no separate design.

## 6. DTO toolkit extras (`pipeline/`)

What it is: `mapped.ts` (172; Partial/Pick/Omit style derived DTOs), `dynamic.ts` (89; options read at rule time), `rule-set.ts` (254; `defineView`/`defineGroup`, `@Expose`/`@Groups`), `validators.ts` (94; `@Url`, `@Port`), `scope.ts` (160; `.items`/`.keys`/`.values`), part of `rules.ts` (665).

Who uses it: `@Url`/`@Port` by `sql`, `timeseries`, `mqtt`, `newsql`, `cli` and `playbook`; `defineView`/`@Expose`/`mapped` by `cli-mono` and `vector`/`widecolumn` bases and `common-mono/legacy-ported`.

Contract that stays: `@Dto`, `@Field`, `cast`, the pipe/validator registration (`definePipe`, `defineRule`) and the input/output pipelines.

Moves: `mapped`, `dynamic`, rule sets and `@Url`/`@Port` to a `@leyyo/dto-extras`.

Breaks: many monos use at least `@Url`/`@Port`; they would add a dependency. The saving is moderate and the move touches the data-source monos, so it fails the "breaks nothing" test of `prd.3.3` today.

Recommendation: leave for later; first move only `mapped` and rule sets (few users), keep the validators.

Status 2026-12-18 (common-2007): not moved. `mapped` and the rule sets now have users in `cli-mono`, `doc-mono`, `entity-mono`, `rule-mono` and the `nest-vs-leyyo-mono` samples, so a move breaks five repos (`prd.3.3`); it stays until the user decides it.

## 7. Tracing, propagation, correlation settings (`asl/`)

What it is: `tracing.ts` (162; the tracer contract that `@leyyo/app-otel` plugs), `propagation.ts` (107; W3C baggage), `correlation.ts` (144; header name settings, `CORRELATION=off`), `call-attributes.ts` (74).

Who uses it: `tracing` and `baggage` in `http`, `grpc`, `server`, `websocket` and `log-mono/ecs`; the plug is `app-mono/otel`. `correlation` is used by about ten server and transport bases.

`tracing.ts` is already the contract-plus-silent-default shape and stays as it is. `propagation.ts` and the header settings of `correlation.ts` can move to `@leyyo/app-otel`, but transports call them directly, so they would need a hook (`propagate(headers)`) first.

Recommendation: keep `tracing.ts`; move propagation later behind a hook. Low saving, so low priority.

Status 2026-12-18 (common-2007): not moved. `propagation.ts` grew into the trust contract of every inbound transport (`fromInbound`, `isTrusted`, `trustCaller`, `isFromPlatform`; common-1777, common-1900), which the security area and every transport call, and its `traceparent` part already goes through the `tracing` plug. It is core's contract now, as the threshold above says (about 30%), and stays.

## 8. HTTP-status error catalog (`errors/http.errors.ts`, 391)

One class per 4xx/5xx status. About fifteen monos import `NotFoundError`, `BadRequestError`, `ConflictError` and the like, and `errors/base.error.ts` stays. Moving it costs a dependency on every one of them for 391 lines, and an app without HTTP still wants `NotFoundError`. It fails `prd.3.3` ("breaks nothing for its users").

Recommendation: leave in core.

## 9. Handler duration and middleware kinds

`handler/duration.ts` (152) and `middleware.ts` (308) are used by `http`, `grpc`, `graphql` and `broker-gcp`. They are the contract the servers fill (enricher, check, interceptor). Leave.

## 10. Smaller items

- `catalog/unit.ts` (336): `defineUnit` / `coreUnit`, used only by `cli-mono` (`build`, `base`). It is the unit system for the CLI's manifest; candidate to move to `@leyyo/build` if the units stay a CLI feature. Check that the `leyyo.manifest.json` step does not need it at runtime.
- `registry/package-assets.ts` (148): used by `entity-mono/base` and `common-mono/i18n`. Few users; could be a small package, but `package-guard.ts` ties it to the registry. Low value.
- `provider/pool.ts` (478), `attach-guard.ts` (104): the provider areas; used by ten bases. Core contract; leave (and `pool.ts` has uncommitted edits).
- `di/call-instances.ts`, `di/override.ts` (`@Overrider`): used only by `cli-mono`. 300 lines together; a candidate, but they belong to DI which every app uses. Leave.
- `types/walk.ts` JSON-Schema support: used by `rule-mono` (8 packages), `doc-mono`, `llm`, `grpc`, `graphql`. Keep; it is the type system's own output.
- `asl/language-code.ts`, `language.ts` (323): used by `i18n`, `entity`, `graphdb`. Keep the `language` value and question; the full language-code list is data and could move to `@leyyo/i18n`, but the saving is small.
- `config/log.config.ts` (36) goes away with #3 and #4.

## Suggested order

1. #3 logger levels (zero users, sets the pattern).
2. #1 hub (largest, mostly unused outside).
3. #4 log shaping (decide the masking default first).
4. #5 together with the security move.
5. #2 config OTA after the hub.
6. #6, #7 and the smaller items when something touches them; #8 and #9 stay.

For each move, follow `prd.3.4`: add the contract and hook to core, let the package fill it, move the users, then delete the old code in the same step for all leyyo users.

## Caveats

- Line counts are from `wc -l` of non-test source; the logger's 450 and the config's 1,300 to 1,800 are estimates from the symbols, not measured splits.
- "Users" is by symbol grep in source. Dynamic or string-name use (for example hub area names) would not show.
- I did not run the tests or the build; nothing was changed.

## The DTO extras stay in core (2026-12-23)

Decided by proposal (common-2007, the last item of the slimming of 2026-11-11): `mapped` and the rule
sets stay in `@leyyo/core`. They have users in cli-mono, doc-mono, entity-mono, rule-mono and the
comparison samples; moving them would change core's exports and five repos for no smaller start-up
or install.

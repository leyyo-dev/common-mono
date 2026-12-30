# Status

Where the Leyyo platform rewrite stands: what is done, what is left and what comes next. Coding
rules are in `CONTRIBUTING.md`; decisions and the full roadmap (in Turkish) are in the planning
document.

## Goal

Leyyo is a Node/TypeScript server platform competing with NestJS, rewritten from scratch:
loaders instead of modules, standard TC39 decorators, generics, cast and automatic type
conversion, built-in middleware and validators, rulers (parametric rules such as CRUD),
a remote client that mirrors controllers, config/env with OTA, i18n (remote error texts), pipes
and response pipes, Java-style FQNs (also for remote error casting), advanced decorators
(alias + extend, queries, hooks, ClearProto, closing classes to external assignment), lazy DI,
PII support, AsyncLocalStorage context everywhere (http, ws, cron, broker, cli).

Decisions that shape everything:

- Guard = middleware. Interceptors are a todo. No module encapsulation: anything marked
  injectable is reachable. No string tokens. A fork creates a separate class per instance.
- Compile-time type extraction (generics, DI types, manifest) will be done with ts-morph.
- Data sources are only wrapped (loader + decorators), not a priority.
- Developers write tests their own way; the platform only guarantees testability.
- Non-core features become separate packages. Core: registry, type system, DI, lifecycle,
  catalog/loader, ASL, error model + i18n keys, config engine, pipeline engine, log interface.

## Repository

- npm workspaces, in build order: `workspaces/core` (leyyo/core), the provider packages,
  `workspaces/server` and `workspaces/playground` (leyyo/playground, a private demo app). All of
  them are for Node.js only (the leyyo `web` rule). Each has its own `tsconfig.json`, `vitest.config.ts` and npm scripts; the
  root shares `tsconfig.base.json`, ESLint, Prettier and `vitest.shared.ts`.
- `look/`: legacy code kept as reference only (not built, not linted, never modified). The
  legacy `components/` folder is gone (1 Nov): every package was ported, moved to another leyyo
  repository or dropped, as the entries below say; the old `@leyyo/leyyo-cli` became
  leyyo/cli-mono.
- The repo is `leyyo/common-mono` (renamed from common-bundle on 25 Oct). It follows the org's
  monorepo layout; its packages keep their own names (`@leyyo/core`, not `@leyyo/common-js`).
- Each workspace versions on its own. The developer tools come from the global leyyo CLI
  (`npm i -g @leyyo/cli-runner`, leyyo/cli-mono): `leyyo bump` raises every workspace at once,
  `leyyo commit "<message>"` adds, raises the build number when needed and commits, `leyyo
publish` pushes, tests, builds and publishes what the registry lacks (Verdaccio by default),
  `leyyo banner` writes the README banners. The pre-commit hook (`.githooks/pre-commit`, set up
  by `npm install` through `prepare`) runs `leyyo guard`. Nothing a CI runs needs the CLI: the
  build copies `src/assets` itself. The `commands/` scripts are gone (1 Nov).
- `npm run check` = typecheck + lint + format + knip + tests. `npm run build` then
  `npm run test:dist` tests the built output.

## Done

- **Phase 0, skeleton:** toolchain (Node 26, TS 6.0, Vitest with esbuild for TC39 decorators,
  ESLint flat config, Prettier, knip), `Symbol.metadata` polyfill.
- **Phase 1.1, registry and FQN** (`workspaces/core/src/registry`): `registry.define`/`decorate`
  (targets, once/multiple, override/inherit/none, groups, `requiresClass`), aliases that can only
  narrow, `onApply` replay, `ClearProto`, `assign` + `ClosedForAssign`, `lock`, queries
  (`decoratorsOf`, `has`, `classesBy`, `membersBy`), single-copy guard. FQN: `setFqn`, `getFqn`,
  `nameOf`, `@Fqn`; reading a missing FQN forbids setting it later (`leyyo.core.fqn.read-before-set`).
  Forwarding (`linkReplacement`/`resolveForward`/`resolveOriginal`), stable topological sort.
- **Phase 1.2, errors** (`workspaces/core/src/errors`):
  `BaseError` (params flattening, `$status`, sensitive values, `$causes`, lazy stack with
  Caused by / Suppressed), `from`/`cast`, `MultipleError.of`, `toJSON` vs `toPublicJSON`. A class
  of its own that wraps an error takes none of the wrapped BaseError's params (2026-11-22): they
  stay on the cause, a log line writes them masked under its `causes`, and an answer never carries
  them; only the plain `BaseError` (`cast` of a library's error) takes them over, status included.
  Error classes may have their own constructor, but it only builds message/params; extra fields
  are getters over params (hydration skips the constructor). `@ErrorDef({ code, message, status,
params, fqn })`, error pool, `reviveError`, `checkRevivable`, i18n (`{{param}}`,
  `ErrorI18nSource`, `localizeError`), `DeveloperError(code, message, params)`; only a `DeveloperError` has a `code` getter (its key, kept in `$code`).
- **Phase 1.3, type system** (`workspaces/core/src/types`): `TypeNode` tree, `parseType` (Pratt
  parser, TypeScript precedence), built-ins (`string`, `text`, `number`, `integer`, `boolean`,
  `bigint`, `date`, `Array`/`T[]`, `List`, `Set`, `Map`, `Record`...), `defineEnum`,
  `defineLiteral`, `defineType`; `cast`/`tryCast` (lenient by default, `strict` option),
  `assertType`/`isType`; `parseBoolean` (word lists, never guesses); `TypeCheckError` with one
  `TypeMismatchError` per field and its path; `WalkContext` traversal engine with `visitors`
  (hook point for validators, pipes and PII); logical type tag (`TYPE_TAG`).
- **Phase 2a, DI and lifecycle** (`workspaces/core/src/di`, `workspaces/core/src/lifecycle`):
  keys are classes (abstract ones as interfaces) or typed `token<T>(fqn)`, never strings;
  `lazyRef`. `@Injectable({ provide, scope, eager })` (singleton/transient, and `call` since 2026-11-09: one
  instance per handler call, ended with the `complete`/`fail`/`release` of `CallScoped` it has (a class with none only holds the call's state, common-226); `callRunner.run` for work outside the handler pipeline),
  `@Inject(key) accessor x!: T` (lazy, resolved on first read from the creating container,
  cycles allowed; its key is checked at `container.lock()`: an accessor reached from the created
  instances, the host classes or the policies without a provider fails the start with `leyyo.core.di.no-provider`, 2026-11-20), `inject(key)` in field initializers (eager, cycles fail with the full chain).
  Constructors take no parameters (TC39 has no parameter decorators; the manifest may infer later).
  `container.provide(key, { useValue | useClass | useFactory + deps })`; async factories are
  resolved at `init()` in parallel after their deps, failures collected into one `MultipleError`
  of `ProviderError`s (a factory that passes `factoryTimeoutMs` fails with
  `ProviderTimeoutError`; its value, when it settles later, is never stored and is disposed
  through `Symbol.asyncDispose` / `Symbol.dispose` when it has one, else logged, 2026-11-16);
  factory cycles found with Tarjan (`stronglyConnected`, `cycleIn`) before
  any factory runs. `fork(Base, fqn)` makes a separate injectable subclass. `container.order()`
  sorts keys after their (transitive) deps. `new Container({ classes })` limits discovery (tests).
  `$testOverride`/`$testReset`. Registry: definitions may `replace` the decorated value;
  non-plain options (classes, tokens) are no longer spread.
  Lifecycle: `define → config → bootstrap → lock → ready → running → draining → shutdown`
  (+ `failed`), invalid transitions throw. `@OnBootstrap/@OnReady/@OnVerify/@OnDrain/@OnShutdown` (only in
  `@Injectable` classes, public instance methods; their classes are eager), dependency order at
  start, reverse at stop, `after` and `before` override it, per-hook timeout and a total stop limit
  (the stop deadline also covers `hub.stop()` and the last `logger.flush()`; its steps share it, one
  without its own `timeoutMs` takes at most a hook's time and half of what is left while others
  follow, and `stop({ deadlineMs })` takes the owner's budget, common-1592;
  each async singleton factory of `container.init` has the hook time and fails the start with a
  `ProviderTimeoutError` naming it, 2026-11-15). Start stops
  at the first failure, shuts down what was created and ends in `failed`; stop never throws and
  returns reports. Signals are not handled in core. The Phase 0 sample decorators
  (`@Component`, `@Trace`, `@Clamp`) were removed; the playground shows DI and lifecycle.

- **Phase 2b, catalog and lazy units** (`workspaces/core/src/catalog`): `defineUnit(fqn, { deps,
entries, setup })`; entries are listed by FQN (`() => import(...)`), so `catalog.unitOf(fqn)`
  knows the unit of a name before anything loads (the old predictor) and
  `catalog.resolve(fqn)` loads it (the old lazy). `lazyEntry<T>(fqn)` is a typed handle on a
  class entry (`fqn`, `load(options?)` the class, `get(container?)` the instance; an entry that is
  not a class is `leyyo.core.catalog.not-a-class`); one made before the start is checked at its
  bootstrap stage, so an FQN that no unit lists fails the start (`leyyo.core.catalog.unknown-entry`,
  several in a `MultipleError`), one made later at its first use (2026-11-27). `unit.load()` is
  deduplicated, loads deps
  first (load cycles: `leyyo.core.unit.cycle`), imports the entries, checks every entry FQN
  exists (`entry-missing`), runs `setup` (async allowed; `container.$leyyo.provideLate` works after the lock,
  new keys only). Before the start the start covers the unit; while ready/running its
  providers are resolved (`container.init({ keys, classes })`) and its hooks run
  (`lifecycle.join`); during a start or after a stop: `lifecycle-busy`. A failure is
  all-or-nothing for the container: created instances are shut down (`lifecycle.leave`),
  providers and instances dropped (`forget`), entry targets hidden (`hide`), state `failed`,
  error wrapped in `UnitLoadError`; the next `load()` retries. Container `classes` may now be a
  predicate.
  Hook reports of units loaded while running (`lifecycle.join` / `leave`, every failed retry of
  `unit.load()` adds some) are kept up to `LifecycleOptions.maxUnitReports` (200 by default); the
  oldest goes, counted in `lifecycle.droppedReports` and logged at most once a minute
  (`lifecycle unit reports dropped`). The reports of the start and the stop are always kept
  (2026-11-15). `lazyHost(entry, { errors, prepare, onLoaded })` (`LazyHost`, `LazyHostSpec`,
  `LazyHostErrors`, `LazyEntryLike`, `lazyFqnOf`) is the lazy declaration the areas share
  (`scheduler.lazy`, `listeners.lazy` of the broker): `check()` at the area's start, one shared
  `load()` on the first use, a failed load tried again on the next use, the errors keyed in the
  area (2026-11-27). `@Lazy()` (`lazyDef`) marks a class its area starts from a record:
  `lazyRecords` (`LazyRecords`: `register`, `of(kind)`, `find`, `hashOf`, `verify`, `isOff`) and
  `LazyRecord`, registered by `src/leyyo/gen/lazy.ts` of `leyyo extract`, one unit per record;
  `lazyMode` (`LazyMode`) reads `LEYYO_LAZY` (`off` loads every record before the start;
  `leyyo.core.lazy.invalid-mode`); the warnings `leyyo.core.lazy.loaded.at.start` and
  `leyyo.core.lazy.stale.record`; `leyyo.core.lazy.duplicate-record` (2026-11-27). For the host
  areas (listeners, workers, subscribers): `lazyRecords.hostDataOf(cls, { host, method })` builds
  the record data of a loaded class (`LazyHostData`: `options` and `methods`, each a
  `LazyRecordMethod` `{ member, args }`, in the order of `leyyo extract`; `LazyHostDecorators`), and
  `lazyRecords.keepArgs(options, args)` keeps the arguments of a method decorator that turns them
  into other options (2026-11-27).

- **Phase 2c-1, DTOs, rules and PII** (`workspaces/core/src/pipeline`): `@Field(type)` on public
  instance fields (type required: an expression, a class or a `lazyRef`), `@Dto({ extra:
'strip' | 'reject' })`; `cast(value, DtoClass)` builds a new instance (parameterless
  constructor, field initializers are defaults), `TypeInput` accepts classes (FQN or a synthetic
  name, `classNode`). `defineValidator({ fqn, message, check, runOnEmpty })` and
  `definePipe({ fqn, mode, transform })` (or `modes: [...]`, the first the default; a use picks
  another with a second argument, `@Trim('both', { mode: 'response' })`, a rule of its own
  `<fqn>.<mode>`; rule-227, common-t1948 to common-t1950) make field decorators (registry groups `validator` /
  `pipe`); pipe modes `beforeCast`, `beforeValidate`, `afterValidate`, `response`, `log`.
  `parseInput(value, type)` runs, per field, beforeCast pipes → cast → beforeValidate pipes →
  validators → afterValidate pipes in one walk (`FieldRunner` hook of `WalkContext`) and throws
  one `ValidationError` (422, `leyyo.core.validation.failed`) holding `TypeMismatchError`s and
  `RuleViolationError`s (code = validator FQN = i18n key, path). A throwing pipe is a
  `DeveloperError` (`leyyo.core.pipe.failed`). `TypeDef.mask` tells how a type's values are
  masked; `@Pii({ mask: 'type' | 'full' | 'partial' | 'remove' })` masks a field in `log` mode
  (default: the mask of a validator on the field or of its type, else `***`; items of
  collections, records and the non-empty member of unions by their type). A validator gives its
  mask as `mask` and its format type takes it: `leyyo.core.Email` masks as `e***@mail.example`
  (2026-11-21); `piiMasker` (`full`, `last`, `ends`, `email`) holds the common masks. A field
  whose validator or type has a mask is masked in logs also without `@Pii`;
  `@Pii({ mask: 'none' })` keeps it as it is (2026-11-21). A field with neither is not masked.
  `transform(value, 'response' | 'log')` copies values running that mode's pipes; `redact(value)` is the log copy; `@Secret` fields never leave in `response` mode
  (2026-11-21). The params of an error leave the service (`toPublicJSON`: answers, hook replies,
  other services) masked as a log line masks them (`logger.mask(value)`), the `$` params as they
  are (2026-11-21).

- **Phase 2c-2a step 1, registry axes and lookup:** every definition has one `category`
  (`BUILTIN_CATEGORIES`; `marker` by default; `defineCategory` adds more; `system` is reserved:
  `registry.$leyyo.defineSystem`, used by `@Fqn`, `@ClearProto`, `@ClosedForAssign`, `@StaticClass`,
  `@Singleton` and `@FinalClass`; system decorators cannot be aliased), free `tags` (replaces `groups`, also in `ClearProto({ tags })` and
  `membersBy`) and optional `contexts` (`BUILTIN_CONTEXTS`, `defineContext`; required for
  middleware; aliases can only narrow them). `def.factory(fn)` links a decorator function to its
  definition; `registry.get(fn | fqn)` / `registry.find(...)` / `registry.definitions({ category,
tags, context })`. Every built-in decorator is linked. `registry.assign` refuses decorators
  that do work while the class is defined (`onDecorate` / `replace`).

- **Phase 2c-2a step 2, handler skeleton** (`workspaces/core/src/handler`): `defineHost({ fqn,
context })` and `defineEndpoint({ fqn, context, repeat })` for transport packages (category
  `host` / `endpoint`, one context each; host classes are injectable without `@Injectable`);
  `@Input(type)` / `@Output(type)`; `HandlerContext` (context, host, member, raw input,
  `startedAt`, typed values by token: `set` / `find` / `get`). `compileHandler(cls, member, {
container })` checks everything once (method, endpoint decorator, host, matching context) and
  returns a plan whose `invoke(raw, prepare)` runs input pipeline → handler → output cast (a
  whitelist: undeclared fields such as a password never leave; a mismatch is a 500
  `leyyo.core.handler.invalid-output`) → response pipes → `serialize` (plain JSON-ready data).
  It never throws: `toErrorResult` maps errors to `{ ok: false, status, body }` with the public
  JSON for 4xx and a generic `Internal error` for 5xx, unless the class is shown
  (`@ErrorDef({ isShown: true })`, 2026-11-11).
  `joinScope: true` (2026-11-06, for leyyo/graphql-mono) runs a call in the open context of its
  kind instead of a new one, so the resolvers of one GraphQL operation share its context.

- **Phase 2c-2a step 3, middleware:** `defineEnricher` (writes into the context), `defineCheck`
  (yes/no; `false` → its `failure` status/code/message; stage `request` before the input
  pipeline or `input` after it, seeing `ctx.input`) and `defineInterceptor` (wraps the handler);
  no `next()`, none writes the response. Definitions are `MiddlewareDef`s (a `DecoratorDef`
  subclass via `registry.$leyyo.defineAs`): `registry.get(X).setCallback(fn)` once before the lock,
  `invoke(ctx, options)` to use one directly (a check in an `if`), `$testSetCallback`.
  `compileHandler` collects app (`pipeline.use(def, options)`, only those of the handler's
  context) → class → method middleware (written order, scopes add up, `after` ordering),
  refuses missing callbacks and middleware of another context, and runs enrichers → request
  checks → input pipeline → input checks → interceptors ⟲ handler. `@Timeout(ms)` (504) is a
  built-in interceptor (1 to 2^31-1 ms; a longer time is `leyyo.core.timeout.invalid`, since Node
  would fire the timer after 1 ms). Duration: `DurationLimits { expectedMs, warnMs, errorMs }`,
  `durationLimits.classify/merge/validate`, `@Duration` on classes and methods,
  `pipeline.configure({ durationLimits, onDuration })`; every call is measured end to end and
  `invoke` returns `durationMs` and `durationKind`.

- **Phase 2c-2a step 4, security** (`workspaces/core/src/security`): checks only, in a fixed
  order through `after`: `@Authenticate` and `@ApiKey` (401; callbacks set by the app;
  `@Authenticate` writes `AUTH_CLAIMS`), `@CheckIssuer` / `@CheckAudience` (401) and
  `@RequireScope` (403; `scope` or `scp`) with default callbacks on the claims,
  `@LoadPermissions` (writes what IAM grants, `PERMISSIONS` and `ROLES`; callback set by the
  app), `@HasPermission` / `@DenyPermission` / `@HasRole` / `@DenyRole` (after
  `@LoadPermissions`) and `@HasGroup` / `@DenyGroup` (user groups, `GROUPS`, written with the
  user's identity by `@Authenticate`'s callback, so they need only authentication); 403, values
  or-ed, stacked decorators and-ed, deny wins. Contexts: http, graphql, ws, event. Default callbacks can be
  replaced once (`setCallback`). `@Public` drops the app's and the class's security middleware
  (on a method) or the app's (on a class). Empty value lists fail at definition.
  Moved to `@leyyo/security` of leyyo/security-mono on 2026-11-11 (FQNs `leyyo.security.*`); the core keeps the caller's values and the `permissionCheck` / `fieldGuard` hooks (`src/auth/auth.ts`), finds `@Public` by the tag `opens-security` and warns at start when nothing fills the hooks (the developer warning `leyyo.core.security.none`).

- **Phase 2c-2b, DTO extensions** (`workspaces/core/src/pipeline`): rule sets
  `defineView(isDefault?, fqn, ...keys)` / `defineGroup(...)` (`RuleSet` with its FQN and one per
  key, `ruleSets.resolve`; one explicit default per kind, a single set counts as default; a
  reference is a set, its FQN, `true` for the default or `false` for unchecked keys, listed in
  `ruleSets.unboundUses`). `@Expose(ref, ...keys)` (sent only in those views), `@Exclude()`
  (never sent, also not in logs), `@Groups(ref, ...keys)` (validators run only in those groups;
  without groups they do not run), `@ValidateIf(fn)` (sees the whole object as cast, never the raw input: asked once every field is
  cast, before the conditional fields' validators; common-1592).
  `parseInput(value, type, { groups })`; `@Input(type, { groups, groupSet })` and
  `@Output(type, { view, viewSet })` are checked at `compileHandler`; a middleware can pick the
  view with `ctx.set(VIEW, ...)`. Mapped types: `PartialType` (every field `T | undefined`,
  `runOnEmpty` validators dropped, no defaults: neither field initializers nor default pipes,
  `PipeSpec.isDefault`, the `default` of a format; common-1592), `MergePatchType` (the same with
  `| null` on every field and nested DTOs merge patches of their own, for a JSON Merge Patch, RFC
  7396; `MergePatch<...>` in a type expression; common-t1982), `PickType`, `OmitType`, `IntersectionType`
  (shared names refused); rules, pipes, `@Pii`, views and groups come along; classes made by
  them carry no decorators, `fieldsOf` / `isDto` see their fields.

- **Namespace:** `defineNamespace(prefix)` → `Namespace` with `of(name)`, `sub(name)`; `@Fqn(scope)`
  adds the class name from the TC39 context. Each project keeps its namespace in `src/leyyo/namespace.ts`, not
  exported (rule in `CONTRIBUTING.md`). The core's own `'leyyo.core.…'` strings are not moved to
  a scope yet.

- **Phase 2d, ASL** (`workspaces/node/src/asl`, new package leyyo/node): `asl.run(kind, fn,
{ correlationId, values })`, `fork` (copies values and the correlation id; its own id; the
  parent's path), `bind`, `kind` / `is(kind)`, `contextId` (counter 1, 2, 3... by default;
  `setContextIdGenerator`, `setContextId` inside), `parentIds`, `contextPath`, `correlationId`
  (UUID by default; `setCorrelationIdGenerator(() => string)`, `setCorrelationId` inside),
  `set` / `find` / `get` / `has` by token, `memo` (once per context, promises shared),
  `snapshot`, `$test(options, fn)` (a `test` context with values). `defineAslRules<T>(fqn,
schema)`: a typed getter per field, `set` casts to the field's type, rules `default`,
  `setOnce` (also in forks), `pii`, `propagate` (`$leyyoAslFieldsWhere`), `kinds`; `pii` is
  refused with `render`, `propagate` or `attribute` (`leyyo.core.asl.render-pii`, `propagate-pii`,
  `attribute-pii`); values from inbound baggage live in an inbound layer of the context (read when
  no local value is set, never frozen, replaced by the first local set); each field is a
  token `<fqn>.<name>`. Core: `CallScope` / `setCallScope` / `runInScope`; importing leyyo/node
  plugs ASL in, so every handler call runs in its own context, `HandlerContext.set/find/get` go
  to ASL, lifecycle start and stop run in an `app` context, and error bodies carry
  `correlationId`. leyyo/core is checked to stay browser-safe (`unref` guarded; ESLint forbids
  `node:*`, `process`, `Buffer`).

- **Phase 2e, config and OTA** (core `workspaces/core/src/config`, node `workspaces/node/src/config`):
  sections are DTOs: `@Config(fqn, { prefix, switchable })` with `@Field`s and validators;
  keys are `<PREFIX>_<FIELD>` (UPPER_SNAKE), nested DTOs add to the prefix; reserved prefixes
  NODE/NPM/YARN/PNPM; one prefix and one key per section (`forkConfig` for a second copy).
  `config.load({ sources })` layers field defaults < sources in order < remote sources
  (`useRemote`, `loadRemote` at bootstrap) < OTA, all or nothing (`ConfigLoadError` with one
  `ConfigValueError` per key, values never shown); strings become lists (`;`, empty items left
  out), maps (`k=v;k2=v2`) and numbers (`1_000`; leading zeros refused); `PREFIX=off` switches a
  section off (a blank `PREFIX=` is unset: on); a blank `DEPLOY_ENV` is unset, so `NODE_ENV`
  picks the config file; warnings for unknown keys of a prefix; `report()` (filled, default, empty, off,
  removed; source). `@Secret` (masked in logs, not in reports or errors, cleared from the
  environment by default, changed only by a rotation), `@ClearEnv(check?)`, `@ConfigKey` (see Phase 3-5 below; it replaced `@Ota`),
  `@InjectConfig` (always current), `config.onChange(cls[, field], fn)`,
  `@OnConfigChange(cls)`; `config.ota.apply(changes, { actor, reason, isRotation })` validates every
  section first (one problem and nothing changes), swaps, notifies, rolls back on a failing listener (notifying again), runs one at a time in an
  `ota` context and keeps `config.audit`. Cleared values are kept inside the engine so later
  rebuilds still have them. `CommonConfig` (NODE_ENV, DEPLOY_ENV, REGION, TZ, IS_LOCAL,
  GIT_COMMIT, BUILD_TIME, TITLE, and NODE_NAME, POD_NAMESPACE, POD_IP of the Downward API; NODE_ENV and
  DEPLOY_ENV stand in for each other when one is not set, `development` when neither is; two keys
  that are each other's `@Alias` give no warning when both are set and differ); validators `@Port`, `@Url`, `@Email`, `@Host`. The lifecycle loads
  config at its config stage and remote sources at bootstrap. leyyo/node: `envSource`
  (case-insensitive on Windows, clears every spelling), `fileSource` (`config/default.json`,
  `config/<env>.json`, nested keys, arrays as lists, `${VAR}`), `systemInfo`; importing it
  installs files + environment as the default sources.

  Changes while running moved to `@leyyo/app-config` of leyyo/app-mono on 2026-11-11 (OTA apply, remote
  sources, rotation of secrets, the audit, rollback, `OtaRejectedError`, `OtaRolledBackError`). The core
  keeps the registration: `config.onChange(Section, field?, listener?)` and `@OnConfigChange(Section,
field?)` open fields (a field, or every field of a section that is neither `@Sealed` nor `@Secret`;
  listening to a sealed or secret field is a developer error), `validate` of `@ConfigKey` and of
  `@Config` (run at the load too), `@Sealed`, and `config.$leyyo.useChanges()` (layers above the
  sources, `stage`/`commit`), which nothing in the core calls: without the package, values stay as
  loaded. `ota`, `otaTransform` and `OtaTransform` are gone. A lifecycle extension may have
  `bootstrap()`, run at the bootstrap stage before the container (the package loads its remote
  sources there).

- **Error groups:** `BaseError.defGroup` (`developer`, `validation`, `security`, `connection`,
  more with `defineErrorGroup`), inherited like `defMessage` and overridden by a subclass or by
  `@ErrorDef({ group })`; one error can give its own with `$group` (security checks do, through
  `CheckFailure.group`). `err.group`, also in `toJSON()`. Set on `DeveloperError`, the config
  errors (`developer`), `InvalidValueError` and the validation and type errors (`validation`).

- **Phase 2f-1, log interface** (`workspaces/core/src/log`, reworked in 2f-1b): `logger` (one per
  process), `named(name)` (a string, `leyyo.<area>.<Class>` in leyyo packages and `{fqn-prefix}.<Class>` in an application, made once per module or instance, the same logger for the same name; a base class shared by drivers logs under its own name with the driver in the fields; only framework code that logs for a user's class passes the class), `child(fields)`,
  `tagged(...tags)`, `isEnabled`, `trace`...`fatal` as `(message, fields?)` or
  `(message, error, fields?)`, the fields also as a function that runs only when the line is
  written; `duration(message, ms, kind)`; `@InjectLogger()`. Lines become `LogRecord`s: fields
  masked (DTO log pipes, so `@Pii`, `@Secret`, `@Exclude`; sensitive keys such as
  `authorization`, `password`, `token`; Bearer, Basic and JWT values; cycles), errors without `$`
  params and sensitive values, with their group; the context from the call scope (kind, context
  id and path, correlation id). One writer per process, a `LogWriterProvider` (`textFormatter`, the formats and schemas it writes, `flush`), set with `provider.define` (it replaces the default `ConsoleWriterProvider`; several outputs are the writer's own business, e.g. pino transports); a failing writer never throws, and JSON that cannot be written still leaves a line. Two axes: format
  (`json` | `text`; `LOG_FORMAT`, `setFormat` once; `text` on a developer machine by default) and
  one schema (`LogSchemaProvider`, set with `provider.define`; `LeyyoSchemaProvider` by default); context values come from the schema's `mapContext((read, to) => ...)`, personal data
  masked. A writer that cannot write the format fails `logger.verify()` (called by the
  lifecycle) on a server; on a developer machine it writes text instead. The text line
  (`renderText`): `14:03:12.345  INFO   OrderService  order created  orderId=7  tenant=t1  3ms
http#4·ab12cd34`, line breaks of values escaped, no colors. Levels: env (`LOG_LEVEL`,
  `LOG_LEVELS`) < code (`setLevels`) < OTA (`logger.ota.setLevels(patch, { actor, reason })`),
  key by key (`*`, a name, `prefix.*`; `null` removes; invalid keys skipped and logged), longest
  match; `levels()`, `levelOf(name)`, `resetLevels(layer)`. While the lifecycle starts, lines
  wait until the setup is verified (at most 1000); the stop ends with `logger.flush()`;
  `logger.status()` counts lines. The core logs: a 5xx handler call at error, a 4xx one at
  debug, every call's duration at the level of its kind (unless `onDuration` is set), the
  lifecycle's start and stop, failing stop hooks, the config load (warnings and counts), config
  and log level OTA changes. `CallScope` gives `kind`, `contextId`, `contextPath` and `isPii`
  (leyyo/node's `asl` gives the first three; `isPii` comes in 2f-2).

- **Phase 2f-1c, PII, limits, errors and stacks** (`workspaces/core/src/log`): PII keys masked
  everywhere: a built-in list (`BUILTIN_PII_KEYS`), `LOG_PII_KEYS`, `logger.addPiiKeys`, and
  `logger.ota.setPiiKeys({ key: true | null }, { actor })` (OTA adds keys or removes its own,
  never the others); `logger.piiKeys()`. Known personal data values (`knownPii`): strings of 5
  characters or more that are not just digits, seen in a `@Pii`/`@Secret` field when
  `parseInput` reads it or when a DTO is logged, are masked also where they show up bare, for
  10 minutes (at most 10,000); since 2026-11-24 a value seen in a call masks only that call and
  its forks and goes with it, and only values seen outside a call or at startup mask the whole
  process. Contact data is masked without a key list (2026-11-22): a value
  that is an e-mail address or an international phone number (`+` and 8 to 15 digits) under any
  key, and the values under keys ending in `email`, `emailAddress`, `phone` or `phoneNumber`, in
  the shape of `@Pii`'s masks (`a***@mail.example`, `*********4567`); `email` and `phone` are in
  the built-in list. Size limits (`DEFAULT_LOG_LIMITS`: 8192 characters per string,
  100 items, 100 keys, depth 10, 65,536 characters of fields; `LOG_MAX_*`, `setLimits` once);
  a cut line carries `truncated`. Errors: `ERROR_LOGGED` marks an error once written (a hidden
  property, a WeakMap for frozen errors); a second line has only its head and `alreadyLogged`.
  An error keeps the ids of the call it was created in (`errorOrigin`, common-2287, 2026-12-28): a
  pointer in `ERROR_STATE` to one object per context (`CallScope.origin`), made at the first error
  of the call; never the values, which would keep the request alive. A line writes `error.origin`
  only where its own correlation id differs. Measured: the same time per error (3.2 µs), 73 bytes
  more on a live error, 8 on a call without one.
  Causes come from `$causes` or the `cause` chain (code, group, `alreadyLogged`; at most ten;
  cycles end it); `AggregateError` and `MultipleError` give `items`. Stacks drop
  `node:internal` frames and are shortened, each path kept 10 minutes (at most 5000): `~/` for
  the project's prefixes (`addStackPrefix`, `LOG_STACK_PREFIXES`), `$/` for `node_modules`
  (`LOG_STACK_COMPACT`, `setStackCompact`), `#letter/` for scopes (`addShortcut('m',
'mercedes')`, `LOG_SHORTCUTS`), `#_/` for `@leyyo`; `dist` and `src` dropped and extensions
  removed for the project and the scoped packages (`LOG_STACK_STRIP_DIRS`, `setStackStripDirs`).
  `logger.stackLegend()` is logged once at start.

- **Providers** (`workspaces/core/src/provider`; the leyyo `prv` rule): what runs the
  application (an HTTP framework, a WebSocket server) or does a local job for it (a log writer, a
  log schema) extends `Provider` (`area`, `tech`, `name`, `native`; `label` is `tech` or
  `tech:name`) and is set up with a chain: `XProvider.create(name?).<tech>(...).<area>(...)
.attach()` (Phase 3 step 1: constructors are protected; the setup class has only setup methods,
  each once, and `attach()`; the provider has no setup methods; a setup never attached stops the
  start). One provider per area unless the area holds several by name (`multiple`), some areas
  with a default. Areas are defined once with `provider.defineArea({ area, base, multiple,
requires, onAttach })`, which checks the class, a second provider or name and unknown areas;
  `provider.verify()` (at start) checks `requires` and unattached setups.
  `provider.get(Class, name?)` / `find(Class, name?)` give the provider typed; `report()` (`{ 'log-writer':
'console' }`), `print()` (the lifecycle prints it at start), `list()`, `areas()`. Log areas:
  `log-writer` (`LogWriterProvider`, default `ConsoleWriterProvider`) and `log-schema`
  (`LogSchemaProvider`, default `LeyyoSchemaProvider`). Remote systems (databases, caches,
  brokers...) are not providers; their shape (named instances, connections) is decided when the
  first one is built. The DI type of `container.provide` is now `ProviderSpec`.

- **Phase 2f-2, logging on Node** (`workspaces/node/src/log`): importing leyyo/node makes
  `StdoutWriterProvider` the default log writer (`provider.setDefault`; a writer the application
  defines stays) and adds the working directory as a stack prefix (`~/`). The stdout writer
  writes JSON or text, one line per record, buffered and written together on the next turn of
  the event loop (or past 64 KB), since Node writes to pipes synchronously; `flush()` and the
  process's `exit` write what is left. `asl.isPii(key)` comes from the `pii` rule of
  `defineAslRules`, and a value set under such a key is learned by `knownPii`. `handleUncaught()`
  (opt-in, once in the entry point): an uncaught exception or unhandled rejection becomes a
  `fatal` line, the writer is flushed (2 seconds at most), the process exits. A failed
  `lifecycle.start()` is logged as `application start failed` (`error`, `durationMs`) and thrown
  on; when nothing catches it the process exits with 1 without a second line or an uncaught trace
  (`$leyyoExitWhenUncaught`, 2026-11-27).

- **Phase 2f-3, ECS log schema** (`workspaces/log-ecs`, `@leyyo/log-ecs`, a package of its own):
  `EcsSchemaProvider` writes Elastic Common Schema lines, nested: `@timestamp`, `log.level`,
  `log.logger`, `message`, `tags`, the service (`service.name` and `version` from `systemInfo`,
  `service.environment` from `DEPLOY_ENV` or `NODE_ENV` only when set, `cloud.region`), `host`,
  `process` (`thread.id` is the context id), `event.duration` (nanoseconds), the error
  (`error.type`, `code`, `message`, `stack_trace`; its group as `ctx.errorGroup` and
  `event.category`: security → authentication, connection → network, developer →
  configuration) and `ctx.*` for the rest, JSON texts where there is no fixed field
  (`ctx.fields`, `ctx.params`, `ctx.causes`, `ctx.custom`). `mapContext` targets:
  `to.field('user.id' | 'organization.id' | 'url.path' | 'http.request.method')`,
  `to.label(name)` (keywords under `labels`), `to.extra(name)` (`ctx.custom`). `ECS_FIELDS` is
  the single list of fields; `buildTemplate()` gives the Elasticsearch component template (`ctx`
  never mapped dynamically).

- **Phase 2f-4, pino log writer** (`workspaces/log-pino`, `@leyyo/log-pino`, a package of its
  own; pino is its dependency and is re-exported with its types): `PinoWriterProvider` uses
  pino's writing machinery, not pino's logger: a line is exactly the schema's JSON, written to
  `pino.transport(...)` (several targets, worker threads) or `pino.destination` (stdout by
  default, a file path or descriptor, asynchronous unless `sync`), or to a given stream;
  `flush()` waits for it. JSON only. (pino's logger was tried first: with its own level field
  turned off it writes broken JSON, `{,"x":1}`.)

- **Phase 2g, policy** (`workspaces/core/src/policy`): record-level authorization.
  `@Policy(Order)` marks a class (injectable without `@Injectable`) as the policy of a record
  class and its subclasses; its methods carry `@Allow(...actions)` / `@Deny(...actions)` and
  take `(record, subject)`, returning a boolean or a promise of one. A matching deny wins, one
  matching allow is enough, no match denies. `policy.can` / `authorize` / `filter` (async; the
  subject is passed or read from the active call), `policy.for(Order)` for plain objects.
  `PolicySubject` is extended by module augmentation and holds environment facts too; the
  `@LoadSubject` check (callback set by the app, after authentication and permissions) writes
  `SUBJECT`. A denial is `PolicyDeniedError` (403, group `security`,
  `leyyo.core.policy.denied`, params: action and policy), logged at info with the `security`
  tag; decisions are logged at debug. `@Authorize(action, { list, record })` checks the
  handler's result: a record must be allowed, a list is filtered (`list: 'deny'` refuses it as
  a whole). Developer errors: no policy, no subject, a rule without a boolean; a second policy
  for the same record class fails as it is applied. Policies are kept as `@Policy` is applied
  and read on every call, so a policy loaded later is seen at once.
  Moved to `@leyyo/security` on 2026-11-11.

- **Phase 2h, field rules, decorator conflicts, end of the setup** (`workspaces/core`):
  - Field rules (`pipeline/access.ts`): `@CanView` / `@CanSet` / `@CanUpdate` / `@CanClear` and
    `@DenyView` / `@DenySet` / `@DenyUpdate` / `@DenyClear`, each `{ permission?, role?, group? }`
    (one value needed). A rule matches when the caller holds any value; stacked allows must all
    match; a deny wins; a field without rules for an operation is open. A write is exactly one of
    set (was empty), update (had another value), clear (becomes empty); a role with only `set`
    fills a field once. `fieldAccess.check` / `authorize(Dto, previous | undefined, input,
caller?)` (403 `FieldAccessDeniedError`, group `security`, only field names);
    `fieldAccess.canView` / `viewerOf`; responses (`transform(..., 'response')`, also nested
    DTOs) leave out fields the caller may not see, logs keep them. The caller comes from
    `PERMISSIONS`, `ROLES`, `GROUPS` (the handler passes them; elsewhere the call scope).
    `@Key` marks key fields and conflicts with every field rule.
    The field rules moved to `@leyyo/security` on 2026-11-11; `@Key` stays (`pipeline/key.ts`).
  - Decorator conflicts (registry): `def.conflicts(...)` takes definitions, decorator functions
    or FQNs; an FQN holds once that decorator is defined (`registry.unresolvedConflicts()` lists
    the others), aliases are covered, the table is symmetric (`registry.conflictsOf`). Checked
    when a class is linked (at definition with a class decorator, at the first query
    otherwise), for the known classes when a pair is added, and in `registry.check()` (the lock
    and again before `running`). `leyyo.core.decorator.conflict`.
  - End of the setup: the setup is over when the lifecycle reaches `running`. `setupError()`
    gives a `DeveloperError` before and a `LateSetupError` (a `DeveloperError` with the same
    code) after; requires-class, conflicts and policy duplicates use it. The start waits for
    `lifecycle.defer(() => import(...))` and for units loaded during the start, then checks the
    classes again (`registry.check()`).
  - OTA: `OtaError` is split into `OtaRejectedError` (422, group `validation`: unknown section or
    field, a field without `@ConfigKey` or with `ota: false`, an invalid value; nothing changed) and `OtaRolledBackError`
    (a listener failed, everything was put back; the listener's error is the cause).
    Both moved to `@leyyo/app-config` on 2026-11-11.

- **Phase 3-1, provider setup chain**: every provider is set up with
  `XProvider.create(name?).<tech>(...).<area>(...).attach()` (see Providers above): console
  (`.console`), stdout (`.stdout`), pino (`.pino`), the `leyyo` and ECS schemas; the log areas'
  Leyyo options are `.writer({ textFormatter })` and `.schema({ context })` (the context mapping
  is set up once, no `mapContext` on the provider any more).

- **Phase 3-2, generic DTOs** (`workspaces/core/src/pipeline`): `@Dto({ params: ['T'] })` declares
  type parameters (unique PascalCase); fields use them (`@Field('T[]')`, `'Map<string, T>'`).
  A use gives the arguments: `'velo.Page<velo.OrderDto>'` or `generic(Page, OrderDto)`;
  cast, check, validators (with paths such as `$.items[0].name`) and pipes run with them,
  arguments nest, a missing one is `leyyo.core.type.arity`. A subclass fixes parameters with
  `@Dto({ bind: { T: OrderDto } })` (TypeScript's `extends Page<OrderDto>` is not visible at run
  time; ts-morph will write it in Phase 4). Mapped types keep the open parameters of their
  bases. `genericsOf(cls)`, `substituteType(node, bindings)`.

- **Phase 3-3, HTTP** (`workspaces/http`, `@leyyo/http`, one package with two entry points):
  - The contract (`@leyyo/http`, also in browsers; ESLint keeps `node:*` and the server out):
    `@HttpApi(path)`; `@Get` / `@Post` / `@Put` / `@Patch` / `@Delete` (aliases of
    `leyyo.http.Route`, endpoints of both `http` and `http-client`); field sources `@Path`,
    `@Query`, `@Header(name?)`, `@Body`, `@Upload({ maxSizeBytes, types, maxCount })` (one per field,
    through the conflict table); `@Status`, `@Throws(...errors)`; `contract(input)` as the body
    of contract methods; `HttpFile` (the web's Blob/File shape, type `leyyo.http.HttpFile`, only
    name/type/size in logs); `HttpList<T>` (generic DTO) and `PageQuery` (`limit`/`offset` in
    the query, corrected into 1..100 and 0.., never refused); `routesOf(cls)`.
  - The server (`@leyyo/http/server`): `@Controller(options?)` (extends a contract or gives its
    own path); the `http-server` area (`HttpServerProvider`, `HttpServerSetup` with
    `.http({ port, host, contextPath, bodyLimitBytes, uploadLimitBytes })`); `httpServer.mount()`
    compiles every route once (duplicate routes, unknown path parameters and controllers
    without a server are setup errors) and `HttpServerHost` mounts and listens on ready, closes
    on drain. A field without a source comes from the query (GET, DELETE) or the body (POST,
    PUT, PATCH), or from the path when the route has its name. Statuses: `@Status`, else 201
    for POST, 204 for an empty result, 200. A list output (`HttpList.type(OrderDto)`) is sent as
    `{ items, pagination }`, with no paging headers. `Correlation-Id` is read into the call
    scope and written back. `HTTP_REQUEST` / `HTTP_RESPONSE` (status and headers) tokens.
    Errors before a handler (no route, body too large or unreadable) answer with the same
    public body (`errorReply`). `MemoryHttpProvider.inject(...)` answers without a network.
  - Core: endpoints may run in several contexts; `builtin` and `toNode` are public.

- **Phase 3-4, HTTP server providers** (`workspaces/http-express`, `@leyyo/http-express`;
  `workspaces/http-fastify`, `@leyyo/http-fastify`; each installs and re-exports its framework):
  `ExpressProvider.create().express({ settings }).http({ ... }).attach()` reads bodies itself
  (JSON within `bodyLimitBytes`, multipart with busboy within `uploadLimitBytes`; query parser
  `simple`); `FastifyProvider.create().fastify({ ... }).http({ ... }).attach()` lets Fastify parse
  JSON (its `bodyLimit` overridden by Leyyo's, with a warning) and `@fastify/multipart` the
  forms; its not-found and error handlers answer with Leyyo's error body. Uploads become the
  global `File`. Both pass one shared suite (`workspaces/http/test/server-suite.ts`) against a
  real port with `fetch`: path, query, body and header input, statuses, list headers, the
  correlation id, handler errors, 404, invalid JSON (400), a body too large (413), multipart
  uploads and their limits.

- **Phase 3-4b, lighter and serverless HTTP servers**:
  - `@leyyo/http/server` now holds what providers share: `readBody` (JSON within
    `bodyLimitBytes`, multipart with busboy within `uploadLimitBytes`; busboy moved here from
    the Express provider), `HttpRouter` / `parseQuery` for providers without a router, and
    `HttpFunctionProvider` for function platforms (no port; `dispatch` answers one request;
    `startFunction()` starts the application once, on the first call). `MemoryHttpProvider`
    is built on it.
  - `@leyyo/http-node` (`NodeHttpProvider`): `node:http` without a framework, for containers
    (Cloud Run, Container Apps, App Runner, Serverless Containers, SAE).
  - `@leyyo/http-aws-lambda` (`AwsLambdaProvider`): API Gateway payload 1.0 and 2.0, function
    URLs and ALB (status text, URL-encoded query, multi-value headers); `export const handler =
AwsLambdaProvider.handler()`; the Lambda request id is the correlation id of a request
    without one; shutdown hooks are not guaranteed (no signal from Lambda).
  - The shared suite runs over the network or, for function providers, through a sender that
    builds the platform's event from a web `Request` (`serverSuite(file, attach, send)`).
  - Next (Phase 3-4c): Azure Functions, Google Cloud Functions, Yandex Cloud Functions,
    Alibaba Function Compute; cloud providers' classes carry the cloud's name
    (`AzureFunctionsProvider`, `GoogleFunctionsProvider`...).

- **Phase 3-5, config by section path** (core `config`, node `fileSource`): a config server and
  the JSON files send values by section path and key, always two levels:
  `{ "mrp.work-orders": { "timeout": 34 } }`. `@Config(fqn, { prefix, path, keyCase })`: `path`
  is the root key (never derived from `prefix`); `@ConfigKey()` (the field's name in the
  section's `keyCase`: `as-is` by default, `kebab`, `snake`, `upper-snake`; the default for all
  sections with `config.configure({ keyCase })`) or `@ConfigKey('max-batch')` marks the fields
  read below it. A `@ConfigKey` field is read from the server and the files and changes through
  OTA, unless `ota: false`; `otaTransform(next, current)` runs on OTA values before their type
  and validators (and may refuse). `@Ota` is gone. OTA takes the server's shape
  (`config.ota.apply({ 'mrp.work-orders': { timeout: 40 } }, ...)`). Layers decide between an
  environment key and a path key of the same field (defaults < files < environment < remote <
  OTA). Setup errors: `no-path`, `duplicate-path`, `duplicate-config-key`, `invalid-path`,
  `invalid-key`. A fork of a section with `@ConfigKey`s gives its own path. JSON types are kept
  (lists are arrays). `flattenConfig` turns the two levels into `<path>.<key>` keys.
  On 2026-11-11 `ota: false` became `@Sealed`, `otaTransform` became `validate` (it checks, it
  never changes a value), and changes while running moved to `@leyyo/app-config`.
- **Node.js only, leyyo/node merged into leyyo/core** (the leyyo `web` rule: front ends use no
  decorators, DI, reflection or lifecycle of the backend; their framework gives them these, and
  in the long run they share only types). leyyo/core is `x-be-component`; the browser ban of its
  ESLint block and of the HTTP contract is gone. The context (`asl`), the config sources
  (`envSource`, `fileSource`), `systemInfo`, the stdout writer and `handleUncaught` moved into
  `workspaces/core/src` (`asl/`, `config/`, `log/`); importing leyyo/core installs them as
  leyyo/node did. Their tests are core's `[20]` (asl), `[21]` (config sources) and `[22]` (logging
  on Node). The core still reaches them through its hooks (`setCallScope`,
  `provider.setDefault`, `config.useSources`); removing these indirections is left for later.
  Packages and READMEs no longer name leyyo/node.
- **leyyo/http renamed to leyyo/server** (`workspaces/server`, `@leyyo/server`, one entry point):
  the HTTP contract and the server (`@Controller`, the http-server area, `readBody`, the router,
  `HttpFunctionProvider`, `MemoryHttpProvider`) are exported together; `@leyyo/http/server` is
  gone. Error codes and FQNs keep `leyyo.http.*` (they name HTTP, not the package). The router
  caches its results per router (at most 1000, least recently used dropped, cleared by `add`);
  `parseQuery` caches parsed queries the same way and gives every caller its own copy. The
  provider packages keep their `@leyyo/http-<tech>` names until they move to leyyo/server-mono
  (Express, Fastify, AWS Lambda; `http-node` stays here).
- **Providers split** (the leyyo `prv.3.1`, `prv.2.9` and `mon.11.2` rules): the http-server area's
  packages are `@leyyo/server-<tech>`, a cloud has one package per area (`@leyyo/server-aws`).
  `@leyyo/http-node` is `@leyyo/server-node` (`workspaces/server-node`) and stays here; Express,
  Fastify and AWS Lambda moved to leyyo/server-mono as `@leyyo/server-express`,
  `@leyyo/server-fastify` and `@leyyo/server-aws`, installing `@leyyo/core` and `@leyyo/server`
  from the registry. The shared provider tests are `serverSuite` of `@leyyo/server-testing`
  (Vitest is an optional peer dependency of `@leyyo/server`). Test runs are quiet: test workers
  write nothing to stdout (`vitest.setup.ts`).
- **No providers in the core** (the leyyo `prv.5.5` rule): `ConsoleWriterProvider`,
  `LeyyoSchemaProvider` and `StdoutWriterProvider` are gone, and so is the pool's default
  mechanism (`setDefault`, `instance()`). Without an attached writer the logger writes to the
  console itself (`console.log`, `console.warn`, `console.error`); without a schema JSON lines
  have the core's own `leyyo` shape, which maps no context values. `logger.writer` and
  `logger.schema` are `undefined` until a provider is attached; `$testCapture` no longer goes
  through the pool. Tests clear an area with `provider.$testClear(area)` (was `setSlot`).
  `@leyyo/log-pino`, `@leyyo/log-ecs` and the stdout writer (`@leyyo/log-stdout`) live in
  leyyo/log-mono. Test workers no longer need stdout turned off (`vitest.setup.ts` is gone): Vitest
  captures console output.
- **The HTTP server left too**: `@leyyo/server` (the contract, the server, the router, the
  function platforms, `@leyyo/server/testing`) and `@leyyo/server-node` moved to
  leyyo/server-mono, next to the other HTTP server providers (`workspaces/base`,
  `workspaces/node`). This repository holds `@leyyo/core` and the playground; a transport's base
  package lives in its own monorepo with its providers, the core stays transport-agnostic.
- **HTTP errors** (`workspaces/core/src/errors/http.errors.ts`, ported from
  `components/http-error`): `HttpError` (no status, for `instanceof` and as a fallback) and one
  class per assigned 4xx and 5xx status (RFC 9110 names: `ContentTooLargeError`,
  `UnprocessableContentError`; non-standard statuses such as 418 or the nginx/Cloudflare ones are
  left out), each with `@ErrorDef` (no code: the class name and FQN tell it apart; the reason phrase as message;
  401/403/407/511 in the `security` group, 422 in `validation`, 502/503/504 in `connection`).
  `HTTP_ERROR_CLASSES` maps statuses to classes, `httpErrorRegistry.find(status)` looks one up. A
  case of its own subclasses the matching class and inherits the status. `PolicyDeniedError` and
  `FieldAccessDeniedError` extend `ForbiddenError`, `RuleViolationError` extends
  `UnprocessableContentError`.
- **No codes but on developer errors**: errors are told apart by class, name and FQN. `@ErrorDef`
  has no `code` option and the error pool finds classes by FQN and name only; only
  `DeveloperError` keeps its key in `$code`, and logs write `code` for developer errors only. A
  check names the error class it throws (`defineCheck({ failure: ForbiddenError })`; the security
  checks throw `UnauthorizedError` and `ForbiddenError`), a timeout is `HandlerTimeoutError` (504,
  extends `GatewayTimeoutError`), a circular output a developer error, and hidden 5xx answers carry
  no code. Texts are looked up by the developer error's key, the validator of a rule violation
  (`rule`), the FQN, then the name; revived errors by name. Defaults of an error class are static;
  a constructor only builds message and params (`CONTRIBUTING.md`).
- **One copy per process** (`workspaces/core/src/registry/package-guard.ts`): `packageGuard.register(name)`
  sets `Symbol.for('<name>/registry')` on `globalThis` and throws a developer error
  (`leyyo.core.package.duplicate`) when a copy is already there, also of the same version.
  leyyo/core registers itself in `src/leyyo/guard.ts`, imported right after the polyfill, so a second copy
  fails before it reaches the shared registries. Every other leyyo package registers itself the
  same way. `createTestStage()` gives a store of its own to `$testStage` / `$testUnstage`. A
  driver built on another driver gives `buildsOn` (`register(name, import.meta.url, { buildsOn })`);
  `attachGuard` skips the frames of that chain (`chainOf`) as one creator, and a driver whose setup
  overrides the pool's `attach()` lists the pool's package too.
- **Requests of leyyo/doc-mono and leyyo/rule-mono, first part:** a repeated decorator
  (`repeat: 'multiple'`) with `inherit: 'override'` keeps every use of one class and hides only
  the parents' entries; `defineValidator` / `definePipe` take `validate(options)`, run where the
  decorator is used; `classOfNode` is public. Still open: a pipe mode chosen at use.
- **Named properties and rule scopes** (`workspaces/core/src/pipeline/scope.ts`, `rules.ts`):
  `ValidatorSpec`, `PipeSpec` and `TypeDef` take `properties`, functions by kebab-case name that
  give a part of another tool's view, the first being `json-schema`, read through `fieldsOf` and
  `resolveType(name).properties`. A rule's function gets its options and the owner, field, scope,
  the type it sees and the direction (`input` / `output`); a type's gets its arguments and the
  direction. The built-in types, enums and literals, `Port`, `Url`, `Email` and `Secret`
  (`writeOnly`) give theirs; `Host` gives none. Every validator and pipe has a scope chosen at
  use: `@MinLength(3)` (`self`), `.items(3)` (each item of an `Array`, `List`, `Set`), `.keys(3)`,
  `.values(3)` (of a `Map`, `Record`). Each scope is a decorator of its own (`<fqn>.<scope>`), so
  `@MinLength(2) @MinLength.items(3)` stand together; `FieldValidator` / `FieldPipe` carry
  `scope`. A validator checks each part with its own path (`$.tags[1]`, `$.labels(k:0)`), a pipe
  changes each part keeping the collection's kind (`REMOVE` drops the part). A spec limits its
  scopes with `scopes` (`Secret` is `self` only; another one throws
  `leyyo.core.rule.scope-not-allowed`), and a field without such parts fails with
  `leyyo.core.rule.scope-mismatch` when its fields are built. `scopeNodeOf(node, scope)` gives
  the type a scope sees. Nested scopes (items of items) are not planned (the user, 2026-12-24): a class for the inner row takes the rule.
- **`$leyyo` views** (leyyo `nam.1`): methods and getters that only leyyo packages call sit
  behind one `@internal` getter per object, `$leyyo`, typed `<Class>Leyyo` and kept in a private
  field, delegating to private `#` members: `registry.$leyyo.apply` / `defineSystem` /
  `defineAs` / `adopt` / `addConflicts` / `addClearRule` / `markClosed`, `def.$leyyo.runValidate`
  / `runOnDecorate` / `runReplace` / `hasOwnWork()` (a middleware definition adds `enforce`),
  `container.$leyyo.provideLate` / `injectFor` / `hide` / `reveal` / `forget`,
  `lifecycle.$leyyo.track` / `unitTiming()` / `join` / `leave`, `provider.$leyyo.attach` /
  `track` / `untrack`, `logger.$leyyo.attachWriter` / `attachSchema` / `hold` / `release`, the
  writer's `$leyyo.accept`, the schema's `$leyyo.mapRecord`, `asl.$leyyo.markPii` / `freeze`,
  `catalog.$leyyo.add`, `ruleSets.$leyyo.noteUnbound`, the handler context's `$leyyo.setInput`
  (1 Nov; the legacy `ShiftSecure` / `$secure` mode switch under the `$leyyo` name). Exported
  functions keep the prefix: `$leyyoAslFieldsWhere`, `$leyyoUncaughtHandler`.
- **`http-client` area**: listed in `BUILTIN_PROVIDER_AREAS`; its base package and the axios provider
  live in leyyo/http-mono (`@leyyo/http`, `@leyyo/http-axios`).
- **`@leyyo/common-http`** (`workspaces/http`): the HTTP contract moved here from leyyo/server-mono:
  `@HttpApi`, the route and source decorators, `@Status`, `@Throws`, `contract()`, `HttpList`,
  `PageQuery`, `HttpFile`, `routesOf` and the new `sourcesOf` (the default source of every field).
  The server serves it (incoming), the remote client of leyyo/http-mono calls it (outgoing).
- **Dynamic rule options** (`workspaces/core/src/pipeline/dynamic.ts`): `dynamic(() => value)`
  makes an option of a validator or pipe a value read when the rule runs, at the top of the
  options or inside a plain options object or array:
  `@MaxLength(dynamic(() => config.get(OrderConfig).titleMax))`. Its type is the value's, so the
  rules of leyyo/rule-mono take it unchanged. `FieldValidator.options` / `FieldPipe.options`
  read it (checks, pipes and named properties alike); the rule's `validate` runs on the value
  read, not when the class is defined; within a context the value is read once per field rule
  (`asl.memo`). Synchronous only, like the rules.
- **Rules outside a DTO** (for `@leyyo/rule-assert`): `ruleOf(decorator)` tells what a decorator
  made by `defineValidator` / `definePipe` applies (`kind`, `spec`, `options`, `scope`);
  `checkRule(MinLength(3), value, { path })` runs a validator on a value and answers its
  `RuleViolationError`s (one per broken item, key or value for a scoped rule; dynamic options
  read now). `WalkOptions.path` (so `cast`, `assertType` and `parseInput`) sets the root path:
  every issue and violation is reported below it (`$.order.lines[0].qty`).
- **Rules (the ruler)** (`workspaces/core/src/registry/rule.ts`), the legacy `@leyyo/ruler` redone
  for TC39, where decorators that do their own work cannot be copied onto another class:
  `defineRule(fqn, (params, Base) => class extends Base { ... })` makes a parametric base class
  whose decorators (routes, fields, injections) the classes that extend it inherit
  (`class OrderController extends Crud({ ... }) {}`); `rules(A(), B())` combines several, each
  built on the ones before it (the `@Mixin` of the plan); `rulesOf(cls)` lists the rules of a
  class. `Preset(Field('text'), MaxLength(200))` is many decorators as one, in written order,
  chaining replaced methods, accessors and field initializers. `@IgnoreRules(Get, Output)` /
  `@IgnoreRules()` drops decorators one member inherits (a member-level `ClearProto`). Not ported:
  the rule hub that built classes from option objects (a rule is code), `@RuleType` (types come
  from `@Field` / `@Output`) and parameter rules (no parameter decorators in TC39). Ready-made
  rules such as a CRUD controller belong to the packages of their decorators. The instance rules
  of a class, ported from the old core (2026-11-21): `@StaticClass` (never created,
  `leyyo.core.class.static`), `@Singleton` (created once, `leyyo.core.class.singleton`; for a class
  outside the container with its one exported instance) and `@FinalClass` (a subclass refused when
  it is created, `leyyo.core.class.final`; the language has no hook at `extends`). Each replaces
  the class with a guarded subclass of the same name (`linkReplacement`).
- **Overrides** (`workspaces/core/src/di/override.ts`), the legacy `@leyyo/overrider` redone: a
  library marks what an application may write again with `@Overridable()` (methods, getters,
  setters, `accessor` fields; on the class, every public member), and
  `@Overrider(PriceService) class MyPriceService extends PriceService { ... }` replaces the class
  wherever the container, `inject` and the registry resolve it (`linkReplacement`). Checked when
  the class is defined: `leyyo.core.override.not-extending`, `.not-overridable` (a member that is
  not `@Overridable`), `.twice` (one overrider per class). An `@Injectable` target makes the
  overrider injectable with its scope and eagerness; the overrider gets no FQN of its own (names
  lead to the target, which leads to it; `getFqn` of the overrider answers the target's), and
  `container.classesBy(def)` lists an overridden class once, so a host mounts a job or a listener
  once (common-1592). `overridesOf()` lists them; the start logs them once
  and warns for an overrider that writes no member (`leyyo.core.override.empty`, silenced by
  `@Suppress` on the overrider). Plain fields cannot be overridden (no
  instance exists when the class is checked; use `accessor`); static members are out of scope; a
  hand-written `new PriceService()` still makes the original.
- **Correlation header** (`workspaces/core/src/asl/correlation.ts`; its config section in
  `src/config/correlation.config.ts`): `CorrelationConfig`
  (`CORRELATION_HEADER`, `Correlation-Id` by default; `CORRELATION=off` turns the header off,
  the context keeps its id for the logs) and `correlation` for every transport:
  `fromHeaders(headers)` (any case, well-formed ids only: word characters, `.`, `:`, `-`, at most
  128), `toHeaders(headers)` (the active context's id) and `header`; `correlation.configure(...)`
  in code wins over the environment. leyyo/server-mono and leyyo/http-mono move to it from their
  own constants. Replaces the legacy `hdr-correlation` (several accepted names and a send name are
  now one configurable name).
- **`@Cookie(name?)`** in `@leyyo/common-http`: a field source like `@Header`, its `key` the cookie
  name as given (case-sensitive), the field name by default; a bad name is
  `leyyo.http.invalid-cookie`, a second source on the field the usual conflict. leyyo/server-mono
  reads it (and writes cookies); the remote client of leyyo/http-mono decides whether it sends it.
- **Call language and error texts** (`workspaces/core/src/asl/language.ts`): `callLanguage` (the
  context field `leyyo.core.Call.language`, propagated): `set(tag)` takes the tag the language
  policy accepts (`leyyo.core.language.invalid` otherwise) and writes it as the locale
  (`leyyo.core.Call.locale`) and its language subtag as the language; `value` (falls back to
  `default`, `en` unless `setDefault`), `given`, `locale` (falls back to `value`).
  `languagePolicy` (`asl/language-policy.ts`, 2026-11-14): `accept(tag)`, `negotiate(header)`,
  `languageOf(tag)`; the default takes ISO 639-1 languages only (`tr-TR` → `tr`), a locale package
  (`@leyyo/i18n-locale`) calls `use(policy)` once (`leyyo.core.language-policy.repeated` for a
  second). `setLocale` is gone: `set` is the one entry point. `errorI18n.use(source)` sets the process's `ErrorI18nSource`;
  `errorI18n.localize(error, language?)` answers the message in the call's language, the error's
  own message without a text. `@leyyo/caller-language` (leyyo/caller-mono) writes the language,
  the error answers of leyyo/server-mono read it.
- **Package assets** (`workspaces/core/src/registry/package-assets.ts`): `packageGuard.register(name,
import.meta.url)` adds the `assets` folder next to a package's guard file (next to `leyyo/` for
  `src/leyyo/guard.ts`, `guardFolder`); the application's is
  `assets` next to its main script (`packageAssets.useAppDir`). `read(kind, file?)` gives the JSON
  files in layers (packages as registered, then the application); `watch(kind, listener)` watches
  the folders (a ConfigMap update swaps a link), once per burst.
- **Settings** (`workspaces/core/src/config/settings.ts`): `@Settings(fqn)`, a second stereotype
  next to `@Config`: never the environment, no `@Secret` (`leyyo.core.settings.secret`), a default
  in code for every field (`leyyo.core.settings.no-default`). Layers: code < the packages'
  `assets/settings/default.json` < the application's < settings servers (`useRemote`,
  `loadRemote`) < OTA (`settings.ota.apply`); objects merge, lists replace. Every change is all or
  nothing, notifies `onChange` listeners (a failing one rolls it back) and leaves an audit entry.
  The lifecycle loads them at `config`, the servers at `bootstrap`, and watches the files while
  running. Decided on 2026-11-06: the settings server is the config server (Phase 5).
  On 2026-11-11 settings servers, OTA, watching the files, the audit and the listeners' runs moved
  to `@leyyo/app-config`; the core keeps `@Settings`, `settings.get`, the files,
  `settings.load({ values })`, `settings.onChange` (registration, like config) and
  `settings.$leyyo.useChanges()`.
- **`@leyyo/common-testing`** (`workspaces/testing`): `MemoryHub.create()`, the other side of a hook
  transport in memory: it answers requests, takes what is sent and publishes to several services and
  pods, copied through JSON; messages can be held, reversed or refused (`isDown`).
- **`@leyyo/common-i18n`** (`workspaces/i18n`): `i18n.find(root, key, { language, params })` over
  the `assets/i18n/{language}.json` files (packages, then the application), text servers and OTA;
  the call's language, then its base; variations are keys of their own; objects below a root
  group keys (`property.title`), `i18n.entries(root)` lists a root. On import it becomes the
  `errorI18n` source: an error class's FQN `a.b.Name` is the text `Name` of the root `a.b.error`.
- **Stereotypes** (`workspaces/core/src/registry/stereotype.ts`): the role a class or definition
  plays, given by its decorator or definer, never by the developer. `registry.define({ stereotype })`
  gives one to the classes a class decorator is put on (aliases keep it); `@Injectable` → `service`,
  `@Dto` and classes with fields → `dto`, `@Config` → `config`, `@Settings` → `settings`, `@Overrider` → `overrider`, every
  error class with an FQN → `error`, `defineEnum` / `defineLiteral` / `defineType` → `enum`,
  `literal`, `type`, every decorator definition → `decorator`, `defineValidator` / `definePipe` →
  `validator`, `pipe`, the three kinds of middleware → `enricher`, `check`, `interceptor` (no
  `middleware` stereotype, no `guard`: a check is one), `defineHost` → its `stereotype` (`host` by
  default; transports give `controller`, `listener`, `scheduler`), `defineRule` → `rule`,
  `defineAslRules` → `asl`, `defineUnit` → `unit`, an attached provider → `provider` with its area.
  Two levels: a kind and a sub-kind (`dto:partial`, `pick`, `omit`, `intersection` from the mapped
  types; `provider:http-server`); a kind that lists its sub-kinds checks them
  (`leyyo.core.stereotype.unknown-sub`), others add theirs with `stereotypes.defineSub('dto',
'entity')`. `overrides` settles two roles on one target (`config` over `dto`, `host` and
  `overrider` over `service`); any other second role is `leyyo.core.stereotype.conflict`.
  Packages add kinds with `stereotypes.define` and a `StereotypeMap` augmentation;
  `@leyyo/common-http` adds `contract` (`@HttpApi`, suffix `api`: `order.api.ts` / `OrderApi`). Queries: `of`, `is`, `list(kind?)`,
  `report()` (logged at start), `kinds`, `info`, `subsOf`. Info per kind (`suffix`, `folder`,
  `hasTexts`) is for `leyyo generate`, `doctor`, the `txt` check and the listings.
  Owners elsewhere: `repository` (suffix `repo`) and `dto:entity` (leyyo/entity-mono 4.1.22);
  asked for: `remote` (leyyo/http-mono), `controller` (leyyo/server-mono), `listener` and
  `producer` with the event transport (leyyo/broker-mono has `broker:<driver>` for its brokers).
- **Call fields** (`workspaces/core/src/asl/call.ctx.ts`): what a call knows about itself, small
  values under OpenTelemetry names, never propagated. `callHandler.name` and, when the call ends, `isOk`, `errorType`,
  `errorStatus` (written by `compileHandler` inside the call's context), `appCall.stage` (the lifecycle), `messaging` (`system`, `destination`,
  `group`, `messageId`, `attempt`; one set for brokers, pub/sub, NATS and IoT, all in an `event`
  context), `cliCall` (`command`, option names only, `isInteractive`, `exitCode`). Transports add
  their own sets (`http`, `graphql`, `ws`, `grpc`, `cron`, `faas`); a fork inherits the parent's
  values and writes its own over them; outcomes are written at the end. `setAll` on every rule set
  checks every value first and writes none when one fails (`isFrozen` on the `$leyyo` view of
  `asl`). `HandlerContext.setLocal` keeps big objects (request, message, connection) in the handler
  context only, out of the async local storage (`ctx.6.1`).
- **Stream results** (`handler/compile.ts`): a handler that returns an async iterable gives
  `{ ok: true, body: undefined, stream }`; every item goes through the output pipeline, every step
  runs in the call's context (bound when the stream is made), and the call's outcome, failure log
  and duration come when the stream ends, fails (a `BaseError`) or is stopped. For gRPC server
  streams, GraphQL subscriptions, WebSocket and server-sent events.
- **Stream inputs** (`handler/compile.ts`, `CompileOptions.streamInput`): a handler compiled with
  it takes an async iterable as its raw input (gRPC client and bidi streams); each item goes through
  the input pipeline when it is read (`@Input` is the type of an item), and a bad item fails the
  call with the unary input's error. Without the option an iterable input is refused as before.
- **Config on demand and aliases** (`workspaces/core/src/config`), for the drivers of the data
  source repos (the leyyo `dsr` rule): `@Config(fqn, { prefix, onDemand: true })` is skipped by
  `config.load()` and built on its first read (`config.get`, `isEnabled`), all problems at once
  (`ConfigLoadError`); a section named by `.configure(ref)` (`sourceSettings.of`) is demanded
  (`config.$leyyo.demand`), and `lifecycle.start()` builds it with every other section in one pass
  (`$leyyo.loadForStart`) before the first driver opens, so one `ConfigLoadError` names every
  missing key (2026-11-27); its secrets are cleared then; once read, `load` and `loadRemote` rebuild it;
  a fork keeps `onDemand`. `@Alias('PGHOST', ...)` gives a field other environment keys, full keys
  without the prefix, read in order when its own key is not set: shared by several fields or
  another field's own key, never followed further; the key itself wins, a different alias value is
  a warning (names only); `report()` gives `alias`; aliases count as known keys; a cleared alias
  keeps its value inside the engine for the fields that share it. `@Config(fqn, { prefix,
fallback: 'SQL_PG' })` gives every non-secret field the key of that prefix as its last alias (a
  fork for a driver built on another driver; `invalid-fallback` for a bad or its own prefix). Secrets never move through
  aliases: a `@Secret` field has none (`secret-alias`) and no alias names a secret's key
  (`alias-to-secret`); names are checked at decoration (`empty-alias`, `invalid-alias`,
  `repeated-alias`). `ConfigRef<T>` (an FQN, the class or an arrow returning it) and
  `config.classOf(ref)`, which resolves it before the load (`unknown-ref`). A section read after the load now clears its keys like a loaded one.
- **Settings of data sources** (`workspaces/core/src/config/source-settings.ts`), for the setups of
  the data source repos (the leyyo `dsr` rule): `sourceSettings.of(value, ownConfig, { area, name },
defaultName)` turns what `.configure(...)` takes into `SourceSettings` (the options, or a
  reference to the driver's config, read under the instance's name: the own section for the
  default name, a fork made once with the name in its prefix and FQN for another);
  `sourceSettings.read(settings, owner)` gives the options or the section's values after the load
  (`leyyo.core.config.no-config`, `leyyo.core.config.wrong-config`, the area in their params).
- **Traces** (`workspaces/core/src/asl/tracing.ts`, 2026-11-09): `tracing` plugs in one tracer
  (`CallTracer`); `compileHandler` starts a span after the transport's `prepare` and ends it with
  the outcome, the GraphQL engine one per operation. Its attributes are the call fields whose rule
  names an OpenTelemetry `attribute` (never `pii`), the kind and the correlation id.
  `propagation.toHeaders` / `fromHeaders` carry `traceparent`; the caller's is the parent of the
  first span of the call only. Log lines carry `traceId` and `spanId` (ECS `trace.id`, `span.id`).
  The tracer is `@leyyo/app-otel` of leyyo/app-mono: OTel SDK 3, the instrumentations of
  `auto-instrumentations-node` (sync loader hooks of `import-in-the-middle`), the OTLP exporter and
  the `OTEL_*` keys; metrics stay on the Prometheus endpoint, which the Collector scrapes.
- **Health checks, metrics and drain needs** (`workspaces/core/src/infra/`, 2026-11-16):
  `healthChecks` (`register`, `has`, `isReady`), `metricFactory` (`createCounter`,
  `createHistogram`, `createGauge`) and `drainNeeds` (`need`), each with `use(backend)` (one
  backend; `taken` for another one), `isOn` and `$testReset`; no-ops without a backend, and what
  came before a backend is handed to it when it is plugged in. `@leyyo/app-infra` plugs in its
  `health`, `metrics` and `shutdown` when it is imported, so the packages of the outside systems
  stop importing it (`prd.3.5`); `testTool.infra()` is their recording fake.
- **Connections opened on first use** (`workspaces/core/src/provider/connections.ts`,
  2026-11-27): `ConnectionDirection` (`inbound`, `outbound`, `mixed`, the default) and `isEager` in
  the `ConnectionSpec`; `connections.register(spec)` makes a connection known without opening it,
  `connections.start(spec)` opens it only when `shouldOpenAtStart` (eager, inbound, or with an
  inbound user: `use(user, 'inbound')`), else it stays idle (`isIdle`) until
  `Connection.ensureOpen()`, which shares one open among concurrent first uses. An inbound user of
  an outbound connection is `leyyo.core.connections.inbound-on-outbound` (`assertInbound` checks
  it without opening at start). A health check whose connection is idle does not run and answers
  `UP` with `{ connection: 'idle' }` and `HealthCheckSpec.idleDetails`.
- **One name for logs and traces** (2026-11-09): `callAttributes` reads the call fields whose
  rule names an `attribute`; the logger writes them to every line (`LogRecord.attributes`, ECS
  fields typed in its template) and `tracing` to the span, with `ctx.kind` and
  `ctx.correlationId` in both. `mapContext` of such a field is `leyyo.core.log.attribute-mapped`.
- **Developer errors that guide** (2026-11-09): `DeveloperError.where` is the line of the
  application's code (the first stack frame outside leyyo and `node_modules`, or the `where`
  param); the `hint` and `fix` params say why and how to fix it; the text log prints the three
  under the error, the JSON log keeps them (`LoggedError.where`). The newcomer errors of the core
  have them; since 2026-11-09 every developer error of every leyyo repository does (about 830).
- **HTTP client providers and pool** (leyyo/http-mono, 2026-11-09): undici, got, ky, superagent
  and the `fetch` of Node.js (in place of node-fetch) next to axios, each passing
  `httpClientSuite`; `httpClients` keeps the clients the application attaches
  (`new HttpClient({ name, baseUrl }).attach()`), `get` / `find` / `list` (`prv.6.4`). The
  propagated context fields and `traceparent` go out through `propagation` of the core.
- **API versions by media type** (2026-11-13, todo [13] of 2026-11-06): `@Version(n)` of
  `@leyyo/common-http` (1 without it; one method and path in several versions); the client names
  the version in `Accept` and the body's in `Content-Type` (`application/json; version=2`), the
  answer in its `Content-Type`, version 1 never written; `mediaVersion.pick` chooses (415
  `UnsupportedVersionError`, 406 `UnacceptableVersionError`); the rules are in the README of
  `workspaces/http`. `@leyyo/server` (leyyo/server-mono) serves the versions of a path through
  one route, the remote of leyyo/http-mono sends them, the OpenAPI document of leyyo/doc-mono
  shows them as media types of one operation.
- **Isolated workers** (`workspaces/core/src/isolated/`, 2026-11-27): `@Isolated()` marks a class
  whose methods run in a `worker_threads` worker of their own, terminated after the call;
  `isolated` (`IsolatedRunner`: `entry<T>(fqn, url)` gives an `IsolatedEntry<T>` typed with
  `IsolatedMethod`, `IsolatedArgs`, `IsolatedResult`; `run(target, method, args, options?)` with
  `IsolatedTarget` and `IsolatedRunOptions` with `onNotice`; `isWorker`, `signal`, `running`,
  `notify(value)`, `relay`, `terminateAll()`, which `lifecycle.stop()` calls after the drain
  hooks); `IsolatedRelay` (`register(name, handler)`, `has(name)`, `call(name, payload, options?)`
  with `IsolatedRelayHandler` and `IsolatedRelayCallOptions`, 2026-11-28), through which the
  producers of leyyo/broker-mono, leyyo/queue-mono, leyyo/pubsub-mono and leyyo/mqtt-mono publish
  from a worker on the main thread's connections, with the developer errors
  `leyyo.core.isolated.relay.taken`, `unknown`, `not-a-worker`, `not-cloneable`;
  `IsolatedAbortedError`, `IsolatedTimeoutError`, `IsolatedWorkerError`. The call's context,
  config (read-only in the worker, `leyyo.core.config.read-only`, changes forwarded), log lines,
  metrics and notices cross between the threads; a lazy record carries `url` and `isolated`
  (`leyyo.core.lazy.isolated-without-url`), and the scheduler runs a job of `@Lazy() @Isolated()`
  in a worker per run; the developer errors `leyyo.core.isolated.not-isolated`,
  `unknown-target`, `wrong-module`, `unknown-method`, `invalid-url`, `not-a-worker` and the warnings
  `leyyo.core.isolated.loaded.in.main`, `leyyo.core.isolated.dto.unknown`. `MetricFactoryLeyyo`
  (`metricFactory.$leyyo.obtain`), `IsolatedRunnerLeyyo` and `IsolatedRelayLeyyo` are the
  `$leyyo` views it uses.
- **Work after the answer and the scheduled entry point** (`workspaces/core/src/lifecycle/`,
  2026-11-28, edge readiness E3 and the core part of E11): `backgroundWork` (`BackgroundWork`:
  `defer(promise)`, `every(name, ms, run)` and `retryLater(name, ms, run)` returning a `StopWork`,
  `runDue(at?)`, `use(host)`, `host`, `pending`, `settle()`) on a `BackgroundWorkHost`,
  `nodeBackgroundWorkHost` (unref'd timers, the default) or `isolateBackgroundWorkHost` (no timers;
  loops and retries wait for `runDue`); `asl.defer(promise)` and `asl.waitUntil`, with
  `RunOptions.waitUntil` (inherited by forks; a refusal falls back to the host) and
  `CallScope.waitUntil` / `defer`. Failures are logged by `leyyo.core.BackgroundWork`, a loop still
  running skips its turn; the gauge `background_work_pending`; `lifecycle.stop()` waits for the
  pending deferred work after the isolated workers and before the shutdown hooks, within a hook's
  time and the stop deadline, then logs `deferred work still pending at stop`. The core's own
  loops and retries (hub endpoints and retries, connection tries, asset watch, dropped log lines,
  lazily loaded warnings) run on it. `scheduledRounds` (`ScheduledRounds`: `add(name, round)`,
  `names`, `run(input?)` with `ScheduledInput`, `ScheduledTick`, `ScheduledRound`, resolving to a
  `ScheduledReport` of `ScheduledRoundResult`s, never rejecting; each round in a `cron` context;
  the built-in round `leyyo.core.background-work`; `leyyo.core.scheduled.repeated`). The packages
  add their rounds (`leyyo.scheduler`, `leyyo.delayed`, `leyyo.webhook`, `leyyo.entity.loops`) and
  defer the work a stop must finish (common-1549; the lists are in the core README, "Pending work
  and the stop").
- **`@Deprecated`** (`workspaces/core/src/registry/deprecated.ts`, 2026-11-28): `@Deprecated({
since, removeIn, use?, deprecatedAt?, sunset? })` (`DeprecatedOptions`) on classes and public
  members; a use (a call, an instance the container makes, an error made, a DTO field an input
  carries) is the warning `leyyo.core.deprecated.used`, once per object; `deprecations`
  (`Deprecations`: `list()` of `Deprecation`s by FQN, `of(cls, member?)`, `toHeaders(options)`
  giving `Deprecation: @<epoch seconds>` (RFC 9745), `Sunset: <IMF-fixdate>` (RFC 8594) and
  `Link: <path>; rel="successor-version"` (RFC 5829) when `use` is a path); the developer errors
  `leyyo.core.deprecated.invalid-version`, `removal-not-after`, `invalid-date`,
  `sunset-not-after`, `empty-use`, `private-member`. The route headers of leyyo/server-mono and
  `deprecated: true` of leyyo/doc-mono are being built.
- **`@OnVerify()`** (`workspaces/core/src/lifecycle/hooks.ts`, 2026-11-28): the hook stage
  `verify`, run in `ready` after every `@OnReady` hook and the loads they deferred, before the hub
  starts and `running`; `after` / `before` order verify hooks among themselves; a throw stops the
  start (`LifecycleHookError`, stage `verify`); a unit loaded while running runs its verify hooks
  after its ready hooks; a task runs none.

## Build-time checks (for `@leyyo/build`)

What the runtime sees only when the code runs, so `@leyyo/build` should check statically,
reading the manifests of the dependencies (FQNs, aliases, the conflict table):
decorator targets, repeats, `requiresClass` and conflicts on every class (also classes with
member decorators only, which the runtime knows from their first query on, and lazily loaded
modules); duplicate decorator FQNs, error codes, unit entries, rule sets and types; a second
policy for a record class; an `import()` started in a hook without `await` or
`lifecycle.defer`; the manifest version against the installed package at start.

## After-start gaps

Found by a sweep of what can happen after the start (code loaded lazily); to be closed in their
own areas:

- DI: an `@Injectable` found after the lock is created lazily, but outside a unit its `eager`
  and its `@OnBootstrap` / `@OnReady` hooks never run; a second `@Injectable({ provide })` for a
  key that already has an instance is not detected (Phase 3).
- Config: a section defined after the load is built on first use without the duplicate prefix
  and key checks (they fail at the next OTA), and its keys were warned as unknown at the load.
- Field specs (`fieldsOf`) are cached at first use: rule sets and types defined later are not
  seen by them (with the entity project).
- `provider.verify()` and `logger.verify()` run once at the start: a provider or format defined
  later is not verified.
- ASL: values set before a field was defined as `pii` were not learned as personal data.
- Setup checks still throwing a plain `DeveloperError` (move to `setupError`): decorator
  definition, target, repeat and alias checks, FQN, `ErrorDef`, units, rule sets, types,
  providers, DI discovery, config sections.

## Left for later (noted while porting)

- Field rules: the input pipeline cannot tell a create from an update, so writes are checked
  where the record is known: `fieldGuard.authorizeWrite(cls, previous, input)` (2026-11-14), which
  the entity repositories call before they write; it checks only a caller's call (HTTP, GraphQL,
  WebSocket, gRPC, or an authenticated event). Nested DTOs (one, a list, a record of them) are
  checked against their own rules since 2026-11-20 (leyyo/security-mono). `Hidden`,
  `ReadOnly` and `WriteOnce` of the entity project declare their conflicts with the field rules
  (`CanView`/`DenyView`; set, update and clear; update).
- `LateSetupError`: no own log tag, alert or `.TODO.md` entry yet; the handler logs it like any
  error. An `ArchitectureError` for mistakes of the rules themselves is to be reconsidered if a
  class of errors still gets past `@leyyo/build`.

- Error: per-class counters, emit-on-raise event.
  No `err.log()`: errors are logged with `logger.error(message, err)`, so errors do not depend
  on the logger. A `retryable` flag, apart from the group, when clients need it.
- Decorators: static vs instance target distinction (`notStatic`/`notInstance`).
- DI/lifecycle: hooks of one stage run one after another (no parallel groups yet). An async
  `reviveError` that loads units from the catalog comes with `@leyyo/client` (Phase 4); the
  signal/deploy mechanism (`fail`/`wait`) comes after ASL. Catalogs are hand-written until
  `@leyyo/build` generates them from the manifest. The predictor/lazy code of
  `components/common` is ported.
- Legacy components removed as ported (30 Oct): `injection`, `context`, `context-cache`,
  `environment`, `type`, `endpoint-duration`, `on-exit`, `mixin` (its mapped types; `@Mixin`
  is `rules(...)` now), `reflector` (replaced by the registry). Partly ported and kept:
  `middleware` (CORS, security headers, cookies and body parsing are in leyyo/server-mono's `@leyyo/server` now), `pipe` and `validator`
  (`IgnorePipes` / `IgnoreValidators` not yet), `common`, `scalar`.
- Legacy components removed (31 Oct): `builder`, `either` and `enveloper` (ported out of this
  repository); `http`, `controller` and `http-client`, whose core lives on in leyyo/common-mono's
  `@leyyo/common-http`, leyyo/server-mono, leyyo/http-mono and leyyo/doc-mono. Not ported, to be
  picked up there when needed:
  - Cookies: the contract has `@Cookie` now (31 Oct); the server side is leyyo/server-mono's,
    sending them from the remote client leyyo/http-mono's (legacy `@AsCookie`, `@ToCookie`).
  - Server: sub-controllers (`@AttachController`), `@HttpApp`, `@IgnorablePathParams`.
  - API doc: per-operation security (`@ApiSecurity`) and `x-` extensions (`@ApiExtension`).
  - Remote client: request, success and error hooks (`@OnHttpRequest`, `@OnHttpSuccess`,
    `@OnHttpError`, already in leyyo/http-mono's todo); fixed headers, query or path values per
    route (`@ToHeader`, `@ToQuery`, `@ToParam`); `@Consumes`/`@Produces`, `@IsForm`,
    `@Decompress`; custom query and body serializers; client statistics.
  - `HttpProtocol` and other small literals of the legacy `@leyyo/http`.
- Legacy `http-call` removed (31 Oct): the option machinery of the old validators. Its scopes are
  `RuleScope`, its option checks `validate`, its `when` conditions `@ValidateIf` and `@Groups`,
  its per-call lambdas `dynamic(...)`. Not ported: asynchronous conditions and option values
  (rules run synchronously), and the named condition pool (`callWhen.add`), which a plain
  function reference replaces.
- Legacy `footprint` dropped (31 Oct): it told classes, functions, arrows, async and generator
  functions apart and read parameter names by parsing `Function.prototype.toString`, and stored
  metadata on targets with `defineProperty`. The new design does not need it: metadata lives on
  `context.metadata` and the registry, a decorator knows its target from `context.kind`,
  constructors take no parameters and DI works by key; type and parameter information comes from
  the compile-time manifest (ts-morph). Parsing source text breaks under minification and
  transpilation, so it is not ported.
- Legacy `wrapper` dropped (31 Oct): it boxed a value as a class, function, instance or string so
  decorator options could tell a reference from a callback. Covered by `lazyRef` (class
  references), `token` (keys) and `dynamic` (values read when a rule runs).
- Legacy `app-common` dropped (31 Oct): its environment values are `CommonConfig`, `LogConfig` and
  `systemInfo`; health probes and Prometheus metrics are `@leyyo/app-infra` of leyyo/app-mono,
  whose default metrics cover CPU, memory and uptime. Its statistics snapshot is not ported: the
  error counters wait as per-class counters (below), and OS and network details are not served,
  since they would leak information.
- Legacy `common` removed (1 Nov): its predictor and lazy code, enum and literal pools, lifecycle,
  deploy and signal are leyyo/core's; its utility types are `@leyyo/util-types` of
  leyyo/util-mono; its mode switch (`ShiftSecure`, `$secure`) is the `$leyyo` view (`nam.1.6`);
  its small functions are in leyyo/core or leyyo/util-mono, or one-liners. Its `*Like` string
  aliases and `any`-like types are not ported.
- Types (review of 25 Oct), open choices: `{ id }` → id for strings, `true` → 1 for numbers,
  `new List(3)`, `List.delete(NaN)`. (Fixed: `__proto__` keys in `Record` cast and error params,
  stack overflow of `List.of`/`List.from` on large arrays.)
- Pipeline: a field's rules run in written order, but when a subclass adds rules to an inherited
  field, its rules come before the parent's; field specs are cached at first use (rules
  assigned later are not seen); FQNs with `-` cannot be used in type expressions (the parser
  takes identifiers only), so type FQNs avoid dashes; `redact` runs on log fields and error params
  in logs, not on error params elsewhere; pipes are fixed to the mode of their definition.
- Middleware: an alias of a middleware has no `setCallback` (the original's callback is used);
  `@Timeout` does not stop the work itself; the security decorators (step 4) are next.
- Registry: system decorators are meant to apply before the others on the same class; TC39
  fixes the order (bottom-up), so this is not enforced yet.
- Types: legacy `json`/`delimited` types,
  dev-mode warning when a type tag is lost.

## Next

Phase 3, the first vertical slice
(`@leyyo/server` with Express and Fastify providers, a controller, OpenAPI).
leyyo/playground stays until then and becomes the app of that slice: its environment moves from
zod to `@Config` sections and `CommonConfig`, its output to the log interface, and it uses
leyyo/core's context. Until then it only shows DI and the lifecycle.
Org rules still naming old packages (`env`, `htp`, `inf`; `zod` now names `@leyyo/rule-zod` of leyyo/rule-mono;
`env` and `htp` also still point to the old log package) are to be moved to their new counterparts as those exist, reviewed first (`env`
now has one: the config engine). Propose the design first and wait for approval before writing
code, as in earlier phases.

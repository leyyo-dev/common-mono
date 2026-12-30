# Contributing

Leyyo monorepo. Every sub-project lives in `workspaces/` and is listed in the root `workspaces` field in build order: `workspaces/core` (`@leyyo/core`), `workspaces/http` (`@leyyo/common-http`, the HTTP contract shared by the server of leyyo/server-mono and the remote client of leyyo/http-mono), `workspaces/i18n` (`@leyyo/common-i18n`, the texts of the `assets/i18n` files), `workspaces/testing` (`@leyyo/common-testing`, the hub in memory for tests; core's own tests use `testTool.transport()`, as core cannot depend on it) and `workspaces/playground` (`@leyyo/playground`, private).
The core holds no provider classes, only the areas: without an attached log writer lines go to the console, without a schema JSON lines have the core's own `leyyo` shape. The log providers live in leyyo/log-mono; the HTTP server (`@leyyo/server`) and its providers in leyyo/server-mono. Every package is for Node.js only (the leyyo `web` rule): front ends share only types with the backend and never run this code, so nothing here is kept browser-safe.
Workspaces refer to each other with `"*"`. The developer tools (bump, commit, publish, banner) come from the global leyyo CLI (`npm i -g @leyyo/cli-runner`); nothing a CI runs needs it.

## Language

- Code, comments, identifiers, commit messages and docs inside the repo are written in English.
- Every exported function, class, method, type and constant has a JSDoc comment that explains what it does and why; non-obvious parameters, return values and thrown errors are documented too.

## Environment

- Node: `.nvmrc` (24). Pure ESM (`"type": "module"`), npm as the package manager (the lock file is committed).
- TypeScript 6.0 (typescript-eslint does not support TS 7 yet). `target: ES2025`.

## Decorators

- Standard TC39 decorators only. `experimentalDecorators` and `emitDecoratorMetadata` are never enabled; `reflect-metadata` is not used.
- `target` is never ESNext: Node does not run decorators natively, so TypeScript must transform them.
- Metadata lives on `context.metadata`. The `@leyyo/core` entry point loads the `Symbol.metadata` polyfill as its first import; code that uses decorators imports `@leyyo/core` first.
  The polyfill keeps the symbol it found or set; every decorator and the start check it
  (`metadataKey`): a class decorated before the polyfill (`leyyo.core.decorator.no-metadata`) or a
  library that replaces `Symbol.metadata` afterwards (`leyyo.core.decorator.metadata-replaced`) is a
  developer error instead of metadata split silently between two symbols.
- Fields whose assignments must be intercepted are declared with `accessor`.
- Every decorator is defined through the registry (`registry.define(...)`), never as a bare function.

## Code

- `.ts` extension in relative imports: `import { x } from './x.ts'`.
- Type imports use `import type`.
- Full strictness: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` etc. are on.
- `any` is banned; unknown values are taken as `unknown` and narrowed.
- Errors are told apart by their class: its name and FQN, never a code. Only `DeveloperError` carries a key (`leyyo.core.decorator.repeated`). An error with an HTTP status extends the class of that status (`NotFoundError`, `ForbiddenError`, ...) and inherits it.
- Defaults of an error class (message, status, group, params) are static (`static override readonly defMessage` / `defParams` / `defGroup`, or `@ErrorDef`), because `from`, `cast` and revived errors never run the constructor. A constructor is optional and may take any arguments, but only builds the message and params and calls `super`; extra values are getters over `params`, never fields.
- A check that runs at start over the classes of the registry (`registry.classesBy`, a lifecycle extension's `attach`) runs on the classes of every unit loaded after the start too: the extension returns `catalog.onLoaded(...)` from `attach` and runs the same check on the event's `classes`. Listeners are awaited before the unit's providers, instances and hooks; a throw fails the load with that error (logged by the catalog), so a class that fails a check never serves (fail closed, common-1475 phase 4).
- Never cache an FQN or a class name derived from it; read it with `getFqn`/`nameOf` where it is needed. FQNs are assigned at definition (`@Fqn`); a target whose FQN was read as missing cannot get one later (`leyyo.core.fqn.read-before-set`). Diagnostics that must not record the read use `peekFqn`.
- A contract (an OpenAPI, AsyncAPI or GraphQL document, a schema, an error on the wire) names a class only through `contractNames` (`nameOf`, `nameOfNode`) and takes its names in a `contractNames.scope(...)`: never a counter (`_2`, `$1`, `001`); a class without an FQN is named by its class name with the warning `leyyo.core.fqn.missing`, two types of one name are `leyyo.core.contract.name-clash`. A class the framework makes declares its name with `contractNames.derive`, from its source.
- Every project defines its namespace (its FQN prefix) once, in `src/leyyo/namespace.ts`: `export const FQN = defineNamespace('com.company.project')`, and never exports it from the package. FQNs are built from it (`FQN.of('UserService')`, `FQN.sub('orders')`, `@Fqn(FQN)` for a class, which adds the class name); prefixes are not typed by hand.
- Projects and packages are referred to by their full name `{org}/{name}`, without `@` (e.g. `leyyo/core`, `leyyo/http-mono`), in comments, docs, commit messages and conversation; never by a bare name such as `core`. Only where npm requires it (`package.json` `name`/dependencies, `import` specifiers) the scoped form `@leyyo/core` is used.
- What runs the application or does a local job for it is a provider (the leyyo `prv` rule): `<Tech>Provider.create(name?).<tech>({ ...library options }).<area>({ ...leyyo options }).attach()`: constructors are protected, `create` returns a setup object (`<Tech>Setup`, only setup methods, each called once, and `attach()`), `attach()` returns the provider (only what runs; no setup methods); one provider per area unless the area holds several by name (some with a default), each area an abstract `<Area>Provider` extending the core's `Provider` (`area`, `tech`, `name`, `native`) with its `<Area>Setup`, defined once with `provider.defineArea`; a setup left without `.attach()` is attached at the start; one package per provider (`@leyyo/<prefix>-<tech>`: `log-`, `server-`, `doc-`, `http-`) alone installs and re-exports its library; shutdown work goes on the lifecycle. `provider.get(Class, name?)` reads it, `provider.report()` / `print()` show what is plugged in. Leyyo's areas: `log-writer`, `log-schema`, `http-server`, `http-client`, `ws`, `api-doc`. Remote systems (databases, caches, brokers...) are not providers; outgoing HTTP sends through the `http-client` provider, its clients are plain `HttpClient`s of leyyo/http-mono.
- The external standards the code follows (RFCs, ISO, W3C, OpenID, ...) are listed in `docs/standards.md`: the code that follows one names it with an `@see` tag in the JSDoc of its declaration (`@see RFC 9110 13.1.2`, `@see ISO 8601`: the id first, then the section), and a new standard or a package that newly relies on one is added to the table in the same change.
- Work that is not part of an answer goes through `backgroundWork` of `@leyyo/core` (edge readiness E3): a loop is `backgroundWork.every(name, ms, run)`, a planned try `backgroundWork.retryLater(name, ms, run)`, work left behind (a lazily loaded warning, an audit write) `backgroundWork.defer(promise)` / `asl.defer(promise)`; never a bare `setInterval`, an unref'd `setTimeout` of its own or a `void promise.catch(() => undefined)`. A deadline raced against a promise stays a plain timer, and so does a lease heartbeat or renew that lives inside one call (a scheduler run, a delayed job, a migration, a message): it must keep beating inside an edge invocation, where a loop of `every` runs only at the next tick. Work a stop must finish (a round, a sweep, a write) is deferred; a wait that is idle or about to be closed (a poll, a retry to reconnect) is not.
- State of a call that several packages share lives in the call's context under a token with an
  FQN of its owner (`leyyo.http.Prefer`), and the typed API that reads and writes it sits in the
  lowest package both sides depend on (`httpPrefer` of `@leyyo/common-http`, read by the server
  and by `@leyyo/entity-http`); never string keys in `asl.memo`, which joins the reads of a call
  (decided by the user, 2026-12-03).
- Packages import each other by package name (`@leyyo/core`). In development they resolve to source through the `@leyyo/common-mono` condition, in builds to `dist/`.

## Build of the core

- `@leyyo/core` ships as bundled ES modules (the leyyo `tol.2.3` rule, 2026-11-30): its cold start
  was the number of files it loaded (about 200 modules at start). `npm run build` in
  `workspaces/core` runs `x:build`: tsc writes only the declarations (`tsconfig.build.json`,
  `emitDeclarationOnly`), then `commands/bundle-core.cjs` bundles with esbuild every `exports` entry
  and the isolated worker together (`splitting`, `format: esm`, `platform: node`, `keepNames`,
  every dependency external). `dist/` holds `index.js`, `testing/index.js`, `editor/index.js`,
  `worker-main.js`, the shared `chunk-*.js` and the `.d.ts` files beside the sources' layout;
  linked source maps carry the mappings but not the sources (no `sourcesContent`), and `src` is
  not shipped. The other packages keep tsc's output.
- The sources left the maps on 2026-12-27 (the user, on the proposal of the session that works
  the nvl items; vs-nest-mono `workspaces/footprint`): they were 2.2 MB of the 7.0 MB
  package, a fifth of an application's runtime install (11.2 MB). A `where` (`developerWhere`) and Node.js's
  `--enable-source-maps` map a frame through the mappings alone, so every line an error names
  stays the line of the source; only a debugger stepping into the core shows no source text.
- The chunks and the worker sit at the root of `dist/`: the guard's `import.meta.url` is `dist/`
  (so `dist/assets` is found as before) and the isolated runner starts `./worker-main.js` beside
  its chunk. Nothing else reads a path beside a module: the core's version comes from the import of
  its package.json, which the bundle inlines; `defineNamespace` skips frames under `src/` and
  `dist/` of the core. `test/bundle.test.ts` bundles into a folder of its own and checks the layout,
  the FQNs and names against the sources, and the second-copy error.
- esbuild runs the shared chunks before the code of an entry, so the order of the sources is not
  the bundle's: the polyfill and `registry/copy-check.ts` (a second copy of the core fails before
  it defines anything) are injected into every module and run first wherever the bundle starts.
  Every entry imports `polyfill.ts` and `guard.ts` first (the worker through `index.ts`); the editor
  entry runs inside tsserver and loads none of the runtime.
- Measured 2026-11-30 (Node 26, Apple silicon, 20 fresh processes, median): `import('@leyyo/core')`
  63 ms with tsc's output, 25 ms bundled; a fresh `leyyo new` application answers its first request
  after 184 ms, 145 ms bundled. Loading the optional groups (hub runtime, isolated workers, catalog,
  variants, deprecation, messaging hooks) on use would save at most about 2.7 ms more on the bundle
  (all of them stubbed out).
- Re-measured 2026-12-18 (Node 26.12, Apple silicon, a fresh bundle, 25 fresh processes per run,
  median of `performance.now()` around `import()`): 25.5 ms. A sampled CPU profile (`--cpu-prof`,
  50 µs, 20 processes) puts 10.5 ms in the bundle's own code at import (registry 3.8, types 1.0,
  config 0.9, pipeline 0.8, asl 0.7, errors 0.6 ms) and only 0.34 ms in the optional groups; the
  rest is loading, parsing and linking. The groups are 162 KB of the 1.17 MB loaded (13.8 %);
  parsing that text alone costs about 1.7 ms (the same import with and without a never-run copy of
  it). So loading them on use would save about 2 ms, 8 % of the import and about 1.4 % of a
  first request (145 ms).
- Decided 2026-12-18 not to load them on use (common-1583 dropped): the package is ES modules only
  and every group sits behind a synchronous API that runs at import (decorators, `hub.area`,
  `defineUnit`), so a load on use is either an `import()` (async: an API change, or a use before
  `lifecycle.start` that must wait and a use after it that must fail) or `require(esm)` through
  `createRequire` (sync, but Vitest's transform and the `@leyyo/common-mono` condition don't apply to
  it, an application's bundler doesn't follow it, and a second entry per group adds chunks and
  stack frames). An application that uses any of them (variants and `@Lazy` in 21 packages,
  `hub.use` in 10) pays the cost anyway, only later; the saving reaches only the smallest
  applications.

## Assets

- Files shipped as they are live in `src/assets/` of a package; the build copies them to
  `dist/assets/`. A package that has them registers with the URL of its entry module:
  `packageGuard.register('@leyyo/x', import.meta.url)`, so `packageAssets` finds the `assets`
  folder next to it. The application's folder is `assets` next to its main script.
- `assets/i18n/{language}.json`: texts, read by `@leyyo/common-i18n`.
- `assets/settings/default.json`: values of `@Settings` classes by FQN, read by `settings` of
  `@leyyo/core`. In Kubernetes the application's file is the key `settings.json` of its ConfigMap,
  mounted over `dist/assets/settings`; a change is applied while running.

## Names over all packages

- A decorator, a validator, a pipe or an error class has a name no other leyyo package exports for
  another thing (common-2286). `node commands/name-clashes.cjs` checks it over the sources of every
  leyyo repository next to this one; run it after adding or renaming one. A clash that stays is in its
  `ALLOWED`, with its packages and the reason. `--all` also lists the types and other values two
  packages export; they don't fail. It needs the other repositories, so `npm run check` leaves it out.

## Tests

- Vitest; tests live in each package's `test/` folder as `*.test.ts`. `describe`/`test` are imported from `vitest` explicitly (never `it`); assertions use `node:assert` (`import { strict as assert } from 'node:assert'`), and `testMatch` of `@leyyo/core/testing` where it has no form: `same` (equality without prototypes; typed arrays, `Buffer`s and `DataView`s by their elements or bytes, in linear time), `like` (a partial match that reads getters), `error` (for `assert.throws`/`rejects`) and the matchers `anyOf`, `text`, `someOf`. Never Vitest's `expect`; ESLint asks for `test` and for an assertion in every test.
- Test names start with their id, e.g. `[common-t233] rejects a decorator on a wrong target`; the
  numbers come from `commands/next-id.cjs` (the leyyo `tst.2` rule). A `describe` carries no id.
- Shared helpers come from `@leyyo/core/testing` (`testTool`: config sources, `errorOf`, `codeOf`, `settle`, `until`, a recording transport, a lifecycle of its own, `envOf`; `testMatch`); never copy them into a test file. It imports no test runner.
- Clean up in `afterEach` / `onTestFinished` (resets, watchers, temp folders), never on the last line of a test; wait for a condition with `testTool.until` (or `vi.waitFor`), not a fixed sleep or a loop of its own.
- Test isolation (decided 2026-11-18, the user): the core keeps its process-wide singletons
  (`container`, `registry`, `lifecycle`, `config`, `asl`, ...); there is no container or registry
  per test and no second application in one process (one process, one application: a pod).
  Vitest's `isolate` gives every test file fresh modules and is never turned off. Inside a file
  the one way back to the start is `testResets.$testRun()` in `afterEach`; every new singleton
  registers its `$testReset` there when its module loads. A test that wants instances of its own
  builds `new Container({ classes })`; the registry and the decorators' metadata stay global,
  as decorators run once, when a class is defined (like Nest's `Reflect` metadata; the resets
  work like Angular's TestBed).
- Vitest transforms `.ts` files with esbuild (`vitest.config.ts`); Vite's default transformer does not handle TC39 decorators.
- `npm run test:dist` tests the built `dist/` output (after `npm run build`); `LEYYO_TEST_MODE` is `dist` then (`source` otherwise), for the few tests that start a worker or read a module the build does not export.
  A test of an internal module (`../src/...`) is a test of the sources only: it is skipped under
  `dist` (`test.skipIf` / `describe.skipIf`) and loads the module with `await import(...)` inside
  the test or a `beforeAll`, never with a static import: a module that reaches the registry would
  load a second copy of the core beside the bundle and fail the whole file (`Decorator
"leyyo.core.ErrorDef" is already defined`). What the package exports is imported by its name
  (`@leyyo/core`), never from `../src/index.ts`, and an internal is never spied on through its
  source file: under `dist` the spy sits on a copy nothing runs. Deferred work of a test
  (`backgroundWork.defer`) is settled in its `afterEach` (`await backgroundWork.settle()`), so a
  late log line never lands in the next test (fixed 2026-12-23).
- Benches (the leyyo `tst.3` rule) are `bench/*.bench.ts` of the workspace that owns the measured code, run with `npm run bench` (`vitest bench --run`) after `npm run build`, never in `check`; their names carry no id. A number a README states names its bench, the machine, the Node.js version and the date.
- Test runs are quiet: console output, where log lines go without a writer, shows only for failing tests. A test of a writer gives it a target of its own.

## Before committing

`npm run check` must pass (typecheck, lint, format check, knip, tests).

Packages version on their own: every commit raises the version of each package it changes and leaves
the others as they are. Stage the files (`git add`), then `leyyo commit "<message>"` raises the
build number of the changed packages when needed (`leyyo bump minor -w <workspace>` and the like for
a bigger step). The pre-commit hook (`leyyo guard`) refuses a commit that leaves a changed package
at its version in `HEAD` or moves the version of a package that did not change.

## Notes from the todo (2026-11-09)

- The data source areas (sql, document, columnar, vector, widecolumn, graphdb, search, ...) each
  have a named connection pool and a host in the lifecycle; `ping()` and a non-critical
  `<area>-<name>` health check for `@leyyo/app-infra` (optional peer); a memory driver and a shared
  suite under `/testing`. They need no CLI kind of their own; `leyyo generate provider` covers
  their drivers. Wide-column stores (Cassandra, ScyllaDB) live in leyyo/widecolumn-mono, not
  leyyo/document-mono.
- NATS is a driver of leyyo/broker-mono (`workspaces/nats`), so it needs no CLI kind of its own.

## Notes on the handler's per-call work (2026-11-18)

- `invoke` builds the interceptor chain (`reduceRight`) and its `settle` / `release` / `finish`
  closures on every call, on purpose. Measured 2026-11-18: a call takes 2.76 µs without
  interceptors and 2.88 µs with three; the chain and the closures cost under 0.1 µs of it. They
  close over the call's context, scope and span, so moving them to compile time would pass those
  in on every call anyway; todo [109] was dropped for it (user). The handler's logger and the
  field maps of `output.ts` are made once, at compile time.

## Notes on the cache-aside copies (2026-11-21)

- leyyo/cache-mono's `CacheAside`, leyyo/entity-mono's `repo.ts` and the `I18nCache` of
  leyyo/i18n-mono all follow the `cas` rule (cache-aside, negative entries, one read per key) but
  stay three implementations on purpose: the first is generic and reads per key; the entity reads
  the records of a part in one store read, with isolation keys, revisions (`setIfNewer`) and link
  keys; the texts keep a local and a shared tier with an index set. Only the single-flight
  bookkeeping is alike, and sharing it would rewrite the entity's read path for a few dozen lines
  (todo [98] dropped for it, the user).

## Notes on isolated workers (2026-11-27)

- `isolated.run` (`workspaces/core/src/isolated/`) starts a `worker_threads` Worker from
  `worker-main.ts` (listed as a knip entry: it is loaded by URL, never imported; in the bundle it is
  `dist/worker-main.js`). A worker does not go through Vitest's transform: tests give it the
  options `['--conditions=@leyyo/common-mono', '--import', 'tsx']` (`execArgv`), so it loads the
  TypeScript sources, and `['--import', 'tsx']` under `npm run test:dist`, so it loads the bundle
  the test process does (`LEYYO_TEST_MODE` of `vitest.shared.ts`; see `test/isolated.test.ts`).
- Measured 2026-11-27 on the built core (Node 26, Apple silicon): a trivial isolated call takes
  about 70 ms (worker start about 8 ms, importing the core about 55 ms, the worker's lifecycle start
  and stop the rest); a call whose module imports `typescript` about 180 ms. With `tsx` (tests) a
  call takes about 200 ms.
- `isolated.relay` (`relay.ts`, common-1463, 2026-11-28) is the request and answer channel from a
  worker to the main thread: the main thread registers a handler by name (the messaging areas'
  hosts do it at bootstrap: `leyyo.broker.publish`, `leyyo.queue.add`, `leyyo.pubsub.publish`,
  `leyyo.mqtt.publish`), a worker calls it and gets the answer or the error, revived by FQN.
  Handlers start in the order of the calls, in the call's context (`isolatedCodec.runInContext`);
  an abort of the call (its signal or the worker's) aborts the handler's signal; a worker that ends
  aborts its handlers still running. An unknown name is `leyyo.core.isolated.relay.unknown`, a call
  on the main thread `leyyo.core.isolated.relay.not-a-worker`. A relayed broker publish costs about
  25 µs over a direct one (measured 2026-11-28, memory broker, worker under `tsx`).
- Areas without a base class of their own run their handlers in workers through invokers
  (common-1463, 2026-12-02): `IsolatedRunOptions.invoker` names one, and the area's package defines
  it at import (`isolated.$leyyo.defineInvoker`), so it is in every worker whose class imports the
  package (`leyyo.http.route` of leyyo/server-mono, `leyyo.queue.job` of leyyo/queue-mono). A
  nested worker's relayed calls pass through its parent as they came; a worker's measurements go
  to the main thread batched per turn of its event loop. Area tests give workers their loaders with
  `isolated.$testUseExecArgv`, since a worker never sees a change of `process.execArgv`.
- What crosses into a worker (common-1683, 2026-12-02): the codec carries the caller without
  `AUTH_TOKEN` and the context fields that are not propagated (by token FQN; a field whose rule set
  the worker never loads is left out). Data an area's worker side needs that is no config goes as a
  handover (`isolated.$leyyo.defineHandover`, read with `handoverOf`), made at each start; the
  security area hands which answers its provider gives itself. Log levels and settings changed
  while running are not forwarded (a worker takes those of its start), and an abort never stops a
  relayed publish already running on the main thread: both decided by the user.

## Notes on the transport policy (2026-12-02)

- `transportPolicy` (`workspaces/core/src/infra/transport-policy.ts`, todo common-1660) is the one
  decision about connections that leave the machine; the design was decided by the user on
  2026-12-02. Drivers report, the core decides: a driver never reads `deployment.environment`,
  `isLocal` or `NODE_ENV` for TLS, and never has a default that differs per environment.
- Only `verified` leaves the machine without an exception. `opportunistic` counts as plain text:
  an upgrade the server only offers is stripped by anyone on the way (RFC 3207), so SMTP requires
  STARTTLS off loopback. `unverified` counts as plain text too: TLS that takes any certificate
  takes an impostor's.
- Loopback is exempt by itself (`127.0.0.0/8`, `::1` and its IPv4-mapped form, `localhost`, a Unix
  socket path); `localhost.example` and `127.0.0.1.nip.io` are not loopback. Containers reached
  through a published port are on loopback, so a developer machine needs no setting.
- The exception is `insecure: { reason }` per connection (`TransportInsecureConfig` reads
  `<PREFIX>_INSECURE_REASON`). An unset reason is no exception; a blank one passes in `development`
  and `test` only. Accepted exceptions are warned about once in every environment, not only in
  `development` and `test`: a connection without verified TLS in production is worth a line in its
  logs too. They are listed by `transportPolicy.exceptions()` and the non-critical health check
  `transport-exceptions`.
- A driver checks when its options are known: options given in code at attach, a config section
  when it is resolved (at start, where the start reads `eager`). The report is made after the
  driver's defaults and `.native(...)`, so a `rejectUnauthorized: false` there reads `unverified`.
- The JWKS of `@leyyo/security-jwt` takes no exception: a key set fetched in plain text lets
  anyone on the way sign tokens.
- The trusted network (`TransportConfig`, `TRANSPORT_TRUSTED_HOSTS` and `TRANSPORT_TRUSTED_REASON`,
  decided by the user on 2026-12-02) replaces an `insecure` per internal client behind a service
  mesh: one deploy-level decision, listed per connection, warned once per pattern. Patterns are
  exact hosts or a leading `*.` on whole labels; no regular expressions or IP ranges, so a pattern
  can never match more than its domain. The reason is checked when a matching connection is
  checked (at its attach or start), not at the load: the load does not know the environment yet.
- The reason of a connection is the first one that is not blank: its own `insecure.reason`, then
  the trusted network's (2026-12-23, `prd.12.2`). A blank own reason on a trusted host used to hide
  `TRANSPORT_TRUSTED_REASON` and refuse the connection (`leyyo.core.transport.no-reason`); now it
  counts as no option, in the reason, the listing (`trustedHost`) and the wording of the error. Off
  the trusted network a blank own reason is what it was: an exception without a reason.

## Notes on the attach watch (2026-12-23)

- Decided by proposal, by the session that works the todo (record-39), not by the user yet.
- On 2026-12-23 nine data-source hosts and five provider areas each got a copy of the same small
  object: `watch`, `unwatch`, `added`, a reset in `testResets`; the hosts that open a late one also
  each kept a list of promises, a "still starting" flag and the same loop in `connectLate`. The
  core now has one: `createAttachWatch<T>(resetKey?)` (`workspaces/core/src/provider/attach-watch.ts`),
  a new instance per call like `createTestStage`, and every `DataSourcePoolImpl` owns one
  (`pool.$leyyo.watch`), told after `onAdd` and reset with the pool.
- What moved into the core is only what was identical in every copy: the listeners, the collected
  late work with its start flag (`begin`, `late`, `settle`, `isStarting`) and the work still running
  (`pending`, which the embedded MQTT broker had alone). What a host does with a late one stays in
  the host: `connections`, health checks, the errors of a refusal with their keys, the log line
  after the start.
- Several listeners, the same function once: the single-listener copies replaced their listener on
  a second `watch`; a host keeps its listener in a field (`private readonly _startLate = ...`), so a
  second start of the same host still counts once, and a second host may watch beside it (a
  package that only looks observes instead, see "Observers beside the listeners" below).
- `late` takes the host's `report` instead of returning whether it collected: the branch "during
  the start keep it, after it log it" was the same eleven lines in every host.
- `settle(isLast)` ends the start in a `finally`, as the copies did. The four messaging hosts
  (broker, pub/sub, queue, MQTT) check their named connections (`_assertAttached`) between the loop and the end of the start; that
  check reads the pool, which may attach a leftover. They call `settle(false)`, the check, then
  `settle()`, so such a late one is waited for too (in the copies it was collected and never read).
- Not adopted anywhere yet: the other repositories resolve the core from the registry, so they move
  in a later round, each deleting its `attach-watch.ts`.
- The migrate hosts keep their diff of the pool's list (README, "An area is told of every
  attach"): they work in passes of the start, not when something is attached.
- Observers beside the listeners (2026-12-23, record-39, its first sub-item; decided by proposal,
  by the session that works the todo, not by the user yet): `observe(listener, report)`. `watch`
  already took several listeners, but every one of them may refuse (what it throws fails the
  `attach()` and stops the listeners after it), which is the contract of the host that opens the
  source and must not belong to a package that only looks. So the second kind got its own method
  instead of a flag on `watch`: an observer is told after every listener took the item (never of
  a refused one), what it throws or its promise rejects with goes to the `report` it gave (as
  `late(work, report)` does; a failing report is swallowed), the attach stays and the observers
  after it are told. `watch`, `added` for listeners, `late`, `settle`, `pending` are unchanged, so
  the adopters (sql, cache, document, search, record, pub/sub, queue, broker, mqtt and the
  provider areas) compile and behave as before. `unwatch(listener)` ends a listener or an
  observer; `unwatch()` and `$testReset()` end the observers too: the host's stop ends the area's
  late path, and an observer starts again with its host (`observe` in its bootstrap hook), so a
  source attached after the shutdown is told to nobody. The migrate hosts of sql, document and
  search observe to warn of a source attached while the application runs
  (`leyyo.<area>.migrate.late-source`); they still work in passes during the start.
- The tests of `observe` carry ids of the sql block (sql-t457 … sql-t459, in
  `workspaces/core/test/attach-watch.test.ts`): the brief of that work reserved one run of ids
  (sql-t457 … sql-t462) for its tests in every repository it touched, as the flow ids of a saga
  test before.

## Notes on what the start reads of a build (2026-12-23)

- Decided by the user on 2026-12-23: a running service reads only `dist/leyyo.summary.json` at the
  start (`version`, `package`, `namespace`, `project`; written by `leyyo-build manifest` of
  `@leyyo/build` 2.0.68 and later, beside the manifest). The details of `dist/leyyo.manifest.json`
  are read only when a developer asks: `memberOnlyReport.log()` / `unlinked()` (its `deprecations`)
  and the editor checks (`src/editor/manifests.ts`, the `entries` of the dependencies, inside the
  TypeScript language service). New code of the start, the registry or the config never opens the
  manifest; a key it needs is asked of the summary (leyyo/cli-mono, `@leyyo/cli-manifest`).
- The two readers: `namespaceTool.lockOf` (`namespace.prefix`, `namespace.derivedFrom`) and
  `readProject` (`project`, its third source). The core keeps its own minimal shape of the file and
  does not depend on `@leyyo/cli-manifest`.
- No fallback: not to the manifest, not to an older manifest's `fqnPrefix`. A package without a
  summary behaves as one without a manifest did. A summary that cannot be read or parsed gives no
  lock and no project, without an error or a log line, as the manifest's read did; the build checks
  the file again.
- Measured by `workspaces/core/bench/summary.bench.ts` (Apple M3 Max, Node.js 26.12.1, 2026-12-23,
  on core's own files): about 13 µs for the summary (163 B) against about 300 µs for the manifest
  (139 KB) a read.

## Notes on what a call and a start cost in the core (2026-12-23)

Decided by the session that worked the todo (server-532, server-533, server-562), not by the user,
except where a line names the user.

- Measured by `workspaces/core/bench/request.bench.ts` and `start.bench.ts` and
  `workspaces/http/bench/inbound.bench.ts` (`npm run bench` in the workspace; Apple M3 Max, Node.js
  26.12.1, 2026-12-23, the source as Vitest transforms it, three runs before and three after, back
  to back at a load average of 3.5 to 4.8; the machine was shared, so every number is an upper
  bound). The benches write the call context as `@leyyo/server` does in `prepare`; nothing here was
  measured through the server.

  | Row                                                        | before  | after   |
  | ---------------------------------------------------------- | ------- | ------- |
  | a call (a DTO of one field in, six fields out)             | 6.79 µs | 5.57 µs |
  | the same call, what it left read through `after`           |         | 5.26 µs |
  | a refused call (a 404 thrown in `prepare`)                 | 21.4 µs | 4.56 µs |
  | `setAll` of three fields and `set` of one, in a call       | 1.16 µs | 0.59 µs |
  | `headerAliases.find` of an absent header among six         | 0.21 µs | 0.10 µs |
  | `viaHeader` and `httpPrefer` `fromInbound`, neither header | 0.97 µs | 0.47 µs |
  | decorate 20 hosts of five handlers and their DTOs          | 497 µs  | 341 µs  |
  | decorate and `compileHandler`                              | 1198 µs | 869 µs  |
  | decorate, `compileHandler` and `warm`                      | 1321 µs | 980 µs  |
  | `create()` of a provider                                   | 28.8 µs | 7.3 µs  |

- **One read of the storage per write.** A call read `AsyncLocalStorage.getStore()` 38 times in the
  bench's call (43 through the server), 21 of them for four writes of rule sets: `check` asked
  `asl.kind` and `isFrozen` per field and `asl.set` asked again. A rule set now reads the context
  once per `set` and once per `setAll` (`asl.$leyyo.active()`, then `isFrozenIn` and `writeIn` on
  what it gave), a field's getter once (`valueOr`, not `has` then `find`), and `callSignal.set`,
  `propagation.fromInbound` and `HandlerContext.find` once each: 16 reads a call
  (common-t2098). New code that checks and then writes the context takes the frame once the same
  way; `asl.isActive` followed by `asl.set` is two reads.
- **`after` of `invoke`.** The server entered the call's context a second time (`asl.capture()` and
  a run in it) only to read what the call left. `invoke(raw, prepare, after)` runs `after` in the
  context the call still has, for nothing (common-t2099). `@leyyo/server` has to pass its read as
  `after` to gain it; until then nothing changes for it.
- **Header names are told by their length first.** `headerAliases.find`, `viaHeader.fromInbound` and
  `httpPrefer.fromInbound` lowered every name of every request to compare it; a name of another
  length is skipped as it is, and no list of entries is made (common-t2100, common-t2101). The two
  of `@leyyo/common-http` ask the context only when the header is there.
- **A refused call writes no line at `info`** (the user, 2026-12-23; see the README of the core):
  most of the 21 µs of a 404 was that line.
- **At start.** A `@Field` expression without options is parsed once and kept
  (`parseFieldType`, as `parseType` keeps the plain ones; it was parsed when the class was defined
  and again when its fields were built, common-t2103); a handler without middleware of its context
  plans nothing (`planMiddleware` returns before its lists and closures, common-t2102); `endpointOf`
  reads a member's decorators in one pass.
- **The attach guard reads call sites, not the text of a stack** (`util.getCallSites`, Node.js
  22.9; `node:util` is imported as a namespace, so a runtime without the function loads the core
  and the guard reads the stack text there, as it does when `Error.stackTraceLimit` is not a
  number a call-site read takes; common-t2104). With source maps on, the text of a stack maps every
  frame through the source map of its file: a provider's `create()` cost 142 µs on the built core
  under `--enable-source-maps` and 24 µs now (by hand, 100 setups in a fresh process, not a bench).
  The call sites are the compiled files, never mapped back: a package is found by the folder of
  either, but in a bundle with source maps the guard no longer tells the packages inside the bundle
  apart, as it never did in a bundle without them.
- Looked at and left:
  - `performance.now()`: two a call (28 ns each, about 1 % of a call), both read by every call:
    `HandlerContext.startedAt` is a public field and `durationMs` is in every result, the
    duration line and `onDuration`.
  - `randomUUID` of the correlation id: 30 ns a call on Node.js 26 (its entropy is cached), 0.5 %
    of a call, and about 0.5 ms at its first call. Left as it is: the id stays a random UUID, and
    nothing was tried in its place.
  - The config section of the first `@Injectable` (`classSources` peeks `IS_LOCAL` of
    `CommonConfig` before the config loads, about 3.3 ms): the same first run of the section's
    build that `config.load()` pays otherwise. First decoration and load together took 5.5 to 5.8
    ms in either order (by hand, eight fresh processes), so moving it gains nothing.
  - The rest of a route's start (about 6.7 µs to decorate and 8.6 µs to compile on the built core,
    from 8.6 and 11.3) is spread: no function above 1.5 µs a route.

## Notes on what outlives a call: heap growth and garbage collection (2026-12-24)

Decided by the session that worked the todo (common-1892, common-1893, server-532), not by the
user.

- **What was measured.** The soak application of `vs-nest-mono` (copied, built packages, core
  2.0.278 and server 2.0.144 before the change), Apple M3 Max, Node.js 26.12.1, a shared machine at
  a load average of 13 to 55, the sides in turn. Bytes come from `total_allocated_bytes` of
  `node:v8` and pauses from `PerformanceObserver` (`gc`); both hold under load, latency does not.
- **Collections do not make the p99.** At 250 requests a second a run of 7500 requests has 10 to 20
  young collections of 0.3 to 0.6 ms and at most two major ones of about 2 ms. Of the slowest
  1 % of requests 3 of 756 (Leyyo, ten runs) overlapped one, and the p99 without them is the same.
  The slow ones are the second and third request of a burst the client's timer sends together, on
  a processor gone cold (about 140 µs of CPU a request against 35 in a busy loop, NestJS alike).
- **The heap grew by what survived, not by the garbage.** A mixed request allocates 32 KiB, NestJS
  on Express 32.5. V8 doubles the young generation when enough survives, and a `WeakMap` that lives
  as long as the process is in the old generation: a young collection keeps the values of its
  entries alive, and with a value that reaches its own key the entry stays until a major
  collection. An error's captured frames reach the context of its call. So state of one call or one
  error is kept on that object, never in a module's `WeakMap` by it:
  - the lazy stack and the masked params of an error: one hidden `ERROR_STATE` on the error
    (`errors/error-state.ts`); a wrapped error and a `MultipleError` capture their stack once;
  - the running handler of a call: `ctx.$leyyo.running`;
  - the mark of a JSON body (`jsonInput`) stays a `WeakMap`, but shares one object for every body
    without a field of another source and keeps a given set instead of copying it.

  | 60 000 requests, 8 connections, medians of 3 | before | after | NestJS (Express) |
  | -------------------------------------------- | ------ | ----- | ---------------- |
  | mix: `heapTotal`                             | 101    | 67    | 60 MiB           |
  | mix: RSS                                     | 225    | 185   | 178 MiB          |
  | mix: collections, ms per 1000 requests       | 0.60   | 0.31  | 0.42             |
  | mix: median young collection                 | 0.42   | 0.14  | 0.17 ms          |
  | a refused write: `heapTotal`                 | 137    | 67    | 61 MiB           |
  | a refused write: ms per 1000 requests        | 4.71   | 0.81  | 0.61             |
  | a missing route: `heapTotal`                 | 108    | 56    | 54 MiB           |
  | a list: `heapTotal`                          | 84     | 47    | 57 MiB           |

  The price is up to 1.3 KiB more allocated by a refused call (the hidden property). No gain
  of latency is claimed: at 250 requests a second the p99 of both sides lies inside the noise.

- **The correlation id is made when it is first read.** A request that brings its own no longer
  makes a UUID that is thrown away: 0.6 KiB of 22 a read (2.7 %). `asl.run` of an empty call:
  2.97 to 4.06 million a second (`request.bench.ts`). A generator set with
  `asl.setCorrelationIdGenerator` runs at that first read too.
- **Tried and dropped, each below 2 % of a read (22 KiB):** the map of `CallInstances` made at its
  first instance (1.1 %), no `await` for a request without a body (1.1 %), the result of a call
  without a copy (none), the request object of `@leyyo/server` without conditional spreads (1.6 %).
- **V8's flags** (the same mix, NestJS measured with each). `--max-semi-space-size` of 16, 32 or 64
  and a growth factor of 4 bring neither side a clear gain; 8 saves about 10 MiB for 0.2 ms of
  collections more per 1000 requests. 1 MiB, which the Node.js documentation gives as the default
  under a memory limit of 512 MiB, costs both sides: 2.1 ms per 1000 requests against 0.4, and 3
  to 7 µs of CPU a request. A service in so small a container may set
  `NODE_OPTIONS=--max-semi-space-size=8`; leyyo never sets a flag itself.

## Notes on a placeholder of a param only the log shows (2026-12-24)

The HTTP client moved `url` and the duration of a call under `$internal` (http-323), and the
template `{{method}} {{url}} did not answer` was then filled with nothing. The rule was given with
the task; the points marked (session) are the session's own, not the user's.

- The error's own `message` and the log are filled from the params and from `$internal` (a param
  outside wins, as in the log); the log masks both. Every text for a caller (`publicMessageOf`,
  `localizeError`, the public JSON) drops the placeholder with one space beside it. An unknown
  placeholder stays (common-t2114).
- (session) An error that took over the message of the one it wraps (`from` without a message and a
  class without `defMessage`) tells the caller that error's public message. Its own text now holds
  the address and would have left with it.
- (session) An error revived from another service came without `$internal`, so nothing says which
  param is missing: in a localized text of this service every placeholder without a param is
  dropped for it. The peer's own message is left as it came (common-t2115).
- Without `$internal` a text costs one read of a property more.
- (session, 2026-12-24, nvl conflict-default-leak) A class names params of the same kind with
  `@ErrorDef({ internalParams })`: they stay where they are in `params`, so the code that reads
  `error.params['constraint']` (leyyo/record-mono, leyyo/orm-mono, the shared suites) is unchanged,
  and the masked entry moves them under `$internal` of what a caller gets. Chosen over moving them
  under `$internal` in every driver, which would have changed every reader in four repos; a
  default list on `BaseError` was not taken either, since an application's own param of the same
  name (`connection` of a socket) would vanish from its answers. The class without the option
  pays one read of a static property when its params are masked (once per error).

## Notes on an opener and a rule that secures its route by itself (2026-12-24)

Decided by proposal, by the session that works the todo, not by the user yet; it can be reversed
in one place (`keep` of `planMiddleware`, `workspaces/core/src/handler/compile.ts`).

- **The hazard.** A decorator tagged `opens-security` (`@Public` of `@leyyo/security`) dropped
  every middleware tagged `security` of the levels above it. A rule tagged `secures-itself`
  (`@Signed` of `@leyyo/server`, `@VerifyWebhook`, `@PaymentWebhook`, `@SmsReports`) is tagged
  `security` too, so `@Signed()` on a controller with `@Public()` on a method left that method
  without its signature check: open to anyone, with no error and no warning.
- **The rule.** An opener drops the rules that ask for a caller (tagged `security` only) of the
  levels above it, and never a rule tagged `secures-itself`: such a rule stays on the route
  whatever level it was put on (application, class or method). `@Public()` means "no user is
  needed", not "anyone may call"; a signature of the sender is not a check of a user.
- **Why not a start error instead.** The other choice was `DeveloperError` for "an opener drops a
  self-securing rule of a level above". It was not taken: the documented form under an
  `@Authenticate` of the whole application is `@Signed()` on the class with `@Public()` beside it
  or on its methods, and an error would refuse the method form although its only sensible reading
  (the signature is still checked, no user is asked for) is the safe one. Keeping the rule needs
  one condition in the plan and fails closed; an error would add a key, and a developer who
  silences it by moving `@Signed` to each method ends where the kept rule already is.
- **No way to take such a rule off below its level.** `@Skip` is refused for every middleware
  tagged `security` (`leyyo.core.middleware.skip-security`), a self-securing one included, and
  nothing new was added. Its `hint` and `fix` for a self-securing rule no longer name `@Public`
  (it would not help): the route moves to a class without the rule, or the rule goes on each route
  that needs it.
- **The count of routes a security layer would guard** (`securityNeeds`,
  `leyyo.core.security.none`) is unchanged: a route was already none when it or its class is
  opened or when its chain has a self-securing rule; now the chain of an opened method of a
  signed class has that rule too (common-t2109).
- **Cost.** Decided when the chain is planned (one more read of a rule's tags, only for a handler
  under an opener); nothing per call.
- Tests: `workspaces/core/test/opener-self-securing.test.ts` (common-t2105 to t2110).
- What reads it elsewhere and has to follow: leyyo/server-mono (its design section "`@Signed`
  secures its route by itself" and server-t710 state that a method's `@Public()` drops the class's
  `@Signed`), and the READMEs of `@leyyo/security`, `@leyyo/webhook-receiver` and the payment and
  SMS webhook rules where `@Public` beside a self-securing rule is described.

## Notes on a decorator conflict at the import (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1016), not by the user yet.

- A conflict of two decorators on one target (`def.conflicts`) used to be thrown when the second
  decorator was applied, so an import failed on it alone and a start found nothing else: five
  mistakes at once were reported one in the first start (vs-nest-mono `workspaces/mistakes`,
  nvl-t123). The process-wide registry now holds such a conflict during the setup
  (`registry.$leyyo.holdConflicts()`, set in `globalRegistry`), and the next `registry.check()`
  throws it, first and once; the start runs that check among its others, so the conflict comes
  in one `StartCheckError` with the keys of a config that does not load.
- Held only while the setup runs: after it (a unit loaded later) the conflict is thrown at once
  as a `LateSetupError`, and a registry of its own (`new Registry()`, the tests') throws at once
  as before. Code that decorates with the process-wide registry and never starts or checks it no
  longer sees the conflict; the start of an application and the test kit (`useTestApp`) always
  check it.
- A class decorator links its class at the import and checks it there: a conflict of that check
  is held the same way (every other problem of the link is still thrown), and it replaces the one
  its member decorator held, so one problem gives one error, the one that names the class.
- A decorator that may be used once and is repeated on one target (`leyyo.core.decorator.repeated`)
  is held the same way (nvl-1021, 2026-12-26): the first stays, the second is dropped, and when a
  class decorator links the class the held error is made again with the class's name
  (`Repeated.x`, not `x`). A repeat through `registry.assign` is still thrown at once.
- A member decorator has no class, so the error names it by the stack (`developerWhere.placeOf`):
  tsc runs member decorators in a static block of the class, and Node.js 24 writes that frame as a
  bare `<static_initializer>`, without the class. The class is then read from the compiled file,
  the last `class X {` before the frame's `static {` (nvl-1021, 2026-12-27): a conflict or a repeat
  on a class with no class decorator names `InvoicePrinter.monthlyInvoices`, not
  `monthlyInvoices`. Only on the way to an error; a bundle that lowers the decorators outside the
  class (esbuild) still names the member alone.
- Tests: `workspaces/core/test/setup.test.ts` (common-t2240 to t2245).
- Tests of the class read from the file: `workspaces/core/test/developer-guide.test.ts`
  (common-t2264).

## Notes on a placeholder of a text without a value (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1026), not by the user yet.

- `i18n.find` (and so `show` and the `t` helper of `@leyyo/template`) left a placeholder without a
  value as it was: a mail went out with `Order {{orderNo}} is on its way`, where nestjs-i18n
  renders it empty. A text is for a person, like the text of an error for a caller, which already
  drops such a placeholder (`formatPublicText`): it is now left out with one space beside it
  (`Order is on its way`), and warned about once per placeholder of the text
  (`a placeholder of a text has no value`), so the developer still sees the mistake.
- Only when params are given: without them `find` gives the text unfilled, as before, since a
  later step fills it (the `t` helper of `@leyyo/template` fills it from the data where it stands,
  template-t51, t57, t23). The first version (common-i18n 2.0.61) dropped them there too and broke
  that; 2.0.62 drops them only among given params.
- Dropped before anything is filled, so a value that reads like a placeholder stays. A text
  without `{{` costs one `includes` more.
- An error's text keeps a placeholder without a param as it is (common-t2114, the user's rule of
  2026-12-24); only a caller's text drops the placeholders of `$internal` and of a revived error.
  So vs-nest-mono `workspaces/live` (nvl-t292, an error's text) is unchanged.
- Tests: `workspaces/i18n/test/i18n.test.ts` (common-t2246).

## Notes on a language nobody translated (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1043), not by the user yet.

- `i18n.show` (a text for a person: a mail, a label, the `t` helper of `@leyyo/template`) gave the
  key when no language of the chain had the text, so a mail in a language without texts was all
  keys (`<h1>greeting</h1>`), where NestJS mails its fallback language. It now gives the text of
  the default language (`callLanguage.defaultLocale`, `en` unless set) before the key, with the
  same warning (`shownIn: en`). With `@leyyo/i18n-locale` the chain already ended in the default.
- Only `show`: `find` stays "a text that may be missing", and the texts of errors keep their own
  path (their message in code is English already). Ending the chain itself in the default was
  tried first and changed both (five tests of `texts.test.ts`).
- Tests: `workspaces/i18n/test/i18n.test.ts` (common-t2247).

## Notes on a unit entry a bundler renamed (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1055), not by the user yet.

- A bundle made without `keepNames` (esbuild) answered every area of a lazy unit with 500, and
  `leyyo.core.unit.entry-missing` said only "its module defines no target with that FQN": tsc
  emits a decorated class as `var X = class {...}`, esbuild renames the variable to `X2` to keep
  names apart, the class takes that name, and `@Fqn(FQN)` adds it. When the module defined the
  listed FQN with digits after it, the error now says so (`defined`), names the bundler and gives
  `keepNames: true` as the fix. Same key, so code that tells the errors apart is unchanged.
- Looked up only when the entry is missing: one pass over the known FQNs, at a failing load.
- Tests: `workspaces/core/test/catalog.test.ts` (common-t2248).

## Notes on the chain of a hidden error in development (2026-12-26)

Decided by the user on 2026-12-26 (nvl-1020, nvl-1030), on the proposal of the session that works
the nvl items.

- An answer that hides its error (a 5xx without `isShown`, sent as `leyyo.core.InternalError` and
  the like) told the caller nothing, also on a developer machine: a field another service renamed
  was only in the log of the caller's service, where nestia's 500 names it. The detail stays out
  of every answer outside `development`: the messages may carry another service's contract or a
  value of the call (CWE-209).
- In `development` (`deployment.environment`, so a process that did not state its environment
  never gets it) the body gets `chain`: the hidden error and its first causes down to eight, each
  with its public name and message, and the leaves of a MultipleError as `items` (a
  ValidationError's fields). No params, no stacks. `test`, `staging` and `production` are
  unchanged, and so is an error that is shown.
- Tests: `workspaces/core/test/error-chain.test.ts` (common-t2249).

## Notes on a `.env` the process did not read (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1034), not by the user yet.

- The core reads no `.env` file: Node.js does, when the process starts with `--env-file`
  (`node --env-file-if-exists=.env`, the start scripts of `leyyo new`). Started with plain `node`,
  a config whose keys were only in that file failed with "Correct these keys (environment, .env or
  the config files)", which sent the developer to a file that was right.
- When the config fails, the engine now reads `.env` of the working folder once and names the
  failing keys that the file sets while the environment has none of them
  (`unreadEnvFileKeys` in the params, and the start of the first line of the `fix`, which says the
  file was not read and how to read it). The fix keeps its shape, one line before the keys and one
  line per key, which the readers of the fix split. Without such keys the fix speaks of "a .env file read with
  --env-file". Nothing is read when the config loads.
- A required key that was never set reads `required, not set (a value of <type>)`, as Joi's "is
  required", where it read the parser's `Expected <type> at $.field, got undefined`. A key that
  was set and does not fit reads `must be one of 'EUR' | 'TRY'` for a union of literals and
  `must be a value of <type>` otherwise, as Joi's "must be one of [EUR, TRY]": every config value
  is text, so the parser's `got string` said nothing. The value itself stays out (it may be a
  secret; Joi leaves it out too), and a nested path keeps the parser's message (nvl-1034,
  common-t2252, common-t2254).
- Tests: `workspaces/core/test/config-env-file.test.ts` (common-t2251, common-t2252, common-t2254).

## Notes on the languages a caller gets (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1033), not by the user yet.

- A caller asking for a language without texts (`Accept-Language: de` of an application with `en`
  and `tr` files) got English texts in German formats under `Content-Language: de`, where
  nestjs-i18n answers its fallback language. The default policy takes every ISO 639-1 language, and
  the texts are not part of it until `@leyyo/i18n-locale` is attached with `allowed`.
- `languagePolicy.limitDefault(languages)` of the core limits `negotiate` of the default policy;
  `@leyyo/common-i18n` sets it at import to the languages of the application's own text files, its
  remote texts and the texts changed while running, with the default language. Only `negotiate`:
  a tag set by code or config (`accept`: `callLanguage.set`, `setDefault`, `prefer` of a stored
  preference) is not limited, so a configured default without a file of its own still loads.
- Only the application's own files count: the packages ship `en.json`, which says nothing of the
  languages the application serves, so an application without files of its own takes every
  language as before (formats in the caller's language).
- The set is built once per load of the texts and per default language, so a call reads one set.
- Tests: `workspaces/core/test/language.test.ts` (common-t2255),
  `workspaces/i18n/test/i18n.test.ts` (common-t2256).

## Notes on plurals of texts (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1033), not by the user yet.

- A text had no plural forms: the team picked `left#one` or `left#other` with `Intl.PluralRules`
  in its own code, where nestjs-i18n and `@nestjs/i18n` pick the form themselves. `find` and `show`
  now pick it from a number in `params.count`: `key#<form>` of `Intl.PluralRules` of the language,
  else `key#other`, else `key` (common-t2257).
- The forms are keys of the same flat entity, as the variations (`#hint`) already are: the files
  stay `Record<string, string>` (the `txt` rule), no nested objects as nestjs-i18n writes them.
- A key that names a form (`left#one`) is taken as it is; a `count` that is no finite number picks
  nothing. One `PluralRules` per language, made at its first use; a text without forms costs one
  or two map reads more when a `count` is given.

## Notes on the context of a decorator's own work (2026-12-26)

Decided by proposal, by the session that works the nvl items (nvl-1015), not by the user yet.

- `onDecorate` and `replace` of a `DecoratorSpec` get the context of the spec's targets
  (`DecoratorContextMap[K]`): a decorator of `['method']` reads `context.static` and
  `context.private` without a check of `context.kind`, and a check of a kind it cannot be put on
  does not compile (TS2367), as `decorate()` is typed by the targets since `@leyyo/core` 2.0.290.
  A spec with a wide list of targets gets every context, as before.
- Types only: the registry still refuses a wrong target at run time before it runs them, so the
  context they get is always one of the targets. Three checks of the core that the type now
  makes redundant were dropped (`IgnoreRules`, `@Field`, `@Isolated`); the decorators of other
  repositories compile unchanged (their checks of `kind` name a kind of their targets).
- `defineHost` returns a class decorator and `defineEndpoint` a method one
  (`DecoratorDef<O, 'class'>`, `DecoratorDef<O, 'method'>`; nvl-1039, 2026-12-26): `@Controller`
  on a method and `@Post` on a class (their aliases keep the targets) no longer compile, where
  they failed only when the file was loaded. The 15 repositories that define hosts or endpoints
  type-check unchanged.
- A definition that names its options type (`registry.define<O>({ targets: ['method'] })`) needs
  its targets as the second type argument (`registry.define<O, 'method'>`): with one argument the
  targets fall back to every target, and the decorator compiles anywhere. `@HttpApi`, `@Status`,
  the event-stream, document and error decorators and `@Path`, `@Query`, `@Body` and the other
  sources of `@leyyo/common-http` were such (common-t2262). A decorator that passes its context on
  to them is typed by its own target too (`UniversalDecorator<'method'>`).
- Tests: `workspaces/core/test/decorator-targets.test.ts` (common-t2253, common-t2261).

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
- New stores (user, 2026-11-07): leyyo/timeseries-mono (being built) and newsql-mono.
  leyyo/vector-mono is done (4.1.0 on Verdaccio, 2026-11-07): the base with a memory store, the
  Qdrant, Chroma, pgvector (on `@leyyo/sql-postgres`), Weaviate, Redis (on `@leyyo/cache-redis`),
  Pinecone, MongoDB Atlas (on `@leyyo/document-mongodb`), Milvus, LanceDB and Faiss drivers and a
  LangChain adapter (leyyo rule mon.11.26); Milvus and Pinecone have not run the shared suite yet,
  what is left is in its `docs/todo.md`. leyyo/widecolumn-mono is done (4.1.0 on Verdaccio, 2026-11-07): the base
  with the row model and a memory database, and the Cassandra (ScyllaDB too), Bigtable, HBase
  (REST, through `@leyyo/http`) and Azure Table drivers (leyyo rule mon.11.24); what is left is in
  its `docs/todo.md`. leyyo/graphdb-mono is done (4.1.0, 2026-11-07): the base
  with a memory graph, and the Neo4j, Memgraph, Dgraph, ArangoDB, ArcadeDB, Neptune (openCypher)
  and Gremlin drivers; what is left is in its `docs/todo.md`. leyyo/search-mono is written
  (2026-11-07, 4.1.0 on Verdaccio): the base with a memory engine, and the Elasticsearch,
  OpenSearch, Meilisearch, Typesense, FlexSearch, Fuse.js and Algolia drivers (leyyo rule
  mon.11.27); Algolia has not run the shared suite yet. Its first user is leyyo/entity-mono
  (`FilterRequest.query`, pair search, reindex). Each one, like sql, document and
  columnar: a named connection pool and a host in the lifecycle; `ping()` and a non-critical
  `<area>-<name>` health check for `@leyyo/app-infra` (optional peer); a memory driver and a
  shared suite under `/testing`. They need no CLI kind of their own; `leyyo generate provider`
  covers their drivers. Wide-column stores (Cassandra, ScyllaDB) live in widecolumn-mono, not
  document-mono.

### transports (done 2026-11-06, 2026-11-07)

- Built: cron in leyyo/scheduler-mono, broker events in leyyo/broker-mono, pub/sub in
  leyyo/pubsub-mono, MQTT in leyyo/mqtt-mono, job queues in leyyo/queue-mono, WebSocket in
  leyyo/websocket-mono, gRPC in leyyo/grpc-mono; what is left of each is in its own
  `docs/todo.md`. The CLI (leyyo/cli-mono 4.1.26) generates, lists and checks the hosts of all of
  them.
- NATS: a driver of leyyo/broker-mono (`workspaces/nats`), so it needs no kind of its own.

### infra

- Logs of the call fields (leyyo rule ctx.9): the log schema maps the transports' call sets by
  default, and the developer's `mapContext` adds only their own fields; `@leyyo/log-ecs` gets
  fields for them (`http.route`, `messaging.destination.name`, `rpc.method`...) in its template.
- OpenTelemetry: traces and metrics, the correlation id and the context fields carried into spans.
- Health endpoints and Prometheus metrics are built in `@leyyo/app-infra` of leyyo/app-mono
  (`/infra/live`, `/startup`, `/ready`, `/metrics`); the mqtt, pubsub and queue hosts register
  their checks, and since 2026-11-07 also broker, cache, sql and document (`Broker.ping` only
  says whether the connection is open; `SqlDatabase.ping` runs `SELECT 1`), and columnar
  (`ColumnarDatabase.ping`, `SELECT 1`; on BigQuery every check is a query job).
- Prometheus metrics of the libraries (2026-11-07): through `@leyyo/app-infra` when the application
  imports it, label `connection` for the connection's name, never ids or query text in labels.
  Published: broker, pubsub, mqtt, queue, scheduler, cache, sql, document, the HTTP client and
  websocket. Left: columnar, graphdb and timeseries (their sessions are adding them),
  widecolumn and vector.

### cli

- Built (leyyo/cli-mono): `leyyo new`, `generate` (every kind of the platform, the transports
  included), `list`, `routes`, `config`, `openapi`, `info`, `update`, `doctor` and `@leyyo/build`.
  Left: catalogs of lazy units, once a real one exists (leyyo-cli notes).
- `leyyo migrate nest` (user, 2026-11-08): a ts-morph codemod from NestJS to Leyyo, a report
  first (`--dry-run`); after the refactor, grown while the NestJS projects move to impala-rd (its
  `docs/todo.md`).

### developer errors that guide (user, 2026-11-08)

A developer error tells the developer what to do, not only what went wrong. Each one has four
parts:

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
  `leyyo.core.fqn.read-before-set`, `leyyo.core.unit.cycle`, `entry-missing`, `lifecycle-busy`, a
  setup never attached, a middleware without its callback, a middleware of another context, the
  config load errors (keys and sources, never values), the DI factory cycles.
- After the refactor, while the APIs stand still.

### call scope (user, 2026-11-08; core and HTTP done 2026-11-09)

NestJS's request scope done the Leyyo way: one instance per call (HTTP request, event, job, gRPC
call...), for a resource that is opened in the call and closed when it ends (a tenant's database
connection, a unit of work).

```ts
@Injectable({ scope: 'call' })
class TenantDb implements CallScoped {
  @Inject(DbPool) accessor pool!: DbPool;
  private _conn: Conn | undefined;

  async execute(sql: string): Promise<Rows> {
    this._conn ??= await this.pool.connect(ctx.tenantId); // opened on first use
    return this._conn.execute(sql);
  }

  async complete(): Promise<void> {
    await this._conn?.commit();
  }
  async fail(error: BaseError): Promise<void> {
    await this._conn?.rollback();
  }
  async release(): Promise<void> {
    await this._conn?.release();
  }
}

@Injectable()
class OrderService {
  @Inject(TenantDb) accessor db!: TenantDb; // a singleton; every read answers the current call's
}
```

- `@Injectable({ scope: 'call' })` is typed (overloads) to accept only a class implementing
  `CallScoped`: `complete()`, `fail(error)`, `release()`; a class without them does not compile.
- The class carries its lifecycle; the classes that inject it write a plain `@Inject` and stay
  singletons. `@Inject accessor` never keeps a call-scoped instance: each read takes it from the
  active context, so the scope never spreads up the chain as in NestJS.
- The instance is created on its first read in a call and kept in the context under the class's
  token; a call that never reads it creates nothing and runs no hook.
- Two phases, run by the transport, never by application code: `complete` or `fail` before the
  answer is written, in creation order (a failing `complete` turns the call into an error answer);
  `release` after the answer is sent or the stream ended, in reverse order, every one even when one
  fails (failures are logged). A stream's `complete` runs at its end; a failure then can only be the
  stream's last item.
- Read outside a call (a field initializer, a singleton at startup): a developer error
  `leyyo.core.di.call-scope-outside-call`. A fork (`asl.fork`) uses the instance of its parent but
  never releases it.
- Internally every context holds an `AsyncDisposableStack`; the test kit (`@leyyo/test`) gets a
  helper that checks `complete`, `fail` and `release` ran.
- Done (2026-11-09) in `@leyyo/core`: the scope and its type, the container (`call-scope-outside-call`,
  `call-scope-captured`), the two phases in `compileHandler` (`deferRelease` for a transport that
  holds resources while it writes), and `callRunner.run(kind, fn)` for work outside the pipeline.
  HTTP needed no change: a body is serialized inside the call, so releasing when the call ends is
  after the answer is built, and a stream releases at its end.
- The other transports (2026-11-09): broker, queue, pubsub, mqtt, grpc and websocket open the
  context of a message themselves and join it (`joinScope`); a joined call owns the instances when
  its context has none, so they work per message without a change. GraphQL opens its operation with
  `callRunner.run(..., { failureOf })`: the resolvers of one operation share its instances, and an
  operation with errors fails them instead of completing. The test kit has `app.inCall(fn)`.

### setups without a required attach (user, 2026-11-08; done 2026-11-09)

Every data source and provider is set up with a chain that ends in `.attach()` (`dsr.4`, `prv.7`);
a forgotten `.attach()` is a mistake the core has to track (`provider._pending`,
`leyyo.orm.not-attached`, `$testForgetPending`). The chain stays, `.attach()` becomes optional:

```ts
SqlSqlite.configure({ file: ':memory:' }); // `main`, built at the start
SqlSqlite.named('cache').configure({ file: './data/cache.db' }).native({ ... }); // built at the start
const reports = SqlSqlite.named('reports').configure(SQL_SQLITE_CONFIG).attach(); // built here
MemoryHttpProvider.named('admin').configure({ ... }).http({ contextPath: 'admin' });
```

- `named(name)` is a static entry and comes first; it answers an object with only `configure`, and
  the chain after `configure` has no `named`, so the order is enforced by the types. Without
  `named` the name is `main`. The name is known on the first call, so a name taken twice fails on
  its own line.
- `configure(...)` opens an entry in the pool; the steps after it (`.native`, `.http`, `.client`,
  `.handle`, `.hook`, ...) fill it, each at most once (`repeated-option` stays).
- Without `.attach()` the instance is built when the lifecycle starts (before the lock), or on a
  `get` before the start; its option errors carry the stack of the `configure` line. Nothing is
  built while a request runs.
- With `.attach()` the instance is built on that line (option errors there) and returned.
- After the instance is built, a step of the chain is a developer error
  (`leyyo.core.setup.sealed`).
- `create(name?)` stays as an alias of `named`, so `create(name).configure(...).attach()` keeps
  compiling everywhere; the tracking of setups never attached is deleted.
- The CLI's templates (`leyyo generate`) leave `.attach()` out; code that wants the instance in a
  variable writes it.
- Done (2026-11-09): `ProviderSetup` and `provider.verify()` in `@leyyo/core` 4.1.109
  (`Provider.named`, `attachGuard` with `skipCreator` in the setup's constructor); the pools and
  setups of sql (with knex and kysely), broker, bucket, cache, columnar, document, graphdb, legacy,
  llm, mqtt, pubsub, queue, search, timeseries, vector and widecolumn (static `configure` and
  `named` on each `{Area}Base`), the entity stores, the ORM adapters and the gRPC clients; the CLI's
  hints; the rules `dsr.4.5`-`dsr.4.7` and `prv.7.8`. The ORM adapters and the memory drivers keep
  `create(name)` (no static `configure`).
- The README examples start with `configure(...)` or `named(name)` (2026-11-09); `SqlKnex` and
  `SqlKysely` have the static `configure` and `named` too. Left: publishing leyyo/cli-mono, whose
  change is committed and pushed.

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

- A test kit for applications: started early, on 2026-11-08 (user), in leyyo/test-mono
  (`@leyyo/test`, `@leyyo/test/vitest`; leyyo rule mon.11.29), with `testResets` of
  `@leyyo/core`. What is left (the resets of every area, the remote client on the in-memory
  server, SQLite for SQL tests) is in its `docs/todo.md`.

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
- The i18n service tells the services when texts change (user, 2026-11-08; leyyo rule `nam.3`,
  which has the table). Each message names its model in `fqn`:
  - `{enum FQN}.i18n-enum-changed` ("enum" is an enum or a literal), `{ fqn, keys? }`: holders of the pairs clear those
    values' pairs, all of the enum's without `keys` (leyyo/entity-mono);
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

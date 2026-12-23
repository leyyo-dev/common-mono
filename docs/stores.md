# Stores

Decided by the user on 2026-12-07: every area that keeps state of its own in a database attaches
its store as `@leyyo/outbox` does, with a setup. This file is the convention and the inventory of
the areas it covers; the work left is in `docs/todo.md` (the items named below).

## 1. The convention

```ts
import { LockRecords } from '@leyyo/lock-records';

LockRecords.create().configure({ store: 'main' }).attach(); // the lock store `main`
LockRecords.create('audit').configure({ store: 'audit', collection: 'audit_locks' }).attach();
```

- **A setup per backend package**, named `{Area}{Backend}`: `OutboxSql`, `LockRecords`,
  `LockCache`, `SchedulerRecords`, `SignedLinkSql`. Its constructor is private;
  `create(name = 'main')` starts it.
- **`configure(options)`, once**: the connection of the backend (`store` of an entity store,
  `sql` of `@leyyo/sql`, `cache`, `document`) and the area's tuning. A second call and an
  `attach()` without it are developer errors (`leyyo.{area}.{backend}.configured`,
  `.not-configured`).
- **`attach()`** builds the store and hands it to the area: `{area}.attach(name, store, options)`,
  which keeps the stores by name and answers the attached one. A taken name is
  `leyyo.{area}.name-taken`. Only the application attaches.
- **Names.** Every area keeps its stores by name, `main` by default; code that needs one reads
  `{area}.get(name?)`. An area that uses a single store reads `main` and refuses nothing else.
- **The backend connection loads late.** The setup names it; the store asks the connection's pool
  (`sqls.get(sql)`, `recordStores.get(store)`) when it first runs, so the backend package is a
  peer that importing the setup does not load.
- **Memory.** `{area}.attachMemory(name?)` keeps the state in the process. Without an attached
  `main`, an area makes a memory one when it first needs it, as the outbox does (its design,
  section 3): in `development` and `test` with a developer warning, elsewhere refused at the
  start unless a reason is given (`memory: { reason }`, `{AREA}_MEMORY_REASON`).
- **Backends.** `-records` (on the system records of `@leyyo/record`, so on every record
  store, SQL or document) is the default backend. A store goes straight onto an area (`-sql` on
  `@leyyo/sql`, `-document` on leyyo/document-mono) only where it must write in the caller's
  transaction (the outbox) or needs a claim the records cannot make atomic.
- **The contract** is `{Area}Store` in the base package; its shared suite is
  `{area}StoreSuite` of `@leyyo/{area}-testing`, and every backend runs it.
- **No deprecation** (common-mono `docs/release.md`, before the first npm release): an area that
  moves to the convention drops its old way (`use(...)`, `useStore(...)`, `.store(...)` of
  another setup, `configure({ store })`) in the same change.

## 2. Inventory (2026-12-07)

| Area                 | Contract                                          | Attached today                                                    | Backends                                                         | Todo          |
| -------------------- | ------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- | ------------- |
| outbox               | `OutboxStore`                                     | `OutboxSql.create(name).configure({ sql }).attach()`              | sql, memory; document planned (outbox-5)                         | the model     |
| lock                 | `LockStore`                                       | `locks.use(recordsLockStore({ store }))`                          | records, cache, memory                                           | lock-47       |
| scheduler            | `SchedulerStore`                                  | `.scheduler({ store: recordsSchedulerStore(...) })`               | records, memory                                                  | scheduler-331 |
| delayed              | `DelayedStore`                                    | `DelayedRecords.create().configure({ store }).attach()`           | records, memory                                                  | delayed-107   |
| webhook (sending)    | `WebhookStore`                                    | `webhooks.use(recordsWebhookStore({ store }))`                    | records, memory                                                  | webhook-164   |
| webhook (receiving)  | `WebhookIdStore`                                  | the receiver's `ids` option                                       | memory only                                                      | webhook-165   |
| flow engine          | `RunStore`, `BlueprintStore`, `TaskStore`, tables | `FlowRunRecords.create(name).configure({ store }).attach()`       | flow-records (runs), flow-entity, memory                         | —             |
| flow saga            | `RunStore` of the saga                            | `SagaRunEntity.create().configure({ store }).attach()`            | records (`@leyyo/entity`), one store `main`                      | —             |
| signed links         | `SignedLinkStore`                                 | `signedLinks.use(sqlSignedLinkStore('main'))`                     | link-sql, link-document, memory                                  | server-523    |
| idempotency          | `IdempotencyStore`                                | `idempotency.use(...)`                                            | records, memory                                                  | caller-361    |
| sessions             | `SessionStore`                                    | `sessions.useStore(recordsSessionStore({ store }))`               | records, memory                                                  | caller-362    |
| chunked uploads      | `ChunkStore`                                      | `ChunkedUploader.create().store(recordsChunkStore(...))`          | records, memory                                                  | file-181      |
| data protection      | `ProtectionKeyStore`                              | `dataProtection.configure({ store: new EntityKeyStore() })`       | protect-entity, memory                                           | protect-60    |
| broker consumers     | `BrokerEventLedger` (the inbox)                   | `BrokerInboxRecords.create(broker).configure({ store }).attach()` | records (`@leyyo/broker-records`), cache (`eventLedger`), memory | —             |
| playbook hook server | `HookChannelStore`, `HookRegistryStore`           | `HookStoreRecords.create().configure({ store }).attach()`         | records, memory                                                  | playbook-159  |
| entity               | `OutboxStore` (`EntityOutboxStore`)               | `EntityOutbox.create().configure({ broker }).attach()`            | records (`@leyyo/entity/outbox`)                                 | —             |

Not in the convention:

- **queue**: the jobs live on the driver's server (pg-boss in PostgreSQL, BullMQ in Redis, SQS);
  jobs added in a transaction go into `@leyyo/outbox` since 2026-12-07.
- **broker, pubsub, mqtt**: the server keeps the messages (pubsub and MQTT deliver at most once);
  a consumer's inbox is the event ledger (2026-12-23), with a records backend (`@leyyo/broker-records`).
- **bucket**: it is the storage itself.
- **email, sms, payment**: providers; the repeats of payment webhooks go through
  `@leyyo/caller-idempotency`.
- **migrate**: its ledger lives in the target of each area (`sql-migrate`, `columnar-migrate`) and
  its lease in `@leyyo/lock`.
- **template**: its cache store is a cache, not state (`TemplateCacheStore`).
- **history**: leyyo/history-mono is a service whose `HistoryStore` is its own repository.

## 3. The records contract (the user, 2026-12-07)

The stores of the areas above are leyyo's own persistence, not an application's: their data has
one shape and their queries are known before they run. So one contract serves them all, and each
backend implements it once instead of every area implementing every backend (todo entity-803).

### 3.1 Why one contract fits

- **One shape.** A record is a key, a revision, a few indexed fields (`dueAt`, `expiresAt`,
  `state`, `owner`) and a JSON body. It fits a SQL table, a document collection and a key-value
  store alike.
- **Known queries.** No free filters (the operators of `pag.2.5`), no relations, no projections
  an application asks for: equality, `in` and time comparisons on declared indexes, an order and
  a limit.
- **leyyo owns the schema.** The area names its collection, indexes and TTL; the schema step
  (`records.{namespace}.{store}`, `leyyo run core.schema`) makes them. The application never
  touches them.
- **Strict.** Every area states the capabilities it needs; a backend without one stops the start
  with a developer error naming it, never a silent fallback.

### 3.2 The contract

`RecordCollection` of `@leyyo/record` is the contract today, on every record store
(PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, DynamoDB, Firestore,
ClickHouse, memory), with the shared suite `recordStoreSuite`.

| Part              | Calls                                                                                                     | State                    |
| ----------------- | --------------------------------------------------------------------------------------------------------- | ------------------------ |
| a source          | the backend's connection, opened late; `now()` (the store's clock); `ensure()` and `plan()` (the schema)  | built (the entity store) |
| keys              | `get`, `insertIfAbsent` (a taken key comes back), unique and partial indexes                              | built                    |
| writes            | `update` and `remove` by revision (compare-and-set), races of the database written again                  | built                    |
| read-change-write | `upsert`, `modify(key, change)` (counters, sets; again on a lost race)                                    | built 2026-12-07         |
| queries           | `find({ where, orderBy, limit, offset, select })` and `count`, on indexed fields only                     | built                    |
| work              | `claimDue({ limit, leaseMs, token })`: native (`SKIP LOCKED`, `READPAST`) or a CAS loop                   | built                    |
| expiry            | a TTL field that reads as missing at once; `expire()` by a TTL index or a sweep                           | built                    |
| capabilities      | `claimDue`, `expire`, `clock`: `native`, `fallback` or `none`                                             | built                    |
| transactions      | `join(tx)`: the collection inside a transaction of its store, for areas that write with the caller's work | built 2026-12-07         |
| durability        | `durable` or `ephemeral` per backend; an area that needs `durable` refuses an `ephemeral` one             | built 2026-12-10         |
| batch writes      | several inserts in one call (the outbox, file chunks)                                                     | built 2026-12-10         |

### 3.3 Decisions

- **Extend the records, no second contract.** The layer the user asked for exists in
  `RecordCollection`; it grows, nothing parallel is built next to it.
- **`modify` instead of `increment`.** A counter is `modify(key, (v) => ({ n: (v?.n ?? 0) + 1 }))`;
  one call covers counters, sets and every other read-change-write step, on every store, without a
  native operation per database. A native increment is added only if a measurement asks for it.
- **A cache is a backend only as `ephemeral`.** Redis keeps nothing that must survive (`cas.1.3`),
  so it may back the areas whose state may be lost (locks, idempotency keys, rate counters,
  sessions) and is refused by those that need `durable` (the outbox, flow runs, delayed jobs,
  scheduler runs, webhook deliveries).
- **NewSQL rides the SQL stores.** CockroachDB, TiDB and YugabyteDB speak the PostgreSQL or MySQL
  protocol; Spanner needs a store of its own when an application asks for it.
- **Names.** `RecordCollection` (the repository) and the entity store as its source; no
  `Leyyo`/`Common` prefix (`nam`).

### 3.4 Where it lives (the user, 2026-12-07)

- **leyyo/record-mono.** The record stores and the record collections leave leyyo/entity-mono for a
  monorepo of their own: `@leyyo/record` (the store contract, `recordStores`, `RecordCollection`,
  the memory store in `/testing`), `@leyyo/record-testing` (the shared suites), the shared adapters
  `@leyyo/record-sql` and `@leyyo/record-document`, and one driver per database
  (`@leyyo/record-postgres`, `-mysql`, `-mssql`, `-oracle`, `-mongodb`, `-couchbase`, `-cosmos`,
  `-dynamodb`, `-firestore`, `-sqlite`).
- **The direction.** `@leyyo/entity` builds on `@leyyo/record`; nothing in record-mono depends on
  entity. A feature's store depends on `@leyyo/record` only, so it no longer pulls `@leyyo/entity`.
- **Names.** `EntityStore` is `RecordStore`, `entityStores` is `recordStores`, the codes
  `leyyo.entity.store.*` and `leyyo.entity.records.*` are `leyyo.record.store.*` and
  `leyyo.record.*`; no deprecation, the old names go in the same change (`docs/release.md`).
- **What stays in entity.** The ClickHouse replica (`@leyyo/entity-clickhouse`, fed from the
  outbox), the host that checks the repositories at the start (`EntityStoreHost`) and the
  repository parts of the shared suite.

### 3.5 Built 2026-12-10

- **Durability.** `RecordStore.durability` (`durable` unless the adapter says otherwise) and the
  collection's `durability` (`durable` by default); a durable collection on an ephemeral store is
  `leyyo.record.store.ephemeral` at its first use. No ephemeral store exists yet; a Redis record
  store, and the areas that may live on it (`durability: 'ephemeral'`), come when one is asked for.
- **Batch writes.** `insertMany(entries)`: one transaction, all or none, where the store has
  them, else one by one; one statement per record, a native multi-row insert when a measurement
  asks for it.
- **A repository's transaction.** `alongside: (tx) => ...` of the write options of an entity
  repository runs in the write's transaction; the area joins it with `collection.join(tx)`. The
  outbox keeps the `@leyyo/sql` transaction of its kind: a record store transaction and an
  `@leyyo/sql` one are not the same work.

# Hooks

Decided on 2026-11-08. A library tells an application that comes later (a central registry, a
scheduler server, ...) what its instances do, and takes its commands, through hooks. Leyyo defines
the hook interfaces and calls them; how an event travels is a transport, chosen by the
application: one of the two of Leyyo (HTTP, broker) or its own.

## 1. Principles

- **Interfaces now, clients later.** Every area has its own hook interface (`SqlHook`,
  `CacheHook`, ..., `SchedulerHook`); the package calls it at fixed points. Nothing is sent while
  no hook is attached, and nothing is computed for it (no digest, no metadata).
- **One way to attach, everywhere.** The pool of an area attaches a hook with the same method:
  `sqls.hook(h)`, `caches.hook(h)`, `brokers.hook(h)`, `schedulers.hook(h)`. The method has the same
  name in every area and takes that area's interface. Several hooks may be attached; each gets
  every event. Only the application attaches (`attachGuard`, as `.attach()`).
- **The same method names.** Every hook interface names its events alike: `opened`, `closed` for
  connections; the scheduler adds its own (`registered`, `started`, `progressed`, `finished`) and its
  commands. An area's event types are its own.
- **Never in the way.** A hook never blocks or fails the work it reports: its calls run after the
  work, are not awaited by it, and a failure is logged (`warn`) and dropped. Events carry no values
  of the work itself (no rows, messages, payloads), only what describes the instance.
- **Metadata, never measurements.** Hooks tell what exists and how it is set up (connections,
  endpoints, policies, assignments, levels), never how much or how often: no counts of queries,
  messages, reads, writes, failures or listens, no durations, rates or lags, in any area. Those are
  metrics, collected by the structures made for them (the Prometheus metrics of each package,
  `inf`); a hook never repeats them, and sending them would make the hooks chatty: traffic that
  grows with the work instead of with changes (the user, 2026-11-10). A hook sends when something
  changes, plus a rare refresh. "Used since" (`endpoint-observed`) is a yes or no, not a count.
- **Unless they must not be lost.** An area whose events carry data a server needs (the search
  documents of leyyo/entity-mono) sends them with the hook set's `deliver` instead of `emit`: it
  waits for every hook and rejects when one fails, so the caller retries the event (the broker's
  retry and dead letter topic).
- **`/leyyo/` is Leyyo's.** Every HTTP endpoint Leyyo defines is under `/leyyo/`: the endpoints
  an application serves to take hook events (`/leyyo/hooks/...`) and those a library serves inside
  a service (`/leyyo/scheduler/...`). An application never puts a route of its own under
  `/leyyo/`, so the two never collide; `@leyyo/server` refuses such a route at startup (`reserved-path.ts` of leyyo/server-mono).
  An application that is the other side of a contract (a text server, an admin panel) serves the
  contract's routes from its own namespace, with a controller that extends it: `HookServerApi` of
  `@leyyo/http` for `/leyyo/hooks`, `I18nReadApi` of `@leyyo/i18n` for `/leyyo/i18n` (2026-12-26).
- **No secret leaves in clear.** A field marked `@Secret()` in the driver's config goes out as a
  digest (section 4); objects only code gives (credentials, TLS objects, functions) are left out
  and named in `omitted`.
- **Every channel has a direction** (the user, 2026-11-10): `upstream` toward the **hub**, the
  central application (a hook server, a registry, a text server), `downstream` from the hub to
  the services. The name of a channel stays the name of its event; the direction is part of its
  definition, never of its name. "Up" is always the hub, from whichever side it is read (unlike
  inbound and outbound). One word each, no aliases (`toHub` and `fromHub` were weighed and
  left out): code says `upstream` and `downstream`, the docs call the central side the hub.

  | Direction    | Carries                                       | Examples                                                                      |
  | ------------ | --------------------------------------------- | ----------------------------------------------------------------------------- |
  | `upstream`   | events: what happened                         | `opened`, `closed`, the runs of a scheduler, the search documents of entities |
  | `downstream` | commands and changes: what to do or to update | the commands of a scheduler; the changes of texts and lookups (to come)       |

  A service sends upstream with `emit` and `deliver` of a hook set; the central application sends
  downstream with `dispatch`. One hub per application is planned for the downstream side: the
  entities and components declare what they need, the hub keeps one subscription per need over the
  transports and hands the changes inside the process as local events (to do).

### 1.1 Where a hook is attached

A hook is attached at three levels; an event goes to the hooks of one connection when it has
any, else to the defaults:

| Level             | Call                                                                                      | Reaches                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| every data source | `sourceHooks.hook(h, { override? })` of core                                              | every connection of every area (sql, cache, broker, ...), also those a library opens for itself: one call for the whole process |
| one area          | `sqls.hook(h, { override? })`                                                             | every connection of that area                                                                                                   |
| one connection    | `.hook(h)` of its setup (`SqlPostgres.create('reports').configure(...).hook(h).attach()`) | that connection only                                                                                                            |

- A connection without hooks of its own sends to every default (every data source, then its
  area).
- A connection with hooks of its own sends only to them; the defaults are skipped.
- A default attached with `override: true` wins: it takes the events also of connections with
  hooks of their own, and their own hooks are skipped then.

## 2. Data sources

Every data-source base (`dsr`: sql, newsql, document, cache, broker, queue, pubsub, timeseries,
graphdb, vector, widecolumn, columnar, bucket, search, legacy, the mqtt clients) calls its hook when
a connection opens and when it closes.

```ts
interface SourceOpened {
  readonly service: string; // the application's package name without its scope; 'unknown' without one
  readonly pod: string; // the host name: the pod in Kubernetes
  readonly area: string; // 'sql'
  readonly tech: string; // 'postgres'
  readonly name: string; // 'main'
  readonly driver: string; // the driver class's FQN, else its name
  readonly given: 'options' | 'config'; // how .configure(...) was given
  readonly config?: {
    readonly fqn: string; // 'leyyo.sql.postgres.SqlPostgresConfig' (a named instance's fork)
    readonly prefix: string; // 'SQL_POSTGRES'
    readonly keys: readonly ConfigKeyReport[]; // where each key came from (env, alias, fallback, default); never values
  };
  readonly fields: Readonly<Record<string, unknown>>; // the resolved options; secrets as SecretDigest
  readonly omitted: readonly string[]; // fields only code gives, left out
  readonly hasNative: boolean; // .native(...) was given (its values are not sent)
  readonly sharedWith?: { readonly area: string; readonly name: string }; // dsr.5.5
  readonly openedAt: string; // ISO 8601, UTC
}

interface SourceClosed {
  readonly service: string;
  readonly pod: string;
  readonly area: string;
  readonly tech: string;
  readonly name: string;
  readonly closedAt: string;
  readonly openMs: number; // how long it was open
}

interface SourceHook {
  opened?(event: SourceOpened): void | Promise<void>;
  closed?(event: SourceClosed): void | Promise<void>;
}

type SqlHook = SourceHook; // each area names its own; drivers may add fields to `fields`
```

`SourceOpened` answers the questions of a registry: which service uses which source, through which
driver and config, with which parameters, and whether two services use the same password
(their digests are equal) without anyone seeing it.

## 3. Transports

A transport carries the events of any hook and the commands back. Leyyo has two; an application
may write its own against the same interface.

```ts
interface HookTransport {
  /** Sends one event of a channel ('sql.opened', 'scheduler.finished'). */
  send(channel: string, data: object): Promise<void>;
  /** Asks the other side for data of a channel and waits for the answer. */
  request<R>(channel: string, data?: object): Promise<R>;
  /** Listens to a channel the other side writes to; returns what stops it. */
  consume(
    channel: string,
    handler: (data: unknown) => Promise<void>,
    options?: HookConsumeOptions,
  ): Promise<() => Promise<void>>;
}

interface HookConsumeOptions {
  /**
   * `shared` (default): each item reaches one instance of the service (a trigger, a clear).
   * `broadcast`: every instance gets every item (a pause, a cancel, clearing a cache).
   */
  readonly mode?: 'shared' | 'broadcast';
}

sqls.hook(transport, { digestKey }); // any area takes a transport as it takes a hook
```

- **HTTP** (`@leyyo/http`): `httpHookTransport(client, { path, pollMs, group, instance })` over an `HttpClient` of
  `@leyyo/http`. A central application of the same system takes a client with `audience: 'internal'` (or a
  `service` / `tokenProvider`): an `external` client sends none of the context and revives none of the
  central application's errors (http-t294, http-t296). `path` is `/leyyo/hooks` unless the application says otherwise. `send` is
  `POST /leyyo/hooks/{channel}`, `request` is `POST /leyyo/hooks/{channel}/request` with the answer
  as its body, `consume` polls `GET /leyyo/hooks/{channel}?mode=&group=&instance=[&after=<cursor>]`
  every `pollMs` (5000 by default; HTTP cannot push; see the consume modes below; a `shared` poll
  adds `&ack=on` and acknowledges with `POST /leyyo/hooks/{channel}/ack`). The receiving application serves exactly these routes, the same for
  every area, and answers a poll with a `HookPollResponse`:

  ```ts
  interface HookPollResponse {
    readonly items: readonly unknown[]; // written to the channel after the cursor, oldest first
    readonly cursor?: string; // asked with next time; without it the previous cursor stays
    readonly ids?: readonly string[]; // delivery ids, one per item, for a poll with `ack=on`
  }
  ```

  The first `broadcast` poll has no `after`; a `shared` poll never has one. The handler is called per item, in order; a failed poll or
  handler is logged and polling goes on, and the function `consume` returns stops it. The client
  is the application's: for a central application of the same system it is `internal` (a
  `tokenProvider`, or `audience: 'internal'`) and carries the context and revives its errors; for
  a third party it is `external` and sends nothing of the context (http-t294, http-t295). It
  authenticates as every `HttpClient` does: a bearer token (`tokenProvider`), optionally made by
  the OIDC client-credentials provider of the package, or an `Api-Key` header (`nam.8.2`),
  `headers: { 'Api-Key': key }`:

  ```ts
  oidcClientCredentials({
    issuer, // the token endpoint is read once from {issuer}/.well-known/openid-configuration
    tokenUrl, // or given; then nothing is discovered
    clientId,
    clientSecret, // sent by HTTP Basic (client_secret_basic)
    scope,
    audience,
    earlyRefreshMs, // 60 s: the token is renewed this long before expires_in runs out
  }): TokenProvider;
  ```

  It posts `grant_type=client_credentials` form encoded, keeps the token (5 minutes when the
  answer has no `expires_in`), shares one request between concurrent callers, and fails with
  `OidcTokenRefusedError` when the endpoint refuses, `OidcAnswerError` when an answer lacks
  `token_endpoint` or `access_token`.

- **Broker** (`@leyyo/broker`): `brokerHookTransport(broker)` over a `BrokerBase`. `send`
  produces to `leyyo.{channel}`, `consume` subscribes to it (see the consume modes below),
  `request` is a request and a `HookReply` on `leyyo.{channel}.reply`, matched by a correlation id.
- **Others** (WebSocket, a queue, ...): any object that implements `HookTransport` fits; Leyyo may
  add more transports later, none is required.
- **Consume modes.** The broker transport consumes `shared` with one group per service
  (`<service>.hook-<channel>`) and `broadcast` with one group per instance
  (`<service>.hook-<channel>.<instance>`, `nam.9.7`). The HTTP transport adds `mode`
  (`shared` or `broadcast`), `group` (the service) and `instance` (the pod) to every poll, in
  this order, both kebab-case: `group` is the application's package name without its scope
  (`systemInfo.serviceName` of core) and `instance` its host name, lowercase with other
  characters as `-`, unless the transport is given others; a `shared` consume without a group is
  a developer error.
  - `broadcast`: the cursor is the instance's own. The poll sends `after` (from the second poll
    on); the server answers the items written after it and the next `cursor`, and keeps nothing
    per instance.
  - `shared`: the server keeps one cursor per channel and `group`. The poll sends no `after`, and
    the transport ignores a `cursor` in the answer. The server answers the items after the
    group's cursor, oldest first, and moves the cursor past them before it answers, so each item
    goes to one poll of the group. Concurrent polls of one group are served one after the other,
    never with the same items. A group the server has not seen yet starts where a first
    `broadcast` poll starts. `instance` is for the server's bookkeeping (who took what); it does
    not change the answer.
  - **Acknowledgement** (2026-11-20). A `shared` poll adds `ack=on` to ask for it. A server that
    keeps it answers `ids`, the delivery id of each item in the order of `items`, and keeps the
    items leased for a lease time (the sample receiver of leyyo/playbook-mono keeps none and
    answers no `ids`). The transport acknowledges the items whose handler ran with
    `POST {path}/{channel}/ack`, body `{ group, instance, ids }` (204); an item not acknowledged
    when its lease ends goes to the next poll of the group, from any instance, before the new
    items, until it was handed out a set number of times, when the
    server drops it and logs it at `error` as lost. Delivery is then at least once per group: a
    handler may see an item twice (an acknowledgement that failed, an instance that stopped
    after its handler ran), and an item given again may come after newer ones, so handlers are
    written to take an item twice. Ids that are not leased are ignored. A server without it
    ignores `ack` and answers no `ids`; the poll then stays at most once per group (an instance
    that stops while handling loses its items).
  - The HTTP transport of leyyo/http-mono (`httpHookTransport`) asks for acknowledgement on every
    `shared` poll. A failing handler is tried again `handlerRetries` times (2 by default; waits
    from 100 ms, doubling, ended by a stop); an item whose last try fails is not acknowledged and
    comes again after its lease, or, on a server without acknowledgement, is logged at `error`
    as lost. A `broadcast` handler is tried once and never acknowledged (audit 3, 2.3,
    2026-11-15).
- **Errors of a request.** The other side may refuse a request; the transport then rejects with
  the error. Over HTTP the answer is an error status with the body every Leyyo error has, revived
  as the HTTP client revives any known error. Over the broker the reply is an envelope:

  ```ts
  type HookReply<R> =
    | { readonly isOk: true; readonly data: R }
    | { readonly isOk: false; readonly error: PublicError }; // { name, message, params }, as every Leyyo error travels
  ```

  `hookReplyTool` of core builds and opens it on both sides: `ok(data)`, `fail(error)` (a Leyyo
  error with a 4xx status as its public JSON; a 5xx, a developer error or a foreign error as a bare
  `InternalServerError`, so nothing of it leaves), `unwrap(reply)` (the data, or the error thrown: revived as its class when the class is
  registered with core, else a `BaseError` carrying the received name, never a code, `err.1.1`).

- Channels are `{area}.{event}` in kebab-case (`sql.opened`, `scheduler.run-finished`); a command
  channel is `{area}.{command}` (`scheduler.pause-job`).
- **`leyyo.` topics are Leyyo's**, as `/leyyo/` paths are: a hook topic is `leyyo.{channel}`
  (`leyyo.sql.opened`), and an application never names a topic of its own with `leyyo.` (an
  exception to `nam.9.1`, three segments). The commands of Leyyo's packages are there too
  (`leyyo.i18n.put-resource`); an event about a model keeps the model's name first.

### 3.1 The other side

The channels, the routes, the topics and the types of their data are the contract. The event and
command types are exported (`SourceOpened`, `SourceClosed`, the scheduler's, ...), so a server is
written against them in TypeScript; a server in another language follows this document. Any server
that serves the routes of the HTTP transport, or reads and writes the topics of the broker
transport, works with every Leyyo library: a future Leyyo application, or one the developer writes. Leyyo's own server packages, when they
come, are one such server, not the only one.

A sample application of Leyyo will serve the other side (the routes and topics of every area),
as a starting point and as the reference of the contract.

## 4. Secrets

`SecretDigest = { algorithm: 'hmac-sha256', keyId, value }`: the HMAC-SHA256 of the secret with a
key the application gives when it attaches a transport (`digestKey: { id, secret }`), the same key
in every service, kept in a secret of its own. HMAC is one-way: the digest gives the secret back to
no one, and without the key not even a weak password can be guessed from it; equal secrets give
equal digests, so a registry sees which services share a password. `keyId` lets the key rotate.

## 5. Scheduler

leyyo/scheduler-mono already has most of it: a notifier interface (`started`, `finished`,
`progressed`), the engine's commands (`trigger`, `pause`, `resume`, `clear`, `state`, `history`),
and broker and HTTP plugs for both. Its notifier becomes the area's hook, `SchedulerHook`, attached
with `schedulers.hook(h)` like every other, and these are added:

```ts
interface SchedulerHook {
  /** The scheduler of a process started: what it runs, so a server keeps a registry of jobs. */
  announced?(event: SchedulerAnnounced): void | Promise<void>;
  started?(run: RunRecord): void | Promise<void>;
  /** A run reported progress; on the heartbeat tick, only when it changed. */
  progressed?(run: RunRecord): void | Promise<void>;
  finished?(run: RunRecord): void | Promise<void>; // also skipped, cancelled and abandoned runs
  /** The process is alive: every heartbeat, with its running runs. */
  beat?(event: SchedulerBeat): void | Promise<void>;
  /** A job's control changed: paused, resumed, enabled, disabled, a timed change set or done. */
  controlChanged?(event: JobControlChanged): void | Promise<void>;
  /** The scheduler drains (the process stops). */
  drained?(event: SchedulerDrained): void | Promise<void>;
}

interface SchedulerAnnounced {
  readonly service: string; // the application's name
  readonly version: string; // its version; a server ignores an older announcement
  readonly pod: string;
  readonly jobs: readonly JobDeclaration[]; // job FQN, description, pattern, timezone, isEnabled, ...
  readonly at: string;
}
```

Commands come in through the transport's `consume` (or `request`) on the command channels
(`scheduler.trigger-job`, `scheduler.pause-job`, ...), and the scheduler runs them through one
interface, which the HTTP routes under `/leyyo/scheduler/` and the broker plug use too:

```ts
interface SchedulerCommands {
  trigger(
    job: string,
    options?: { payload?: unknown; isDryRun?: boolean; by?: string },
  ): Promise<{ runId: string }>;
  pause(
    job: string,
    options: { reason: string; from?: string; until?: string; by?: string },
  ): Promise<void>; // deactivate
  resume(job: string, options?: { by?: string }): Promise<void>; // activate
  enable(job: string, options?: { reason?: string; by?: string }): Promise<void>;
  disable(job: string, options?: { reason?: string; by?: string }): Promise<void>;
  schedule(job: string, change: ScheduledChange): Promise<void>; // activate or deactivate at a time
  unschedule(job: string, changeId: string): Promise<void>;
  cancel(runId: string, options?: { reason?: string; by?: string }): Promise<void>; // aborts ctx.signal
  clear(runId: string): Promise<RunRecord>;
  stopAll(options?: { reason?: string; by?: string }): Promise<void>; // pause every job of the process
  startAll(options?: { by?: string }): Promise<void>;
  state(job: string): Promise<JobState>;
  jobs(): Promise<readonly JobState[]>;
}
```

- Commands name their target service: the data of every command channel may carry `service`
  (`SchedulerCommandTarget`), and a scheduler runs a command only when `service` is missing or
  equals its own service name (`systemInfo.serviceName`); any other command is skipped silently
  (a debug log at most). A job command names its job by FQN, which is usually enough, but
  `stop-all`, `start-all`, `cancel-run` and `clear-run` need the service, or every service that
  consumes the channel runs them. The broker plug and `runCommand` follow the same rule; the HTTP
  routes take no target, they are the service itself.
- Every command that comes over a transport goes through one router of leyyo/scheduler-mono
  (`SchedulerCommands`, `commands.ts`), which opens it with `hubSigning.openCommand(channel, data,
hubSigning.keysOf())`, the hub's own keys (`HUB_VERIFY_KEY` or `HUB_SIGNING_KEY`, section 6.12),
  before anything else: with a key set, an unsigned or badly signed command is dropped and warned
  about at most once a minute per channel and reason; without a key every command is taken, its
  signature removed, except in production (`hubSigning.isKeyRequired`: `deployment.environment`,
  production until the environment is stated, outside `IS_LOCAL`), where every command is refused
  as `unsigned` and the scheduler says why once at start, with an error line, when it takes
  commands (a transport of `scheduler.hook`, an extension with `takesCommands`, such as the broker
  plug) (review 2, 01c-03 and 11a-04, 2026-12-02). `stop-all`, `start-all` and `trigger-job`, which could reach every service,
  are dropped with a warning when they name no `service` (`SCHEDULER_TARGETED_CHANNELS`); before
  2026-11-15 any holder of a `HOOK_TOKENS` token could send `scheduler.stop-all {}` to every
  service (audit 3, 5.1).
- Importing `@leyyo/scheduler` (e.g. only to read `SCHEDULER_COMMAND_CHANNELS` and the command
  types) starts nothing: without a job and a timing provider the scheduler opens no store, starts
  no timer or heartbeat, announces nothing and consumes no command channel.
- A remote `disable` is a switch over the code's `isEnabled`; the code still wins when it says
  `false`. `pause` takes `from` too, so a deactivation can start later.
- Timed changes (`schedule`) are kept by the library in its store and checked before each run, so
  they hold while the server is down (proposed); the server only sets them.
- A run gains `triggeredBy` and `cancelledBy`, `RunStatus` gains `cancelled`, `SkipReason` gains
  `stopped` (the process was stopped by `stopAll`). A cancel aborts the run's `ctx.signal`, as a
  timeout does; a run that ignores the signal goes on.

## 6. The hub of an application (decided 2026-11-10)

One hub per application keeps the downstream side and the declarations of every area, so the
entities, packages and components of a service never wire a transport themselves. The other
side of every channel is a central application (a hook server, a text server, a config server).
Built on sections 1-3: the same channels and transports (HTTP, broker, webhook), with a
direction each.

### 6.1 Declaration and change

Almost every area is a pair of channels: what the service has or needs goes up, what changes for
it comes down.

| Area         | `upstream`: declaration                | `downstream`: change                         |
| ------------ | -------------------------------------- | -------------------------------------------- |
| data sources | a connection opened, closed            | none                                         |
| scheduler    | the jobs and their settings            | a job changed, the commands                  |
| config (OTA) | the schemas of the project (often ~20) | the values of a schema changed               |
| logger       | the named loggers                      | the level of named loggers                   |
| i18n         | the catalogs and bundles it reads      | texts changed (`nam.3.6` of the leyyo rules) |
| entity       | the lookup sources it holds            | a lookup changed (`{entity}.lookup-changed`) |

- An area writes its declaration once; the hub sends it at start and again from time to time, so
  a central application that lost it gets it back (a full list, the newest version wins).
- The downstream channels a service listens to follow from what it declared: three entities that
  need the same enum, or a package and a component that read the same schema, are one
  subscription (counted; it stops with the last one).

### 6.1.1 Who attaches

Only the application attaches the hub, its transports and every hook (`attachGuard`, as section
1): a package or a component never does, and a try is a developer error. A package or a
component only declares what it needs and listens inside the process (`localEvents.on(...)`,
`@OnLocalEvent` of `@leyyo/app-events`), which is not a hook; with no hub attached nothing comes, and nothing breaks.

### 6.2 What a channel says

| Property      | Values                                         | What it decides                                                                               |
| ------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `direction`   | `upstream`, `downstream`                       | who sends                                                                                     |
| `delivery`    | fire and forget (`emit`), not lost (`deliver`) | an outbox and retries, or a log on failure                                                    |
| `fanOut`      | every pod, one pod                             | a group per pod (a cache, a level), or one shared group                                       |
| `isVersioned` | yes, no                                        | every change carries a version; an older one is skipped                                       |
| `resync`      | at start, every so often                       | a pod takes the whole state when it starts (it hears only the newest messages of a broadcast) |

### 6.3 Inside the process

The hub hands what comes down to the process as local events (`localEvents` of `@leyyo/app-events`, leyyo/app-mono): an
in-memory bus, the counterpart of NestJS's event emitter. The listeners of an area (the lookup cache,
the text client, the config, the loggers) clear or apply what changed; they know no transport.
Local events live only in memory: what must not be lost stays on the broker.

### 6.4 Decisions

- A level set from the hub stays until the next command (sticky); the hub keeps it, and a pod
  that starts takes it at its resync. No time limit, unless the level carries its end
  (`expiresAt`, log-101).
- A pod takes the current state at start in this order: it subscribes to the channel first, then
  asks the hub once over a request channel (`POST /leyyo/hooks/{channel}/request`, or
  `leyyo.{channel}.reply` on a broker) for the whole state with its version; what came down in
  between is kept or skipped by its version. When the hub cannot be reached the pod starts with
  its own defaults and asks again later, with growing waits (built 2026-12-25).
- Only the logger has a setting for it: `LOG_SHOULD_FETCH_ON_START` (on by default), so a pod set
  to `debug` stays there after a restart. The config needs none: it will come from the config
  server. A service never sends its own texts at start; the leyyo command of leyyo/i18n-mono's
  todo [1] adds the missing keys to the text server once per release.
- Patterns the hub follows: one-shot reports deduplicated per process, a weekly
  full resend of the declarations, versioned changes with the older ones skipped, a full reload
  when a pod becomes leader, work queues with a lock for "one pod", polling where no event was
  sent. The hub takes them as the properties of section 6.2.

### 6.5 The hub in code (2026-11-10)

`hub` of `@leyyo/core`:

| Who             | Call                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| the application | `hub.use(transport)` (the default), `hub.use(transport, { areas })` (their own), once per area (`attachGuard`; a package's try is refused) |
| a package       | `hub.area({ name, declare, channels, resync })`, at import                                                                                 |
| the lifecycle   | `hub.start()` after the ready hooks, `hub.stop()` before the drain                                                                         |

At start, area by area: it listens to the downstream channels (`mode: broadcast` or `shared`),
asks for the state over the request channel when the area's setting says so, then sends
`{area}.declared`, with `serviceVersion`, the version of the service. A failure is logged and the start goes on. Without a transport nothing runs.
Every call of the hub to its transport or topic source (consuming a channel, the resync request, a
declaration, subscribing, stopping a consumer) is limited by `HUB_CALL_TIMEOUT_MS` (10 s by
default, `0` turns it off): a call that takes longer is a `HubTimeoutError`, logged with its area
and channel, and tried again in the background like a failure; a consumer that answers late is
stopped. `hub.start()` as a whole has the time of a lifecycle hook: after it the start goes on
(`hub start timed out; it goes on in the background`), so a hub that never answers cannot hold
the application (2026-11-15).
A channel that cannot be consumed at start is tried again in the background (1 s, doubling up to
30 s, each wait with equal jitter between half of the step and the step (2026-11-16), planned with
`backgroundWork.retryLater`, which never keeps the process alive) until it is consumed; `hub.stop()` ends the tries (2026-11-15). The
lifecycle gives `hub.stop()` its share of the stop: at most a hook's time (10 s by default) and half
of what is left of the stop's time, and logs `hub stop timed out` when it takes longer.

The first area is the logger's, in `@leyyo/core` itself:

| Channel                 | Direction  | Data                                                 |
| ----------------------- | ---------- | ---------------------------------------------------- |
| `logger.declared`       | upstream   | `{ service, loggers }`: the logger names used so far |
| `logger.levels-changed` | downstream | `{ service?, version, levels, reason? }`, every pod  |
| `logger.levels`         | request    | asks `{ service }`, answers `{ version, levels }`    |

A change for another service or with an older version is skipped; the levels go through
`logger.ota.setLevels` (actor `hub`). The answer at start is the whole state: it replaces the OTA
levels. A level may be `{ level, expiresAt }` (log-101): the pod ends it itself at that moment, so a late
start never moves the end. `LOG_SHOULD_FETCH_ON_START` (on by default) turns the request off. A level that is off is
one empty function (the leyyo rule `log.9.3`), so changing levels this way costs nothing per line.

### 6.6 Domain topics (2026-11-10)

Some changes do not come from a central application: a service publishes them for the others
(`{entity}.lookup-changed`, `nam.3.1` of the leyyo rules) or the text server publishes them on topics
of the models (`{catalog}.i18n-catalog-changed`, `nam.3.6`). They keep their names (no `leyyo.`)
and come through a second side of the hub:

- the application attaches where they are heard, once: `hub.useTopics(brokerHubTopics(broker))`;
- an area needs a topic with `hub.need(topic, listener)` and gets back what drops the need; a
  topic needed by several is one subscription, counted;
- all topics share one consumer of the pod (every pod hears every message), subscribed again once
  after the needs change, never from inside a listener;
- a need has a mode: `broadcast` (the default) every pod hears it (clearing a cache; a listener
  that fails is logged and the others go on), `shared` one pod of the service hears it (work on
  stored records, such as following a ref; a failure fails the message, so the broker tries it
  again and moves it to its dead letters at last): `hub.need(area, topic, listener, { mode })`;
  each mode is a consumer of its own (`<service>.hub-topics.<pod>`, `<service>.hub-topics`);
- a subscribe or a stop that fails is logged for its source and mode, the others go on, and the
  hub tries the whole sync again (1 s, doubling up to 30 s, with the same jitter) until every consumer follows the
  needs; a consumer whose stop failed is kept until a stop succeeds, so `hub.stop()` can still
  stop it (2026-11-15).

### 6.7 An area on its own, and the data sources (2026-11-10)

- An area may talk to another central application, or over another transport: `hub.use(t)` is
  the default, `hub.use(t2, { areas: ['config'] })` the one of `config`; the same for
  `hub.useTopics(...)` and the areas of `hub.need(area, topic, listener)` (`i18n`, `entity`).
  Each area has one of each, its own or the default; a second one is a developer error.
- The area `sources` is every data source (the packages whose bases call `sourceHookTool`: sql
  and the NewSQL drivers on it, document, cache, broker, queue, pubsub, mqtt, graphdb, widecolumn,
  timeseries, columnar, vector, search, bucket, llm, legacy). From the first `hub.use(...)` that
  gives `sources` a transport, the hub is a hook of `sourceHooks`: every `opened` and `closed`
  goes up on its area's channel (`sql.opened`, `cache.closed`) at the moment it happens, also
  before the hub starts. A pool's own `.hook(...)` keeps working as before.

### 6.8 Watched errors (2026-11-10)

The central application names the errors it wants to hear of (to send a message, open a ticket,
...), like the levels of the loggers:

```json
{ "on": ["company.product.NotFoundError", "company.invoice.*"], "off": ["leyyo.*"] }
```

| Channel                | Direction  | Data                                                                                                                                                       |
| ---------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `errors.watch-changed` | downstream | `ErrorWatch`: `on` turns names on, `off` turns them off; either may be empty                                                                               |
| `errors.watched`       | request    | `{ service }`, answered with the names on: `{ on: [...], off: [] }`                                                                                        |
| `errors.raised`        | upstream   | `ErrorRaised`: service, pod, `PublicError` (name, message, params, items), correlation id, time; for a window of errors of one name, `count` and `firstAt` |

- A name is an error's FQN (its class name without one), a prefix ending with `.*` over whole
  parts (`company.invoice.*`), or `*`. `service` limits a change to one service; `version`, when
  given, skips an older change.
- A watched error goes up when it is created (`new`, `from`, `cast`), once per error; an error
  revived from another service does not, its own service told of it. An error made from one told of
  already (`from` over it, at any depth; `cast` returns it as it is) is the same error and is not
  told again, like the short second line of the log. It goes as it leaves the service
  (`PublicError` of `toPublicJSON`: the items of a `MultipleError` too, told once it holds them);
  its sensitive values never. Its message is in the service's own language, not the caller's, and
  its fields follow the events of the platform (`correlationId`, `at`), not the body of an error
  answer (`ErrorResponse`), which clients read.
- While nothing is watched an error costs one `undefined` check; whether a class is watched is
  decided once per class until the names change.
- The names hold until the next change (sticky); a pod takes them at start
  (`ERRORS_SHOULD_FETCH_ON_START`, on by default), the answer is the same body with `off: []`.
- It is not a measurement (section 1): only the errors someone asked for, one event each.

### 6.9 Not on the hub (2026-11-10)

- The packages and versions of a service: `/infra/info` of leyyo/app-mono gives them (its todo [6]); one-copy keeps one copy of a package per process.
- The state of the dependencies (a database, a cache, a broker, another service down or back):
  the health endpoints of `/infra` give it, with or without Kubernetes.
- Tracing or debugging one route or one user on demand: a named logger per small class, its level
  set from the hub (section 6.5), opens what is needed.

### 6.10 Clearing cached records (2026-11-11)

A record whose cached value is wrong is cleared from the central application, never by a raw
key prefix of a cache: the wrong value always belongs to a record.

- `entity.clear-cache` down: `{ service?, entity, isolation?, ids?, reason?, by? }`. `entity` is
  the FQN; `isolation` the values by name (all of them with `ids`); without `ids` every record of
  the entity, of the isolation when given.
- One topic, heard twice (leyyo/entity-mono, `entityCacheClearer`): one pod of the service
  (`shared`) clears the shared cache of the records (`repo.clearCache`) and of their lookups; every
  pod (`broadcast`) its local lookup cache. A service without the entity's repository clears only
  its lookups of it.
- A clear without `ids` goes over the keys with `SCAN` (`deleteByPrefix` of `@leyyo/cache`);
  behind Twemproxy and on Memcached it is logged and the records leave with their TTL.
- Off by default, like the reader commands (7.4):
  `{ "leyyo.entity.EntityCacheSettings": { "canClearFromHub": true } }`.

### 6.11 API documents (2026-11-12)

`apiDocHub.join()` of `@leyyo/doc` (leyyo/doc-mono) registers the `api-doc` area: at start it
sends every API document of the service upstream, so the central application shows the HTTP
routes and the events of every service in one place, and, from the AsyncAPI documents, who writes
and who reads a topic, a queue or a channel across them, next to the messaging endpoints of
section 7.

| Channel            | Direction | Data                                                                  |
| ------------------ | --------- | --------------------------------------------------------------------- |
| `api-doc.declared` | upstream  | `{ service, documents: [{ name, tech, mediaType, path, document }] }` |

`tech` is the format (`openapi`, `asyncapi`); `path` is where the service serves the document, or
missing when it only builds it. Nothing goes up without a document. A document is built once, at
start; a large one needs a transport that takes its size (a Kafka message is 1 MB by default).

### 6.13 Entity views (2026-12-03)

The views of an entity's list (`@EntityView` of leyyo/entity-mono, `Prefer: view=<name>`,
entity-765) are managed centrally too: a product shows the views a service declares and overrides
or adds them per entity, the later layer winning (the class, the settings, the hub).

- `entity.declared` up, with `entities`, the sorted FQNs of the service's entities, and `views`:
  `{ [entity FQN]: { [name]: { fields, orderBy? } } }`, the views of `@EntityView` as written
  (left out when there are none).
- `entity.views` at start: the request `{ service }`, the answer `{ views: { [entity]: { [name]:
spec } } }`, the whole state of the hub's views (it replaces them).
- `entity.views-changed` down (`broadcast`, every pod): `{ entity, views: { [name]: spec | null }
}`, `null` dropping the hub's own view of that name.
- A view with a field the entity cannot list (or sort by) is skipped with a warning and the last
  good one of its name stays, so a wrong change never breaks a list. A view of an entity without a
  repository in the service is kept as it came.
- Off by default, like 6.10: `{ "leyyo.entity.EntityViewSettings": { "canChangeFromHub": true } }`.

### 6.12 Signed hub messages (decided 2026-11-15)

Until 2026-11-15 the downstream channels had no authentication: whoever could publish to the
broker (or reach the hook server's channels) could send `logger.levels-changed`
`{"levels":{"*":"silent"},"version":1}` and silence every service, with the audit line of the
change itself swallowed because it was written after the change, or `errors.watch-changed`
`{"on":["*"]}` and make every pod publish every error. The user decided (2026-11-15, option 1, and
"think about per-type keys"):

- **Opt-in.** The areas that change what a service does are off by default, each with a setting of
  its own config section, like the HTTP maintenance (`HTTP_MAINTENANCE_CAN_SWITCH_FROM_HUB`) and
  the cache clears (`canClearFromHub`): `HUB_LOGGER_CAN_SET_LEVELS`, `HUB_ERRORS_CAN_WATCH`,
  `HUB_CONFIG_CAN_CHANGE` of `@leyyo/app-hub`. Off, the hub does not even listen to their channels
  or ask for their state; the declarations still go up. The reader commands were opt-in already
  (`HUB_MESSAGING_COMMANDS`).
- **Signing in the core**, so every transport (HTTP, broker, webhook, an own one) gets it the same
  way. With `HUB_SIGNING_KEY` set (`HubConfig` of `@leyyo/core`, `@Secret`, at least 32 bytes, a
  `DeveloperError` `leyyo.core.hub.signing-key-short` at start otherwise), the hub opens every
  message of an area's downstream channels and every answer of its resync before the area sees it
  (`hubSigning.openCommand`); a message without a valid signature is dropped and warned about at most once
  a minute per channel and reason (`unsigned`, `malformed`, `unknown-key`, `expired`,
  `bad-signature`, `replayed`), with the count dropped since. The publisher (the central
  application) signs with `hubSigning.sign(channel, data)`, which adds `$signature`:

  ```json
  {
    "levels": { "*": "debug" },
    "version": 7,
    "$signature": { "keyId": "3f1c9a0b7e2d4c51", "at": 1763170000000, "mac": "..." }
  }
  ```

  The MAC is HMAC-SHA256 over `["leyyo.hub.v1", channel, version, at, keyId, payload]`, the payload
  being the data without `$signature` as canonical JSON (the keys of every object sorted). So a
  message can neither be changed, nor replayed on another channel, nor replayed later: `at` must be
  within `HUB_SIGNATURE_MAX_AGE_MS` (5 minutes by default) of the pod's clock either way, a message
  seen within that window is refused again (at most 100,000 kept), and the areas still skip a
  version they applied already. A message is seen by the SHA-256 of what its signature covers, the
  text above, per mode it is heard in (one pod may hear a channel both `broadcast` and `shared`; that
  is no replay), never by the spelling of the signature: the base64url decoder skips padding and
  characters outside its alphabet and takes `+/` for `-_`, so `sig + '='` checked as the same
  signature under a new key and ran again within the window (review 2, 01c-01, 2026-12-02; the same
  rule as the webhooks of leyyo/webhook-mono, `docs/design.md` section 9). MACs are compared in constant time (`timingSafeEqual`).

- **Ed25519 for the commands (decided 2026-11-15).** An HMAC key is shared: every service that
  checks the commands with it could sign them too, so one leaked pod could silence the logs or
  change the config of all. The central application therefore signs with the private key of an
  Ed25519 pair (RFC 8032; `HUB_SIGNING_KEY`, PEM) and the services hold only its public key
  (`HUB_VERIFY_KEY`, PEM; `HUB_PREVIOUS_VERIFY_KEY` while a rotation runs), which cannot sign. Its
  signature is `{ keyId, at, sig }`, Ed25519 over the same fields with the scheme
  `leyyo.hub.ed25519.v1`; `keyId` is taken from the SHA-256 of the public key (DER), the same for
  both halves of the pair. A key of one kind never takes a signature of the other, so a message
  cannot be downgraded to a MAC. The kind of a key is read from it: a PEM is Ed25519 (`\n` for its
  line breaks is fine, as environment variables often carry them; another key type is
  `leyyo.core.hub.signing-key-invalid` at start), anything else a shared secret. A shared secret
  still works for the commands, with a warning at start outside local runs; it stays the right
  tool where every party both signs and checks (the reports up, `HUB_REPORT_KEY`; the pods of the
  pub/sub relay of leyyo/websocket-mono). Create a pair with
  `openssl genpkey -algorithm ed25519 -out hub.pem` and `openssl pkey -in hub.pem -pubout`; keep the
  private key only in the Secret of the central application.
- **Keys and rotation.** `keyId` is the first 16 hex characters of the key's SHA-256, so no id has
  to be configured. `HUB_PREVIOUS_SIGNING_KEY` is accepted next to `HUB_SIGNING_KEY` while a
  rotation runs: set the new key as the current one and the old as the previous in the services,
  then switch the publisher, then remove the previous key.
- **Per-area keys** are optional: an area may give its own (`HubArea.signingKeys()`), and the
  areas of `@leyyo/app-hub` read `HUB_LOGGER_SIGNING_KEY`, `HUB_CONFIG_SIGNING_KEY`,
  `HUB_ERRORS_SIGNING_KEY` (and `..._PREVIOUS_SIGNING_KEY`) from their sections; an area without
  one uses `HUB_SIGNING_KEY`. They only add separation when different publishers publish different
  areas (a config server holding only the config key cannot silence the logs); with one central
  application they add keys to manage and nothing else, so one key is the default.
- **Without a key** the downstream messages are taken unsigned; the hub logs one warning at start
  outside local runs (`IS_LOCAL`), naming the risk (`leyyo.core.hub.signature.none`). In
  production (`deployment.environment` is `production`, which it is until `DEPLOY_ENV` or
  `NODE_ENV` states the environment, and `IS_LOCAL` is not `true`: `hubSigning.isKeyRequired`) a
  hub area that listens without a key stops the start instead: `hub.start()` throws the
  `DeveloperError` `leyyo.core.hub.signature.required` (decided 2026-11-28, common-1493; read from
  `deployment.environment` since 2026-12-02, review 2, 01c-02: `CommonConfig.deployEnv` is
  `development` when nothing is stated, so a forgotten key opened the gate). A warning
  is read after the fact, while an unsigned command channel is open from the first second; staging
  and development keep the warning, as a team trying the hub there may have no signer yet.
- **Audit before apply.** A change of the logger levels or of the watched errors writes its audit
  line before it is applied, at `warn`, through a logger under `leyyo.audit` (tagged `audit`),
  which the over-the-air level rules of `@leyyo/log-levels` never reach: a `*: silent` can no
  longer hide itself or the changes after it. Only the environment (`LOG_LEVEL`, `LOG_LEVELS_RULES`)
  or code can silence these lines.
- **Upstream messages** (decided 2026-11-15): what a service sends up (`*.declared`, the resync
  requests, the call endpoints, the events of hook sets: `errors.raised`, `config.results`, the
  data source events) is signed with `HUB_REPORT_KEY` (`HUB_PREVIOUS_REPORT_KEY` while a rotation
  runs), a key apart from `HUB_SIGNING_KEY`: a service never holds the key of the commands it
  takes, so a broken service cannot send commands to the others. The central application checks
  them with `hubSigning.openReport(channel, data)`. HMAC is symmetric: every service holds the
  report key, so one service can still sign as another; the key only keeps out who has none.
  Without it the upstream messages go unsigned, as before.
- **The reports of the areas** (audit 3, 3.2, 2026-11-15): what the areas of `@leyyo/app-hub`
  send up themselves, `config.results` and `errors.raised`, goes through
  `hubSigning.signReport(channel, data)` before `transport.send`, like the declarations and
  resyncs the core sends. Before, with `HUB_REPORT_KEY` set, the central application refused them
  as unsigned and the config results and watched errors were lost silently. A key too short to
  sign with fails only the report, logged as a failed send.
- **The sample receiver** of leyyo/playbook-mono (the central application over HTTP, audit 3, 5.1,
  2026-11-15; a sample since 2026-12-24) reserves the channels it writes itself, the commands (`scheduler.stop-all`, ...):
  a service's post to one is refused (`HookChannelReservedError`, 403), so no service can slip a
  command into them for the others to poll. Only an operator credential (`HOOK_OPERATOR_TOKENS`,
  `HOOK_OPERATOR_API_KEYS`; the panel) passes the routes that queue a command; the services' own
  `HOOK_TOKENS` / `HOOK_API_KEYS` get 401 there. With `HUB_SIGNING_KEY` set it signs every command
  it writes and every object it answers a request with.
- **Domain topics** (`{entity}.lookup-changed`, the i18n topics) that services publish to each other
  are not signed: every consumer would hold the key it checks with and could sign with it too, so
  a signature would add work to every event and protect against nobody inside. The broker's ACLs
  are their protection: only the publishing service may write a topic, every service may read
  the topics it consumes.

## 7. Messaging endpoints (decided 2026-11-10)

The messaging areas (broker, queue, pubsub, mqtt) tell the central application more than their
connections: who reads and who writes what, how, and how it goes. One shape for all four, like
the lookups and refs of entities:

| Area   | `reader`          | `writer`  | `target`         |
| ------ | ----------------- | --------- | ---------------- |
| broker | consumer          | producer  | topic            |
| queue  | consumer (worker) | producer  | queue            |
| pubsub | subscriber        | publisher | channel, pattern |
| mqtt   | subscriber        | publisher | topic filter     |

### 7.1 Stage 1: endpoints

`MessagingHook` (a `SourceHook` with three more events), on the area's channels, so they go up
through the hub's area `sources` like `opened`:

| Channel                    | When                                                                                                        | Data                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `{area}.endpoint-declared` | a reader subscribes, a writer declares a target; again every 7 days                                         | `MessagingEndpoint`, `kind: declared` |
| `{area}.endpoint-observed` | the first message really read or written, once per process and endpoint; again every 7 days when used since | `MessagingEndpoint`, `kind: observed` |
| `{area}.endpoint-assigned` | the driver's assignment changed (a Kafka rebalance)                                                         | the endpoint and its `details`        |

- `MessagingEndpoint`: `{ service, pod, area, tech, source, role, target, group?, mode?, purpose?,
isPattern?, reason?, details?, kind, at }`. One record per target; the central application keeps
  it by `area | source | role | target | group | service`.
- `group` is the logical group; a broadcast group's pod part goes as `pod`.
- `details` is the driver's own: the Kafka partitions of the pod (`{ partitions: [0, 3] }`), the
  RabbitMQ queue, the NATS durable. The shape does not know a driver.
- No stop event: a pod that dies sends none anyway. The central application ages what it has not
  seen for a while (three months); the weekly refresh keeps the living ones fresh.
- The kinds give three warnings: declared and never used, used and never declared, stale.
- Reporting never waits or fails the work: it goes through the hook set. A declared or observed
  report that fails is sent again soon (section 9); the others are dropped. A message costs one boolean write (`messagingHookTool.observer`).
- While no hook would take an endpoint's events (none on the area's set, on every source's or on
  the connection's own) nothing happens (the leyyo `prd.11` rule, 2026-12-23): `declared`,
  `assigned` and the marker of `observer` keep no endpoint and start no timer; a message costs one
  number compare (`attachSignal.epoch`), and the check for a hook builds nothing. Until then the
  endpoint was remembered and the weekly timer started although nothing took the events. A hook
  attached late takes what is declared, assigned and used from then on (a marker made before it
  reports at the first message after the attach). A refresh forgets the endpoints whose hooks are
  gone and ends the timer when none is left. The hub's transport for `sources` is such a hook
  (`hub.use`).
  - Of what was declared before a hook only the area (its hook set) is kept, never the endpoints.
    When a hook for it is attached (the area's `hook(...)`, `sourceHooks.hook`, `hub.use`), the
    area is read again if its base gave a source:
    `messagingHookTool.registerSource(hooks, () => endpoints)`; its readers and writers are
    declared then. An area without a source is named in the developer warning
    `leyyo.core.hub.endpoints.early`. Without a hook ever attached nothing is read or logged. The broker, queue, pub/sub and MQTT bases register one (2026-12-23).
  - Decided by proposal, by the session that works the todo, not by the user yet (as in
    section 9): the areas' own registries instead of a memory in the core, a flag per area.

### 7.2 Stage 2: topic policy

A target's policy is written in code next to its declaration, usually as a plain object in the
`{name}-types` package of its owner, and travels with the endpoint records (`policy`):

```ts
export const OrderCreated = {
  target: 'orders.order-created',
  owner: 'order-service',
  access: { writers: ['import-service'], readers: ['billing-service', 'mail-service'] },
  isSensitive: false,
  category: 'order',
} as const satisfies MessagingPolicy;
```

- Everywhere a target is given (a subscribe, a publish, `@OnEvent`, `@Publish`, the hub's needs),
  its policy may be given instead: `MessagingTarget = string | MessagingPolicy`.
- The owner may always write. A list of `access` limits its role to the services named; without
  a list, any service may take the role.
- A reader or a writer declared in code (a subscribe, a `@Publish`) outside the policy is refused
  with the developer error `leyyo.core.messaging.not-allowed`. A message written at run time
  outside it still goes, with one warning per target and role (dropping it would do more harm).
- The records of a service outside the policy carry `isOutsidePolicy: true`, so the central
  application flags it.
- `isSensitive`: the central application never shows the messages of the target, also when it reads
  their dead letters itself. `category` groups targets there.
- It is a guardrail against mistakes, not the protection: the broker's ACLs are that. The
  downstream messages of the hub are signed besides (section 6.12).
- `messagingPolicyTool` of `@leyyo/core` checks it; the areas call it.

### 7.3 Stage 3: health (dropped)

Dropped on 2026-11-10: counts, failures and lags of endpoints are measurements, not metadata (the
principle "Metadata, never measurements", section 1); the metrics of each package carry them
(`broker_messages_*`, ...). A first version (`{area}.endpoint-stats`, `messagingHookTool.counter`)
was published the same day and taken out.

### 7.4 Stage 4: pausing readers (decided 2026-11-10)

- Dead letters stay off the hub: their messages are values of the work (section 1). A central
  application that wants to show them reads the `.dlq` targets itself, with its own access to the
  broker. Replaying them and moving a reader's position are not commands of Leyyo either.
- The central application pauses and resumes readers through the hub, on every pod (`broadcast`):

  | Channel                                             | Direction  | Data                                                                 |
  | --------------------------------------------------- | ---------- | -------------------------------------------------------------------- |
  | `{area}.pause-reader`                               | downstream | `MessagingReaderCommand`                                             |
  | `{area}.resume-reader`                              | downstream | `MessagingReaderCommand`                                             |
  | `{area}.paused-readers`                             | request    | `{ service, pod }`, answered `{ readers: MessagingReaderCommand[] }` |
  | `{area}.endpoint-paused`, `{area}.endpoint-resumed` | upstream   | the endpoint, `change: { reason, by }`                               |

- `MessagingReaderCommand` names readers by the fields of their endpoints: `service`, `pod`,
  `source`, `target`, `group`; a field left out matches every reader. `reason` and `by` go up with
  the new state.
- Off by default: the commands come through the messaging area of `@leyyo/app-hub`
  (`hubAreas.messaging()`, 2026-11-11), and an area takes them only when
  `HUB_MESSAGING_COMMANDS` lists it (`HUB_MESSAGING_COMMANDS=broker;queue`); otherwise its channels
  are not even listened to. The core keeps only the registry (`register`, `matches`, `pauseOf`).
- A pause holds until a resume lifts it: a resume lifts every pause it covers (each field it names
  is the same in the pause). A pod asks for the pauses that hold at start (`paused-readers`), and a
  reader that starts later starts paused when one holds (`messagingCommandTool.pauseOf`).
- A base registers its area with `messagingCommandTool.register(area, control)`; `control` pauses
  and resumes its readers, the driver's own way or by stopping its consumer and starting it again.

## 8. HTTP maintenance (decided 2026-11-10, built 2026-11-11)

The central application turns routes of a service off and on again (leyyo/server-mono,
`httpMaintenance`), on every pod (`broadcast`):

| Channel                | Direction  | Data                                                                  |
| ---------------------- | ---------- | --------------------------------------------------------------------- |
| `http.maintenance-on`  | downstream | `HttpMaintenanceCommand`                                              |
| `http.maintenance-off` | downstream | `HttpMaintenanceCommand`                                              |
| `http.maintenances`    | request    | `{ service, pod }`, answered `{ commands: HttpMaintenanceCommand[] }` |

- `HttpMaintenanceCommand`: `{ service?, pod?, controller?, method?, path?, reason?, until?, by?, page? }`.
  `controller` is the FQN of the controller, `path` the route's template with the context path,
  the form of the call endpoints (section 9); a field left out matches every route.
- A route that is off answers 503 `leyyo.http.RouteMaintenanceError`, shown with its `reason` and
  `until` (`@ErrorDef({ isShown: true })`), and `Retry-After` when `until` is given. At `until`
  the route is on again by itself; an `off` lifts every command it covers, like a resume of
  section 7.4.
- Leyyo's own routes (a controller whose FQN starts with `leyyo.`: the probes, the metrics, the
  hooks) are never turned off.
- Off by default: `HTTP_MAINTENANCE_CAN_SWITCH_FROM_HUB=true` turns the channels on.
- A `@Render` route (`@leyyo/server-render`) answers HTML while it is off: `page` of the command
  (the central application's HTML, never in a JSON answer or in the params), else the
  application's maintenance template (`maintenance` of `@Render` or `httpRender.configure`, with
  `{ error }`), else its error page or the plain page of Leyyo. Every other route answers JSON.

## 9. Call endpoints (decided 2026-11-10, built 2026-11-11)

The routes a service serves and the services it calls, so the central application draws who
calls whom. One shape for HTTP (leyyo/server-mono, leyyo/http-mono), gRPC (leyyo/grpc-mono) and
WebSocket (leyyo/websocket-mono), server and client roles; `callEndpointTool` of `@leyyo/core`
reports them through the transport of the hub's area `calls` (or the default):

| Channel                    | When                                                                                                    | Data                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `{area}.endpoint-declared` | a route is mounted, a client is made; again every 7 days                                                | `CallEndpoint`, `kind: declared` |
| `{area}.endpoint-observed` | the first call really served or made, once per process and endpoint; again every 7 days when used since | `CallEndpoint`, `kind: observed` |

- `CallEndpoint`: `{ service, pod, serviceVersion?, area, tech, role, target, method?, remote?, source?, handler?, kind, at }`.
  `handler` is the class and the method that answer an HTTP route (`OrderController.confirm`).
  `method` is the HTTP method, or the type of a WebSocket event on its path (`order.created`).
  `target` is a template, never a concrete URL: an HTTP path with its `:param` segments and the
  context path, a gRPC method (`orders.OrderService/GetOrder`), a WebSocket path. A client gives
  the service it calls as `remote` when it knows it, and its connection as `source`.
- A report the other side did not take (it is down while the service starts) is kept and sent
  again with a growing, jittered wait (1 s doubling to 30 s), not at the weekly refresh
  (2026-12-31). A try starts with one batch of 100 as a probe, so a side that is still down gets no
  flood. A report that fails while others get through goes behind
  them. One refused 20 times (a 4xx other than 401, 403, 408, 425 and 429, or any failure while
  others get through) waits for the weekly refresh, with a warning. An outage is one warning for all its reports, with their number and the first five, and
  one `info` line when they went out. A transport that does not answer within
  `HUB_CALL_TIMEOUT_MS` counts as failed. The same holds for the messaging endpoints (section 7).
- Without a transport for the area `calls` (or the default) nothing happens (the leyyo `prd.11`
  rule, 2026-12-23): `declare` and the marker of `observer` keep no endpoint, send nothing and
  start no timer; a call costs one number compare (`attachSignal.epoch`, which goes up with every
  attach of a hub transport or a hook). The consumer of the memory is that transport and nothing
  else. Until then every declared and observed endpoint was remembered "for when the hub gets a
  transport", the first one started the weekly timer, and the declared ones were sent when the
  hub started.
  - A transport attached late takes what is declared and used from then on: a marker made before
    it reports its endpoint at the first call after the attach.
  - Of what was declared before the transport only its area and role are kept (`http server`,
    `grpc client`: a handful of words, never the endpoints). When the transport is attached
    (`hub.use`), each such area and role is read again from its own registry, if its package gave
    one: `callEndpointTool.registerSource(area, role, () => endpoints)`; the routes and clients
    it keeps anyway are declared then, once. An area and role without a source is named in one
    developer warning, `leyyo.core.hub.endpoints.early` (fix: attach the hub before the routes
    are mounted and the clients are made). Without a transport ever attached nothing is read and
    nothing is logged. The server, the HTTP client, gRPC (server and client), WebSocket, and the broker, queue, pub/sub and MQTT bases register one (2026-12-23).
  - The weekly timer exists only while an endpoint is remembered. It ends when the hub stops
    (`HubArea.halt`, new: the hub calls it at `stop` for an area with a transport) and runs again
    when the hub starts; a refresh that finds no transport any more forgets the endpoints and ends
    the timer.
  - Decided by proposal, by the session that works the todo, not by the user yet: the areas'
    own registries instead of a memory in the core (`registerSource`, on the tool and not on
    `HubArea`, since http, grpc and websocket are no hub areas: they report through `calls`); a
    flag per area and role instead of one per tool, so an area that can be read again is not
    warned about because another cannot; `HubArea.halt` as the way an area's own timer ends
    with the hub; the timer does not start again for an endpoint that appears between the hub's
    stop and its next start.
- A process remembers at most 10,000 endpoints (call and messaging endpoints each, for the weekly
  refresh). Templates never come near it; only targets filled in per call (a topic per tenant or
  device) do. Beyond it a new endpoint is reported once and not remembered, counted and logged at
  most once a minute (`endpoint memory is full; new endpoints are not remembered`), so such
  targets cannot grow the memory for the life of the process (2026-11-15).
- A pause command sent again (same source, target and group) replaces the one it repeats, so the
  pauses of an area never grow with repeated commands (2026-11-15).
- Metadata only (section 1): no counts, durations or failures; the metrics of each package carry
  them. A call costs one boolean write (`callEndpointTool.observer`).
- No stop event, like section 7.1: the central application ages what it has not seen for a while.

## 10. Security (built 2026-12-30)

A service tells what it checks (leyyo/security-mono, `accessCatalog`), at start and after a lazy class
was loaded (`hub.redeclare('security')`):

| Channel             | Direction | Data                                 |
| ------------------- | --------- | ------------------------------------ |
| `security.declared` | upstream  | `{ service, checks, gates, unread }` |

- `checks`: `{ kind, name, resource?, isDenied?, endpoints, fields }`; `kind` is `permission`, `role`,
  `group`, `scope` or `gate`. An endpoint is `{ handler, context, method?, target? }`; `handler`
  is the one of the call endpoints (section 9).
- `unread`: the lazy classes not loaded yet, by FQN; their checks are missing from the list.

The central application takes back a session, a token or the loaded grants of a user
(leyyo/security-mono, `revocations`), on every pod (`broadcast`):

| Channel                | Direction  | Data                                                            |
| ---------------------- | ---------- | --------------------------------------------------------------- |
| `security.revoked`     | downstream | `SecurityRevocation`                                            |
| `security.revocations` | request    | `{ service }`, answered `{ revocations: SecurityRevocation[] }` |

- `SecurityRevocation`: `{ service?, kind, id, until?, reason?, by? }`; `kind` is `session` (`sid`),
  `token` (`jti`) or `grants` (the user's id). `until`, the `exp` of the last token it touches, is
  needed for the first two; the center answers every one whose `until` has not passed.
- Off by default: `SECURITY_CAN_REVOKE_FROM_HUB=true`.

## 11. Holds (built 2026-12-30)

The central application keeps records from being removed for good (leyyo/entity-mono, `recordHolds`):

| Channel        | Direction  | Data                                                                             |
| -------------- | ---------- | -------------------------------------------------------------------------------- |
| `hold.changed` | downstream | `{ placed: RecordHold }` or `{ released: { hold } }` or `{ released: { case } }` |
| `hold.list`    | request    | `{ service }`, answered `{ holds: RecordHold[] }`                                |

- `RecordHold`: `{ id, case, entity, isolation?, ids?, reason?, by? }`; `id` is unique, `entity` an
  FQN, and without `ids` every record of the entity is held. `released` may have `reason` and `by`.
- The answer has every hold that stands. One of a wrong shape makes the whole answer refused, and
  then nothing is removed.
- `hold.changed` is heard twice: by every pod, which keeps it, and by one pod of the service, which
  tells the audit trail. The list is asked for at the start and before a purge (`hub.refresh`).
- Off by default: `RecordHoldSettings.canHoldFromHub`.

## 12. Erasure of a person (built 2026-12-30)

One command removes or anonymizes the records of a person (leyyo/entity-mono, `erasure`):

| Channel             | Direction  | Data                                                                     |
| ------------------- | ---------- | ------------------------------------------------------------------------ |
| `erasure.declared`  | upstream   | `{ service, canErase, plans, unlinked }`                                 |
| `erasure.requested` | downstream | `{ id, entity, person, service?, isolation?, reason?, by? }`             |
| `erasure.reported`  | upstream   | `{ id, service, entity, person, at, isDone, results, unlinked, error? }` |

- `person` is the id of a record of `entity`. One pod of each service runs it (`shared`) and reports.
- No report means the pod stopped or the report was lost: send the same request again, it does only
  what is left. The same for `isDone: false`, once the holds are released.
- The report holds the person's id: it is personal data.
- Off by default: `ErasureSettings.canEraseFromHub`.

## 13. Running services (built 2026-12-30)

A service says who it is (leyyo/app-mono, `hubAreas.service()`), at start and again within every
`HUB_SERVICE_INTERVAL_MS` (5 minutes):

| Channel            | Direction | Data                                                                                                             |
| ------------------ | --------- | ---------------------------------------------------------------------------------------------------------------- |
| `service.declared` | upstream  | `{ service, application, component, environment, instance, startedAt, name?, serviceVersion?, manifest?, hub? }` |

- `application`, `component` and `environment` are codes of the deployment, never guessed; without
  one of them nothing goes up.
- `instance` is `{pod}:{pid}`. An instance not heard from for two or three intervals has stopped; no
  message says so.
- The payload type is `ServiceDeclaration` of `@leyyo/app-types`.
- `hub` says what of the hub the service uses (`hub.areas()` of `@leyyo/core`, 2026-12-31): each
  registered area, whether it has a transport (`isAttached`), and its downstream and request channels
  with `isOn`. The manifest of a package names every channel it offers (entries of kind `hub-area`);
  one that is not in `hub`, or not on, is not used here. What goes up (`{area}.declared`, ...) has no
  switch of its own: it goes when the area is attached.
- `manifest.digest` is the content id of the manifest the service was built with
  (`systemInfo.manifestDigest`, 2026-12-31): it names what `leyyo sync manifest` published, so the
  manifest itself never goes up. Every replica of a build names the same one, and two versions side by
  side two. It is missing when the process does not run from `dist` (the sources, a bundle elsewhere;
  `runtimeInfo.use({ manifestDigest })` gives it there), or runs a build older than its package.json.

## 14. Config values per environment (built 2026-12-31)

- A message of the areas `config`, `logger`, `errors` and `error-reports` (leyyo/app-mono) may name an
  `environment`, the code of `HUB_SERVICE_ENVIRONMENT`. A pod takes only its own; without a code of
  its own it skips every message that names one, with a warning. Without `environment` a message is
  for every environment.
- `config.declared` (`ConfigDeclaration` of `@leyyo/app-types`) gives every field its type, its limits
  as JSON Schema keywords and its default in code, never of a secret.
- A value the config server's answer had wrong at the start is told on `config.results` once the hub
  is up; the pod starts, and the section keeps the layers below.

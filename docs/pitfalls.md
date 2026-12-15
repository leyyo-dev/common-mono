# Developer pitfalls

Mistakes an application or a driver can make on Leyyo that the framework does not stop by itself.
Each one was checked against the sources (2026-12-07); the site turns them into a page. Generic
advice (authorization, injection, idempotency, ...) is not repeated here; only what is particular
to Leyyo.

## Lifecycle

- **Cleanup on the rollback of a failed start.** When a hook of a later stage throws, the start
  rolls back through `@OnShutdown`; `@OnDrain` is skipped there. A `@OnServe` hook that opens a
  listener or starts a worker puts its cleanup on `@OnShutdown` (idempotent), and uses `@OnDrain`
  only to finish work in flight on a normal stop. A start hook that runs asynchronous work honors
  its `signal`, so a timed-out hook stops taking resources (`lifecycle.ts` of leyyo/core).
- **Never await the activation inside a serve hook.** `HookCall.activationOutcome` settles only
  after every serve hook returned; awaiting it inside one blocks the start that would settle it.
  Hand it to the driver instead (the broker's pull drivers defer their first receive on it), and
  read `isStartupComplete()` where a poll is enough. Ready and verify hooks get no outcome, only the
  predicate. A hook that awaits it anyway fails the start with `LifecycleTimeoutError`, and then
  resumes with `false` once the rollback settled the outcome: the code after the `await` runs in a
  service whose start failed. When nothing else keeps the event loop alive, the process ends before
  the timeout, since the hook's timer is unref'd (shown by the examples of the site's pitfalls page).

## Security

- **`permissionCheck.has` without a security provider allows.** With no hook installed and no
  fallback it answers `true` (the start warns with `leyyo.core.security.none`). Attach the security
  provider at start, and test that a caller without the permission is refused. Code that calls
  `permissionCheck.has()` directly and must refuse when nothing is configured passes
  `{ fallback: false }`.
- **A resumed flow step has no caller.** A flow run keeps its tenant (isolation) but drops the
  caller on purpose. A step that needs an actor stores the actor's id in the run and loads and
  authorizes it in the kept tenant before the protected action (leyyo/flow-mono,
  `engine/test/isolation.test.ts`).

## Dependency injection

- **A green manifest check does not prove every token.** The generated DI edges cover the
  `inject()` calls made at construction for classes with an FQN. A token, or a dependency resolved
  later, is exercised only by the real start or by the handler that first uses it; test that path
  (leyyo/cli-mono, `manifest/test/gen.test.ts`).

## Connections and drivers

- **A driver of its own bounds its open.** The first open of a lazy connection is shared and core
  bounds the wait with `CONNECTIONS_OPEN_TIMEOUT_MS`, aborting the open's signal at the deadline or
  at shutdown; the socket is still the driver's. Pass the signal to the client library where it
  takes one, set a connect deadline of the driver, and give `closeLate` when a connection that opens
  late cannot be closed by the host's normal shutdown (`connections.ts` of leyyo/core; the cache
  host and the Redis driver of leyyo/cache-mono do it).
- **Keep every native subscription handle.** A driver that subscribes to several subjects keeps
  each stop handle as it is made; when a later subscription or a flush fails it releases every
  handle of that attempt before it throws. A connected socket may still miss listeners while it
  reconnects: Core NATS checks the restore through the adapter's health probe.
- **Bound unsubscribe and disconnect.** The host's timeout lets a disconnect go on while an
  unsubscribe still runs; a late completion must never bring the delivery back after the close.

## Messaging

- **Decorated handlers subscribe at serve.** Their dependencies are ready before serve; nothing
  waits for a decorated handler in `@OnVerify` or earlier. An at-most-once publish made in verify
  can come before the subscriber exists. A manual `connect()` or `subscribe()` delivers on the
  caller's schedule, and a subscription that succeeded may deliver before another serve hook fails.
- **The start is an at-most-once gap for pub/sub.** A pub/sub subscriber may be registered before
  the activation yet drop what its callback receives until the start succeeds; a pushed delivery is
  reported `dropped` then. Broker push answers an unacknowledged unavailable outcome instead, so
  the platform retries. A subscriber that must replay those messages uses a durable transport.
- **Check a consumer after the activation.** The transport can fail while it starts its receive
  loop. Kafka replaces a consumer after a retryable start failure in the same group, so the
  committed offsets stay the resume point.
- **A flow connector may still run after its step timed out.** A remote API can accept a write in
  the moment the connector times out, and the retry sends it again. Pass the step's stable key to
  the remote side's idempotency where it has one and pass the step's `signal` to the remote call
  (aborted at the step's time limit since flow-268, 2026-12-15); the run
  store's revision check protects only Leyyo's run state (leyyo/flow-mono,
  `engine/src/step-runner.ts`, `docs/design.md`). Measured with a step timeout of 30 ms, two
  retries and a remote call of 60 ms: 3 writes, and the run still failed; with `ctx.stepKey` as the
  remote idempotency key, 1 write, and the run completed.

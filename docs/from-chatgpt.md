# Leyyo proposals from the Zebu review

ChatGPT follow-ups grouped by Leyyo project, kept as they were proposed. Decided by the user on 2026-12-28; the open work is in the lists, not here:

- Phase 1 of [the to-do list](todo.md): broker-642, broker-643, common-2287 (made smaller there).
- Phase 2: log-100 and log-101 (both made smaller there), entity-1223, flow-412, flow-413.
- Phase 4: BatchResult, as common-2291.
- Every other item belongs to the products and is in their own list; its id here is not used again.

## app

- [app-300][mid] Add runnable profiles for the existing Leyyo log, trace and metric exporters.
  Cover Elastic (both ECS JSON through real Filebeat to Elasticsearch and Kibana for logs,
  and an OTLP route), Grafana (Alloy, Loki, Tempo, Prometheus), OpenSearch with Data Prepper,
  SigNoz and Jaeger (traces only). Reuse the planned Jaeger sample. The Elastic comparison
  suite currently substitutes a test shipper for Filebeat. For each profile document the
  supported signals, versions and settings, then run one request and verify arrival in the
  destination, matching service, trace and span identifiers where applicable, masked fields,
  and a single metric export path. Mark untested paths explicitly.
- [app-301][mid] Document and test a customer-supplied OTLP destination with the existing
  Leyyo exporters. Include Splunk, Datadog and Dynatrace profiles. Distinguish direct OTLP
  from Collector routes per signal. Show the separate LOG_OTEL_* and OTEL_* settings, TLS,
  header references and metric opt-in. Test locally with a Collector, including destination
  failure and recovery without blocking requests. Record vendor verification separately
  from local tests. Add an adapter only for a demonstrated gap in the standard route.
- [app-302][mid] Give authenticated health results a stable source reference for matching
  individual dependencies to ResourceHub. Reuse durationMs and custom checks. Test optional
  failures, draining and public redaction. Keep historical streaks in PingProbe.
- [app-303][mid] Extend watched error rule transport with versioned conditions and rule IDs.
  Maintain name-only compatibility, local matching (common-2289) and suppression of wrapped
  duplicates. Verify counts under folding and report dropped observations separately.

## broker

- [broker-642][mid] Let EventMesh replay one dead letter by ID within a broker and topic.
  Use the existing replay task and target only the consumer group that failed. Distinguish
  failures of the same event in different groups. Leave other letters untouched and keep
  bulk replay unchanged. Report missing, ambiguous or unsupported selections explicitly,
  without falling back to the oldest letter. Test selecting a non-first letter, duplicate
  requests and a failed publish that must leave the selected letter available for retry.
- [broker-643][mid] Define adapter capabilities for listing, inspecting and discarding a selected
  dead letter alongside broker-642. Listing must not consume or hide messages. Return unsupported
  where safe inspection is unavailable. Test group isolation and sensitive payload suppression.

## cli

- [cli-1098][mid] Check manifest coverage of route permissions and broker publishers,
  subscriptions, groups and versions. Emit missing declarations and explicit unread markers
  for dynamic values. Test constant topics and distinguish WebSocket permissions from HTTP rights.

## common

### Proposal: BatchResult for multi-item operations

Offer a transport-independent result for methods that process many items in one operation
and can report partial success. Examples include importing rows, synchronizing records and
sending notifications to multiple recipients. Leave HTTP bulk and its keyed response unchanged.

```ts
interface BatchFailedItem<T> {
  reason: BaseError;
  data: T;
}

interface BatchResult<T> {
  success: number;
  failed: number;
  ignored: number;
  failedItems: BatchFailedItem<T>[];
}
```

Count each input once in a completed operation. An explicit skip, such as a duplicate under
a skip policy, increments ignored. A rejected item increments failed and contributes one
failedItems entry with its original input or a caller-selected safe reference. The three
counts sum to the input length and failedItems.length equals failed. Empty input yields
zero counts and an empty array. An interrupted or uncertain operation requires separate
reconciliation. Never count unconfirmed writes as ignored. At external boundaries serialize
only authorized data and public error details. Test mixed outcomes and repeated input values.

- [common-2287][mid] Give each Leyyo error an immutable snapshot of its origin context
  (`ctx`) under a shared symbol in `@leyyo/core`. Define it as a non-enumerable,
  non-writable, non-configurable own property before watchers run. Provide a typed
  read-only accessor. Keep it out of ordinary JSON, object spreads and public params.
  - Capture eligible ASL values, context kind and ids, correlation id and active trace/span
    ids at creation. For foreign errors capture once at first Leyyo interception, even
    for frozen errors (e.g. use a WeakMap). Reuse the original snapshot through rethrows,
    `from`, `cast` and hydration. A MultipleError keeps its own context and each item's.
    Validate any transported context and never use it as authentication or authorization.
  - Respect ASL omit and mask rules. Copy eligible data into deeply immutable values
    without retaining mutable references or freezing application objects. Exclude credentials,
    live request/response objects, sockets and connections. Bound the work on large or cyclic
    values. Missing ASL or capture failure must never hide the error or cause recursion.
  - At response, log, report and event emission, project the origin snapshot according to
    each output's visibility, masking and propagation rules (including caller and baggage).
    Keep reporting service and active delivery trace separate from origin. Evaluate watched
    error conditions on the origin before folding repeats. Do not send the whole snapshot.
  - Test nested mutation, descriptors, serialization, wrapper identity, foreign and aggregate
    errors, missing context, delayed reporting under a different ASL and trace, and redaction
    across outputs. Measure allocation and latency for creation and wrapping.
- [common-2288][mid] Extend source declarations for ResourceHub. Cover named RemoteHttp and other
  outbound endpoints, safe host and port, environment, service version, available server version,
  read/write roles and cache channels with TTL. Reconcile idle and opened sources at startup and
  periodically without opening idle connections. Keep secrets, URL credentials and query values out.
- [common-2289][mid] Share eligible ASL field and OTel alias matching between log-100 and watched
  errors. Apply rules locally to the origin captured by common-2287 before folding by rule and
  error name. Send rule IDs and counts without exposing raw context. Test separate tenants,
  missing fields and duplicate reports.

## connector

- [connector-1][mid] Design an independent connector-mono contract shared by integration and flow.
  A technology exposes versioned operations by FQN. Each declares its source, transformer or
  target role, input and output schemas, side effects, secret references and capabilities.
  One provider may expose all roles. Discover descriptors without credentials or a running flow.
- [connector-2][mid] Execute a source, ordered transformations and a target outside the flow engine.
  Support single records, bounded batches, pages and streams with backpressure, cancellation,
  stable retry keys and per-row errors. Advertise incremental reads, CDC, ordering and parallelism
  only where supported. Checkpoint after durable acknowledgement. Test restart after partial writes.
- [connector-3][mid] Reuse SQL, broker, HTTP and file drivers through operation adapters.
  Provide mapping, type, enum and boolean conversion, validation and masking. Reuse the isolated
  JSONata evaluator without a circular dependency. Distinguish external lookups from pure transforms.
- [connector-4][mid] Provide a connector conformance suite. Check declared schemas and capabilities,
  dry runs without external writes, bounded memory, timeout and retry behaviour, secret isolation
  and context propagation. Exercise one SQL transfer and one broker-to-HTTP pipeline.

## doc

- [doc-262][mid] Support optional form column count and field span in UiDescriptor and its
  generation for ready-made layouts. Keep table widget columns separate. Validate spans,
  preserve field order and test old descriptors without layout hints.

## email

- [email-359][mid] Evaluate a shared inbound MIME reader for raw mail from legacy-imap
  and other transports. Expose Message-ID, In-Reply-To, References, automatic response
  and delivery status headers, decoded text and bounded attachment streams. Mark HTML
  as untrusted. Test malformed and nested messages, encodings, oversized parts and
  bounce samples. Keep ticket matching and mailbox checkpoints in the consuming product.

## entity

- [entity-1221][mid] Provide reusable lifecycle subscription matching on InEvent current,
  previous and changed fields. Test match, enter, leave and change, including absent old values,
  unchanged fields and deletion. Keep history-only values out of the subscription payload.
- [entity-1222][low] Evaluate a narrow owner-side insert under the original ID for SafeBin,
  including UUID and counter collisions, pending physical purge, stale search tombstones and
  references. Document unsupported cases. Preserve the decision to keep recovery outside the
  repository and original creation metadata in SafeBin.
- [entity-1223][mid] Expose read buffer health to subscribers and OTel independently of log
  filtering. Report pending count, oldest age, failed flushes and cumulative dropped reads per
  entity without identifiers or filter values. Test overflow, retry and recovery. Distinguish
  known drops from unknown loss after a process crash. Keep ordinary reads nonblocking.

## file

- [file-347][mid] Evaluate a reusable XLSX reader alongside file-xlsx export for DataIngest
  and DataCollect. Return typed values with sheet and cell coordinates for validation errors.
  Round-trip dates, decimals, zero, blanks and identifiers with leading zeros. Bound resource
  use on large or malformed workbooks. Do not execute formulas or fetch external references.
  Keep field mapping, permissions and submission rules in the owning products.

## flow

- [flow-410][mid] Bridge connector-mono operations into flowConnectors as versioned nodes.
  Keep trigger, branching, wait and compensation in flow. Preserve existing connector references,
  stepKey, AbortSignal, secret selection and simulation. Run a bulk pipeline as one operation
  with progress and a checkpoint reference, without persisting one flow run per row.
- [flow-411][mid] Define the acting identity of a step and evaluate resuming a failed run after
  correction. Preserve blueprint version, step identity and completed effects. Test authorization
  on resume. Coordinate with flow-265 and leave run listing to the host store where sufficient.
- [flow-412][mid] Expose matched decision-table row IDs and table version as optional evaluation
  metadata. Cover first, all, unique and no-match without changing existing result values.
- [flow-413][mid] Allow a task to pin a calendar reference and revision at creation. Resolve
  it in the task's isolation for deadlines, reminders and escalations, including after recovery.
  Preserve useCalendar as a default. Never swap a shared calendar per request. Test concurrent
  tenants, unavailable revisions, half days and daylight-saving transitions with a custom calendar.
- [flow-414][mid] Evaluate an authorized reassignment operation for an open human task
  when its holder cannot delegate. Require explicit host authorization and a reason.
  Record actor and assignee changes, clear stale claims and preserve answers and requester
  exclusions. Test races with voting, cancellation and expiry. Keep ordinary delegate intact.

## log

- [log-100][mid] Add an optional logger name/FQN pattern to hub call-level rules
  in app-hub and log-levels. Select by name or prefix plus eligible ASL conditions.
  The level is the requested threshold. Use the name already passed to callLevelOf.
  Keep child fields and tags out of rule matching. Resolve registered OTel attribute
  names as aliases of ASL fields, preserving existing dotted DTO paths in `when`.
  Apply consistently for isEnabled and actual writes before constructing the line.
  Exclude message arguments and export-only attributes. Examples include
  `http.route=/customers/:id`, `url.path=/customers/foobar` for one concrete request path,
  `messaging.destination.name=foobar.created` for a topic. Verified sub (userId), act.sub
  (actorId) and trusted tenant are examples too. Match the logger and all conditions.
  Only use values available at the log decision. Re-evaluate on context changes, including
  late route resolution. A missing value cannot match. Avoid leaking a match to another
  logger or operation. Test HTTP, broker, custom attributes, overlapping prefixes, absent
  pattern (all loggers), TTL and sampling. Keep secret rejection, PII hashing, audit
  exclusions and raise-only behaviour.
- [log-101][mid] Support optional local expiration and per-instance application status for
  temporary logger name and prefix overrides. Test hub outages, reconnects and late-starting
  pods without extending the original end time. Keep permanent rules and audit exclusions.

## queue

- [queue-383][mid] Offer optional per-ID outcomes for retrying or removing failed jobs
  without changing existing void methods. Distinguish applied, skipped, failed and unknown
  where supported. Test a mixed batch, duplicate requests, races with another operator
  and an uncertain result after a timeout. Retry acceptance does not imply job completion.
- [queue-384][mid] Expose the age of the oldest eligible waiting job where the driver can
  read it cheaply alongside queue_jobs_waiting. Exclude scheduled delays. Distinguish an
  empty queue from unavailable or stale measurements. Test pauses and shared queues with
  several workers without scanning payloads or adding job IDs to metric labels.

## server

- [server-780][mid] Evaluate WebDAV interoperability for DataRoom across server adapters.
  Exercise authenticated OPTIONS, PROPFIND, MKCOL, COPY, MOVE, LOCK and UNLOCK plus streaming
  reads and conditional writes. Verify destination authorization, path normalization, ETag
  conflicts and lock renewal with a desktop client. Document adapter gaps and compare a
  dedicated WebDAV gateway before committing to a framework implementation. Keep folder
  permissions, version history and edit locks under the owning application's control.

## webhook

- [webhook-201][mid] Expose a reusable runtime receiver for dynamically configured routes.
  Reuse signature verification and durable claim, completion and release semantics. Scope
  deduplication to the verified source and tenant. Test retries across pods, secret rotation
  and duplicate deliveries without changing existing decorator behaviour.

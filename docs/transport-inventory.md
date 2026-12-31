# Transport inventory (2026-12-02)

The first step of todo [common-1660]: every package of every mono that opens a connection or takes
a URL, and how it treats TLS today. Read-only; nothing was changed. Not covered: `site`,
`.site-wt`, `vs-nest-mono`, `samples-mono`, and the inbound side of servers (server-mono,
websocket-mono, the receivers), which never open a connection that leaves the machine.

Each line: `package — finding — file:line — default today — what the policy should do`. Paths are
relative to the mono's `workspaces/`. Tags: **P** plaintext allowed, **T** TLS optional or off by
default, **V** certificate checks can be turned off, **C** credentials can go over plaintext,
**R** README or design doc loosens verification, **E** loosened by the environment, **ok** already
refuses plaintext off loopback. **known** marks the five findings the todo item names. "Not checked"
means the library hides the option and Leyyo passes it through `.native(...)` untouched.

Policy words: report `none` / `opportunistic` / `verified` / `unverified`; "refuse" means refuse at
start off loopback unless the connection has `insecure: { reason }`.

## security-mono

- jwt — **known**, done in phase 1 (2026-12-02), P: the JWKS URL is only checked to be absolute, `http://` passes —
  `jwt/src/jwt-security-provider.ts:389`, `jwt/src/remote-key-set.ts:72` — any scheme — `https://`
  only; refuse `http://` off loopback.

## http-mono

- base (`HttpClient`) — done in phase 1 (2026-12-02), P C: `baseUrl` takes `http://` for every client, tokens and API keys of
  callers included — `base/src/client.ts:63`, `:424` — any `http(s)` — report the scheme; refuse
  `http://` off loopback for clients that carry credentials (the cluster-internal case needs
  `insecure`).
- base (OIDC client credentials) — ok E: refuses `http://` unless loopback or `IS_LOCAL` —
  `base/src/oidc-endpoint.ts:235` — https — keep; switch `isLocal` to `deployment.environment`.
- base (remote clients, `@Remote`) — P: the documented service address is `http://` —
  `base/src/remote.ts:61` — http in-cluster — needs `insecure: { reason: 'mesh' }` or TLS.
- axios, got, superagent, undici, fetch, ky — V: the native agents' TLS options (e.g.
  `rejectUnauthorized: false`) are copied into the guarded agents unchecked — `axios/src/axios.ts:199`,
  `got/src/got.ts:186`, `superagent/src/superagent.ts:219`, `undici/src/undici.ts:52` — whatever the
  native agent says — read the agent's options; report `unverified`.

## util-mono, cqrs-mono, i18n-mono, scheduler-mono, app-mono (config-client)

- util-remote, cqrs-http, i18n-http, scheduler-http, app-config-client — P C:
  ride `HttpClient`; examples are `http://service:port` — `remote/src/types.ts:18`,
  `http/src/cqrs-http.ts:24`,
  `http/src/http-text-reader.ts:12` (i18n), `config-client/src/config-server.ts:137` — http — inherit
  the `HttpClient` decision.
- app-hub (hook transports) — rides the broker connection — `base/src/hook-transport.ts:107`
  (broker-mono) — the broker's — inherit the broker's decision.

## app-mono

- otel, done in phase 2 (2026-12-02) (`OTEL_INSECURE_REASON`), P C T: the OTLP endpoint defaults to `http://localhost:4318`; a remote `http://` endpoint
  gets the `OTEL_EXPORTER_OTLP_HEADERS` (vendor API keys) in plaintext — `otel/src/config/otel.config.ts:18`,
  `:25` — http, loopback — loopback exempt; refuse a remote `http://` endpoint.

## webhook-mono

- base — ok: `https://` only unless `allowHttp` — `base/src/endpoint-url.tool.ts:37`,
  `base/src/webhook.settings.ts:54` — `allowHttp = false` — fold `allowHttp` into `insecure`.

## grpc-mono

- base, grpcjs, connect (clients), done in phase 2 (2026-12-02) (`GrpcClient` reports `grpc`, `insecure` in code), P T: plaintext without `tls` — `base/src/client/client.ts:98`,
  `grpcjs/src/grpc-js-client.ts:187` (`createInsecure`), `connect/src/connect-client.ts:287` — none —
  report `none`; refuse off loopback.
- grpcjs, connect (servers) — P: plaintext listen without `tls` — `grpcjs/src/grpc-js-server.ts:153` —
  none — inbound, out of the policy; mention in the docs.

## email-mono

- smtp — **known**, done in phase 1 (2026-12-02), T C: `secure` defaults to `false`; STARTTLS only "when the server offers it"
  (opportunistic), AUTH may go plain — `smtp/src/smtp.ts:201`, `smtp/README.md:61` — opportunistic —
  `requireTLS` unless `secure`; report `opportunistic`; refuse it.
- smtp — done in phase 1 (2026-12-02), V: TLS objects (`rejectUnauthorized`) go to `.native(...)` — `smtp/src/config/smtp.config.ts:8`
  — verified — read `tls.rejectUnauthorized`; report `unverified`.
- acs, done in phase 2 (2026-12-02) (own check moved to the policy), ok: refuses `http:` off loopback — `acs/src/acs.ts:377` — https — move to core.
- alibaba, azure, brevo, cloudflare, gmail, mailgun, mailjet, mailtrap, oracle, postmark, resend,
  scaleway, sendgrid, sparkpost, tencent, yandex, ses, done in phase 2 (2026-12-02) (`transportOf` of `EmailBase`, `EMAIL_<DRIVER>_INSECURE_REASON`; ses, oracle, yandex too), P C: `baseUrl` / `endpoint` / `graphUrl` /
  `apiUrl` override takes `http://`; the API key follows — e.g. `sendgrid/src/sendgrid.ts:86`,
  `ses/src/config/ses.config.ts:31` — https constant — inherit `HttpClient`; the SDK ones (ses,
  oracle, tencent, yandex) not checked.

## chat-mono

- telegram, telegram-gateway, whatsapp, slack, discord (`baseUrl`), teams (the addresses of
  `webhooks`), built on the policy (2027-01-01): `transportOf` of `ChatBase`,
  `CHAT_<DRIVER>_INSECURE_REASON`.

## sms-mono

- acs, done in phase 2 (2026-12-02) (own check moved to the policy), ok: refuses `http:` off loopback — `acs/src/acs.ts:387` — https — move to core.
- alibaba, aws, clicksend, huawei, iletimerkezi, infobip, mobildev, mutlucell, netgsm, plivo, sinch,
  telnyx, tencent, twilio, verimor, vonage, done in phase 2 (2026-12-02) (`transportOf` of `SmsBase`, `SMS_<DRIVER>_INSECURE_REASON`; aws too), P C: `baseUrl` / `endpoint` / `tokenUrl` takes
  `http://` with the credentials — e.g. `twilio/src/twilio.ts:158`, `infobip/src/config/infobip.config.ts:38`
  (required, no default) — https constant (infobip, huawei: none) — inherit `HttpClient`.

## payment-mono

- adyen, amazonpay, braintree, checkoutcom, craftgate, iyzico, mercadopago, mollie, paddle, paypal,
  paytr, razorpay, square, stripe, wechatpay, done in phase 2 (2026-12-02) (`transportOf` of `PaymentBase`, `PAYMENT_<DRIVER>_INSECURE_REASON`), P C: `baseUrl` override takes `http://` with the secret
  key — e.g. `stripe/src/stripe.ts:230` — https constant — inherit `HttpClient`.
- base — ok: return and notify URLs must be `https` or local `http` — `base/src/wire-builder.ts:339` — keep.

## llm-mono

- anthropic, azure-openai, google, mistral, openai, qwen, done in phase 2 (2026-12-02) (`transportOf` of `LlmBase`, also the address of `.native(...)`, `LLM_<DRIVER>_INSECURE_REASON`), P C: `baseUrl` / `endpoint` goes to the
  SDK unchecked — e.g. `openai/src/openai.ts:257` — the SDK's https — check the scheme in Leyyo.
- ollama, done in phase 2 (2026-12-02) (a remote `http://` refused with or without `apiKey`), P: `http://127.0.0.1:11434` by default — `ollama/src/ollama.ts:105` — loopback — exempt;
  a remote `http://` with `apiKey` refused.
- bedrock, done in phase 2 (2026-12-02): `endpoint` (or that of `.native(...)`) reported. ai-sdk, langchain — not checked (SDK clients given by the caller).

## sql-mono

- postgres — **known**, done in phase 1 (2026-12-02), T: TLS off unless `ssl` is set — `postgres/src/config/postgres.config.ts:41`,
  `postgres/src/postgres.ts:378` — none — verified TLS by default.
- postgres — **known**, done in phase 1 (2026-12-02), R V: README shows `ssl: { rejectUnauthorized: false }` — `postgres/README.md:59`
  — — show a custom CA.
- mysql — **known**, done in phase 1 (2026-12-02), R V: README shows `ssl: { rejectUnauthorized: false }` — `mysql/README.md:48` — —
  show a custom CA.
- mysql — done in phase 2 (2026-12-02), T: TLS off unless `ssl` is set — `mysql/src/mysql.ts:466` — none — verified by default.
- mssql — done in phase 2 (2026-12-02), R V: README shows `trustServerCertificate: true` — `mssql/README.md:48` — — show a CA.
- mssql — done in phase 2 (2026-12-02), T V: `encrypt` only when `ssl` is set (else the library's default), `trustServerCertificate`
  through `.native` — `mssql/src/mssql.ts:512` — the mssql library's (not checked) — set
  `encrypt: true`; report `unverified` for `trustServerCertificate`.
- oracle — done in phase 2 (2026-12-02), T: `tcps://` only with `ssl: true` — `oracle/src/oracle.ts:561` — none — verified by default.
- base — done in phase 2 (2026-12-02), R V: design doc shows `rejectUnauthorized: false` — `docs/design.md:78` (sql-mono) — —
  rewrite with a CA.
- knex, kysely, migrate, sqlite — inherit the drivers above; sqlite is a file.

## orm-mono

- prisma, sequelize, typeorm (SQL Server) — done in phase 2 (2026-12-02), T V: `encrypt: o.ssl ?? false` and
  `trustServerCertificate: o.ssl !== true`: plaintext by default, and an unverified certificate
  whenever `ssl` is not `true` — `prisma/src/prisma.ts:182`, `sequelize/src/sequelize.ts:232`,
  `typeorm/src/typeorm.ts:203` — none, unverified — `encrypt: true`, trust only with `insecure`.
- prisma, sequelize, typeorm (PostgreSQL, MySQL) — done in phase 2 (2026-12-02), T: `ssl` only when set — `prisma/src/prisma.ts:156`,
  `sequelize/src/sequelize.ts:169`, `typeorm/src/typeorm.ts:149` — none — verified by default.
- drizzle, mikroorm, mongoose — inherit the connection they are given; not checked.

## newsql-mono

- cockroachdb, yugabytedb, tidb — done in phase 2 (2026-12-02), T: build on sql-postgres / sql-mysql; `ssl` off unless set —
  `base/src/config/server-config.dto.ts:35` — none — inherit the SQL decision.
- spanner — done in phase 2 (2026-12-02), E P: `SPANNER_EMULATOR_HOST` switches to the emulator (plaintext, no credentials) —
  `spanner/src/spanner.ts:182` — https — allow only on loopback or with `insecure`.

## document-mono

- mongodb — done in phase 2 (2026-12-02), P T V: `mongodb://` without `tls=true` is plaintext; `tlsAllowInvalidCertificates` in
  the URL passes — `mongodb/src/config/mongodb.config.ts:65` — the URL's — parse the URL; report.
- couchbase — done in phase 2 (2026-12-02), P T: `couchbase://` is plaintext (SASL mechanism of the SDK not checked) —
  `couchbase/src/config/couchbase.config.ts:55` — the URL's — require `couchbases://`.
- cosmos — done in phase 2 (2026-12-02), P: `endpoint` takes `http://` (emulator); the key signs — `cosmos/src/config/cosmos.config.ts:56`
  — the endpoint's — refuse off loopback.
- firestore — done in phase 2 (2026-12-02), E P: `FIRESTORE_EMULATOR_HOST` sets `ssl: false` — `firestore/src/firestore.ts:290` —
  TLS — loopback only.
- dynamodb — done in phase 2 (2026-12-02), `endpoint` via the AWS SDK; not checked.

## cache-mono

- redis — done in phase 2 (2026-12-02), P C: `redis://user:password@host` sends AUTH in plaintext — `redis/src/config/redis.config.ts:21`
  — the URL's — require `rediss://` off loopback.
- ioredis — done in phase 2 (2026-12-02), P C: same; `tls: {}` only for `rediss:` — `ioredis/src/ioredis.ts:454`,
  `ioredis/src/config/ioredis.config.ts:21` — the URL's — same.
- memcached — done in phase 2 (2026-12-02), P T: no SASL; TLS only through `.native` — `memcached/src/memcached.ts:68`,
  `memcached/src/config/memcached.config.ts:21` — none — report `none`; refuse.
- aside — no connection of its own. lock-mono (cache), timeseries/vector/pubsub redis — inherit
  cache-redis (`pubsub-mono redis/src/redis.ts:131`).

## broker-mono

- kafka, done in phase 2 (2026-12-03) — T C: `ssl` undefined is plaintext; SASL (through `.native`) then plain — `kafka/src/config/kafka.config.ts:41`,
  `kafka/src/kafka.ts:170` — none — verified TLS by default.
- nats, done in phase 2 (2026-12-03) — P C: `user`/`password`/`token` without TLS (TLS only in `.native`) —
  `nats/src/config/nats.config.ts:56`, `nats/src/nats.ts:205` — none — require TLS off loopback.
- rabbitmq, done in phase 2 (2026-12-03) — P C: `amqp://user:pass@` passes — `rabbitmq/src/config/rabbitmq.config.ts:32` — the
  URL's — require `amqps://`.
- aws, done in phase 2 (2026-12-03) — P: `endpoint` takes `http://` (LocalStack) — `aws/src/config/aws.config.ts:60` — AWS https —
  refuse off loopback.
- azure, done in phase 2 (2026-12-03) — P: the connection string decides (`Endpoint=sb://`); not checked —
  `azure/src/config/azure.config.ts:56` — the string's — report.
- gcp, done in phase 2 (2026-12-03) — E P: `PUBSUB_EMULATOR_HOST` sets `emulatorMode` (plaintext) — `gcp/src/gcp.ts:167` — TLS —
  loopback only.

## pubsub-mono, queue-mono

- pubsub nats, done in phase 2 (2026-12-03) — P C: as broker nats — `nats/src/config/nats.config.ts:30`, `nats/src/nats.ts:153` —
  none — same.
- pubsub postgres, queue pgboss, done in phase 2 (2026-12-03) — (phase 2, 2026-12-02: read only; neither passes `insecure` to `SqlPostgres`, and pubsub postgres allows sql-postgres `^2.0.16`, before the policy) T: `ssl: o.ssl`, off unless set — `postgres/src/postgres.ts:303`
  (pubsub), `pgboss/src/pgboss.ts:939` (queue) — none — verified by default.
- queue qstash, done in phase 2 (2026-12-03) — P: `baseUrl` via `HttpClient`; `deliveryUrl` (where Upstash calls back) has no
  scheme check — `qstash/src/qstash.ts:139`, `:219` — https / any — refuse `http://` delivery off loopback.
- queue aws, bullmq — inherit the AWS SDK / redis URL; not checked beyond that.

## mqtt-mono

- js, done in phase 2 (2026-12-03) — P C: `mqtt://` and `ws://` pass with `username`/`password`; TLS in `.native` —
  `js/src/config/js.config.ts:60` — the URL's — require `mqtts://`/`wss://` off loopback.
- aws, done in phase 2 (2026-12-03) — P C: auth `none` uses port 1883 with `username`/`password`, no TLS — `aws/src/aws.ts:404` —
  sigv4/x509 TLS otherwise — refuse `none` off loopback.
- aedes (broker) — ok: anonymous clients only on loopback or `isAnonymousAllowed` —
  `base/src/broker.ts:142` — inbound — keep.

## search-mono

- elastic, open, typesense, meili, manticore, solr — done in phase 2 (2026-12-02), P C: node URLs take `http://` with
  `username`/`password`/`apiKey`/`token` — `elastic/src/config/elastic.config.ts:30`,
  `open/src/config/open.config.ts:28`, `typesense/src/config/typesense.config.ts:26`,
  `meili/src/config/meili.config.ts:26`, `manticore/src/config/manticore.config.ts:30`,
  `solr/src/config/solr.config.ts:30` — the URL's — refuse `http://` off loopback.
- azure — done in phase 2 (2026-12-02), P: `endpoint` takes `http://` (`allowInsecureConnection` only in tests) —
  `azure/src/config/azure.config.ts:47` — https — refuse.
- postgres — done in phase 2 (2026-12-02), T: `ssl: o.ssl` — `postgres/src/postgres.ts:834` — none — inherit SQL.
- algolia — SDK, https; not checked. couchbase, mongo, redis — inherit document/cache.
  flex, fuse, minisearch, orama — in-process, no connection.

## vector-mono

- qdrant — done in phase 2 (2026-12-02), P C: `url` `http://` with `apiKey` — `qdrant/src/config/qdrant.config.ts:26` — the URL's — refuse.
- chroma, milvus — done in phase 2 (2026-12-02), T C: `ssl` off unless set, with `apiKey`/`token`/`password` —
  `chroma/src/config/chroma.config.ts:38`, `milvus/src/config/milvus.config.ts:44` — none — TLS by default.
- weaviate — done in phase 2 (2026-12-02), T C: `httpSecure ?? false`, `grpcSecure` follows it — `weaviate/src/weaviate.ts:153` —
  none — secure by default.
- lance — done in phase 2 (2026-12-02), P: `uri` with `apiKey`, scheme unchecked — `lance/src/config/lance.config.ts:29` — the
  URI's — not checked further.
- postgres — done in phase 2 (2026-12-02), T: `ssl: o.ssl` — `postgres/src/postgres.ts:569` — none — inherit SQL.
- pinecone, aws — SDK https; not checked. mongo, redis, couchbase — inherit. faiss, sqlite — local.

## graphdb-mono

- gremlin — **known**, done in phase 1 (2026-12-02), P C: `ws://` with a plain-text SASL authenticator — `gremlin/src/gremlin.ts:523`
  — the URL's — require `wss://` with credentials.
- gremlin — done in phase 2 (2026-12-02), V: `rejectUnauthorized` is a documented option — `gremlin/src/gremlin.ts:37` — true — report `unverified`.
- dgraph — done in phase 2 (2026-12-02), T C V: `sslmode` defaults to `disable` (dgraph-js `createInsecure`); `require` skips the
  server identity check; `apiKey`/`bearerToken`/`password` go with it — `dgraph/src/dgraph.ts:274`,
  `dgraph/src/dgraph-ssl-mode.ts:2` — disable — `verify-ca` by default; `require` is `unverified`.
- neo4j, memgraph — done in phase 2 (2026-12-02), P V: `neo4j://`/`bolt://` plaintext; `+ssc` schemes and `trust` in `.native`
  pass (not checked) — `base/src/config/server-config.dto.ts:19`, `neo4j/src/neo4j.ts:25` — the
  URL's — require `+s`; report `+ssc` as `unverified`.
- arango, arcade — done in phase 2 (2026-12-02), P C: `http://` with basic auth — `arango/src/arango.ts:284`,
  `arcade/src/config/arcade.config.ts:28` — the URL's — refuse.
- neptune — done in phase 2 (2026-12-02), P: `url` scheme unchecked (IAM signs) — `neptune/src/config/neptune.config.ts:47` — the
  URL's — require https/wss.

## widecolumn-mono

- cassandra — done in phase 2 (2026-12-02), T C: TLS only through `.native({ sslOptions })`; `user`/`password` otherwise plain —
  `cassandra/src/config/cassandra.config.ts:44`, `:46`; README `:65` shows `rejectUnauthorized: true`
  (good) — none — TLS by default.
- hbase — done in phase 2 (2026-12-02), P C: `http://` REST with `user`/`password` — `hbase/src/config/hbase.config.ts:45` — the URL's — refuse.
- azure — done in phase 2 (2026-12-02), R P: README tells to pass `allowInsecureConnection: true` for Azurite —
  `azure/README.md:73`, `azure/src/config/azure.config.ts:57` — https — keep only with a loopback note.
- bigtable — done in phase 2 (2026-12-02), E P: `BIGTABLE_EMULATOR_HOST` switches to the emulator — `bigtable/src/bigtable.ts:131` — TLS — loopback only.

## timeseries-mono

- influx, victoria — done in phase 2 (2026-12-02), P C: `http://` with `token`/`user`/`password` — `influx/src/config/influx.config.ts:28`,
  `victoria/src/config/victoria.config.ts:46` — the URL's — refuse.
- quest — done in phase 2 (2026-12-02), T C: `ssl` off unless set, for pg and the ILP sender (`http::`) — `quest/src/quest.ts:153`,
  `:470` — none — TLS by default.
- postgres — done in phase 2 (2026-12-02), T: `ssl: o.ssl` — `postgres/src/postgres.ts:483` — none — inherit SQL.
- mongo, redis — inherit.

## columnar-mono

- clickhouse, druid, pinot — done in phase 2 (2026-12-02), P C: `http://` with `user`/`password` — `clickhouse/src/config/clickhouse.config.ts:34`,
  `druid/src/config/druid.config.ts:54`, `pinot/src/config/pinot.config.ts:54` — the URL's — refuse.
- redshift — done in phase 2 (2026-12-02), T: `ssl` undefined leaves pg's default (none) — `redshift/src/redshift.ts:872` — none — verified.
- bigquery — done in phase 2 (2026-12-02), E P: `apiEndpoint` takes the emulator's `http://` — `bigquery/src/config/bigquery.config.ts:46` — https — loopback only.
- databricks, snowflake — SDK https; not checked. duckdb — local.

## bucket-mono

- s3 (and minio, ceph, garage, seaweedfs, r2, spaces, wasabi, b2 on it), done in phase 2 (2026-12-02) (`transportOf` of `BucketBase`, `BUCKET_<DRIVER>_INSECURE_REASON`), P: `endpoint` takes
  `http://`; docs show `http://minio:9000` etc. — `s3/src/config/s3.config.ts:37`,
  `minio/src/config/minio.config.ts:9` — AWS https — refuse off loopback (SigV4 keeps the secret, the data is plain).
- gcs, done in phase 2 (2026-12-02), E P: a scheme-less endpoint (`STORAGE_EMULATOR_HOST`) becomes `http://` — `gcs/src/gcs.ts:617` — https — loopback only.
- azure, done in phase 2 (2026-12-02) (the blob endpoint of `url` or the connection string), P: `url`/connection string unchecked — `azure/src/config/azure.config.ts:59` — https — report.
- sftp, done in phase 2 (2026-12-02), R: README says the host key is "not verified" without `hostFingerprint`, but legacy-ssh
  refuses then — `sftp/README.md:75` — refused — fix the README.
- fs, gridfs — local / inherit mongodb.

## legacy-mono

- ftp, done in phase 2 (2026-12-03) — T C: `security` defaults to `none`: plain FTP with the password — `ftp/src/ftp.ts:457`,
  `ftp/src/config/ftp.config.ts:52` — none — `explicit` by default.
- ftp, done in phase 2 (2026-12-03) — V: `secureOptions` (`rejectUnauthorized`) in `.native` — `ftp/src/ftp.ts:36` — verified — report.
- ldap, done in phase 2 (2026-12-03) — T C: `ldap://` binds in plaintext unless `startTls` — `ldap/src/config/ldap.config.ts:43`,
  `ldap/src/ldap.ts:400` — none — StartTLS or `ldaps://` required.
- ldap, done in phase 2 (2026-12-03) — V: `tlsOptions.rejectUnauthorized` in `.native` — `ldap/src/ldap.ts:41` — verified — report.
- imap, done in phase 2 (2026-12-03) — ok V: `secure ?? true`, STARTTLS required when not secure; `tls.rejectUnauthorized` and
  `doSTARTTLS: false` in `.native` pass — `imap/src/imap.ts:628`, `:632`, `:36` — verified — report.
- soap, done in phase 2 (2026-12-03) — P C: an `http://` WSDL with `security: 'basic'` sends the password plain (an `https`
  WSDL refuses an `http` port) — `soap/src/soap.ts:288`, `soap/src/soap-transport.ts:150` — the URL's — refuse.
- ssh, sftp, done in phase 2 (2026-12-03) — ok E: `hostFingerprint` required; `isHostKeyUnchecked` allowed with `IS_LOCAL` or
  `DEPLOY_ENV=development` — `ssh/src/ssh.ts:438` — verified — move to core's `insecure`.

## scanner-mono

- clamav, done in phase 2 (2026-12-03) — P: clamd speaks plain TCP, no TLS; file contents travel plain —
  `clamav/src/config/clamav.config.ts:43` — none — loopback or `insecure`.
- azure, done in phase 2 (2026-12-03) — P: `url`/connection string unchecked — `azure/src/config/azure.config.ts:69` — https — report.
- aws, done in phase 2 (2026-12-03) — SDK; not checked.

## cloud-mono

- aws, azure, gcp, done in phase 2 (2026-12-02): azure's `authorityHost` and gcp's token addresses of a credentials JSON (`token_uri`, `token_url`, `token_info_url`, `service_account_impersonation_url`) are reported, without an `insecure` of their own (the trusted network only); aws has no endpoint option. Otherwise the SDKs' endpoints (https).

## Not in scope

entity-mono, server-mono (link-sql, link-document), delayed-mono, lock-mono, flow-mono, protect-mono,
file-mono, playbook-mono: no connection of their own; they use the drivers above. common-mono,
caller-mono, cli-mono (local Verdaccio `http://localhost:4873`), doc-mono, graphql-mono,
log-mono, rule-mono, template-mono, test-mono, text-mono, migrate-mono, websocket-mono: no
outgoing connection, or loopback only.

## Counts

| Tag                                    | Lines |
| -------------------------------------- | ----- |
| P plaintext allowed                    | 46    |
| T TLS optional or off by default       | 26    |
| V certificate checks can be turned off | 15    |
| C credentials over plaintext           | 28    |
| R README or design doc loosens         | 6     |
| E environment loosens                  | 8     |
| ok already enforced                    | 8     |
| not checked (library hides it)         | 15    |

Counted per finding line (102 lines; a line may carry several tags, and a line may cover a group
of sibling packages).

# Security review, November 2026

The review of common-221, done on 2026-11-27 before the API freeze of `docs/release.md` (weeks 3–6).
Read only: every finding became a to-do item in `docs/todo.md`; nothing was fixed in this review.

## What was reviewed

| Area                             | Code                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Authentication and authorization | leyyo/security-mono: `workspaces/base`, `basic`, `jwt`, `api-key`                                                     |
| What is known about the caller   | leyyo/caller-mono: `ip`, `session`, `cookie`, `csrf`, `origin`, `limit`, `gateway`, `app`, `agent`, `geo`, `language` |
| Data protection                  | leyyo/protect-mono: `workspaces/base`, `entity`                                                                       |
| The input pipeline               | leyyo/core: `src/pipeline`, `src/types/walk.ts`, `src/types/cast.ts`, the casts of `src/types/builtins.ts`            |

The base is the input fuzz suite of server-313 (`server-mono/workspaces/testing/src/input-suite.ts`):
every provider hands the handler objects whose `__proto__`, `constructor` and `toString` are own keys,
flat query keys, JSON for `+json`, text for XML and bytes for the rest. The review took those inputs
and followed them through the pipeline and into the security, caller and protect code.

## How

Each area was read against a threat model, and every finding was checked against the code; most were
proved with a small script against the source or `dist` (timings measured on a developer machine).

| Threat                   | Looked at                                                                                                                                                |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication           | JWT (`alg: none`, algorithm confusion, `kid`, JWKS fetching, `exp`/`nbf`/`iat`/`iss`/`aud`/`typ`/`crit`), Basic, API keys, where a token is read from    |
| Authorization            | rules that fail open (missing provider, thrown errors, empty lists, missing grants), wildcard or prefix matching, `@Public`, field and record rules      |
| Sessions and CSRF        | id entropy, fixation, rotation, expiry, cookie flags and prefixes, signed cookies, cookie tossing, token binding, exempt methods, `Origin` and `Referer` |
| Key rings and encryption | cipher, nonce, tag, AAD, purpose binding, key ids, rotation, master keys, revocation, encoding of payloads                                               |
| Input parsing            | casts of numbers, booleans, dates, strings; depth, size and issue limits; type confusion                                                                 |
| Prototype pollution      | writes and reads by untrusted keys in the pipeline, claims, cookies, gates, records                                                                      |
| ReDoS                    | every regular expression applied to input: casts, formats, `Forwarded`, user agent, origins                                                              |
| PII in logs and errors   | what errors echo, what the log copy masks, `knownPii`                                                                                                    |
| Timing attacks           | comparisons of secrets, MACs, tokens, signatures                                                                                                         |
| SSRF                     | outbound calls whose address a request can influence (JWKS, geo)                                                                                         |
| IP spoofing              | the forwarded walk, trusted proxies, what the providers pass as the address                                                                              |

## Findings

| Level | Items                                                                                                                                                                                                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| hot   | common-1450 (ReDoS of the number cast; fixed the same day, its item removed), caller-210 (the caller's address is the client-chosen `X-Forwarded-For` on GCP Functions and with trust-proxy on)                                       |
| mid   | common-1454, common-1455, common-1456, caller-211, caller-212, security-198, security-199, protect-48, protect-49                                                                                                                     |
| low   | common-1457, common-1458, common-1459, caller-213, caller-214, caller-215, caller-216, caller-217, caller-218, security-200, security-201, security-202, security-203, security-204, security-205, protect-50, protect-51, protect-52 |

The levels are proposals; the developer sets them. The revocation flag in the key store is not
authenticated; that is protect-3, which was already on the list.

The two hot ones in short:

- **common-1450**: `/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i` backtracks quadratically on a long digit run
  without a dot; 40,000 characters block the event loop for 1.2 s, and the 1 MiB body limit allows minutes.
- **caller-210**: caller-ip and the gateway check treat `CALL_REQUEST.ip` as the socket peer, but the
  providers fill it from `req.ip`, which with trust-proxy on (always on GCP Functions) is the left-most
  `X-Forwarded-For`: rate limits, geo and allow-lists are bypassed, and the `Caller` header of the
  gateway can be forged.

## What passed

**Authentication (security-mono).** `alg: none` is refused; HS256 with a public key cannot happen (the
algorithms follow the key type, jose filters the key set by `kty`); the `kid` only selects a key of the
local set; `jku`, `x5u`, `x5c` and an embedded `jwk` are ignored; an unknown `kid` refetches at most once
per 30 s with backoff; `exp` is required, `nbf`, `iat` and `exp` have a 5 s tolerance; `iss` and `aud` are
required outside a local run; `typ` defaults to `at+jwt`; unknown `crit` headers are refused; malformed
tokens give 401; the token is read only from the header; an HS secret needs 32 bytes. Basic splits at the
first colon and gives one error for every failure (no user enumeration). API keys in the query are off by
default.

**Authorization.** A missing provider or method is a start error; errors in checks propagate; empty value
lists are refused at start; `Has*` rules fail closed; matching is exact (no prefixes, wildcards or case
folding); policies have no default allow and a deny wins; a caller rule without `@Authenticate` in its
chain is a start error. The exceptions are security-198 and security-199 (deny rules).

**Sessions, cookies and CSRF (caller-mono).** Session ids are 24 random bytes; an unknown id is never
adopted; `regenerate()` destroys the old id; idle and absolute lifetimes; the default cookie is Secure,
HttpOnly, SameSite=Lax; signed cookies and CSRF tokens are compared with `timingSafeEqual`, the newest
secret signs and all verify; the cookie parser drops a `__proto__` name. CSRF tokens are 24 random bytes
bound to the session, only GET, HEAD and OPTIONS are exempt, the token is never read from the query and
JSON bodies need the header. Origin matching parses with `URL` and compares exactly or by a `.domain`
suffix; `Origin: null` is refused on unsafe methods.

**IP and gateway.** With no trusted proxies the forwarded headers are ignored; the walk goes right to left
and takes the first untrusted hop; `unknown` hops leave the address unset; IPv4-mapped addresses are
normalized; `Forwarded` is parsed linearly; the `Caller` header is believed only from a trusted peer and
stripped otherwise. All of this rests on the peer address being the socket's, which caller-210 breaks.

**Rate limits.** Counters are atomic; a Redis failure falls back to the insurance limiter, never open;
windows are part of the key; delays are capped.

**Key rings and encryption (protect-mono).** AES-256-GCM with a random 12-byte nonce and a per-message HKDF
key from a random 16-byte modifier; the 16-byte tag is checked before `final`; the whole header is AAD;
purposes are bound through the HKDF info, length-prefixed; wrapped keys are bound to their id and times;
an unknown key id is an error, never a fallback; revoked keys never encrypt; master keys must be exactly
32 bytes and are `@Secret`; MACs are compared with `timingSafeEqual`; errors carry no plaintext,
ciphertext or key material; a failed decrypt always throws.

**Input pipeline (core).** DTO reads use `Object.hasOwn`, extras are set with `setOwn`, records are built
with `Object.fromEntries`, `redact` uses `Object.create(proto)`: an own `__proto__`, `constructor` or
`toString` key pollutes nothing (proved). The regular expressions of e-mail, host, bigint, date, path
and `knownPii` are linear (measured); URLs are checked with `URL.canParse`. `"Infinity"`, `"NaN"`,
`"0x10"`, `"1e400"` and `""` are refused as numbers; `"2"` and `"null"` as booleans; `maxDepth` 64,
`maxItems` 10,000 and `maxKeys` 1,000 hold in the walk. Errors keep the rejected value only in
`$sensitive`, which logs never write.

**Timing and SSRF.** No `===` comparison of a secret was found in the three repositories; secrets of
security-mono are hashed on both sides before `timingSafeEqual`. caller-mono makes no outbound calls
(geo data is local); the only outbound call is the JWKS fetch, from configuration, never from a request
(see security-201 for plain HTTP).

## Part 2, 2026-12-02

The areas the first part left out, and a check of the fixes of its `hot` and `mid` items.

### Reviewed

| Area                 | Code                                                                | Threats                                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The remote client    | leyyo/http-mono: `base`, every provider, `signers`                  | SSRF (paths, base URL, redirects, the address guard), header injection, propagation to third parties, signing, response size and decompression, TLS, retries and the circuit                                                                               |
| Entities             | leyyo/entity-mono: `base`, `security`, the SQL and document drivers | `@Encrypted` (purposes, decrypt failures, copies in caches, events, history, search, mirrors), the user filter (names, operators, values, regular expressions, `LIKE` escaping, limits), record rules on every route, mass assignment, prototype pollution |
| Language negotiation | leyyo/core `asl/language-tags.ts`, `language-policy.ts`             | ReDoS, cost per header                                                                                                                                                                                                                                     |

### Findings

| Level | Items                                                                                                                                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| hot   | http-285 (a bad header value of the caller opens the client's circuit for every user), http-286 (`../` in a raw path reaches another service behind the gateway with the service token), entity-718 (the ReDoS check of `matches` misses `?` and repeats outside groups) |
| mid   | entity-719 (the search text is matched against `@Search` fields the caller may not see)                                                                                                                                                                                  |
| low   | http-287, http-288, entity-714, entity-715, entity-716, entity-717, server-452, and what the fixes left: common-1658, common-1659, caller-301, protect-58, security-220                                                                                                  |

### The fixes of part 1

All eleven `hot` and `mid` items of part 1 were checked against their commits (common-mono 15eb0ba and
1cbacad, caller-mono a8cc68c and 7500634, server-mono cf8acdd, security-mono b663242, protect-mono
cf7002f and d33ae89): each is fixed for the case found, with no regression, and the targeted suites
pass. Every provider of leyyo/server-mono now sets `peer` from the socket or a platform source
(API Gateway `sourceIp`, the right-most `X-Forwarded-For` entry where the platform appends it).
Gaps left became the low items above: the bigint cast has no length cap (common-1450), the response
copy has no depth cap (common-1454), `load()` publishes an unsaved session id (caller-212), a stale
master list in a rotation still forks the ring (protect-49), an explicitly given caller sees the
active call's claims (security-198).

### Passed

**Remote client.** No provider follows a redirect, and the library options that would turn it on are
stripped; `baseUrl` refuses credentials, a query and other schemes; absolute and `//` paths are refused,
and the host cannot be changed through the path; `@Remote` encodes path values and refuses `.` and `..`.
The address guard covers the RFC 6890 ranges, checks every DNS answer and pins the socket to it (no
rebinding), with no environment proxy. A token of the incoming call is never forwarded. Signers only
sign, sign inside each try and log no secret. Bodies are capped at 10 MiB after decompression (a 300 MB
gzip bomb is refused), a timeout is required, URLs in errors lose their query, bodies go to
`$sensitive`. Nothing turns TLS verification off. Only idempotent methods are retried by default, with
capped, jittered backoff.

**Entities.** A decrypt failure always throws; encrypted fields cannot be filtered, sorted, searched,
unique or looked up; the cache, events, history, trash, the ClickHouse mirror and search documents hold
only sealed values or none. The filter contract is checked before any driver: operators from the
literal, arity, scalar values only (no MongoDB operator injection), value types, limits, names without
`__proto__`; SQL drivers take values as parameters, quote checked identifiers and escape `LIKE`
wildcards. Isolation and record rules are separate `AND` items a caller cannot widen, applied on reads,
counts, reports, lookups and every write. Bodies cannot set ids, system fields, isolation fields or
markers; core strips unknown keys.

**Language negotiation.** The `qvalue` pattern is linear and the header is split, not matched; 8,000
invalid ranges cost 16 ms, within the server's header limit.

## Not covered

- MySQL's and MSSQL's regular-expression engines, and how leyyo/document-mono translates filters for
  Couchbase, Cosmos DB, DynamoDB and Firestore (only MongoDB's regular expressions were checked).
- Whether the output pipeline applies field read rules to the `View` outputs of entities.
- caller-210 and server-452 on a deployed function (proved from the platform docs and sources only).

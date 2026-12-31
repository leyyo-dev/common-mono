# Changelog

## 2.0.333 (2026-12-31)

An endpoint report refused for good no longer holds the others and is left to the weekly refresh

## 2.0.332 (2026-12-31)

Config sections wait for keys a remote source fills; failed endpoint reports are sent again soon

## 2.0.331 (2026-12-31)

hub.areas(): which areas have a transport and which of their channels are on

## 2.0.330 (2026-12-31)

systemInfo.manifestDigest: the manifest a running service was built with

## 2.0.329 (2026-12-30)

core: revocationSignal, where a package tells that a session or a token was revoked (websocket-272)

## 2.0.328 (2026-12-30)

core: hub.refresh and hub.redeclare, call endpoints with their handler, audit kinds hold and delete; a message heard in two modes is no replay (security-399, security-400, entity-1255, protect-149)

## 2.0.327 (2026-12-30)

core: auditSignal, where the packages tell sign-ins, sign-outs and settings changed from the hub (security-395, security-396)

## 2.0.326 (2026-12-29)

core: field rules kept per class, errors copy less, errorStatus on the call; i18n logs a missing text; todo: the items of 2026-12-29 closed

## 2.0.325 (2026-12-29)

The core is bundled again: an older leyyo doctor --fix had dropped the step (common-t2304), and check runs extract, files and lists again; todo: the guard against an older CLI (cli-1170), .leyyo-dist (cli-1171)

## 2.0.324 (2026-12-29)

The comparison repository is named vs-nest-mono; todo: the document mismatches the feature map found, the rows where NestJS stays ahead, the map's NestJS column to verify

## 2.0.323 (2026-12-28)

errors keep the ids of the call they were created in: errorOrigin, and error.origin on a log line of another flow (common-2287); the outside review and the SMS gateways placed in the todo

## 2.0.322 (2026-12-28)

leyyo build and leyyo extract in place of the build chain (cli-1087); the text of @Transitions

## 2.0.321 (2026-12-28)

errorI18n and i18n name the translated texts (i18n-150); one Timeout and Duration, LogContextReader, DefineEnumOptions, name-clashes check (common-2286); leyyo extract in the hints (cli-1087)

## 2.0.320 (2026-12-28)

the leyyo files stand in src/leyyo/ and names are FQN.of (fil.2); the system files are the ones every repository shares (tol.3.1); every lint rule of leyyo is on

## 2.0.319 (2026-12-27)

core: a format type's problem names the format, not its primitive (leyyo.core.Port, not number), so a config key typed in one line says what it must be (nvl-1034, common-t2284)

## 2.0.318 (2026-12-27)

core: the bundle's source maps carry the mappings and no sources, 6.7 -> 4.4 MB; a where still names the source line (common-t2283)

## 2.0.317 (2026-12-27)

core: a guard in src/leyyo/ takes the folder above it as the package's own, for its assets, the attach guard and the second-copy error (fil.2.7); ids: cli 1076, common 2282

## 2.0.316 (2026-12-27)

core: BaseAttach, one attach class of an application with the attaches it uses (apply, use, add); needs(name) of the data-source pools stops the start for a missing source (common-t2265 to common-t2279); ids: cli 1064

## 2.0.315 (2026-12-27)

core: a member decorator on a class with no class decorator is named with its class, read from the compiled file when the static block's frame has no name (nvl-1021, common-t2264)

## 2.0.314 (2026-12-27)

core: a type name may have dashes, as an FQN may (common-t2263); ids: cli 1063, entity 1220

## 2.0.313 (2026-12-26)

core: defineHost is a class decorator and defineEndpoint a method one in their types (nvl-1039, common-t2261)

## 2.0.312 (2026-12-26)

core: the editor warns of a type whose module only import type reaches (leyyo.type.unloaded, nvl-1039, common-t2259, t2260)

## 2.0.311 (2026-12-26)

core, common-i18n: a caller gets only the languages the application has texts in (nvl-1033, common-t2255, common-t2256)

## 2.0.310 (2026-12-26)

core: a config value set and wrong reads what it must be, without the value (nvl-1034, common-t2254)

## 2.0.309 (2026-12-26)

core: onDecorate and replace get the context of their spec's targets (nvl-1015, common-t2253)

## 2.0.308 (2026-12-26)

config: a required key never set reads "required, not set" (nvl-1034, common-t2252)

## 2.0.307 (2026-12-26)

config: the note of an unread .env starts the fix's first line, so the fix keeps one line per key (nvl-1034)

## 2.0.306 (2026-12-26)

config: a failed load names the keys of a .env the process did not read (nvl-1034, common-t2251)

## 2.0.305 (2026-12-26)

core: in development the answer of a hidden error carries its chain (nvl-1020, decided by the user)

## 2.0.300 (2026-12-26)

An entry in a subfolder finds the assets of its package; the fix of a missing types.json names where it was looked for; DEPLOY_ENV unset acts as production (common-2236, common-2237)

## 2.0.299 (2026-12-25)

isolated.run: stopSignal tells the worker of a stop without ending its call; the calls a worker makes are cut at an abort or the deadline

## 2.0.298 (2026-12-25)

core: a type made from a class takes the decorators of its properties, as a subclass does (common-t2222..t2227)

## 2.0.297 (2026-12-25)

core: loading makes no abort controller, which Cloudflare Workers refuse there (common-t2221)

## 2.0.296 (2026-12-25)

core: close the audit's findings: answers of type object drop hidden fields, start and shutdown mistakes are told, slow patterns refused; http: filter and shape inputs with inherited fields

## 2.0.295 (2026-12-24)

core: an answer of a shape never carries its secret and excluded fields, and the deadline of a call is freed with the call (common-t2143..t2145)

## 2.0.283 (2026-12-24)

docs: the known limits of common-2070 where the developer reads them

## 2.0.282 (2026-12-24)

Answer null and empty text of optional fields from the output plan; keep context values in flat lists

## 2.0.281 (2026-12-24)

Core: errors made in great numbers capture no frames (@ErrorDef hasFrames: false), the items of a refused input first

## 2.0.280 (2026-12-24)

an optional connection holds the start no longer than a background try, 10 s instead of 30 (common-t2116)

## 2.0.279 (2026-12-24)

errors: the state of an error on the error, {{x}} of an internal param filled for the service only; the correlation id made when read (common-t2114, common-t2115)

## 2.0.278 (2026-12-24)

eslint: the key of a developer warning is checked while writing (leyyo/developer-warning-key)

## 2.0.277 (2026-12-24)

an opener never drops a rule that secures its route by itself: @Public on a method keeps the class's @Signed

## 2.0.276 (2026-12-23)

a refused call is quiet on the defaults again; the frame is read once per context write, invoke takes an after, the attach guard reads call sites (server-532, server-533)

## 2.0.275 (2026-12-23)

a blank reason option no longer hides the reason of the variable; a memory store is checked however it was attached (prd.12)

## 2.0.274 (2026-12-23)

the start reads only dist/leyyo.summary.json (namespace lock, project); no fallback to the manifest

## 2.0.273 (2026-12-23)

the member-only report and deprecations.log() run only when the application calls them; nothing at the start

## 2.0.272 (2026-12-23)

tests: the suite passes against the bundle again (test:dist)

## 2.0.271 (2026-12-23)

endpoint memory keeps nothing without a consumer; a late consumer reads the areas again or is told (prd.11)

## 2.0.270 (2026-12-23)

attach watch: observers are told of an attach after the listeners accepted it (record-39)

## 2.0.269 (2026-12-23)

core: createAttachWatch, one watch for what is attached late; every data source pool owns one (record-39)

## 2.0.268 (2026-12-23)

the embedded MQTT broker attached after the host's bootstrap listens, is checked and closed; core pins onAttach of a provider area (record-39)

## 2.0.267 (2026-12-23)

core: @Command runs a class as a command of the application (node dist/main.js <command>), @Lazy({ unit }) groups lazy classes into one unit (cli-31, cli-1)

## 2.0.266 (2026-12-19)

core: tracing.idsOf, message deadlines (server-28, server-441); todo

## 2.0.265 (2026-12-19)

core: settings.$testSet loads first, so the first read keeps the value (common-2024)

## 2.0.264 (2026-12-19)

core: knownFqns exported (cli-417); todo: rule-2, rule-3, cli-417 done, rule-10, cli-16, cli-419 trimmed

## 2.0.263 (2026-12-19)

core: ENTITY_TAG, editor checks of type names and decorator targets (cli-710, server-24); common-http routes without closures (server-533); todo

## 2.0.262 (2026-12-18)

core: one call body per handler, no closures per log line, stack or input field, class middleware cache (server-532, server-533, common-1892); todo

## 2.0.261 (2026-12-18)

Split hub.ts; cut the per-request garbage of core (common-2007, common-1892, common-1893)

## 2.0.260 (2026-12-18)

One data-source pool in core (common-1980, sql-315); @InputFor: an input type per media type (common-1987); the todo in three phases

## 2.0.259 (2026-12-17)

Interface inputs read InHeader and InCookie fields (server-330); todo

## 2.0.258 (2026-12-17)

MergePatchType for JSON Merge Patch inputs (entity-37)

## 2.0.257 (2026-12-17)

Add plan.authorize, patternSafety, CallRequest.isTls and $internal log params

## 2.0.256 (2026-12-16)

Add the name matcher, the error-report hook and the member-only class report to core

## 2.0.255 (2026-12-16)

A handler call that only checks: ctx.$leyyo.validateOnly(), HandlerContext.isValidateOnly (rule-8, common-t1951)

## 2.0.254 (2026-12-16)

A use of a pipe picks its mode: modes of definePipe, PipeUse (rule-227)

## 2.0.253 (2026-12-16)

Core: securityDocs, the security the API documents describe (security-6)

## 2.0.252 (2026-12-16)

Core: middlewareChains for the middleware of outgoing calls (http-8)

## 2.0.251 (2026-12-16)

Core: lazyRecords.load(kinds) and hub declarations that may be promises (doc-146)

## 2.0.250 (2026-12-16)

Core: metricFactory.collect(), the metrics as they are now for an exporter (app-18)

## 2.0.249 (2026-12-16)

connections.startAll: a host's starts all end before the first error (llm-12)

## 2.0.248 (2026-12-16)

A relayed isolated call runs in a span on both threads, so the worker's trace reaches what the main thread sends (broker-356)

## 2.0.247 (2026-12-16)

A record's generic parent gives its fields with the type arguments bound (cli-671); todo: cli-720 done

## 2.0.246 (2026-12-16)

A value of an optional field is refused with the field's own type, not | undefined (entity-628)

## 2.0.245 (2026-12-14)

Warn when an override takes another input than its contract (common-225)

## 2.0.244 (2026-12-14)

Run enrichers at the input stage and join field errors of input checks into one 422 (common-1429)

## 2.0.243 (2026-12-14)

Export the dependency graph of an application as JSON and Mermaid: appGraph (common-151)

## 2.0.242 (2026-12-14)

Let start hooks run together with concurrent: true (common-227)

## 2.0.241 (2026-12-14)

Warn once for a class defined after the start outside a unit (common-1525)

## 2.0.240 (2026-12-14)

Log a refused unit load once, by its caller (common-1525)

## 2.0.239 (2026-12-14)

Prove end to end what only unit tests covered (common-1392)

## 2.0.238 (2026-12-14)

Name the alias that gave a wrong config value in its error, not the field's key

## 2.0.237 (2026-12-14)

Tidy docs/standards.md and tag the standards (common-155); note when a route answers before the start line (common-1496); close common-1687 and common-1774

## 2.0.236 (2026-12-14)

Output plan of a large list: no date check for scalars, no hasOwn for fields in key order (common-1892)

## 2.0.235 (2026-12-14)

asl.capture takes the core's own store; asl.carry for the contexts of other libraries (common-1892)

## 2.0.234 (2026-12-14)

Cut the garbage of a request: header reads, union members, small walks, trailing field deletes (common-1892)

## 2.0.233 (2026-12-14)

Answer a value that is its own plain form as it is, copying from the first difference (server-534)

## 2.0.232 (2026-12-14)

Take a present scalar of an optional union without a check walk first (common-1892)

## 2.0.231 (2026-12-14)

Answer literals, enums, unions of literals and dates with the compiled output plan (server-534)

## 2.0.230 (2026-12-13)

Log a refusal made on purpose (@ErrorDef isRefusal) at warn without its stack (server-534)

## 2.0.229 (2026-12-13)

Skip decorators named in no conflict in the conflict checks (server-533)

## 2.0.228 (2026-12-13)

Read a member's decorators from an index; skip the chain walk of a linked class (server-533)

## 2.0.227 (2026-12-13)

Add callLanguage.prefer, texts.show, HttpRequest.bodyStream and the isUnbounded context field mark

## 2.0.226 (2026-12-12)

core: an output plan resolves each class's steps once per answer, not per item (server-534)

## 2.0.225 (2026-12-12)

core: the default TZ is taken without Intl, about 10 ms of every start (server-533)

## 2.0.224 (2026-12-12)

core: a held union member throws one error per field, so a start names it once

## 2.0.223 (2026-12-12)

core: a failed lock names a hook problem once and runs the class checks too (nvl-t446)

## 2.0.222 (2026-12-12)

core: HandlerPlan.warm makes what the first call would (server-537)

## 2.0.221 (2026-12-12)

core: classesBy reads one index, check skips classes already passed (server-533)

## 2.0.220 (2026-12-12)

core: a unit loaded after the start gets the start checks (common-1525)

## 2.0.219 (2026-12-12)

core: a call-scoped class needs none of the CallScoped methods (common-226)

## 2.0.218 (2026-12-12)

core: a cycle through a token a factory provides is found at the start from the inject(TOKEN) records (common-1776)

## 2.0.217 (2026-12-12)

core: the start checks of each step are gathered into one StartCheckError (common-1775); common-1728 narrowed

## 2.0.216 (2026-12-12)

core: warn for a trusted propagation kind no call has, and for a job held while only event is trusted (common-1900)

## 2.0.215 (2026-12-12)

core: a hook in a class with no class decorator fails the start; StartCheckError has a hint and a fix (common-1779)

## 2.0.214 (2026-12-12)

core: the $leyyo view of a handler context makes no closures per call (server-532)

## 2.0.213 (2026-12-12)

core: the output plan compiles generic DTOs and Array/List, so a list answer is walked once (common-1892)

## 2.0.212 (2026-12-12)

core: an error's public params and message are masked once per answer; a DTO field makes no closures; an asl value cast once (common-1892)

## 2.0.211 (2026-12-11)

core: queue and delayed call kinds, apart from a broker's event (common-1760)

## 2.0.210 (2026-12-11)

core: config.$testStage / $testUnstage put a section aside in tests (common-1414)

## 2.0.209 (2026-12-11)

core: free input objects (unknown, any, object, allow extras) keep the key and item limits and refuse a key that sets a prototype (common-1459)

## 2.0.208 (2026-12-11)

core: ConnectionSpec.isOpen lets an idle shared connection count as opened (common-1503); todo: decision notes for common-1414 and common-1760

## 2.0.207 (2026-12-11)

core: each step of a stop is a debug line (common-1495)

## 2.0.206 (2026-12-11)

core: a typed output that meets a circular value names the cycle (common-1717); todo: restore two lost headings

## 2.0.205 (2026-12-11)

core: backgroundWork.every and retryLater take { isPending } so a running run holds the stop (common-1567)

## 2.0.204 (2026-12-11)

core: a container given its own classes sees the classes a unit brings (common-1526)

## 2.0.203 (2026-12-11)

core: a leyyo run task runs in a context of its own, kind task, source its name (common-1512)

## 2.0.202 (2026-12-11)

core: a dependency cycle is named from the class a controller or policy takes (common-1868)

## 2.0.201 (2026-12-11)

core: where maps a compiled frame through the source map next to it when Node does not (common-1871)

## 2.0.200 (2026-12-11)

core: a start whose config cannot load writes its error to .TODO.md on a developer machine (common-1870)

## 2.0.199 (2026-12-11)

core: the default view set of an output is found without throwing (an error per handler at start, server-533)

## 2.0.198 (2026-12-11)

core: the start warns on a developer machine for @Injectable names several classes without an FQN share (no cycle check for them)

## 2.0.197 (2026-12-11)

core: a cause holding errors is followed by them in the log line; a wrong answer's mismatch says its reason; built-in types are near names

## 2.0.196 (2026-12-11)

core README: a shared class name is not recorded for the cycle check

## 2.0.195 (2026-12-11)

core: a typed field counts levels as a free object; unknown types name near ones; one correlation line, escaped once, with the new id; start tries extend their bootstrap hook's limit. http: HttpList actions documented as the route's choice

## 2.0.194 (2026-12-11)

core: README promises name their tests; duplicate test ids of hostile-input and lifecycle renumbered

## 2.0.193 (2026-12-11)

core: the view options read the caller only with a field guard (server-532)

## 2.0.192 (2026-12-11)

core: a handler call makes no named closure, so the bundle names none per call (server-532)

## 2.0.191 (2026-12-11)

core: a handler context follows a source without the signal option of addEventListener (server-532)

## 2.0.190 (2026-12-11)

core: @leyyo/core/wire gives LanguageCodeItems, bundled on its own for a browser

## 2.0.189 (2026-12-11)

core: setAll builds no field name per value and checks every value before it writes (server-532)

## 2.0.188 (2026-12-11)

core: an absent value of a union is its member at once, a failed trial records a shared marker (server-532: parseInput 93 → 4.2 µs with five absent optional fields)

## 2.0.187 (2026-12-11)

core: warning keys leyyo.core.di.records.missing and leyyo.core.propagation.header.full in dot case, a test checks every core warning key

## 2.0.186 (2026-12-11)

core: propagation.onOutbound, a callback before the fields of an outgoing call are written (log-77); docs: stores, todo

## 2.0.185 (2026-12-11)

core: baggage budget and trust, strict casts, clearer developer errors, secret fields, inject cycles at start

## 2.0.184 (2026-12-11)

core: callSignal, the handler's signal in the call context

## 2.0.183 (2026-12-11)

core: a required connection is tried CONNECTIONS_START_TRIES times at start

## 2.0.182 (2026-12-11)

core: log rules may give the running call a more verbose level (hasCallRules, callLevelOf); a line pays for it only when call rules exist (log-69)

## 2.0.181 (2026-12-11)

core: @Skip drops middleware of the levels above; callbacks get the level and target of their use; per may not reach past its level (common-1805)

## 2.0.180 (2026-12-10)

core: an answer takes a text or number that breaks PlainText or Integer as it is; config unmatched names shared environments; common-http: OR groups need two conditions (minItems), README of the filter body

## 2.0.179 (2026-12-10)

core: output plans answer response pipes of scalar fields, secrets, views and guard-hidden fields per call; a debug line when a handler's answer takes the pipeline (server-534)

## 2.0.178 (2026-12-10)

core: compiled output plans: a list of field steps per DTO class writes a handler's body in one pass, the pipeline answers the rest (server-534)

## 2.0.177 (2026-12-10)

core: cheaper output pipeline: fields walked by type alone, defs kept per walk, a class plan per transform (server-534)

## 2.0.176 (2026-12-10)

core: a log schema mapping may read personal data clear (log-67)

## 2.0.175 (2026-12-10)

core: asl.capture takes the active context once for several callbacks (server-560)

## 2.0.174 (2026-12-10)

core: @Transitions, the states of a field and the moves between them as data (doc-203)

## 2.0.173 (2026-12-10)

core: @leyyo/core/wire, the error answer as types only for a front end (doc-208)

## 2.0.172 (2026-12-10)

core: share in the response form what nothing changes, one copy less per answer

## 2.0.171 (2026-12-10)

core: cut the output check of a large answer by about half (cast, transform, serialize, setOwn)

## 2.0.170 (2026-12-10)

core: bytes, blobs and streams are leaves of the depth walk of unknown input

## 2.0.169 (2026-12-10)

core: keep effective decorators until the registry changes; answer a loaded config section at once; todo: slow-client and x-leyyo items

## 2.0.168 (2026-12-07)

Bound first connection opens, gate serve-stage activation, editor protocol types in core

- connections: CONNECTIONS_OPEN_TIMEOUT_MS bounds a shared first open (abort signal, closeLate for a late client); a host started again no longer waits for an open of the old host
- lifecycle: HookCall.isStartupComplete and activationOutcome, so readers take work only after the whole start succeeded
- editor: the protocol types live in @leyyo/core/editor; common-i18n takes them from there
- todo: platform catalog rows (server-505 to server-522)

## 2.0.167 (2026-12-04)

docs: todo after the 2026-12-04 release, Node 24, inject() cycles in the core README

## 2.0.166 (2026-12-04)

core: refuse inject() cycles at the start, report start mistakes at once, open ports in @OnServe

## 2.0.165 (2026-12-04)

Name a hidden 503 and 504, list services only inside the platform, name recordedAs in full

## 2.0.164 (2026-12-04)

A JSON string is trimmed into PlainText again; the line of a caller that left keeps the failure; todos

## 2.0.163 (2026-12-03)

Retry a required connection that never opened; record a failure after the caller left as its leaving; nvl batch 6 todos

## 2.0.162 (2026-12-03)

Log a failure after the caller left at debug; Prefer in the common-http README; nvl triage todos

## 2.0.161 (2026-12-03)

Read a JSON body strictly and check the write rules of a handler input (common-1725, common-1726); impala product items

## 2.0.160 (2026-12-03)

core: clearer developer errors and input fixes from the nvl measurements (empty @Field, config fix by default, dropped-field keys, second-copy folders, circular output path, absent optional fields, depth of unknown input, conflicts on plain classes); todo items; nvl docs of vs-nestjs

## 2.0.159 (2026-12-03)

core: README on services that need each other (lazyRef on both sides, inject() cycles, nvl-36); di.cycle fix names lazyRef; common-1714, common-1715

## 2.0.158 (2026-12-03)

core: start on runtimes without module URLs (Cloudflare Workers): no import.meta.url read at load

## 2.0.157 (2026-12-03)

core: a nested context keeps the waitUntil of the one it opened in

## 2.0.156 (2026-12-03)

core README: backgroundWork.settleWithin

## 2.0.155 (2026-12-03)

core: backgroundWork.settleWithin for function entries

## 2.0.154 (2026-12-03)

core README: the fetch entry starts with lifecycle.startOnce

## 2.0.153 (2026-12-03)

core: lifecycle.startOnce for the entries of function platforms

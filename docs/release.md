# Release plan

The plan for the first public release of Leyyo, agreed with the user on 2026-11-22: 1.0 within two
to three months, about twelve weeks from 2026-11-23. The work items live in `docs/todo.md`; this
file holds the decisions and the order.

## Decisions

| Topic                     | Decision                                                                                                                                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain                    | `leyyo.dev` (the site at `leyyo.dev`, the docs at `docs.leyyo.dev`)                                                                                                                                                  |
| Stable, 1.0               | Every package that is not a driver: leyyo/core, the contracts, the `base` package of every monorepo, rule, security, caller, app, log, test, cli, and the rest of the platform                                       |
| Stable drivers, 1.0       | The main path a first user takes: `@leyyo/server-node`, `@leyyo/server-express`, `@leyyo/server-fastify`, `@leyyo/sql-postgres`, `@leyyo/broker-kafka`, `@leyyo/cache-redis`; the list grows only by the user's word |
| Experimental drivers, 0.x | Every other driver (a package that binds one technology): published with the release, marked experimental in its README and on the site, no stability promise until it moves to 1.0                                  |
| Runtime                   | Node.js 24 and later (the floor since 2026-11-25; development runs on 26, `.nvmrc`), ESM only; edge runtimes are not a 1.0 target, but nothing in the public API may block them later (see "Edge readiness")         |

Versions follow the packages' own versioning: a stable package goes to `1.0.0`, an experimental one
stays at `0.x`. Only minor and major versions go to npm (`npm.1.4`).

Every published package carries the keyword `stable` or `experimental` and one README line
(`Stability: stable — follows semantic versioning from 1.0.` or `Stability: experimental — 0.x, no
stability promise yet.`); `leyyo doctor` checks both (`key.1.7`, 2026-11-28). Packages whose role
was not obvious, decided by the user on 2026-11-28:

- Stable: `cloud-aws`, `cloud-azure`, `cloud-gcp` (credentials of a cloud, not a driver),
  `http-fetch` (Node's own fetch, no library; the CLI depends on it), `doc-openapi`,
  `doc-asyncapi` (a standard, not a library).
  `log-stdout` (the default writer, no library) and `security-jwt` (a scheme, not a technology)
  stay stable, although `leyyo doctor` reads them as drivers by their role.
- Experimental: `util-redis`, `doc-swagger-ui`, `doc-asyncapi-ui`, `graphql-ws`,
  `graphql-federation`, `grpc-web`, `log-ecs`, `rule-zod`, `flow-expression`, `flow-code`.

## Order

1. **Weeks 1–2, scope and safety.** Close the `hot` items. Add a shared input fuzz suite: the
   same requests (queries, bodies, headers, multipart) sent to node, Express and Fastify, their
   answers compared, so the input-edge defects (inherited query keys, `__proto__`, header spoofing)
   are found by a test, not one by one. Mark every package stable or experimental.
2. **Weeks 3–6, stabilization of the stable packages.** The `mid` items that touch stable packages,
   project by project (`tdo.2`); the edge-readiness abstractions that change the public API; the
   benchmark against NestJS (common-78); a security review of security-mono, caller-mono, protect-mono and the
   input pipeline.
3. **End of week 6, API freeze.** From here a stable package takes only fixes; new features go to a
   list for after 1.0.
4. **Weeks 1–10, documentation in parallel** (leyyo/site, `site-*` items): getting started with
   `leyyo new`, the concepts in order (what is familiar from NestJS first), a page for readers
   coming from NestJS, a page for every stable package, the test catalog with use cases, edge cases
   and common mistakes, and the playbook service as an end-to-end check.
5. **Weeks 9–10, release candidate.** `1.0.0-rc` of the stable packages on npm, a few early users,
   `SECURITY.md`, a changelog, the versioning and deprecation policy, the Node.js requirement
   written out.
6. **Weeks 11–12, 1.0.**

## 1.0 scope

Agreed with the user on 2026-11-22: every `hot` item, and these `mid` items of `docs/todo.md`, by
the question "would doing it after 1.0 break users, or spoil the first impression?". The other `mid`
items went down to `low` that day.

**Scope gate.** Until the release, a new item takes `mid` only when the answer to that question is
yes; everything else goes in as `low`. **Weekly check:** `node commands/todo-stats.cjs` counts the
open 1.0 scope (`hot` and `mid`) per project; on 2026-11-22 it was 109 (5 hot, 104 mid). By the end
of week 4 the API-changing groups should be nearly done, or the freeze of week 6 is at risk.

- **Edge, public API (docs/edge.md)** (25): common-210, common-211, common-212, common-213, common-214, common-215, app-35, bucket-21, server-72, websocket-30, graphql-31, sql-22, entity-77, entity-78, broker-30, queue-27, pubsub-19, scheduler-32, migrate-3, doc-22, template-12, protect-9, http-36, payment-44, mqtt-27.
- **Wire formats and contracts that are hard to change later** (9): broker-12, queue-12, saga-6, security-4, entity-33, server-25, server-42, server-26, server-39.
- **Security and correctness** (23): common-216, common-156, cli-412, cli-29, app-17, broker-5, broker-8, queue-7, bucket-22, cache-4, caller-5, caller-6, caller-10, document-6, entity-35, scheduler-14, server-27, server-30, server-315, security-11, sql-7, rule-15, doc-110.
- **Release mechanics and first impression** (19): common-221, common-222, common-223, common-224, common-228, common-229, common-230, common-231, common-232, cli-33, test-2, graphql-6, grpc-19, site-3, site-4, site-5, site-7, site-8, site-10.
- **README and shipped docs that are wrong (cheap; they feed llms.md)** (27): app-10, app-11, cache-5, caller-8, caller-9, cli-18, cli-19, cli-20, cli-21, doc-7, entity-32, http-12, http-13, mqtt-9, orm-3, pubsub-3, queue-9, queue-10, rule-11, rule-12, rule-13, scheduler-15, server-32, sql-10, text-1, text-2, util-3.

## Edge readiness

Edge runtimes (Cloudflare Workers, Deno, Bun, Vercel Edge) are not supported in 1.0, but the user
decided on 2026-11-22 that nothing may stand in their way later: every Node.js-specific dependency
goes behind an abstraction before the API freeze, its Node.js implementation doing exactly what the
code does today, so an edge implementation can be added later without a breaking change and
without cutting a feature. What cannot run on an edge runtime by its nature (a pooled TCP driver,
a long-lived consumer, FTP or SSH) is marked as Node.js-only, not removed. The design is `docs/edge.md`;
the items are in `docs/todo.md`.

## Release documents and supply chain (the user, 2026-11-28)

| Topic             | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security reports  | `security@leyyo.dev` (and GitHub's private vulnerability reporting); the reply within 3 working days                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Fixes per version | A stable package: every fix in the newest minor of the newest major; security fixes also for the previous major, 12 months after the next major comes out. An experimental (0.x) package: only its newest version                                                                                                                                                                                                                                                                                                                                                                |
| Changelog         | One `CHANGELOG.md` per package, written by the tools from the commit messages at each version raise; a person may edit it, and the tools only add a section for the new version, never rewrite the old ones                                                                                                                                                                                                                                                                                                                                                                      |
| Removed objects   | Decided (the user, 2026-11-28, common-230), option A: a committed ledger per package, `leyyo.removed.json` at its root, that `leyyo-build manifest` fills from the build before: `deprecated` holds the deprecations of the last build; one that is no longer defined at all moves to `removed` with the package's version as `removedIn` (one only un-deprecated drops out); the tools never delete a `removed` entry; copied to `dist/leyyo.removed.json` so it ships; removing an object before its `removeIn` warns (the build passes). The site's ledger reads it (site-28) |
| Supply chain      | npm provenance (publishing to npm from GitHub Actions), an SBOM per package (CycloneDX), 2FA on the npm account (the user), an OpenSSF Scorecard of the public repositories                                                                                                                                                                                                                                                                                                                                                                                                      |

## AI first hour (common-228)

Before a release, `node commands/ai-first-hour.cjs` gives four fixed tasks (a CRUD service, an
event, a scheduled job, a typed remote call) to a coding agent that knows Leyyo only from the
site's Markdown pages. Each task runs in an empty folder holding those pages and an `.npmrc` for
the local registry; the agent runs without the developer's settings, rules, memory or MCP servers
(`claude --bare`) and without the web. Measured per task: does it type-check, do its tests pass, do
NestJS patterns leak in (`@nestjs/*`, `@Module`, `@Injectable`, class-validator, constructor
injection), and did it read outside its folder. The agent writes `NOTES.md` on where it got stuck;
the results go to `docs/ai-first-hour/<date>.md`, and every place it got stuck becomes a docs or
default item. `--dry-run` prepares the folders and prints the commands; `--check <folder>` only
measures. Another agent is one more entry in `AGENTS`.

## Versions and deprecation (the user, 2026-12-02)

- **What a step means for a user.** A build-number step carries fixes and additions that stay
  compatible; a minor step marks a notable set of features and is the step that goes to npm; a
  major step is a breaking change. A stable package (1.x and later) breaks only with a new major.
  The commit tool raises the build number on every change; the developer chooses a minor or a
  major.
- **How long a deprecation lasts.** In a stable package, a deprecated API is removed only in a
  later major and at least 6 months after it was deprecated; the `Sunset` header and the
  manifest's deprecation mark say the date. An experimental package may remove it in its next
  release, after a deprecation note.
- **Before the first release on npm** (the user, 2026-12-07): nobody uses the packages yet, so
  nothing is deprecated: an API that changes is changed or removed at once, with no deprecation,
  sunset date or migration notes. The rule above applies from the first version published on
  npm.

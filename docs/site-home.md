# The home page of the site

The home page of `leyyo.dev` (todo [22]), talked over with the user on 2026-11-18. The site and
its tooling are in `docs/products.md`; this file holds what the home page shows: its structure and
the comparisons with NestJS, card by card.

## Decisions and proposals

- Domain: `leyyo.dev` (bought by the user, 2026-11-24; `leyyo.net` was the first choice of 2026-11-18).
- One host (the user, 2026-11-24): the guides, the reference pages (`e-`, `p-`, `o-`, `n-`), the
  lines of the docs and the files for agents all live on `leyyo.dev`; there is no `docs.` host,
  not even a redirect: nothing was ever published there (the user, 2026-11-24). One search index, one `llms.txt`, links that stay on one host, and the mechanical
  pages kept out of search engines by `noindex` (site-29) instead of a host of their own. When the
  catalog becomes an application of its own (portal, common-59), it may move to a host then.
- Tooling (proposed by Claude; built on it with the user's go-ahead, 2026-11-18): Starlight (Astro) for `leyyo.dev`; the products (radar, studio, market, portal) stay Angular. A docs site is
  static pages from Markdown: Starlight brings search (Pagefind), dark mode, i18n, "edit this page"
  and code blocks; Angular would need all of them written. The versions of the docs come from one
  source (see "Versions of the docs" below). The project is leyyo/site, one project of type
  `x-site`, not a monorepo.
- Static site (the user, 2026-11-18): pages are HTML made at build time, with no database, cache
  or template engine at runtime. Content changes through a pull request; CI builds and publishes.
  The comparison cards are one data file read by the landing page and the full comparison; search
  is a static Pagefind index; the tag filter is a small script. Anything dynamic (a newsletter,
  download counts, feedback) goes to a small leyyo service on `api.leyyo.dev`.
- Hosting: Cloudflare (the user, 2026-11-18). Set up 2026-11-19 as Workers Builds, not Pages: the
  Worker `leyyo-site` serves `dist/` as static assets (`wrangler.jsonc`), built on Node.js 24
  (`NODE_VERSION`), at `leyyo-site.mustafayelmer.workers.dev` until the domain is connected. `leyyo.dev` is its custom domain
  (2026-11-24); `www.leyyo.dev` redirects to it.
- The look: the brand of `docs/brand/` (Jost, blue `#4F46E5` / `#818CF8`, turquoise `#14B8A6` /
  `#5EEAD4`), a hero with the motto, then the comparison cards, then a link to the full comparison
  (`leyyo.dev/vs-nestjs/`, made from `docs/nestjs-comparison.md`).

## Versions of the docs

Decided 2026-11-19 (the user): one source for every version, no copy per version and no branch per
version. Most pages are the same in every version; a copy would repeat 99% of them, and a fix would
be made in each copy.

- A version is a **line of the platform** (the user), not the version of a package. The line is the
  major of `@leyyo/core` (proposed by Claude: every leyyo package depends on `@leyyo/core`, so its
  major marks what fits together). `src/data/versions.ts` lists the lines: `id` (`'2'`), `label`
  (`leyyo 2`), `status` (`next`, `current`, `old`) and the package ranges of the line, shown on
  its start page.
- A page says the lines it applies to in its frontmatter: `minVer` and `maxVer`, both inclusive,
  both optional (no `minVer`: from the first line; no `maxVer`: up to the newest). A page that
  appeared in leyyo 3 has `minVer: '3'`; one removed after leyyo 3 has `maxVer: '3'`.
- A part of a page that differs uses blocks: `<Since v="3">...</Since>`, `<Until v="2">...</Until>`
  (both inclusive). A page whose blocks grow past about a third of it is split into two pages with
  ranges that don't overlap; the blocks are for small differences.
- The build makes one route per line and page: `leyyo.dev/v2/...`, `leyyo.dev/v3/...`;
  the routes without a line (`leyyo.dev/...`) are the `current` line. A line only gets the
  pages whose range holds it, and the sidebar of a line lists only those.
- A switch in the header changes the line and keeps the page; when the page is not in that line,
  it opens the line's start page and says so.
- Search: Pagefind indexes every line with the line as a filter (`data-pagefind-filter`), and a
  search runs in the line of the page.
- Starlight's versions plugin (`starlight-versions`) is not used: it copies the pages of each
  version into a folder of their own, the copy this design avoids. The routes are made by our own
  pages (`getStaticPaths` over the pages times the lines, rendered with `StarlightPage`).
- The comparison cards carry `minVer` / `maxVer` too, so a card that changes with a line stays one
  card.
- Old lines stay built and reachable; an `old` line shows a banner with a link to the same page in
  the `current` line.

- Built 2026-11-20 (Claude; the user said to go on): `src/data/versions.ts` (the lines and
  `lineTool`), `minVer` / `maxVer` in the frontmatter of every page (only lines of `versions.ts`;
  the build stops on another or on `minVer` above `maxVer`), `<Since>` and `<Until>`
  (`src/components/`), and `minVer` / `maxVer` on the cards, which the card lists filter by. Left
  for the second line, on purpose: the routes per line, the switch in the header, the Pagefind
  filter, the sidebar per line and the banner of an `old` line. With one line (`leyyo 2`) the
  routes would only copy every page under `/v2/`, two addresses with the same text for search
  engines and nothing a reader gains; they are built when leyyo 3 gets the status `next`.

## The stereotypes menu

Proposed by Claude on 2026-11-19, written down 2026-11-20 (the user: "many pages are fine"; the
details below decided by Claude, the user may revise). A menu of the docs site that lists what the
platform defines, by stereotype, down to one page per object. Nothing of it is built yet.

### Pages

1. `/stereotypes/`: one box per stereotype (the tables of "Stereotypes and cards" above, grouped by
   the package that defines it): what it is (its description in `StereotypeMap`), how it is
   defined (one line of code), how many objects it has, its counterpart in NestJS (`check` → a
   guard, `enricher` → a middleware, `host` → a controller or a gateway, `pipe` → a pipe, `asl` →
   nestjs-cls), and the comparison cards that show it.
2. `/stereotypes/<kind>/`: every object of that stereotype, with a filter by package, sub-kind
   (`provider:http-server`) and namespace, and a search. All objects of a kind are on one static
   page (the biggest kind, `error`, has 322 today); the filter is a small script and keeps its
   state in the address (`?package=@leyyo/entity&ns=leyyo.entity`), so a filtered list can be
   linked. No paging: a few hundred rows need none.
3. `/o-<fqn>/`: one object, the lasting link of the catalog (`/o-leyyo.core.RecordNotFoundError/`,
   `/v3/o-...` in another line; flat addresses with a prefix of the kind, the user 2026-11-24: `e-` key, `p-` package, `o-` object, `n-` namespace, `c-` environment key; each with its Markdown twin `/o-<fqn>.md`): its FQN, namespace, package and source file (a link to GitHub at
   the line), its fields or options (for a config: the environment keys), its HTTP status and
   params (for an error), the use case (a link to the section of its repository's
   `docs/use-cases.md`), a sample, where the samples and the playbook use it, and its counterpart in
   NestJS when it has one.
4. `/n-<namespace>/`: the index of a namespace, like an `index.html` of its folder (the user, 2026-11-24): the objects of a namespace and the namespaces below it (the `namespace`
   stereotype above), so `leyyo.entity` lists what leyyo/entity-mono defines.
5. `/c-<ENV_KEY>/`: one environment key of a config section (the user, 2026-11-24), named as the
   application sees it (`/c-CACHE_REDIS_URL/`, its twin `/c-CACHE_REDIS_URL.md`), the address a
   developer error about a missing or wrong key prints: its type, default, whether it is required or
   secret, its path in the config files when it has one (`@ConfigKey`), its section (a link to the
   `o-` page of the section's FQN), its package and the other keys of the section. A section of a
   connection that can be named reads `<PREFIX>_<NAME>_*` for a name other than `main`; the page is
   the one of the main key, titled with the pattern too (`CACHE_REDIS_URL`, `CACHE_REDIS_{NAME}_URL`),
   with a "Forked variables" part below: the named form and the keys of the `forkConfig` copies
   the packages make. No braces in the address. 1708 keys of 227 sections today. Settings have no
   environment keys: a settings field is shown on the `o-` page of its section, with an anchor
   (`#graceDays`); the letter `s-` stays free for them if they ever need pages of their own.

### Data

- Generated, never kept by hand: the build of every package writes `dist/leyyo.manifest.json`
  (`entries`: `kind`, `name`, `fqn`, `file`, `line`, `isExported`, and per kind `status`,
  `message`, `params`, `area`, ...; `usages`). On 2026-11-20: 291 manifests, 1171 entries, 1120
  exported, 845 with an FQN. Only exported entries get a page: about 1100 pages per line, far below
  the file limit of a Worker's static assets.
- The site can't read the local repositories or Verdaccio when Cloudflare builds it, so the
  catalog is a data file committed to leyyo/site: `src/data/catalog/<line>.json`, one per line of
  the platform (see "Versions of the docs"), made by a command of the site,
  `commands/catalog.cjs`, from the manifests of the published packages of that line (from npm once
  the packages are there; from the local `dist/` folders until then). A new release runs it again;
  the diff of the file shows what a release added or removed.
- Written by hand, per stereotype, not per object: `src/data/stereotypes.ts` (the NestJS
  counterpart, a sample, the use case). Per object only for the ones worth it (`@Timeout`,
  `HttpList`, `RecordNotFoundError`): a page `src/content/docs/o-<fqn>.mdx` whose text is shown
  above the generated part.
- The lines of an object come from the catalogs: an FQN that is in the catalog of leyyo 2 and not
  in leyyo 3 gets `maxVer: '2'` without anyone writing it.

### Missing in the manifest (to build first)

- The first sentence of the JSDoc of an entry (`doc`), so a page says what the object does; the
  manifest has none today.
- The kinds the manifest doesn't record yet (`service` 4, `entity` 2, `type` 1 against what the
  packages define: services and entities registered without a decorator the manifest reads).
- Both in leyyo/cli-mono (`@leyyo/build`, `leyyo-build manifest`).

## The landing page

Drawn with the user on 2026-11-18, in this order:

1. The bar: the logo, Docs, Guides, "vs NestJS", search.
2. The hero: the motto on two lines, one sentence ("The same service as in NestJS, with less to
   write, less to remember, and nothing left to chance in production."), "Get started" and "Side by
   side with NestJS".
3. **Who are you?** (the user, 2026-11-19; it replaced "What matters" on the landing page). Four
   answers, each with a sentence, its next steps (only pages that exist) and the cards of its tags
   (any of them); the choice goes into the address (`leyyo.dev/?for=serverless`). An answer whose
   tags have no card on the page is not shown. The data is `src/data/personas.ts` of leyyo/site.

   | Answer                                  | Tags                                                         |
   | --------------------------------------- | ------------------------------------------------------------ |
   | I'm learning the system                 | `short-code`, `modernity`                                    |
   | I build large or enterprise projects    | `security`, `observability`, `standardization`, `operations` |
   | I'm after something small or serverless | `portability`, `cold-start`                                  |
   | I want to write my own leyyo packages   | `modernity`                                                  |

   A tag of a card on the landing page opens the comparison page on that tag.

   **What matters most to you?** moved to "Side by side with NestJS" (`/vs-nestjs/`) on
   2026-11-19; there it works as written below. One question, seven answers, each an everyday phrase for a tag:

   | Answer                 | Under it                       | Tag               |
   | ---------------------- | ------------------------------ | ----------------- |
   | Less code              | Ship the same with fewer lines | `short-code`      |
   | Safe by default        | Nothing leaks by accident      | `security`        |
   | See production         | Logs, traces and ids that join | `observability`   |
   | Run anywhere           | Express, Fastify, Lambda…      | `portability`     |
   | Lean start             | Load only what's used          | `cold-start`      |
   | One way for every team | Same shapes in every service   | `standardization` |
   | Modern TypeScript      | Standard decorators, no flags  | `modernity`       |

   A click shows only the cards of that tag, with a line "Safe by default: 2 examples" and "Show
   all"; a second click on the same answer shows all again. The tags on a card are buttons too
   and do the same. The choice goes into the address (`leyyo.dev/#security`), so a link opens the
   page on that tag; without a choice every card shows.

4. The cards, the strongest first: personal data (15), metrics and traces (22; it replaced one
   correlation id (19) on 2026-11-20, after Nest 12's dispatch hooks), relations (44,
   added 2026-11-20: the only `standardization` card, for the "enterprise" answer), serverless
   (17), types stay types (5). A full API from one entity (cards 3 and 4 together) and output is a
   whitelist (1) come back after their recheck against NestJS 12.5. Every tag needs at least two
   cards on the page; `standardization`, `modernity`, `portability` and `cold-start` have one or
   two today, so the full comparison fills them when a tag is chosen. The order is the order of
   `src/data/cards.ts`, the same on `/vs-nestjs/`.
5. A band: "See all 39 side by side" and "Full comparison".
6. The line: NestJS is a project of its own authors; leyyo is not affiliated with it.

The cards are data (title, situation, tags, the boxes, the result lines) in one file of the site,
read by both the landing page and the full comparison; the filter is a small script on a static
page.

## How the comparisons are written

The user wants the examples to hit NestJS hard. They do it by being exact:

- Every claim can be checked. The NestJS side is the way the Nest docs write it, never a weak
  version; one wrong example costs the whole page.
- The leyyo side is the best current form: `@Infer`, interfaces, handler signatures; never the
  long `@Field('...')` form when a shorter one works.
- Same yardstick on both sides: the same fields, the same features (a shutdown hook on both, no
  relation on either while `@Relation` takes a class only).
- No mockery and no "Nest is bad"; the headline says what leyyo does ("Same service. Less to
  remember."). Nest's name, never its logo, and a line at the bottom: leyyo is not affiliated
  with NestJS.
- Where Nest needs a community package (nestjs-i18n, nestjs-paginate, nestjs-cls, nestia, typia),
  the card says so, and the full comparison names the package.
- What a card shows that is not built yet is marked as such, or the card waits.
- Every card states the NestJS release its NestJS side was checked against (`nestVersion` of the
  site's `src/data/cards.ts`, shown as "checked against NestJS 12.5"); a card is rechecked when a
  new minor release of NestJS comes out (the user, 2026-11-19).
- A card with a "Recheck against NestJS 12.5" note stays off the site until it is rewritten and
  rechecked; only cards checked against 12.5 carry the label (the user, 2026-11-19).
- No claim without a backing: no speed or cold-start numbers, and no "faster" in a title or a
  result line, before the benchmark of todo [78] has measured it (the user, 2026-11-19).

Each card: a title, one sentence of situation, NestJS and leyyo side by side (source boxes as long
as their code, rows aligned), and one line of result under each side.
Every file is a box of its own with its name above it (`order.service.ts`, `assets/i18n/tr.json`):
code and data never share a box, data files (JSON, YAML) get a box color of their own, and the
files of the same role sit on the same row on both sides. The tags stand under the title.

## Tags

Every card carries one to three tags, so the page can be filtered and each card says what it
proves. The tags (the user named the first six, `portability` and `observability`, 2026-11-18; `security`, `type-safety`, `guidance` and `operations` proposed by Claude):

| Tag               | The card shows                                                            |
| ----------------- | ------------------------------------------------------------------------- |
| `cold-start`      | less loaded or built at start; serverless functions start faster          |
| `performance`     | less work per call or per process                                         |
| `short-code`      | fewer lines or places for the same result                                 |
| `modernity`       | the language's standards (TC39 decorators, ESM), no legacy compiler flags |
| `readability`     | the code says what it does, with less ceremony                            |
| `standardization` | one shape for every service and team                                      |
| `security`        | safe by default: nothing leaks or passes unchecked                        |
| `type-safety`     | a mistake fails at compile time, not at start or in production            |
| `guidance`        | the framework says where the mistake is and how to fix it                 |
| `operations`      | running in production: limits, warnings, shutdown, logs                   |
| `portability`     | the same code on another framework, platform or cloud                     |
| `observability`   | logs, metrics and traces that join without code                           |
| `reliability`     | nothing is lost or done twice when a pod or a dependency fails (proposed) |

## Stereotypes and cards

Asked by the user on 2026-11-20 ("start from the stereotypes, so we see where we are missing"):
every stereotype the code defines (`StereotypeMap` of `@leyyo/core`, extended by the packages
with `stereotypes.define`), grouped by the package that defines it, with the cards that show it.
**Bold** cards are on the site (updated 2026-11-20, after the check against NestJS 12.5); the rest wait or are off the site; dropped cards are left out. The card checks go on in the order
of the gaps below.

### leyyo/core

| Stereotype    | What it is (its description in the code)                | Cards                            | Gap                                            |
| ------------- | ------------------------------------------------------- | -------------------------------- | ---------------------------------------------- |
| `service`     | A class the container creates                           | **8**, **9**, 10, **51**, **52** |                                                |
| `host`        | A class that holds endpoints of one context             | **17**                           |                                                |
| `provider`    | A provider of an area; the area is its sub-kind         | **17**, **35**                   |                                                |
| `dto`         | A class whose fields carry types and rules              | 2, **3**                         |                                                |
| `type`        | A type usable in type expressions by its FQN            | 2, **5**                         |                                                |
| `enum`        | An enum with an FQN                                     | **5**                            | texts of an enum's values                      |
| `literal`     | A list of allowed values with an FQN                    | none                             | **no card**: literals over enums, their texts  |
| `config`      | A config section read from the environment and files    | **13**, **26**                   |                                                |
| `settings`    | Tuning values with defaults in code, never from the env | none                             | **no card**: changed while running from a file |
| `error`       | An error class                                          | 12, **14**, 23, **45**           |                                                |
| `decorator`   | A decorator definition                                  | **41**                           |                                                |
| `validator`   | A validator of DTO fields                               | **40**, **57**, **59**, **60**   | none (the catalog `/stereotypes/validator/`)   |
| `pipe`        | A pipe of DTO fields                                    | **15**                           | 58 dropped; a reference page                   |
| `enricher`    | Middleware that writes into the call context            | **20**, **21**                   |                                                |
| `check`       | Middleware that answers yes or no                       | none                             | **no card**                                    |
| `interceptor` | Middleware that wraps the handler                       | **7**                            |                                                |
| `rule`        | A class rule that builds a base class                   | **40**                           |                                                |
| `asl`         | A set of call context fields                            | **19**, **20**, **21**, **56**   |                                                |
| `unit`        | A unit of the catalog, loaded on demand                 | 10                               | none on the site                               |
| `overrider`   | A class that replaces another one                       | **42**                           |                                                |

### Transports and their contract

| Package              | Stereotypes                                 | Cards                                | Gap                         |
| -------------------- | ------------------------------------------- | ------------------------------------ | --------------------------- |
| leyyo/common-http    | `contract`                                  | **3**, **34**, **46**                |                             |
| leyyo/server         | `controller`                                | **3**, **7**, 24, 31, **53**, **55** |                             |
| leyyo/http-mono      | `remote`                                    | **44**, **45**, **46**               |                             |
| leyyo/graphql-mono   | `resolver`                                  | none                                 | **no card**                 |
| leyyo/grpc-mono      | `grpc-controller`                           | none                                 | **no card**                 |
| leyyo/websocket-mono | `ws-controller`                             | none                                 | **no card**                 |
| leyyo/broker-mono    | `broker`, `producer`, `listener`            | **19**, **33**                       | event versions dropped (48) |
| leyyo/pubsub-mono    | `pubsub`, `publisher`, `subscriber`         | none                                 | **no card**                 |
| leyyo/mqtt-mono      | `mqtt`, `mqtt-publisher`, `mqtt-subscriber` | none                                 | **no card**                 |
| leyyo/queue-mono     | `queue`, `dispatcher`, `worker`             | none                                 | **no card**                 |
| leyyo/scheduler-mono | `scheduler`                                 | **54**                               |                             |
| leyyo/cqrs-mono      | `command-handler`, `query-handler`          | none                                 | **no card**                 |

### Data and security

| Package               | Stereotypes                    | Cards                                 | Gap         |
| --------------------- | ------------------------------ | ------------------------------------- | ----------- |
| leyyo/entity-mono     | `entity` (a sub-kind of `dto`) | **5**, **27**, **28**, **30**, **44** |             |
| leyyo/entity-mono     | `repository`                   | **27**, **28**, **44**                |             |
| leyyo/timeseries-mono | `timeseries`                   | none                                  | **no card** |
| leyyo/security-mono   | `policy`, `access`             | **30**                                |             |

Cards that show no stereotype but a feature of the platform: 22 (metrics and traces), 25 (texts
from the hub), 32 (readiness), 35 (local servers), 36 (cookies and keys), 38 (test data), 39 (a
migration tool).

Words with more than one meaning (namespace, package, scope, module, provider, area, context,
mode, rule, ...) are in `docs/glossary.md`; it goes into the docs of the site later.

### The `namespace` stereotype (the user, 2026-11-20)

A virtual stereotype: the FQN without its last segment (`velo.orders` for
`velo.orders.OrderLine`). Namespaces nest (`velo` holds `velo.orders`, which holds the
object `velo.orders.OrderLine`), like Java packages or C# namespaces, and objects are classified
under their namespace. It is not TypeScript's `namespace` keyword; nothing of it is in the code.
The name was the user's choice over "package", which collides with the npm package.

- In code today: `defineNamespace('velo.orders')` in `src/leyyo/namespace.ts` is the project's root, and
  `FQN.sub('returns')` a narrower namespace (`velo.orders.returns`); `@Fqn(FQN)` adds the class
  name. These only build names: the registry keeps no list of namespaces and has no query by
  prefix.
- todo [59] (the object catalog) gets the namespace level: the list of namespaces and queries by
  prefix.
- todo [60] (namespaces in portal, `docs/products.md`): an account owns a root namespace
  (`velo`, like Maven's `groupId`) and may delegate one below it; the root is the top
  namespace. One concept: [60] is who owns a root, the stereotype is every prefix that classifies.
- Not built yet.

## The cards

Order on the page: 1 to 4 large, 5 and 6 as small cards, the rest in the full comparison or
further down.

### 1. Output is a whitelist (dropped 2026-11-20)

Dropped after the recheck against NestJS 12.5.1 (run 2026-11-20): with
`StandardSchemaSerializerInterceptor` and a zod or Valibot schema in `@SerializeOptions`,
undeclared fields are stripped, so a new column doesn't leak (checked: `{ id, email }` only). Only
the class-transformer path leaks (`@Exclude` is a list of what to hide), and so does an ArkType
schema by default (`type({...})` keeps undeclared keys unless `'+': 'delete'`). On both sides a
route without a declared output sends everything. The full comparison keeps these points; "the
type is the whitelist" is card 37's point.

### 2. Generics that survive runtime

Tags: `short-code`.

Checked against NestJS 12.5.1 (2026-11-20). Todo [127] is built in common-mono (`routesOf` of
`@leyyo/common-http` reads the signature from `types.json`, `typeRecords.signatureOf` of
`@leyyo/core`); on the site (`generics-runtime`) since 2026-11-21: common-mono is published (`@leyyo/core` 2.0.49,
`@leyyo/common-http` 2.0.46) and
doc-mono, http-mono and server-mono took them (their published ranges cover them).

Every list answers a page of orders. Check the items, document them.

```ts
// NestJS 12 + zod + @nestjs/swagger: order.controller.ts
const orderSchema = z.object({ id: z.string(), model: z.string(), quantity: z.int() });
const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.int() });
const OrderPage = pageOf(orderSchema);

@Controller('orders')
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class OrderController {
  @Get()
  @SerializeOptions({ schema: OrderPage }) // checks and strips the items
  @ApiOkResponse({ standardSchema: OrderPage }) // documents them
  list(): Promise<z.infer<typeof OrderPage>> { ... }
}
```

```ts
// leyyo: order.controller.ts
export interface OrderDto {
  id: string;
  model: string;
  quantity: Integer;
}

export interface Page<T> {
  items: T[];
  total: Integer;
}

@Controller()
@Fqn(FQN.of('OrderController'))
export class OrderController {
  @Get('/orders')
  list(): Promise<Page<OrderDto>> { ... }
}
```

```json
// assets/leyyo/types.json, written by leyyo extract
"handlers": {
  "velo.orders.OrderController.list": { "output": "velo.orders.Page<velo.orders.OrderDto>" }
}
```

Result, NestJS: a schema per shape, written as a value, and two decorators per route: one checks
the items, one documents them.
Result, leyyo: the return type is the contract: the answer is checked and stripped, documented in
OpenAPI and cast by the remote.

Checked by running (2026-11-20): Nest strips an undeclared field and answers 500 for a bad item
(`Serialization failed: Too small ...`). leyyo, from common-mono's source: `leyyo extract` records
`Page` with `params: ["T"]` and the handler as above; the answer drops an undeclared field, a
`quantity` of `-2.5` fails with `leyyo.core.handler.invalid-output`
(`$.items[0].quantity: expected leyyo.core.Integer, got number`); doc-mono writes
`velo.orders.Page_velo.orders.OrderDto` with `items` as `$ref` of `OrderDto`; the remote's cast
turns `"2"` into `2`. Tests: http `contract.test.ts` http-t102, core `handler.test.ts` common-t654.

Fair notes: the class path of Nest (class-validator, `@ApiExtraModels` + `getSchemaPath` + `allOf`)
documents a generic page but checks no items. nestia (community, typia's compiler transform) reads
the return type too: `@TypedRoute.Get()` checks and serializes `Page<OrderDto>` and its generator
documents it. `leyyo extract` reads the types once, at build time, into `types.json`; a controller
without an FQN gets no record (no warning yet: cli-mono todo [29]). Three texts found on the way were fixed the same day: a dropped answer field is
logged as "undeclared output fields", `invalid-output` names the return type of a route without
`@Output`, and OpenAPI describes a 200 answer as "OK" (core `handler.test.ts` common-t631, common-t655,
doc-mono openapi doc-t95).

### 3. A full API from one entity (cards 3 and 4 merged, 2026-11-20)

Tags: `short-code`, `standardization`, `portability` (`security` dropped: both sides whitelist the
fields, and nestjs-paginate whitelists the operators per column).

Checked against NestJS 12.5.1 with nestjs-paginate 16 and TypeORM 1.1 (run 2026-11-20) and on
the site (`entity-api`). Nest has no CRUD layer: its best form is nestjs-paginate for the list and
`nest g resource` for the rest (@dataui/crud was last released in 2024). On the Nest side
`?limit=500` gives 100; an unlisted filter is ignored silently unless `throwOnInvalidFilter`
(then 400 `Column 'note' is not filterable`); the answer is `{ data, meta, links }`, by page. Not
built yet on the leyyo side: the operators of a filter are not checked against the field's type
(`gt` on a text field passes; entity-mono `filter-check.ts`), so the card claims no such check.

```http
POST /orders/filter?limit=20&offset=0
{ "where":   [{ "name": "status", "op": "in", "values": ["paid", "shipped"] }],
  "orderBy": [{ "name": "total", "direction": "desc" }] }
```

The code of both sides is the card `entity-api` of leyyo/site `src/data/cards.ts`. On the leyyo
side `?limit=500` is corrected to 100 (`pagination.limit` says so), a filter by a field without
`@Filterable` is a 422 `FilterFieldError` ("velo.orders.Order cannot filter by note"), an unknown
operator a 422 `InvalidFilterError`; the answer is `{ items, pagination }`, and the same entity runs
on PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB. The entity uses `@Field`
on every field: `@Infer` on an entity is not built (`leyyo.entity.http.missing-field-type`).

### 5. Types stay types

Tags: `modernity`, `cold-start`.

The same `Order`: what you write, and what Node.js runs. Both sides compiled with TypeScript 6.0.3
on 2026-11-18 (NestJS with `experimentalDecorators` and `emitDecoratorMetadata`, typeorm and
class-validator as type stubs; leyyo with standard decorators). Helper functions (`__decorate`,
`__esDecorate`, ...) are left out on both sides; the TC39 helpers are the longer ones, so the card
compares imports, not lengths.

```ts
// NestJS: order.entity.ts
import { Column, Entity } from 'typeorm';
import { IsEnum, IsInt } from 'class-validator';
import { OrderStatus } from './order-status.enum.js';

@Entity()
export class Order {
  @Column({ type: 'enum', enum: OrderStatus })
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @Column()
  @IsInt()
  total!: number;
}
```

```js
// NestJS: order.entity.js after tsc
import { Column, Entity } from 'typeorm';
import { IsEnum, IsInt } from 'class-validator';
import { OrderStatus } from './order-status.enum.js';
let Order = class Order {
  status;
  total;
};
__decorate([
  Column({ type: 'enum', enum: OrderStatus }),
  IsEnum(OrderStatus),
  __metadata("design:type", String)
], Order.prototype, "status", void 0);
...
```

```ts
// leyyo: order.ts
import { Infer } from '@leyyo/core';
import { Entity, Filterable, Sortable } from '@leyyo/entity';
import type { Integer } from '@leyyo/rule-types';
import type { OrderStatus } from './order-status.js';

@Entity('velo.orders.Order')
@Infer()
export class Order {
  @Filterable()
  status!: OrderStatus;

  @Filterable()
  @Sortable()
  total!: Integer;
}
```

```js
// leyyo: order.js after tsc
import { Infer } from '@leyyo/core';
import { Entity, Filterable, Sortable } from '@leyyo/entity';
// Integer, OrderStatus: erased
let Order = (() => {
  ...
  _status_decorators = [Filterable()];
  _total_decorators = [Filterable(), Sortable()];
  ...
})();
export { Order };
```

Result lines: NestJS, "your enum file loads with the entity: the decorators need its values; a
class-typed field writes `__metadata("design:type", Customer)` and loads `Customer` first";
leyyo, "only framework packages remain; the types are found by name in `types.json`".

With a relation the NestJS output keeps `import { Customer }` and `__metadata("design:type",
Customer)` (compiled too); the card leaves relations out on both sides until `@Relation` takes an
FQN.

#### 5b. The entity as an interface (proposal, not built)

Tags: `modernity`, `readability`, `cold-start`.

The user asked for this form; it needs the entity markers as tags and is not possible today. The
compiled file is empty:

```ts
// leyyo: order.ts
import type { leyyo, Integer } from '@leyyo/rule-types';
import type { OrderStatus } from './order-status.js';

export interface Order extends leyyo.Entity<'velo.orders.Order'> {
  status: OrderStatus & leyyo.Filterable;
  total: Integer & leyyo.Filterable & leyyo.Sortable;
}
```

```js
// leyyo: order.js after tsc
export {};
```

What it needs: tags for every entity marker (`leyyo.Entity<fqn>`, `leyyo.Filterable`,
`leyyo.Sortable`, relations as `leyyo.Ref<'fqn'>`, ...), `leyyo extract` reading them,
`EntityApi<Order>('velo.orders.Order')` and the repository taken by FQN, records as plain
objects. Options that need a runtime value do not fit a tag and need a `defineShape`-like way or a
class.

### 6. One rule, written once (dropped 2026-11-20)

Dropped after the recheck against NestJS 12.5.1 (run 2026-11-20): with zod on `@Body({ schema })` a
rule is written once (`z.string().max(200)`), and `@nestjs/swagger` 12 takes `maxLength`,
`minimum` and `maximum` from the same schema (checked). The class path still writes three
decorators per rule; the full comparison says so. What is left, the rule on the TypeScript type
shared with the front end rather than in a schema value, is card 37. One trap remains on the Nest
side: `@Body({ schema })` checks nothing unless `StandardSchemaValidationPipe` is registered
(`POST { age: 17 }` against `z.int().min(18)` answered 201); a candidate below.

### 7. Time limits built in

Tags: `operations`, `short-code`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`time-limits`).

A report may run for 3 seconds at most.

```ts
// NestJS: timeout.interceptor.ts
export const Timeout = Reflector.createDecorator<number>();

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  constructor(private reflector: Reflector) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const ms = this.reflector.get(Timeout, context.getHandler()) ?? 5000;
    return next.handle().pipe(
      timeout(ms),
      catchError((e) =>
        throwError(() => (e instanceof TimeoutError ? new RequestTimeoutException() : e)),
      ),
    );
  }
}

// report.controller.ts
@Controller('reports')
@UseInterceptors(TimeoutInterceptor)
export class ReportController {
  @Get()
  @Timeout(3000)
  report() { ... }
}
// Answers 408 Request Timeout (checked on 12.5.1), the status of the docs' example.
```

```ts
// leyyo: report.controller.ts
@Controller({ path: '/reports' })
export class ReportController {
  @Get()
  @Timeout(3_000)
  report() { ... }
}
// Answers 504 (HandlerTimeoutError). On both sides the work itself runs on: a promise can't be
// cancelled.
```

`@Duration` (warn and error limits per call) has no Nest counterpart; it can be a card of its own.

### 8. Bring your own instance

Tags: `type-safety`, `short-code`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`own-instance`).

A `knex` pool and an AWS `S3Client`, injected as they are, closed at shutdown.

```ts
// NestJS: database.module.ts
export const KNEX = 'KNEX_CONNECTION';

@Global()
@Module({
  providers: [
    {
      provide: KNEX,
      useFactory: (c: ConfigService) => knex({ client: 'pg', connection: c.get('DB_URL') }),
      inject: [ConfigService],
    },
    { provide: S3Client, useFactory: () => new S3Client({ region: 'eu-central-1' }) },
  ],
  exports: [KNEX, S3Client],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(KNEX) private db: Knex) {}
  onModuleDestroy() {
    return this.db.destroy();
  }
}

// app.module.ts
@Module({ imports: [DatabaseModule, OrdersModule] })
export class AppModule {}

// order.repo.ts
@Injectable()
export class OrderRepo {
  constructor(
    @Inject(KNEX) private db: Knex,
    private s3: S3Client,
  ) {}
}
// The token carries no type: @Inject(KNEX) private db: Redis compiles. Without @Global, every
// module that needs it imports DatabaseModule.
```

```ts
// leyyo: db.ts
export const KNEX = token<Knex>('velo.orders.Knex');

container.provide(KNEX, {
  useFactory: () => knex({ client: 'pg', connection: config.get(DbConfig).url }),
});
container.provide(S3Client, { useValue: new S3Client({ region: 'eu-central-1' }) });

@Injectable()
class KnexPool {
  @Inject(KNEX)
  accessor db!: Knex;
  @OnShutdown()
  close() {
    return this.db.destroy();
  }
}

// order.repo.ts
@Injectable()
export class OrderRepo {
  @Inject(KNEX)
  accessor db!: Knex;
  @Inject(S3Client)
  accessor s3!: S3Client;
}
// The token is typed and named by its FQN: @Inject(KNEX) accessor db!: Redis does not compile,
// and a string key is refused. No module, no exports, no imports to keep in sync.
```

The container does not dispose provided values at shutdown (only async values that came too
late), so the leyyo side has its `@OnShutdown` class like Nest has `onModuleDestroy`. `DbConfig` is
a `@Config` class (prefix `DB`), the counterpart of `ConfigService`; a `@Config` class is no DI key,
so the factory reads it with `config.get`. In a real service knex runs on a SQL connection of
leyyo/sql-mono instead; this card is about any outside instance. When `@Inject()` without a key is
built (`leyyo fill`), `@Inject(S3Client)` becomes `@Inject()`.

### 9. No modules to wire

Tags: `short-code`, `readability`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`no-modules`).

Orders and payments need each other.

```ts
// NestJS: orders.module.ts
@Module({
  imports: [forwardRef(() => PaymentsModule)],
  providers: [OrderService],
  exports: [OrderService],
})
export class OrdersModule {}

// payments.module.ts
@Module({
  imports: [forwardRef(() => OrdersModule)],
  providers: [PaymentService],
  exports: [PaymentService],
})
export class PaymentsModule {}

// order.service.ts
@Injectable()
export class OrderService {
  constructor(@Inject(forwardRef(() => PaymentService)) private payments: PaymentService) {}
}
// payment.service.ts: the same forwardRef the other way. Forget an exports entry and the start
// fails. In an ESM project both constructors also need a wrapper type
// (private payments: WrapperType<PaymentService>), or the import fails with
// "ReferenceError: Cannot access 'OrderService' before initialization" (checked on 12.5.1).
```

```ts
// leyyo: order.service.ts
@Injectable()
export class OrderService {
  @Inject(PaymentService)
  accessor payments!: PaymentService;
}

// payment.service.ts
@Injectable()
export class PaymentService {
  @Inject(lazyRef(() => OrderService))
  accessor orders!: OrderService;
}
// Every @Injectable is reachable. Accessors resolve on first read, so the cycle works; one
// lazyRef on one side, because the two files import each other.
```

When `@Inject()` without a key is built (`leyyo fill`), the card shows it; until then it writes the
key, and `lazyRef` on one side of an import cycle (without it the import fails with the same
`ReferenceError` as Nest's, checked 2026-11-20).

### 10. Real lazy loading

Tags: `cold-start`, `performance`.

Checked against NestJS 12.5.1 (2026-11-20); off the site for now: its only site tag, `cold-start`,
is weak (both sides load lazily; the difference is the hooks and the lookup by name, not a smaller
start). Stays off the site: its only site tag is a weak `cold-start` claim, and no speed claims are made before todo [78] (decided by Claude, 2026-11-20, user may revise).

Reports load only when the first report is asked for, and close what they opened at shutdown.

```ts
// NestJS: LazyModuleLoader
@Injectable()
export class ReportFacade {
  constructor(private lazy: LazyModuleLoader) {}

  async build() {
    const { ReportsModule } = await import('./reports.module.js');
    const ref = await this.lazy.load(() => ReportsModule);
    const { ReportService } = await import('./report.service.js');
    return ref.get(ReportService).build();
  }
}
// No lifecycle hook of a lazy module runs: not onModuleInit, not onModuleDestroy at app.close()
// (checked on 12.5.1, as the Nest docs say).
```

```ts
// leyyo: reports.unit.ts
export const reportsUnit = defineUnit('velo.orders.ReportsUnit', {
  entries: {
    'velo.orders.ReportService': () => import('./report.service.js'),
  },
});

// report.facade.ts
import type { ReportService } from './report.service.js';

const reports = lazyEntry<ReportService>('velo.orders.ReportService');

return (await reports.get()).build();
// The unit's hooks run: @OnBootstrap and @OnReady when it loads, @OnShutdown at stop.
// A typo in the FQN fails the start, not the first report.
```

Both sides drop a failed load and let a later one try again (Nest since 12.5: `removeModules` in
its `LazyModuleLoader`, checked). Neither mounts the routes of lazily loaded code (Nest answers 404;
leyyo's server mounts its controllers once, at ready). `ReportService` carries
`@Fqn('velo.orders.ReportService')`.

### 11. Cycles that just work (dropped 2026-11-20)

Tags: `guidance`, `readability`.

Dropped: no same-yardstick difference in the error texts is left. On NestJS 12.5.1 an ESM project
with a cycle between two files fails at load with
`ReferenceError: Cannot access 'OrderService' before initialization`, with or without
`forwardRef`; in CommonJS Nest names the cycle itself ("A circular dependency between modules. Use
forwardRef() to avoid it."). leyyo hits the same `ReferenceError` for an import cycle without
`lazyRef`, with no guide. Its guided cycle error appears only for `inject()` field cycles. The real
difference, fewer `forwardRef`s, is card 9.

The leyyo text, as it is (`leyyo.core.di.cycle` of `workspaces/core/src/di/container.ts`):

```text
DeveloperError [leyyo.core.di.cycle, developer]: Dependency cycle: A → B → A; break it with a lazy @Inject accessor
    where: …
    hint:  Each class needs the other to be created first, so neither can be; a lazy accessor reads its dependency on first use, after both exist.
    fix:   In one of the classes (B), take the other as a lazy accessor instead of a constructor-time value:
           @Inject(A) accessor other!: A;
           or move what both use into a third class.
```

### 12. Errors that tell you the fix

Tags: `standardization` (`guidance` of the table above would fit better; it is not a site tag).

Checked against NestJS 12.5.1 (2026-11-20). Todo [132] is built in common-mono (`container.lock()`
checks the `@Inject` accessor keys); the card goes on the site (`errors-with-fix`) once
common-mono is published (it was, as `@leyyo/core` 2.0.49, on 2026-11-20; on the site
(`errors-with-fix`), the user's choice: keep it). Before 2.0.49 a missing accessor key showed up
at its first read. The gap to Nest in this example is narrow: Nest 12.5 also fails the start,
names the cause and links its docs; the card rests on the same shape for every developer error.

A service nobody provided: what the start prints.

```ts
// NestJS: order.service.ts
@Injectable()
export class OrderService {
  constructor(
    private payments: PaymentService,
    private stock: StockService,
  ) {}
}

// orders.module.ts: StockService is not in providers
@Module({ providers: [PaymentService, OrderService] })
export class OrdersModule {}
```

```text
NestJS 12.5.1, npm start:
ERROR [ExceptionHandler] UnknownDependenciesException [Error]: Nest can't resolve dependencies of the OrderService (PaymentService, ?). Please make sure that the argument StockService at index [1] is available in the OrdersModule module.

Potential solutions:
- Is OrdersModule a valid NestJS module?
- If StockService is a provider, is it part of the current OrdersModule?
- If StockService is exported from a separate @Module, is that module imported within OrdersModule?
  @Module({
    imports: [ /* the Module containing StockService */ ]
  })

For more common dependency resolution issues, see: https://docs.nestjs.com/faq/common-errors
    at Injector.lookupComponentInParentModules (.../@nestjs/core/injector/injector.js:471:19)
```

```ts
// leyyo: order.service.ts; StockService is not @Injectable
@Injectable()
export class OrderService {
  @Inject(PaymentService)
  accessor payments!: PaymentService;
  @Inject(StockService)
  accessor stock!: StockService;
}
```

```text
leyyo, npm start (IS_LOCAL=true):
ERROR  leyyo.core.Lifecycle  application start failed  durationMs=41
  DeveloperError [leyyo.core.di.no-provider, developer]: No provider for StockService, required by the @Inject accessor OrderService.stock
    where: src/main.ts:5
    hint:  An @Inject accessor reads its key on first use; the start checks that every accessor reached from the created instances, the controllers and the policies has a provider, so a missing one fails the start instead of a call.
    fix:   Mark the class @Injectable(), or provide the key before start:
           container.provide(StockService, { useValue: ... })  // or useClass / useFactory
           Check that the module defining it is imported, or remove the accessor stock from OrderService.
    at Container._checkAccessors (.../@leyyo/core/src/di/container.ts:722:17)
```

Result, NestJS: the start fails; it names the constructor argument by its index and the module,
with likely causes and a link.
Result, leyyo: the start fails; it names the accessor, a stable key and the call that fixes it.

Both outputs copied from runs on 2026-11-20 (frames shortened to one, paths with `...`). `where`
is the application's `lifecycle.start()` line (`src/main.ts:5`), not the accessor's file: the
check runs inside the start; the accessor is named in the message. Since 12.5 Nest lists likely
causes for its DI, module and enhancer errors and fails the start for a guard, interceptor or
pipe that cannot run. leyyo gives every developer error the same shape: a stable key, `where`,
`why` and a `fix` with the class names; about 1,350 throw sites carry the key (1,300
`DeveloperError` and 53 `setupError`, counted 2026-11-20), a why and a fix are the rule. The check
covers the `@Inject` accessors reached from the created instances, the controllers and the
policies; a key read with `container.get()` during a call is still found at that read. Not built:
a `where` pointing at the accessor's declaration.

### 13. Warnings you can silence, one at a time

Tags: `guidance`, `operations`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`warnings`) with the site tag `operations` (decided by Claude, 2026-11-20, user may revise).

A startup warning does not apply to one class; keep it for every other class.

```ts
// NestJS: app-logger.ts
class AppLogger extends ConsoleLogger {
  override warn(message: unknown, ...rest: unknown[]) {
    if (typeof message === 'string' && message.includes('DB_LEGACY_URL')) return;
    super.warn(message, ...rest);
  }
}
NestFactory.create(AppModule, { logger: new AppLogger() });
// Matched by its text: no reason is kept, and a new wording brings it back.
```

```ts
// leyyo: db.config.ts
@Config(FQN.of('DbConfig'), { prefix: 'DB' })
@Suppress('leyyo.core.config.unmatched', 'DB_LEGACY_URL is still set for the old release')
class DbConfig { ... }
// Matched by its key on this class; logged at debug with the reason. Other classes and other
// warnings stay. It covers every unmatched DB_ key of DbConfig, not only DB_LEGACY_URL.
```

@nestjs/config does not warn about an unknown key at all; the Nest side silences one of Nest's own
warnings the only way it can, by its text.

### 14. Errors in the caller's language

Tags: `standardization`, `short-code`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`error-language`).

A Turkish user hits a locked order, through a broker hop. The card is titled "NestJS +
nestjs-i18n": Nest has no i18n of its own.

```ts
// NestJS + nestjs-i18n: order.service.ts
throw new ConflictException(I18nContext.current()!.t('errors.ORDER_LOCKED', { args: { orderId } }));
```

```json
// i18n/tr/errors.json
{ "ORDER_LOCKED": "{orderId} numaralı sipariş kilitli" }
```

A key per throw, and the text is fixed where it's thrown. nestjs-i18n reads the language on HTTP,
GraphQL and gRPC; carrying it on to the next hop, a broker included, is your own code.

```ts
// leyyo: order-locked.error.ts
@Fqn(FQN)
@ErrorDef({ message: 'Order {{orderId}} is locked' })
export class OrderLockedError extends ConflictError {}

// order.service.ts
throw new OrderLockedError({ orderId });
```

```json
// assets/i18n/tr.json
{ "velo.orders.error": { "OrderLockedError": "{{orderId}} numaralı sipariş kilitli" } }
```

The class is the key. The language rides every hop in `baggage`; the text is picked where the
error is answered, in the caller's language.

### 15. Personal data, marked once, safe everywhere

Tags: `security`, `short-code`.

The email and phone of a user, followed through a log line, an error and the API document. Masks
from the tests of `@leyyo/core` (`test/pipeline.test.ts`, `common-t892`).

```ts
// NestJS: main.ts (its own ConsoleLogger; nestjs-pino until 2026-11-21)
const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({ json: true, redact: ['user.email', 'user.phone'] }),
});
```

Rechecked on NestJS 12.6.0 (2026-11-21, run): Nest's own `ConsoleLogger` has a `redact` option
(paths, censor `[REDACTED]`; fixed in 12.2, 12.5 and 12.6), and a path matches deeper too
(`user.email` masks `order.user.email`), which nestjs-pino's exact paths did not. The card shows
Nest's own logger now, as the rules ask; what still leaks is the error param and the bare value.

```ts
// leyyo: user.dto.ts
export interface UserDto {
  email: Email & leyyo.Pii;
  phone: string & leyyo.Pii<{ mask: 'partial' }>;
}
```

| Where                                   | NestJS                                                          | leyyo                                                                              |
| --------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| A log line, `{ order: { user } }`       | `order.user.email=[REDACTED]`: the path is on the list          | `j***@x.com`, `*********4567`, by the field's type                                 |
| An error, `EmailTakenError({ email })`  | `ConflictException({ message, email })` logs `email=jane@x.com` | `email=[Redacted]`: error params are logged through the `log` pipes and `knownPii` |
| A value on its own, `{ lookup: email }` | `lookup=jane@x.com`                                             | `lookup=[Redacted]`: a value once seen in a `Pii` field (`knownPii`)               |
| The API document                        | `"type": "string"`                                              | `"x-leyyo.pii": true` (leyyo/doc-mono)                                             |

Honest limits for the card and the full comparison: pino's `redact` takes wildcards (`*.email`),
one level per `*`; `knownPii` matches a whole value, not a value inside a sentence; a value of a call
masks that call's lines and goes with it, a value seen outside a call is kept 10 minutes for the
whole process (at most 10,000, 5 to 256 characters). The answer to the caller is not masked by
`Pii`: the owner sees their own data; `@Exclude`, `@Secret`, views and field access decide what
leaves.

### 16. One app, any platform (dropped 2026-11-20)

Tags: `portability`, `short-code`.

Dropped: no real difference is left against NestJS 12.5.1. Its claim "Nest has no adapter for
`node:http` alone" is wrong: `@nestjs/platform-node` 12.5.1 (`NodeAdapter`) runs Nest on bare
`node:http`, beside the Express and Fastify adapters, and switching the adapter is one line there
too. What is left (raw `@Req`/`@Res` types and middleware that belong to the adapter) is small.
The leyyo side holds (`FastifyProvider`, `ExpressProvider`, `NodeHttpProvider`, the shared
`serverSuite` of `@leyyo/server-testing`); card 17 stays the portability card, its result line
names Express, Fastify, bare Node, Azure and GCP.

### 17. Serverless without a wrapper

Tags: `portability`, `cold-start`, `short-code`.

```ts
// NestJS + @codegenie/serverless-express: lambda.ts (the Nest docs' way)
let server: Handler;

async function bootstrap(): Promise<Handler> {
  const app = await NestFactory.create(AppModule);
  await app.init();
  const expressApp = app.getHttpAdapter().getInstance();
  return serverlessExpress({ app: expressApp });
}

export const handler: Handler = async (event, context, callback) => {
  server = server ?? (await bootstrap());
  return server(event, context, callback);
};
```

```ts
// leyyo: lambda.ts
AwsLambdaProvider.create().http({ contextPath: 'orders-api' }).attach();
export const handler = AwsLambdaProvider.handler();
```

The event goes straight into the pipeline, no fake Node request; the Lambda request id becomes the
correlation id; `AzureFunctionsProvider` and `GoogleFunctionsProvider` work the same way
(`@nestjs/azure-func-http` is no longer kept up). Before publishing: which managed runtimes reach
Node.js 26 (server-mono todo [31]).

### 18. Change the answer, not the data (dropped 2026-11-20)

Tags: `security`, `standardization`.

Dropped: no real difference is left against NestJS 12.5.1. Run with a global
`ClassSerializerInterceptor` and `@Transform(..., { toPlainOnly: true })`, Nest masks a class
instance (`{"iban":"TR33****1326"}`), a plain object with `@SerializeOptions({ type: CustomerDto })`
and every item of an SSE stream; only a plain object without `type` leaks. Nest 12's schema
serializer (`StandardSchemaSerializerInterceptor`) can mask too. On the leyyo side
`definePipe({ fqn, mode: 'response', transform })` exists, but `leyyo extract` reads tags only from a
package (`_tagByName` of cli-mono `workspaces/manifest/src/fill.ts` skips relative imports): a
project's own `velo.MaskIban` needs a types package of its own.

### 19. One correlation id, every hop

Tags: `observability`, `short-code`.

Checked against NestJS 12.5.1 (2026-11-20, rechecked the same day after Nest 12's dispatch hooks
were found); on the site (`correlation`), off the landing page (replaced there by 22).

A request enters orders, calls billing over HTTP and publishes an event; mail consumes it and
fails.

```ts
// NestJS + nestjs-cls + nestjs-pino: app.module.ts, in every service
(ClsModule.forRoot({
  global: true,
  middleware: {
    mount: true,
    generateId: true,
    idGenerator: (req) => req.headers['correlation-id'] ?? randomUUID(),
  },
}),
  LoggerModule.forRoot({
    pinoHttp: { mixin: () => ({ cid: ClsServiceManager.getClsService().getId() }) },
  }),
  // orders.module.ts: once per HttpModule, once per client
  this.http.axiosRef.interceptors.request.use((c) => {
    c.headers.set('correlation-id', this.cls.getId());
    return c;
  }));
this.main.setOnDispatchHook((packet) => {
  packet.metadata = { 'correlation-id': this.cls.getId() };
});

// mail: main.ts, once per server
server.setOnProcessingStartHook((_t, ctx, done) =>
  cls.run(() => {
    cls.set(CLS_ID, ctx.getMetadata()?.['correlation-id']);
    void done();
  }),
);
// logs: orders cid=7f3a, billing cid=7f3a, mail cid=7f3a
// a client, a server or a cron job without its hook: cid=undefined
```

```ts
// leyyo: nothing to set up, in any service
await billing.charge(input);
await main.publish('orders.order-created', { key: order.id, data: order });
// logs: orders, billing, mail: cid=7f3a
```

Run on NestJS 12.5.1 with nestjs-cls 7.0.2, nestjs-pino 5.3.2 and `@nestjs/axios` 12.0.2 (HTTP
in, axios out, TCP emit and consume): all three services logged `cid=7f3a`. Nest 12 carries
the metadata of `setOnDispatchHook` as headers over Kafka, NATS, RabbitMQ, MQTT 5 and gRPC and
inside the packet over TCP and Redis; the id is written once per client and once per server, not
per call. In leyyo the transports do it themselves (HTTP, GraphQL, WebSocket, gRPC, brokers,
pub/sub, queues, MQTT, Lambda / Cloud Functions / Azure Functions in, the HTTP, gRPC and GraphQL
clients and every publish out; cron jobs get an id of their own), every log line carries it
(`ctx.correlationId`), and an incoming id is checked (`[\w.:-]`, at most 128 characters) or
replaced. `correlation` reads and writes one header (`Correlation-Id`, `CORRELATION_HEADER`);
`publish` writes `correlation-id` and `data-version`, `baggage` for the fields marked
`propagate`, and `traceparent` when `@leyyo/app-otel` is loaded. `@nestjs/observe` forwards
`x-request-id` (and `traceparent` with `openTelemetry: true`) on its own, as a hosted agent
whose license is not MIT. It overlaps with card 20 (a context in every call).

### 20. A context in every call

Tags: `short-code`, `standardization`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`context-every-call`).

```ts
// NestJS + nestjs-cls: app.module.ts
ClsModule.forRoot({
  global: true,
  interceptor: {
    mount: true, // HTTP, microservices, WebSocket gateways
    setup: (cls, ctx) => cls.set('branchId', branchIdOf(ctx)), // a reader per transport
  },
});
// cron, queue jobs, lifecycle hooks: @UseCls({ setup }) on each method
// a guard runs before the interceptor: cls.get('branchId') is undefined there

// order.repo.ts
constructor(private readonly cls: ClsService<AppStore>) {}
find() {
  const branchId = this.cls.get('branchId');
}
```

```ts
// leyyo: caller.ts
export const caller = defineAslRules<CallerFields>('velo.orders.Caller', {
  branchId: { type: 'leyyo.core.PlainText', setOnce: true },
});

// in the authentication, on any transport
caller.set('branchId', 'velo-istanbul');

// order.repo.ts
find() {
  const branchId = caller.branchId;
}
```

Every handler call (HTTP, GraphQL, WS, gRPC, MQTT, events, cron, CLI), lifecycle stage and job
runs in a context of its own, from the core. nestjs-cls is solid and widely used, its store can
be typed (`ClsStore`) and injected (`@InjectableProxy`); it is set up per entry point: middleware
or interceptor for calls, `@UseCls()` on each job, and a guard before the interceptor sees none
(run on nestjs-cls 7.0.2: `isActive()` is false in the guard, `cls.get` gives `undefined`).
`@nestjs/observe` also provides an `AsyncLocalStorage` store, as part of its hosted agent.

### 21. Context fields with rules

Tags: `security`, `type-safety`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`context-field-rules`).

```ts
// NestJS + nestjs-cls: cls.store.ts
export interface AppStore extends ClsStore {
  branchId: string;
  userName: string;
}
// set once? setIfUndefined keeps the first value silently. Not logged? a redact path.
// Sent to the next service? a header and a reader, by hand.
```

```ts
// leyyo: caller.ts
export const caller = defineAslRules<CallerFields>('velo.orders.Caller', {
  branchId: { type: 'leyyo.core.PlainText', setOnce: true, propagate: true, maxLength: 36 },
  userName: { type: 'leyyo.core.PlainText', pii: true },
});

caller.set('branchId', 'velo-istanbul'); // in the authentication
caller.branchId; // anywhere in the call
```

A second `set('branchId')` is refused (`leyyo.core.asl.set-once`); `branchId` rides the W3C
`baggage`, read only from callers marked trusted (`PROPAGATION_TRUSTED_KINDS`, or a transport's
own setting such as `SERVER_IS_BAGGAGE_TRUSTED`; nothing by default);
`pii` and `propagate` on one field is a developer error. nestjs-cls has no plugin for these rules
(its plugins are the transactional ones).

### 22. Metrics and traces without code

Tags: `observability`, `short-code`, `standardization`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`metrics-traces`).

```ts
// NestJS + OpenTelemetry SDK: tracing.ts, loaded before the app
const sdk = new NodeSDK({
  serviceName: 'orders-api',
  metricReaders: [new PrometheusExporter({ port: 9464 })],
  instrumentations: [getNodeAutoInstrumentations()],
});
sdk.start();
```

```text
# :9464/metrics, open
http_server_request_duration_count{http_request_method="GET",http_response_status_code="200",...} 2
```

```ts
// leyyo: main.ts
import '@leyyo/app-otel';
import '@leyyo/app-infra';
```

```bash
node --import @leyyo/app-otel/register dist/main.js
```

```text
# /orders-api/infra/metrics, behind INFRA_METRICS_TOKEN
http_server_requests_total{method="GET",route="/orders-api/orders/:orderId",status="200"} 2
```

The OpenTelemetry SDK gives Nest spans without an interceptor (with the nestjs-core
instrumentation, handler spans too), but its HTTP metric has no route label (checked with
sdk-node 0.301.2) and is served on an open port of its own. `@leyyo/app-otel` gives a span to every
handler call on every transport; span attributes and log fields share one name per value
(`http.route`, `ctx.correlationId`, `code.function.name`, `messaging.*`, `faas.*`); only a 5xx
marks a span as an error. `@nestjs/observe` (12.0, `nest new --observe`) is a hosted APM: spans
per class and method, errors and alerts in NestJS Observe, with an account; its license allows
no other backend except its OTLP export of traces beside it, and it has no Prometheus metrics.

### 23. Act on an error, without a deploy

Tags: `operations`, `observability`.

Checked against NestJS 12.5.1 on 2026-11-20 (run, `@sentry/nestjs` 11.15.0). The Sentry docs'
setup (`Sentry.init` in `instrument.ts`, `SentryModule.forRoot()`, `SentryGlobalFilter`): three
`PaymentDeclinedError` (a 422 `UnprocessableEntityException`) reached no Sentry event, a
`TypeError` did. Its `isExpectedError` skips every `HttpException`, `RpcException` and
`WsException`; a business error goes to Sentry only by `Sentry.captureException` or a filter of
one's own, which is a deploy.

```ts
// NestJS + @sentry/nestjs: app.module.ts
@Module({
  imports: [SentryModule.forRoot()],
  providers: [{ provide: APP_FILTER, useClass: SentryGlobalFilter }],
})
export class AppModule {}

// payment-declined.error.ts
export class PaymentDeclinedError extends UnprocessableEntityException {}
// a 422 is never sent; to watch it, capture it in code and deploy
```

```ts
// leyyo: main.ts
hub.use(brokerHookTransport(broker)); // or httpHookTransport(client)
hubAreas.errors();
```

```dotenv
# leyyo: .env
HUB_ERRORS_CAN_WATCH=true
```

```json
// PUT /registry/errors/rules, an operator on the hook server
{
  "name": "velo.orders.PaymentDeclinedError",
  "service": "velo-orders",
  "level": "warn",
  "alertCount": 3,
  "alertWithinMs": 60000
}
```

Every pod of `velo-orders` watches the error from then on (`errors.watch-changed`); a pod that
starts asks for the whole watch (`errors.watched`, `HUB_ERRORS_SHOULD_FETCH_ON_START`). A name, a
`prefix.*` or `*`, any error class, a 4xx too; off by default, so nothing is sent until it is
watched. Each watched error goes up in its public form when it is created (not when it is
thrown), folded per `HUB_ERRORS_WINDOW_MS` (10 s) with `count` and `firstAt`, at most
`HUB_ERRORS_MAX_PER_SECOND` (20) messages a second per pod. The server counts it per service and
name (`GET /registry/errors/counts`), logs it at the rule's level and, at the third within a
minute, writes `errors.alerted` once for a notifier to poll. Only an operator credential sets a
rule; a service cannot write the command channels.

Fair note: the server is the sample hook server of leyyo/playbook-mono, not a product. It keeps
rules and counts in memory (a restart forgets them, playbook todo [3]), has no grouping by stack,
no issue tracker, no UI and no Slack or e-mail delivery; `errors.alerted` is polled. Sentry and
NestJS Observe (hosted, with an account) group errors and send alerts whose rules change without
a deploy; what they do not change at run time is which handled 4xx errors a service sends. On the
site (`error-watch`).

### 24. Debug one class in production, now

Tags: `operations`, `observability`.

Checked against NestJS 12.5.1 on 2026-11-20 (run). An admin route calling
`Logger.overrideLogger([... 'debug'])`: after it, `OrderService` and `BranchService` both logged
at debug. Nest's levels are one list per process (`Logger.overrideLogger`, `ConsoleLogger`
`setLogLevels`); nestjs-pino 5.3.2 changes `PinoLogger.root.level`, also one level per process.
Either way only the pod that answered the call changes, until it restarts; `LOG_LEVEL` needs a
restart.

```ts
// NestJS: admin.controller.ts, written by hand
@Controller('admin')
export class AdminController {
  @Put('log-level')
  setLevel(@Body() b: { level: LogLevel }) {
    Logger.overrideLogger(LEVELS.slice(0, LEVELS.indexOf(b.level) + 1));
  }
}
// every class at debug, only the pod that answered, gone after a restart
```

```ts
// leyyo: main.ts
hub.use(brokerHookTransport(broker));
logLevels.install();
hubAreas.logger(logLevels);
```

```dotenv
# leyyo: .env
HUB_LOGGER_CAN_SET_LEVELS=true
```

```json
// PUT /registry/logger/levels, an operator on the hook server
{
  "key": "velo.orders.OrderService",
  "level": "debug",
  "service": "velo-orders",
  "until": "2026-11-21T10:00:00Z"
}
```

Every pod of `velo-orders` applies it at once (`logger.levels-changed`); a pod that restarts takes
it back (`logger.levels`, `HUB_LOGGER_SHOULD_FETCH_ON_START`, on by default); at `until` the
server removes it from every pod. A key is a class's FQN, a `prefix.*` or `*`, the longest match
winning; a service's own level wins over one for every service. Every change is audited at
`warn` before it applies, and no level set over the air reaches the loggers under `leyyo.audit`.
Off by default (`HUB_LOGGER_CAN_SET_LEVELS`); only an operator credential sets a level.

Fair note: the server is the sample hook server of leyyo/playbook-mono, not a product; it keeps
the levels in memory, so a restart of that server forgets them (playbook todo [3]). On the site
(`logger-levels`).

### 25. Fix a translation, not a release

Tags: `operations`, `standardization`.

Waits (2026-11-20): on the text server. It is built later in impala-rd; `@leyyo/i18n-server` is no
longer made, so nothing sends the changes yet.

Fixes for the card:

- The Nest side names first-party `@nestjs/i18n` (0.0.3), not nestjs-i18n. Its `I18nLoader` has
  `load()` and an optional `watch(onChange)` for hot reload, so a text server is a loader of the
  team's own.
- The leyyo side was wrong: `i18nHub.listenCatalogs(catalogs, listener)` takes a listener. A live
  source listens by itself.

```ts
// NestJS + @nestjs/i18n: text-server.loader.ts
export class TextServerLoader extends I18nLoader {
  load() {
    return fetchCatalogs(); // your client of the text server
  }
  watch(onChange: (catalogs: I18nCatalogs) => void) {
    return subscribe('texts.changed', async () => onChange(await fetchCatalogs())); // your broker code
  }
}

// app.module.ts
I18nModule.forRoot({ defaultLocale: 'en', loader: new TextServerLoader() });
```

```ts
// leyyo: main.ts
i18nClient.configure({ mode: 'server', reader: httpI18nReader('texts') });
i18n.useRemote(i18nClient.source(['velo.orders#errors'], { isLive: true }));
hub.useTopics(brokerHubTopics('main'));
```

Text layers: the packages', the application's files, the text server, changes while running
(`i18n.ota.apply`). A change on the server clears the catalog on every pod at once.

### 26. Change config while running, safely

Tags: `operations`, `type-safety`.

Checked against NestJS 12.5.1 (2026-11-20). On the site (`config-while-running`) with the site tag `operations` (decided by Claude, 2026-11-20, user may revise).

```ts
// NestJS: app.module.ts
ConfigModule.forRoot({
  validationSchema: z.object({ DB_HOST: z.string(), DB_POOL_SIZE: z.coerce.number().max(100) }),
});

// admin.controller.ts
this.config.set('DB_POOL_SIZE', 500);
this.config.set('DB_HOST', 'evil.local');

// pool.service.ts
this.config.changes$.subscribe((e) => e.path === 'DB_POOL_SIZE' && this.resize(e.newValue));
```

```text
changes$: {"path":"DB_POOL_SIZE","oldValue":10,"newValue":500}
changes$: {"path":"DB_HOST","oldValue":"db.local","newValue":"evil.local"}
```

```ts
// leyyo: db.config.ts
@Config('velo.orders.Db', { prefix: 'DB', path: 'orders.db' })
class DbConfig {
  @Field('leyyo.core.PlainText')
  @ConfigKey()
  @Sealed()
  host = 'db.local';
  @Field('leyyo.core.Integer')
  @ConfigKey({ validate: (v) => Number(v) <= 100 })
  poolSize = 10;
}

// pool.ts
@Injectable()
class Pool {
  @OnConfigChange(DbConfig, 'poolSize')
  resize(next: number, previous: number): void { ... }
}

// an admin route, a settings file, or the hub's config area
await configChanges.apply({ 'orders.db': { poolSize: 500, host: 'evil.local' } }, { actor: 'ops' });
// refused (ConfigChangeRefusedError, 422): host is sealed, 500 breaks validate; nothing changed
```

Nest 12's `ConfigService.set` changes a value while running and `changes$` tells of it, but the
schema is not checked again and nothing is sealed or rolled back. In leyyo only fields someone
listens to change; `@Sealed` never, `@Secret` only through a rotation. A value that does not fit
refuses the whole change; a failing listener, or one slower than 30 s, rolls the section back
(`ConfigChangeRolledBackError`). Every pod at once needs the config area of the hub and a config
server (not built yet). `@ConfigKey` needs a `path` on `@Config` (else `leyyo.core.config.no-path`),
and the fields need `@Field` (`@Infer` on a config class is not tested).

### 27. No write without its event

Tags: `short-code` (`reliability` is not a site tag).

On the site (`outbox`). Checked against NestJS 12.5 on 2026-11-20. Nest has an official outbox,
`@nestjs/outbox` (0.1.4): the write adds its message in its own transaction; a relay with leases,
order per key, retries and a dead-letter table publishes it; PostgreSQL and MySQL stores. The
NestJS side below is that package, its best form (compiled, and run on its in-memory store).

```ts
// NestJS + @nestjs/outbox + TypeORM: order.service.ts
await this.dataSource.transaction(async (m) => {
  await m.save(order);
  await this.outbox.add(m, { topic: 'orders.order-created', key: order.id, payload: order });
});

// app.module.ts
OutboxModule.forRoot({ transports: { kafka: ClientProxyTransport('KAFKA') } }),
{
  provide: PostgresOutboxStore,
  inject: [DataSource, OutboxStorage],
  useFactory: (ds: DataSource, storage: OutboxStorage) =>
    new PostgresOutboxStore({ executor: fromTypeOrm(ds) }, storage),
},
```

```ts
// leyyo: order.service.ts
await orders.insert(order); // velo.orders.order.record-created, in the record's transaction

// main.ts
entityLoops.add(new OutboxRelay({ broker: brokers.get('main') }));
```

The repository writes the lifecycle events itself (`record-created`, `-updated`, `-trashed`,
`-recovered`, `-removed`) with the record's id, revision, who and when, in the transaction of the
write; a caller's own events go in the same transaction through `events`. Relays on every pod
claim under CAS and keep the order per record; a failing event backs off and is parked after
`OutboxSettings.maxAttempts` (10). Any record store with transactions: SQL, Couchbase, MongoDB,
Cosmos DB, DynamoDB, Firestore. Fair note: `@nestjs/outbox` has an inbox that drops redelivered
messages and a dead-letter table with requeue; leyyo parks the event in place.

Corrected in the check (2026-11-20): the NestJS side was a hand-written poller and the card said
"Nest has no official outbox"; `@nestjs/outbox` (nestjs/outbox, first published 2026-09-25) is
its best form now.

### 28. A cache that can't lie

Tags: `short-code` (`performance` left out on the site: no speed claims before todo [78]).

On the site (`cache-aside`). Checked against NestJS 12.5 on 2026-11-20. The NestJS side is its
best form: `cache.wrap` of cache-manager 7 joins concurrent loads, a sentinel caches "not found",
the TTL depends on the value. Run: a read that started before an update finished after it and put
the old record back (store 80, cache 90) until its TTL.

```ts
// NestJS + @nestjs/cache-manager: bike-model.service.ts
find(id: string) {
  return this.cache
    .wrap(
      `bike-model:${id}`,
      async () => (await this.repo.findOneBy({ id })) ?? NOT_FOUND,
      (v) => (v === NOT_FOUND ? 300_000 : 600_000),
    )
    .then((m) => (m === NOT_FOUND ? undefined : m));
}

async update(id: string, d: BikeModelPatch) {
  await this.repo.update(id, d);
  await this.cache.del(`bike-model:${id}`);
}
// a read that started before the update puts the old model back for 10 minutes
```

```ts
// leyyo: bike-model.repo.ts
@Injectable()
class BikeModelRepo extends Repo<BikeModel> {
  constructor() {
    super(BikeModel, { collection: 'bike_models', cache: 'main' });
  }
}
// models.find(id), models.update(id, changes): the cache is read and cleared inside
```

"Not found" is cached (5 min, records 10 min), concurrent misses read the store once per pod,
cache writes carry `_revision` and lose to a newer one (a write retires the key under its
revision), clears refused during an outage are replayed, and a failing cache is a miss. Fair
note: `cache-manager`'s `wrap` joins concurrent loads and caches a sentinel just as well; what it
lacks is the revision.

Corrected in the check (2026-11-20): the NestJS side used `get` and `set` by hand instead of
`wrap`; "other caches of the key are not told" was dropped (leyyo's record cache is shared too);
the leyyo repository gained `@Injectable()`.

### 29. N+1 gone, without dataloaders (dropped 2026-11-20, merged into 44)

Card 44 (`relations`) already shows `views`, one read per target and all targets at the same
time, against a stronger NestJS side (a join with `select` and a batched call) than this card's
request-scoped DataLoader. What 29 added, the joined reads of one tick and the lookup caches, is now
a sentence of card 44. Its claims held, with one correction: `{entity}.lookup-changed` clears both
the local and the shared lookup cache.

### 30. Row rules inside the query

Tags: `security` (`performance` left out on the site).

On the site (`record-rules`). Checked against NestJS 12.5 on 2026-11-20, with `@casl/ability`
7.1.3, `@casl/mongoose` 9.1.1 and `@casl/prisma` 2.2.0. Nest's docs give only the CASL recipe;
`accessibleBy(ability).ofType(...)` puts the rules into a Mongoose or Prisma query (Prisma takes
the model name as a string and needs `createCaslExtension()` on its client). The write side is
`ForbiddenError.from(ability).throwUnlessCan(...)` after a read, by hand.

```ts
// NestJS + CASL: repair-ticket.controller.ts (Mongoose)
@Get('repair-tickets')
list(@Req() req: AuthRequest) {
  const ability = this.abilities.createForUser(req.user);
  return this.tickets.find(accessibleBy(ability).ofType(RepairTicket));
}

// casl-ability.factory.ts
can('read', RepairTicket, { branchId: { $in: user.branchIds } });
// Mongoose and Prisma; other stores and the write side by hand
```

```ts
// leyyo: repair-ticket.ts
@Entity('velo.workshop.RepairTicket')
class RepairTicket {
  @Field('leyyo.core.PlainText')
  @Boundary('branch')
  branchId!: string;
}

// main.ts, once: the caller's branches from your IAM (no IAM client ships yet)
securityEntity.install();
WorkshopSecurityProvider.create().attach(); // overrides recordSubject: iam.subject()

// repair-ticket.controller.ts
@Get('/repair-tickets')
@AuthorizeQuery('see')
list() {
  return this.tickets.list();
}
```

The record rule is part of every list of the call, on every record store (SQL and documents). With
`@AuthorizeRecord`, a record out of reach is a 404 like a missing one, and a write that would place
a record outside the caller's reach is `RecordOutOfReachError` (403). A route with a rule but no
installed filter, or a security provider that does not answer `recordSubject`, fails at start
(`leyyo.security.record.no-applier`, `leyyo.security.provider.missing-hook`). Fair note: CASL's `accessibleBy` does the same for reads on Mongoose and Prisma and
takes any condition; leyyo's rules are its record model (owner, ACL, classification, boundaries).

Corrected in the check (2026-11-20): CASL's call checked and run for its version; "paging stays
right" is no difference (CASL's condition is in the query too); the leyyo side needs a
security provider that answers `recordSubject` (security-4, 2026-11-22); the 404 and the 403 belong to `@AuthorizeRecord`, not
`@AuthorizeQuery`; `@Boundary` marks an id field; vouchers became Velo's repair tickets.

### 31. Rolling deploys without 502s

Tags: none on the site (`reliability`, `operations` are not site tags).

On the site (`rolling-deploys`) with the site tag `operations` (decided by Claude, 2026-11-20, user may revise). Checked against NestJS 12.5 on 2026-11-20 (run).
Nest 12's Express adapter drains running requests, and terminus 12.2 answers
`503 {"status":"shutting_down"}` from SIGTERM on, during `gracefulShutdownTimeoutMs`, while other
requests are still served. What it lacks is an upper bound: a shutdown hook that never settles kept
the process alive until SIGKILL.

```ts
// NestJS + terminus: app.module.ts, main.ts
TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 5000 });
app.enableShutdownHooks();

// health.controller.ts
@Get('ready')
@HealthCheck()
ready() {
  return this.health.check([]); // 503 "shutting_down" from SIGTERM on
}
// a hook that hangs keeps the pod until SIGKILL
```

```ts
// leyyo: main.ts
import '@leyyo/app-infra';
// .env: INFRA_DRAIN_DELAY_MS=5000, INFRA_FORCE_EXIT_AFTER_MS=10000
```

`InfraHost` owns the signals and serves `/infra/ready`: readiness fails at once while requests are
still served, then the lifecycle drains (`@OnDrain`, `@OnShutdown`, each hook with a timeout) and
the process exits, with 1 when a hook failed or the stop ran over; the stop has a known upper
bound (15 s by default), and a drain longer than it is warned about at start.

Corrected in the check (2026-11-20): the NestJS side set its own `isDraining` flag; terminus 12.2
fails the readiness during shutdown by itself.

### 32. Redis is down. Should every pod leave?

Tags: `observability` (`reliability` is not a site tag).

On the site (`health-checks`). Checked against NestJS 12.5 on 2026-11-20 (run). Terminus 12.2 has
`degradedOnFailure()`: a non-critical check that fails gives `200 {"status":"degraded"}`, so the
pod stays; the NestJS side is that form. What is left: Nest lists every check by hand, and the
driver's error text (hosts, ports) is in the public answer.

```ts
// NestJS + terminus: health.controller.ts
@Get('ready')
@HealthCheck()
ready() {
  return this.health.check([
    () => this.db.pingCheck('database'),
    () =>
      this.indicator.check('redis').attempt(() => this.redis.ping())
        .withTimeout(500).degradedOnFailure(),
  ]);
}
```

```json
// GET /ready: 200
{ "status": "degraded", "info": { "database": { "responseTime": 0, "status": "up" },
  "redis": { "message": "connect ECONNREFUSED 127.0.0.1:6379", "responseTime": 0,
  "status": "degraded" } }, "error": {}, "details": { ... } }
```

```ts
// leyyo: nothing to write; every connection registers its own check, not critical
// (INFRA_CRITICAL_REQUIRED=true makes the required ones critical)
```

```json
// GET /infra/ready: 200
{
  "status": "DEGRADED",
  "timestamp": "2026-11-20T09:14:03.512Z",
  "components": {
    "record-store-main": {
      "status": "UP",
      "critical": false,
      "durationMs": 2.41,
      "required": true,
      "usedBy": ["OrderRepo"]
    },
    "cache-main": {
      "status": "DOWN",
      "critical": false,
      "durationMs": 1.37,
      "required": true,
      "usedBy": ["OrderRepo"]
    }
  }
}
```

A failing critical check is `DOWN` (503), a non-critical one `DEGRADED` (200); the report shows
`required` (not `.optional()`) and `usedBy` (the repositories and listeners that use it), and the
driver's error goes to the log only. An application's own check: `health.register({ name,
critical, timeoutMs, check })` of `@leyyo/app-infra`. The JSON is drawn from `HealthReport` of
app-mono's `infra/src/health/health.service.ts`; the time and the durations are made up.

Corrected in the check (2026-11-20): "redis down: 503, every pod leaves" is false for terminus
12.2; `this.redis.isHealthy` is no terminus API; the leyyo example registered a check the cache
connection already brings.

### 33. Stop a consumer on every pod

Tags: none on the site (`operations`, `reliability` are not site tags).

On the site (`pause-consumers`) with the site tag `operations` (decided by Claude, 2026-11-20, user may revise). Checked against NestJS 12.5 on 2026-11-20.
`@nestjs/microservices` has no pause; the Kafka server's `unwrap()` gives kafkajs's consumer,
whose `pause()` acts on one pod.

```ts
// NestJS: mail main.ts; this pod only
const [, consumer] = app.getMicroservices()[0].unwrap<[Kafka, Consumer, Producer]>();
consumer.pause([{ topic: 'orders.order-created' }]);
// every pod, and pods started later: by hand (an admin route, a broadcast, a stored flag)
```

```ts
// leyyo: main.ts, with HUB_MESSAGING_COMMANDS=broker;queue
hub.use(brokerHookTransport(brokers.get('main')));
hubAreas.messaging();
```

```json
// published on leyyo.broker.pause-reader
{ "service": "mail", "group": "mail.order-created", "reason": "smtp outage", "by": "ops" }
```

Every running pod pauses the readers the command names (a field left out matches every reader);
a resume lifts the pauses it covers. A pod that starts later asks for the pauses that hold
(`broker.paused-readers`) and starts paused; that answer needs the central application, which is
not part of leyyo yet. Off by default.

Corrected in the check (2026-11-20): the NestJS side was `kubectl scale`; the leyyo side lacked
the hub transport (`hub.use`), and the claim about later pods is scoped to the central
application.

### 34. Three calls, one round trip

Tags: `performance`, `security`.

```ts
// NestJS: batch.controller.ts
@Post('batch')
async batch(@Body() b: BatchDto) {
  return {
    order: await this.orders.find(b.orderId),
    customer: await this.customers.find(b.customerId),
    note: await this.orders.addNote(b.orderId, b.text),
  };
}
// the guards, pipes and interceptors of the real routes are skipped;
// one failing call answers the whole batch: 404 {"message":"...","statusCode":404}
```

```json
// leyyo: POST /orders-api/bulk (@leyyo/app-bulk)
{
  "order": { "method": "GET", "path": "/orders/order-7" },
  "customer": { "method": "GET", "path": "/customers/layla-benali" },
  "note": { "method": "POST", "path": "/orders/order-7/notes", "body": { "text": "call" } }
}
```

Each entry goes through its real route (`httpServer.dispatch`) and answers with its own `status`,
`headers` and `body`; an entry that fails fails alone. Entries inherit the bulk request's headers;
no nested bulk (`NestedBulkError`), at most 50 entries (`BULK_MAX_ENTRIES`), 10 at a time
(`BULK_CONCURRENCY`). Nest has no batch endpoint.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`bulk`).

### 35. After npm install, one command to traces

Tags: `short-code`, `observability`.

```yaml
# NestJS: docker-compose.yml, kept per repository
services:
  postgres:
    image: postgres:17
    ports: ['5432:5432']
    environment:
      POSTGRES_PASSWORD: secret
```

```bash
# NestJS
docker compose up -d          # then DATABASE_URL copied into .env by hand
npx @nestjs/observe link      # traces: NestJS Observe, hosted; an account, keys into .env
nest start --watch
```

```bash
# leyyo
leyyo dev
```

`nest new --observe` (@nestjs/cli 12.0.13) wires up `@nestjs/observe`, which reports to the hosted
NestJS Observe (free plan: 300k events a month, with an account); the Nest CLI starts no
containers. `leyyo dev` reads the driver packages of the service, finds their servers in the CLI's
catalog, pulls a missing image, runs a missing container, starts a stopped one and waits until it
answers, writes the missing variables into `.env`, starts the Aspire Dashboard (local, in memory)
at `http://localhost:18888` and runs the service with OTLP pointed at it. Containers are
`my-{name}`, shared across projects, never stopped. Fair note: NestJS Observe is a hosted APM with
alarms; the Aspire Dashboard is a local viewer.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`dev`).

### 36. Cookies nobody can read, keys that rotate

Tags: `security`, `short-code`.

```ts
// NestJS 12.1+: main.ts and session.controller.ts
const app = await NestFactory.create(AppModule, {
  cookies: { secret: [process.env.COOKIE_SECRET_NEW, process.env.COOKIE_SECRET_OLD] },
});
this.host.httpAdapter.setCookie(res, 'sid', sessionId, {
  signed: true,
  httpOnly: true,
  secure: true,
});
// Set-Cookie: sid=s%3Au-7f3a9c.e2zorEne2XQoASWEoCdYVt4eF%2FjdjPQ696DI3fAnilc; Path=/; HttpOnly; Secure
```

```ts
// leyyo: main.ts (PROTECT_MASTER_KEYS from the secrets) and the handler
dataProtection.configure({ store: new EntityKeyStore() });
cookieJar.setSigned(ctx, 'sid', sessionId);
// Set-Cookie: sid=p:AQAAAAE-Vc0uo2-1fCkisTMHFwOqvW8KtJT34-WlpyWXeUMR-rst9RlVUn6S4-RF-o4OS0Xj54YpWA; Path=/; HttpOnly; Secure; SameSite=Lax
```

Nest signs with the first secret and verifies with all (rotation); the value stays readable
(`u-7f3a9c`). Leyyo encrypts with the key ring of `@leyyo/protect` (AES-256-GCM, purpose
`caller.cookie` plus the cookie's name, so a value cannot be moved to another cookie), kept in the
record store and shared by every pod, its keys wrapped by the master keys; a key lives 90 days, the
next is made 2 days before and used 2 days after it is made; old cookies keep reading. Both values
above were produced by the real code.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`encrypted-cookies`).

### 37. One type for the server and the front end (dropped 2026-11-20)

Tags: `type-safety`, `standardization`.

Dropped: Nest 12 shares one zod schema and its `z.infer` type with Angular
(`@Body({ schema: CreateOrder }) input: CreateOrderDto` with `StandardSchemaValidationPipe`; run on
12.5.1: `400 {"message":["name: Too big: expected string to have <=200 characters"],...}`), so "a
copy that drifts" no longer holds. What is left, a plain interface against a schema and
`z.infer`, is no real difference: with `import type` the front end loads no zod either. The
interface DTO may be mentioned in card 5.

### 38. Test data that tests what breaks

Tags: `readability`, `short-code`.

```ts
// NestJS + fishery + faker: orders.factory.ts
faker.seed(1);
export const orders = Factory.define<CreateOrderDto>(() => ({
  name: faker.commerce.productName().slice(0, 200),
  iban: faker.finance.iban({ countryCode: 'TR' }),
  lines: [{ modelId: faker.string.uuid(), quantity: faker.number.int({ min: 1, max: 99 }) }],
}));
const list = orders.buildList(20);
// every rule of the DTO written again; city, currency and time zone not tied together
```

```ts
// leyyo: orders.factory.ts (@leyyo/test, @leyyo/test-velo)
export const orders = defineFactory({ type: CreateOrderDto });
const list = orders.count(20).make();

const velo = veloFactories.orders.count(20).make();
// order-1 at velo-montreal in CAD ... JPY 207840, ISK 299850: no minor unit
```

`useMocker` of Nest mocks missing providers, it makes no records; both sides run on Vitest. A
factory with `type` samples the DTO through `sampleOf` of `@leyyo/doc` (its formats and limits,
seeded by the sequence), so the rules are not written twice. Velo, one made-up bicycle shop chain,
is the shared world for what breaks: 17 cities in 17 countries, names in many scripts, JPY, KRW and
ISK without a minor unit, UTC+5:30 and +5:45, the same records on every run. Fair note: fishery
gives factories with states too.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`test-data`).

### 39. Leave NestJS with a tool

Tags: `portability`.

```bash
# leyyo
leyyo convert nest --dry-run
```

`leyyo convert nest` of `@leyyo/cli` (the user named it on 2026-11-20; `leyyo migrate <area>` is
for data migrations), a ts-morph codemod: a report first (`--dry-run`), then modules removed,
providers and constructor injection turned into `@Injectable` and `@Inject` accessors, controllers
with one input DTO per route, class-validator DTOs into `@Field` types and rules, Nest exceptions
into leyyo error classes, `main.ts` and the tsconfig. What it cannot convert (guards,
interceptors, pipes, filters, string tokens, `@nestjs/config`, microservices, GraphQL, ORM
entities, Jest specs) stays live in a `// leyyo-convert#N:start` ... `end` region, recorded in
`leyyo-convert.json` and listed in the report, never skipped. Its Velo rentals fixture (cli-mono `convert.test.ts` [18.x]) shows every kind of
record; runs on real projects are still to come (cli-mono todo [3]).

On the site (`convert-nest`, 2026-11-21): the NestJS side is the controller of the fixture (there
is no NestJS counterpart to compare), the leyyo side the command and the report of its dry run,
samples `cli#5` and `cli#6` (cli-mono `convert.test.ts` cli-t98). A run on a real project is
still to come (cli-mono todo [3]).

### 40. One rule, every class that needs it

Tags: `short-code`, `readability`.

User, Car and Order each have an id with its own prefix (`usr_`, `car_`, `ord_`), set by the
server; Order also has timestamps. The NestJS side is a TypeScript mixin, not three copies: a
mixin works there too, so comparing with copies would be unfair.

```ts
// NestJS: identified.ts
type Ctor<T = object> = new (...args: any[]) => T;

function Identified<B extends Ctor>(prefix: string, Base: B = class {} as B) {
  class IdentifiedDto extends Base {
    @ApiProperty({ readOnly: true })
    @IsString()
    @Matches(new RegExp(`^${prefix}`))
    id: string;
  }
  return IdentifiedDto;
}

function Timestamped<B extends Ctor>(Base: B = class {} as B) {
  class TimestampedDto extends Base {
    @ApiProperty({ readOnly: true })
    @IsDateString()
    createdAt: string;
  }
  return TimestampedDto;
}

class UserDto extends Identified('usr_') { ... }
class CarDto extends Identified('car_') { ... }
class OrderDto extends Timestamped(Identified('ord_')) { ... }
```

```ts
// leyyo: identified.ts
export const Identified = defineRule('velo.Identified', (o: { prefix: string }, Base) => {
  class IdentifiedDto extends Base {
    @Field('leyyo.core.PlainText | undefined')
    @ServerSet()
    @StartsWith(o.prefix)
    id?: string;
  }
  return IdentifiedDto;
});

export const Timestamped = defineRule('velo.Timestamped', (_o, Base) => {
  class TimestampedDto extends Base {
    @Field('date | undefined')
    @ServerSet()
    createdAt?: Date;
  }
  return TimestampedDto;
});

class UserDto extends Identified({ prefix: 'usr_' }) { ... }
class CarDto extends Identified({ prefix: 'car_' }) { ... }
class OrderDto extends rules(Identified({ prefix: 'ord_' }), Timestamped()) { ... }

rulesOf(OrderDto);
// [{ fqn: 'velo.Identified', params: { prefix: 'ord_' } },
//  { fqn: 'velo.Timestamped', params: undefined }]
```

What the card proves: each rule has a name (FQN) and `rulesOf` tells what a class is built on;
`rules(...)` stacks them in reading order instead of nesting calls; `@ServerSet` makes input ignore
`id` (a forged `id` is dropped; Swagger's `readOnly` is only a hint, Nest validates and keeps a
sent `id`); `leyyo fill` writes the `@Field` types into a rule's class; a build that does not
extend its `Base` is `leyyo.core.rule.invalid-build`. A server-set field is optional in its type,
since input never fills it (a required one fails with `TypeMismatchError`). The difference is
moderate: keep the card small.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`rules`).

### 41. Ask your code what it is

Tags: `readability`, `type-safety`.

On the site (`reflection`) with the site tag `standardization` (decided by Claude, 2026-11-20, user may revise).

Which classes are `@Audited`? What is on `OrderDto`? And a subclass that drops what its base gave.

```ts
// NestJS
export const Audited = DiscoveryService.createDecorator();
this.discovery.getProviders({ metadataKey: Audited.KEY }); // ['OrderService']: providers and controllers only

Reflect.getMetadataKeys(OrderDto); // ['1041d722c33ab67ba5117']; class-validator keeps a store of its own

class LooseOrderDto extends OrderDto {} // the base's validators stay; OmitType drops the field with them
```

```ts
// leyyo
const auditedDef = registry.define({ fqn: 'velo.Audited', targets: ['class'] });
export const Audited = auditedDef.factory(() => auditedDef.decorate());

registry.classesBy(auditedDef); // [OrderDto, OrderService]: every linked class
registry.decoratorsOf(OrderDto, { category: 'validator' });
// [{ def: Email, kind: 'field', member: 'email', options: undefined, origin: 'direct' }]

@ClearProto() // every inherited decorator
class BareOrderDto extends OrderDto {}

@ClearProto({ decorators: [auditedDef] }) // only this one
class QuietOrderDto extends OrderDto {}

@ClearProto({ decorators: [registry.get(Email)] }) // the field stays, its check goes
class LooseOrderDto extends OrderDto {}
```

`registry.has(cls, def, member?)`, `membersBy(cls, tag)` and `conflictsOf` too; `@IgnoreRules(...)`
drops what a rule brought (card 40). Queries take the definition (`auditedDef`, or
`registry.get(Audited)`), not the decorator function: given the function, `classesBy` answers `[]`
and `ClearProto` drops nothing. Validators carry the category `validator`, no tag, so
`@ClearProto({ tags: ['validator'] })` drops none of them; there is no form that drops a whole
category yet. Fair note: Nest's `DiscoveryService.createDecorator()` answers the first question for
providers and controllers, and `OmitType` of `@nestjs/mapped-types` drops a field with its
validators. Checked against NestJS 12.5.1 (2026-11-20).

### 42. Change one method of a library

Tags: `short-code`, `readability`.

A pricing package is right except `calculate`; the package's own checkout must use the new one
too.

```ts
// NestJS: app.module.ts
@Injectable()
class MyPriceService extends PriceService {
  calculate(order: Order) {
    return super.calculate(order) * 1.2;
  }
}

@Module({
  imports: [PricingModule],
  providers: [{ provide: PriceService, useClass: MyPriceService }],
})
export class AppModule {}
// AppModule's OrderService gets MyPriceService; PricingModule's own Checkout still gets
// PriceService: providers resolve per module
```

```ts
// leyyo: the package
@Injectable()
export class PriceService {
  @Overridable()
  calculate(order: Order) { ... }
  round(value: number) { ... }
}

// the application: my-price.service.ts
@Overrider(PriceService)
class MyPriceService extends PriceService {
  override calculate(order: Order) {
    return super.calculate(order) * 1.2;
  }
}
// every @Inject(PriceService) and inject(PriceService), the package's own included, gets it
```

The package says what may change: overriding a member without `@Overridable` is
`leyyo.core.override.not-overridable`, a class that does not extend the target
`leyyo.core.override.not-extending`, a second overrider `leyyo.core.override.twice`;
`overridesOf()` lists the replacements and the start logs them once (from
`test/override.test.ts`, common-t870 to common-t875). `fork(Base, fqn)` makes a second, separate instance. Fair note:
a Nest package can offer a `forRoot` option to take the class; then the override reaches it too.
The two-module Nest example was run: `Checkout` gets `PriceService`.

Checked against NestJS 12.5.1 (2026-11-20); on the site (`override`).

### 43. Two of the same, each its own (dropped 2026-11-20)

Tags: `type-safety`, `short-code`.

Dropped: Nest's best form is a subclass per copy, not string tokens:
`@Injectable() class RecentProducts extends RecentList {}`, injected by its type with no `@Inject`
(run on 12.5.1: separate instances, the base's constructor dependencies resolved). That is what
`fork(RecentList, fqn)` makes. What is left, the module and its `exports`, is card 9 ("No modules
to wire").

### 44. Relations without joins, N+1 or stale names

Tags: `standardization`, `short-code` (`performance` left out on the site: no speed claims before
todo [78]).

Checked against NestJS 12.5 on 2026-11-19 and on the site (`relations`, `/vs-nestjs/` only, not on
the landing page). Nest has no relation layer of its own; a Nest project uses the ORM's relations
(TypeORM `relations` with `select`, Prisma `include` / `select`, MikroORM `populate`) inside one
database, and its own calls across services (`@nestjs/axios` or a `ClientProxy` of
`@nestjs/microservices`); DataLoader batches per request, mostly with GraphQL. The NestJS side
below is the best form: the join with `select` (only `id` and `name` of the branch), one batched
call for the models, a `Map`. The title names the pain; "lookup" and "ref" appear only inside
the card.

A list of 100 order lines of Velo (`@leyyo/test-velo`, `docs/velo.md` of leyyo/test-mono), each
with its bike model and branch; the models live in the catalog service.

```ts
// NestJS + TypeORM + @nestjs/axios: order-line.service.ts
const lines = await this.lines.find({
  relations: { branch: true },
  select: { id: true, quantity: true, modelId: true, branch: { id: true, name: true } },
  take: 100,
});
const ids = [...new Set(lines.map((l) => l.modelId))];
const { data } = await firstValueFrom(
  this.http.post<ModelLookupDto[]>(`${CATALOG_URL}/models/lookups`, { ids }),
);
const byId = new Map(data.map((m) => [m.id, m]));
return lines.map(({ modelId, ...l }) => ({ ...l, model: byId.get(modelId) }));

// the catalog service: models.controller.ts, its IdsDto and ModelLookupDto by hand
@Post('lookups')
lookups(@Body() { ids }: IdsDto): Promise<ModelLookupDto[]> {
  return this.models.find({ where: { id: In(ids) }, select: { id: true, name: true } });
}
```

```ts
// leyyo: order-line.ts
@Entity('velo.orders.OrderLine')
class OrderLine {
  @Field('object')
  @Relation(() => BikeModel)
  model!: { id: string }; // of the catalog service
  @Field('object')
  @Relation(() => Branch)
  branch!: { id: string };
  @Field('leyyo.core.Integer')
  quantity!: number;
}

// main.ts, once
lookupSources.remote(BikeModel, inject(BikeModelRemote));

// order-line.service.ts
const views = await lines.views(docs);
// [{ model: { id: 'corvelli-rondine', name: 'Rondine' },
//    branch: { id: 'velo-istanbul', name: 'Velo Kadıköy' }, quantity: 2 }, ...]
// a model that is gone: { id: 'corvelli-gheppio', name: '?corvelli-gheppio' }
```

The record stores a ref: only ids (`model: { id }`, nested ids such as `brand.country.id` for
filters and groups), no join. Going out, the refs become lookups (`{ id, name }`): each target
is read once for the whole list, all targets at the same time, so 100 lines cost two reads, one
per target (entity-mono `docs/design.md` 4.5). Reads by id within one tick are joined into one read,
so code that calls `find` in a loop gets DataLoader's batching without writing one. Lookups are kept
in a local cache of the process (5 min) and, opt-in, in a shared one
(`RelationSettings.sharedLookupCache`); with `lookupEvents` on, `{entity}.lookup-changed` clears both on
every pod of every service holding them. Names are never stale, since they are not stored;
a source that is missing, deleted or can't be read is `?{id}` instead of a failed answer, the same
in every case (whether it was deleted is not told outside; `views` of entity-mono's `repo.ts`).
Going in, only the first level's `id` is read; a name sent by the client is dropped and the
ref is built from the target's record (4.4). The lookup routes (`GET .../lookups` for a page with
a query, `POST .../lookups` for ids) are made from the entity, not written by hand (section 15).

Fair note: the idea has relatives (DDD's reference by identity, DataLoader, JSON:API
relationships, the lookups of ERPs); what is new is that it is a primitive of the framework, with
one shape, made routes and batching. A stored ref keeps the state of its day on purpose (a
sale keeps its brand's country). No "most developers get this wrong" line: the example shows it.

Corrected in the check (2026-11-19): the leyyo side had `@Infer()` with typed ref fields; no
entity is written with `@Infer` yet and an entity served over HTTP needs `@Field('object')` on its
relations (`leyyo.entity.http.missing-field-type`), so the card uses `@Field`. A missing source
had `isDeleted: true`; `views` answers only `?{id}`. The NestJS side gained `select` and a `Map`
(its best form) and the catalog's route. The Velo ids come from `veloModels` and `veloBranches`.
Later: the `@Infer` form of an entity, once `leyyo fill` covers entities.

### 45. Errors across services

Tags: `short-code` (`type-safety` left out: not a site tag).

Checked against NestJS 12.5 on 2026-11-20. The orders service of Velo answers that an order is
locked; the shop service that called it must react to that one error.

```ts
// NestJS + @nestjs/axios: orders.controller.ts (orders service)
throw new ConflictException(`Order ${orderId} is locked`, { errorCode: 'ORDER_LOCKED' });

// checkout.service.ts (shop service)
try {
  await firstValueFrom(this.http.post(`${ORDERS_URL}/orders/${orderId}/cancel`));
} catch (e) {
  if (isAxiosError(e) && e.response?.data?.errorCode === 'ORDER_LOCKED') { ... }
  throw e;
}
// e: AxiosError 'Request failed with status code 409', body:
// {"message":"Order order-1042 is locked","error":"Conflict","statusCode":409,"errorCode":"ORDER_LOCKED"}
// over a ClientProxy (RpcException): a plain object, `instanceof Error` is false
```

```ts
// leyyo: order-locked.error.ts (velo-orders-types, shared by orders and its callers)
@Fqn(FQN)
@ErrorDef({ message: 'Order {{orderId}} is locked' })
export class OrderLockedError extends ConflictError {}

// orders.controller.ts (orders service)
throw new OrderLockedError({ orderId });

// checkout.service.ts (shop service)
try {
  await orders.cancel({ orderId });
} catch (e) {
  if (e instanceof OrderLockedError) { ... }
  throw e;
}
```

The answer carries the error's name (its FQN, `velo.orders.OrderLockedError`), message and params
(`toPublicJSON`), never a code. The remote (`@Remote` of `@leyyo/http`) revives it through
`errorPool.find`, by FQN, then by class name, when the class is loaded in the caller (from the
service's types package) and has the answered status; otherwise the caller gets the status class
(`ConflictError`), and a name it does not know becomes a `BaseError` that keeps the name.
`@Throws(OrderLockedError)` on the route lists it in the contract and the API document; revival
does not depend on it. Tested in http-mono `remote.test.ts` `http-t176`.

Fair note: a Nest team can write one axios interceptor that maps `errorCode` to its own classes;
Nest has none, and a `ClientProxy` rejects with the plain object of the `RpcException`.

### 46. A typed client

Tags: `standardization` (`type-safety` left out: not a site tag).

Checked against NestJS 12.5 on 2026-11-20. The shop service of Velo reads an order from the orders
service; when the route or its answer changes, the caller should notice.

```ts
// NestJS + @nestjs/axios: orders.client.ts (shop service), the URL and OrderDto written again
@Injectable()
export class OrdersClient {
  constructor(private readonly http: HttpService) {}

  async one(orderId: string): Promise<OrderDto> {
    const { data } = await firstValueFrom(
      this.http.get<OrderDto>(`${ORDERS_URL}/orders/${orderId}`),
    );
    return data; // a cast: { total: 'twelve' } passes as a number
  }
}
```

```ts
// leyyo: orders.api.ts (velo-orders-types, shared by the server and its callers)
@HttpApi('/orders')
export class OrdersApi {
  @Get('/:orderId')
  @Input(OrderIdDto)
  @Output(OrderDto)
  @Throws(OrderLockedError)
  one(input: OrderIdDto): Promise<OrderDto> {
    return contract(input);
  }
}

// orders.controller.ts (orders service)
@Controller()
export class OrdersController extends OrdersApi {
  override one({ orderId }: OrderIdDto): Promise<OrderDto> { ... }
}

// orders.remote.ts (shop service)
@Remote({ baseUrl: () => config.get(OrdersConfig).baseUrl })
export class OrdersRemote extends OrdersApi {}

const order = await inject(OrdersRemote).one({ orderId: 'order-1042' });
```

The contract lives in `@leyyo/common-http`, which belongs to neither side; the server and the
remote read the same metadata at runtime, with no generation step. The input goes out through
`@Input`; an answer that does not match `@Output` is `HttpClientBodyError` (http-mono
`remote.test.ts` `http-t177`); an error answer comes back as its class (card 45); `@Version(2)`,
`@Timeout`, `@Retry` (idempotent methods only) and `@RemoteService` (one address, token and
circuit per service) sit on the same class.

Fair note: Nest 12.5 has no typed client of its own (`ClientProxy.send<TResult>` is a cast too).
nestia generates an SDK from the controllers (`npx nestia sdk`, a typia transform in the build);
`@ts-rest/nest` 3.52 declares Nest up to 11 and zod 3.

### 47. Correlation over a broker (dropped 2026-11-20)

The broker half of card 19. Nest 12.x carries metadata over every transport
(`ClientProxy#setOnDispatchHook`, `Server#setOnProcessingStartHook`, `ctx.getMetadata()`; run on
12.5.1 with nestjs-cls), so the id travels without payload fields; baggage with rules is card 21.

### 48. Event versions (dropped 2026-11-20)

Nest's Kafka transport sends and reads record headers (`emit(topic, { key, value, headers })`,
`KafkaContext.getMetadata()`), so a `data-version` header is one line on each side there too; a
leyyo listener also branches on `dataVersion` by hand (no handler per version). The rest (1 by
default, invalid versions dropped, the warning for a versioned topic) goes to the broker's
reference page.

### 49. Encrypted fields, per tenant, with keys that rotate

Tags: `security`, `short-code`.

Velo's purchasing service keeps its suppliers' IBANs (`velo.purchasing.Supplier`, one tenant per
chain); a backup, the cache or another tenant must never read them.

```ts
// NestJS + TypeORM: encrypted.transformer.ts
const key = Buffer.from(process.env.FIELD_KEY!, 'base64');
export const encrypted: ValueTransformer = {
  to: (v: string) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update(v, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
  },
  from: (v: string) => {
    /* the same, with createDecipheriv */
  },
};

// supplier.entity.ts
@Entity()
export class Supplier {
  @PrimaryColumn()
  id: string;
  @Column()
  tenantId: string;
  @Column({ type: 'text', transformer: encrypted })
  iban: string;
}

// supplier.service.ts
const supplier = await this.suppliers.findOneByOrFail({ id });
await this.cache.set(`supplier:${id}`, supplier);
// run on 12.5.1: tenant A's iban copied into tenant B's row reads in clear;
// the cache holds { ..., iban: 'TR469999900000000000001001' }
```

```ts
// leyyo: supplier.ts
@Entity('velo.purchasing.Supplier', { isolation: ['tenant'] })
export class Supplier {
  @Field('leyyo.core.PlainText')
  name!: string;
  @Field('leyyo.core.PlainText')
  @Encrypted()
  iban!: string;
}

// main.ts, once; PROTECT_MASTER_KEYS comes from the secrets
dataProtection.configure({ store: new EntityKeyStore() });
// the store and the cache hold a payload; another tenant's copy: ProtectedPayloadInvalidError
```

NestJS: one key from the environment for every tenant; a payload copied to another tenant reads,
and the cache holds the clear value. leyyo: a key ring that rotates every 90 days (made 2 days
before, old payloads keep reading), each payload bound to its entity, field and tenant; the store
and the cache hold only the payload.

Fair note: `prisma-field-encryption` rotates by a list of keys set by hand, with no tenant binding;
a TypeORM transformer sees only the value, not the row. An `@Encrypted` field cannot be filterable,
unique, searched or in a ref (`leyyo.entity.encrypted-field`); without `@leyyo/protect` set up
the start fails with `leyyo.entity.encrypted-without-protection`. Records in memory, views and
hooks hold the clear value.

Checked against NestJS 12.5.1 (2026-11-20; run with TypeORM 1.1.3, sql.js, cache-manager 7). On the
site (`encrypted-fields`).

### 50. Nested input, checked at every level (dropped 2026-11-21)

Dropped (the user, 2026-11-21, on the recommendation of the card checks): the format of the
validator cards was decided as three cards and a catalog (57, 59, 60 and `/stereotypes/validator/`),
all measured against Nest's zod path; this card measured Nest by its class path
(class-validator), and what it shows on the leyyo side, the type as the check at every level, is
card 55's point. The run is kept below for the full comparison.

Tags: `security`, `short-code`.

A Velo order arrives with its lines; one line has `quantity: 0` and an extra `admin` field. On the
class path (class-validator, still the documented default of Nest 12), a nested DTO is checked only
with both `@ValidateNested()` and `@Type(() => X)`; on the Standard Schema path (12.0) nesting is
the schema's, and this pitfall does not exist.

```ts
// NestJS + class-validator: create-order.dto.ts
export class OrderLineDto {
  @IsString()
  modelId: string;
  @IsInt()
  @Min(1)
  quantity: number;
}
export class CreateOrderDto {
  @IsString()
  branchId: string;
  @IsArray() lines: OrderLineDto[]; // @ValidateNested({ each: true }) @Type(() => OrderLineDto) forgotten
  @ValidateNested() address: AddressDto; // @Type(() => AddressDto) forgotten
}
// main.ts: app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
// run on 12.5.1:
// 201 {"branchId":"velo-istanbul","lines":[{"modelId":"corvelli-rondine","quantity":0,"admin":true}],"address":{}}
```

```ts
// leyyo: create-order.ts
@Fqn('velo.orders.OrderLine')
export class OrderLineDto {
  @Field('leyyo.core.PlainText')
  modelId!: string;
  @Field('leyyo.core.Integer')
  @Min(1)
  quantity!: number;
}
@Fqn('velo.orders.NewOrder')
export class CreateOrderDto {
  @Field('leyyo.core.PlainText')
  branchId!: string;
  @Field('velo.orders.OrderLine[]')
  lines!: OrderLineDto[];
  @Field('velo.orders.Address')
  address!: AddressDto;
}
// ValidationError: $.lines[0].quantity  leyyo.rule.Min  "Must be at least 1"
// admin: dropped, with a warning (undeclared input fields were dropped)
```

NestJS: one forgotten decorator lets a nested level through unchecked, extra fields included; a
missing `@Type` empties it silently. leyyo: the field's type is the check; every level is cast and
validated in one walk, problems at their path, and a `@Field()` without a type fails as the class
is defined (`leyyo.core.dto.no-type`).

Checked against NestJS 12.5.1 (2026-11-20; both sides run). Held with card 57: card 57 takes the
zod path as Nest's best form for rules, this card the class path; which one a validation card
compares with is decided with the format of the validator cards. It overlaps with card 55.

### 51. Standard decorators, no metadata flag

Tags: `modernity` (`cold-start` left out: the card shows nothing of the start; card 5 carries it.
Decided by Claude, 2026-11-20, user may revise).

`OrderService` needs `BranchService`; the import became `import type` (the autofix of
typescript-eslint's `consistent-type-imports` writes it), or the app runs with tsx.

```ts
// NestJS: order.service.ts (tsc, "emitDecoratorMetadata": true)
import type { BranchService } from './branch.service.js';
@Injectable()
export class OrderService {
  constructor(private readonly branches: BranchService) {}
}
// run on 12.5.1, at start:
// Nest can't resolve dependencies of the OrderService (?). Please make sure that the argument
// Function at index [0] is available in the AppModule module.
// with tsx (esbuild), a regular import: a warning at start, then branches is undefined:
// The OrderService has no decorator metadata, so nothing says what to inject as the argument at
// index [0], and it will be undefined.
```

```ts
// leyyo: order.service.ts (TC39 decorators, no compiler flag)
import { BranchService } from './branch.service.ts';
@Injectable()
export class OrderService {
  private readonly branches = inject(BranchService);
}
// with import type, tsc refuses: TS1361 'BranchService' cannot be used as a value because it was
// imported using 'import type'.
```

NestJS: injection by constructor type needs `emitDecoratorMetadata`, a legacy flag; a type-only
import fails at start, and tsx and esbuild leave the dependency undefined (12.4.1 warns).
leyyo: standard decorators and `inject()`; the mistake is a compile error, and tsc and esbuild
(tsx, Vite) run it with no setting (SWC with `decoratorVersion: '2022-03'`).

Checked against NestJS 12.5.1 (2026-11-20; both sides run, tsx 4). On the site
(`standard-decorators`).

### 52. One instance per call, ended with the call

Tags: `short-code` (`performance` left out: not a site tag, no speed claims before todo [78]).

Velo's orders service opens a tenant's connection on first use in a call, commits on success,
rolls back on failure and releases it after the answer; `OrderRepository` and `OrderService` stay
singletons.

```ts
// NestJS + nestjs-cls: tenant-connection.ts
@InjectableProxy() // Scope.REQUEST instead rebuilds the controller, OrderService and
export class TenantConnection {
  // OrderRepository on every request (run: 3 requests, 3 of each)
  constructor(@Inject(CLS_REQ) req: Request) {
    /* ... */
  }
}

// tenant-connection.interceptor.ts: the ends by hand, registered as APP_INTERCEPTOR
@Injectable()
export class TenantConnectionInterceptor implements NestInterceptor {
  constructor(private readonly db: TenantConnection) {}
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      concatMap(async (v) => {
        await this.db.commit();
        return v;
      }),
      catchError((e) => from(this.db.rollback()).pipe(concatMap(() => throwError(() => e)))),
      finalize(() => void this.db.release()),
    );
  }
}
```

```ts
// leyyo: tenant-connection.ts
@Injectable({ scope: 'call' })
export class TenantConnection implements CallScoped {
  async complete() {
    await this._tx?.commit();
  }
  async fail() {
    await this._tx?.rollback();
  }
  async release() {
    this._conn?.release();
  }
}

// order.repository.ts: a singleton
@Injectable()
export class OrderRepository {
  @Inject(TenantConnection)
  accessor db!: TenantConnection; // the instance of the current call
}
```

NestJS: `REQUEST` scope bubbles up and rebuilds the chain per request; nestjs-cls proxy providers
keep singletons, and commit, rollback and release are an interceptor of your own. leyyo: built in;
`complete`, `fail` and `release` run with the call's outcome on HTTP, gRPC, WebSocket, broker and
scheduler calls; a call that never reads it creates nothing; a singleton that would keep it
(`inject()`) is `leyyo.core.di.call-scope-captured`.

Fair note: `@nestjs-cls/transactional` gives `@Transactional()` per method for database
transactions; the card is about any resource of a call.

Checked against NestJS 12.5.1 (2026-11-20; `Scope.REQUEST` and nestjs-cls 7 proxy run). On the
site (`call-scope`).

### 53. Turn a route off, without a deploy

Tags: `operations`.

Checked against NestJS 12.5.1 on 2026-11-20 (run). Nest has no maintenance switch; its best form
is a feature flag on the route, OpenFeature's `@openfeature/nestjs-sdk` 0.2.7 (its peer range ends
at Nest 11; it runs on 12.5.1). Run: 200, then with the flag off
`503 {"message":"Rentals are under maintenance","error":"Service Unavailable","statusCode":503}`,
no `Retry-After`.

```ts
// NestJS + @openfeature/nestjs-sdk: app.module.ts
OpenFeatureModule.forRoot({ defaultProvider: flagProvider }); // flagd, LaunchDarkly, ...

// rental.controller.ts
@Controller('rentals')
@RequireFlagsEnabled({
  flags: [{ flagKey: 'rentals-on', defaultValue: true }],
  exception: new ServiceUnavailableException('Rentals are under maintenance'),
})
export class RentalController {}
// a route without its flag can't be turned off; no end time, no Retry-After, no single pod
```

```dotenv
# leyyo: .env
SERVER_MAINTENANCE_CAN_SWITCH_FROM_HUB=true
```

```json
// http.maintenance-on, sent by the central application through the hub
{
  "service": "velo-rental",
  "controller": "velo.rental.RentalController",
  "reason": "dock firmware update",
  "until": "2026-11-21T14:00:00Z"
}
```

No code on the routes: the central application turns routes off by controller FQN, method, path,
service or pod (`httpMaintenance` of `@leyyo/server`). A route that is off answers 503
`leyyo.http.RouteMaintenanceError` ("The route is off for maintenance") with `reason` and `until`
in its params and `Retry-After` in seconds, and is on again at `until` by itself; an
`http.maintenance-off` lifts it earlier. Leyyo's own routes (probes, metrics) are never off.
Commands are bounded (at most 1,000 kept, a page over 64 KiB refused) and signed with
`HUB_SIGNING_KEY` (Ed25519) when it is set. The sending side today is any publisher on the hub
(the HTTP hook server of leyyo/playbook-mono); a panel of its own is not built. On the site
(`maintenance-switch`).

### 54. A long job and the shutdown that kills it

Tags: `operations` (`guidance` left out on the site).

Checked against NestJS 12.5.1 on 2026-11-20 (run, @nestjs/schedule 12.0.4). With
`waitForCompletion: true` Nest's shutdown waits for a running cron job (a 3 s run ended before
`onApplicationShutdown`); without it the run was cut at SIGTERM. The wait has no bound of its own:
the bound is `terminationGracePeriodSeconds` of the Helm chart, which knows nothing of the job.

```ts
// NestJS + @nestjs/schedule: stock-sync.job.ts
@Cron('*/15 * * * *', { waitForCompletion: true })
async sync() {
  // up to 60 s
}

// main.ts
app.enableShutdownHooks();
```

```yaml
# values.yaml
terminationGracePeriodSeconds: 30 # SIGKILL in the middle of the run; nothing says so
```

```ts
// leyyo: stock-sync.scheduler.ts
@Scheduler({ pattern: '*/15 * * * *' })
export class StockSyncScheduler extends BaseScheduler<{ synced: number }> {
  override async run(ctx: SchedulerContext): Promise<{ synced: number }> {
    // stops when ctx.signal is aborted at shutdown
  }
}

// main.ts
import '@leyyo/app-infra';
```

```text
warn leyyo.infra.Shutdown: a drain takes longer than the force exit allows
{ owner: 'scheduler', needMs: 60000, forceExitAfterMs: 10000,
  fix: 'Set INFRA_FORCE_EXIT_AFTER_MS=65000 and the Kubernetes terminationGracePeriodSeconds
        above 70, or shorten the drain of scheduler.' }
```

The scheduler tells the core how long its drain takes (`drainNeeds.need('scheduler', ms)`: the
wait for running runs, `SCHEDULER_SHUTDOWN_WAIT_MS`, plus the retries of their final records,
60 s by default); `@leyyo/app-infra` checks it against its force exit when the application gets
ready and warns once, with the values to set. At shutdown the runs' `ctx.signal` is aborted and
they get the wait; the stop has a known upper bound (card 31). A service with a long drain of its
own tells it the same way: `drainNeeds.need('report-export', 45_000)`. On the site
(`drain-time`).

### 55. A schema that checks nothing

Tags: `security`.

Checked against NestJS 12.5.1 on 2026-11-20 (run, zod 4). `@Body({ schema })` only hands the
schema to the pipes; without `StandardSchemaValidationPipe` (global or on the parameter) it checks
nothing, and nothing warns at start. Run: `POST /rentals {"modelId":"volthra-reiger","riderAge":17}`
answered 201 with the body as sent, extra fields included; with the pipe, 400
`["riderAge: Too small: expected number to be >=18"]`. The same holds for class-validator DTOs
without `ValidationPipe`.

```ts
// NestJS + zod: rental.controller.ts
const RentalSchema = z.object({ modelId: z.string(), riderAge: z.int().min(18) });

@Post()
create(@Body({ schema: RentalSchema }) rental: z.infer<typeof RentalSchema>) {
  return this.rentals.start(rental);
}

// main.ts: forgotten
// app.useGlobalPipes(new StandardSchemaValidationPipe());
```

```ts
// leyyo: rental.dto.ts
export class RentalDto {
  @Body()
  @Field('leyyo.core.PlainText')
  modelId!: string;
  @Body()
  @Field('number')
  @Integer({ min: 18 })
  riderAge!: number;
}

// rental.controller.ts
@Post()
@Input(RentalDto)
create(rental: RentalDto) {
  return this.rentals.start(rental);
}
```

The input of a handler is checked by its type, with nothing to register: `riderAge: 17` answers
422 `leyyo.core.ValidationError` with the item `leyyo.core.RuleViolationError`
("Must be an integer from 18 to any", path `$.riderAge`), and an undeclared field is dropped with
a warning naming it, logged at most once a minute per DTO class and side, not at each request.
On the site (`schema-checks-nothing`).

### 56. Once per call, only when it is used

Tags: `observability`, `short-code`.

Checked against NestJS 12.5.1 on 2026-11-20 (run, nestjs-cls 7.0.2). nestjs-cls has a per-call
value: a proxy factory provider (`ClsModule.forFeatureAsync`). It is resolved when the context
starts, for every request: 3 requests, 1 of them reading it, loaded the permissions 3 times. Its
store starts empty (`cls.get()` is `{}`); an id only with `generateId`, the request only with
`saveReq`. Own fields with rules are cards 20 and 21.

```ts
// NestJS + nestjs-cls: app.module.ts
ClsModule.forRoot({ global: true, middleware: { mount: true, generateId: true } }),
ClsModule.forFeatureAsync({
  provide: PERMISSIONS,
  imports: [StoreModule],
  inject: [ClsService, PermissionStore],
  useFactory: (cls: ClsService, store: PermissionStore) => store.load(cls.get('userId')),
}),

// order.service.ts
constructor(@Inject(PERMISSIONS) private readonly permissions: Permissions) {}
```

```ts
// leyyo: permissions.ts
const PERMISSIONS = token<Promise<Permissions>>('velo.orders.Permissions');
export const permissions = () => asl.memo(PERMISSIONS, () => permissionStore.load(caller.userId));

// order.service.ts
const granted = await permissions(); // anywhere in the call
```

```json
// a log line of the call, with no code
{
  "message": "listing orders",
  "context": { "kind": "http", "contextId": 1, "correlationId": "ddff884b-…" },
  "attributes": {
    "code.function.name": "velo.orders.OrderController.uses",
    "http.request.method": "GET",
    "http.route": "/orders/uses"
  }
}
```

`asl.memo` computes a value the first time a call asks for it and keeps it for that call's
context: 1 load for 3 requests, 1 of them reading it; parallel readers share the pending promise,
a rejected one is computed again. Every call (HTTP, events, cron, ...) starts with its default
fields: kind, context id, correlation id, the handler (`callHandler`) and the transport's fields
(`http.route`, `messaging.destination`, ...), and every log line carries them. nestjs-pino adds
`req` (id, method, url) to the log lines of HTTP calls. `caller` is the `defineAslRules` facade
of cards 20 and 21. On the site (`memo-per-call`).

### 57. Formats that arrive checked and in one form

Tags: `short-code`, `standardization`.

A Velo customer asks for a refund: an email, how many bikes, a reason and a Turkish IBAN, typed as
`tr33 0006 1005 1978 6457 8413 26`. The NestJS side is its best form for rules written once, a zod
schema on `@Body({ schema })` (Nest 12.0); zod 4.6 has `z.iban()`, but it refuses the IBAN with
spaces or in lower case and takes no country, so the schema normalizes and checks the country first.

```ts
// NestJS + zod: refund-request.ts
const iban = z
  .string()
  .transform((s) => s.replace(/\s+/g, '').toUpperCase())
  .pipe(z.iban())
  .refine((s) => s.startsWith('TR'), 'Must be a Turkish IBAN');

export const RefundRequest = z.object({
  email: z.email(),
  quantity: z.int().min(1).max(9),
  reason: z.string().trim().max(80),
  iban,
});
export type RefundRequestDto = z.infer<typeof RefundRequest>; // iban: string
```

```ts
// NestJS: refund.controller.ts (StandardSchemaValidationPipe registered in main.ts)
@Post()
create(@Body({ schema: RefundRequest }) input: RefundRequestDto) { ... }
// input.email: 'Defne.Yildirim@MAIL.example', as sent
```

```ts
// leyyo: refund-request.ts
import type { Email, Iban, Integer, PlainText } from '@leyyo/rule-types';

export interface RefundRequest {
  email: Email;
  quantity: Integer<{ min: 1; max: 9 }>;
  reason: PlainText<{ max: 80 }>;
  iban: Iban<{ countries: ['TR'] }>;
}
```

```ts
// leyyo: refund.controller.ts
@Post()
create(input: RefundRequest): Promise<Refund> { ... }
// input.iban: 'TR330006100519786457841326', input.email: 'Defne.Yildirim@mail.example'
```

Result lines: NestJS, "one schema; normalizing and the country are your code, the email stays
as sent, the type is a plain string"; leyyo, "formats as types; Email, Iban, Phone, IsoDate and
Uuid arrive in one form, and a plain string doesn't compile into an Iban" (only those five have a
canonical pipe; the other 36 format types only check).

Checked against NestJS 12.5.1 (2026-11-20, run). Class path: `@IsIBAN()` lets
`tr33 0006 1005 1978 6457 8413 26` through and keeps it as sent; zod refuses `' Defne…'` with a
leading space (`email: Invalid email address`), leyyo trims it. leyyo run through `parseInput`
(same values): `TR330006100519786457841326`, `Defne.Yildirim@mail.example`, `Wrong size`.
The interface needs `leyyo extract` (the handler reads its signature from `types.json`); on a `@Field`
class the options go to the decorator (`@Field('leyyo.core.Integer') @Integer({ min: 1, max: 9 })`).
Canonical pipes exist for `Email`, `Iban`, `PhoneNumber`, `IsoDate` and `Uuid`; the other formats
only check. Besides the 41 format types, `@leyyo/rule-types` has a tag for each of the 158 rules
(`string & leyyo.MaxLength<80>`). The claim "decorators vs types" alone was dropped with cards 6
and 37; typia/nestia check TypeScript types too (full comparison). Of the format checks only
IMEI is missing in class-validator; the others match it one for one. On the site (`formats`), one
of the three validator cards (the user, 2026-11-20: "3 cards and a catalog"; with 59 and 60).

### 58. Every pipeline in its stage (dropped 2026-11-20)

Tags: `standardization`, `short-code`.

Dropped: no real difference is left against NestJS 12.5.1. Run: class-transformer's
`@Transform(fn, { toClassOnly: true })` trims before class-validator checks
(`"reason":"Wrong size"`) and `@Transform(fn, { toPlainOnly: true })` with
`ClassSerializerInterceptor` masks the answer (`"iban":"TR33******************1326"`); on the zod
path the chain sets the stage (`z.string().trim().max(10).transform(...)`: trim, check, then
change). leyyo's pipe modes are five (`beforeCast`, `beforeValidate`, `afterValidate`, `response`,
`log`; run: `TR330006100519786457841326` in, `TR33****1326` answered, `**********************1326`
logged), but the answer is card 18's ground (dropped) and the log copy is card 15. The pipelines go
to a reference page of the docs.

### 59. String rules as types

Tags: `short-code`, `standardization`.

A Velo rider reviews a Corvelli Rondine: the title is one line of at most 8 words, without white
space at either end; the body is 5 to 50 words on at most 5 lines, with no empty line and no tab.
The NestJS side is its best form for rules written once, a zod schema on `@Body({ schema })`
(Nest 12.0); neither zod nor class-validator has a line or word rule.

```ts
// NestJS + zod: create-review.ts
const words = (s: string) => s.split(/\s+/).filter((w) => w !== '').length;
const lines = (s: string) => s.split(/\r\n|\r|\n/);

export const CreateReview = z.object({
  title: z
    .string()
    .refine((s) => s.trim() === s, 'Must have no white space at the start or end')
    .regex(/^[^\r\n]*$/, 'Must be a single line')
    .refine((s) => words(s) <= 8, 'Must have at most 8 words'),
  body: z
    .string()
    .refine((s) => words(s) >= 5, 'Must have at least 5 words')
    .refine((s) => words(s) <= 50, 'Must have at most 50 words')
    .refine((s) => lines(s).length <= 5, 'Must have at most 5 lines')
    .refine((s) => lines(s).every((l) => l.trim() !== ''), 'Must not contain empty lines')
    .regex(/^[^\t]*$/, 'Must not contain tabs'),
});
export type CreateReviewDto = z.infer<typeof CreateReview>;

// review.controller.ts (StandardSchemaValidationPipe registered in main.ts)
@Post()
create(@Body({ schema: CreateReview }) input: CreateReviewDto) { ... }
```

```ts
// leyyo: create-review.ts
import type { leyyo } from '@leyyo/rule-types';

export interface CreateReview {
  title: string & leyyo.IsTrimmed & leyyo.SingleLine & leyyo.MaxWords<8>;
  body: string &
    leyyo.MinWords<5> &
    leyyo.MaxWords<50> &
    leyyo.MaxLines<5> &
    leyyo.NoEmptyLines &
    leyyo.NoTabs;
}

// review.controller.ts
@Post()
create(input: CreateReview): Promise<Review> { ... }
```

Checked against NestJS 12.5.1 (2026-11-20, run; zod 4.6.7, class-validator 0.15.1). zod refuses
`' Rondine after\n800 km '` / `'Light frame.\n\nGreat\tbrakes.'` on five points worded as the
schema writes them; class-validator can only say `title must match /^\S(?:[^\r\n]*\S)?$/ regular
expression` and has no word or line count without a custom `@Validate` constraint. leyyo: `leyyo
gen` (`generateTypes`, run) records the tags as the field's rules; `parseInput` on that record and
on the `@Field` class form (`@Field('string') @IsTrimmed() @SingleLine() @MaxWords(8)`) refuses
the same five paths; the handler that reads its signature from `types.json` was not run. The ten
checks (`IsTrimmed`, `SingleLine`, `Multiline`, `NoTabs`, `NoWhitespace`, `NoEmptyLines`,
`MinLines`, `MaxLines`, `MinWords`, `MaxWords`) refuse and never change the text; a pipe tag
(`leyyo.Trim`, `leyyo.RemoveTabs`, `leyyo.StripEmptyLines`) changes it, as zod's `.trim()` does.
`Cased<'kebab'>` (`leyyo.text.IsCase`) checks a case. `SingleLine`, `NoTabs` and `IsTrimmed` also
write a `pattern` into OpenAPI; word and line counts write none. Covers `leyyo.rule.IsTrimmed`,
`SingleLine`, `MaxWords`, `MinWords`, `MaxLines`, `NoEmptyLines`, `NoTabs`; closest tests:
rule-mono validator `rule-t155`-`rule-t157`, cli-mono gen `cli-t313`, core infer `common-t754`. On the
site (`string-rules`).

### 60. One of two, never both

Tags: `short-code`, `standardization`.

A Velo customer gets a rental deposit back, to a saved card or to an IBAN: exactly one of the two.
The NestJS side is its best form, a zod schema on `@Body({ schema })`; class-validator has no rule
for a whole DTO, and zod checks an object only through a refine written by hand.

```ts
// NestJS + zod: refund-target.ts
export const RefundTarget = z
  .object({ cardId: z.string().optional(), iban: z.string().optional() })
  .refine((o) => o.cardId !== undefined || o.iban !== undefined, 'Give a cardId or an iban')
  .refine(
    (o) => o.cardId === undefined || o.iban === undefined,
    'Give a cardId or an iban, not both',
  );
export type RefundTargetDto = z.infer<typeof RefundTarget>;
```

```ts
// leyyo: refund-target.ts
import type { leyyo } from '@leyyo/rule-types';

export interface RefundTarget
  extends leyyo.RequiresAny<['cardId', 'iban']>,
    leyyo.BanKeysEvery<['cardId', 'iban']> {
  cardId?: string;
  iban?: string;
}

// refund.controller.ts
@Post()
create(input: RefundTarget): Promise<Refund> { ... }
// {} → 422 at $: Must have one of the keys cardId, iban
```

Checked against NestJS 12.5.1 (2026-11-20, run). class-validator: `registerDecorator` needs a
`propertyName`, so there is no class-level rule; with `@ValidateIf` on each field `{}` gives
`cardId must be a string`, `iban must be a string`, and a body with both keys answers 201. zod
answers the texts of its refines. leyyo: `leyyo extract` (run) records the two tags as rules of the
record; `parseInput` on that record and on the class form (`@RequiresAny(['cardId', 'iban'])
@BanKeysEvery(['cardId', 'iban'])`) gives `Must have one of the keys cardId, iban` for `{}` and
`Must not have all of the keys cardId, iban` for both; the handler step was not run. The rules
look at which keys are present, not at their values, and run on the parsed DTO: an undeclared key
(a client sending `price`) is already dropped (or refused with `leyyo.Strict`), so `BanKeysAny` is
for declared optional fields. Fair note: leyyo has no rule that compares two fields (`confirm`
equals `password`, `end` after `start`); that is a validator of your own with
`targets: ['field', 'class']`, as a refine is in zod. Covers `leyyo.rule.RequiresAny`,
`leyyo.rule.BanKeysEvery`; closest tests: rule-mono validator `rule-t197`, `rule-t198`, cli-mono gen
`cli-t318`, core infer `common-t761`. On the site (`cross-field-keys`).

### 61. A value that travels with the call

Tags: `short-code`, `security`.

Drawn 2026-11-21 (the user: "propagate: bu müthiş oldu"). The tenant of a call in the rentals
service reaches the pricing service it calls. NestJS (12.6.0, nestjs-cls 7.0.2, @nestjs/axios
12.0.2; both services run, the value arrived): in every service, a `ClsModule` middleware reads the
header into the store and an axios interceptor writes it into every outgoing request; messages, a
check of who may set it and personal data are left to own code. leyyo: `propagate: true` on the
field of the context; HTTP clients, gRPC and messages carry it in `baggage`, a `pii` field never
leaves, and the other side reads it only from a trusted kind of call (`PROPAGATION_TRUSTED_KINDS`).
Sample `common#13` (core `propagation.test.ts` common-t929). On the site (`propagate`); the page
`/platform/carrying-values/` shows the whole flow.

### Proposals left out

- Masked ids (`@leyyo/util-cloak`): sqids does the same well; the difference is small.
- The startup report (`provider.report()` / `print()`): one log line of the providers per area;
  too little for a card.

### More candidates

Examples where the difference shows at a glance, from the `use-cases.md` files of the leyyo
repositories; not drawn yet.

The rows of 2026-11-20 were drawn as cards 45 to 58 the same day. The validators and the pipelines
get one card each at most (the user, 2026-11-20: the details of every validator and every
pipeline go to reference pages of the docs); the format of the validator cards (one per family or
a catalog page) is being decided from the inventory of the validators.

| Candidate                                                | NestJS                                                 | leyyo                          | Tags          |
| -------------------------------------------------------- | ------------------------------------------------------ | ------------------------------ | ------------- |
| A client that went away (planned, server-mono todo [27]) | the handler listens to the raw request's `close` event | an abort signal on the request | `performance` |

## Before publishing

The check of 2026-11-20 against NestJS 12.5.1 ran every NestJS example with an observable claim
and copied its texts; the cards record what was run. What is left:

- Cards that wait, with what they wait on: 2 and 12 (redrawn 2026-11-20; their todos [127] and
  [132] are built, they go on the site once common-mono is published), 25 (the text server), 39
  (`leyyo convert nest`, being built); 5b and a relation by FQN as before. 23 and 24 are on the
  site (the hook server of leyyo/playbook-mono got its errors and logger modules).
- Card 10 stays off the site (a weak `cold-start` claim, no speed claims before todo [78]); 13,
  26, 31 and 33 are on the site with the new site tag `operations` ("Calm in production"), 41 with
  `standardization` (decided by Claude, 2026-11-20, user may revise).
- Not built yet, needed by a card: `@Inject()` without a key filled by `leyyo fill` (cards 8, 9:
  they write the key today); `@Infer` on an entity (cards 3, 5); `@Relation` by FQN.
- Round 3 (2026-11-20): cards 45, 46, 49, 51 to 56 drawn and put on the site (37 cards); 47, 48
  and 58 dropped; 50 and 57 wait for the format of the validator cards (the inventory of the 122
  validators, 2026-11-20). Decided since: 57 is on the site, 50 dropped (2026-11-21). Card 19
  rechecked after Nest 12's dispatch hooks: rewritten, off the landing page, replaced there by 22.
- Recheck every card when a new minor release of NestJS comes out. Done for 12.6.0 on 2026-11-21:
  its release notes change no NestJS side of a card (graceful shutdown of WebSocket and gRPC,
  `DiscoveryService` and `@Res` fixes, the app type of `NestFactory.create`); cards 15 and 41 were
  run again on 12.6.0 and card 15 now shows Nest's own `ConsoleLogger` redact; card 61 was drawn on
  12.6.0. Every card says "checked against NestJS 12.6".

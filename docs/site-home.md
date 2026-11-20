# The home page of the site

The home page of `leyyo.net` (todo [22]), talked over with the user on 2026-11-18. The site and
its tooling are in `docs/products.md`; this file holds what the home page shows: its structure and
the comparisons with NestJS, card by card.

## Decisions and proposals

- Domain: `leyyo.net` (the user, 2026-11-18: to be bought). `leyyo.com` and `leyyo.dev` are worth
  checking first, to keep them from others.
- Tooling (proposed by Claude; built on it with the user's go-ahead, 2026-11-18): Starlight (Astro) for `leyyo.net` and
  `docs.leyyo.net`; the products (radar, studio, market, portal) stay Angular. A docs site is
  static pages from Markdown: Starlight brings search (Pagefind), dark mode, i18n, "edit this page"
  and code blocks; Angular would need all of them written. The versions of the docs come from one
  source (see "Versions of the docs" below). The project is leyyo/site, one project of type
  `x-site`, not a monorepo.
- Static site (the user, 2026-11-18): pages are HTML made at build time, with no database, cache
  or template engine at runtime. Content changes through a pull request; CI builds and publishes.
  The comparison cards are one data file read by the landing page and the full comparison; search
  is a static Pagefind index; the tag filter is a small script. Anything dynamic (a newsletter,
  download counts, feedback) goes to a small leyyo service on `api.leyyo.net`.
- Hosting: Cloudflare (the user, 2026-11-18). Set up 2026-11-19 as Workers Builds, not Pages: the
  Worker `leyyo-site` serves `dist/` as static assets (`wrangler.jsonc`), built on Node.js 24
  (`NODE_VERSION`), at `leyyo-site.mustafayelmer.workers.dev` until the domain is connected. `leyyo.net` and
  `docs.leyyo.net` are its custom domains.
- The look: the brand of `docs/brand/` (Jost, blue `#4F46E5` / `#818CF8`, turquoise `#14B8A6` /
  `#5EEAD4`), a hero with the motto, then the comparison cards, then a link to the full comparison
  (`docs.leyyo.net/nestjs`, made from `docs/nestjs-comparison.md`).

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
- The build makes one route per line and page: `docs.leyyo.net/v2/...`, `docs.leyyo.net/v3/...`;
  the routes without a line (`docs.leyyo.net/...`) are the `current` line. A line only gets the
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

## The landing page

Drawn with the user on 2026-11-18, in this order:

1. The bar: the logo, Docs, Guides, "vs NestJS", search.
2. The hero: the motto on two lines, one sentence ("The same service as in NestJS, with less to
   write, less to remember, and nothing left to chance in production."), "Get started" and "Side by
   side with NestJS".
3. **Who are you?** (the user, 2026-11-19; it replaced "What matters" on the landing page). Four
   answers, each with a sentence, its next steps (only pages that exist) and the cards of its tags
   (any of them); the choice goes into the address (`leyyo.net/?for=serverless`). An answer whose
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
   and do the same. The choice goes into the address (`leyyo.net/#security`), so a link opens the
   page on that tag; without a choice every card shows.

4. The cards, the strongest first: personal data (15), one correlation id (19), relations (44,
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

| Stereotype    | What it is (its description in the code)                | Cards                  | Gap                                            |
| ------------- | ------------------------------------------------------- | ---------------------- | ---------------------------------------------- |
| `service`     | A class the container creates                           | **8**, **9**, 10       |                                                |
| `host`        | A class that holds endpoints of one context             | **17**                 |                                                |
| `provider`    | A provider of an area; the area is its sub-kind         | **17**, **35**         |                                                |
| `dto`         | A class whose fields carry types and rules              | 2, **3**               |                                                |
| `type`        | A type usable in type expressions by its FQN            | 2, **5**               |                                                |
| `enum`        | An enum with an FQN                                     | **5**                  | texts of an enum's values                      |
| `literal`     | A list of allowed values with an FQN                    | none                   | **no card**: literals over enums, their texts  |
| `config`      | A config section read from the environment and files    | **13**, **26**         |                                                |
| `settings`    | Tuning values with defaults in code, never from the env | none                   | **no card**: changed while running from a file |
| `error`       | An error class                                          | 12, **14**, 23         | errors across services (cand.)                 |
| `decorator`   | A decorator definition                                  | **41**                 |                                                |
| `validator`   | A validator of DTO fields                               | **40**                 | every validator (cand.)                        |
| `pipe`        | A pipe of DTO fields                                    | **15**                 | every pipeline by stage (cand.)                |
| `enricher`    | Middleware that writes into the call context            | **20**, **21**         |                                                |
| `check`       | Middleware that answers yes or no                       | none                   | **no card**                                    |
| `interceptor` | Middleware that wraps the handler                       | **7**                  |                                                |
| `rule`        | A class rule that builds a base class                   | **40**                 |                                                |
| `asl`         | A set of call context fields                            | **19**, **20**, **21** | default fields, own fields, memo (cand.)       |
| `unit`        | A unit of the catalog, loaded on demand                 | 10                     | none on the site                               |
| `overrider`   | A class that replaces another one                       | **42**                 |                                                |

### Transports and their contract

| Package              | Stereotypes                                 | Cards                | Gap                                  |
| -------------------- | ------------------------------------------- | -------------------- | ------------------------------------ |
| leyyo/common-http    | `contract`                                  | **3**, **34**        | typed client (cand.)                 |
| leyyo/server         | `controller`                                | **3**, **7**, 24, 31 |                                      |
| leyyo/http-mono      | `remote`                                    | **44**               | typed client, errors across services |
| leyyo/graphql-mono   | `resolver`                                  | none                 | **no card**                          |
| leyyo/grpc-mono      | `grpc-controller`                           | none                 | **no card**                          |
| leyyo/websocket-mono | `ws-controller`                             | none                 | **no card**                          |
| leyyo/broker-mono    | `broker`, `producer`, `listener`            | **19**, **33**       | event versions (cand.)               |
| leyyo/pubsub-mono    | `pubsub`, `publisher`, `subscriber`         | none                 | **no card**                          |
| leyyo/mqtt-mono      | `mqtt`, `mqtt-publisher`, `mqtt-subscriber` | none                 | **no card**                          |
| leyyo/queue-mono     | `queue`, `dispatcher`, `worker`             | none                 | **no card**                          |
| leyyo/scheduler-mono | `scheduler`                                 | none                 | **no card**; drain time (cand.)      |
| leyyo/cqrs-mono      | `command-handler`, `query-handler`          | none                 | **no card**                          |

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

A virtual stereotype: the FQN without its last segment (`com.velo.sales` for
`com.velo.sales.OrderLine`). Namespaces nest (`com.velo` holds `com.velo.sales`, which holds the
object `com.velo.sales.OrderLine`), like Java packages or C# namespaces, and objects are classified
under their namespace. It is not TypeScript's `namespace` keyword; nothing of it is in the code.
The name was the user's choice over "package", which collides with the npm package.

- In code today: `defineNamespace('com.velo.sales')` in `src/namespace.ts` is the project's root, and
  `FQN.sub('orders')` a narrower namespace (`com.velo.sales.orders`); `@Fqn(FQN)` adds the class
  name. These only build names: the registry keeps no list of namespaces and has no query by
  prefix.
- todo [59] (the object catalog) gets the namespace level: the list of namespaces and queries by
  prefix.
- todo [60] (namespaces in portal, `docs/products.md`): an account owns a root namespace
  (`com.acme`, like Maven's `groupId`) and may delegate one below it; the root is the top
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

> Waits (2026-11-20) for todo [127]: `routesOf` of `@leyyo/common-http`, which OpenAPI
> (leyyo/doc-mono) and `@Remote` read, takes only `@Input` / `@Output`, not the signature recorded
> in `types.json`; a signature-only route is documented as `204 Done`. Until it reads the signature,
> the leyyo side needs `@Output(...)` and the card shows one decorator against two. Checked against
> NestJS 12.5.1: on the Standard Schema path a schema function checks and documents the items.

Every list answers a page of orders. Check the items, document them.

```ts
// NestJS 12 + zod: a schema function, two decorators per route
const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.int() });
const OrderPage = pageOf(orderSchema);

@Get()
@SerializeOptions({ schema: OrderPage }) // checks the items (StandardSchemaSerializerInterceptor)
@ApiOkResponse({ standardSchema: OrderPage }) // documents them
list(): Promise<z.infer<typeof OrderPage>> { ... }
// The class path (class-validator, @ApiExtraModels + getSchemaPath + allOf) checks no items.
```

```ts
// leyyo: the signature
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
// leyyo gen records Page<OrderDto>; cast, validation and the output whitelist read it.
```

Note under the card: `leyyo gen` reads the types once, at build time, into `types.json`; a
controller without an FQN gets no record (no warning yet).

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

@Entity('com.acme.orders.Order')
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

export interface Order extends leyyo.Entity<'com.acme.orders.Order'> {
  status: OrderStatus & leyyo.Filterable;
  total: Integer & leyyo.Filterable & leyyo.Sortable;
}
```

```js
// leyyo: order.js after tsc
export {};
```

What it needs: tags for every entity marker (`leyyo.Entity<fqn>`, `leyyo.Filterable`,
`leyyo.Sortable`, relations as `leyyo.Ref<'fqn'>`, ...), `leyyo gen` reading them,
`EntityApi<Order>('com.acme.orders.Order')` and the repository taken by FQN, records as plain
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
  @Inject(KNEX) accessor db!: Knex;
  @OnShutdown() close() {
    return this.db.destroy();
  }
}

// order.repo.ts
@Injectable()
export class OrderRepo {
  @Inject(KNEX) accessor db!: Knex;
  @Inject(S3Client) accessor s3!: S3Client;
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
  @Inject(PaymentService) accessor payments!: PaymentService;
}

// payment.service.ts
@Injectable()
export class PaymentService {
  @Inject(lazyRef(() => OrderService)) accessor orders!: OrderService;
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

const Service = (await catalog.resolve('velo.orders.ReportService')) as typeof ReportService;
return container.get(Service).build();
// The unit's hooks run: @OnBootstrap and @OnReady when it loads, @OnShutdown at stop.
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
    why:   Each class needs the other to be created first, so neither can be; a lazy accessor reads its dependency on first use, after both exist.
    fix:   In one of the classes (B), take the other as a lazy accessor instead of a constructor-time value:
           @Inject(A) accessor other!: A;
           or move what both use into a third class.
```

### 12. Errors that tell you the fix

Tags: `guidance`.

> Waits: leyyo checks an `@Inject` accessor's key on its first read, not at start, so a missing
> provider shows up later than in Nest. The card comes back with a check of the accessor keys at
> the lock (todo [132]). No site tag either.

A service nobody provided.

```text
NestJS 12.5.1:
UnknownDependenciesException [Error]: Nest can't resolve dependencies of the OrderService
(PaymentService, ?). Please make sure that the argument AuditService at index [1] is available
in the OrdersModule module.

Potential solutions:
- Is OrdersModule a valid NestJS module?
- If AuditService is a provider, is it part of the current OrdersModule?
- If AuditService is exported from a separate @Module, is that module imported within OrdersModule?
  @Module({
    imports: [ /* the Module containing AuditService */ ]
  })

For more common dependency resolution issues, see: https://docs.nestjs.com/faq/common-errors
    at Injector.lookupComponentInParentModules
```

```text
leyyo:
DeveloperError [leyyo.core.di.no-provider, developer]: No provider for AuditService, required by OrderService
    where: src/orders/order.service.ts:14
    why:   The container creates only @Injectable classes it sees and keys given to container.provide.
    fix:   Mark the class @Injectable(), or provide the key before start:
           container.provide(AuditService, { useValue: ... })  // or useClass / useFactory
           Check that the module defining it is imported (or listed in a loaded unit).
```

Since 12.5 Nest lists likely causes for its DI, module and enhancer errors and fails the start
for a guard, interceptor or pipe that cannot run. leyyo adds the line of the application's code,
the exact call with the class names, and a stable key; about 1,350 developer errors carry them
(1,305 `DeveloperError` and 52 `setupError` throw sites, counted 2026-11-20).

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
from the tests of `@leyyo/core` (`test/pipeline.test.ts`, `[9.3.1]`).

```ts
// NestJS + nestjs-pino: app.module.ts
LoggerModule.forRoot({
  pinoHttp: { redact: ['req.body.email', 'req.body.phone', 'user.email', 'user.phone'] },
});
```

```ts
// leyyo: user.dto.ts
export interface UserDto {
  email: Email & leyyo.Pii;
  phone: string & leyyo.Pii<{ mask: 'partial' }>;
}
```

| Where                                   | NestJS                                                          | leyyo                                                                              |
| --------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| A log line, `{ order: { user } }`       | `order.user.email=jane@x.com`: the path was not on the list     | `j***@x.com`, `*********4567`, by the field's type                                 |
| An error, `EmailTakenError({ email })`  | `ConflictException({ message, email })` logs `email=jane@x.com` | `email=[Redacted]`: error params are logged through the `log` pipes and `knownPii` |
| A value on its own, `{ lookup: email }` | `lookup=jane@x.com`                                             | `lookup=[Redacted]`: a value once seen in a `Pii` field (`knownPii`)               |
| The API document                        | `"type": "string"`                                              | `"x-pii": true` (leyyo/doc-mono)                                                   |

Honest limits for the card and the full comparison: pino's `redact` takes wildcards (`*.email`),
one level per `*`; `knownPii` matches a whole value, not a value inside a sentence, and keeps a
value 10 minutes (at most 10,000, 5 to 256 characters). The answer to the caller is not masked by
`Pii`: the owner sees their own data; `@Exclude`, `@Secret`, views and field access decide what
leaves.

### 16. One app, any platform (dropped 2026-11-20)

Tags: `portability`, `short-code`.

Dropped: no real difference is left against NestJS 12.5.1. Its claim "Nest has no adapter for
`node:http` alone" is wrong: `@nestjs/platform-node` 12.5.1 (`NodeAdapter`) runs Nest on bare
`node:http`, beside the Express and Fastify adapters, and switching the adapter is one line there
too. What is left (raw `@Req`/`@Res` types and middleware that belong to the adapter) is small.
The leyyo side holds (`FastifyProvider`, `ExpressProvider`, `NodeHttpProvider`, the shared
`serverSuite` of `@leyyo/server/testing`); card 17 stays the portability card, its result line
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
`definePipe({ fqn, mode: 'response', transform })` exists, but `leyyo gen` reads tags only from a
package (`_tagByName` of cli-mono `workspaces/manifest/src/fill.ts` skips relative imports): a
project's own `acme.MaskIban` needs a types package of its own.

### 19. One correlation id, every hop

Tags: `observability`, `short-code`.

A request enters orders, calls billing over HTTP and publishes an event; mail consumes it and
fails.

```ts
// NestJS + nestjs-cls: at every hop, by hand
this.http.post(url, body, { headers: { 'x-correlation-id': this.cls.get('correlationId') } });

this.client.emit('orders.order-created', {
  correlationId: this.cls.get('correlationId'),
  data: order,
});

@EventPattern('orders.order-created')
handle(@Payload() msg: OrderEvent) {
  this.cls.set('correlationId', msg.correlationId);
  ...
}
// logs: orders cid=7f3a, billing cid=7f3a, mail cid=(none): one hop forgot to copy it
```

```ts
// leyyo: outgoing HTTP, gRPC, publish, consume, cron, CLI: nothing to write
await billing.charge(input);
await main.publish('orders.order-created', { key: order.id, data: order });
// logs: orders, billing, mail: cid=7f3a
```

`correlation` reads and writes one header (`Correlation-Id`, `CORRELATION_HEADER`); `publish`
writes `correlation-id`, `data-version` and `baggage`; every handler runs in that context, with
`traceparent` beside it.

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
  branchId: { type: 'leyyo.core.PlainText', setOnce: true, propagate: true },
  userName: { type: 'leyyo.core.PlainText', pii: true },
});

caller.set('branchId', 'velo-istanbul'); // in the authentication
caller.branchId; // anywhere in the call
```

A second `set('branchId')` is refused (`leyyo.core.asl.set-once`); `branchId` rides the W3C
`baggage`, read only from callers marked trusted (`SERVER_IS_BAGGAGE_TRUSTED`, off by default);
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

Waits (2026-11-20): on a central application that hears `errors.raised` and acts on it. leyyo has
none: the hook server of leyyo/playbook-mono has only the data source and scheduler modules, and
no todo item names an errors module. When it exists, compare with what Nest teams really use:
error grouping and alerts of Sentry or NestJS Observe (hosted, no deploy per change), not a
hard-coded filter.

The service side is built (`@leyyo/app-hub`, checked 2026-11-20). Fixes for the card:

- The area is off by default (`HUB_ERRORS_CAN_WATCH=false`), and the application gives the hub a
  transport (`hub.use(...)`).
- `off` only removes a name that was on; it is not an exclusion, so `"off": ["leyyo.*"]` is left
  out.
- An error is told of when it is created, not when it is thrown.

```ts
// leyyo: main.ts
hub.use(brokerHookTransport(broker)); // or httpHookTransport(client)
hubAreas.errors();
```

```json
// errors.watch-changed, from the central application (HUB_ERRORS_CAN_WATCH=true)
{ "version": 3, "on": ["velo.orders.PaymentDeclinedError", "velo.invoices.*"] }
```

Every pod at once; each watched error goes up once, in its public form; folded per
`HUB_ERRORS_WINDOW_MS` (10 s) with `count` and `firstAt`, at most `HUB_ERRORS_MAX_PER_SECOND` (20)
messages a second per pod.

### 24. Debug one class in production, now

Tags: `operations`, `observability`.

Waits (2026-11-20): on a central application that sends `logger.levels-changed` and answers
`logger.levels` at a pod's start. leyyo has none (the playbook hook server has no logger module).
"Every pod" and "kept across restarts" (`HUB_LOGGER_SHOULD_FETCH_ON_START`) depend on it; a
script can send a change signed with `hubSigning.sign`, but nothing answers at start. The Nest side
(pino, or `ConsoleLogger.setLogLevels`: one level, per pod) is fair.

The service side is built (`@leyyo/log-levels`, `@leyyo/app-hub`, checked 2026-11-20). Fixes for
the card: the application gives the hub a transport, and the message has a `version` (required)
and `levels`; it is not a bare map.

```ts
// NestJS + pino: admin.controller.ts
@Post('admin/log-level')
setLevel(@Body() b: { level: LogLevel }) {
  this.pino.level = b.level;
}
// one level for the whole app, only the pod that answered, gone after a restart
```

```ts
// leyyo: main.ts
hub.use(brokerHookTransport(broker));
logLevels.install();
hubAreas.logger(logLevels);
```

```json
// logger.levels-changed, from the central application (HUB_LOGGER_CAN_SET_LEVELS=true)
{ "version": 7, "service": "orders-api", "levels": { "velo.orders.OrderService": "debug" } }
```

Levels by name or FQN prefix, the longest match winning; every change audited at `warn` before it
applies, and no level set over the air reaches the loggers under `leyyo.audit`. Off by default
(`HUB_LOGGER_CAN_SET_LEVELS`).

### 25. Fix a translation, not a release

Tags: `operations`, `standardization`.

Waits (2026-11-20): on the text server. It is built later in impala-rd; `@leyyo/i18n-server` is no
longer made, so nothing sends the changes yet.

Fixes for the card:

- The Nest side names first-party `@nestjs/i18n` (0.0.3), not nestjs-i18n. Its `I18nLoader` has
  `load()` and an optional `watch(onChange)` for hot reload, so a text server is a loader of the
  team's own.
- The leyyo side was wrong: `textHub.listenCatalogs(catalogs, listener)` takes a listener. A live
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
textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
texts.useRemote(textClient.source(['velo.orders#errors'], { isLive: true }));
hub.useTopics(brokerHubTopics('main'));
```

Text layers: the packages', the application's files, the text server, changes while running
(`texts.ota.apply`). A change on the server clears the catalog on every pod at once.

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
  @Field('leyyo.core.PlainText') @ConfigKey() @Sealed() host = 'db.local';
  @Field('leyyo.core.Integer') @ConfigKey({ validate: (v) => Number(v) <= 100 }) poolSize = 10;
}

// pool.ts
@Injectable()
class Pool {
  @OnConfigChange(DbConfig, 'poolSize') resize(next: number, previous: number): void { ... }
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
`OutboxSettings.maxAttempts` (10). Any entity store with transactions: SQL, Couchbase, MongoDB,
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
request-scoped DataLoader. What 29 added, the joined reads of one tick and the pair caches, is now
a sentence of card 44. Its claims held, with one correction: `{entity}.pair-changed` clears both
the local and the shared pair cache.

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
  @Field('leyyo.core.PlainText') @Boundary('branch') branchId!: string;
}

// main.ts, once: the caller's branches from your IAM (no IAM client ships yet)
securityEntity.install();
recordAccess.useSubject(() => iam.subject());

// repair-ticket.controller.ts
@Get('/repair-tickets')
@AuthorizeQuery('see')
list() {
  return this.tickets.list();
}
```

The record rule is part of every list of the call, on every entity store (SQL and documents). With
`@AuthorizeRecord`, a record out of reach is a 404 like a missing one, and a write that would place
a record outside the caller's reach is `RecordOutOfReachError` (403). A route with a rule but no
installed filter or subject source fails at start (`leyyo.security.record.no-applier`,
`no-subject`). Fair note: CASL's `accessibleBy` does the same for reads on Mongoose and Prisma and
takes any condition; leyyo's rules are its record model (owner, ACL, classification, boundaries).

Corrected in the check (2026-11-20): CASL's call checked and run for its version; "paging stays
right" is no difference (CASL's condition is in the query too); the leyyo side needs
`recordAccess.useSubject(...)`; the 404 and the 403 belong to `@AuthorizeRecord`, not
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
    "entity-store-main": {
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
entity store and shared by every pod, its keys wrapped by the master keys; a key lives 90 days, the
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

### 39. Leave NestJS with a tool (planned, cli-mono todo [3])

Tags: `portability`.

```bash
# leyyo
leyyo migrate nest --dry-run
```

A ts-morph codemod: a report first; controllers, injection, DTOs, errors, guards converted; what
cannot be is marked `// TODO(leyyo-migrate): ...` and listed, never skipped. The card waits until
it is built.

Waits: cli-mono todo [3].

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
export const Identified = defineRule('com.acme.Identified', (o: { prefix: string }, Base) => {
  class IdentifiedDto extends Base {
    @Field('leyyo.core.PlainText | undefined') @ServerSet() @StartsWith(o.prefix) id?: string;
  }
  return IdentifiedDto;
});

export const Timestamped = defineRule('com.acme.Timestamped', (_o, Base) => {
  class TimestampedDto extends Base {
    @Field('date | undefined') @ServerSet() createdAt?: Date;
  }
  return TimestampedDto;
});

class UserDto extends Identified({ prefix: 'usr_' }) { ... }
class CarDto extends Identified({ prefix: 'car_' }) { ... }
class OrderDto extends rules(Identified({ prefix: 'ord_' }), Timestamped()) { ... }

rulesOf(OrderDto);
// [{ fqn: 'com.acme.Identified', params: { prefix: 'ord_' } },
//  { fqn: 'com.acme.Timestamped', params: undefined }]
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
const auditedDef = registry.define({ fqn: 'com.acme.Audited', targets: ['class'] });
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
  @Overridable() calculate(order: Order) { ... }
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
`test/override.test.ts`, `[26.1]`). `fork(Base, fqn)` makes a second, separate instance. Fair note:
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
call for the models, a `Map`. The title names the pain; "pair" and "portion" appear only inside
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
  this.http.post<ModelPairDto[]>(`${CATALOG_URL}/models/pairs`, { ids }),
);
const byId = new Map(data.map((m) => [m.id, m]));
return lines.map(({ modelId, ...l }) => ({ ...l, model: byId.get(modelId) }));

// the catalog service: models.controller.ts, its IdsDto and ModelPairDto by hand
@Post('pairs')
pairs(@Body() { ids }: IdsDto): Promise<ModelPairDto[]> {
  return this.models.find({ where: { id: In(ids) }, select: { id: true, name: true } });
}
```

```ts
// leyyo: order-line.ts
@Entity('com.velo.sales.OrderLine')
class OrderLine {
  @Field('object') @Relation(() => BikeModel) model!: { id: string }; // of the catalog service
  @Field('object') @Relation(() => Branch) branch!: { id: string };
  @Field('leyyo.core.Integer') quantity!: number;
}

// main.ts, once
pairSources.remote(BikeModel, inject(BikeModelRemote));

// order-line.service.ts
const views = await lines.views(docs);
// [{ model: { id: 'corvelli-rondine', name: 'Rondine' },
//    branch: { id: 'velo-istanbul', name: 'Velo Kadıköy' }, quantity: 2 }, ...]
// a model that is gone: { id: 'corvelli-gheppio', name: '?corvelli-gheppio' }
```

The record stores a portion: only ids (`model: { id }`, nested ids such as `brand.country.id` for
filters and groups), no join. Going out, the portions become pairs (`{ id, name }`): each target
is read once for the whole list, all targets at the same time, so 100 lines cost two reads, one
per target (entity-mono `docs/design.md` 4.5). Reads by id within one tick are joined into one read,
so code that calls `find` in a loop gets DataLoader's batching without writing one. Pairs are kept
in a local cache of the process (5 min) and, opt-in, in a shared one
(`RelationSettings.sharedPairCache`); with `pairEvents` on, `{entity}.pair-changed` clears both on
every pod of every service holding them. Names are never stale, since they are not stored;
a source that is missing, deleted or can't be read is `?{id}` instead of a failed answer, the same
in every case (whether it was deleted is not told outside; `views` of entity-mono's `repo.ts`).
Going in, only the first level's `id` is read; a name sent by the client is dropped and the
portion is built from the target's record (4.4). The pair routes (`GET .../pairs` for a page with
a query, `POST .../pairs` for ids) are made from the entity, not written by hand (section 15).

Fair note: the idea has relatives (DDD's reference by identity, DataLoader, JSON:API
relationships, the lookups of ERPs); what is new is that it is a primitive of the framework, with
one shape, made routes and batching. A stored portion keeps the state of its day on purpose (a
sale keeps its brand's country). No "most developers get this wrong" line: the example shows it.

Corrected in the check (2026-11-19): the leyyo side had `@Infer()` with typed portion fields; no
entity is written with `@Infer` yet and an entity served over HTTP needs `@Field('object')` on its
relations (`leyyo.entity.http.missing-field-type`), so the card uses `@Field`. A missing source
had `isDeleted: true`; `views` answers only `?{id}`. The NestJS side gained `select` and a `Map`
(its best form) and the catalog's route. The Velo ids come from `veloModels` and `veloBranches`.
Later: the `@Infer` form of an entity, once `leyyo fill` covers entities.

### Proposals left out

- Masked ids (`@leyyo/util-cloak`): sqids does the same well; the difference is small.
- The startup report (`provider.report()` / `print()`): one log line of the providers per area;
  too little for a card.

### More candidates

Examples where the difference shows at a glance, from the `use-cases.md` files of the leyyo
repositories; not drawn yet. Built today unless marked.

The last three (the user, 2026-11-20): one card each on the site (proposed by the "NestJS
alternatives" session), with the full detail per validator and per pipeline as reference pages of
the docs instead of 41 cards; open: one card or one per validator, asked when they are drawn.

| Candidate                                                           | NestJS                                                                                                                                       | leyyo                                                                                                                                | Tags                             |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| Errors across services                                              | the caller gets JSON from axios or `ClientProxy` and compares strings                                                                        | `catch (e) { if (e instanceof OrderLockedError) }` on the caller, revived by FQN (`@Throws`)                                         | `type-safety`, `short-code`      |
| A typed client                                                      | `HttpModule` (axios) is untyped; ts-rest or nestia from outside Nest                                                                         | the remote client is the same `@HttpApi` contract the server serves                                                                  | `type-safety`, `standardization` |
| Correlation over a broker                                           | the id is copied into every payload and read back in every handler                                                                           | `publish` writes `correlation-id`, `data-version` and `baggage`; every handler runs in that context                                  | `operations`, `short-code`       |
| Event versions                                                      | the version goes into the topic name (`orders.created.v2`)                                                                                   | `dataVersion: 2` on the same topic; consumers may take two versions at once                                                          | `standardization`, `readability` |
| Encrypted fields                                                    | a column transformer with one key from an env variable, forever; the cache holds clear values                                                | `@Encrypted()` on the field: keys rotate every 90 days, per tenant, the cache keeps the encrypted form                               | `security`, `short-code`         |
| Nested input                                                        | `@ValidateNested()` or `@Type(() => X)` forgotten: nested input passes unchecked                                                             | every level the type says is checked                                                                                                 | `security`, `short-code`         |
| Standard decorators                                                 | `emitDecoratorMetadata`; "can't resolve dependencies of X (?)" for an `import type`; esbuild and SWC need their own setup                    | TC39 decorators, any build tool                                                                                                      | `modernity`, `cold-start`        |
| Request scope                                                       | a `REQUEST` provider rebuilds the chain up to the controller on every request (scope bubbling)                                               | `@Injectable({ scope: 'call' })` on every transport; singletons stay singletons                                                      | `performance`, `short-code`      |
| Maintenance switch                                                  | a guard reading a flag from a database or a flag service, per team                                                                           | routes turned off from the hub by FQN, path, service or pod; 503 with `Retry-After`                                                  | `operations`                     |
| Drain time                                                          | the shutdown time is a number in the Helm chart, unrelated to the code                                                                       | `shutdown.need('scheduler', 60_000)`; a too short force exit is warned about at start                                                | `operations`, `guidance`         |
| A client that went away (planned, server-mono todo [27])            | the handler listens to the raw request's `close` event                                                                                       | an abort signal on the request                                                                                                       | `performance`                    |
| Every validator, as a type (the user, 2026-11-20)                   | class-validator: `@IsEmail()`, `@IsInt() @Min(1) @Max(9)`, `@MaxLength(80)` on a class field                                                 | the rule types (`Email`, `Integer<{ min: 1, max: 9 }>`, `PlainText<{ max: 80 }>`, ~41 in rule-types), also on interfaces             | `short-code`, `modernity`        |
| Every pipeline, before / after / response (the user, 2026-11-20)    | pipes, interceptors and `ClassSerializerInterceptor`, each its own API                                                                       | one pipeline per concern (trim, mask, PII, ...) in its `before`, `after` and `response` stage                                        | `standardization`, `short-code`  |
| ASL: default fields, own fields, memo (the user, 2026-11-20)        | nestjs-cls: a store set by hand in a middleware, no default fields, no cache per call                                                        | the default fields of the context, fields a developer adds (`defineAslRules`), `asl memo`: a cache that lives as long as the context | `observability`, `short-code`    |
| A schema that checks nothing (from the check of card 6, 2026-11-20) | `@Body({ schema })` checks nothing unless `StandardSchemaValidationPipe` is registered: `{ age: 17 }` against `z.int().min(18)` answered 201 | every input is checked by its type, with no pipe to register                                                                         | `security`                       |

## Before publishing

The check of 2026-11-20 against NestJS 12.5.1 ran every NestJS example with an observable claim
and copied its texts; the cards record what was run. What is left:

- Cards that wait, with what they wait on: 2 (`routesOf` reading handler signatures), 12 (a
  start-time check of `@Inject` accessor keys), 23, 24 (a central application of the hub), 25
  (the text server), 39 (cli-mono todo [3]); 5b and a relation by FQN as before.
- Card 10 stays off the site (a weak `cold-start` claim, no speed claims before todo [78]); 13,
  26, 31 and 33 are on the site with the new site tag `operations` ("Calm in production"), 41 with
  `standardization` (decided by Claude, 2026-11-20, user may revise).
- Not built yet, needed by a card: `@Inject()` without a key filled by `leyyo fill` (cards 8, 9:
  they write the key today); `@Infer` on an entity (cards 3, 5); `@Relation` by FQN.
- Recheck every card when a new minor release of NestJS comes out.

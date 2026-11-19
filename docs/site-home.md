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

   | Answer                                  | Tags                                           |
   | --------------------------------------- | ---------------------------------------------- |
   | I'm learning the system                 | `short-code`, `modernity`                      |
   | I build large or enterprise projects    | `security`, `observability`, `standardization` |
   | I'm after something small or serverless | `portability`, `cold-start`                    |
   | I want to write my own leyyo packages   | `modernity`                                    |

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

4. The cards, the strongest first: a full API from one entity (cards 3 and 4 together), output is
   a whitelist (1), personal data (15), one correlation id (19), serverless (17), types stay types
   (5). Every tag needs at least two cards on the page; `modernity`, `portability` and `cold-start`
   have one or two today, so the full comparison fills them when a tag is chosen.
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

## The cards

Order on the page: 1 to 4 large, 5 and 6 as small cards, the rest in the full comparison or
further down.

### 1. Output is a whitelist

Tags: `security`, `short-code`.

> Recheck against NestJS 12.5 (2026-11-19): NestJS 12 has `StandardSchemaSerializerInterceptor` with `@SerializeOptions({ schema })`: the output is checked against a schema, so a new field does not leak on that path. The card holds only for the class-transformer path; rewrite it or drop it. Taken off the site on 2026-11-19.

Next month someone adds `resetToken` to the users table. What does `GET /users/42` send?

```ts
// NestJS: a list of what to hide
class UserEntity {
  id: string;
  email: string;
  @Exclude() passwordHash: string;
  resetToken: string; // new

  constructor(p: Partial<UserEntity>) {
    Object.assign(this, p);
  }
}

@UseInterceptors(ClassSerializerInterceptor)
@Get(':id')
async findOne(@Param('id') id: string) {
  return new UserEntity(await this.users.findOne(id));
}
// → { id, email, resetToken }: leaks
```

```ts
// leyyo: a list of what to send
interface UserDto {
  id: string;
  email: Email;
}

@Get('/:userId')
@Output(UserDto)
one(input: UserIdDto) {
  return this.users.get(input);
}
// → { id, email }: nothing new leaves
```

And when the repository returns a plain object (Prisma, a raw query), `ClassSerializerInterceptor`
has no class to read: every column leaves, `passwordHash` included.

### 2. Generics that survive runtime

Tags: `type-safety`, `short-code`.

> Recheck against NestJS 12.5 (2026-11-19): On NestJS 12's schema path a schema function checks the items of a generic wrapper; the card holds only for class-validator.

Every list answers `Page<OrderDto>`. Check the items, document them.

```ts
// NestJS: per wrapper, by hand
class Page<T> {
  @ApiProperty() total: number;
  items: T[];
}

const ApiPage = <M extends Type>(m: M) =>
  applyDecorators(
    ApiExtraModels(Page, m),
    ApiOkResponse({
      schema: {
        allOf: [
          { $ref: getSchemaPath(Page) },
          { properties: { items: { type: 'array', items: { $ref: getSchemaPath(m) } } } },
        ],
      },
    }),
  );

@Get()
@ApiPage(OrderDto)
list(): Promise<Page<OrderDto>> { ... }
// Swagger: yes. Items checked: no. At runtime Page<OrderDto> is just Page.
```

```ts
// leyyo: just TypeScript
interface Page<T> {
  items: T[];
  total: Integer;
}

@Get('/')
list(): Promise<Page<OrderDto>> { ... }
// No decorator: OpenAPI, cast, validation and the output whitelist read Page<OrderDto>.
```

Note under the card: `leyyo gen` reads the types once, at build time, into `types.json`; nothing is
added to the source. The handler takes its types from its signature since 2026-11-17.

### 3. Paged lists, out of the box

Tags: `standardization`, `short-code`.

`GET /orders?limit=20&offset=40` answers `{ items, pagination }`. Every service, the same way.

```ts
// NestJS: every team writes its own
class PageQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  limit = 20;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  @ApiPropertyOptional({ minimum: 0, default: 0 })
  offset = 0;
}

class Page<T> {
  @ApiProperty() total: number;
  @ApiProperty() limit: number;
  @ApiProperty() offset: number;
  items: T[];
}
// + the ApiPage decorator of card 2

@Get()
@ApiPage(OrderDto)
list(@Query() q: PageQueryDto): Promise<Page<OrderDto>> { ... }
// main.ts, or limit stays a string: new ValidationPipe({ transform: true })
// ?limit=500 → 400. Next service, next team: page, size, data, meta…
```

```ts
// leyyo: one contract (@leyyo/common-http: PageQuery, HttpList<T>)
@Get('/')
async list(input: PageQuery): Promise<HttpList<OrderDto>> {
  const [orders, total] = await this.orders.page(input);
  return HttpList.of(orders, { ...input, total });
}

// search, filters and sort:
@Post('/filter')
async filter(input: HttpFilterRequest): Promise<HttpList<OrderDto>> { ... }
// ?limit=500 → corrected to 100, the call goes on; pagination.limit says 100.
// Filters by allowed field and operator only; anything else is a 400, never a raw query.
```

### 4. Filters from the browser, safe by design

Tags: `security`, `standardization`, `short-code`.

> Recheck against NestJS 12.5 (2026-11-19): `@ValidateNested` / `@Type` is only the class-validator path in NestJS 12; with a schema the nested parts are checked. The site's merged card ("A full API from one entity", cards 3 and 4) was taken off the site until this card is rechecked.

```http
POST /orders/filter?limit=20&offset=0
{ "where":   [{ "name": "status", "op": "in", "values": ["paid", "shipped"] }],
  "orderBy": [{ "name": "total", "direction": "desc" }] }
```

```ts
// NestJS: DTOs, whitelist and query by hand
enum OrderStatus { New = 'new', Paid = 'paid', Shipped = 'shipped' }

class FilterCondition {
  @IsIn(['status', 'total']) name: string;
  @IsIn(['eq', 'in', 'gt', 'lt']) op: string;
  @IsOptional() @IsArray() values?: unknown[];
}
class FilterOrder {
  @IsIn(['total']) name: string;
  @IsIn(['asc', 'desc']) direction: string;
}
class OrderFilterDto {
  @IsOptional() @IsString() query?: string;
  @IsOptional() @ValidateNested({ each: true }) @Type(() => FilterCondition)
  where?: FilterCondition[];
  @IsOptional() @ValidateNested({ each: true }) @Type(() => FilterOrder)
  orderBy?: FilterOrder[];
}

@Post('filter')
async filter(@Body() f: OrderFilterDto, @Query() p: PageQueryDto) {
  const qb = this.repo.createQueryBuilder('o');
  for (const c of f.where ?? []) {
    // 'gt' on status? 'refunded' a status? values a number? one branch per op, by hand
  }
  ...
}
// Forget @Type(() => FilterCondition) and where is not checked at all.
// A new field means three lists to update.
```

```ts
// leyyo: say it on the field
@Entity('com.acme.orders.Order')
@Infer()
class Order {
  @Filterable()
  status!: OrderStatus;

  @Filterable()
  @Sortable()
  total!: Integer;
}

@HttpApi('/orders')
export class OrderApi extends EntityApi(Order) {}

@Controller()
export class OrderController extends EntityController(OrderApi, Order) {}
// list, filter, one, create, replace, patch, remove, pairs: all served.
// gt on status → InvalidFilterError (422); passwordHash → FilterFieldError: not filterable.
// Runs natively on Postgres, MongoDB, Couchbase…
```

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

### 6. One rule, written once

Tags: `short-code`, `readability`.

> Recheck against NestJS 12.5 (2026-11-19): With zod on NestJS 12 a rule is written once too; the difference left is OpenAPI and the canonical pipe, if any. Rework or drop.

```ts
// NestJS: 3 places per rule
class CreateUserDto {
  @IsString()
  @MaxLength(200)
  @ApiProperty({ maxLength: 200 })
  name: string;

  @IsInt()
  @Min(18)
  @Max(120)
  @ApiProperty({ minimum: 18, maximum: 120 })
  age: number;
}
```

```ts
// leyyo: 1 place
interface CreateUserDto {
  name: PlainText<{ max: 200 }>;
  age: Integer<{ min: 18; max: 120 }>;
}
```

### 7. Time limits built in

Tags: `operations`, `short-code`.

```ts
// NestJS: write an interceptor
@Injectable()
class TimeoutInterceptor implements NestInterceptor {
  intercept(_: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      timeout(3000),
      catchError((e) =>
        e instanceof TimeoutError
          ? throwError(() => new RequestTimeoutException())
          : throwError(() => e),
      ),
    );
  }
}
```

```ts
// leyyo: 2 decorators
@Get('/report')
@Timeout(3_000)
@Duration({ warnMs: 500, errorMs: 2_000 })
report(input: ReportQuery) { ... }
```

### 8. Bring your own instance

Tags: `type-safety`, `short-code`.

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
// A string token: 'KNEX_CONECTION' compiles and fails at start. Without @Global, every module
// that needs it imports DatabaseModule.
```

```ts
// leyyo: db.ts
export const KNEX = token<Knex>('com.acme.orders.Knex');

container.provide(KNEX, { useValue: knex({ client: 'pg', connection: settings.dbUrl }) });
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
  @Inject() accessor s3!: S3Client; // leyyo fill writes S3Client (not built yet)
}
// The instance itself is the provider. The token is typed and named by its FQN; a string key is
// refused. No module, no exports, no imports to keep in sync.
```

The container does not dispose `useValue` values at shutdown (only async values that came too
late), so the leyyo side has its `@OnShutdown` class like Nest has `onModuleDestroy`. In a real
service knex runs on a SQL connection of leyyo/sql-mono instead; this card is about any outside
instance.

### 9. No modules to wire

Tags: `short-code`, `readability`.

Orders and payments need each other.

```ts
// NestJS
@Module({
  imports: [forwardRef(() => PaymentsModule)],
  providers: [OrderService],
  exports: [OrderService],
})
export class OrdersModule {}

@Module({
  imports: [forwardRef(() => OrdersModule)],
  providers: [PaymentService],
  exports: [PaymentService],
})
export class PaymentsModule {}

@Injectable()
export class OrderService {
  constructor(@Inject(forwardRef(() => PaymentService)) private payments: PaymentService) {}
}
// Forget an exports entry and the start fails. A cycle needs forwardRef on both modules and
// both constructors.
```

```ts
// leyyo: nothing to write
@Injectable()
export class OrderService {
  @Inject() accessor payments!: PaymentService;
}

@Injectable()
export class PaymentService {
  @Inject() accessor orders!: OrderService;
}
// Every @Injectable is reachable. Accessors resolve on first read, so a cycle just works.
```

Until `@Inject()` without a key is built, the card writes `@Inject(PaymentService)` and
`@Inject(OrderService)`.

### 10. Real lazy loading

Tags: `cold-start`, `performance`.

Load reports only when the first report is asked for: a smaller cold start.

```ts
// NestJS: LazyModuleLoader
@Injectable()
export class ReportFacade {
  constructor(private lazy: LazyModuleLoader) {}

  async build() {
    const { ReportsModule } = await import('./reports.module');
    const ref = await this.lazy.load(() => ReportsModule);
    const { ReportService } = await import('./report.service');
    return ref.get(ReportService).build();
  }
}
// Per the Nest docs, a lazy module can't hold controllers, gateways or resolvers, and its
// lifecycle hooks are not called.
```

```ts
// leyyo: defineUnit
export const reportsUnit = defineUnit('com.acme.reports.ReportsUnit', {
  entries: {
    'com.acme.reports.ReportService': () => import('./report.service.js'),
  },
});

// anywhere, by name:
await catalog.resolve('com.acme.reports.ReportService');
// The unit's providers resolve and its hooks run. All or nothing: a failed load drops its
// providers and shuts its instances down.
```

### 11. Cycles that just work

Tags: `guidance`, `readability`.

```text
NestJS, without forwardRef:
Error: Nest can't resolve dependencies of the OrderService (?). Please make sure that the
argument dependency at index [0] is available in the OrdersModule context.
…
    at Injector.lookupComponentInParentModules
    at Injector.resolveComponentInstance
```

```text
leyyo: accessors give no error at all; only when both need each other while being created
(inject() in a field):
DeveloperError [leyyo.core.di.cycle]: Dependency cycle: OrderService → PaymentService → OrderService
  why: Each class needs the other to be created first, so neither can be; ...
  fix: In one of the classes (PaymentService), take the other as a lazy accessor instead of a
       constructor-time value:
       @Inject(OrderService) accessor other!: OrderService;
       or move what both use into a third class.
```

The class is `undefined` at decoration time, so Nest prints `?` and `dependency` instead of its
name. The leyyo text is `leyyo.core.di.cycle` of `workspaces/core/src/di/container.ts`.

### 12. Errors that tell you the fix

Tags: `guidance`.

> Recheck against NestJS 12.5 (2026-11-19): NestJS 12.5 fails the start for a guard, interceptor or pipe that cannot run; the result line about "a stack inside Nest" must say what is left.

A service nobody provided.

```text
NestJS:
Error: Nest can't resolve dependencies of the OrderService (?, AuditService). Please make sure
that the argument AuditService at index [1] is available in the OrdersModule context.
…
    at Injector.resolveSingleParam
    at Injector.resolveConstructorParams
```

```text
leyyo:
DeveloperError [leyyo.core.di.no-provider]: No provider for AuditService, required by OrderService
  where: src/orders/order.service.ts:14
  why:   The container creates only @Injectable classes it sees and keys given to container.provide.
  fix:   Mark the class @Injectable(), or provide the key before start:
         container.provide(AuditService, { useValue: ... })  // or useClass / useFactory
```

Nest lists possible causes for its DI errors (the card says so); most other mistakes end in a
stack inside Nest. leyyo: about 830 developer errors with `where`, `why` and `fix` (counted
2026-11-09).

### 13. Warnings you can silence, one at a time

Tags: `guidance`, `operations`.

`DB_LEGACY_URL` is still set for the old release. Keep every other warning.

```ts
// NestJS: silence it = raise the logger's level; every other warning is gone too
NestFactory.create(AppModule, { logger: ['error'] });
```

```ts
// leyyo: a key and a reason
@Config(FQN.of('DbConfig'), { prefix: 'DB' })
@Suppress('leyyo.core.config.unmatched', 'DB_LEGACY_URL is still set for the old release')
class DbConfig { ... }
```

### 14. Errors in the caller's language

Tags: `standardization`, `short-code`.

A Turkish user hits a locked order, through a broker hop. The card is titled "NestJS +
nestjs-i18n": Nest has no i18n of its own.

```ts
// NestJS + nestjs-i18n: a key per throw
throw new ConflictException(
  this.i18n.t('errors.ORDER_LOCKED', {
    lang: I18nContext.current().lang,
    args: { orderId },
  }),
);
// i18n/tr/errors.json: { "ORDER_LOCKED": "{orderId} numaralı sipariş kilitli" }
// The text is fixed where it's thrown. Over a broker or gRPC, the language is your own plumbing.
```

```ts
// leyyo: the class is the key
throw new OrderLockedError({ orderId });

// assets/i18n/tr.json
// { "com.acme.sales.error": { "OrderLockedError": "{{orderId}} numaralı sipariş kilitli" } }
// The language rides the call on every transport; the error stays a class, its text comes from
// where it's caught.
```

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

### 16. One app, any platform

Tags: `portability`, `short-code`.

```ts
// NestJS: main.ts
const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
await app.listen(8040, '0.0.0.0');
// and in the code: Express middleware, @Res() express.Response and body limits are the adapter's
```

```ts
// leyyo: main.ts
FastifyProvider.create().http({ port: 8040, contextPath: 'orders-api' }).attach();
// or ExpressProvider / NodeHttpProvider, the same .http(...), nothing else changes
```

Every provider passes the shared `serverSuite` of `@leyyo/server/testing` (bodies, limits,
errors, CORS, streams, static files). Nest has no adapter for `node:http` alone.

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

### 18. Change the answer, not the data

Tags: `security`, `standardization`.

```ts
// NestJS: customer.dto.ts
export class CustomerDto {
  @Transform(({ value }) => value.slice(0, 4) + '****' + value.slice(-4), { toPlainOnly: true })
  iban: string;
}
// runs only through ClassSerializerInterceptor, on a class instance
```

```ts
// leyyo: mask-iban.ts
export const MaskIban = definePipe({
  fqn: 'com.acme.MaskIban',
  mode: 'response',
  transform: (v) => (typeof v === 'string' ? v.slice(0, 4) + '****' + v.slice(-4) : v),
});

// customer.dto.ts
export interface CustomerDto {
  iban: Iban & acme.MaskIban;
}
```

The `response` pipe runs on the copy that is sent, on every transport and on each streamed item.
Nest's `toPlainOnly` is close to it; the difference is moderate, so this card stays small. Before
publishing: check that a project's own tag (`acme.MaskIban` under its own namespace) is read by
`leyyo gen` as the docs say.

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

```ts
// NestJS + nestjs-cls: app.module.ts
ClsModule.forRoot({
  global: true,
  middleware: {
    mount: true,
    setup: (cls, req) => cls.set('tenantId', req.headers['tenant-id']),
  },
});
// HTTP only: messages, gRPC and cron need an interceptor or cls.run(...)

// order.repo.ts
constructor(private cls: ClsService) {}
find() {
  const tenantId = this.cls.get('tenantId');
}
```

```ts
// leyyo: built in; every handler call on every transport, lifecycle stages, jobs and commands
// run in their own context
// order.repo.ts
find() {
  const tenantId = tenant.id;
}
```

nestjs-cls is solid and widely used, and its store can be typed (`ClsStore`); the difference is
that it is set up per transport.

### 21. Context fields with rules

Tags: `security`, `type-safety`.

```ts
// NestJS + nestjs-cls: cls.store.ts
export interface AppStore extends ClsStore {
  tenantId: string;
  userName: string;
}
// set once? a guard by hand. Not logged? a redact path. Sent to the next service? a header and
// a reader, by hand.
```

```ts
// leyyo: tenant.ts
export const tenant = defineAslRules<TenantFields>('com.acme.Tenant', {
  id: { type: 'leyyo.core.PlainText', setOnce: true, propagate: true },
  userName: { type: 'leyyo.core.PlainText', pii: true },
});

tenant.set('id', 't1'); // in the authentication
tenant.id; // anywhere in the call
```

A second `set('id')` is refused; `id` rides the W3C `baggage` (read only from trusted callers);
`pii` and `propagate` on one field is a developer error.

### 22. Metrics and traces without code

Tags: `observability`, `short-code`, `standardization`.

> Recheck against NestJS 12.5 (2026-11-19): NestJS 12 has `@nestjs/observe`, an SDK for the hosted NestJS Observe service; the card must name it and compare with it.

```ts
// NestJS + @willsoto/nestjs-prometheus: metrics.interceptor.ts
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(
    @InjectMetric('http_requests_total') private count: Counter<string>,
    @InjectMetric('http_request_seconds') private time: Histogram<string>,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest();
    const end = this.time.startTimer({ method: req.method, route: req.route?.path });
    return next.handle().pipe(
      finalize(() => {
        this.count.inc({
          method: req.method,
          route: req.route?.path,
          status: ctx.switchToHttp().getResponse().statusCode,
        });
        end();
      }),
    );
  }
}
// + makeCounterProvider, makeHistogramProvider, APP_INTERCEPTOR and a tracing.ts for the SDK
```

```bash
# leyyo
node --import @leyyo/app-otel/register dist/main.js
```

With `@leyyo/app-infra`, `http_server_requests_total{method, route, status}` and
`http_server_request_duration_seconds{method, route}` come on their own, behind a token
(`INFRA_METRICS_TOKEN`). `@leyyo/app-otel` gives a span to every handler call on every transport;
the span attributes and the log fields share one name per value (`http.route`,
`ctx.correlationId`, `code.function.name`, `messaging.*`, `faas.*`); only a 5xx marks a span as an
error. Fair note: `@opentelemetry/instrumentation-nestjs-core` and nestjs-otel give Nest handler
spans too.

### 23. Act on an error, without a deploy

Tags: `operations`, `observability`.

```ts
// NestJS: notify.filter.ts
@Catch()
export class NotifyFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    if (e instanceof PaymentDeclinedError) {
      this.webhook.send(e);
    }
    // the list is code: a deploy per change, per service; an outage floods it
  }
}
```

```ts
// leyyo: main.ts
hubAreas.errors();
```

```json
// from the central application, at runtime (errors.watch-changed)
{ "on": ["com.acme.payment.PaymentDeclinedError", "com.acme.invoice.*"], "off": ["leyyo.*"] }
```

Every pod at once; each watched error goes up once, in its public form; folded per
`HUB_ERRORS_WINDOW_MS` (10 s) with `count` and `firstAt`, at most `HUB_ERRORS_MAX_PER_SECOND` (20)
messages a second per pod.

### 24. Debug one class in production, now

Tags: `operations`, `observability`.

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
logLevels.install();
hubAreas.logger(logLevels);
```

```json
// from the central application, at runtime
{ "com.acme.orders.OrderService": "debug" }
```

Levels by name or FQN prefix, the longest match winning; on every pod and kept across restarts
(`HUB_LOGGER_SHOULD_FETCH_ON_START`); every change audited at `warn` before it applies, and no
level set over the air reaches the loggers under `leyyo.audit`. Off by default
(`HUB_LOGGER_CAN_SET_LEVELS`).

### 25. Fix a translation, not a release

Tags: `operations`, `standardization`.

```ts
// NestJS + nestjs-i18n: app.module.ts
I18nModule.forRoot({
  loaderOptions: { path: join(__dirname, '/i18n/'), watch: true },
});
// watches local files; a text server and a push to every pod are the team's code
```

```ts
// leyyo: main.ts
hub.useTopics(brokerHubTopics(broker));
await textHub.listenCatalogs(['com.acme.sales#errors']);
```

Text layers: the packages', the application's files, the text server, changes while running
(`texts.ota.apply`). A change on the server clears the catalog on every pod at once.

### 26. Change config while running, safely

Tags: `operations`, `type-safety`.

```ts
// NestJS: @nestjs/config loads the values once, at start; a change is a new rollout
ConfigModule.forRoot({
  validationSchema: Joi.object({ DB_POOL_SIZE: Joi.number().max(100) }),
});
```

```ts
// leyyo: db.config.ts
@Config('shop.Db', { prefix: 'DB' })
class DbConfig {
  @ConfigKey() @Sealed() host = 'db.local';
  @ConfigKey({ validate: (v) => Number(v) <= 100 }) poolSize = 10;
}

// pool.ts
@OnConfigChange(DbConfig, 'poolSize')
resize(next: number, previous: number) { ... }
```

Only fields someone listens to change; `@Sealed` never, `@Secret` only through a rotation. A value
that does not fit refuses the whole change (`ConfigChangeRefusedError`); a failing listener, or
one slower than 30 s, rolls the section back. Before publishing: the use case writes
`@Field('leyyo.core.PlainText')` on these fields; check that a config class works without it
(`@Infer` or the type alone) before the card leaves it out.

### 27. No write without its event

Tags: `reliability`, `short-code`.

```ts
// NestJS + TypeORM: a table, a poller and a publisher by hand
await this.dataSource.transaction(async (m) => {
  await m.save(order);
  await m.insert(OutboxRow, { topic: 'orders.order-created', payload: order });
});

@Cron('*/5 * * * * *')
async relay() {
  const rows = await this.outbox.find({ order: { id: 'ASC' }, take: 100 });
  for (const r of rows) {
    await lastValueFrom(this.client.emit(r.topic, r.payload));
    await this.outbox.delete(r.id);
  }
}
// two pods send the same row twice; a failing row blocks the rest
```

```ts
// leyyo
await orders.insert(order); // the entity's events go to the outbox in the record's transaction

entityLoops.add(new OutboxRelay({ broker })); // main.ts
```

Claims under CAS keep one sender per event and the order per record on every pod; a failing event
backs off and is parked after `OutboxSettings.maxAttempts` (10). Nest has no official outbox.

### 28. A cache that can't lie

Tags: `performance`, `short-code`.

```ts
// NestJS + cache-manager: product.service.ts
async find(id: string) {
  const key = `product:${id}`;
  const hit = await this.cache.get(key);
  if (hit === NOT_FOUND) return undefined;
  if (hit) return hit;
  const p = await this.repo.findOneBy({ id });
  await this.cache.set(key, p ?? NOT_FOUND, p ? 600_000 : 300_000);
  return p;
}

async update(id: string, d: ProductPatch) {
  await this.repo.update(id, d);
  await this.cache.del(`product:${id}`);
}
// a slow read can put the old record back; other caches of the key are not told
```

```ts
// leyyo: product.repo.ts
class ProductRepo extends Repo<Product> {
  constructor() {
    super(Product, { collection: 'products', cache: 'main' });
  }
}
```

"Not found" is cached, concurrent misses read once per pod, cache writes carry `_revision` and
lose to a newer one, clears refused during an outage are replayed, and a cache failure is a miss.
Fair note: `cache-manager`'s `wrap` joins concurrent loads.

### 29. N+1 gone, without dataloaders

Tags: `performance`, `short-code`.

```ts
// NestJS + dataloader: supplier.loader.ts, again for City, Country, ...
@Injectable({ scope: Scope.REQUEST })
export class SupplierLoader {
  readonly load = new DataLoader<string, Supplier>(async (ids) => {
    const rows = await this.repo.findBy({ id: In([...ids]) });
    return ids.map((id) => rows.find((r) => r.id === id)!);
  });
}
```

```ts
// leyyo
const views = await products.views(docs);
```

Each target read once, all targets at the same time; reads of one tick joined; pairs in a local
cache and, opt-in, a shared one cleared on every pod by `{entity}.pair-changed`. Fair note:
MikroORM's identity map and batched populate are ahead for relational data.

### 30. Row rules inside the query

Tags: `security`, `performance`.

```ts
// NestJS + CASL: voucher.controller.ts
@Get('vouchers')
list(@Req() req: AuthRequest) {
  const ability = this.abilities.createForUser(req.user);
  return this.vouchers.find(accessibleBy(ability).ofType(Voucher));
}
// Mongoose and Prisma; other stores and the write side are by hand
```

```ts
// leyyo: voucher.controller.ts (securityEntity.install() once)
@Get('/vouchers')
@AuthorizeQuery('see')
list() {
  return this.vouchers.list();
}
```

The record rule is part of the query, so paging stays right; a hidden record is a 404; a write
that would place a record outside the caller's reach is `RecordOutOfReachError` (403); a route
with a rule but no installed filter fails at start. Fair note: CASL's `accessibleBy` is close for
reads on Mongoose and Prisma. Before publishing: CASL's exact call for its version.

### 31. Rolling deploys without 502s

Tags: `reliability`, `operations`.

```ts
// NestJS + terminus: main.ts, health.controller.ts
TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 5000 });
app.enableShutdownHooks();

let isDraining = false;
process.on('SIGTERM', () => {
  isDraining = true;
});

@Get('ready')
ready() {
  if (isDraining) {
    throw new ServiceUnavailableException();
  }
}
// a hung hook keeps the pod until SIGKILL
```

```ts
// leyyo: main.ts
import '@leyyo/app-infra';
// .env: INFRA_DRAIN_DELAY_MS=5000, INFRA_FORCE_EXIT_AFTER_MS=10000
```

`InfraHost` owns the signals: readiness fails at once while requests are still served, then the
lifecycle drains (`@OnDrain`, `@OnShutdown`) and the process exits, with 1 when a hook failed or
the stop ran over; the stop has a known upper bound (15 s by default).

### 32. Redis is down. Should every pod leave?

Tags: `reliability`, `observability`.

```ts
// NestJS + terminus: health.controller.ts
@Get('health')
@HealthCheck()
check() {
  return this.health.check([
    () => this.db.pingCheck('database'),
    () => this.redis.isHealthy('redis'),
  ]);
}
// redis down: 503, every pod leaves the Service
```

```ts
// leyyo: nothing to write; every connection registers its own check, required unless
// .optional(). A check of the application's own:
health.register({ name: 'redis', critical: false, timeoutMs: 500, check: () => redis.ping() });
```

A failing critical check is `DOWN` (503), a non-critical one `DEGRADED`; the report shows
`required` and `usedBy`. Before publishing: the card's JSON of `/infra/ready` is drawn from the
use case, not copied from a running service.

### 33. Stop a consumer on every pod

Tags: `operations`, `reliability`.

```bash
# NestJS: no pause for a running consumer in @nestjs/microservices; kafkajs pause() is per process
kubectl scale deploy/mail --replicas=0   # the HTTP side goes down with it
```

```ts
// leyyo: main.ts, with HUB_MESSAGING_COMMANDS=broker;queue
hubAreas.messaging();
```

```json
// from the central application: broker.pause-reader
{ "service": "mail", "group": "mail.order-created" }
```

Every pod pauses; a pod that starts later asks for the pauses that hold and starts paused, until a
resume lifts it. Off by default.

### 34. Three calls, one round trip

Tags: `performance`, `security`.

```ts
// NestJS: batch.controller.ts
@Post('batch')
async batch(@Body() b: BatchDto) {
  return {
    order: await this.orders.find(b.id),
    customer: await this.customers.find(b.customerId),
  };
}
// the guards, pipes and interceptors of the real routes are skipped
```

```json
// leyyo: POST /orders-api/bulk (@leyyo/app-bulk)
{
  "order": { "method": "GET", "path": "/orders/7" },
  "customer": { "method": "GET", "path": "/customers/42" },
  "note": { "method": "POST", "path": "/orders/7/notes", "body": { "text": "call" } }
}
```

Each entry goes through its real route (`httpServer.dispatch`) with its own status; entries
inherit the bulk request's headers; no nested bulk, at most 50 entries, 10 at a time.

### 35. From a fresh clone to traces, one command

Tags: `short-code`, `observability`.

> Recheck against NestJS 12.5 (2026-11-19): `nest new --observe` sets up tracing with an account of the hosted service; the card must say so.

```yaml
# NestJS: docker-compose.yml, then the values copied into .env by hand,
# docker compose up -d and nest start --watch
services:
  postgres:
    image: postgres:17
    ports: ['5432:5432']
    environment:
      POSTGRES_PASSWORD: secret
  redis:
    image: redis:7
    ports: ['6379:6379']
  jaeger:
    image: jaegertracing/all-in-one
    ports: ['16686:16686', '4318:4318']
```

```bash
# leyyo
leyyo dev
```

The driver packages name their servers; a missing image is pulled, a missing container run, a
stopped one started and waited for; the missing variables go into `.env`; the Aspire Dashboard
shows the traces at `http://localhost:18888`; the containers are shared across projects.

### 36. Cookies nobody can read, keys that rotate

Tags: `security`, `short-code`.

> Recheck against NestJS 12.5 (2026-11-19): NestJS 12.1 has signed cookies with secret rotation; only the encryption half still differs. Rework the card around encryption and the shared key ring.

```ts
// NestJS + cookie-parser
app.use(cookieParser([process.env.COOKIE_SECRET_NEW, process.env.COOKIE_SECRET_OLD]));
res.cookie('sid', sessionId, { signed: true });
// the browser sees sid=s%3Au-7f3a9c.Kq9…: signed, readable
```

```ts
// leyyo
dataProtection.configure({ store: new EntityKeyStore() });
cookieJar.setSigned(ctx, 'sid', sessionId);
// the browser sees an AES-256-GCM payload
```

A key ring shared by every pod, wrapped by a master key from the secrets; a key lives 90 days and
the next one is made 2 days before it is used. Before publishing: the cookie value the card shows
is drawn, not copied.

### 37. One type for the server and the front end

Tags: `type-safety`, `standardization`.

```ts
// NestJS: create-order.dto.ts (server)
export class CreateOrderDto {
  @IsString() @MaxLength(200) name: string;
  @ValidateNested({ each: true }) @Type(() => OrderLine) lines: OrderLine[];
}

// create-order.ts (Angular, a copy that drifts)
export interface CreateOrderDto {
  name: string;
  lines: OrderLine[];
}
```

```ts
// leyyo: orders-types/create-order.ts, imported by Angular too
export interface CreateOrderDto {
  name: PlainText<{ max: 200 }>;
  lines: OrderLine[];
}

// order.controller.ts
@Post('/orders')
create(input: CreateOrderDto): Promise<Order> { ... }
```

Fair note: nestia's `@TypedBody` with typia accepts interfaces and is mature.

### 38. Test data that tests what breaks

Tags: `readability`, `short-code`.

> Recheck against NestJS 12.5 (2026-11-19): Check against Nest 12's `useMocker` and its Vitest support before the card is used.

```ts
// NestJS + faker: orders.spec.ts
const orders = Array.from({ length: 20 }, () => ({
  id: faker.string.uuid(),
  customer: faker.person.fullName(),
  total: faker.number.int(1000),
}));
// different on every run unless seeded; knows nothing of the domain
```

```ts
// leyyo: orders.test.ts (@leyyo/test-velo)
const orders = veloFactories.orders.count(20).make();
```

Velo, one made-up bicycle shop chain: 17 cities in 17 countries, names in many scripts, JPY and
ISK without a minor unit, UTC+5:30 and +5:45, the same records on every run. `defineFactory` of
`@leyyo/test` makes factories of a project's own types. Fair note: fishery gives factories too.

### 39. Leave NestJS with a tool (planned, cli-mono todo [3])

Tags: `portability`.

```bash
# leyyo
leyyo migrate nest --dry-run
```

A ts-morph codemod: a report first; controllers, injection, DTOs, errors, guards converted; what
cannot be is marked `// TODO(leyyo-migrate): ...` and listed, never skipped. The card waits until
it is built.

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
    @Field() @ServerSet() @StartsWith(o.prefix) id!: string;
  }
  return IdentifiedDto;
});

export const Timestamped = defineRule('com.acme.Timestamped', (_o, Base) => {
  class TimestampedDto extends Base {
    @Field() @ServerSet() createdAt!: IsoDateTime;
  }
  return TimestampedDto;
});

class UserDto extends Identified({ prefix: 'usr_' }) { ... }
class CarDto extends Identified({ prefix: 'car_' }) { ... }
class OrderDto extends rules(Identified({ prefix: 'ord_' }), Timestamped()) { ... }

rulesOf(OrderDto);
// [{ fqn: 'com.acme.Identified', params: { prefix: 'ord_' } }, { fqn: 'com.acme.Timestamped', ... }]
```

What the card proves: each rule has a name (FQN) and `rulesOf` tells what a class is built on;
`rules(...)` stacks them in reading order instead of nesting calls; `@ServerSet` makes input ignore
`id` (Swagger's `readOnly` is only a hint); `leyyo fill` writes the `@Field()` types of a rule's
class; a build that does not extend its `Base` is a developer error. The difference is moderate:
keep the card small. Before publishing: the exact shape `rulesOf` returns for a rule without
params.

### 41. Ask your code what it is

Tags: `readability`, `type-safety`.

Which classes are `@Audited`? What is on `OrderDto`? And a subclass that drops what its base gave:
all of it, one decorator, or a group.

```ts
// NestJS
export const Audited = DiscoveryService.createDecorator();
this.discovery.getProviders({ metadataKey: Audited.KEY }); // providers and controllers only

Reflect.getMetadataKeys(OrderDto); // untyped keys; class-validator and class-transformer keep stores of their own

class LooseOrderDto extends OrderDto {} // the base's validators stay; no way to drop them
```

```ts
// leyyo
registry.classesBy(Audited); // every linked class: services, controllers, DTOs, errors
registry.decoratorsOf(OrderDto, { tags: ['validator'] }); // typed: def, member, options, origin

@ClearProto() // every inherited decorator
class BareOrderDto extends OrderDto {}

@ClearProto({ decorators: [Audited] }) // only this one
class QuietOrderDto extends OrderDto {}

@ClearProto({ tags: ['validator'] }) // a group
class LooseOrderDto extends OrderDto {}
```

`registry.has(cls, def, member?)`, `membersBy(cls, tag)` and `conflictsOf` too; `@IgnoreRules(...)`
drops what a rule brought (card 40). The three `ClearProto` forms are in `test/registry.test.ts`.
Fair note: Nest's `DiscoveryService.createDecorator()` (Nest 10) answers the first question for
providers and controllers. Before publishing: check that `Reflect.getMetadataKeys` and the
class-validator claim hold for the Nest version of that day.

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
Before publishing: build the two-module Nest example and confirm which class `Checkout` gets.

### 43. Two of the same, each its own

Tags: `type-safety`, `short-code`.

One `RecentList` class; one instance for viewed products, another for searches, not sharing
their items.

```ts
// NestJS: recent.module.ts
export const RECENT_PRODUCTS = 'RECENT_PRODUCTS';
export const RECENT_SEARCHES = 'RECENT_SEARCHES';

@Module({
  providers: [
    { provide: RECENT_PRODUCTS, useClass: RecentList },
    { provide: RECENT_SEARCHES, useClass: RecentList },
  ],
  exports: [RECENT_PRODUCTS, RECENT_SEARCHES],
})
export class RecentModule {}

constructor(
  @Inject(RECENT_PRODUCTS) private products: RecentList,
  @Inject(RECENT_SEARCHES) private searches: RecentList,
) {}
```

```ts
// leyyo: recent.ts
export const RecentProducts = fork(RecentList, 'com.acme.RecentProducts');
export const RecentSearches = fork(RecentList, 'com.acme.RecentSearches');

@Inject(RecentProducts) accessor products!: RecentList;
@Inject(RecentSearches) accessor searches!: RecentList;
```

A fork is a subclass with its own FQN, name and instance (`test/di.test.ts`, `[6.5.1]`), keeps the
base's scope and eagerness, and never takes the base's `provide` key. It does not get a config of
its own by itself: a class that should differ per copy reads its settings by `getFqn(this.constructor)`
or is provided with `useFactory`. Fair note: a Nest token can be a `Symbol` or a class instead of
a string; the module, `exports` and the unchecked type stay. The difference is moderate: keep the
card small, next to card 42.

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
  @Field('integer') quantity!: number;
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
per target (entity-mono `docs/design.md` 4.5). Names are never stale, since they are not stored;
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

| Candidate                                                | NestJS                                                                                                                    | leyyo                                                                                                  | Tags                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------- |
| Errors across services                                   | the caller gets JSON from axios or `ClientProxy` and compares strings                                                     | `catch (e) { if (e instanceof OrderLockedError) }` on the caller, revived by FQN (`@Throws`)           | `type-safety`, `short-code`      |
| A typed client                                           | `HttpModule` (axios) is untyped; ts-rest or nestia from outside Nest                                                      | the remote client is the same `@HttpApi` contract the server serves                                    | `type-safety`, `standardization` |
| Correlation over a broker                                | the id is copied into every payload and read back in every handler                                                        | `publish` writes `correlation-id`, `data-version` and `baggage`; every handler runs in that context    | `operations`, `short-code`       |
| Event versions                                           | the version goes into the topic name (`orders.created.v2`)                                                                | `dataVersion: 2` on the same topic; consumers may take two versions at once                            | `standardization`, `readability` |
| Encrypted fields                                         | a column transformer with one key from an env variable, forever; the cache holds clear values                             | `@Encrypted()` on the field: keys rotate every 90 days, per tenant, the cache keeps the encrypted form | `security`, `short-code`         |
| Nested input                                             | `@ValidateNested()` or `@Type(() => X)` forgotten: nested input passes unchecked                                          | every level the type says is checked                                                                   | `security`, `short-code`         |
| Standard decorators                                      | `emitDecoratorMetadata`; "can't resolve dependencies of X (?)" for an `import type`; esbuild and SWC need their own setup | TC39 decorators, any build tool                                                                        | `modernity`, `cold-start`        |
| Request scope                                            | a `REQUEST` provider rebuilds the chain up to the controller on every request (scope bubbling)                            | `@Injectable({ scope: 'call' })` on every transport; singletons stay singletons                        | `performance`, `short-code`      |
| Maintenance switch                                       | a guard reading a flag from a database or a flag service, per team                                                        | routes turned off from the hub by FQN, path, service or pod; 503 with `Retry-After`                    | `operations`                     |
| Drain time                                               | the shutdown time is a number in the Helm chart, unrelated to the code                                                    | `shutdown.need('scheduler', 60_000)`; a too short force exit is warned about at start                  | `operations`, `guidance`         |
| A client that went away (planned, server-mono todo [27]) | the handler listens to the raw request's `close` event                                                                    | an abort signal on the request                                                                         | `performance`                    |

## Before publishing

- Run every NestJS example on the NestJS version of that day and copy its error texts as they
  are; the texts of cards 11 and 12 are written from memory.
- Check the Nest docs for the limits of lazy modules (card 10).
- Replace the stand-ins: `this.orders.page(input)` (card 3), `this.users.get(input)` (card 1),
  `settings.dbUrl` (card 8).
- Run the leyyo examples in a real service with `leyyo gen`: handlers without `@Input` /
  `@Output` (cards 2, 3), `@Infer` with `@Entity` (cards 4, 5).
- Count the developer errors again (card 12).
- Not built yet, needed by a card: `@Inject()` without a key filled by `leyyo fill` (cards 8, 9;
  a class writes itself, an interface its single token of that type, none or several is an
  error); `@Relation` by FQN (card 5 with a relation); the entity as an interface (card 5b).

import {
  definePipe,
  Dto,
  Field,
  Fqn,
  generic,
  Integer,
  type TypeInput,
  type TypeNode,
} from '@leyyo/core';
import { Query } from './source.ts';

/**
 * The largest value of a 32-bit signed integer (2³¹ − 1): the top of `limit`, `offset` and `total`,
 * so a schema (GraphQL's `Int`, OpenAPI's `int32`) can name them as 32-bit integers.
 */
const INT32_MAX = 2_147_483_647;

/** The range of the counts of `HttpPagination`. */
const COUNT_RANGE = { min: 0, max: INT32_MAX };

/**
 * How a list was cut: the paging the call really used and the number of matching records. A list
 * that is not paged leaves every field out (`{}`).
 */
@Fqn('leyyo.http.HttpPagination')
@Dto()
export class HttpPagination {
  /** The limit the call used. */
  @Field('leyyo.core.Integer | undefined')
  @Integer(COUNT_RANGE)
  limit?: number;
  /** The offset the call really used (it may correct the asked one); `0` without an `offset`. */
  @Field('leyyo.core.Integer | undefined')
  @Integer(COUNT_RANGE)
  offset?: number;
  /** All records that match the search and the filters. */
  @Field('leyyo.core.Integer | undefined')
  @Integer(COUNT_RANGE)
  total?: number;
  /** Whether more records follow, for lists that don't count their records. */
  @Field('boolean | undefined')
  more?: boolean;
  /**
   * The token of the next page while more records follow; the last page has none. Opaque: the
   * client sends it back as `pageToken` with the same sort, filters and search (the leyyo rule
   * `pag.7`).
   * @see Google AIP-158
   */
  @Field('leyyo.core.PlainText | undefined')
  nextPageToken?: string;
}

/** The paging of a list answer, as given to `HttpList.of`. */
export interface HttpPaging {
  readonly limit?: number;
  readonly offset?: number;
  readonly total?: number;
  readonly more?: boolean;
  readonly nextPageToken?: string;
}

/** A list answer: its records in `items`, how the list was cut in `pagination`. */
@Fqn('leyyo.http.HttpList')
@Dto({ params: ['T'] })
export class HttpList<T> {
  @Field('T[]')
  items: T[] = [];
  /** How the list was cut; always there, `{}` for a list that is not paged. */
  @Field(HttpPagination)
  pagination: HttpPagination = new HttpPagination();
  /**
   * The actions the caller may take on the list itself, not on one of its records: `['create']`
   * when it may create a record of the listed entity (clone follows create). Only when the route
   * gives them (`HttpList.of(items, paging, actions)`), left out of the JSON otherwise: the routes
   * of `EntityController` do when the call asks (`actions=true`); a route of its own decides
   * whether, and documents its own query for it. The actions on each record stay in the record's
   * own `_actions` (the leyyo rule `pag.4`).
   */
  @Field('List<leyyo.core.PlainText> | undefined')
  actions?: string[];

  /**
   * A list answer: `return HttpList.of(orders, { limit, offset, total })`, or `HttpList.of(lookups)`
   * for a list that is not paged. The route declares `@Output(HttpList.type(OrderDto))`; the
   * server sends `{ items, pagination }` as the body, never paging headers. `actions` is the
   * list-level `actions`, given only when the call asked for them.
   */
  static of<T>(
    items: readonly T[],
    paging: HttpPaging = {},
    actions?: readonly string[],
  ): HttpList<T> {
    const list = new HttpList<T>();
    list.items = [...items];
    // Fields not given stay undefined and are left out of the JSON: an unpaged list sends `{}`.
    list.pagination = Object.assign(new HttpPagination(), paging);
    if (actions !== undefined) {
      list.actions = [...actions];
    }
    return list;
  }

  /** The output type of a list route: `@Output(HttpList.type(OrderDto))`. */
  static type(item: TypeInput): TypeNode {
    return generic(HttpList, item);
  }
}

/**
 * The default and the largest `limit` of a list, and the largest `offset`: no list skips more
 * than 2³¹ − 1 records, so both stay 32-bit integers.
 */
export const PAGE_LIMITS = Object.freeze({ default: 20, max: 100, maxOffset: INT32_MAX });

/** The range of `limit`, corrected into before it is checked. */
const LIMIT_RANGE = { min: 1, max: PAGE_LIMITS.max };

/** The range of `offset`, corrected into before it is checked. */
const OFFSET_RANGE = { min: 0, max: PAGE_LIMITS.maxOffset };

/** A number moved into `range`, as an integer; anything else as it is. */
const clamp = (value: unknown, range: { readonly min: number; readonly max: number }): unknown =>
  typeof value === 'number' ? Math.min(Math.max(Math.trunc(value), range.min), range.max) : value;

const LimitRange = definePipe({
  fqn: 'leyyo.http.LimitRange',
  // Before the validators: a value out of range is corrected, never refused by `Integer`.
  mode: 'beforeValidate',
  transform: (value) => clamp(value, LIMIT_RANGE),
  // A missing `limit` is the default, so a document marks the parameter optional (nvl-1031).
  properties: {
    'json-schema': (_, ctx) =>
      ctx.direction === 'input' ? { default: PAGE_LIMITS.default } : undefined,
  },
});

const OffsetRange = definePipe({
  fqn: 'leyyo.http.OffsetRange',
  mode: 'beforeValidate',
  transform: (value) => clamp(value, OFFSET_RANGE),
  properties: {
    'json-schema': (_, ctx) => (ctx.direction === 'input' ? { default: 0 } : undefined),
  },
});

/**
 * Paging of a list route: `limit` and `offset` in the query, corrected into range (never
 * refused). The ranges are also on the fields (`Integer`), so a schema shows them: `limit` 1 to
 * 100, `offset` 0 to 2³¹ − 1, both GraphQL `Int`s. Extend it with the filters:
 * `class OrderQuery extends PageQuery { ... }`. Its FQN lets `leyyo gen` record a handler typed
 * `list(input: PageQuery)` without `@Input(PageQuery)`.
 */
@Fqn('leyyo.http.PageQuery')
export class PageQuery {
  @Query()
  @Field('leyyo.core.Integer')
  @LimitRange()
  @Integer(LIMIT_RANGE)
  limit: number = PAGE_LIMITS.default;

  @Query()
  @Field('leyyo.core.Integer')
  @OffsetRange()
  @Integer(OFFSET_RANGE)
  offset = 0;
}

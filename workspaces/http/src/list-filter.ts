import { BadRequestError, defineValidator, Field, Fqn } from '@leyyo/core';
import { HttpList, PageQuery } from './list.ts';
import { Body } from './source.ts';

/** One condition of a filter (`pag.2.5`): a field of the record, an operator and its values. */
@Fqn('leyyo.http.HttpFilterCondition')
export class HttpFilterCondition {
  /** A field of the record, dotted for a nested one. */
  @Field('leyyo.core.PlainText')
  name!: string;
  /** `eq`, `in`, `starts`, `true`, ...: which ones depends on the field's type. */
  @Field('leyyo.core.PlainText')
  op!: string;
  /** None, one, two (a range) or any number, as the operator takes. */
  @Field('unknown[] | undefined')
  values?: unknown[];
}

/**
 * A list has at least this many items: a group of one condition is that condition, so its body
 * is refused as a body of a wrong shape is (422), and the document says `minItems`.
 */
const MinItems = defineValidator<number>({
  fqn: 'leyyo.http.MinItems',
  message: 'Must have at least {{min}} items',
  check: (value, min) => (Array.isArray(value) && value.length < min ? { min } : undefined),
  properties: { 'json-schema': (min) => ({ minItems: min }) },
});

/** Conditions of a filter joined with OR: one of them holds; two at least, no group in a group. */
@Fqn('leyyo.http.HttpFilterGroup')
export class HttpFilterGroup {
  /** The conditions, one of which holds. */
  @Field('leyyo.http.HttpFilterCondition[]')
  @MinItems(2)
  or!: HttpFilterCondition[];
}

/** One field a list is sorted by. */
@Fqn('leyyo.http.HttpFilterOrder')
export class HttpFilterOrder {
  /** A field of the record, dotted for a nested one. */
  @Field('leyyo.core.PlainText')
  name!: string;
  /** `asc` or `desc`. */
  @Field('leyyo.core.PlainText')
  direction!: string;
}

/**
 * The input of `POST .../filter?limit=&offset=` (`pag.2.2`): the paging in the query, the search,
 * the conditions (joined with AND, a group of them with OR) and the sort in the body. Every part
 * is optional.
 */
@Fqn('leyyo.http.HttpFilterRequest')
export class HttpFilterRequest extends PageQuery {
  /** Free text, looked for in every text field of the record (case-insensitive). */
  @Body()
  @Field('leyyo.core.PlainText | undefined')
  query?: string;
  /** The conditions, joined with AND; a group among them joins its own conditions with OR. */
  @Body()
  @Field('(leyyo.http.HttpFilterCondition | leyyo.http.HttpFilterGroup)[] | undefined')
  where?: (HttpFilterCondition | HttpFilterGroup)[];
  /** The sort, its first field first. */
  @Body()
  @Field('leyyo.http.HttpFilterOrder[] | undefined')
  orderBy?: HttpFilterOrder[];
}

/** The type of a field a list may be filtered and sorted by. */
export type HttpFilterFieldType = 'text' | 'number' | 'boolean';

/** A field a list may be filtered and sorted by: its type and how to read it from a record. */
export interface HttpFilterField<T> {
  readonly type: HttpFilterFieldType;
  /** Reads the field's value from a record, for filtering and sorting it. */
  readonly of: (record: T) => unknown;
}

/** The fields a list allows, by their names in a filter. */
export type HttpFilterFields<T> = Readonly<Record<string, HttpFilterField<T>>>;

/** How many values an operator takes: none, one, two (a range) or at least one. */
type Arity = 0 | 1 | 2 | 'many';

const ARITY: Readonly<Record<string, Arity>> = {
  null: 0,
  'not-null': 0,
  undefined: 0,
  'not-undefined': 0,
  true: 0,
  false: 0,
  eq: 1,
  'not-eq': 1,
  gt: 1,
  gte: 1,
  lt: 1,
  lte: 1,
  starts: 1,
  'not-starts': 1,
  ends: 1,
  'not-ends': 1,
  contains: 1,
  'not-contains': 1,
  between: 2,
  'not-between': 2,
  in: 'many',
  'not-in': 'many',
};

const COMMON_OPS = ['eq', 'not-eq', 'null', 'not-null', 'undefined', 'not-undefined'];
const ORDERED_OPS = ['gt', 'gte', 'lt', 'lte', 'between', 'not-between', 'in', 'not-in'];

/**
 * The operators per type. `matches` is left out: a pattern from the caller could make the server
 * spend its time on one call. Operators of arrays and objects have no field here.
 */
const OPS_OF: Readonly<Record<HttpFilterFieldType, readonly string[]>> = {
  text: [
    ...COMMON_OPS,
    ...ORDERED_OPS,
    'starts',
    'not-starts',
    'ends',
    'not-ends',
    'contains',
    'not-contains',
  ],
  number: [...COMMON_OPS, ...ORDERED_OPS],
  boolean: [...COMMON_OPS, 'true', 'false'],
};

/** The JavaScript type of the values of a field type. */
const JS_TYPE_OF: Readonly<Record<HttpFilterFieldType, string>> = {
  text: 'string',
  number: 'number',
  boolean: 'boolean',
};

/** A condition checked against the allowed fields, ready to run. */
interface Condition<T> {
  readonly field: HttpFilterField<T>;
  readonly op: string;
  readonly values: readonly unknown[];
}

/**
 * Filters, sorts and pages a list kept in memory by a filter request (the `pag` rule, `pag.2.8`):
 * only the fields a list allows, each operator checked against the field's type and the number of
 * its values. A name, an operator or a value the list does not take is a `BadRequestError`;
 * nothing from the caller is used unchecked. `matches` is left out (a pattern of the caller could
 * make the server spend its time on one call), and so are the operators of arrays and objects.
 */
export interface HttpListFilter {
  apply<T>(records: readonly T[], input: HttpFilterRequest, fields: HttpFilterFields<T>): T[];
  page<T>(all: readonly T[], paging: PageQuery): HttpList<T>;
}

class HttpListFilterImpl implements HttpListFilter {
  /**
   * The records that match the search and every condition, sorted as asked (in their own order
   * otherwise).
   * @throws {BadRequestError} for a field, an operator, a value or a direction the list does not take.
   */
  apply<T>(records: readonly T[], input: HttpFilterRequest, fields: HttpFilterFields<T>): T[] {
    // Each part is a list of conditions of which one holds: a group, or one condition alone.
    const conditions = (input.where ?? []).map((c, index) =>
      'or' in c
        ? this._group(c, index, fields)
        : [this._condition(c, `where.${String(index)}`, fields)],
    );
    const query = input.query?.trim().toLowerCase() ?? '';
    const texts = Object.values(fields).filter((f) => f.type === 'text');
    const matched = records.filter(
      (r) =>
        (query === '' ||
          texts.some((f) => {
            const value = f.of(r);
            return typeof value === 'string' && value.toLowerCase().includes(query);
          })) &&
        conditions.every((part) => part.some((c) => this._matches(c.field.of(r), c.op, c.values))),
    );
    const orders = (input.orderBy ?? []).map((o, index) => this._order(o, index, fields));
    if (orders.length === 0) {
      return matched;
    }
    return matched.sort((a, b) => {
      for (const { field, sign } of orders) {
        const order = this._compare(field.of(a), field.of(b));
        if (order !== 0) {
          return order * sign;
        }
      }
      return 0;
    });
  }

  /** A page of a list: `{ items, pagination }` with `limit`, `offset` and `total`. */
  page<T>(all: readonly T[], paging: PageQuery): HttpList<T> {
    const items = all.slice(paging.offset, paging.offset + paging.limit);
    return HttpList.of(items, { limit: paging.limit, offset: paging.offset, total: all.length });
  }

  private _group<T>(
    group: HttpFilterGroup,
    index: number,
    fields: HttpFilterFields<T>,
  ): Condition<T>[] {
    const at = `where.${String(index)}.or`;
    if (group.or.length < 2) {
      throw new BadRequestError({ field: at, count: group.or.length });
    }
    return group.or.map((c, inner) => this._condition(c, `${at}.${String(inner)}`, fields));
  }

  private _condition<T>(
    c: HttpFilterCondition,
    at: string,
    fields: HttpFilterFields<T>,
  ): Condition<T> {
    const field = this._field(c.name, `${at}.name`, fields);
    if (!OPS_OF[field.type].includes(c.op)) {
      throw new BadRequestError({ field: `${at}.op`, value: c.op });
    }
    const values = c.values ?? [];
    const arity = ARITY[c.op];
    const isCountRight = arity === 'many' ? values.length > 0 : values.length === arity;
    const isTypeRight = values.every((v) => typeof v === JS_TYPE_OF[field.type]);
    if (!isCountRight || !isTypeRight) {
      throw new BadRequestError({ field: `${at}.values`, op: c.op });
    }
    return { field, op: c.op, values };
  }

  private _order<T>(
    o: HttpFilterOrder,
    index: number,
    fields: HttpFilterFields<T>,
  ): { readonly field: HttpFilterField<T>; readonly sign: number } {
    const field = this._field(o.name, `orderBy.${String(index)}.name`, fields);
    if (o.direction !== 'asc' && o.direction !== 'desc') {
      throw new BadRequestError({
        field: `orderBy.${String(index)}.direction`,
        value: o.direction,
      });
    }
    return { field, sign: o.direction === 'asc' ? 1 : -1 };
  }

  private _field<T>(name: string, path: string, fields: HttpFilterFields<T>): HttpFilterField<T> {
    const field = Object.hasOwn(fields, name) ? fields[name] : undefined;
    if (field === undefined) {
      throw new BadRequestError({ field: path, value: name });
    }
    return field;
  }

  private _matches(value: unknown, op: string, values: readonly unknown[]): boolean {
    const [a, b] = values;
    switch (op) {
      case 'null':
        return value === null;
      case 'undefined':
        return value === undefined;
      case 'true':
        return value === true;
      case 'false':
        return value === false;
      case 'eq':
        return value === a;
      case 'gt':
        return this._isSet(value) && this._compare(value, a) > 0;
      case 'gte':
        return this._isSet(value) && this._compare(value, a) >= 0;
      case 'lt':
        return this._isSet(value) && this._compare(value, a) < 0;
      case 'lte':
        return this._isSet(value) && this._compare(value, a) <= 0;
      case 'between':
        return this._isSet(value) && this._compare(value, a) >= 0 && this._compare(value, b) <= 0;
      case 'in':
        return values.includes(value);
      case 'starts':
        return typeof value === 'string' && value.startsWith(String(a));
      case 'ends':
        return typeof value === 'string' && value.endsWith(String(a));
      case 'contains':
        return typeof value === 'string' && value.includes(String(a));
      default:
        // `not-x` is the opposite of `x`; the operators were checked before.
        return !this._matches(value, op.slice('not-'.length), values);
    }
  }

  private _isSet(value: unknown): boolean {
    return value !== undefined && value !== null;
  }

  /** Orders two values of a field; a missing value last. */
  private _compare(a: unknown, b: unknown): number {
    if (!this._isSet(a) || !this._isSet(b)) {
      return Number(!this._isSet(a)) - Number(!this._isSet(b));
    }
    if (typeof a === 'number' && typeof b === 'number') {
      return a - b;
    }
    return String(a).localeCompare(String(b));
  }
}

/** Filters, sorts and pages a list kept in memory: `httpListFilter.apply(records, input, fields)`. */
export const httpListFilter: HttpListFilter = new HttpListFilterImpl();

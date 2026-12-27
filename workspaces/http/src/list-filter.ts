import {
  arrayType,
  ChoiceMismatchError,
  defineValidator,
  DeveloperError,
  Field,
  Fqn,
  refType,
  toNode,
  TypeMismatchError,
  unionType,
  ValidationError,
} from '@leyyo/core';
import { HttpList, PageQuery } from './list.ts';
import { Body } from './source.ts';

/** The most conditions of a filter, those of its groups counted: each runs on every record. */
const MAX_CONDITIONS = 100;
/** The most fields a list is sorted by. */
const MAX_ORDERS = 10;
/** The most values of one condition (`in`, `not-in`). */
const MAX_VALUES = 1000;

/** A list has at most this many items; the document says `maxItems`. */
const MaxItems = defineValidator<number>({
  fqn: 'leyyo.http.MaxItems',
  message: 'Must have at most {{max}} items',
  check: (value, max) => (Array.isArray(value) && value.length > max ? { max } : undefined),
  properties: { 'json-schema': (max) => ({ maxItems: max }) },
});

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
  @MaxItems(MAX_VALUES)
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

/**
 * The values a field of a list's own filter request takes, for its document only (`enum`): the
 * value is still read as text and refused by `httpListFilter.apply`, so a refused name, operator
 * or direction is one `ChoiceMismatchError` with the allowed values, as on `HttpFilterRequest`.
 */
const Choice = defineValidator<readonly string[]>({
  fqn: 'leyyo.http.FilterChoice',
  message: 'Must be one of {{values}}',
  check: () => undefined,
  properties: { 'json-schema': (values) => ({ enum: [...values] }) },
});

/** Conditions of a filter joined with OR: one of them holds; two at least, no group in a group. */
@Fqn('leyyo.http.HttpFilterGroup')
export class HttpFilterGroup {
  /** The conditions, one of which holds. */
  @Field('leyyo.http.HttpFilterCondition[]')
  @MinItems(2)
  @MaxItems(MAX_CONDITIONS)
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
  @MaxItems(MAX_CONDITIONS)
  where?: (HttpFilterCondition | HttpFilterGroup)[];
  /** The sort, its first field first. */
  @Body()
  @Field('leyyo.http.HttpFilterOrder[] | undefined')
  @MaxItems(MAX_ORDERS)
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

/** The types of the fields a list allows, by their names: what a filter request needs of them. */
export type HttpFilterTypes = Readonly<Record<string, { readonly type: HttpFilterFieldType }>>;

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
  /** The values of `in` and `not-in`, found at once instead of one by one on every record. */
  readonly set: ReadonlySet<unknown>;
}

/** The directions of a sort. */
const DIRECTIONS = ['asc', 'desc'];

/**
 * The refusals of one filter request, collected so the caller gets all of them in one answer, as
 * the input pipeline gives the issues of a body.
 */
class FilterIssues {
  readonly items: TypeMismatchError[] = [];

  /** A value that is none of `allowed`: the message names them. */
  choice(path: string, expected: string, value: unknown, allowed: readonly string[]): void {
    this.items.push(new ChoiceMismatchError(path, expected, typeof value, value, allowed));
  }

  /** A value of a wrong shape, with why. */
  mismatch(path: string, expected: string, value: unknown, reason: string): void {
    const actual = Array.isArray(value) ? 'array' : typeof value;
    this.items.push(new TypeMismatchError(path, expected, actual, value, reason));
  }
}

/**
 * Filters, sorts and pages a list kept in memory by a filter request (the `pag` rule, `pag.2.8`):
 * only the fields a list allows, each operator checked against the field's type and the number of
 * its values. A name, an operator, a value or a direction the list does not take is refused as a
 * body of a wrong shape is: one `ValidationError` (422) with an item per refusal at its path
 * (`$.where[0].name`), and a refused name or operator names the allowed ones (nvl-1031). Nothing
 * from the caller is used unchecked. `matches` is left out (a pattern of the caller could make the
 * server spend its time on one call), and so are the operators of arrays and objects.
 */
export interface HttpListFilter {
  /**
   * `fields` may be left out for a request that `requestOf` made: its fields are the list's, each
   * read from a record by its dotted name (`address.city` is `record.address.city`), so the names
   * are written once, in the contract (nvl-1031). Give `fields` for a name that is not the path of
   * its value, or for a reader of its own.
   * @throws {DeveloperError} `leyyo.http.filter.no-fields` without `fields` for a request that
   * `requestOf` did not make.
   */
  apply<T>(records: readonly T[], input: HttpFilterRequest, fields?: HttpFilterFields<T>): T[];
  /**
   * The filter request of one list, for its route's `@Input`: an `HttpFilterRequest` whose
   * condition and order name only the list's fields, whose operator is one the types of those
   * fields take and whose direction is `asc` or `desc`, so the API document lists them as enums
   * and gives an example the route takes (nvl-1031). The values are still read as text: a name, an
   * operator or a direction outside them is refused by `apply`, at its path (`$.where[0].name`),
   * with the allowed values, one class for one refusal whichever request a route takes. `fields` are the list's fields or only their types (a
   * contract does not know the records: `{ points: { type: 'number' } }`). `fqn` names the request (`FQN.of('CustomerFilter')`); its
   * parts are `<fqn>Condition`, `<fqn>Group` and `<fqn>Order`. Call it once per list, at import.
   * @throws {DeveloperError} `leyyo.http.filter.no-fields` for a list without fields.
   */
  requestOf(fqn: string, fields: HttpFilterTypes): typeof HttpFilterRequest;
  /**
   * An example body of a request that `requestOf` made, one its route takes: a condition on the
   * first field with an operator of its type and as many values as the operator takes, and a sort
   * by it (`{ where: [{ name: 'points', op: 'gte', values: [1] }], orderBy: [...] }`). The API
   * document gives it where the request has no `@Example` (nvl-1031): an example built from the
   * enums alone paired a field with an operator its type does not take. `undefined` for any other
   * class.
   */
  exampleOf(request: unknown): Readonly<Record<string, unknown>> | undefined;
  page<T>(all: readonly T[], paging: PageQuery): HttpList<T>;
}

/** An operator of one value and that value, per type, for the examples of `exampleOf`. */
const EXAMPLE_OF: Readonly<
  Record<HttpFilterFieldType, { readonly op: string; readonly values?: readonly unknown[] }>
> = {
  text: { op: 'starts', values: ['a'] },
  number: { op: 'gte', values: [1] },
  boolean: { op: 'true' },
};

class HttpListFilterImpl implements HttpListFilter {
  /** The examples of the requests `requestOf` made; a request lives as long as the process. */
  private readonly _examples = new WeakMap<object, Readonly<Record<string, unknown>>>();
  /** The field types of the requests `requestOf` made, for `apply` without fields. */
  private readonly _types = new WeakMap<object, HttpFilterTypes>();

  exampleOf(request: unknown): Readonly<Record<string, unknown>> | undefined {
    return typeof request === 'function' ? this._examples.get(request) : undefined;
  }

  requestOf(fqn: string, fields: HttpFilterTypes): typeof HttpFilterRequest {
    const names = Object.keys(fields);
    if (names.length === 0) {
      throw new DeveloperError('leyyo.http.filter.no-fields', 'A filter request needs fields', {
        fqn,
        hint: 'The names of a filter come from the fields of its list; without any it takes no condition.',
        fix: 'Give the fields the list is filtered and sorted by, as httpListFilter.apply takes them.',
      });
    }
    const ops = [...new Set(names.flatMap((n) => OPS_OF[fields[n]?.type ?? 'text']))];

    @Fqn(`${fqn}Condition`)
    class Condition {
      @Field('leyyo.core.PlainText')
      @Choice(names)
      name!: string;
      @Field('leyyo.core.PlainText')
      @Choice(ops)
      op!: string;
      @Field('unknown[] | undefined')
      @MaxItems(MAX_VALUES)
      values?: unknown[];
    }

    @Fqn(`${fqn}Group`)
    class Group {
      @Field(arrayType(toNode(Condition)))
      @MinItems(2)
      @MaxItems(MAX_CONDITIONS)
      or!: Condition[];
    }

    @Fqn(`${fqn}Order`)
    class Order {
      @Field('leyyo.core.PlainText')
      @Choice(names)
      name!: string;
      @Field('leyyo.core.PlainText')
      @Choice(['asc', 'desc'])
      direction!: string;
    }

    @Fqn(fqn)
    class Request extends PageQuery {
      @Body()
      @Field('leyyo.core.PlainText | undefined')
      query?: string;
      @Body()
      @Field(
        unionType(arrayType(unionType(toNode(Condition), toNode(Group))), refType('undefined')),
      )
      @MaxItems(MAX_CONDITIONS)
      where?: (Condition | Group)[];
      @Body()
      @Field(unionType(arrayType(toNode(Order)), refType('undefined')))
      @MaxItems(MAX_ORDERS)
      orderBy?: Order[];
    }
    // `names` is not empty (checked above), so the first entry is there.
    for (const [name, field] of Object.entries(fields).slice(0, 1)) {
      this._examples.set(Request, {
        where: [{ name, ...EXAMPLE_OF[field.type] }],
        orderBy: [{ name, direction: 'asc' }],
      });
    }
    this._types.set(Request, fields);
    return Request;
  }

  /**
   * The records that match the search and every condition, sorted as asked (in their own order
   * otherwise).
   * @throws {ValidationError} for fields, operators, values or directions the list does not take.
   */
  apply<T>(records: readonly T[], input: HttpFilterRequest, given?: HttpFilterFields<T>): T[] {
    const fields = given ?? this._fieldsOf<T>(input);
    const issues = new FilterIssues();
    // The groups together may hold more than each may; checked before any of them is read.
    const count = (input.where ?? []).reduce((sum, c) => sum + ('or' in c ? c.or.length : 1), 0);
    if (count > MAX_CONDITIONS) {
      const reason = `more than ${String(MAX_CONDITIONS)} conditions`;
      issues.mismatch('$.where', 'leyyo.http.HttpFilterCondition[]', input.where, reason);
      throw ValidationError.of(issues.items);
    }
    // Each part is a list of conditions of which one holds: a group, or one condition alone.
    const conditions = (input.where ?? []).map((c, index) =>
      'or' in c
        ? this._group(c, index, fields, issues)
        : [this._condition(c, `$.where[${String(index)}]`, fields, issues)],
    );
    const orders = (input.orderBy ?? []).map((o, index) => this._order(o, index, fields, issues));
    if (issues.items.length > 0) {
      throw ValidationError.of(issues.items);
    }
    const parts = conditions as Condition<T>[][];
    const query = input.query?.trim().toLowerCase() ?? '';
    const texts = Object.values(fields).filter((f) => f.type === 'text');
    const matched = records.filter(
      (r) =>
        (query === '' ||
          texts.some((f) => {
            const value = f.of(r);
            return typeof value === 'string' && value.toLowerCase().includes(query);
          })) &&
        parts.every((part) => part.some((c) => this._matches(c.field.of(r), c.op, c))),
    );
    const sorts = orders as { readonly field: HttpFilterField<T>; readonly sign: number }[];
    if (sorts.length === 0) {
      return matched;
    }
    return matched.sort((a, b) => {
      for (const { field, sign } of sorts) {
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

  /** The fields of a request `requestOf` made, each read by its dotted name. */
  private _fieldsOf<T>(input: HttpFilterRequest): HttpFilterFields<T> {
    const types = this._types.get((input as object).constructor);
    if (types === undefined) {
      throw new DeveloperError('leyyo.http.filter.no-fields', 'A filter request needs fields', {
        hint: 'apply reads the fields of a request that httpListFilter.requestOf made; this one was not made by it.',
        fix: 'Give apply the fields of the list as its third argument, or take the request of requestOf as the route input.',
      });
    }
    return Object.fromEntries(
      Object.entries(types).map(([name, { type }]) => {
        const steps = name.split('.');
        const of = (record: T): unknown =>
          steps.reduce<unknown>(
            (value, step) =>
              typeof value === 'object' && value !== null && Object.hasOwn(value, step)
                ? (value as Record<string, unknown>)[step]
                : undefined,
            record,
          );
        return [name, { type, of }];
      }),
    );
  }

  private _group<T>(
    group: HttpFilterGroup,
    index: number,
    fields: HttpFilterFields<T>,
    issues: FilterIssues,
  ): (Condition<T> | undefined)[] {
    const at = `$.where[${String(index)}].or`;
    if (group.or.length < 2) {
      issues.mismatch(at, 'leyyo.http.HttpFilterGroup', group.or, 'fewer than 2 conditions');
      return [];
    }
    return group.or.map((c, inner) =>
      this._condition(c, `${at}[${String(inner)}]`, fields, issues),
    );
  }

  private _condition<T>(
    c: HttpFilterCondition,
    at: string,
    fields: HttpFilterFields<T>,
    issues: FilterIssues,
  ): Condition<T> | undefined {
    const field = this._field(c.name, `${at}.name`, fields, issues);
    if (field === undefined) {
      return undefined;
    }
    const ops = OPS_OF[field.type];
    if (!ops.includes(c.op)) {
      issues.choice(`${at}.op`, `operator of ${c.name}`, c.op, ops);
      return undefined;
    }
    const values = c.values ?? [];
    const arity = ARITY[c.op];
    const isCountRight = arity === 'many' ? values.length > 0 : values.length === arity;
    const jsType = JS_TYPE_OF[field.type];
    if (!isCountRight || !values.every((v) => typeof v === jsType)) {
      const count = arity === 'many' ? 'one or more' : String(arity);
      const reason = `${c.op} of ${c.name} takes ${count} values of type ${jsType}`;
      issues.mismatch(`${at}.values`, `${jsType}[]`, c.values, reason);
      return undefined;
    }
    return { field, op: c.op, values, set: new Set(arity === 'many' ? values : []) };
  }

  private _order<T>(
    o: HttpFilterOrder,
    index: number,
    fields: HttpFilterFields<T>,
    issues: FilterIssues,
  ): { readonly field: HttpFilterField<T>; readonly sign: number } | undefined {
    const at = `$.orderBy[${String(index)}]`;
    const field = this._field(o.name, `${at}.name`, fields, issues);
    if (o.direction !== 'asc' && o.direction !== 'desc') {
      issues.choice(`${at}.direction`, 'direction', o.direction, DIRECTIONS);
      return undefined;
    }
    return field === undefined ? undefined : { field, sign: o.direction === 'asc' ? 1 : -1 };
  }

  private _field<T>(
    name: string,
    path: string,
    fields: HttpFilterFields<T>,
    issues: FilterIssues,
  ): HttpFilterField<T> | undefined {
    const field = Object.hasOwn(fields, name) ? fields[name] : undefined;
    if (field === undefined) {
      issues.choice(path, 'field of the list', name, Object.keys(fields));
    }
    return field;
  }

  private _matches(value: unknown, op: string, c: Omit<Condition<never>, 'field'>): boolean {
    const [a, b] = c.values;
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
        return c.set.has(value);
      case 'starts':
        return typeof value === 'string' && value.startsWith(String(a));
      case 'ends':
        return typeof value === 'string' && value.endsWith(String(a));
      case 'contains':
        return typeof value === 'string' && value.includes(String(a));
      default:
        // `not-x` is the opposite of `x`; the operators were checked before.
        return !this._matches(value, op.slice('not-'.length), c);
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

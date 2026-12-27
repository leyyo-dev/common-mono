import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { errorTexts, parseInput, type TypeMismatchError, ValidationError } from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import {
  HttpFilterGroup,
  HttpFilterRequest,
  httpListFilter,
  PageQuery,
  type HttpFilterFields,
} from '@leyyo/common-http';

interface Order {
  readonly id: number;
  readonly title: string;
  readonly isPaid: boolean;
  readonly total?: number;
}

const ORDERS: readonly Order[] = [
  { id: 1, title: 'Lamp', isPaid: true, total: 30 },
  { id: 2, title: 'desk', isPaid: false, total: 120 },
  { id: 3, title: 'Desk lamp', isPaid: true },
];

const FIELDS: HttpFilterFields<Order> = {
  id: { type: 'number', of: (o) => o.id },
  title: { type: 'text', of: (o) => o.title },
  isPaid: { type: 'boolean', of: (o) => o.isPaid },
  total: { type: 'number', of: (o) => o.total },
};

const requestOf = (fields: Partial<HttpFilterRequest>): HttpFilterRequest =>
  Object.assign(new HttpFilterRequest(), fields);

describe('the list filter of the pag rule', () => {
  test('[common-t1172] a search, conditions and a sort; a missing value comes last, first when descending (as in PostgreSQL)', () => {
    const ids = (input: HttpFilterRequest): number[] =>
      httpListFilter.apply(ORDERS, input, FIELDS).map((o) => o.id);
    testMatch.same(ids(requestOf({ query: 'DESK' })), [2, 3]);
    testMatch.same(ids(requestOf({ where: [{ name: 'isPaid', op: 'true' }] })), [1, 3]);
    testMatch.same(
      ids(requestOf({ where: [{ name: 'total', op: 'between', values: [20, 100] }] })),
      [1],
    );
    testMatch.same(
      ids(requestOf({ where: [{ name: 'title', op: 'not-starts', values: ['D'] }] })),
      [1, 2],
    );
    testMatch.same(ids(requestOf({ orderBy: [{ name: 'total', direction: 'desc' }] })), [3, 2, 1]);
    testMatch.same(ids(requestOf({ orderBy: [{ name: 'total', direction: 'asc' }] })), [1, 2, 3]);
  });

  test('[common-t1173] a field, an operator, values or a direction the list does not take is a 422 of the input', () => {
    for (const input of [
      requestOf({ where: [{ name: 'secret', op: 'eq', values: [1] }] }),
      requestOf({ where: [{ name: 'title', op: 'matches', values: ['.*'] }] }),
      requestOf({ where: [{ name: 'id', op: 'eq', values: ['1'] }] }),
      requestOf({ where: [{ name: 'id', op: 'between', values: [1] }] }),
      requestOf({ where: [{ name: '__proto__', op: 'eq', values: [1] }] }),
      requestOf({ orderBy: [{ name: 'id', direction: 'up' }] }),
    ]) {
      assert.throws(() => httpListFilter.apply(ORDERS, input, FIELDS), ValidationError);
    }
  });

  test('[common-t1174] a page is { items, pagination } with the paging used and the total', () => {
    const paging = Object.assign(new PageQuery(), { limit: 2, offset: 1 });
    testMatch.like(httpListFilter.page(ORDERS, paging), {
      items: [{ id: 2 }, { id: 3 }],
      pagination: { limit: 2, offset: 1, total: 3 },
    });
  });
});

describe('groups of the list filter', () => {
  test('[common-t1799] a group joins its conditions with OR; it needs two; a body picks it by its or', () => {
    const ids = (input: HttpFilterRequest): number[] =>
      httpListFilter.apply(ORDERS, input, FIELDS).map((o) => o.id);
    const lamp = { name: 'title', op: 'eq', values: ['Lamp'] };
    const lampOrDear = {
      or: [
        { name: 'title', op: 'eq', values: ['Lamp'] },
        { name: 'total', op: 'gt', values: [100] },
      ],
    };
    testMatch.same(ids(requestOf({ where: [lampOrDear] })), [1, 2]);
    testMatch.same(ids(requestOf({ where: [lampOrDear, { name: 'isPaid', op: 'false' }] })), [2]);
    assert.throws(
      () => ids(requestOf({ where: [{ or: [{ name: 'title', op: 'eq', values: ['Lamp'] }] }] })),
      ValidationError,
    );
    assert.throws(
      () => ids(requestOf({ where: [{ or: [lamp, { name: 'secret', op: 'null' }] }] })),
      ValidationError,
    );
    // Through the input pipeline a group of one condition, or a group in a group, is a 422.
    for (const where of [[{ or: [lamp] }], [{ or: [lamp, { or: [lamp, lamp] }] }]]) {
      assert.throws(() => parseInput({ where }, HttpFilterRequest), ValidationError);
    }
    const parsed = parseInput<HttpFilterRequest>(
      { where: [lampOrDear, { name: 'isPaid', op: 'false' }] },
      HttpFilterRequest,
    );
    assert.ok(parsed.where?.[0] instanceof HttpFilterGroup);
    testMatch.same(ids(parsed), [2]);
  });
});

describe('the answer of a refused filter (nvl-1031)', () => {
  /** What a caller reads of each item: its path and its message. */
  const refusalsOf = (input: HttpFilterRequest): [string, string][] => {
    try {
      httpListFilter.apply(ORDERS, input, FIELDS);
    } catch (e) {
      assert.ok(e instanceof ValidationError);
      assert.equal(e.params['$status'], 422);
      return e.items.map((i) => [String(i.params['path']), errorTexts.localize(i)]);
    }
    assert.fail('the filter was taken');
  };

  test('[common-t2128] a refused name, operator or direction names the allowed ones, at the path of the body', () => {
    testMatch.same(refusalsOf(requestOf({ where: [{ name: 'secret', op: 'eq', values: [1] }] })), [
      [
        '$.where[0].name',
        'Expected one of id, title, isPaid, total at $.where[0].name (field of the list)',
      ],
    ]);
    testMatch.same(refusalsOf(requestOf({ where: [{ name: 'isPaid', op: 'gt', values: [1] }] })), [
      [
        '$.where[0].op',
        'Expected one of eq, not-eq, null, not-null, undefined, not-undefined, true, false at $.where[0].op (operator of isPaid)',
      ],
    ]);
    testMatch.same(refusalsOf(requestOf({ orderBy: [{ name: 'id', direction: 'up' }] })), [
      ['$.orderBy[0].direction', 'Expected one of asc, desc at $.orderBy[0].direction (direction)'],
    ]);
  });

  test('[common-t2129] every refusal of a request is one item of one answer; values say what the operator takes', () => {
    const refusals = refusalsOf(
      requestOf({
        where: [
          { name: 'id', op: 'between', values: [1] },
          {
            or: [
              { name: 'title', op: 'eq', values: ['Lamp'] },
              { name: 'secret', op: 'null' },
            ],
          },
          { name: 'total', op: 'in' },
        ],
        orderBy: [{ name: 'colour', direction: 'asc' }],
      }),
    );
    testMatch.same(
      refusals.map(([path]) => path),
      ['$.where[0].values', '$.where[1].or[1].name', '$.where[2].values', '$.orderBy[0].name'],
    );
    assert.match(refusals[0]?.[1] ?? '', /between of id takes 2 values of type number/);
    assert.match(refusals[2]?.[1] ?? '', /in of total takes one or more values of type number/);
  });

  test('[common-t2155] a filter has at most 100 conditions, 10 sorts and 1000 values, in its body and in apply', () => {
    const one = { name: 'title', op: 'gt', values: ['a'] };
    const many = (count: number) => Array.from({ length: count }, () => one);
    const pathsOf = (work: () => unknown): string[] => {
      try {
        work();
      } catch (e) {
        assert.ok(e instanceof ValidationError);
        return e.items.map((i) => (i as TypeMismatchError).path);
      }
      return [];
    };
    const body = (input: object) => () => parseInput(input, HttpFilterRequest);
    testMatch.same(pathsOf(body({ where: many(100) })), []);
    testMatch.same(pathsOf(body({ where: many(101) })), ['$.where']);
    testMatch.same(
      pathsOf(
        body({ orderBy: Array.from({ length: 11 }, () => ({ name: 'id', direction: 'asc' })) }),
      ),
      ['$.orderBy'],
    );
    testMatch.same(
      pathsOf(body({ where: [{ name: 'id', op: 'in', values: new Array(1001).fill(1) }] })),
      ['$.where[0].values'],
    );
    // Two groups, each within its own limit.
    const groups = { limit: 10, offset: 0, where: [{ or: many(60) }, { or: many(60) }] };
    testMatch.same(
      pathsOf(() => httpListFilter.apply(ORDERS, groups, FIELDS)),
      ['$.where'],
    );
  });

  describe('the filter request of one list', () => {
    const OrderFilter = httpListFilter.requestOf('listfiltertest.OrderFilter', FIELDS);
    const itemsOf = (work: () => unknown): { path: string; name: string; message: string }[] => {
      try {
        work();
      } catch (e) {
        assert.ok(e instanceof ValidationError);
        return e.items.map((i) => ({
          path: (i as TypeMismatchError).path,
          name: i.constructor.name,
          message: i.message,
        }));
      }
      return [];
    };

    test("[common-t2233] a body with only the list's names, operators and directions is read and filters as apply does", () => {
      const parsed = parseInput<HttpFilterRequest>(
        {
          where: [
            {
              or: [
                { name: 'title', op: 'contains', values: ['lamp'] },
                { name: 'id', op: 'eq', values: [2] },
              ],
            },
          ],
          orderBy: [{ name: 'id', direction: 'desc' }],
        },
        OrderFilter,
      );
      assert.ok(parsed instanceof OrderFilter);
      testMatch.same(
        httpListFilter.apply(ORDERS, parsed, FIELDS).map((o) => o.id),
        [3, 2],
      );
    });

    test('[common-t2234] a name, an operator or a direction the list does not take is read as text and refused by apply, at its path, naming the allowed values, as on HttpFilterRequest', () => {
      const body = {
        where: [
          { name: 'secret', op: 'eq', values: [1] },
          { name: 'id', op: 'matches', values: ['*'] },
        ],
        orderBy: [{ name: 'id', direction: 'up' }],
      };
      const parsed = parseInput<HttpFilterRequest>(body, OrderFilter);
      const own = itemsOf(() => httpListFilter.apply(ORDERS, parsed, FIELDS));
      const shared = itemsOf(() =>
        httpListFilter.apply(ORDERS, parseInput(body, HttpFilterRequest), FIELDS),
      );
      testMatch.same(
        own.map((i) => i.path),
        ['$.where[0].name', '$.where[1].op', '$.orderBy[0].direction'],
      );
      testMatch.same(own, shared);
      assert.ok(own.every((i) => i.name === 'ChoiceMismatchError'));
      assert.match(own[0]?.message ?? '', /isPaid/);
      assert.match(own[2]?.message ?? '', /desc/);
    });

    test('[common-t2258] the example of a filter request is one its route takes, for a field of every type; another class has none (nvl-1031)', () => {
      const fieldsOf = (type: 'text' | 'number' | 'boolean'): HttpFilterFields<Order> =>
        Object.fromEntries(
          Object.entries(FIELDS)
            .filter(([, f]) => f.type === type)
            .slice(-1),
        );
      const examples = (['text', 'number', 'boolean'] as const).map((type) => {
        const request = httpListFilter.requestOf(`listfiltertest.Example${type}`, fieldsOf(type));
        const example = httpListFilter.exampleOf(request);
        assert.ok(example !== undefined);
        const parsed = parseInput<HttpFilterRequest>(example, request);
        assert.deepEqual(
          itemsOf(() => httpListFilter.apply(ORDERS, parsed, fieldsOf(type))),
          [],
        );
        return example;
      });
      testMatch.same(examples, [
        {
          where: [{ name: 'title', op: 'starts', values: ['a'] }],
          orderBy: [{ name: 'title', direction: 'asc' }],
        },
        {
          where: [{ name: 'total', op: 'gte', values: [1] }],
          orderBy: [{ name: 'total', direction: 'asc' }],
        },
        {
          where: [{ name: 'isPaid', op: 'true' }],
          orderBy: [{ name: 'isPaid', direction: 'asc' }],
        },
      ]);
      assert.equal(httpListFilter.exampleOf(PageQuery), undefined);
      assert.equal(httpListFilter.exampleOf({}), undefined);
    });

    test('[common-t2285] apply takes the fields of a request that requestOf made, each read by its dotted name, and refuses a name of the records the request does not list; another request still needs its fields (nvl-1031)', () => {
      interface Customer {
        readonly name: string;
        readonly secret: string;
        readonly address: { readonly city: string };
      }
      const customers: readonly Customer[] = [
        { name: 'Ada', secret: 'x', address: { city: 'Izmir' } },
        { name: 'Bo', secret: 'y', address: { city: 'Ankara' } },
        { name: 'Cy', secret: 'z', address: { city: 'Izmir' } },
      ];
      const CustomerFilter = httpListFilter.requestOf('listfiltertest.CustomerFilter', {
        name: { type: 'text' },
        'address.city': { type: 'text' },
      });
      const parsed = parseInput<HttpFilterRequest>(
        {
          where: [{ name: 'address.city', op: 'eq', values: ['Izmir'] }],
          orderBy: [{ name: 'name', direction: 'desc' }],
        },
        CustomerFilter,
      );
      testMatch.same(
        httpListFilter.apply(customers, parsed).map((c) => c.name),
        ['Cy', 'Ada'],
      );
      const secret = parseInput<HttpFilterRequest>(
        { where: [{ name: 'secret', op: 'eq', values: ['x'] }] },
        CustomerFilter,
      );
      testMatch.same(
        itemsOf(() => httpListFilter.apply(customers, secret)).map((i) => i.path),
        ['$.where[0].name'],
      );
      assert.throws(
        () => httpListFilter.apply(ORDERS, requestOf({ query: 'desk' })),
        testMatch.error({ message: 'A filter request needs fields' }),
      );
    });

    test('[common-t2235] a list without fields gets no filter request', () => {
      assert.throws(
        () => httpListFilter.requestOf('listfiltertest.Empty', {}),
        testMatch.error({ message: 'A filter request needs fields' }),
      );
    });
  });
});

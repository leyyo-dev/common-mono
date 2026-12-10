import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { BadRequestError, parseInput, ValidationError } from '@leyyo/core';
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

  test('[common-t1173] a field, an operator, values or a direction the list does not take is a 400', () => {
    for (const input of [
      requestOf({ where: [{ name: 'secret', op: 'eq', values: [1] }] }),
      requestOf({ where: [{ name: 'title', op: 'matches', values: ['.*'] }] }),
      requestOf({ where: [{ name: 'id', op: 'eq', values: ['1'] }] }),
      requestOf({ where: [{ name: 'id', op: 'between', values: [1] }] }),
      requestOf({ where: [{ name: '__proto__', op: 'eq', values: [1] }] }),
      requestOf({ orderBy: [{ name: 'id', direction: 'up' }] }),
    ]) {
      assert.throws(() => httpListFilter.apply(ORDERS, input, FIELDS), BadRequestError);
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
      BadRequestError,
    );
    assert.throws(
      () => ids(requestOf({ where: [{ or: [lamp, { name: 'secret', op: 'null' }] }] })),
      BadRequestError,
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

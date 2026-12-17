import { describe, test } from 'vitest';
import { testMatch } from '@leyyo/core/testing';
import { strict as assert } from 'node:assert';
import { getFqn } from '@leyyo/core';
import { PageQuery, SystemParamItems } from '@leyyo/common-http';

describe('system parameters', () => {
  test('[common-t1333] are the names without a dot that only Leyyo gives a meaning (pag.1)', () => {
    testMatch.same(
      [...SystemParamItems],
      ['query', 'limit', 'offset', 'sort', 'fields', 'actions', 'pageToken', 'count', 'revision'],
    );
  });
});

describe('page query', () => {
  test('[common-t1339] PageQuery has an FQN, so a handler typed with it is recorded', () => {
    assert.equal(getFqn(PageQuery), 'leyyo.http.PageQuery');
  });
});

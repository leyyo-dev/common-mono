import { describe, test } from 'vitest';
import { testMatch } from '@leyyo/core/testing';
import { SystemParamItems } from '@leyyo/common-http';

describe('system parameters', () => {
  test('[common-t1333] are the names without a dot that only Leyyo gives a meaning (pag.1)', () => {
    testMatch.same(
      [...SystemParamItems],
      ['query', 'limit', 'offset', 'sort', 'fields', 'actions', 'revision'],
    );
  });
});

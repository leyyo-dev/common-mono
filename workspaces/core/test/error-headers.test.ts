import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { errorHeaders, InternalServerError, UnauthorizedError } from '@leyyo/core';

describe('errorHeaders', () => {
  test('[common-t1302] an error carries the headers of its answer beside it, never in its params', () => {
    const error = errorHeaders.set(new UnauthorizedError(), { 'WWW-Authenticate': 'Bearer' });
    assert.ok(error instanceof UnauthorizedError);
    assert.deepEqual(errorHeaders.of(error), { 'WWW-Authenticate': 'Bearer' });
    errorHeaders.set(error, { 'WWW-Authenticate': 'Basic realm="api"', 'Retry-After': '5' });
    assert.deepEqual(errorHeaders.of(error), {
      'WWW-Authenticate': 'Basic realm="api"',
      'Retry-After': '5',
    });
    assert.ok(!JSON.stringify(error.params).includes('WWW-Authenticate'));
    assert.equal(errorHeaders.of(new UnauthorizedError()), undefined);
    assert.equal(errorHeaders.of('text'), undefined);
    assert.equal(errorHeaders.of(undefined), undefined);
  });

  test('[common-t1303] the headers of a cause reach the error that wraps it; its own win', () => {
    const cause = errorHeaders.set(new UnauthorizedError(), {
      'WWW-Authenticate': 'Bearer',
      'Retry-After': '1',
    });
    const wrapped = errorHeaders.set(InternalServerError.cast(cause), {
      'Retry-After': '9',
    });
    assert.deepEqual(errorHeaders.of(wrapped), {
      'WWW-Authenticate': 'Bearer',
      'Retry-After': '9',
    });
  });
});

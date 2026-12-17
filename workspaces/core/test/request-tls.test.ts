import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'vitest';
import { requestTls, type CallRequest } from '@leyyo/core';

afterEach(() => {
  requestTls.useProxyResolver(undefined);
});

describe('requestTls', () => {
  test("[common-t1978] reads a trusted proxy's scheme first, else the transport's", () => {
    const plain: CallRequest = { headers: {}, query: {}, isTls: false };
    const unknown: CallRequest = { headers: {}, query: {} };
    assert.equal(requestTls.of(plain), false);
    assert.equal(requestTls.of({ ...plain, isTls: true }), true);
    assert.equal(requestTls.of(unknown), undefined);
    requestTls.useProxyResolver((r) =>
      r.headers['x-forwarded-proto'] === undefined
        ? undefined
        : r.headers['x-forwarded-proto'] === 'https',
    );
    assert.equal(requestTls.of({ ...plain, headers: { 'x-forwarded-proto': 'https' } }), true);
    assert.equal(
      requestTls.of({ headers: { 'x-forwarded-proto': 'http' }, query: {}, isTls: true }),
      false,
    );
    assert.equal(requestTls.of(plain), false);
  });
});

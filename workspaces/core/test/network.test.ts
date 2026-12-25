import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { networkErrors } from '@leyyo/core';

/** An error of Node.js with a code, as its sockets throw them. */
function coded(code: string, extra: object = {}): object {
  return Object.assign(new Error(code), { code }, extra);
}

describe('network errors', () => {
  test('[common-t866] finds the code of a socket error', () => {
    assert.equal(networkErrors.codeOf(coded('ECONNREFUSED')), 'ECONNREFUSED');
    assert.equal(networkErrors.isNetwork(coded('EAI_AGAIN')), true);
    assert.ok(networkErrors.codes.has('UND_ERR_SOCKET'));
  });

  test('[common-t1300] the DNS failures of node:dns are network errors', () => {
    assert.equal(networkErrors.isNetwork(coded('ETIMEOUT')), true);
    assert.equal(networkErrors.isNetwork(coded('ESERVFAIL')), true);
  });

  test('[common-t2166] a used up port range and a socket closed below the request are network errors', () => {
    for (const code of ['EADDRNOTAVAIL', 'ENOTCONN', 'ERR_SOCKET_CLOSED']) {
      assert.equal(networkErrors.isNetwork(coded(code)), true);
    }
    // The body of the caller may have broken, and a wrong certificate is no outage.
    assert.equal(networkErrors.isNetwork(coded('ERR_STREAM_PREMATURE_CLOSE')), false);
    assert.equal(networkErrors.isNetwork(coded('CERT_HAS_EXPIRED')), false);
  });

  test('[common-t867] other codes and other values are not network errors', () => {
    assert.equal(networkErrors.codeOf(coded('ENOENT')), undefined);
    assert.equal(networkErrors.isNetwork(new Error('boom')), false);
    assert.equal(networkErrors.isNetwork('ECONNRESET'), false);
    assert.equal(networkErrors.isNetwork(undefined), false);
  });

  test('[common-t868] follows the cause of fetch and the errors of an aggregate', () => {
    const fetchFailed = new TypeError('fetch failed', { cause: coded('UND_ERR_CONNECT_TIMEOUT') });
    assert.equal(networkErrors.codeOf(fetchFailed), 'UND_ERR_CONNECT_TIMEOUT');
    const tried = new AggregateError([new Error('first'), coded('ECONNREFUSED')], 'connect');
    assert.equal(networkErrors.codeOf(tried), 'ECONNREFUSED');
  });

  test('[common-t869] stops at a cycle and below five levels', () => {
    const cyclic: { cause?: unknown } = {};
    cyclic.cause = cyclic;
    assert.equal(networkErrors.codeOf(cyclic), undefined);
    let deep: object = coded('ECONNRESET');
    for (let level = 0; level < 6; level++) {
      deep = { cause: deep };
    }
    assert.equal(networkErrors.codeOf(deep), undefined);
    let near: object = coded('ECONNRESET');
    for (let level = 0; level < 5; level++) {
      near = { cause: near };
    }
    assert.equal(networkErrors.codeOf(near), 'ECONNRESET');
  });
});

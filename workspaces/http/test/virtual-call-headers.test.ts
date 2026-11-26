import { describe, test } from 'vitest';
import { testMatch } from '@leyyo/core/testing';
import { strict as assert } from 'node:assert';
import { virtualCallHeaders, type VirtualCallLimits } from '@leyyo/common-http';

const limits: VirtualCallLimits = {
  allowed: ['Accept', 'accept-language', 'prefer'],
  denied: [],
  maxHeaders: 3,
  maxHeaderBytes: 64,
};

describe('virtual call headers', () => {
  test('[common-t1381] the headers of who the caller is and where the call comes from are never set', () => {
    for (const name of [
      'authorization',
      'cookie',
      'dpop',
      'host',
      'forwarded',
      'caller',
      'traceparent',
      'baggage',
      'correlation-id',
      'content-type',
      'x-forwarded-for',
      'proxy-connection',
    ]) {
      assert.equal(virtualCallHeaders.isNeverSet(name), true, name);
    }
    assert.equal(virtualCallHeaders.isNeverSet('accept-language'), false);
    assert.equal(
      virtualCallHeaders.isNeverSet('x-gateway-user', new Set(['x-gateway-user'])),
      true,
    );
  });

  test('[common-t1382] names are trimmed and lower case, empty ones dropped', () => {
    testMatch.same(
      [...virtualCallHeaders.names([' Accept ', 'PREFER', '', '  '])],
      ['accept', 'prefer'],
    );
  });

  test('[common-t1383] refused lists the allowed headers no call may set, the denied ones included', () => {
    testMatch.same(
      virtualCallHeaders.refused(['Accept', 'Authorization', 'X-Forwarded-Host'], []),
      ['authorization', 'x-forwarded-host'],
    );
    testMatch.same(virtualCallHeaders.refused(['x-gateway-user'], [' X-Gateway-User ']), [
      'x-gateway-user',
    ]);
    testMatch.same(virtualCallHeaders.refused(['accept', 'prefer'], []), []);
  });

  test('[common-t1384] check takes no headers or the allowed ones, and refuses another or a never-set one by its lower-case name', () => {
    assert.equal(virtualCallHeaders.check({}, limits), undefined);
    assert.equal(
      virtualCallHeaders.check({ Accept: 'a', 'Accept-Language': 'tr' }, limits),
      undefined,
    );
    testMatch.same(virtualCallHeaders.check({ Accept: 'a', 'If-Match': '"1"' }, limits), {
      notAllowed: 'if-match',
    });
    // Listed by mistake, still never set.
    testMatch.same(
      virtualCallHeaders.check({ Cookie: 'sid=1' }, { ...limits, allowed: ['cookie'] }),
      { notAllowed: 'cookie' },
    );
    testMatch.same(virtualCallHeaders.check({ Prefer: 'x' }, { ...limits, denied: ['PREFER'] }), {
      notAllowed: 'prefer',
    });
  });

  test('[common-t1385] check refuses too many or too large headers before their names', () => {
    testMatch.same(
      virtualCallHeaders.check({ a: '1', b: '2', c: '3', Authorization: 'x' }, limits),
      { tooLarge: { headers: 4, bytes: 20, maxHeaders: 3, maxBytes: 64 } },
    );
    testMatch.same(virtualCallHeaders.check({ Accept: 'é'.repeat(30) }, limits), {
      tooLarge: { headers: 1, bytes: 66, maxHeaders: 3, maxBytes: 64 },
    });
  });

  test('[common-t1386] cookies keeps all, the named ones or none', () => {
    const header = 'sid=abc; tracker=xyz;  lang=tr';
    assert.equal(virtualCallHeaders.cookies(header, undefined), header);
    assert.equal(virtualCallHeaders.cookies(header, [' sid', 'lang']), 'sid=abc; lang=tr');
    assert.equal(virtualCallHeaders.cookies(header, []), '');
  });

  test('[common-t1387] ofResult keeps only the result headers, never Set-Cookie', () => {
    testMatch.same(
      virtualCallHeaders.ofResult({
        ETag: '"v1"',
        'Set-Cookie': ['sid=secret; HttpOnly'],
        Location: '/orders/1',
        'X-Powered-By': 'x',
        vary: 'Accept-Language',
      }),
      { ETag: '"v1"', Location: '/orders/1', vary: 'Accept-Language' },
    );
  });
});

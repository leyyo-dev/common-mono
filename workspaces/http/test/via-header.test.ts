import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { asl, systemInfo, testResets } from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import { viaHeader, virtualCallHeaders } from '@leyyo/common-http';

afterEach(async () => {
  await testResets.$testRun();
});

describe('Via header', () => {
  test('[common-t1646] parses and formats hops, comments with commas included', () => {
    testMatch.same(viaHeader.parse('1.0 fred, 1.1 p.example.net:8080 (Acme, CDN), bad'), [
      { protocol: '1.0', by: 'fred' },
      { protocol: '1.1', by: 'p.example.net:8080', comment: '(Acme, CDN)' },
    ]);
    testMatch.same(viaHeader.parse(undefined), []);
    assert.equal(
      viaHeader.format([
        { protocol: 'HTTP/2', by: 'edge', comment: '(cdn)' },
        { protocol: '1.1', by: 'gw' },
      ]),
      'HTTP/2 edge (cdn), 1.1 gw',
    );
    assert.equal(virtualCallHeaders.isNeverSet('via'), true);
    assert.equal(virtualCallHeaders.isNeverSet('request-timeout'), true);
    assert.equal(virtualCallHeaders.isNeverSet('x-correlation-id'), true);
    assert.equal(virtualCallHeaders.isNeverSet('x-idempotency-key'), false);
  });

  test('[common-t1647] keeps the hops of the incoming call and sends them on with this service last', () => {
    const own = `1.1 ${systemInfo.serviceName ?? 'leyyo'}`;
    assert.equal(viaHeader.format([viaHeader.own]), own);
    asl.$test({}, () => {
      viaHeader.fromInbound({ VIA: '1.0 fred, 1.1 gw (Acme)' });
      testMatch.same(viaHeader.hops, [
        { protocol: '1.0', by: 'fred' },
        { protocol: '1.1', by: 'gw', comment: '(Acme)' },
      ]);
      const headers: Record<string, string> = {};
      viaHeader.toHeaders(headers);
      testMatch.same(headers, { Via: `1.0 fred, 1.1 gw (Acme), ${own}` });
      const given: Record<string, string> = { via: '1.1 mine' };
      viaHeader.toHeaders(given);
      testMatch.same(given, { Via: `1.1 mine, ${own}` });
    });
    asl.$test({}, () => {
      viaHeader.fromInbound({
        via: Array.from({ length: 40 }, (_v, i) => `1.1 h${String(i)}`).join(', '),
      });
      assert.equal(viaHeader.hops.length, 32);
      assert.equal(viaHeader.hops[0]?.by, 'h8');
    });
    const outside: Record<string, string> = {};
    viaHeader.toHeaders(outside);
    testMatch.same(outside, { Via: own });
  });
});

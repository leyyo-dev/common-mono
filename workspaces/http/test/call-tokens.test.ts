import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { getFqn, HandlerContext, testResets, Token, token } from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import {
  HTTP_REQUEST,
  HTTP_RESPONSE,
  type HttpRequest,
  type HttpResponseControl,
} from '@leyyo/common-http';

afterEach(async () => {
  await testResets.$testRun();
});

class OrderApi {
  create(): void {
    // the handler of the call; the test only needs its class
  }
}

describe('call tokens', () => {
  test('[common-t1663] HTTP_REQUEST and HTTP_RESPONSE are single tokens under their FQNs; a second one of either name is refused', () => {
    assert.ok(HTTP_REQUEST instanceof Token);
    assert.ok(HTTP_RESPONSE instanceof Token);
    assert.equal(HTTP_REQUEST.fqn, 'leyyo.http.Request');
    assert.equal(HTTP_RESPONSE.fqn, 'leyyo.http.Response');
    assert.equal(getFqn(HTTP_REQUEST), 'leyyo.http.Request');
    assert.throws(
      () => token<HttpRequest>('leyyo.http.Request'),
      testMatch.error({ code: 'leyyo.core.fqn.duplicated' }),
    );
    assert.throws(
      () => token<HttpResponseControl>('leyyo.http.Response'),
      testMatch.error({ code: 'leyyo.core.fqn.duplicated' }),
    );
  });

  test('[common-t1664] a request and an answer control set in a handler context are read back through the tokens of the contract', () => {
    const ctx = new HandlerContext({ context: 'http', host: OrderApi, member: 'create', raw: {} });
    const request: HttpRequest = {
      method: 'POST',
      path: '/orders/7',
      params: { orderId: '7' },
      query: {},
      headers: { 'idempotency-key': 'k-1' },
      body: { total: 12 },
      files: {},
    };
    const set: [string, string][] = [];
    const control: HttpResponseControl = {
      setStatus: () => undefined,
      setHeader: (name, value) => {
        set.push([name, value]);
      },
      setContentType: () => undefined,
      setCookie: () => undefined,
    };
    ctx.setLocal(HTTP_REQUEST, request);
    ctx.setLocal(HTTP_RESPONSE, control);
    assert.equal(ctx.find(HTTP_REQUEST), request);
    testMatch.same(ctx.find(HTTP_REQUEST)?.params, { orderId: '7' });
    ctx.find(HTTP_RESPONSE)?.setHeader('ETag', '"rev-7"');
    testMatch.same(set, [['ETag', '"rev-7"']]);
  });
});

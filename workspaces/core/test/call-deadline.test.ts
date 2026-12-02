import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { asl, CallDeadlineError, callDeadline, GatewayTimeoutError, testResets } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

describe('call deadline', () => {
  test('[common-t1642] reads Request-Timeout as decimal seconds, its X- form too', () => {
    assert.equal(callDeadline.header, 'Request-Timeout');
    assert.equal(callDeadline.fromHeaders({ 'request-timeout': '5' }), 5000);
    assert.equal(callDeadline.fromHeaders({ 'Request-Timeout': '0.25' }), 250);
    assert.equal(callDeadline.fromHeaders({ 'x-request-timeout': '1.5' }), 1500);
    assert.equal(callDeadline.fromHeaders({ 'request-timeout': '9999999999' }), 2_147_483_647);
    for (const bad of ['-1', '1.2345', 'soon', '1e3', '']) {
      assert.equal(callDeadline.fromHeaders({ 'request-timeout': bad }), undefined, bad);
    }
    assert.equal(callDeadline.fromHeaders({}), undefined);
  });

  test('[common-t1643] the context keeps the earlier deadline and sends the time left', () => {
    assert.equal(callDeadline.remainingMs, undefined);
    callDeadline.set(1000);
    assert.equal(callDeadline.remainingMs, undefined);
    asl.$test({}, () => {
      assert.equal(callDeadline.signal, undefined);
      callDeadline.fromInbound({ 'request-timeout': '2' });
      const first = callDeadline.remainingMs ?? 0;
      assert.ok(first > 1900 && first <= 2000, String(first));
      callDeadline.set(60_000);
      assert.ok((callDeadline.remainingMs ?? 0) <= 2000);
      callDeadline.set(500);
      assert.ok((callDeadline.remainingMs ?? 0) <= 500);
      const headers: Record<string, string> = { 'request-timeout': '0.1' };
      callDeadline.toHeaders(headers, 10_000);
      testMatch.same(headers, { 'Request-Timeout': '0.1' });
      const own: Record<string, string> = {};
      callDeadline.toHeaders(own, 10_000);
      const sent = Number(own['Request-Timeout']);
      assert.ok(sent > 0.4 && sent <= 0.5, String(sent));
    });
    const outside: Record<string, string> = {};
    callDeadline.toHeaders(outside);
    testMatch.same(outside, {});
    callDeadline.toHeaders(outside, 3000);
    testMatch.same(outside, { 'Request-Timeout': '3' });
  });

  test('[common-t1644] the signal aborts with a CallDeadlineError when the deadline passes', async () => {
    await asl.$test({}, async () => {
      callDeadline.set(20);
      const signal = callDeadline.signal;
      assert.ok(signal !== undefined);
      assert.equal(callDeadline.signal, signal);
      assert.equal(signal.aborted, false);
      await testTool.until(() => signal.aborted);
      assert.ok(signal.reason instanceof CallDeadlineError);
      assert.ok(signal.reason instanceof GatewayTimeoutError);
      assert.equal(callDeadline.remainingMs, 0);
    });
    asl.$test({}, () => {
      callDeadline.set(0);
      assert.equal(callDeadline.signal?.aborted, true);
    });
  });
});

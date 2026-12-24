import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  CallDeadlineError,
  callDeadline,
  DeveloperError,
  GatewayTimeoutError,
  testResets,
} from '@leyyo/core';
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

  test('[common-t2145] the signal of a call that ended frees its context and its timer; one of a running call, or that is still held, aborts', async () => {
    setFlagsFromString('--expose-gc');
    const collect = runInNewContext('gc') as () => void;
    const timers = (): number =>
      process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;
    const gone: WeakRef<object>[] = [];
    const before = timers();
    // Calls whose caller waits for days, as any client may say.
    for (let index = 0; index < 200; index++) {
      await asl.$test({}, async () => {
        callDeadline.set(2_000_000_000);
        const body = { size: index };
        callDeadline.signal?.addEventListener('abort', () => body.size++);
        gone.push(new WeakRef(body));
        await Promise.resolve();
      });
    }
    // A running call that waits for nothing but its signal: only the timer can end it.
    const alone = asl.$test({}, async () => {
      callDeadline.set(400);
      const { signal } = callDeadline;
      await new Promise<void>((resolve) => {
        signal?.addEventListener('abort', () => {
          resolve();
        });
      });
      return signal?.reason as unknown;
    });
    // The signal kept by work the call left behind.
    const kept = await asl.$test({}, async () => {
      callDeadline.set(400);
      await Promise.resolve();
      return callDeadline.signal;
    });
    await testTool.until(() => {
      collect();
      return gone.every((r) => r.deref() === undefined) && timers() <= before + 5;
    });
    assert.ok((await alone) instanceof CallDeadlineError);
    await testTool.until(() => kept?.aborted === true);
    assert.ok(kept?.reason instanceof CallDeadlineError);
  });

  test('[common-t2028] a message carries its deadline as a time, given per publish', () => {
    assert.equal(callDeadline.messageHeader, 'Deadline');
    const at = Date.UTC(2026, 11, 19, 10, 15, 0, 250);
    const headers: Record<string, string> = { deadline: 'old' };
    callDeadline.toMessage(headers, at);
    testMatch.same(headers, { Deadline: '2026-12-19T10:15:00.250Z' });
    callDeadline.toMessage(headers, new Date(at + 1000));
    testMatch.same(headers, { Deadline: '2026-12-19T10:15:01.250Z' });
    // Never the deadline of the publishing call, and never its time left.
    asl.$test({}, () => {
      callDeadline.set(500);
      const own: Record<string, string> = {};
      callDeadline.toMessage(own, at);
      testMatch.same(own, { Deadline: '2026-12-19T10:15:00.250Z' });
    });
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, 9e15, new Date('soon')]) {
      assert.throws(
        () => {
          callDeadline.toMessage({}, bad);
        },
        (e: unknown) =>
          e instanceof DeveloperError && e.code === 'leyyo.core.call-deadline.invalid-time',
        String(bad),
      );
    }
  });

  test('[common-t2029] a delivered message sets the deadline of its call; past it, no time is left', () => {
    const soon = new Date(Date.now() + 2000).toISOString();
    const outside = callDeadline.fromMessage({ deadline: soon });
    assert.ok(outside !== undefined && outside > 1900 && outside <= 2000, String(outside));
    asl.$test({}, () => {
      const left = callDeadline.fromMessage({ 'X-Deadline': soon });
      assert.ok(left !== undefined && left > 1900 && left <= 2000, String(left));
      const remaining = callDeadline.remainingMs ?? 0;
      assert.ok(remaining > 1900 && remaining <= 2000, String(remaining));
      // A later time never lengthens it.
      callDeadline.fromMessage({ Deadline: new Date(Date.now() + 60_000).toISOString() });
      assert.ok((callDeadline.remainingMs ?? 0) <= 2000);
    });
    asl.$test({}, () => {
      // The message waited past its deadline: the transport does not run it.
      assert.equal(callDeadline.fromMessage({ deadline: '2020-01-01T00:00:00Z' }), 0);
      assert.equal(callDeadline.remainingMs, 0);
      assert.equal(callDeadline.signal?.aborted, true);
    });
    asl.$test({}, () => {
      for (const bad of [
        '',
        'soon',
        '1766139300',
        '2026-12-19',
        '2026-12-19T10:15:00+03:00',
        '2026-13-40T10:15:00Z',
      ]) {
        assert.equal(callDeadline.fromMessage({ deadline: bad }), undefined, bad);
      }
      assert.equal(callDeadline.fromMessage({}), undefined);
      // The time left of a request is not a message's deadline.
      assert.equal(callDeadline.fromMessage({ 'request-timeout': '2' }), undefined);
      assert.equal(callDeadline.remainingMs, undefined);
    });
  });
});

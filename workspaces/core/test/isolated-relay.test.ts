import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  config,
  isolated,
  IsolatedAbortedError,
  NotFoundError,
  PERMISSIONS,
  testResets,
  type IsolatedRunOptions,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import type { Nester } from './fixtures/isolated/nested.ts';
import type { RelayUser } from './fixtures/isolated/relay-user.ts';
import { isolatedCtx, Period } from './fixtures/isolated/shared.ts';

afterEach(async () => {
  await testResets.$testRun();
});

/**
 * Workers of the tests load the core the test process does: its TypeScript sources, or its bundled
 * dist/ (`npm run test:dist`); the fixtures are TypeScript either way (tsx).
 */
const OPTIONS: IsolatedRunOptions = {
  execArgv:
    process.env['LEYYO_TEST_MODE'] === 'dist'
      ? ['--import', 'tsx']
      : ['--conditions=@leyyo/common-mono', '--import', 'tsx'],
};
const user = isolated.entry<RelayUser>(
  'isolated-test.RelayUser',
  new URL('./fixtures/isolated/relay-user.ts', import.meta.url),
);

const loadConfig = (): void => {
  config.load({ sources: [testTool.source({ IW_REPORT_API_KEY: 'k-1' }, 'env')] });
};

/** A handler of the tests that waits for its signal and records its start and its abort. */
const hanging =
  (started: unknown[], reasons: string[]) => (_payload: unknown, signal: AbortSignal) =>
    new Promise<void>((resolve) => {
      started.push(asl.correlationId);
      signal.addEventListener('abort', () => {
        const reason: unknown = signal.reason;
        reasons.push(reason instanceof Error ? reason.name : String(reason));
        resolve();
      });
    });

describe('isolated relay', { timeout: 30_000 }, () => {
  test('[common-t1531] runs the calls of a worker on the main thread in their order and in the context of the call', async () => {
    loadConfig();
    const seen: { payload: unknown; kind: string; correlationId: string; tenantId: string }[] = [];
    let permissions: readonly string[] | undefined;
    isolated.relay.register('isolated-test.echo', (payload) => {
      seen.push({
        payload,
        kind: asl.kind ?? '',
        correlationId: asl.correlationId ?? '',
        tenantId: isolatedCtx.tenantId ?? '',
      });
      permissions = asl.find(PERMISSIONS);
      return payload instanceof Period ? payload.month : (payload as { n: number }).n * 2;
    });
    const { result, correlationId } = await asl.run('cron', async () => {
      asl.set(PERMISSIONS, ['reports.read']);
      return { result: await user.run('sendAll', [20], OPTIONS), correlationId: asl.correlationId };
    });
    assert.equal(result.correlationId, correlationId);
    assert.deepEqual(result.answers, [
      '2026-11',
      ...Array.from({ length: 19 }, (_, i) => (i + 1) * 2),
    ]);
    assert.equal(seen.length, 20);
    assert.ok(seen[0]?.payload instanceof Period);
    assert.deepEqual(
      seen.slice(1).map((s) => (s.payload as { n: number }).n),
      Array.from({ length: 19 }, (_, i) => i + 1),
    );
    testMatch.like(seen[1], { kind: 'cron', correlationId, tenantId: 't-relay' });
    assert.deepEqual(permissions, ['reports.read']);
  });

  test('[common-t1532] answers an error of the handler revived as its class, and refuses an unknown name, a call outside a worker and a second handler', async () => {
    loadConfig();
    const handler = (): never => {
      throw new NotFoundError({ entity: 'topic', id: 'orders.order-created' });
    };
    const remove = isolated.relay.register('isolated-test.fail', handler);
    // The same handler again is counted, so one removal keeps it.
    const again = isolated.relay.register('isolated-test.fail', handler);
    const failed = await user.run('fail', [], OPTIONS).then(
      () => undefined,
      (e: unknown) => e,
    );
    assert.ok(failed instanceof NotFoundError);
    assert.equal(failed.params['entity'], 'topic');
    assert.match(failed.stack ?? '', /<isolated main thread> \(relay isolated-test\.fail\)/);
    assert.match(failed.stack ?? '', /<isolated worker> \(isolated-test\.RelayUser\.fail\)/);
    assert.equal(await user.run('callUnknown', [], OPTIONS), 'leyyo.core.isolated.relay.unknown');
    await assert.rejects(
      isolated.relay.call('isolated-test.fail', {}),
      testMatch.error({ code: 'leyyo.core.isolated.relay.not-a-worker' }),
    );
    assert.throws(
      () => isolated.relay.register('isolated-test.fail', () => undefined),
      testMatch.error({ code: 'leyyo.core.isolated.relay.taken' }),
    );
    remove();
    assert.equal(isolated.relay.has('isolated-test.fail'), true);
    again();
    assert.equal(isolated.relay.has('isolated-test.fail'), false);
  });

  test('[common-t1533] an abort of the call in the worker, or of the isolated call, aborts the handler on the main thread', async () => {
    loadConfig();
    const started: unknown[] = [];
    const reasons: string[] = [];
    isolated.relay.register('isolated-test.hang', hanging(started, reasons));
    assert.equal(await user.run('abortAfter', [200], OPTIONS), 'IsolatedAbortedError');
    await testTool.until(() => reasons.length === 1);
    assert.deepEqual(reasons, ['IsolatedAbortedError']);

    const controller = new AbortController();
    const running = user.run('hang', [], { ...OPTIONS, signal: controller.signal });
    await testTool.until(() => started.length === 2, { timeoutMs: 10_000 });
    controller.abort();
    await assert.rejects(running, IsolatedAbortedError);
    await testTool.until(() => reasons.length === 2, { timeoutMs: 10_000 });
    assert.equal(reasons[1], 'IsolatedAbortedError');
  });

  test('[common-t1686] the relayed calls of a nested worker reach the main thread through its parent', async () => {
    loadConfig();
    const seen: unknown[] = [];
    isolated.relay.register('isolated-test.echo', (payload) => {
      seen.push(payload);
      return payload;
    });
    const nester = isolated.entry<Nester>(
      'isolated-test.Nester',
      new URL('./fixtures/isolated/nested.ts', import.meta.url),
    );
    const answers = await nester.run('sendAll', [2], OPTIONS);
    assert.equal(seen.length, 2);
    // The middle worker passes the call on as it came: the DTO reaches the main thread as its class,
    // though the middle worker does not know the class.
    assert.ok(seen[0] instanceof Period);
    testMatch.like(answers.answers[0], { month: '2026-11' });
    testMatch.same(answers.answers[1], { n: 1 });
  });
});

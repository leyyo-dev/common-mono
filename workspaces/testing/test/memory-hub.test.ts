import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  config,
  hub,
  hubSigning,
  NotFoundError,
  ServiceUnavailableError,
  testResets,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { MemoryHub } from '@leyyo/common-testing';

afterEach(async () => {
  await hub.stop();
  await testResets.$testRun();
});

/** Listens as one pod; answers what it was given. */
async function pod(
  central: MemoryHub,
  service: string,
  mode: 'shared' | 'broadcast',
): Promise<{ got: unknown[]; stop: () => Promise<void> }> {
  const got: unknown[] = [];
  const stop = await central.transport(service).consume(
    'config.values-changed',
    (data) => {
      got.push(data);
      return Promise.resolve();
    },
    { mode },
  );
  return { got, stop };
}

describe('MemoryHub', () => {
  test('[common-t2312] it answers by what is asked and takes what is sent, both copied through JSON', async () => {
    const central = MemoryHub.create();
    central.answer('config.values', (data, service) => ({ asked: data, service }));
    const transport = central.transport('orders');
    const at = new Date(0);
    assert.deepEqual(await transport.request('config.values', { at, none: undefined }), {
      asked: { at: at.toISOString() },
      service: 'orders',
    });
    const event = { ids: [1] };
    const sending = transport.send('config.declared', event);
    event.ids.push(2);
    assert.deepEqual(central.sent, [
      { channel: 'config.declared', data: { ids: [1] }, service: 'orders' },
    ]);
    await sending;
    assert.ok(await testTool.rejectionOf(transport.send('config.declared', { big: 1n })));
  });

  test('[common-t2313] an error of the answer reaches the asker as its class; nobody answering is a developer error', async () => {
    const central = MemoryHub.create();
    central.answer('config.values', () => {
      throw new NotFoundError();
    });
    const transport = central.transport();
    const refused = await testTool.rejectionOf(transport.request('config.values'));
    assert.ok(refused instanceof NotFoundError);
    assert.equal(
      await testTool.rejectionCodeOf(transport.request('logger.levels')),
      'leyyo.common.testing.not-answered',
    );
    assert.equal(central.asked.length, 2);
  });

  test('[common-t2314] broadcast reaches every pod, shared one pod of each service in turn, each a copy of its own', async () => {
    const central = MemoryHub.create();
    assert.equal(await central.publish('config.values-changed', {}), 0);
    const all = [
      await pod(central, 'orders', 'broadcast'),
      await pod(central, 'orders', 'broadcast'),
    ];
    assert.equal(await central.publish('config.values-changed', { version: 1 }), 2);
    assert.deepEqual(
      all.map((p) => p.got),
      [[{ version: 1 }], [{ version: 1 }]],
    );
    assert.notEqual(all[0]?.got[0], all[1]?.got[0]);
    await Promise.all(all.map((p) => p.stop()));
    assert.equal(central.consumed.size, 0);
    const shared = [
      await pod(central, 'orders', 'shared'),
      await pod(central, 'orders', 'shared'),
      await pod(central, 'invoices', 'shared'),
    ];
    assert.equal(central.consumed.get('config.values-changed'), 'shared');
    assert.equal(await central.publish('config.values-changed', { version: 2 }), 2);
    await central.publish('config.values-changed', { version: 3 });
    assert.deepEqual(
      shared.map((p) => p.got),
      [[{ version: 2 }], [{ version: 3 }], [{ version: 2 }, { version: 3 }]],
    );
  });

  test('[common-t2315] held messages wait for the release, in order or reversed', async () => {
    const central = MemoryHub.create();
    const { got } = await pod(central, 'orders', 'broadcast');
    for (const order of [undefined, 'reversed'] as const) {
      central.hold();
      assert.equal(await central.publish('config.values-changed', 1), 0);
      await central.publish('config.values-changed', 2);
      assert.deepEqual(got, []);
      assert.equal(await central.release(order), 2);
      assert.deepEqual(got.splice(0), order === undefined ? [1, 2] : [2, 1]);
    }
    assert.equal(await central.publish('config.values-changed', 3), 1);
  });

  test('[common-t2316] while it is down nothing passes; a listener that throws fails the publish after the others got it', async () => {
    const central = MemoryHub.create();
    const transport = central.transport();
    await transport.consume('a.b', () => Promise.reject(new NotFoundError()), {
      mode: 'broadcast',
    });
    let count = 0;
    await transport.consume(
      'a.b',
      () => {
        count += 1;
        return Promise.resolve();
      },
      { mode: 'broadcast' },
    );
    assert.ok((await testTool.rejectionOf(central.publish('a.b', {}))) instanceof NotFoundError);
    assert.equal(count, 1);
    central.isDown = true;
    for (const work of [
      () => transport.send('a.b', {}),
      () => transport.request('a.b'),
      () => transport.consume('a.b', () => Promise.resolve()),
      () => central.publish('a.b', {}),
    ]) {
      assert.ok((await testTool.rejectionOf(work)) instanceof ServiceUnavailableError);
    }
    assert.equal(central.sent.length, 0);
  });

  test('[common-t2317] the hub of core runs on it: the state at start, signed changes, a replay and a wrong key refused', async () => {
    const key = 'k'.repeat(32);
    config.load({ sources: [testTool.source({ HUB_SIGNING_KEY: key })] });
    const applied: unknown[] = [];
    const apply = (data: unknown): void => {
      applied.push(data);
    };
    hub.area({
      name: 'test-memory',
      channels: [{ channel: 'test-memory.changed', mode: 'broadcast', apply }],
      resync: { channel: 'test-memory.state', isOn: () => true, request: () => ({}), apply },
      declare: () => ({ names: ['a'] }),
    });
    const central = MemoryHub.create();
    const keys = { current: key };
    central.answer('test-memory.state', () =>
      hubSigning.sign('test-memory.state', { version: 1 }, keys),
    );
    hub.use(central.transport(), { areas: ['test-memory'] });
    await hub.start();
    assert.deepEqual(applied, [{ version: 1 }]);
    assert.ok(central.sent.some((s) => s.channel === 'test-memory.declared'));
    const change = await hubSigning.sign('test-memory.changed', { version: 2 }, keys);
    await central.publish('test-memory.changed', change);
    await central.publish('test-memory.changed', change);
    await central.publish('test-memory.changed', { version: 3 });
    const forged = await hubSigning.sign(
      'test-memory.changed',
      { version: 4 },
      { current: 'x'.repeat(32) },
    );
    await central.publish('test-memory.changed', forged);
    assert.deepEqual(applied, [{ version: 1 }, { version: 2 }]);
  });
});

import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  config,
  container,
  lifecycle,
  MultipleError,
  registry,
  testResets,
  token,
} from '@leyyo/core';

describe('testResets', () => {
  afterEach(async () => {
    testResets.register('test.a', () => undefined);
    testResets.register('test.b', () => undefined);
    await testResets.$testRun();
  });

  test('[common-t1050] the resets of @leyyo/core are registered', () => {
    testMatch.same(
      testResets.names,
      testMatch.someOf([
        'leyyo.core.container',
        'leyyo.core.lifecycle',
        'leyyo.core.config',
        'leyyo.core.provider',
        'leyyo.core.logger',
      ]),
    );
  });

  test('[common-t1051] resets run the last registered first, a name given again replaces its reset', async () => {
    const order: string[] = [];
    testResets.register('test.a', () => {
      order.push('a1');
    });
    testResets.register('test.b', async () => {
      await Promise.resolve();
      order.push('b');
    });
    testResets.register('test.a', () => {
      order.push('a2');
    });
    await testResets.$testRun();
    testMatch.same(order, ['b', 'a2']);
  });

  test('[common-t1052] a failing reset does not stop the others; the failures come together', async () => {
    const order: string[] = [];
    testResets.register('test.a', () => {
      order.push('a');
    });
    testResets.register('test.b', () => {
      throw new Error('broken');
    });
    const err = await testResets.$testRun().then(
      () => undefined,
      (e: unknown) => e,
    );
    assert.ok(err instanceof MultipleError);
    testMatch.like(err.params, { names: ['test.b'] });
    testMatch.same(order, ['a']);
  });

  test('[common-t1053] one run puts the container, the lifecycle, the registry lock and config back', async () => {
    const answer = token<number>('test.resets.answer');
    container.provide(answer, { useValue: 42 });
    await lifecycle.start();
    assert.equal(lifecycle.state, 'running');
    await lifecycle.stop();
    await testResets.$testRun();
    assert.equal(container.has(answer), false);
    assert.equal(lifecycle.state, 'define');
    assert.equal(config.isLoaded, false);
    assert.equal(registry.isLocked, false);
  });
});

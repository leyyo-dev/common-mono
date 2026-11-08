import { afterEach, describe, expect, it } from 'vitest';
import {
  config,
  container,
  lifecycle,
  MultipleError,
  registry,
  testResets,
  token,
} from '@leyyo/core';

describe('[37.1] testResets', () => {
  afterEach(async () => {
    testResets.register('test.a', () => undefined);
    testResets.register('test.b', () => undefined);
    await testResets.$testRun();
  });

  it('[37.1.1] the resets of @leyyo/core are registered', () => {
    expect(testResets.names).toEqual(
      expect.arrayContaining([
        'leyyo.core.container',
        'leyyo.core.lifecycle',
        'leyyo.core.config',
        'leyyo.core.provider',
        'leyyo.core.logger',
      ]),
    );
  });

  it('[37.1.2] resets run the last registered first, a name given again replaces its reset', async () => {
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
    expect(order).toEqual(['b', 'a2']);
  });

  it('[37.1.3] a failing reset does not stop the others; the failures come together', async () => {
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
    expect(err).toBeInstanceOf(MultipleError);
    expect((err as MultipleError).params).toMatchObject({ names: ['test.b'] });
    expect(order).toEqual(['a']);
  });

  it('[37.1.4] one run puts the container, the lifecycle, the registry lock and config back', async () => {
    const answer = token<number>('test.resets.answer');
    container.provide(answer, { useValue: 42 });
    await lifecycle.start();
    expect(lifecycle.state).toBe('running');
    await lifecycle.stop();
    await testResets.$testRun();
    expect(container.has(answer)).toBe(false);
    expect(lifecycle.state).toBe('define');
    expect(config.isLoaded).toBe(false);
    expect(registry.isLocked).toBe(false);
  });
});

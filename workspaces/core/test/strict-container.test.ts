import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { Container, Inject, Injectable, Lifecycle, testResets } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

/** The classes of the nest-vs testing scenario: a service with a dependency the test forgot. */
function defineShop(): {
  OrderService: new () => { order(): string };
  StockClient: new () => object;
} {
  @Injectable()
  class StockClient {
    reserve(): string {
      return 'real stock';
    }
  }
  @Injectable()
  class OrderService {
    @Inject(StockClient)
    accessor stock!: StockClient;
    order(): string {
      return this.stock.reserve();
    }
  }
  return { OrderService, StockClient };
}

describe('strict container (nvl-1036)', () => {
  test('[common-t2138] a dependency the test did not give fails the start and names both classes', async () => {
    const { OrderService } = defineShop();
    assert.equal(
      await testTool.rejectionCodeOf(testTool.lifecycle([OrderService], { strict: true }).start()),
      'leyyo.core.di.no-provider',
    );
    await testResets.$testRun();
    const lifecycle = testTool.lifecycle([OrderService], { strict: true });
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof Error);
    assert.match(
      error.message,
      /No provider for StockClient, required by the @Inject accessor OrderService\.stock/,
    );
    const params = (error as unknown as { params: Record<string, unknown> }).params;
    assert.equal(params['requiredBy'], 'OrderService');
    assert.match(String(params['hint']), /strict container/);
  });

  test('[common-t2139] a dependency given as a provider or listed in classes passes the strict start', async () => {
    const { OrderService, StockClient } = defineShop();
    const container = new Container({ classes: [OrderService], strict: true });
    container.provide(StockClient, { useValue: { reserve: () => 'mock stock' } });
    const lifecycle = new Lifecycle({ container });
    await lifecycle.start();
    assert.equal(container.get(OrderService).order(), 'mock stock');
    await lifecycle.stop();
    const listed = testTool.lifecycle([OrderService, StockClient], { strict: true });
    await listed.start();
    await listed.stop();
  });

  test('[common-t2140] without strict the start passes as before: the accessor is read only on use', async () => {
    const { OrderService } = defineShop();
    const lifecycle = testTool.lifecycle([OrderService]);
    await lifecycle.start();
    assert.equal(lifecycle.state, 'running');
    await lifecycle.stop();
  });
});

import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  config,
  connections,
  Injectable,
  OnBootstrap,
  ServiceUnavailableError,
  testResets,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

afterEach(() => testResets.$testRun());

describe('the longest time limit a timer of Node takes', () => {
  test('[common-t2178] the longest open timeout does not fail the start at once', async () => {
    config.load({
      sources: [testTool.source({ CONNECTIONS_OPEN_TIMEOUT_MS: '2147483647' }, 'env')],
    });
    let opens = 0;
    @Injectable()
    class Host {
      @OnBootstrap()
      async connect(): Promise<void> {
        await connections.start({
          area: 'test-area',
          name: 'long',
          unavailable: () => new ServiceUnavailableError({}),
          open: () =>
            new Promise<void>((resolve) => {
              opens += 1;
              setTimeout(resolve, 30);
            }),
          isEager: true,
        });
      }
    }
    const lifecycle = testTool.lifecycle([Host]);
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(opens, 1);
  });
});

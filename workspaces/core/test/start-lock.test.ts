import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  config,
  defineHost,
  DeveloperError,
  Inject,
  OnBootstrap,
  StartCheckError,
  variants,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

// A file of its own: the container links the broken class into the shared registry, so every
// later start in the same file would meet it again.
const warmed: unknown[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  config.$testReset();
});

describe('the lock of a start', () => {
  test('[common-t1908] a hook in a class with no class decorator that a class injects is named once; a failed lock runs the class checks too', async () => {
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    class PriceList {
      @OnBootstrap()
      warmUp(): void {
        warmed.push(this);
      }
    }
    // A host the container walks at the lock (as a controller): it meets PriceList through the
    // accessor and links it, after the registry named it.
    const hostDef = defineHost({ fqn: 'start.test.Host', context: 'http' });
    const Host = hostDef.factory(() => hostDef.decorate());
    @Host()
    class Prices {
      @Inject(PriceList)
      accessor list!: PriceList;
    }
    vi.spyOn(variants, 'check').mockImplementation(() => {
      throw new DeveloperError('test.start.union', 'a union of DTOs cannot be told apart');
    });
    const error = await testTool.rejectionOf(testTool.lifecycle([Prices, PriceList]).start());
    assert.ok(error instanceof StartCheckError);
    testMatch.same(
      error.items.map((i) => (i as DeveloperError).code),
      ['leyyo.core.decorator.requires-class', 'test.start.union'],
    );
    assert.match(
      (error.items[0] as DeveloperError).message,
      /is in a class with no class decorator/,
    );
  });
});

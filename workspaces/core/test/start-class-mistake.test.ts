import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseError,
  Config,
  config,
  ConfigLoadError,
  Field,
  Inject,
  Injectable,
  OnBootstrap,
  StartCheckError,
  token,
  type DeveloperError,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

// A file of its own: the class with the mistake stays in the registry of the process.

@Config('start.test.MistakeConfig', { prefix: 'SC_APP' })
class AppConfig {
  @Field('leyyo.core.PlainText')
  region!: string;
}

/** The keys a `ConfigLoadError` names, sorted. */
function keysOf(error: unknown): string[] {
  assert.ok(error instanceof ConfigLoadError);
  return error.items.map((i) => String(BaseError.cast(i).params['key'])).sort();
}

describe('a start whose config fails and whose classes have a mistake', () => {
  test('[common-t2211] a class mistake that ends the look at the accessors never hides the config problems', async () => {
    assert.equal(AppConfig.name, 'AppConfig');
    config.useSources(testTool.source({ DEPLOY_ENV: 'production' }, 'env'));
    // A start hook without `@Injectable()`.
    class PriceList {
      @OnBootstrap()
      warm(): void {
        assert.fail('never runs');
      }
    }
    const clock = token<number>('start.test.HiddenClock');
    @Injectable({ eager: true })
    class Prices {
      @Inject(PriceList)
      accessor list!: PriceList;
      @Inject(clock)
      accessor time!: number;
    }
    const error = await testTool.rejectionOf(testTool.lifecycle([Prices, PriceList]).start());
    assert.ok(error instanceof StartCheckError, String(error));
    testMatch.same(keysOf(error.items[0]), ['SC_APP_REGION']);
    testMatch.same(
      error.items.slice(1).map((i) => (i as DeveloperError).code),
      ['leyyo.core.decorator.requires-class'],
    );
  });
});

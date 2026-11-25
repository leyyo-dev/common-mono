import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  Config,
  ConflictError,
  defineNamespace,
  ErrorDef,
  Field,
  getFqn,
  Settings,
} from '@leyyo/core';

const FQN = defineNamespace('velo.stock');

describe('decorators that take the namespace', () => {
  test('[common-t1340] @ErrorDef, @Config and @Settings add the class name to the namespace', () => {
    @ErrorDef(FQN, { message: 'Out of stock' })
    class OutOfStockError extends ConflictError {}

    @Config(FQN, { prefix: 'STOCK' })
    class StockConfig {
      @Field('leyyo.core.PlainText | undefined') host?: string;
    }

    @Settings(FQN)
    class StockSettings {
      @Field('leyyo.core.Integer') batchSize = 10;
    }

    assert.equal(getFqn(OutOfStockError), 'velo.stock.OutOfStockError');
    assert.equal(getFqn(StockConfig), 'velo.stock.StockConfig');
    assert.equal(getFqn(StockSettings), 'velo.stock.StockSettings');
  });
});

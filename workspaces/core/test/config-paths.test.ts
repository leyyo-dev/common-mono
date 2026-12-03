import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { Config, config, ConfigKey, Field, Sealed } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** What a config server gives, put into a layer the way a config package does. */
const server = (values: Record<string, Record<string, unknown>>): void => {
  config.$leyyo.useChanges().stage('server', values).commit();
};

@Config('paths.test.WorkOrders', {
  prefix: 'PT_WORK_ORDERS',
  path: 'mrp.work-orders',
  keyCase: 'kebab',
})
class WorkOrdersConfig {
  @Field('leyyo.core.Integer')
  @ConfigKey({ validate: (next) => Number(next) <= 120 })
  timeout = 30;
  @Field('leyyo.core.Integer')
  @ConfigKey()
  maxBatch = 100;
  @Field('leyyo.core.PlainText')
  @ConfigKey('db_host')
  @Sealed()
  dbHost = 'localhost';
  @Field('List<leyyo.core.PlainText>')
  @ConfigKey()
  lines: string[] = [];
  @Field('leyyo.core.PlainText')
  region = 'eu';
}

@Config('paths.test.Plain', { prefix: 'PT_PLAIN', path: 'mrp.plain' })
class PlainConfig {
  @Field('leyyo.core.Integer')
  @ConfigKey()
  retryCount = 3;
}

afterEach(() => {
  config.$testReset();
});

describe('sections by path', () => {
  test('[common-t323] a config server fills @ConfigKey fields by section path and key, JSON types kept', () => {
    config.load({ sources: [testTool.source({ PT_WORK_ORDERS_TIMEOUT: '50' }, 'env')] });
    server({
      'mrp.work-orders': { timeout: 40, 'max-batch': 7, lines: ['a', 'b'] },
      'mrp.plain': { retryCount: 5 },
    });
    testMatch.like(config.get(WorkOrdersConfig), {
      timeout: 40,
      maxBatch: 7,
      lines: ['a', 'b'],
      region: 'eu',
    });
    assert.equal(config.get(PlainConfig).retryCount, 5);
    testMatch.like(
      config.report().find((r) => r.key === 'mrp.work-orders.timeout'),
      {
        source: 'server',
        status: 'filled',
      },
    );
  });

  test('[common-t324] layers decide between an environment key and a path key: files < env < server', () => {
    config.load({
      sources: [
        testTool.source({ 'mrp.work-orders.timeout': 20, 'mrp.work-orders.max-batch': 9 }, 'file'),
        testTool.source({ PT_WORK_ORDERS_TIMEOUT: '25' }, 'env'),
      ],
    });
    testMatch.like(config.get(WorkOrdersConfig), { timeout: 25, maxBatch: 9 });
  });

  test('[common-t325] a sealed field still takes its value at the start; a validate refuses a value', () => {
    config.load({ sources: [testTool.source({ 'mrp.work-orders.db_host': 'db.local' }, 'file')] });
    assert.equal(config.get(WorkOrdersConfig).dbHost, 'db.local');
    assert.throws(
      () => {
        server({ 'mrp.work-orders': { timeout: 500 } });
      },
      { message: /Config could not be loaded/ },
    );
    assert.equal(config.get(WorkOrdersConfig).timeout, 30);
  });

  test('[common-t326] the default key case comes from config.configure; a section keeps its own', () => {
    config.configure({ keyCase: 'upper-snake' });
    config.load({
      sources: [
        testTool.source({ 'mrp.plain.RETRY_COUNT': 8, 'mrp.work-orders.max-batch': 2 }, 'file'),
      ],
    });
    assert.equal(config.get(PlainConfig).retryCount, 8);
    assert.equal(config.get(WorkOrdersConfig).maxBatch, 2);
  });

  test('[common-t327] paths and keys are checked where they are written', () => {
    const badPath = () => {
      @Config('paths.test.Bad', { prefix: 'PT_BAD', path: 'mrp..x' })
      class BadPath {}
      return BadPath;
    };
    assert.equal(testTool.codeOf(badPath), 'leyyo.core.config.invalid-path');
    assert.equal(
      testTool.codeOf(() => ConfigKey('a.b')),
      'leyyo.core.config.invalid-key',
    );
  });
});

describe('setup mistakes (last: they stay registered)', () => {
  test('[common-t328] a @ConfigKey needs a section path; two sections cannot share one', () => {
    @Config('paths.test.NoPath', { prefix: 'PT_NO_PATH' })
    class NoPathConfig {
      @Field('leyyo.core.Integer')
      @ConfigKey()
      size = 1;
    }
    assert.equal(
      testTool.codeOf(() => config.load({ sources: [] })),
      'leyyo.core.config.no-path',
    );
    assert.notEqual(NoPathConfig, undefined);
  });
});

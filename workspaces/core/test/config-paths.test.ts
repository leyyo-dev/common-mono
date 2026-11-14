import { afterEach, describe, expect, it } from 'vitest';
import { Config, config, ConfigKey, Field, Sealed } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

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
  @Field('integer')
  @ConfigKey({ validate: (next) => Number(next) <= 120 })
  timeout = 30;
  @Field('integer') @ConfigKey() maxBatch = 100;
  @Field('text') @ConfigKey('db_host') @Sealed() dbHost = 'localhost';
  @Field('List<text>') @ConfigKey() lines: string[] = [];
  @Field('text') region = 'eu';
}

@Config('paths.test.Plain', { prefix: 'PT_PLAIN', path: 'mrp.plain' })
class PlainConfig {
  @Field('integer') @ConfigKey() retryCount = 3;
}

afterEach(() => {
  config.$testReset();
});

describe('[19.1] sections by path', () => {
  it('[19.1.1] a config server fills @ConfigKey fields by section path and key, JSON types kept', () => {
    config.load({ sources: [testTool.source({ PT_WORK_ORDERS_TIMEOUT: '50' }, 'env')] });
    server({
      'mrp.work-orders': { timeout: 40, 'max-batch': 7, lines: ['a', 'b'] },
      'mrp.plain': { retryCount: 5 },
    });
    expect(config.get(WorkOrdersConfig)).toMatchObject({
      timeout: 40,
      maxBatch: 7,
      lines: ['a', 'b'],
      region: 'eu',
    });
    expect(config.get(PlainConfig).retryCount).toBe(5);
    expect(config.report().find((r) => r.key === 'mrp.work-orders.timeout')).toMatchObject({
      source: 'server',
      status: 'filled',
    });
  });

  it('[19.1.2] layers decide between an environment key and a path key: files < env < server', () => {
    config.load({
      sources: [
        testTool.source({ 'mrp.work-orders.timeout': 20, 'mrp.work-orders.max-batch': 9 }, 'file'),
        testTool.source({ PT_WORK_ORDERS_TIMEOUT: '25' }, 'env'),
      ],
    });
    expect(config.get(WorkOrdersConfig)).toMatchObject({ timeout: 25, maxBatch: 9 });
  });

  it('[19.1.6] a sealed field still takes its value at the start; a validate refuses a value', () => {
    config.load({ sources: [testTool.source({ 'mrp.work-orders.db_host': 'db.local' }, 'file')] });
    expect(config.get(WorkOrdersConfig).dbHost).toBe('db.local');
    expect(() => {
      server({ 'mrp.work-orders': { timeout: 500 } });
    }).toThrow('Config could not be loaded');
    expect(config.get(WorkOrdersConfig).timeout).toBe(30);
  });

  it('[19.1.4] the default key case comes from config.configure; a section keeps its own', () => {
    config.configure({ keyCase: 'upper-snake' });
    config.load({
      sources: [
        testTool.source({ 'mrp.plain.RETRY_COUNT': 8, 'mrp.work-orders.max-batch': 2 }, 'file'),
      ],
    });
    expect(config.get(PlainConfig).retryCount).toBe(8);
    expect(config.get(WorkOrdersConfig).maxBatch).toBe(2);
  });

  it('[19.1.5] paths and keys are checked where they are written', () => {
    const badPath = () => {
      @Config('paths.test.Bad', { prefix: 'PT_BAD', path: 'mrp..x' })
      class BadPath {}
      return BadPath;
    };
    expect(testTool.codeOf(badPath)).toBe('leyyo.core.config.invalid-path');
    expect(testTool.codeOf(() => ConfigKey('a.b'))).toBe('leyyo.core.config.invalid-key');
  });
});

describe('[19.2] setup mistakes (last: they stay registered)', () => {
  it('[19.2.1] a @ConfigKey needs a section path; two sections cannot share one', () => {
    @Config('paths.test.NoPath', { prefix: 'PT_NO_PATH' })
    class NoPathConfig {
      @Field('integer') @ConfigKey() size = 1;
    }
    expect(testTool.codeOf(() => config.load({ sources: [] }))).toBe('leyyo.core.config.no-path');
    expect(NoPathConfig).toBeDefined();
  });
});

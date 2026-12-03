import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  Config,
  config,
  configOptionsOf,
  DeveloperError,
  Field,
  sourceSettings,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

interface DriverOptions {
  readonly host: string;
}

@Config('source.test.DriverConfig', { prefix: 'ST_DRIVER', onDemand: true })
class DriverConfig implements DriverOptions {
  @Field('leyyo.core.PlainText')
  host!: string;
}

@Config('source.test.OtherConfig', { prefix: 'ST_OTHER', onDemand: true })
class OtherConfig implements DriverOptions {
  @Field('leyyo.core.PlainText')
  host!: string;
}

const owner = (name: string) => ({ area: 'test', name });

afterEach(() => {
  config.$testReset();
});

describe('settings of a data source', () => {
  test('[common-t329] an object is the options; a reference reads the own section under the default name', () => {
    const options = sourceSettings.of<DriverOptions, DriverOptions>(
      { host: 'a' },
      DriverConfig,
      owner('main'),
      'main',
    );
    testMatch.same(options, { options: { host: 'a' }, own: DriverConfig });
    const byRef = sourceSettings.of<DriverOptions, DriverOptions>(
      'source.test.DriverConfig',
      DriverConfig,
      owner('main'),
      'main',
    );
    testMatch.like(byRef, { own: DriverConfig, section: DriverConfig });
  });

  test('[common-t330] another name reads a fork with the name in its prefix, made once', () => {
    const one = sourceSettings.of<DriverOptions, DriverOptions>(
      DriverConfig,
      DriverConfig,
      owner('read-replica'),
      'main',
    );
    const two = sourceSettings.of<DriverOptions, DriverOptions>(
      () => DriverConfig,
      DriverConfig,
      owner('read-replica'),
      'main',
    );
    if (!('section' in one) || !('section' in two)) {
      throw new DeveloperError('test.no-section');
    }
    assert.equal(one.section, two.section);
    testMatch.like(configOptionsOf(one.section), {
      prefix: 'ST_DRIVER_READ_REPLICA',
      onDemand: true,
    });
  });

  test('[common-t331] a reference needs a driver with a config', () => {
    assert.throws(
      () => sourceSettings.of('source.test.DriverConfig', undefined, owner('main'), 'main'),
      testMatch.error({
        code: 'leyyo.core.config.no-config',
        params: { area: 'test', name: 'main' },
      }),
    );
  });

  test('[common-t332] reads the values after the load; another section is refused', () => {
    const settings = sourceSettings.of<DriverOptions, DriverOptions>(
      'source.test.DriverConfig',
      DriverConfig,
      owner('main'),
      'main',
    );
    config.load({
      sources: [testTool.source({ ST_DRIVER_HOST: 'db.local', ST_OTHER_HOST: 'x' }, 'env')],
    });
    testMatch.like(sourceSettings.read(settings, owner('main')), {
      config: { host: 'db.local' },
    });
    testMatch.same(sourceSettings.read({ options: { host: 'a' } }, owner('main')), {
      options: { host: 'a' },
    });
    const wrong = { ref: OtherConfig, own: DriverConfig, section: DriverConfig };
    assert.throws(
      () => sourceSettings.read(wrong, owner('main')),
      testMatch.error({
        code: 'leyyo.core.config.wrong-config',
        params: { area: 'test', name: 'main', expected: 'DriverConfig', actual: 'OtherConfig' },
      }),
    );
  });
});

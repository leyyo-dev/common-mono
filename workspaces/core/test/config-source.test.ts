import { afterEach, describe, expect, it } from 'vitest';
import {
  Config,
  config,
  configOptionsOf,
  DeveloperError,
  Field,
  sourceSettings,
  type ConfigSource,
} from '@leyyo/core';

interface DriverOptions {
  readonly host: string;
}

@Config('source.test.DriverConfig', { prefix: 'ST_DRIVER', onDemand: true })
class DriverConfig implements DriverOptions {
  @Field('text') host!: string;
}

@Config('source.test.OtherConfig', { prefix: 'ST_OTHER', onDemand: true })
class OtherConfig implements DriverOptions {
  @Field('text') host!: string;
}

const owner = (name: string) => ({ area: 'test', name });

/** A config source of fixed values. */
const env = (values: Record<string, string>): ConfigSource => ({
  name: 'env',
  keys: () => Object.keys(values),
  get: (key) => values[key],
});

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof DeveloperError ? e.code : `not-developer-error: ${String(e)}`;
  }
  return undefined;
};

afterEach(() => {
  config.$testReset();
});

describe('[35.1] settings of a data source', () => {
  it('[35.1.1] an object is the options; a reference reads the own section under the default name', () => {
    const options = sourceSettings.of<DriverOptions, DriverOptions>(
      { host: 'a' },
      DriverConfig,
      owner('main'),
      'main',
    );
    expect(options).toEqual({ options: { host: 'a' }, own: DriverConfig });
    const byRef = sourceSettings.of<DriverOptions, DriverOptions>(
      'source.test.DriverConfig',
      DriverConfig,
      owner('main'),
      'main',
    );
    expect(byRef).toMatchObject({ own: DriverConfig, section: DriverConfig });
  });

  it('[35.1.2] another name reads a fork with the name in its prefix, made once', () => {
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
    expect(one.section).toBe(two.section);
    expect(configOptionsOf(one.section)).toMatchObject({
      prefix: 'ST_DRIVER_READ_REPLICA',
      onDemand: true,
    });
  });

  it('[35.1.3] a reference needs a driver with a config', () => {
    expect(
      codeOf(() => sourceSettings.of('source.test.DriverConfig', undefined, owner('main'), 'main')),
    ).toBe('leyyo.test.no-config');
  });

  it('[35.1.4] reads the values after the load; another section is refused', () => {
    const settings = sourceSettings.of<DriverOptions, DriverOptions>(
      'source.test.DriverConfig',
      DriverConfig,
      owner('main'),
      'main',
    );
    config.load({ sources: [env({ ST_DRIVER_HOST: 'db.local', ST_OTHER_HOST: 'x' })] });
    expect(sourceSettings.read(settings, owner('main'))).toMatchObject({
      config: { host: 'db.local' },
    });
    expect(sourceSettings.read({ options: { host: 'a' } }, owner('main'))).toEqual({
      options: { host: 'a' },
    });
    const wrong = { ref: OtherConfig, own: DriverConfig, section: DriverConfig };
    expect(codeOf(() => sourceSettings.read(wrong, owner('main')))).toBe('leyyo.test.wrong-config');
  });
});

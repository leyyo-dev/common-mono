import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  Config,
  config,
  ConfigKey,
  envSource,
  Field,
  fileSource,
  readSystemInfo,
  Secret,
  systemInfo,
} from '@leyyo/core';

const dir = join(import.meta.dirname, 'fixtures', 'config');

@Config('node.test.Service', { prefix: 'NODE_TEST', path: 'node.test.service' })
class ServiceConfig {
  @Field('text') @ConfigKey() host!: string;
  @Field('integer') @ConfigKey() port = 80;
  @Field('List<text>') @ConfigKey() tags: string[] = [];
  @Field('text | undefined') @ConfigKey() url: string | undefined;
  @Field('text | undefined') @Secret() apiKey: string | undefined;
}

afterEach(() => {
  config.$testReset();
});

describe('[21.1] sources', () => {
  it('[21.1.1] reads files (environment file last), lists and ${VAR}, then the environment wins', () => {
    const env: Record<string, string | undefined> = {
      NODE_TEST_DOMAIN: 'example.com',
      NODE_TEST_HOST: 'env.local',
      NODE_TEST_API_KEY: 'k-1',
    };
    config.load({
      sources: [fileSource({ dir, environment: 'staging', env }), envSource({ env })],
    });
    const service = config.get(ServiceConfig);
    expect(service).toMatchObject({
      host: 'env.local',
      port: 6100,
      tags: ['a', 'b'],
      url: 'https://example.com/api',
      apiKey: 'k-1',
    });
    // The secret is gone from the environment once loaded.
    expect(env['NODE_TEST_API_KEY']).toBeUndefined();
    expect(env['NODE_TEST_HOST']).toBe('env.local');
  });

  it('[21.1.2] refuses a file that names an unknown variable', () => {
    expect(() => fileSource({ dir, env: {} })).toThrow('NODE_TEST_DOMAIN');
  });

  it('[21.1.3] reads keys case-insensitively when asked and clears every spelling', () => {
    const env: Record<string, string | undefined> = {
      node_test_host: 'lower',
      Node_Test_Api_Key: 'k',
    };
    const source = envSource({ env, caseInsensitive: true });
    expect(source.get('NODE_TEST_HOST')).toBe('lower');
    source.clear?.(['NODE_TEST_API_KEY']);
    expect(env).toEqual({ node_test_host: 'lower' });
  });
});

describe('[21.2] system values', () => {
  it('[21.2.1] reads the package of the main script and the process', () => {
    expect(systemInfo.pid).toBe(process.pid);
    expect(systemInfo.nodeVersion).toBe(process.versions.node);
    const info = readSystemInfo(join(import.meta.dirname, '..', 'src', 'index.ts'));
    expect(info.name).toBe('@leyyo/core');
    expect(info.serviceName).toBe('core');
    const pkg = JSON.parse(
      readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as { version: string; description: string };
    expect(info.version).toBe(pkg.version);
    expect(info.description).toBe(pkg.description);
  });

  it('[21.2.2] knows the version of @leyyo/core', () => {
    const pkg = JSON.parse(
      readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as { version: string };
    expect(systemInfo.coreVersion).toBe(pkg.version);
  });
});

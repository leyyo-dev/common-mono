import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  Config,
  config,
  ConfigKey,
  deployEnvironment,
  envSource,
  Field,
  fileSource,
  readProject,
  readSystemInfo,
  Secret,
  systemInfo,
} from '@leyyo/core';

const dir = join(import.meta.dirname, 'fixtures', 'config');

@Config('node.test.Service', { prefix: 'NODE_TEST', path: 'node.test.service' })
class ServiceConfig {
  @Field('leyyo.core.PlainText')
  @ConfigKey()
  host!: string;
  @Field('leyyo.core.Integer')
  @ConfigKey()
  port = 80;
  @Field('List<leyyo.core.PlainText>')
  @ConfigKey()
  tags: string[] = [];
  @Field('leyyo.core.PlainText | undefined')
  @ConfigKey()
  url: string | undefined;
  @Field('leyyo.core.PlainText | undefined')
  @Secret()
  apiKey: string | undefined;
}

afterEach(() => {
  config.$testReset();
});

describe('sources', () => {
  test('[common-t333] reads files (environment file last), lists and ${VAR}, then the environment wins', () => {
    const env: Record<string, string | undefined> = {
      NODE_TEST_DOMAIN: 'example.com',
      NODE_TEST_HOST: 'env.local',
      NODE_TEST_API_KEY: 'k-1',
    };
    config.load({
      sources: [fileSource({ dir, environment: 'staging', env }), envSource({ env })],
    });
    const service = config.get(ServiceConfig);
    testMatch.like(service, {
      host: 'env.local',
      port: 6100,
      tags: ['a', 'b'],
      url: 'https://example.com/api',
      apiKey: 'k-1',
    });
    // The secret is gone from the environment once loaded.
    assert.equal(env['NODE_TEST_API_KEY'], undefined);
    assert.equal(env['NODE_TEST_HOST'], 'env.local');
  });

  test('[common-t334] refuses a file that names an unknown variable', () => {
    assert.throws(() => fileSource({ dir, env: {} }), { message: /NODE_TEST_DOMAIN/ });
  });

  test('[common-t335] reads keys case-insensitively when asked and clears every spelling', () => {
    const env: Record<string, string | undefined> = {
      node_test_host: 'lower',
      Node_Test_Api_Key: 'k',
    };
    const source = envSource({ env, caseInsensitive: true });
    assert.equal(source.get('NODE_TEST_HOST'), 'lower');
    source.clear?.(['NODE_TEST_API_KEY']);
    testMatch.same(env, { node_test_host: 'lower' });
  });

  test('[common-t336] a blank DEPLOY_ENV is unset, so NODE_ENV picks the file of the environment', () => {
    assert.equal(deployEnvironment({ DEPLOY_ENV: '', NODE_ENV: 'staging' }), 'staging');
    assert.equal(deployEnvironment({ DEPLOY_ENV: ' ', NODE_ENV: '' }), undefined);
    assert.equal(deployEnvironment({ DEPLOY_ENV: 'qa', NODE_ENV: 'production' }), 'qa');
  });
});

describe('system values', () => {
  test('[common-t337] reads the package of the main script and the process', () => {
    assert.equal(systemInfo.pid, process.pid);
    assert.equal(systemInfo.nodeVersion, process.versions.node);
    const info = readSystemInfo(join(import.meta.dirname, '..', 'src', 'index.ts'));
    assert.equal(info.name, '@leyyo/core');
    assert.equal(info.serviceName, 'core');
    const pkg = JSON.parse(
      readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as { version: string; description: string };
    assert.equal(info.version, pkg.version);
    assert.equal(info.description, pkg.description);
  });

  test('[common-t338] knows the version of @leyyo/core', () => {
    const pkg = JSON.parse(
      readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as { version: string };
    assert.equal(systemInfo.coreVersion, pkg.version);
  });

  test("[common-t339] the project group: leyyo.project, else the monorepo, else the build's summary", () => {
    const root = mkdtempSync(join(tmpdir(), 'leyyo-project-'));
    const write = (file: string, json: unknown): void => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), JSON.stringify(json));
    };
    try {
      write('gateway-mono/package.json', { name: '@x/gateway-mono', workspaces: ['ws/*'] });
      write('gateway-mono/ws/service/package.json', { name: '@x/gateway-service' });
      write('gateway-mono/ws/manager/package.json', { name: '@x/m', leyyo: { project: 'ops' } });
      write('image/package.json', { name: '@x/gateway-service' });
      write('image/dist/leyyo.summary.json', { version: 1, project: 'gateway' });
      write('plain/package.json', { name: '@x/plain' });
      write('other/package.json', { name: '@x/other', workspaces: ['a'] });
      write('other/a/package.json', { name: '@x/a' });
      assert.equal(readProject(join(root, 'gateway-mono/ws/service')), 'gateway');
      assert.equal(readProject(join(root, 'gateway-mono/ws/manager')), 'ops');
      assert.equal(readProject(join(root, 'image')), 'gateway');
      assert.equal(readProject(join(root, 'plain')), undefined);
      assert.equal(readProject(join(root, 'other/a')), undefined);
      assert.equal(
        readSystemInfo(join(root, 'gateway-mono/ws/service/dist/main.js')).project,
        'gateway',
      );
      assert.equal(
        readSystemInfo(join(import.meta.dirname, '..', 'src', 'index.ts')).project,
        'common',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

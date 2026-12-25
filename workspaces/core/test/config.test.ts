import { beforeEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import type { ValidationError } from '@leyyo/core';
import {
  ClearEnv,
  CommonConfig,
  Config,
  config,
  ConfigLoadError,
  Container,
  Email,
  Field,
  fieldsOf,
  forkConfig,
  Host,
  Injectable,
  InjectConfig,
  OnConfigChange,
  ConfigKey,
  parseInput,
  Port,
  redact,
  Sealed,
  Secret,
  Url,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

class PoolConfig {
  @Field('leyyo.core.Integer')
  max = 10;
  @Field('leyyo.core.Integer')
  idleMs = 30_000;
}

@Config('config.test.Db', { prefix: 'DBT', path: 'config.test.db' })
class DbConfig {
  @Field('leyyo.core.PlainText')
  @Host()
  host!: string;
  @Field('leyyo.core.Integer')
  @Port()
  port = 5432;
  @Field('leyyo.core.PlainText')
  @Secret()
  @ConfigKey()
  password!: string;
  @Field('leyyo.core.Integer')
  @ConfigKey()
  poolSize = 10;
  @Field(PoolConfig)
  pool!: PoolConfig;
  @Field('List<leyyo.core.PlainText>')
  replicas: string[] = [];
  @Field('Record<leyyo.core.PlainText, leyyo.core.Integer>')
  limits: Record<string, number> = {};
  @Field('leyyo.core.PlainText | undefined')
  @ClearEnv((v) => String(v).startsWith('tmp-'))
  token: string | undefined;
}

@Config('config.test.Cache', { prefix: 'CACHET', switchable: true })
class CacheConfig {
  @Field('leyyo.core.PlainText')
  @Url({ protocols: ['redis'] })
  url = 'redis://localhost';
}

@Config('config.test.Guarded', {
  prefix: 'GUARDED',
  path: 'config.test.guarded',
  validate: (v) => Number(v['size']) % 2 === 0,
})
class GuardedConfig {
  @Field('leyyo.core.Integer')
  @ConfigKey({ validate: (v) => Number(v) <= 100 })
  size = 10;
  @Field('leyyo.core.PlainText')
  @ConfigKey()
  @Sealed()
  url = 'redis://localhost';
  @Field('leyyo.core.PlainText')
  @ConfigKey()
  @Sealed()
  @Secret()
  key = 'k';
}

const ReplicaDb = forkConfig(DbConfig, 'config.test.ReplicaDb', {
  prefix: 'DBT_REPLICA',
  path: 'config.test.replica-db',
});

/** Values every load of this file needs. */
const base = (): Record<string, unknown> => ({
  DBT_HOST: 'db.local',
  DBT_PASSWORD: 's3cret',
  DBT_REPLICA_HOST: 'replica.local',
  DBT_REPLICA_PASSWORD: 'x',
});

beforeEach(() => {
  config.$testReset();
});

describe('loading', () => {
  test('[common-t340] layers defaults, files and the environment, nested sections included', () => {
    const file = testTool.source({ ...base(), DBT_PORT: '6000', DBT_POOL_MAX: '20' }, 'file');
    const env = testTool.source({ DBT_PORT: '7000' }, 'env');
    config.load({ sources: [file, env] });
    const db = config.get(DbConfig);
    assert.ok(db instanceof DbConfig);
    assert.equal(db.host, 'db.local');
    assert.equal(db.port, 7000);
    assert.equal(db.pool.max, 20);
    assert.equal(db.pool.idleMs, 30_000);
    assert.equal(Object.isFrozen(db), true);
    assert.equal(Object.isFrozen(db.pool), true);
    const report = new Map(config.report().map((r) => [r.key, r]));
    testMatch.like(report.get('DBT_PORT'), { status: 'filled', source: 'env' });
    testMatch.like(report.get('DBT_POOL_MAX'), { status: 'filled', source: 'file' });
    testMatch.like(report.get('DBT_POOL_IDLE_MS'), { status: 'default' });
    testMatch.like(report.get('DBT_TOKEN'), { status: 'empty' });
    assert.ok(!JSON.stringify(config.report()).includes('s3cret'));
  });

  test('[common-t341] collects every problem by key and changes nothing on failure', () => {
    config.load({ sources: [testTool.source(base(), 'env')] });
    const bad = testTool.source(
      { DBT_HOST: '256.1.1.1', DBT_PORT: '70000', DBT_PASSWORD: '' },
      'env',
    );
    let error: unknown;
    try {
      config.load({ sources: [bad] });
    } catch (e) {
      error = e;
    }
    assert.ok(error instanceof ConfigLoadError);
    const messages = error.items.map((i) => i.message);
    assert.equal(
      messages.some((m) => m.startsWith('DBT_HOST:')),
      true,
    );
    assert.equal(
      messages.some((m) => m.startsWith('DBT_PORT:')),
      true,
    );
    assert.equal(
      messages.some((m) => m.startsWith('DBT_PASSWORD:')),
      true,
    );
    assert.equal(config.get(DbConfig).host, 'db.local');
  });

  test('[common-t342] reads lists, maps and numbers with digit separators from strings', () => {
    config.load({
      sources: [
        testTool.source(
          {
            ...base(),
            DBT_REPLICAS: 'r1; r2;r3',
            DBT_LIMITS: 'read=1_000;write=5',
            DBT_POOL_IDLE_MS: '60_000',
          },
          'env',
        ),
      ],
    });
    const db = config.get(DbConfig);
    testMatch.same(db.replicas, ['r1', 'r2', 'r3']);
    testMatch.same(db.limits, { read: 1000, write: 5 });
    assert.equal(db.pool.idleMs, 60_000);
    assert.throws(
      () => config.load({ sources: [testTool.source({ ...base(), DBT_PORT: '0080' }, 'env')] }),
      ConfigLoadError,
    );
  });

  test('[common-t343] switches a section off and on', () => {
    config.load({ sources: [testTool.source({ ...base(), CACHET: 'off' }, 'env')] });
    assert.equal(config.isEnabled(CacheConfig), false);
    assert.equal(
      testTool.codeOf(() => config.get(CacheConfig)),
      'leyyo.core.config.off',
    );
    assert.equal(config.report().find((r) => r.key === 'CACHET_URL')?.status, 'off');
    config.load({ sources: [testTool.source({ ...base(), CACHET: 'on' }, 'env')] });
    assert.equal(config.get(CacheConfig).url, 'redis://localhost');
    assert.throws(
      () => config.load({ sources: [testTool.source({ ...base(), CACHET: 'maybe' }, 'env')] }),
      ConfigLoadError,
    );
  });

  test('[common-t344] warns about keys of a prefix that no field reads', () => {
    const warnings = config.load({
      sources: [testTool.source({ ...base(), DBT_PORTT: '1' }, 'env')],
    });
    testMatch.same(warnings, ['DBT_PORTT (env) matches no config field']);
    testMatch.same(config.warnings, warnings);
  });

  test('[common-t345] masks secrets in logs and clears marked keys after a successful load', () => {
    const env = testTool.source({ ...base(), DBT_TOKEN: 'tmp-1' }, 'env');
    config.load({ sources: [env] });
    const db = config.get(DbConfig);
    assert.equal(db.password, 's3cret');
    assert.equal(db.token, 'tmp-1');
    assert.equal((redact(db) as DbConfig).password, '***');
    testMatch.same([...env.cleared].sort(), ['DBT_PASSWORD', 'DBT_REPLICA_PASSWORD', 'DBT_TOKEN']);
    assert.equal(config.report().find((r) => r.key === 'DBT_PASSWORD')?.status, 'removed');
  });

  test('[common-t2168] a cleared secret keeps the place of its source at the next load: a file does not win over it', () => {
    const file = testTool.source({ DBT_PASSWORD: 'dev-from-file' }, 'file');
    const env = testTool.source(base(), 'env');
    config.load({ sources: [file, env] });
    assert.equal(config.get(DbConfig).password, 's3cret');
    config.load();
    assert.equal(config.get(DbConfig).password, 's3cret');
    // A value the source gives again wins over the kept one.
    config.load({ sources: [file, testTool.source({ ...base(), DBT_PASSWORD: 'n3w' }, 'env')] });
    assert.equal(config.get(DbConfig).password, 'n3w');
  });

  test('[common-t346] forks a section under its own prefix; refuses bad or shared prefixes', () => {
    config.load({ sources: [testTool.source(base(), 'env')] });
    assert.equal(config.get(ReplicaDb).host, 'replica.local');
    assert.equal(config.get(DbConfig).host, 'db.local');
    assert.throws(
      () => {
        @Config('config.test.Bad', { prefix: 'npm' })
        class Bad {
          @Field('leyyo.core.PlainText')
          x = 'y';
        }
        return Bad;
      },
      { message: /UPPER_SNAKE_CASE/ },
    );
  });

  test('[common-t347] refuses to read before the load', () => {
    assert.equal(
      testTool.codeOf(() => config.get(DbConfig)),
      'leyyo.core.config.not-loaded',
    );
  });

  test('[common-t348] a blank switch is unset (on); empty list items are left out', () => {
    config.load({
      sources: [testTool.source({ ...base(), CACHET: '', DBT_REPLICAS: 'a;;b;' }, 'env')],
    });
    assert.equal(config.isEnabled(CacheConfig), true);
    testMatch.same(config.get(DbConfig).replicas, ['a', 'b']);
  });

  test('[common-t349] reading a section switched off builds nothing again', () => {
    let reads = 0;
    const values: Record<string, unknown> = { ...base(), CACHET: 'off' };
    config.load({
      sources: [
        {
          name: 'env',
          keys: () => Object.keys(values),
          get: (key) => {
            reads += 1;
            return values[key];
          },
        },
      ],
    });
    assert.equal(
      testTool.codeOf(() => config.get(CacheConfig)),
      'leyyo.core.config.off',
    );
    const after = reads;
    assert.equal(
      testTool.codeOf(() => config.get(CacheConfig)),
      'leyyo.core.config.off',
    );
    assert.equal(reads, after);
  });
});

describe('listeners and changes', () => {
  const load = () => {
    config.load({ sources: [testTool.source(base(), 'env')] });
  };
  const changes = () => config.$leyyo.useChanges();

  test('[common-t350] @InjectConfig always reads the current values', () => {
    load();
    class Uses {
      @InjectConfig(DbConfig)
      accessor db!: DbConfig;
    }
    const uses = new Uses();
    assert.equal(uses.db.poolSize, 10);
    changes()
      .stage('change', { 'config.test.db': { poolSize: 30 } })
      .commit();
    assert.equal(uses.db.poolSize, 30);
  });

  test('[common-t351] listening opens fields: a field, or every field of a section but sealed and secret ones', () => {
    load();
    assert.equal(changes().openFields(DbConfig).size, 0);
    const stopField = config.onChange(DbConfig, 'poolSize');
    testMatch.same([...changes().openFields(DbConfig)], ['poolSize']);
    stopField();
    config.onChange(GuardedConfig, () => undefined);
    testMatch.same([...changes().openFields(GuardedConfig)], ['size']);
    testMatch.same(
      changes()
        .sections()
        .find((s) => s.name === 'config.test.guarded')?.fields,
      [
        { field: 'size', key: 'size', isSealed: false, isSecret: false },
        { field: 'url', key: 'url', isSealed: true, isSecret: false },
        { field: 'key', key: 'key', isSealed: true, isSecret: true },
      ],
    );
  });

  test('[common-t352] listening to a sealed, secret or unknown field, or to a section without a path, is a developer error', () => {
    load();
    assert.equal(
      testTool.codeOf(() => config.onChange(GuardedConfig, 'url')),
      'leyyo.core.config.listen-locked-field',
    );
    assert.equal(
      testTool.codeOf(() => config.onChange(DbConfig, 'password')),
      'leyyo.core.config.listen-locked-field',
    );
    assert.equal(
      testTool.codeOf(() => config.onChange(DbConfig, 'port')),
      'leyyo.core.config.listen-unknown-field',
    );
    assert.equal(
      testTool.codeOf(() => config.onChange(CacheConfig)),
      'leyyo.core.config.listen-no-section',
    );
    @Injectable()
    class Watcher {
      @OnConfigChange(GuardedConfig, 'key')
      rotate(): void {
        // never called
      }
    }
    const container = new Container({ classes: [Watcher] });
    assert.equal(
      testTool.codeOf(() => {
        changes().check(container);
      }),
      'leyyo.core.config.listen-locked-field',
    );
  });

  test('[common-t353] a stage builds and checks, nothing changes until commit, and undo puts it back', () => {
    load();
    const stage = changes().stage('change', { 'config.test.db': { poolSize: '20' } });
    testMatch.same(
      stage.sections.map((s) => [(s.previous as DbConfig).poolSize, (s.next as DbConfig).poolSize]),
      [[10, 20]],
    );
    assert.equal(config.get(DbConfig).poolSize, 10);
    const undo = stage.commit();
    assert.equal(config.get(DbConfig).poolSize, 20);
    assert.equal(
      config.report().find((r) => r.key === 'config.test.db.poolSize')?.source,
      'change',
    );
    undo();
    assert.equal(config.get(DbConfig).poolSize, 10);
    assert.throws(
      () => changes().stage('change', { 'config.test.db': { poolSize: 'many' } }),
      ConfigLoadError,
    );
  });

  test('[common-t354] handlers: field listeners first, then the section, @OnConfigChange methods included', async () => {
    load();
    const seen: string[] = [];
    @Injectable()
    class Pool {
      @OnConfigChange(DbConfig)
      resize(c: Record<string, { next: unknown }>): void {
        seen.push(`hook ${Object.keys(c).join(',')}`);
      }
    }
    const container = new Container({ classes: [Pool] });
    config.onChange(DbConfig, (c) => {
      seen.push(`section ${String(c['poolSize']?.previous)}->${String(c['poolSize']?.next)}`);
    });
    config.onChange(DbConfig, 'poolSize', (next, previous) => {
      seen.push(`field ${String(previous)}->${String(next)}`);
    });
    const handlers = changes().handlers(DbConfig, container);
    testMatch.same(
      handlers.map((h) => h.field),
      ['poolSize', undefined, undefined],
    );
    for (const h of handlers) {
      await h.run({ poolSize: { previous: 10, next: 20 } });
    }
    testMatch.same(seen, ['field 10->20', 'hook poolSize', 'section 10->20']);
  });

  test('[common-t355] validate of @ConfigKey and of the section run at the load', () => {
    assert.throws(
      () =>
        config.load({
          sources: [testTool.source({ ...base(), GUARDED_SIZE: '500' }, 'env')],
        }),
      ConfigLoadError,
    );
    assert.throws(
      () =>
        config.load({
          sources: [testTool.source({ ...base(), GUARDED_SIZE: '7' }, 'env')],
        }),
      ConfigLoadError,
    );
    config.load({ sources: [testTool.source({ ...base(), GUARDED_SIZE: '8' }, 'env')] });
    assert.equal(config.get(GuardedConfig).size, 8);
  });
  test('[common-t356] a section defined after the load and never read is staged with its current values', () => {
    load();
    @Config('config.test.Late', { prefix: 'LATET', path: 'config.test.late' })
    class LateConfig {
      @Field('leyyo.core.Integer')
      @ConfigKey()
      size = 5;
    }
    const stage = changes().stage('change', { 'config.test.late': { size: 8 } });
    testMatch.same(
      stage.sections.map((s) => ({ previous: s.previous, next: s.next })),
      [{ previous: { size: 5 }, next: { size: 8 } }],
    );
    stage.commit();
    assert.equal(config.get(LateConfig).size, 8);
  });
});

describe('remote sources and common values', () => {
  test('[common-t357] reads the common values under their usual names', () => {
    config.load({
      sources: [
        testTool.source(
          {
            ...base(),
            NODE_ENV: 'production',
            TZ: 'Europe/Istanbul',
            IS_LOCAL: 'true',
            GIT_COMMIT: 'abc1234',
            NODE_NAME: 'node-1',
            POD_NAMESPACE: 'orders',
            POD_IP: '10.0.0.7',
            TITLE: 'Orders service',
          },
          'env',
        ),
      ],
    });
    const common = config.get(CommonConfig);
    testMatch.like(common, {
      nodeEnv: 'production',
      // DEPLOY_ENV is not set, so it takes NODE_ENV.
      deployEnv: 'production',
      tz: 'Europe/Istanbul',
      isLocal: true,
      gitCommit: 'abc1234',
      nodeName: 'node-1',
      podNamespace: 'orders',
      podIp: '10.0.0.7',
      title: 'Orders service',
    });
    assert.throws(
      () =>
        config.load({
          sources: [testTool.source({ ...base(), NODE_ENV: 'prod', TZ: 'Mars/Base' }, 'env')],
        }),
      ConfigLoadError,
    );
  });

  test('[common-t1910] the default TZ, UTC, is taken without Intl, whose first DateTimeFormat costs a start about 10 ms', () => {
    const made = vi.spyOn(Intl, 'DateTimeFormat');
    onTestFinished(() => {
      made.mockRestore();
    });
    config.load({ sources: [testTool.source(base(), 'env')] });
    assert.equal(config.get(CommonConfig).tz, 'UTC');
    assert.equal(made.mock.calls.length, 0);
    // Another zone is still checked by Intl.
    config.load({ sources: [testTool.source({ ...base(), TZ: 'Europe/Istanbul' }, 'env')] });
    assert.notEqual(made.mock.calls.length, 0);
  });

  test('[common-t1709] reads the POSIX form of TZ that AWS Lambda sets', () => {
    const tzOf = (tz: string): string => {
      config.load({ sources: [testTool.source({ ...base(), TZ: tz }, 'env')] });
      return config.get(CommonConfig).tz;
    };
    // AWS Lambda sets `:UTC`; the colon form names the zone after it.
    assert.equal(tzOf(':UTC'), 'UTC');
    assert.equal(tzOf(':Europe/Istanbul'), 'Europe/Istanbul');
    // A path (the emulator's `:/etc/localtime`) is the zone the process resolved.
    assert.equal(tzOf(':/etc/localtime'), new Intl.DateTimeFormat('en').resolvedOptions().timeZone);
  });

  test('[common-t358] NODE_ENV and DEPLOY_ENV stand in for each other', () => {
    const envs = (env: Record<string, string>): readonly [string, string] => {
      config.load({ sources: [testTool.source({ ...base(), ...env }, 'env')] });
      const common = config.get(CommonConfig);
      return [common.nodeEnv, common.deployEnv];
    };
    testMatch.same(envs({ NODE_ENV: 'production' }), ['production', 'production']);
    testMatch.same(envs({ DEPLOY_ENV: 'staging' }), ['staging', 'staging']);
    // A blank value is unset.
    testMatch.same(envs({ NODE_ENV: ' ', DEPLOY_ENV: 'test' }), ['test', 'test']);
    testMatch.same(envs({}), ['development', 'development']);
    // Both set: each keeps its own, and differing on purpose is no warning.
    testMatch.same(envs({ NODE_ENV: 'production', DEPLOY_ENV: 'staging' }), [
      'production',
      'staging',
    ]);
    testMatch.same(config.warnings, []);
  });
});

describe('built-in validators', () => {
  class Target {
    @Field('leyyo.core.Integer')
    @Port()
    port = 1;
    @Field('leyyo.core.PlainText')
    @Url({ protocols: ['https'] })
    url = 'https://x.io';
    @Field('leyyo.core.PlainText')
    @Email()
    email = 'a@b.co';
    @Field('leyyo.core.PlainText')
    @Host()
    host = 'api.example.com';
  }
  const fails = (values: Record<string, unknown>): string[] => {
    try {
      parseInput(values, Target);
      return [];
    } catch (e) {
      return (e as ValidationError).items.map((i) => String(i.params['path']));
    }
  };

  test('[common-t359] accept good values and refuse bad ones', () => {
    testMatch.same(fails({ host: '10.0.0.1' }), []);
    testMatch.same(fails({ host: '::1' }), []);
    testMatch.same(fails({ port: 70000, url: 'http://x.io', email: 'nope', host: '256.1.1.1' }), [
      '$.port',
      '$.url',
      '$.email',
      '$.host',
    ]);
  });

  test('[common-t360] give their JSON Schema; protocols of a URL become a pattern', () => {
    class Schemas {
      @Field('leyyo.core.PlainText')
      @Url()
      any = 'x://y';
      @Field('leyyo.core.PlainText')
      @Url({ protocols: ['https', 'http', 'git+ssh'] })
      web = 'https://x.io';
      @Field('leyyo.core.PlainText')
      @Host()
      host = 'api.example.com';
    }
    const schemaOf = (name: string): unknown => {
      const rule = fieldsOf(Schemas).find((f) => f.name === name)?.validators[0];
      const make = rule?.spec.properties?.['json-schema'] as
        ((options: unknown) => unknown) | undefined;
      return make?.(rule?.options);
    };
    testMatch.same(schemaOf('any'), { format: 'uri' });
    const web = schemaOf('web') as { readonly pattern: string };
    testMatch.same(web, { format: 'uri', pattern: '^(https|http|git\\+ssh):' });
    const pattern = new RegExp(web.pattern, 'u');
    assert.equal(
      ['https://x.io', 'git+ssh://h/r'].every((v) => pattern.test(v)),
      true,
    );
    assert.equal(pattern.test('ftp://x.io'), false);
    testMatch.same(schemaOf('host'), {
      anyOf: [{ format: 'hostname' }, { format: 'ipv4' }, { format: 'ipv6' }],
    });
  });
});

describe('values given in code', () => {
  test('[common-t361] preset gives a key as the environment would; the environment still wins', () => {
    config.preset({ ...(base() as Record<string, string>), DBT_PORT: '6000', DBT_POOL_SIZE: 20 });
    config.load({ sources: [testTool.source({ DBT_PORT: '7000' }, 'env')] });
    const db = config.get(DbConfig);
    testMatch.same([db.host, db.port, db.poolSize], ['db.local', 7000, 20]);
  });

  test('[common-t362] a fixed value wins over the environment and the files', () => {
    config.preset(base() as Record<string, string>);
    config.preset({ DBT_PORT: '6000' }, { isFixed: true });
    config.load({
      sources: [
        testTool.source({ DBT_PORT: '5000' }, 'file'),
        testTool.source({ DBT_PORT: '7000' }, 'env'),
      ],
    });
    assert.equal(config.get(DbConfig).port, 6000);
  });

  test('[common-t363] a value given in code is checked like the environment', () => {
    config.preset({ ...(base() as Record<string, string>), DBT_PORT: 'many' });
    assert.ok(testTool.errorOf(() => config.load({ sources: [] })) instanceof ConfigLoadError);
  });

  test('[common-t364] a key given in code that no field reads is a warning', () => {
    config.preset({ ...(base() as Record<string, string>), DBT_PROT: '1' });
    const warnings = config.load({ sources: [] });
    assert.ok(warnings.includes('DBT_PROT (preset) matches no config field'));
  });
});

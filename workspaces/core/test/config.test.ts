import { beforeEach, describe, expect, it } from 'vitest';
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
import { testTool } from '@leyyo/core/testing';

class PoolConfig {
  @Field('integer') max = 10;
  @Field('integer') idleMs = 30_000;
}

@Config('config.test.Db', { prefix: 'DBT', path: 'config.test.db' })
class DbConfig {
  @Field('text') @Host() host!: string;
  @Field('integer') @Port() port = 5432;
  @Field('text') @Secret() @ConfigKey() password!: string;
  @Field('integer') @ConfigKey() poolSize = 10;
  @Field(PoolConfig) pool!: PoolConfig;
  @Field('List<text>') replicas: string[] = [];
  @Field('Record<text, integer>') limits: Record<string, number> = {};
  @Field('text | undefined') @ClearEnv((v) => String(v).startsWith('tmp-')) token:
    string | undefined;
}

@Config('config.test.Cache', { prefix: 'CACHET', switchable: true })
class CacheConfig {
  @Field('text') @Url({ protocols: ['redis'] }) url = 'redis://localhost';
}

@Config('config.test.Guarded', {
  prefix: 'GUARDED',
  path: 'config.test.guarded',
  validate: (v) => Number(v['size']) % 2 === 0,
})
class GuardedConfig {
  @Field('integer') @ConfigKey({ validate: (v) => Number(v) <= 100 }) size = 10;
  @Field('text') @ConfigKey() @Sealed() url = 'redis://localhost';
  @Field('text') @ConfigKey() @Sealed() @Secret() key = 'k';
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

describe('[13.1] loading', () => {
  it('[13.1.1] layers defaults, files and the environment, nested sections included', () => {
    const file = testTool.source({ ...base(), DBT_PORT: '6000', DBT_POOL_MAX: '20' }, 'file');
    const env = testTool.source({ DBT_PORT: '7000' }, 'env');
    config.load({ sources: [file, env] });
    const db = config.get(DbConfig);
    expect(db).toBeInstanceOf(DbConfig);
    expect(db.host).toBe('db.local');
    expect(db.port).toBe(7000);
    expect(db.pool.max).toBe(20);
    expect(db.pool.idleMs).toBe(30_000);
    expect(Object.isFrozen(db)).toBe(true);
    expect(Object.isFrozen(db.pool)).toBe(true);
    const report = new Map(config.report().map((r) => [r.key, r]));
    expect(report.get('DBT_PORT')).toMatchObject({ status: 'filled', source: 'env' });
    expect(report.get('DBT_POOL_MAX')).toMatchObject({ status: 'filled', source: 'file' });
    expect(report.get('DBT_POOL_IDLE_MS')).toMatchObject({ status: 'default' });
    expect(report.get('DBT_TOKEN')).toMatchObject({ status: 'empty' });
    expect(JSON.stringify(config.report())).not.toContain('s3cret');
  });

  it('[13.1.2] collects every problem by key and changes nothing on failure', () => {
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
    expect(error).toBeInstanceOf(ConfigLoadError);
    const messages = (error as ConfigLoadError).items.map((i) => i.message);
    expect(messages.some((m) => m.startsWith('DBT_HOST:'))).toBe(true);
    expect(messages.some((m) => m.startsWith('DBT_PORT:'))).toBe(true);
    expect(messages.some((m) => m.startsWith('DBT_PASSWORD:'))).toBe(true);
    expect(config.get(DbConfig).host).toBe('db.local');
  });

  it('[13.1.3] reads lists, maps and numbers with digit separators from strings', () => {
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
    expect(db.replicas).toEqual(['r1', 'r2', 'r3']);
    expect(db.limits).toEqual({ read: 1000, write: 5 });
    expect(db.pool.idleMs).toBe(60_000);
    expect(() =>
      config.load({ sources: [testTool.source({ ...base(), DBT_PORT: '0080' }, 'env')] }),
    ).toThrow(ConfigLoadError);
  });

  it('[13.1.4] switches a section off and on', () => {
    config.load({ sources: [testTool.source({ ...base(), CACHET: 'off' }, 'env')] });
    expect(config.isEnabled(CacheConfig)).toBe(false);
    expect(testTool.codeOf(() => config.get(CacheConfig))).toBe('leyyo.core.config.off');
    expect(config.report().find((r) => r.key === 'CACHET_URL')?.status).toBe('off');
    config.load({ sources: [testTool.source({ ...base(), CACHET: 'on' }, 'env')] });
    expect(config.get(CacheConfig).url).toBe('redis://localhost');
    expect(() =>
      config.load({ sources: [testTool.source({ ...base(), CACHET: 'maybe' }, 'env')] }),
    ).toThrow(ConfigLoadError);
  });

  it('[13.1.5] warns about keys of a prefix that no field reads', () => {
    const warnings = config.load({
      sources: [testTool.source({ ...base(), DBT_PORTT: '1' }, 'env')],
    });
    expect(warnings).toEqual(['DBT_PORTT (env) matches no config field']);
    expect(config.warnings).toEqual(warnings);
  });

  it('[13.1.6] masks secrets in logs and clears marked keys after a successful load', () => {
    const env = testTool.source({ ...base(), DBT_TOKEN: 'tmp-1' }, 'env');
    config.load({ sources: [env] });
    const db = config.get(DbConfig);
    expect(db.password).toBe('s3cret');
    expect(db.token).toBe('tmp-1');
    expect((redact(db) as DbConfig).password).toBe('***');
    expect([...env.cleared].sort()).toEqual(['DBT_PASSWORD', 'DBT_REPLICA_PASSWORD', 'DBT_TOKEN']);
    expect(config.report().find((r) => r.key === 'DBT_PASSWORD')?.status).toBe('removed');
  });

  it('[13.1.7] forks a section under its own prefix; refuses bad or shared prefixes', () => {
    config.load({ sources: [testTool.source(base(), 'env')] });
    expect(config.get(ReplicaDb).host).toBe('replica.local');
    expect(config.get(DbConfig).host).toBe('db.local');
    expect(() => {
      @Config('config.test.Bad', { prefix: 'npm' })
      class Bad {
        @Field('text') x = 'y';
      }
      return Bad;
    }).toThrow('UPPER_SNAKE_CASE');
  });

  it('[13.1.8] refuses to read before the load', () => {
    expect(testTool.codeOf(() => config.get(DbConfig))).toBe('leyyo.core.config.not-loaded');
  });

  it('[13.1.9] a blank switch is unset (on); empty list items are left out', () => {
    config.load({
      sources: [testTool.source({ ...base(), CACHET: '', DBT_REPLICAS: 'a;;b;' }, 'env')],
    });
    expect(config.isEnabled(CacheConfig)).toBe(true);
    expect(config.get(DbConfig).replicas).toEqual(['a', 'b']);
  });

  it('[13.1.10] reading a section switched off builds nothing again', () => {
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
    expect(testTool.codeOf(() => config.get(CacheConfig))).toBe('leyyo.core.config.off');
    const after = reads;
    expect(testTool.codeOf(() => config.get(CacheConfig))).toBe('leyyo.core.config.off');
    expect(reads).toBe(after);
  });
});

describe('[13.2] listeners and changes', () => {
  const load = () => {
    config.load({ sources: [testTool.source(base(), 'env')] });
  };
  const changes = () => config.$leyyo.useChanges();

  it('[13.2.4] @InjectConfig always reads the current values', () => {
    load();
    class Uses {
      @InjectConfig(DbConfig) accessor db!: DbConfig;
    }
    const uses = new Uses();
    expect(uses.db.poolSize).toBe(10);
    changes()
      .stage('change', { 'config.test.db': { poolSize: 30 } })
      .commit();
    expect(uses.db.poolSize).toBe(30);
  });

  it('[13.2.7] listening opens fields: a field, or every field of a section but sealed and secret ones', () => {
    load();
    expect(changes().openFields(DbConfig).size).toBe(0);
    const stopField = config.onChange(DbConfig, 'poolSize');
    expect([...changes().openFields(DbConfig)]).toEqual(['poolSize']);
    stopField();
    config.onChange(GuardedConfig, () => undefined);
    expect([...changes().openFields(GuardedConfig)]).toEqual(['size']);
    expect(
      changes()
        .sections()
        .find((s) => s.name === 'config.test.guarded')?.fields,
    ).toEqual([
      { field: 'size', key: 'size', isSealed: false, isSecret: false },
      { field: 'url', key: 'url', isSealed: true, isSecret: false },
      { field: 'key', key: 'key', isSealed: true, isSecret: true },
    ]);
  });

  it('[13.2.8] listening to a sealed, secret or unknown field, or to a section without a path, is a developer error', () => {
    load();
    expect(testTool.codeOf(() => config.onChange(GuardedConfig, 'url'))).toBe(
      'leyyo.core.config.listen-locked-field',
    );
    expect(testTool.codeOf(() => config.onChange(DbConfig, 'password'))).toBe(
      'leyyo.core.config.listen-locked-field',
    );
    expect(testTool.codeOf(() => config.onChange(DbConfig, 'port'))).toBe(
      'leyyo.core.config.listen-unknown-field',
    );
    expect(testTool.codeOf(() => config.onChange(CacheConfig))).toBe(
      'leyyo.core.config.listen-no-section',
    );
    @Injectable()
    class Watcher {
      @OnConfigChange(GuardedConfig, 'key') rotate(): void {
        // never called
      }
    }
    const container = new Container({ classes: [Watcher] });
    expect(
      testTool.codeOf(() => {
        changes().check(container);
      }),
    ).toBe('leyyo.core.config.listen-locked-field');
  });

  it('[13.2.9] a stage builds and checks, nothing changes until commit, and undo puts it back', () => {
    load();
    const stage = changes().stage('change', { 'config.test.db': { poolSize: '20' } });
    expect(
      stage.sections.map((s) => [(s.previous as DbConfig).poolSize, (s.next as DbConfig).poolSize]),
    ).toEqual([[10, 20]]);
    expect(config.get(DbConfig).poolSize).toBe(10);
    const undo = stage.commit();
    expect(config.get(DbConfig).poolSize).toBe(20);
    expect(config.report().find((r) => r.key === 'config.test.db.poolSize')?.source).toBe('change');
    undo();
    expect(config.get(DbConfig).poolSize).toBe(10);
    expect(() => changes().stage('change', { 'config.test.db': { poolSize: 'many' } })).toThrow(
      ConfigLoadError,
    );
  });

  it('[13.2.10] handlers: field listeners first, then the section, @OnConfigChange methods included', async () => {
    load();
    const seen: string[] = [];
    @Injectable()
    class Pool {
      @OnConfigChange(DbConfig) resize(c: Record<string, { next: unknown }>): void {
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
    expect(handlers.map((h) => h.field)).toEqual(['poolSize', undefined, undefined]);
    for (const h of handlers) {
      await h.run({ poolSize: { previous: 10, next: 20 } });
    }
    expect(seen).toEqual(['field 10->20', 'hook poolSize', 'section 10->20']);
  });

  it('[13.2.11] validate of @ConfigKey and of the section run at the load', () => {
    expect(() =>
      config.load({
        sources: [testTool.source({ ...base(), GUARDED_SIZE: '500' }, 'env')],
      }),
    ).toThrow(ConfigLoadError);
    expect(() =>
      config.load({
        sources: [testTool.source({ ...base(), GUARDED_SIZE: '7' }, 'env')],
      }),
    ).toThrow(ConfigLoadError);
    config.load({ sources: [testTool.source({ ...base(), GUARDED_SIZE: '8' }, 'env')] });
    expect(config.get(GuardedConfig).size).toBe(8);
  });
});

describe('[13.3] remote sources and common values', () => {
  it('[13.3.2] reads the common values under their usual names', () => {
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
    expect(common).toMatchObject({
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
    expect(() =>
      config.load({
        sources: [testTool.source({ ...base(), NODE_ENV: 'prod', TZ: 'Mars/Base' }, 'env')],
      }),
    ).toThrow(ConfigLoadError);
  });

  it('[13.3.3] NODE_ENV and DEPLOY_ENV stand in for each other', () => {
    const envs = (env: Record<string, string>): readonly [string, string] => {
      config.load({ sources: [testTool.source({ ...base(), ...env }, 'env')] });
      const common = config.get(CommonConfig);
      return [common.nodeEnv, common.deployEnv];
    };
    expect(envs({ NODE_ENV: 'production' })).toEqual(['production', 'production']);
    expect(envs({ DEPLOY_ENV: 'staging' })).toEqual(['staging', 'staging']);
    // A blank value is unset.
    expect(envs({ NODE_ENV: ' ', DEPLOY_ENV: 'test' })).toEqual(['test', 'test']);
    expect(envs({})).toEqual(['development', 'development']);
    // Both set: each keeps its own, and differing on purpose is no warning.
    expect(envs({ NODE_ENV: 'production', DEPLOY_ENV: 'staging' })).toEqual([
      'production',
      'staging',
    ]);
    expect(config.warnings).toEqual([]);
  });
});

describe('[13.4] built-in validators', () => {
  class Target {
    @Field('integer') @Port() port = 1;
    @Field('text') @Url({ protocols: ['https'] }) url = 'https://x.io';
    @Field('text') @Email() email = 'a@b.co';
    @Field('text') @Host() host = 'api.example.com';
  }
  const fails = (values: Record<string, unknown>): string[] => {
    try {
      parseInput(values, Target);
      return [];
    } catch (e) {
      return (e as ValidationError).items.map((i) => String(i.params['path']));
    }
  };

  it('[13.4.1] accept good values and refuse bad ones', () => {
    expect(fails({ host: '10.0.0.1' })).toEqual([]);
    expect(fails({ host: '::1' })).toEqual([]);
    expect(fails({ port: 70000, url: 'http://x.io', email: 'nope', host: '256.1.1.1' })).toEqual([
      '$.port',
      '$.url',
      '$.email',
      '$.host',
    ]);
  });

  it('[13.4.2] give their JSON Schema; protocols of a URL become a pattern', () => {
    class Schemas {
      @Field('text') @Url() any = 'x://y';
      @Field('text') @Url({ protocols: ['https', 'http', 'git+ssh'] }) web = 'https://x.io';
      @Field('text') @Host() host = 'api.example.com';
    }
    const schemaOf = (name: string): unknown => {
      const rule = fieldsOf(Schemas).find((f) => f.name === name)?.validators[0];
      const make = rule?.spec.properties?.['json-schema'] as
        ((options: unknown) => unknown) | undefined;
      return make?.(rule?.options);
    };
    expect(schemaOf('any')).toEqual({ format: 'uri' });
    const web = schemaOf('web') as { readonly pattern: string };
    expect(web).toEqual({ format: 'uri', pattern: '^(https|http|git\\+ssh):' });
    const pattern = new RegExp(web.pattern, 'u');
    expect(['https://x.io', 'git+ssh://h/r'].every((v) => pattern.test(v))).toBe(true);
    expect(pattern.test('ftp://x.io')).toBe(false);
    expect(schemaOf('host')).toEqual({
      anyOf: [{ format: 'hostname' }, { format: 'ipv4' }, { format: 'ipv6' }],
    });
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import type { ValidationError } from '@leyyo/core';
import {
  ClearEnv,
  CommonConfig,
  Config,
  config,
  ConfigLoadError,
  Container,
  DeveloperError,
  Email,
  Field,
  fieldsOf,
  forkConfig,
  Host,
  Injectable,
  InjectConfig,
  OnConfigChange,
  ConfigKey,
  OtaRejectedError,
  OtaRolledBackError,
  parseInput,
  Port,
  redact,
  Secret,
  Url,
  type ConfigSource,
} from '@leyyo/core';

interface FakeSource extends ConfigSource {
  readonly cleared: string[];
}

function source(name: string, values: Record<string, unknown>): FakeSource {
  const cleared: string[] = [];
  return {
    name,
    cleared,
    keys: () => Object.keys(values),
    get: (key) => values[key],
    clear: (keys) => {
      cleared.push(...keys);
      for (const key of keys) {
        Reflect.deleteProperty(values, key);
      }
    },
  };
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof DeveloperError ? e.code : `not-developer-error: ${String(e)}`;
  }
  return undefined;
};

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
    const file = source('file', { ...base(), DBT_PORT: '6000', DBT_POOL_MAX: '20' });
    const env = source('env', { DBT_PORT: '7000' });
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
    config.load({ sources: [source('env', base())] });
    const bad = source('env', { DBT_HOST: '256.1.1.1', DBT_PORT: '70000', DBT_PASSWORD: '' });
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
        source('env', {
          ...base(),
          DBT_REPLICAS: 'r1; r2;r3',
          DBT_LIMITS: 'read=1_000;write=5',
          DBT_POOL_IDLE_MS: '60_000',
        }),
      ],
    });
    const db = config.get(DbConfig);
    expect(db.replicas).toEqual(['r1', 'r2', 'r3']);
    expect(db.limits).toEqual({ read: 1000, write: 5 });
    expect(db.pool.idleMs).toBe(60_000);
    expect(() =>
      config.load({ sources: [source('env', { ...base(), DBT_PORT: '0080' })] }),
    ).toThrow(ConfigLoadError);
  });

  it('[13.1.4] switches a section off and on', () => {
    config.load({ sources: [source('env', { ...base(), CACHET: 'off' })] });
    expect(config.isEnabled(CacheConfig)).toBe(false);
    expect(codeOf(() => config.get(CacheConfig))).toBe('leyyo.core.config.off');
    expect(config.report().find((r) => r.key === 'CACHET_URL')?.status).toBe('off');
    config.load({ sources: [source('env', { ...base(), CACHET: 'on' })] });
    expect(config.get(CacheConfig).url).toBe('redis://localhost');
    expect(() => config.load({ sources: [source('env', { ...base(), CACHET: 'maybe' })] })).toThrow(
      ConfigLoadError,
    );
  });

  it('[13.1.5] warns about keys of a prefix that no field reads', () => {
    const warnings = config.load({ sources: [source('env', { ...base(), DBT_PORTT: '1' })] });
    expect(warnings).toEqual(['DBT_PORTT (env) matches no config field']);
    expect(config.warnings).toEqual(warnings);
  });

  it('[13.1.6] masks secrets in logs and clears marked keys after a successful load', () => {
    const env = source('env', { ...base(), DBT_TOKEN: 'tmp-1' });
    config.load({ sources: [env] });
    const db = config.get(DbConfig);
    expect(db.password).toBe('s3cret');
    expect(db.token).toBe('tmp-1');
    expect((redact(db) as DbConfig).password).toBe('***');
    expect(env.cleared.sort()).toEqual(['DBT_PASSWORD', 'DBT_REPLICA_PASSWORD', 'DBT_TOKEN']);
    expect(config.report().find((r) => r.key === 'DBT_PASSWORD')?.status).toBe('removed');
  });

  it('[13.1.7] forks a section under its own prefix; refuses bad or shared prefixes', () => {
    config.load({ sources: [source('env', base())] });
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
    expect(codeOf(() => config.get(DbConfig))).toBe('leyyo.core.config.not-loaded');
  });
});

describe('[13.2] OTA and listeners', () => {
  const load = () => {
    config.load({ sources: [source('env', base())] });
  };

  it('[13.2.1] changes allowed fields, notifies listeners and keeps an audit', async () => {
    load();
    const seen: string[] = [];
    const stop = config.onChange(DbConfig, (next, previous) => {
      seen.push(
        `section ${String((previous as DbConfig).poolSize)}->${String((next as DbConfig).poolSize)}`,
      );
    });
    config.onChange(DbConfig, 'poolSize', (value) => {
      seen.push(`field ${String(value)}`);
    });
    await config.ota.apply(
      { 'config.test.db': { poolSize: '20' } },
      { actor: 'ops', reason: 'load' },
    );
    expect(config.get(DbConfig).poolSize).toBe(20);
    expect(seen).toEqual(['section 10->20', 'field 20']);
    expect(config.audit.at(-1)).toMatchObject({
      actor: 'ops',
      outcome: 'applied',
      changes: { poolSize: { from: 10, to: 20 } },
    });
    expect(config.report().find((r) => r.key === 'config.test.db.poolSize')?.source).toBe('ota');
    stop();
    // The same value again changes nothing and notifies nobody.
    await config.ota.apply({ 'config.test.db': { poolSize: 20 } }, { actor: 'ops' });
    expect(seen).toHaveLength(2);
  });

  it('[13.2.2] refuses fields without @ConfigKey, secrets outside a rotation and invalid values', async () => {
    load();
    await expect(
      config.ota.apply({ 'config.test.db': { port: 1 } }, { actor: 'x' }),
    ).rejects.toThrow(OtaRejectedError);
    await expect(
      config.ota.apply({ 'config.test.db': { password: 'new' } }, { actor: 'x' }),
    ).rejects.toThrow(OtaRejectedError);
    await config.ota.apply(
      { 'config.test.db': { password: 'rotated' } },
      { actor: 'vault', isRotation: true },
    );
    expect(config.get(DbConfig).password).toBe('rotated');
    expect(config.audit.at(-1)?.changes).toEqual({ password: { from: '***', to: '***' } });
    await expect(
      config.ota.apply({ 'config.test.db': { poolSize: 'many' } }, { actor: 'x' }),
    ).rejects.toThrow(OtaRejectedError);
    expect(config.get(DbConfig).poolSize).toBe(10);
  });

  it('[13.2.3] a failing listener rolls the change back and notifies again', async () => {
    load();
    const calls: number[] = [];
    @Injectable()
    class Pool {
      @OnConfigChange(DbConfig) resize(next: DbConfig): void {
        calls.push(next.poolSize);
      }
    }
    config.onChange(DbConfig, 'poolSize', (value) => {
      if (value === 99) {
        throw new Error('cannot resize');
      }
    });
    const container = new Container({ classes: [Pool] });
    await expect(
      config.ota.apply({ 'config.test.db': { poolSize: 99 } }, { actor: 'x', container }),
    ).rejects.toThrow(OtaRolledBackError);
    expect(config.get(DbConfig).poolSize).toBe(10);
    expect(calls).toEqual([99, 10]);
    expect(config.audit.at(-1)?.outcome).toBe('rolled-back');
  });

  it('[13.2.4] @InjectConfig always reads the current values', async () => {
    load();
    class Uses {
      @InjectConfig(DbConfig) accessor db!: DbConfig;
    }
    const uses = new Uses();
    expect(uses.db.poolSize).toBe(10);
    await config.ota.apply({ 'config.test.db': { poolSize: 30 } }, { actor: 'x' });
    expect(uses.db.poolSize).toBe(30);
  });
  it('[13.2.5] a refused change leaves nothing behind, in any section', async () => {
    load();
    await expect(
      config.ota.apply({ 'config.test.db': { poolSize: 50, port: 1 } }, { actor: 'x' }),
    ).rejects.toThrow(OtaRejectedError);
    await expect(
      config.ota.apply(
        { 'config.test.db': { poolSize: 40 }, 'config.test.replica-db': { poolSize: 'bad' } },
        { actor: 'x' },
      ),
    ).rejects.toThrow(OtaRejectedError);
    expect(config.get(DbConfig).poolSize).toBe(10);
    // A later rebuild must not pick up a value of a refused change.
    await config.ota.apply(
      { 'config.test.db': { password: 'rotated' } },
      { actor: 'vault', isRotation: true },
    );
    expect(config.get(DbConfig).poolSize).toBe(10);
    expect(config.audit).toHaveLength(1);
  });

  it('[13.2.6] wrong OTA data is a 422 validation error, never one of the developer', async () => {
    load();
    let error: unknown;
    try {
      await config.ota.apply({ 'config.test.db': { poolSize: 'many' } }, { actor: 'x' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(OtaRejectedError);
    expect((error as OtaRejectedError).group).toBe('validation');
    expect((error as OtaRejectedError).params).toMatchObject({
      $status: 422,
      section: 'config.test.db',
    });
  });
});

describe('[13.3] remote sources and common values', () => {
  it('[13.3.1] remote values win over local ones; a failing remote fails the load', async () => {
    config.load({ sources: [source('env', base())] });
    config.useRemote({
      name: 'vault',
      load: () => Promise.resolve({ DBT_PASSWORD: 'from-vault' }),
    });
    await config.loadRemote();
    expect(config.get(DbConfig).password).toBe('from-vault');
    expect(config.report().find((r) => r.key === 'DBT_PASSWORD')?.source).toBe('vault');
    config.useRemote({ name: 'broken', load: () => Promise.reject(new Error('down')) });
    await expect(config.loadRemote()).rejects.toThrow(ConfigLoadError);
    expect(config.get(DbConfig).password).toBe('from-vault');
  });

  it('[13.3.2] reads the common values under their usual names', () => {
    config.load({
      sources: [
        source('env', {
          ...base(),
          NODE_ENV: 'production',
          TZ: 'Europe/Istanbul',
          IS_LOCAL: 'true',
          GIT_COMMIT: 'abc1234',
          NODE_NAME: 'node-1',
          POD_NAMESPACE: 'orders',
          POD_IP: '10.0.0.7',
        }),
      ],
    });
    const common = config.get(CommonConfig);
    expect(common).toMatchObject({
      nodeEnv: 'production',
      deployEnv: 'development',
      tz: 'Europe/Istanbul',
      isLocal: true,
      gitCommit: 'abc1234',
      nodeName: 'node-1',
      podNamespace: 'orders',
      podIp: '10.0.0.7',
    });
    expect(() =>
      config.load({ sources: [source('env', { ...base(), NODE_ENV: 'prod', TZ: 'Mars/Base' })] }),
    ).toThrow(ConfigLoadError);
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

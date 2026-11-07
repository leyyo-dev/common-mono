import { beforeEach, describe, expect, it } from 'vitest';
import {
  Alias,
  ClearEnv,
  Config,
  config,
  ConfigLoadError,
  DeveloperError,
  Field,
  forkConfig,
  Host,
  Secret,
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

/** A driver's config: required keys, asked for only when the driver reads it. */
@Config('alias.test.SqlPg', { prefix: 'AT_SQL_PG', onDemand: true })
class SqlPgConfig {
  @Field('text') @Host() @Alias('AT_PGHOST') host!: string;
  @Field('integer') @Alias('AT_PGPORT', 'AT_DB_PORT') port = 5432;
  @Field('text') @Secret() password!: string;
  @Field('integer') @Alias('AT_DB_TIMEOUT_MS') timeoutMs = 1000;
}

/** A driver built on it: the fork keeps `onDemand` and the aliases. */
const VectorPgConfig = forkConfig(SqlPgConfig, 'alias.test.VectorPg', { prefix: 'AT_VECTOR_PG' });

/** A fork that falls back to the base's keys, except for secrets. */
const SearchPgConfig = forkConfig(SqlPgConfig, 'alias.test.SearchPg', {
  prefix: 'AT_SEARCH_PG',
  fallback: 'AT_SQL_PG',
});

/** Falls back to the other driver's own keys, and shares an alias with it. */
@Config('alias.test.Search', { prefix: 'AT_SEARCH' })
class SearchConfig {
  @Field('text | undefined') @Alias('AT_SQL_PG_HOST') host: string | undefined;
  @Field('integer') @Alias('AT_DB_TIMEOUT_MS') timeoutMs = 2000;
  @Field('text | undefined') @Alias('AT_SEARCH_OLD_MIRROR') mirror: string | undefined;
  @Field('text | undefined') @ClearEnv() @Alias('AT_TEMP_TOKEN') token: string | undefined;
  @Field('text | undefined') @Alias('AT_TEMP_TOKEN') tokenCopy: string | undefined;
}

beforeEach(() => {
  config.$testReset();
});

describe('[34.1] sections on demand', () => {
  it('[34.1.1] load skips them, so their required keys are not needed', () => {
    expect(config.load({ sources: [source('env', {})] })).toEqual([]);
    expect(config.report().some((r) => r.section === 'alias.test.SqlPg')).toBe(false);
  });

  it('[34.1.2] the first read builds them, all problems at once', () => {
    config.load({
      sources: [source('env', { AT_SQL_PG_HOST: 'db.local', AT_SQL_PG_PASSWORD: 'p' })],
    });
    expect(config.get(SqlPgConfig)).toMatchObject({ host: 'db.local', port: 5432 });
    expect(config.report().find((r) => r.key === 'AT_SQL_PG_HOST')?.status).toBe('filled');
    config.$testReset();
    config.load({ sources: [source('env', {})] });
    let error: unknown;
    try {
      config.get(SqlPgConfig);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ConfigLoadError);
    const messages = (error as ConfigLoadError).items.map((i) => i.message);
    expect(messages.some((m) => m.startsWith('AT_SQL_PG_HOST:'))).toBe(true);
    expect(messages.some((m) => m.startsWith('AT_SQL_PG_PASSWORD:'))).toBe(true);
  });

  it('[34.1.3] clear their secrets when they are built', () => {
    const env = source('env', { AT_SQL_PG_HOST: 'db.local', AT_SQL_PG_PASSWORD: 'p' });
    config.load({ sources: [env] });
    expect(env.cleared).toEqual([]);
    expect(config.get(SqlPgConfig).password).toBe('p');
    expect(env.cleared).toEqual(['AT_SQL_PG_PASSWORD']);
  });

  it('[34.1.4] once read, the next load rebuilds them', () => {
    config.load({
      sources: [source('env', { AT_SQL_PG_HOST: 'a.local', AT_SQL_PG_PASSWORD: 'p' })],
    });
    config.get(SqlPgConfig);
    config.load({
      sources: [source('env', { AT_SQL_PG_HOST: 'b.local', AT_SQL_PG_PASSWORD: 'p' })],
    });
    expect(config.get(SqlPgConfig).host).toBe('b.local');
    expect(() => config.load({ sources: [source('env', {})] })).toThrow(ConfigLoadError);
  });

  it('[34.1.5] a fork stays on demand; nothing is read before the load', () => {
    expect(codeOf(() => config.get(VectorPgConfig))).toBe('leyyo.core.config.not-loaded');
    config.load({ sources: [source('env', {})] });
    expect(config.report().some((r) => r.section === 'alias.test.VectorPg')).toBe(false);
  });
});

describe('[34.2] aliases', () => {
  it('[34.2.1] are read in order when the key itself is not set; the report names them', () => {
    config.load({
      sources: [
        source('env', { AT_PGHOST: 'pg.local', AT_DB_PORT: '6000', AT_SQL_PG_PASSWORD: 'p' }),
      ],
    });
    expect(config.get(SqlPgConfig)).toMatchObject({ host: 'pg.local', port: 6000 });
    const report = new Map(config.report().map((r) => [r.key, r]));
    expect(report.get('AT_SQL_PG_HOST')).toMatchObject({
      status: 'filled',
      source: 'env',
      alias: 'AT_PGHOST',
    });
    expect(report.get('AT_SQL_PG_PORT')).toMatchObject({ alias: 'AT_DB_PORT' });
    config.$testReset();
    config.load({
      sources: [
        source('env', {
          AT_VECTOR_PG_HOST: 'v.local',
          AT_VECTOR_PG_PASSWORD: 'p',
          AT_PGPORT: '7000',
          AT_DB_PORT: '6000',
        }),
      ],
    });
    expect(config.get(VectorPgConfig).port).toBe(7000);
  });

  it('[34.2.2] the key itself wins; a different alias value is a warning without values', () => {
    const warnings = config.load({
      sources: [source('env', { AT_SEARCH_TIMEOUT_MS: '3000', AT_DB_TIMEOUT_MS: '9000' })],
    });
    expect(config.get(SearchConfig).timeoutMs).toBe(3000);
    expect(warnings).toEqual([
      'AT_SEARCH_TIMEOUT_MS and its alias AT_DB_TIMEOUT_MS differ; AT_SEARCH_TIMEOUT_MS is used',
    ]);
    expect(
      config.load({
        sources: [source('env', { AT_SEARCH_TIMEOUT_MS: '9000', AT_DB_TIMEOUT_MS: '9000' })],
      }),
    ).toEqual([]);
  });

  it("[34.2.3] may be another section's own key and be shared by several sections", () => {
    config.load({
      sources: [
        source('env', {
          AT_SQL_PG_HOST: 'db.local',
          AT_SQL_PG_PASSWORD: 'p',
          AT_VECTOR_PG_PASSWORD: 'p',
          AT_DB_TIMEOUT_MS: '4000',
        }),
      ],
    });
    expect(config.get(SearchConfig)).toMatchObject({ host: 'db.local', timeoutMs: 4000 });
    expect(config.get(SqlPgConfig).timeoutMs).toBe(4000);
    // The fork keeps the aliases, not the base's own keys.
    expect(() => config.get(VectorPgConfig)).toThrow(ConfigLoadError);
  });

  it('[34.2.4] are not followed further', () => {
    config.load({ sources: [source('env', { AT_PGHOST: 'pg.local' })] });
    // SearchConfig.host has the alias AT_SQL_PG_HOST, whose own alias AT_PGHOST is not read.
    expect(config.get(SearchConfig).host).toBeUndefined();
  });

  it('[34.2.5] count as known keys, also when they look like a prefix', () => {
    expect(config.load({ sources: [source('env', { AT_SEARCH_OLD_MIRROR: 'x' })] })).toEqual([]);
    expect(config.get(SearchConfig).mirror).toBe('x');
  });

  it('[34.2.6] a cleared alias keeps its value for the other fields that share it', () => {
    const env = source('env', { AT_TEMP_TOKEN: 't' });
    config.load({ sources: [env] });
    expect(config.get(SearchConfig)).toMatchObject({ token: 't', tokenCopy: 't' });
    expect(env.cleared).toEqual(['AT_TEMP_TOKEN']);
    expect(config.report().find((r) => r.key === 'AT_SEARCH_TOKEN')).toMatchObject({
      status: 'removed',
      alias: 'AT_TEMP_TOKEN',
    });
  });

  it('[34.2.7] refuses names that are not environment keys', () => {
    expect(codeOf(() => Alias())).toBe('leyyo.core.config.empty-alias');
    expect(codeOf(() => Alias('a.b'))).toBe('leyyo.core.config.invalid-alias');
    expect(codeOf(() => Alias('9X'))).toBe('leyyo.core.config.invalid-alias');
    expect(codeOf(() => Alias('X', 'X'))).toBe('leyyo.core.config.repeated-alias');
  });
  it('[34.2.8] a fallback prefix comes after the aliases and never reaches a secret', () => {
    const values = {
      AT_SQL_PG_HOST: 'db.local',
      AT_SQL_PG_PORT: '6000',
      AT_SQL_PG_PASSWORD: 'p',
      AT_SEARCH_PG_PASSWORD: 's',
    };
    config.load({ sources: [source('env', { ...values })] });
    expect(config.get(SearchPgConfig)).toMatchObject({
      host: 'db.local',
      port: 6000,
      password: 's',
    });
    expect(config.report().find((r) => r.key === 'AT_SEARCH_PG_HOST')?.alias).toBe(
      'AT_SQL_PG_HOST',
    );
    config.$testReset();
    config.load({ sources: [source('env', { ...values, AT_PGPORT: '7000' })] });
    expect(config.get(SearchPgConfig).port).toBe(7000);
    config.$testReset();
    const withoutOwn = Object.fromEntries(
      Object.entries(values).filter(([key]) => key !== 'AT_SEARCH_PG_PASSWORD'),
    );
    config.load({ sources: [source('env', withoutOwn)] });
    expect(() => config.get(SearchPgConfig)).toThrow(ConfigLoadError);
  });

  it('[34.2.9] refuses a fallback that is not a prefix or is the own one', () => {
    expect(
      codeOf(() => {
        @Config('alias.test.SelfFallback', { prefix: 'AT_SELF', fallback: 'AT_SELF' })
        class SelfFallback {
          @Field('text') x = 'y';
        }
        return SelfFallback;
      }),
    ).toBe('leyyo.core.config.invalid-fallback');
  });
});

describe('[34.3] setup mistakes (last: they stay registered)', () => {
  it('[34.3.1] no alias names the key of a secret', () => {
    @Config('alias.test.Leak', { prefix: 'AT_LEAK' })
    class LeakConfig {
      @Field('text | undefined') @Alias('AT_SQL_PG_PASSWORD') copy: string | undefined;
    }
    expect(codeOf(() => config.load({ sources: [] }))).toBe('leyyo.core.config.alias-to-secret');
    expect(LeakConfig).toBeDefined();
  });

  it('[34.3.2] a secret has no aliases', () => {
    @Config('alias.test.SecretAlias', { prefix: 'AT_SECRET_ALIAS' })
    class SecretAliasConfig {
      @Field('text') @Secret() @Alias('AT_PGPASSWORD') password!: string;
    }
    expect(codeOf(() => config.load({ sources: [] }))).toBe('leyyo.core.config.secret-alias');
    expect(SecretAliasConfig).toBeDefined();
  });
});

describe('[34.4] references to sections', () => {
  it('[34.4.1] resolve an FQN, a class and an arrow before the load', () => {
    expect(config.classOf('alias.test.SqlPg')).toBe(SqlPgConfig);
    expect(config.classOf(SqlPgConfig)).toBe(SqlPgConfig);
    expect(config.classOf(() => SqlPgConfig)).toBe(SqlPgConfig);
    expect(config.classOf('alias.test.VectorPg')).toBe(VectorPgConfig);
  });

  it('[34.4.2] refuse what is no section', () => {
    expect(codeOf(() => config.classOf('alias.test.Nothing'))).toBe(
      'leyyo.core.config.unknown-ref',
    );
    class Plain {
      readonly isPlain = true;
    }
    expect(codeOf(() => config.classOf(() => Plain))).toBe('leyyo.core.config.unknown-ref');
  });
});

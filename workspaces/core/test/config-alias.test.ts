import { beforeEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  Alias,
  ClearEnv,
  Config,
  config,
  ConfigLoadError,
  Field,
  forkConfig,
  Host,
  Secret,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** A driver's config: required keys, asked for only when the driver reads it. */
@Config('alias.test.SqlPg', { prefix: 'AT_SQL_PG', onDemand: true })
class SqlPgConfig {
  @Field('leyyo.core.PlainText')
  @Host()
  @Alias('AT_PGHOST')
  host!: string;
  @Field('leyyo.core.Integer')
  @Alias('AT_PGPORT', 'AT_DB_PORT')
  port = 5432;
  @Field('leyyo.core.PlainText')
  @Secret()
  password!: string;
  @Field('leyyo.core.Integer')
  @Alias('AT_DB_TIMEOUT_MS')
  timeoutMs = 1000;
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
  @Field('leyyo.core.PlainText | undefined')
  @Alias('AT_SQL_PG_HOST')
  host: string | undefined;
  @Field('leyyo.core.Integer')
  @Alias('AT_DB_TIMEOUT_MS')
  timeoutMs = 2000;
  @Field('leyyo.core.PlainText | undefined')
  @Alias('AT_SEARCH_OLD_MIRROR')
  mirror: string | undefined;
  @Field('leyyo.core.PlainText | undefined')
  @ClearEnv()
  @Alias('AT_TEMP_TOKEN')
  token: string | undefined;
  @Field('leyyo.core.PlainText | undefined')
  @Alias('AT_TEMP_TOKEN')
  tokenCopy: string | undefined;
}

beforeEach(() => {
  config.$testReset();
});

describe('sections on demand', () => {
  test('[common-t305] load skips them, so their required keys are not needed', () => {
    testMatch.same(config.load({ sources: [testTool.source({}, 'env')] }), []);
    assert.equal(
      config.report().some((r) => r.section === 'alias.test.SqlPg'),
      false,
    );
  });

  test('[common-t306] the first read builds them, all problems at once', () => {
    config.load({
      sources: [testTool.source({ AT_SQL_PG_HOST: 'db.local', AT_SQL_PG_PASSWORD: 'p' }, 'env')],
    });
    testMatch.like(config.get(SqlPgConfig), { host: 'db.local', port: 5432 });
    assert.equal(config.report().find((r) => r.key === 'AT_SQL_PG_HOST')?.status, 'filled');
    config.$testReset();
    config.load({ sources: [testTool.source({}, 'env')] });
    let error: unknown;
    try {
      config.get(SqlPgConfig);
    } catch (e) {
      error = e;
    }
    assert.ok(error instanceof ConfigLoadError);
    const messages = error.items.map((i) => i.message);
    assert.equal(
      messages.some((m) => m.startsWith('AT_SQL_PG_HOST:')),
      true,
    );
    assert.equal(
      messages.some((m) => m.startsWith('AT_SQL_PG_PASSWORD:')),
      true,
    );
  });

  test('[common-t1924] a wrong value read through an alias names the alias, the key that was set', () => {
    config.load({
      sources: [
        testTool.source(
          { AT_SQL_PG_HOST: 'db.local', AT_SQL_PG_PASSWORD: 'p', AT_DB_PORT: 'abc' },
          'env',
        ),
      ],
    });
    let error: unknown;
    try {
      config.get(SqlPgConfig);
    } catch (e) {
      error = e;
    }
    assert.ok(error instanceof ConfigLoadError);
    const messages = error.items.map((i) => i.message);
    assert.ok(
      messages.some((m) => m.startsWith('AT_DB_PORT:')),
      messages.join('; '),
    );
    assert.ok(!messages.some((m) => m.startsWith('AT_SQL_PG_PORT:')), messages.join('; '));
  });

  test('[common-t307] clear their secrets when they are built', () => {
    const env = testTool.source({ AT_SQL_PG_HOST: 'db.local', AT_SQL_PG_PASSWORD: 'p' }, 'env');
    config.load({ sources: [env] });
    testMatch.same(env.cleared, []);
    assert.equal(config.get(SqlPgConfig).password, 'p');
    testMatch.same(env.cleared, ['AT_SQL_PG_PASSWORD']);
  });

  test('[common-t308] once read, the next load rebuilds them', () => {
    config.load({
      sources: [testTool.source({ AT_SQL_PG_HOST: 'a.local', AT_SQL_PG_PASSWORD: 'p' }, 'env')],
    });
    config.get(SqlPgConfig);
    config.load({
      sources: [testTool.source({ AT_SQL_PG_HOST: 'b.local', AT_SQL_PG_PASSWORD: 'p' }, 'env')],
    });
    assert.equal(config.get(SqlPgConfig).host, 'b.local');
    assert.throws(() => config.load({ sources: [testTool.source({}, 'env')] }), ConfigLoadError);
  });

  test('[common-t309] a fork stays on demand; nothing is read before the load', () => {
    assert.equal(
      testTool.codeOf(() => config.get(VectorPgConfig)),
      'leyyo.core.config.not-loaded',
    );
    config.load({ sources: [testTool.source({}, 'env')] });
    assert.equal(
      config.report().some((r) => r.section === 'alias.test.VectorPg'),
      false,
    );
  });
});

describe('aliases', () => {
  test('[common-t310] are read in order when the key itself is not set; the report names them', () => {
    config.load({
      sources: [
        testTool.source(
          { AT_PGHOST: 'pg.local', AT_DB_PORT: '6000', AT_SQL_PG_PASSWORD: 'p' },
          'env',
        ),
      ],
    });
    testMatch.like(config.get(SqlPgConfig), { host: 'pg.local', port: 6000 });
    const report = new Map(config.report().map((r) => [r.key, r]));
    testMatch.like(report.get('AT_SQL_PG_HOST'), {
      status: 'filled',
      source: 'env',
      alias: 'AT_PGHOST',
    });
    testMatch.like(report.get('AT_SQL_PG_PORT'), { alias: 'AT_DB_PORT' });
    config.$testReset();
    config.load({
      sources: [
        testTool.source(
          {
            AT_VECTOR_PG_HOST: 'v.local',
            AT_VECTOR_PG_PASSWORD: 'p',
            AT_PGPORT: '7000',
            AT_DB_PORT: '6000',
          },
          'env',
        ),
      ],
    });
    assert.equal(config.get(VectorPgConfig).port, 7000);
  });

  test('[common-t311] the key itself wins; a different alias value is a warning without values', () => {
    const warnings = config.load({
      sources: [testTool.source({ AT_SEARCH_TIMEOUT_MS: '3000', AT_DB_TIMEOUT_MS: '9000' }, 'env')],
    });
    assert.equal(config.get(SearchConfig).timeoutMs, 3000);
    testMatch.same(warnings, [
      'AT_SEARCH_TIMEOUT_MS and its alias AT_DB_TIMEOUT_MS differ; AT_SEARCH_TIMEOUT_MS is used',
    ]);
    testMatch.same(
      config.load({
        sources: [
          testTool.source({ AT_SEARCH_TIMEOUT_MS: '9000', AT_DB_TIMEOUT_MS: '9000' }, 'env'),
        ],
      }),
      [],
    );
  });

  test("[common-t312] may be another section's own key and be shared by several sections", () => {
    config.load({
      sources: [
        testTool.source(
          {
            AT_SQL_PG_HOST: 'db.local',
            AT_SQL_PG_PASSWORD: 'p',
            AT_VECTOR_PG_PASSWORD: 'p',
            AT_DB_TIMEOUT_MS: '4000',
          },
          'env',
        ),
      ],
    });
    testMatch.like(config.get(SearchConfig), { host: 'db.local', timeoutMs: 4000 });
    assert.equal(config.get(SqlPgConfig).timeoutMs, 4000);
    // The fork keeps the aliases, not the base's own keys.
    assert.throws(() => config.get(VectorPgConfig), ConfigLoadError);
  });

  test('[common-t313] are not followed further', () => {
    config.load({ sources: [testTool.source({ AT_PGHOST: 'pg.local' }, 'env')] });
    // SearchConfig.host has the alias AT_SQL_PG_HOST, whose own alias AT_PGHOST is not read.
    assert.equal(config.get(SearchConfig).host, undefined);
  });

  test('[common-t314] count as known keys, also when they look like a prefix', () => {
    testMatch.same(
      config.load({ sources: [testTool.source({ AT_SEARCH_OLD_MIRROR: 'x' }, 'env')] }),
      [],
    );
    assert.equal(config.get(SearchConfig).mirror, 'x');
  });

  test('[common-t315] a cleared alias keeps its value for the other fields that share it', () => {
    const env = testTool.source({ AT_TEMP_TOKEN: 't' }, 'env');
    config.load({ sources: [env] });
    testMatch.like(config.get(SearchConfig), { token: 't', tokenCopy: 't' });
    testMatch.same(env.cleared, ['AT_TEMP_TOKEN']);
    testMatch.like(
      config.report().find((r) => r.key === 'AT_SEARCH_TOKEN'),
      {
        status: 'removed',
        alias: 'AT_TEMP_TOKEN',
      },
    );
  });

  test('[common-t316] refuses names that are not environment keys', () => {
    assert.equal(
      testTool.codeOf(() => Alias()),
      'leyyo.core.config.empty-alias',
    );
    assert.equal(
      testTool.codeOf(() => Alias('a.b')),
      'leyyo.core.config.invalid-alias',
    );
    assert.equal(
      testTool.codeOf(() => Alias('9X')),
      'leyyo.core.config.invalid-alias',
    );
    assert.equal(
      testTool.codeOf(() => Alias('X', 'X')),
      'leyyo.core.config.repeated-alias',
    );
  });
  test('[common-t317] a fallback prefix comes after the aliases and never reaches a secret', () => {
    const values = {
      AT_SQL_PG_HOST: 'db.local',
      AT_SQL_PG_PORT: '6000',
      AT_SQL_PG_PASSWORD: 'p',
      AT_SEARCH_PG_PASSWORD: 's',
    };
    config.load({ sources: [testTool.source({ ...values }, 'env')] });
    testMatch.like(config.get(SearchPgConfig), {
      host: 'db.local',
      port: 6000,
      password: 's',
    });
    assert.equal(
      config.report().find((r) => r.key === 'AT_SEARCH_PG_HOST')?.alias,
      'AT_SQL_PG_HOST',
    );
    config.$testReset();
    config.load({ sources: [testTool.source({ ...values, AT_PGPORT: '7000' }, 'env')] });
    assert.equal(config.get(SearchPgConfig).port, 7000);
    config.$testReset();
    const withoutOwn = Object.fromEntries(
      Object.entries(values).filter(([key]) => key !== 'AT_SEARCH_PG_PASSWORD'),
    );
    config.load({ sources: [testTool.source(withoutOwn, 'env')] });
    assert.throws(() => config.get(SearchPgConfig), ConfigLoadError);
  });

  test('[common-t318] refuses a fallback that is not a prefix or is the own one', () => {
    assert.equal(
      testTool.codeOf(() => {
        @Config('alias.test.SelfFallback', { prefix: 'AT_SELF', fallback: 'AT_SELF' })
        class SelfFallback {
          @Field('leyyo.core.PlainText')
          x = 'y';
        }
        return SelfFallback;
      }),
      'leyyo.core.config.invalid-fallback',
    );
  });
});

describe('setup mistakes (last: they stay registered)', () => {
  test('[common-t319] no alias names the key of a secret', () => {
    @Config('alias.test.Leak', { prefix: 'AT_LEAK' })
    class LeakConfig {
      @Field('leyyo.core.PlainText | undefined')
      @Alias('AT_SQL_PG_PASSWORD')
      copy: string | undefined;
    }
    assert.equal(
      testTool.codeOf(() => config.load({ sources: [] })),
      'leyyo.core.config.alias-to-secret',
    );
    assert.notEqual(LeakConfig, undefined);
  });

  test('[common-t320] a secret has no aliases', () => {
    @Config('alias.test.SecretAlias', { prefix: 'AT_SECRET_ALIAS' })
    class SecretAliasConfig {
      @Field('leyyo.core.PlainText')
      @Secret()
      @Alias('AT_PGPASSWORD')
      password!: string;
    }
    assert.equal(
      testTool.codeOf(() => config.load({ sources: [] })),
      'leyyo.core.config.secret-alias',
    );
    assert.notEqual(SecretAliasConfig, undefined);
  });
});

describe('references to sections', () => {
  test('[common-t321] resolve an FQN, a class and an arrow before the load', () => {
    assert.equal(config.classOf('alias.test.SqlPg'), SqlPgConfig);
    assert.equal(config.classOf(SqlPgConfig), SqlPgConfig);
    assert.equal(
      config.classOf(() => SqlPgConfig),
      SqlPgConfig,
    );
    assert.equal(config.classOf('alias.test.VectorPg'), VectorPgConfig);
  });

  test('[common-t322] refuse what is no section', () => {
    assert.equal(
      testTool.codeOf(() => config.classOf('alias.test.Nothing')),
      'leyyo.core.config.unknown-ref',
    );
    class Plain {
      readonly isPlain = true;
    }
    assert.equal(
      testTool.codeOf(() => config.classOf(() => Plain)),
      'leyyo.core.config.unknown-ref',
    );
  });
});

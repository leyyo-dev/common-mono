import { afterEach, describe, onTestFinished, test } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { testMatch, testTool } from '@leyyo/core/testing';
import {
  Alias,
  compileHandler,
  config,
  Config,
  Container,
  defineEndpoint,
  defineHost,
  defineNamespace,
  DeveloperError,
  DeveloperWarning,
  developerWarnings,
  Field,
  Lifecycle,
  logger,
  packageAssets,
  Registry,
  registry,
  renderText,
  settings,
  Suppress,
  testResets,
  WarningSettings,
} from '@leyyo/core';

afterEach(async () => {
  await testResets.$testRun();
});

@Suppress('warning.test.wide', 'a facade that keeps the old API of the tests')
class QuietService {
  @Suppress('warning.test.member', 'only this method')
  run(): number {
    return 0;
  }
  other(): number {
    return 0;
  }
}

class QuieterService extends QuietService {}

@Config('warning.test.Db', { prefix: 'WTDB' })
@Suppress('leyyo.core.config.unmatched', 'the deployment sets WTDB_LEGACY for an old release')
class QuietDbConfig {
  @Field('leyyo.core.PlainText')
  host = 'localhost';
}

const hostDef = defineHost({ fqn: 'warning.test.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const callDef = defineEndpoint({ fqn: 'warning.test.Call', context: 'http' });
const Call = callDef.factory(() => callDef.decorate());
// What `@Public` of a security package is to the handler compiler: a decorator tagged
// `opens-security`.
const openDef = registry.define({
  fqn: 'warning.test.Open',
  targets: ['class', 'method'],
  tags: ['opens-security'],
});
const Open = openDef.factory(() => openDef.decorate());

@Host()
class OrderHost {
  @Call()
  list(): string {
    return 'orders';
  }

  @Call()
  @Open()
  ping(): string {
    return 'pong';
  }
}

@Host()
@Open()
class StatusHost {
  @Call()
  status(): string {
    return 'up';
  }
}

/** Compiles a handler, as a transport does at start. */
function compile(cls: typeof OrderHost | typeof StatusHost, member: string): void {
  compileHandler(cls, member, { container: new Container({ classes: [cls] }) });
}

/** The warnings and debug lines of developer warnings, captured at `debug`. */
function capture(): ReturnType<typeof logger.$testCapture> {
  config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
  return logger.$testCapture();
}

describe('developer warnings', () => {
  test('[common-t397] where is the line of the code that made it; a given where wins; never an Error', () => {
    const made = new DeveloperWarning('warning.test.wide', 'Wide', { size: 3 });
    assert.match(made.where ?? '', /test[\\/]developer-warning\.test\.ts:\d+$/);
    assert.equal(made.message, 'Wide');
    assert.equal(made.key, 'warning.test.wide');
    assert.ok(!(made instanceof Error));
    assert.equal(new DeveloperWarning('warning.test.wide').message, 'warning.test.wide');
    assert.equal(new DeveloperWarning('warning.test.wide', { where: 'a.ts:3' }).where, 'a.ts:3');
  });

  test('[common-t398] emit logs at warn once per key and place', () => {
    const lines = logger.$testCapture();
    const warning = new DeveloperWarning('warning.test.wide', 'Wide', { where: 'a.ts:3' });
    assert.equal(developerWarnings.emit(warning), true);
    assert.equal(developerWarnings.emit(warning), false);
    assert.equal(
      developerWarnings.emit(
        new DeveloperWarning('warning.test.wide', 'Wide', { where: 'b.ts:1' }),
      ),
      true,
    );
    assert.equal(lines.length, 2);
    assert.equal(lines[0]?.level, 'warn');
    assert.equal(lines[0].logger, 'leyyo.core.DeveloperWarning');
    testMatch.like(lines[0].error, {
      name: 'DeveloperWarning',
      code: 'warning.test.wide',
      group: 'developer',
      where: 'a.ts:3',
    });
    assert.equal(lines[0].error?.stack, undefined);
    assert.equal(lines[0].error?.params?.['where'], undefined);
  });

  test('[common-t399] the text log prints it as the block of a developer error', () => {
    const lines = logger.$testCapture();
    developerWarnings.warn('warning.test.block', 'Too wide', {
      hint: 'The rule in one sentence.',
      fix: 'Do this:\nfoo();',
    });
    const text = renderText(lines[0] ?? { level: 'info', time: new Date(), message: '' });
    assert.ok(text.includes('WARN '));
    assert.ok(text.includes('DeveloperWarning [warning.test.block, developer]: Too wide'));
    assert.match(text, /\n {4}where: (.*[\\/])?test[\\/]developer-warning\.test\.ts:\d+\n/);
    assert.ok(text.includes('\n    hint:  The rule in one sentence.\n'));
    assert.ok(text.includes('\n    fix:   Do this:\n           foo();'));
  });

  test('[common-t400] a key that is not dot case is a developer error', () => {
    for (const key of ['warning.test.too-wide', 'Warning.test', 'warning', 'warning..test']) {
      assert.throws(
        // eslint-disable-next-line leyyo/developer-warning-key -- the keys that must be refused
        () => new DeveloperWarning(key),
        testMatch.error({ name: 'DeveloperError', code: 'leyyo.core.warning.invalid-key' }),
      );
    }
    assert.equal(DeveloperWarning.isKey('leyyo.core.config.unmatched'), true);
    assert.equal(DeveloperWarning.isKey('leyyo.core.dto.no-type'), false);
  });

  test('[common-t401] the same key and place with another message is logged too', () => {
    const lines = logger.$testCapture();
    developerWarnings.warn('warning.test.many', 'First', { where: 'a.ts:1' });
    developerWarnings.warn('warning.test.many', 'Second', { where: 'a.ts:1' });
    assert.equal(lines.length, 2);
  });
});

describe('@Suppress', () => {
  test('[common-t402] a class suppression silences the warnings about the class and its members, at debug with the reason', () => {
    const lines = capture();
    const target = { cls: QuietService };
    assert.equal(developerWarnings.emit(new DeveloperWarning('warning.test.wide'), target), false);
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.wide', 'Member'), {
        cls: QuietService,
        member: 'other',
      }),
      false,
    );
    const quiet = lines.filter((l) => l.message === 'developer warning suppressed');
    assert.equal(lines.filter((l) => l.level === 'warn').length, 0);
    assert.equal(quiet.length, 2);
    testMatch.like(quiet[0], {
      level: 'debug',
      fields: {
        key: 'warning.test.wide',
        reason: 'a facade that keeps the old API of the tests',
        class: 'QuietService',
      },
    });
  });

  test('[common-t403] a method suppression silences only the warnings about that member', () => {
    const lines = capture();
    const run = { cls: QuietService, member: 'run' };
    assert.equal(developerWarnings.emit(new DeveloperWarning('warning.test.member'), run), false);
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.member'), {
        cls: QuietService,
        member: 'other',
      }),
      true,
    );
    assert.equal(lines.filter((l) => l.level === 'warn').length, 1);
  });

  test('[common-t404] another key, or a warning about nothing, is not silenced', () => {
    const lines = logger.$testCapture();
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.other'), { cls: QuietService }),
      true,
    );
    assert.equal(developerWarnings.emit(new DeveloperWarning('warning.test.wide')), true);
    assert.equal(lines.filter((l) => l.level === 'warn').length, 2);
  });

  test('[common-t405] a subclass inherits the suppression of its parent', () => {
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.wide'), { cls: QuieterService }),
      false,
    );
  });

  test('[common-t406] a key of a developer error and an empty reason fail at decoration', () => {
    assert.throws(
      () => {
        // eslint-disable-next-line leyyo/developer-warning-key -- the key that must be refused
        @Suppress('leyyo.core.dto.no-type', 'not a warning')
        class Wrong {}
        return Wrong;
      },
      testMatch.error({ code: 'leyyo.core.suppress.invalid-key' }),
    );
    assert.throws(
      () => {
        @Suppress('warning.test.wide', '  ')
        class Silent {}
        return Silent;
      },
      testMatch.error({ code: 'leyyo.core.suppress.no-reason' }),
    );
  });

  test('[common-t407] several keys on one target are allowed; the same key twice is not', () => {
    @Suppress('warning.test.one', 'first')
    @Suppress('warning.test.two', 'second')
    class Both {}
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.two'), { cls: Both }),
      false,
    );
    const error = testTool.errorOf(() => {
      @Suppress('warning.test.one', 'first')
      @Suppress('warning.test.one', 'again')
      class Twice {}
      return Twice;
    });
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.suppress.repeated');
  });
});

describe('warnings of the core', () => {
  test('[common-t408] config warnings carry their key and the section they are about', () => {
    config.load({ sources: [testTool.source({ WTDB_LEGACY: '1' }, 'env')] });
    testMatch.like(config.$leyyo.warnings(), [
      {
        key: 'leyyo.core.config.unmatched',
        message: 'WTDB_LEGACY (env) matches no config field',
        cls: QuietDbConfig,
      },
    ]);
    testMatch.same(config.warnings, ['WTDB_LEGACY (env) matches no config field']);
  });

  test('[common-t1850] a key of a driver the process does not load is no unmatched key; a typo still is', () => {
    @Config('warning.test.Queue', { prefix: 'WTQ' })
    class QueueConfig {
      @Field('boolean | undefined')
      eager: boolean | undefined;
      @Field('leyyo.core.Integer')
      retryLimit = 3;
    }
    @Config('warning.test.QueuePgboss', { prefix: 'WTQ_PGBOSS', onDemand: true })
    class QueuePgbossConfig {
      @Field('leyyo.core.PlainText')
      url = 'postgres://localhost';
    }
    const warnings = config.load({
      sources: [
        testTool.source(
          {
            WTQ_BULLMQ_URL: 'redis://other-service',
            WTQ_EAGR: 'true',
            WTQ_RETRY_LIMTI: '5',
            WTQ_PGBOSS_URLL: 'postgres://typo',
          },
          'env',
        ),
      ],
    });
    testMatch.same([...warnings].sort(), [
      'WTQ_EAGR (env) matches no config field',
      'WTQ_PGBOSS_URLL (env) matches no config field',
      'WTQ_RETRY_LIMTI (env) matches no config field',
    ]);
    assert.equal(config.get(QueueConfig).retryLimit, 3);
    assert.equal(config.get(QueuePgbossConfig).url, 'postgres://localhost');
  });

  test('[common-t409] at start, @Suppress on a config class silences its unmatched keys', async () => {
    const lines = logger.$testCapture();
    config.useSources(testTool.source({ WTDB_LEGACY: '1', LOG_LEVEL: 'debug' }, 'env'));
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(lines.filter((l) => l.error?.code === 'leyyo.core.config.unmatched').length, 0);
    testMatch.like(
      lines.find((l) => l.message === 'developer warning suppressed'),
      { fields: { key: 'leyyo.core.config.unmatched', class: 'QuietDbConfig' } },
    );
  });

  test('[common-t410] a warning suppressed on one class is logged at debug with the reason; others stay (site card warnings)', async () => {
    const FQN = defineNamespace('velo.orders');

    // leyyo-sample-start: common#8
    @Config(FQN.of('DbConfig'), { prefix: 'DB' })
    @Suppress('leyyo.core.config.unmatched', 'DB_LEGACY_URL is still set for the old release')
    class DbConfig {
      @Field('leyyo.core.PlainText')
      url = 'postgres://db.local/orders';
    }
    // leyyo-sample-end

    @Config(FQN.of('CacheConfig'), { prefix: 'CACHE' })
    class CacheConfig {
      @Field('leyyo.core.PlainText')
      host = 'cache.local';
    }
    const lines = logger.$testCapture();
    config.useSources(
      testTool.source(
        { DB_LEGACY_URL: 'postgres://old', CACHE_LEGACY_HOST: 'old', LOG_LEVEL: 'debug' },
        'env',
      ),
    );
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    testMatch.like(
      lines.find((l) => l.message === 'developer warning suppressed'),
      {
        level: 'debug',
        fields: {
          key: 'leyyo.core.config.unmatched',
          class: DbConfig.name,
          reason: 'DB_LEGACY_URL is still set for the old release',
          by: 'decorator',
        },
      },
    );
    testMatch.same(
      lines
        .filter((l) => l.error?.code === 'leyyo.core.config.unmatched')
        .map((l) => [l.level, l.error?.message]),
      [['warn', 'CACHE_LEGACY_HOST (env) matches no config field']],
    );
    assert.equal(config.get(CacheConfig).host, 'cache.local');
  });

  test('[common-t1556] at start, a differing alias is logged under the key its maker wrote, with its hint and fix', async () => {
    @Config('warning.test.Alias', { prefix: 'WTAL' })
    class AliasConfig {
      @Field('leyyo.core.Integer')
      @Alias('WTAL_OLD_PORT')
      port = 1;
    }
    const lines = logger.$testCapture();
    config.useSources(testTool.source({ WTAL_PORT: '2', WTAL_OLD_PORT: '3' }, 'env'));
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    const warned = lines.filter((l) => l.error?.code === 'leyyo.core.config.alias.differs');
    testMatch.same(
      warned.map((l) => [l.level, l.error?.message]),
      [['warn', 'WTAL_PORT and its alias WTAL_OLD_PORT differ; WTAL_PORT is used']],
    );
    assert.match(String(warned[0]?.error?.params?.['hint']), /alias is likely left over/);
    assert.match(String(warned[0]?.error?.params?.['fix']), /Remove WTAL_OLD_PORT/);
    assert.equal(config.get(AliasConfig).port, 2);
  });

  test('[common-t1557] a key given in code that no field reads keeps its literal key, hint and fix', () => {
    config.preset({ WTDB_HOTS: 'db.local' });
    config.load({ sources: [] });
    const [warning] = config.$leyyo.warnings();
    testMatch.like(warning, {
      key: 'leyyo.core.config.unmatched',
      message: 'WTDB_HOTS (preset) matches no config field',
      cls: QuietDbConfig,
    });
    assert.match(String(warning?.params.hint), /preset or a fixed value/);
    assert.match(String(warning?.params.fix), /remove it from the presets/);
  });
});

/** Values of `WarningSettings` for `settings.load`. */
function suppressing(suppress: Record<string, unknown>): Record<string, Record<string, unknown>> {
  return { 'leyyo.core.WarningSettings': { suppress } };
}

/** Uses a temporary application assets folder with `assets/settings/default.json`. */
function useSettingsFile(value: unknown): void {
  const root = mkdtempSync(join(tmpdir(), 'leyyo-warnings-'));
  mkdirSync(join(root, 'settings'), { recursive: true });
  writeFileSync(join(root, 'settings', 'default.json'), JSON.stringify(value));
  packageAssets.useAppDir(root);
  onTestFinished(() => {
    packageAssets.$testReset();
    rmSync(root, { recursive: true, force: true });
  });
}

describe('warnings silenced by the settings', () => {
  test('[common-t411] security.none listed in WarningSettings is logged at debug with its reason', async () => {
    const lines = logger.$testCapture();
    config.useSources(testTool.source({ LOG_LEVEL: 'debug' }, 'env'));
    settings.load({
      values: suppressing({ 'leyyo.core.security.none': 'an internal tool without users' }),
    });
    compile(OrderHost, 'list');
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(lines.filter((l) => l.error?.code === 'leyyo.core.security.none').length, 0);
    testMatch.like(
      lines.find((l) => l.message === 'developer warning suppressed'),
      {
        level: 'debug',
        fields: {
          key: 'leyyo.core.security.none',
          reason: 'an internal tool without users',
          by: 'settings',
        },
      },
    );
  });

  test('[common-t412] a key that is not a warning key or an empty reason fails the settings', () => {
    for (const suppress of [
      { 'leyyo.core.dto.no-type': 'a kebab key of a developer error' },
      { 'Leyyo.Core': 'not dot case' },
      { 'leyyo.core.security.none': '' },
      { 'leyyo.core.security.none': '   ' },
    ]) {
      assert.throws(
        () => settings.load({ values: suppressing(suppress) }),
        testMatch.error({ name: 'ConfigLoadError', group: 'developer' }),
      );
    }
    testMatch.same(settings.get(WarningSettings).suppress, {});
  });

  test('[common-t413] a warning about a class is silenced for every class; @Suppress is narrower', () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
    settings.load({ values: suppressing({ 'warning.test.global': 'checked by the team' }) });
    class First {
      run(): number {
        return 1;
      }
    }
    class Second extends First {}
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.global'), { cls: First }),
      false,
    );
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.global'), { cls: Second }),
      false,
    );
    // A decorator's reason wins over the list.
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.global'), { cls: QuietService }),
      false,
    );
    testMatch.like(
      lines.map((l) => l.fields),
      [
        { class: 'First', by: 'settings', reason: 'checked by the team' },
        { class: 'Second', by: 'settings' },
        { class: 'QuietService', by: 'settings' },
      ],
    );
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.wide'), { cls: QuietService }),
      false,
    );
    testMatch.like(lines.at(-1)?.fields, { class: 'QuietService', by: 'decorator' });
  });

  test('[common-t414] a change of the settings while running applies to the next warning', () => {
    settings.load();
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.live', 'before the change')),
      true,
    );
    settings.$leyyo
      .useChanges()
      .stage('server', suppressing({ 'warning.test.live': 'switched off by the settings server' }))
      .commit();
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.live', 'after the change')),
      false,
    );
  });

  test('[common-t415] settings.unmatched can be silenced by the same file at start', async () => {
    useSettingsFile({
      'warning.test.NoSuchSettings': { size: 1 },
      ...suppressing({ 'leyyo.core.settings.unmatched': 'kept for the next release' }),
    });
    const lines = logger.$testCapture();
    config.useSources(testTool.source({ LOG_LEVEL: 'debug' }, 'env'));
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(lines.filter((l) => l.error?.code === 'leyyo.core.settings.unmatched').length, 0);
    testMatch.like(
      lines.find(
        (l) =>
          l.message === 'developer warning suppressed' &&
          l.fields?.['key'] === 'leyyo.core.settings.unmatched',
      ),
      { fields: { reason: 'kept for the next release', by: 'settings' } },
    );
  });

  test('[common-t416] before the settings are loaded the list is not read', () => {
    assert.equal(settings.isLoaded, false);
    assert.equal(developerWarnings.emit(new DeveloperWarning('warning.test.early')), true);
    assert.equal(settings.isLoaded, false);
  });
});

describe('the warning about a missing security layer', () => {
  /** Starts and stops a lifecycle; the lines of `leyyo.core.security.none` it logged. */
  async function startAndStop(lines: ReturnType<typeof logger.$testCapture>) {
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    return lines.filter((l) => l.error?.code === 'leyyo.core.security.none');
  }

  test('[common-t1311] an application without handlers, or with only open ones, starts without it', async () => {
    const lines = logger.$testCapture();
    assert.equal((await startAndStop(lines)).length, 0);
    compile(OrderHost, 'ping');
    compile(StatusHost, 'status');
    assert.equal((await startAndStop(lines)).length, 0);
  });

  test('[common-t1312] the start warns about the first handler that is not open, by name', async () => {
    const lines = logger.$testCapture();
    compile(OrderHost, 'ping');
    compile(OrderHost, 'list');
    const warned = await startAndStop(lines);
    assert.equal(warned.length, 1);
    testMatch.like(warned[0]?.error, {
      message: 'no security layer, yet OrderHost.list is not @Public',
      params: { handler: 'OrderHost.list' },
    });
    assert.match(String(warned[0]?.error?.params?.['fix']), /@Public\(\)/);
  });

  test('[common-t1313] a handler that is not open, compiled while running, warns then', async () => {
    const lines = logger.$testCapture();
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    onTestFinished(async () => {
      await lifecycle.stop();
    });
    const warned = () => lines.filter((l) => l.error?.code === 'leyyo.core.security.none');
    assert.equal(warned().length, 0);
    compile(OrderHost, 'list');
    assert.equal(warned().length, 1);
    testMatch.like(warned()[0]?.error, { params: { handler: 'OrderHost.list' } });
  });
});

describe('developer warnings of the start and the config', () => {
  test('[common-t1317] a settings FQN that matches no class is named in the message and the params', async () => {
    useSettingsFile({ 'warning.test.NoSuchSettings': { size: 1 } });
    const lines = logger.$testCapture();
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    const line = lines.find((l) => l.error?.code === 'leyyo.core.settings.unmatched');
    testMatch.like(line?.error, {
      message: 'settings warning.test.NoSuchSettings matches no @Settings class',
      params: { fqn: 'warning.test.NoSuchSettings' },
    });
    assert.match(String(line?.error?.params?.['fix']), /warning\.test\.NoSuchSettings/);
    testMatch.same(settings.unmatched, ['warning.test.NoSuchSettings']);
    testMatch.same(settings.warnings, [
      'settings warning.test.NoSuchSettings matches no @Settings class',
    ]);
  });

  test('[common-t1319] a config warning carries the hint and the fix of its own key', () => {
    config.load({ sources: [testTool.source({ WTDB_HOTS: 'typo' }, 'env')] });
    const [warning] = config.$leyyo.warnings();
    assert.equal(warning?.key, 'leyyo.core.config.unmatched');
    assert.match(warning.params.fix, /WTDB_HOTS/);
    assert.match(warning.params.hint, /typo/);
  });
});

describe('the warning keys of the core', () => {
  test('[common-t1854] every key the core warns with passes the check of a warning key', () => {
    const src = new URL('../src/', import.meta.url);
    const keys = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) => [
        ...readFileSync(new URL(f, src), 'utf8').matchAll(/developerWarnings\.warn\(\s*'([^']+)'/g),
      ])
      .map((m) => m[1] ?? '');
    assert.ok(keys.length > 10, String(keys.length));
    for (const key of keys) {
      assert.doesNotThrow(() => {
        DeveloperWarning.check(key);
      }, key);
    }
  });
});

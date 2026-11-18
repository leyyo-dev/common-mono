import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch, testTool } from '@leyyo/core/testing';
import {
  config,
  Config,
  Container,
  DeveloperError,
  DeveloperWarning,
  developerWarnings,
  Field,
  Lifecycle,
  logger,
  Registry,
  renderText,
  Suppress,
  testResets,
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
  @Field('leyyo.core.PlainText') host = 'localhost';
}

/** The warnings and debug lines of developer warnings, captured at `debug`. */
function capture(): ReturnType<typeof logger.$testCapture> {
  config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
  return logger.$testCapture();
}

describe('[45.1] developer warnings', () => {
  test('[45.1.1] where is the line of the code that made it; a given where wins; never an Error', () => {
    const made = new DeveloperWarning('warning.test.wide', 'Wide', { size: 3 });
    assert.match(made.where ?? '', /test[\\/]developer-warning\.test\.ts:\d+$/);
    assert.equal(made.message, 'Wide');
    assert.equal(made.key, 'warning.test.wide');
    assert.ok(!(made instanceof Error));
    assert.equal(new DeveloperWarning('warning.test.wide').message, 'warning.test.wide');
    assert.equal(new DeveloperWarning('warning.test.wide', { where: 'a.ts:3' }).where, 'a.ts:3');
  });

  test('[45.1.2] emit logs at warn once per key and place', () => {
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

  test('[45.1.3] the text log prints it as the block of a developer error', () => {
    const lines = logger.$testCapture();
    developerWarnings.warn('warning.test.block', 'Too wide', {
      hint: 'The rule in one sentence.',
      fix: 'Do this:\nfoo();',
    });
    const text = renderText(lines[0] ?? { level: 'info', time: new Date(), message: '' });
    assert.ok(text.includes('WARN '));
    assert.ok(text.includes('DeveloperWarning [warning.test.block, developer]: Too wide'));
    assert.match(text, /\n {4}where: (.*[\\/])?test[\\/]developer-warning\.test\.ts:\d+\n/);
    assert.ok(text.includes('\n    why:   The rule in one sentence.\n'));
    assert.ok(text.includes('\n    fix:   Do this:\n           foo();'));
  });

  test('[45.1.4] a key that is not dot case is a developer error', () => {
    for (const key of ['warning.test.too-wide', 'Warning.test', 'warning', 'warning..test']) {
      assert.throws(
        () => new DeveloperWarning(key),
        testMatch.error({ name: 'DeveloperError', code: 'leyyo.core.warning.invalid-key' }),
      );
    }
    assert.equal(DeveloperWarning.isKey('leyyo.core.config.unmatched'), true);
    assert.equal(DeveloperWarning.isKey('leyyo.core.dto.no-type'), false);
  });

  test('[45.1.5] the same key and place with another message is logged too', () => {
    const lines = logger.$testCapture();
    developerWarnings.warn('warning.test.many', 'First', { where: 'a.ts:1' });
    developerWarnings.warn('warning.test.many', 'Second', { where: 'a.ts:1' });
    assert.equal(lines.length, 2);
  });
});

describe('[45.3] @Suppress', () => {
  test('[45.3.1] a class suppression silences the warnings about the class and its members, at debug with the reason', () => {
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

  test('[45.3.2] a method suppression silences only the warnings about that member', () => {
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

  test('[45.3.3] another key, or a warning about nothing, is not silenced', () => {
    const lines = logger.$testCapture();
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.other'), { cls: QuietService }),
      true,
    );
    assert.equal(developerWarnings.emit(new DeveloperWarning('warning.test.wide')), true);
    assert.equal(lines.filter((l) => l.level === 'warn').length, 2);
  });

  test('[45.3.4] a subclass inherits the suppression of its parent', () => {
    assert.equal(
      developerWarnings.emit(new DeveloperWarning('warning.test.wide'), { cls: QuieterService }),
      false,
    );
  });

  test('[45.3.5] a key of a developer error and an empty reason fail at decoration', () => {
    assert.throws(
      () => {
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

  test('[45.3.6] several keys on one target are allowed; the same key twice is not', () => {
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

describe('[45.4] warnings of the core', () => {
  test('[45.4.1] config warnings carry their key and the section they are about', () => {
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

  test('[45.4.2] at start, @Suppress on a config class silences its unmatched keys', async () => {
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
});

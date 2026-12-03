import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  Alias,
  cast,
  Config,
  config,
  Deprecated,
  deprecations,
  defineEnum,
  defineLiteral,
  Dto,
  Field,
  logger,
  parseInput,
  testResets,
  type LogRecord,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

// leyyo-define:literal
const ITEMS = ['active', 'on-hold', 'legacy-hold'] as const;
/** A status with a value going away. */
type HoldStatus = (typeof ITEMS)[number];
const HoldStatusItems: readonly [HoldStatus, ...HoldStatus[]] = ITEMS;

defineLiteral(HoldStatusItems, 'deprecated.input.HoldStatus', {
  alt: { held: 'legacy-hold' },
  deprecated: { 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } },
});

enum Channel {
  Mail = 'mail',
  Fax = 'fax',
}
defineEnum(Channel, 'deprecated.input.Channel', {
  deprecated: { fax: { since: '2.1', removeIn: '3.0' } },
});

@Dto()
class HoldInput {
  @Field('deprecated.input.HoldStatus')
  status!: HoldStatus;
  @Field('deprecated.input.Channel | undefined')
  channel: Channel | undefined;
}

@Config('deprecated.input.MailConfig', { prefix: 'DI_MAIL' })
class MailConfig {
  @Field('leyyo.core.PlainText | undefined')
  host: string | undefined;

  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'host' })
  @Field('leyyo.core.PlainText | undefined')
  server: string | undefined;

  @Field('leyyo.core.Integer')
  @Alias('DI_MAIL_TIMEOUT', { deprecated: { since: '2.5', removeIn: '3.0' } })
  timeoutMs = 1000;

  @Field('deprecated.input.HoldStatus')
  status: HoldStatus = 'active';
}

afterEach(async () => {
  await testResets.$testRun();
});

/** Whether a line is a deprecation warning. */
const isDeprecation = (l: LogRecord): boolean =>
  l.level === 'warn' && l.error?.params?.['since'] !== undefined;

/** Every deprecation warning logged, once `count` of them are written and no more follow. */
async function warningsOf(lines: LogRecord[], count: number): Promise<LogRecord[]> {
  await testTool.until(() => lines.filter(isDeprecation).length >= count || undefined);
  await testTool.settle(10);
  return lines.filter(isDeprecation);
}

describe('deprecated literal values and config keys', () => {
  test('[common-t1562] a deprecated value of a literal or an enum that an input carries is taken with one warning per value; an output does not warn; deprecations lists it as <FQN>#<value>', async () => {
    const lines = logger.$testCapture();
    testMatch.same(parseInput({ status: 'legacy-hold' }, HoldInput), {
      status: 'legacy-hold',
      channel: undefined,
    });
    // The alternative spelling reaches the same value, warned about once.
    testMatch.like(parseInput({ status: 'held', channel: 'fax' }, HoldInput), {
      status: 'legacy-hold',
      channel: 'fax',
    });
    parseInput({ status: 'active', channel: 'mail' }, HoldInput);
    cast('on-hold', 'deprecated.input.HoldStatus', { side: 'output' });
    const warnings = await warningsOf(lines, 2);
    testMatch.same(warnings.map((w) => w.error?.message).sort(), [
      'The value fax of deprecated.input.Channel is deprecated since 2.1 and removed in 3.0',
      'The value legacy-hold of deprecated.input.HoldStatus is deprecated since 2.4 and removed in 3.0; use on-hold',
    ]);
    testMatch.like(
      warnings.find((w) => w.error?.params?.['name'] === 'deprecated.input.HoldStatus#legacy-hold')
        ?.error,
      { name: 'DeveloperWarning', params: { removeIn: '3.0', use: 'on-hold' } },
    );
    testMatch.same(
      deprecations
        .list()
        .filter((d) => d.kind === 'literal-value' && d.fqn.startsWith('deprecated.input.'))
        .map((d) => [d.fqn, d.since, d.removeIn, d.use])
        .sort(),
      [
        ['deprecated.input.Channel#fax', '2.1', '3.0', undefined],
        ['deprecated.input.HoldStatus#legacy-hold', '2.4', '3.0', 'on-hold'],
      ],
    );
  });

  test('[common-t1563] refuses a deprecated value that is not a value of the literal, and deprecation options of a literal or an alias that @Deprecated refuses', () => {
    assert.equal(
      testTool.codeOf(() => {
        defineLiteral(['a', 'b'], 'deprecated.input.Typo', {
          deprecated: { c: { since: '2.0', removeIn: '3.0' } } as never,
        });
      }),
      'leyyo.core.deprecated.unknown-value',
    );
    assert.equal(
      testTool.codeOf(() => {
        defineLiteral(['a', 'b'], 'deprecated.input.Version', {
          deprecated: { a: { since: 'v2', removeIn: '3.0' } },
        });
      }),
      'leyyo.core.deprecated.invalid-version',
    );
    assert.equal(
      testTool.codeOf(() => {
        defineEnum({ A: 'a' }, 'deprecated.input.Removal', {
          deprecated: { a: { since: '3.0', removeIn: '2.0' } },
        });
      }),
      'leyyo.core.deprecated.removal-not-after',
    );
    assert.equal(
      testTool.codeOf(() => {
        class A {
          @Alias('OLD_KEY', { deprecated: { since: '2.0', removeIn: '3.0', sunset: 'soon' } })
          key = 1;
        }
        return A;
      }),
      'leyyo.core.deprecated.invalid-date',
    );
  });

  test('[common-t1564] a key set for a @Deprecated config field warns once at the load, naming the key; an unset one does not; a deprecated value in the config warns too', async () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ DI_MAIL_HOST: 'a' }, 'env')] });
    await testTool.settle(10);
    assert.equal(lines.some(isDeprecation), false);

    config.$testReset();
    config.load({
      sources: [testTool.source({ DI_MAIL_SERVER: 'b', DI_MAIL_STATUS: 'legacy-hold' }, 'env')],
    });
    testMatch.like(config.get(MailConfig), { server: 'b', status: 'legacy-hold' });
    config.$testReset();
    config.load({ sources: [testTool.source({ DI_MAIL_SERVER: 'c' }, 'env')] });
    const warnings = await warningsOf(lines, 2);
    testMatch.same(warnings.map((w) => w.error?.message).sort(), [
      'The config key DI_MAIL_SERVER sets deprecated.input.MailConfig.server, which is deprecated since 2.4 and removed in 3.0; use host',
      'The value legacy-hold of deprecated.input.HoldStatus is deprecated since 2.4 and removed in 3.0; use on-hold',
    ]);
    testMatch.like(
      warnings.find((w) => w.error?.params?.['key'] === 'DI_MAIL_SERVER')?.error?.params,
      { name: 'deprecated.input.MailConfig.server', use: 'host' },
    );
  });

  test('[common-t1565] an old key kept by @Alias(old, { deprecated }) warns once when it is the one read, naming the new key; the new key does not warn; deprecations lists it', async () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ DI_MAIL_TIMEOUT_MS: '5' }, 'env')] });
    assert.equal(config.get(MailConfig).timeoutMs, 5);
    await testTool.settle(10);
    assert.equal(lines.some(isDeprecation), false);

    config.$testReset();
    config.load({ sources: [testTool.source({ DI_MAIL_TIMEOUT: '7' }, 'env')] });
    assert.equal(config.get(MailConfig).timeoutMs, 7);
    config.$testReset();
    config.load({ sources: [testTool.source({ DI_MAIL_TIMEOUT: '8' }, 'env')] });
    const warnings = await warningsOf(lines, 1);
    testMatch.same(
      warnings.map((w) => w.error?.message),
      [
        'The config key DI_MAIL_TIMEOUT is deprecated since 2.5 and removed in 3.0; use DI_MAIL_TIMEOUT_MS',
      ],
    );
    testMatch.like(warnings[0]?.error?.params, {
      name: 'deprecated.input.MailConfig.timeoutMs#DI_MAIL_TIMEOUT',
      key: 'DI_MAIL_TIMEOUT',
      use: 'DI_MAIL_TIMEOUT_MS',
    });
    testMatch.like(
      deprecations.list().find((d) => d.kind === 'config-alias' && d.fqn.startsWith('deprecated.')),
      {
        fqn: 'deprecated.input.MailConfig.timeoutMs#DI_MAIL_TIMEOUT',
        since: '2.5',
        removeIn: '3.0',
      },
    );
  });
});

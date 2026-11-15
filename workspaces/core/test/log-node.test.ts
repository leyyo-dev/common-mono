import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  asl,
  defineAslRules,
  knownPii,
  logger,
  LogSchemaProvider,
  LogSchemaSetup,
  provider,
  $leyyoUncaughtHandler,
  type LogRecord,
  type LogSchemaOptions,
} from '@leyyo/core';

/** Targets of the context mapping of `NamedSchemaProvider`. */
interface NamedTarget {
  value(name: string, value: unknown): void;
}

/** A schema of these tests that maps context values by name. */
class NamedSchemaProvider extends LogSchemaProvider<NamedTarget> {
  static create(): LogSchemaSetup<NamedSchemaProvider, NamedTarget> {
    return new LogSchemaSetup(undefined, (o, n) => new NamedSchemaProvider(n, o.schema));
  }

  protected constructor(name: string | undefined, options?: LogSchemaOptions<NamedTarget>) {
    super('named', name, options);
  }

  toObject(record: LogRecord): Record<string, unknown> {
    return { message: record.message, values: record.mapped };
  }

  protected createTarget(out: Record<string, unknown>): NamedTarget {
    return {
      value: (name, value) => {
        out[name] = value;
      },
    };
  }
}

const profile = defineAslRules<{ email: string; tenant: string }>('node.test.Profile', {
  email: { type: 'text', pii: true },
  tenant: 'text',
});

afterEach(() => {
  logger.$testReset();
  knownPii.$testReset();
});

describe('[22.1] logging on Node', () => {
  test('[22.1.1] importing leyyo/core attaches no writer', () => {
    // Before any reset: the state the import left; lines go to the console.
    assert.equal(provider.report()['log-writer'], undefined);
    assert.equal(logger.writer, undefined);
  });

  test('[22.1.3] personal data of the context is masked by the schema and learned for bare values', () => {
    logger.$testReset();
    knownPii.$testReset();
    const lines = logger.$testCapture();
    assert.equal(asl.isPii(profile.tokens.email), true);
    assert.equal(asl.isPii(profile.tokens.tenant), false);
    NamedSchemaProvider.create()
      .schema({
        context: (read, to) => {
          to.value('email', read(profile.tokens.email));
          to.value('tenant', read(profile.tokens.tenant));
        },
      })
      .attach();
    asl.run('http', () => {
      profile.set('email', 'ada@example.com');
      profile.set('tenant', 't1');
      logger.info('signed in', { contact: 'ada@example.com' });
    });
    testMatch.same(lines[0]?.mapped, { email: '[Redacted]', tenant: 't1' });
    testMatch.same(lines[0]?.fields, { contact: '[Redacted]' });
  });

  test('[22.1.4] an uncaught error is written as fatal, the writer flushed, then the process ends', async () => {
    logger.$testReset();
    const lines = logger.$testCapture();
    const codes: number[] = [];
    const handle = $leyyoUncaughtHandler({ exitCode: 3, exit: (code) => codes.push(code) });
    await handle('rejection', new Error('lost promise'));
    testMatch.like(lines[0], {
      level: 'fatal',
      logger: 'leyyo.core.Process',
      message: 'unhandled rejection',
      error: { message: 'lost promise' },
    });
    testMatch.same(codes, [3]);
  });
});

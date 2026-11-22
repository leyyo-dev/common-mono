import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  asl,
  defineAslRules,
  knownPii,
  LogDropReport,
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
  email: { type: 'leyyo.core.PlainText', pii: true },
  tenant: 'leyyo.core.PlainText',
});

afterEach(() => {
  logger.$testReset();
  knownPii.$testReset();
});

describe('logging on Node', () => {
  test('[common-t830] importing leyyo/core attaches no writer', () => {
    // Before any reset: the state the import left; lines go to the console.
    assert.equal(provider.report()['log-writer'], undefined);
    assert.equal(logger.writer, undefined);
  });

  test('[common-t831] personal data of the context is masked by the schema and learned for bare values', () => {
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

  test('[common-t832] an uncaught error is written as fatal, the writer flushed, then the process ends', async () => {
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

  test('[common-t833] a flush that throws still ends the process, and the handler never rejects', async () => {
    logger.$testReset();
    logger.$testCapture();
    const flush = vi.spyOn(logger, 'flush').mockImplementation(() => {
      throw new Error('writer broken');
    });
    onTestFinished(() => {
      flush.mockRestore();
    });
    const codes: number[] = [];
    const handle = $leyyoUncaughtHandler({ exit: (code) => codes.push(code) });
    await handle('exception', new Error('boom'));
    testMatch.same(codes, [1]);
  });
});

describe('drops of a writer', () => {
  test('[common-t834] the first drop is reported on stderr at once, later ones a minute later, and all are counted', () => {
    vi.useFakeTimers();
    const written: string[] = [];
    const write = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    try {
      const report = new LogDropReport('test-writer', false);
      report.add(2, 20, 1000);
      report.add(1, 10, 1000);
      testMatch.same(report.counts, { lines: 3, bytes: 30 });
      assert.equal(written.length, 1);
      assert.match(written[0] ?? '', /\[test-writer\] log stream too slow.*2 lines \(20 bytes\)/);
      vi.advanceTimersByTime(60_000);
      assert.equal(written.length, 2);
      assert.match(written[1] ?? '', /1 lines \(10 bytes\) dropped since the last report, 3 lines/);
      const silent = new LogDropReport('stderr-writer', true);
      silent.add(1, 1, 10);
      assert.equal(written.length, 2);
    } finally {
      write.mockRestore();
      vi.useRealTimers();
    }
  });
});

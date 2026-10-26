import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { knownPii, LeyyoSchemaProvider, logger, provider } from '@leyyo/core';
import { asl, defineAslRules, StdoutWriterProvider, uncaughtHandler } from '@leyyo/node';

/** A stream that keeps what is written to it. */
function collector(): { stream: Writable; chunks: string[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  return { stream, chunks };
}

const profile = defineAslRules<{ email: string; tenant: string }>('node.test.Profile', {
  email: { type: 'text', pii: true },
  tenant: 'text',
});

describe('[3.1] logging on Node', () => {
  it('[3.1.1] importing leyyo/node writes to stdout and shortens the working directory', () => {
    // Before any reset: the state the import left.
    expect(provider.report()['log-writer']).toBe('stdout');
    expect(logger.writer).toBeInstanceOf(StdoutWriterProvider);
    expect(logger.stackLegend()).toContain(`~=${process.cwd()}/`);
    logger.$testReset();
  });

  it('[3.1.2] the stdout writer buffers lines and writes them together', async () => {
    const { stream, chunks } = collector();
    logger.$testReset();
    logger.setFormat('json');
    StdoutWriterProvider.create().stdout({ stream }).attach();
    logger.info('first', { n: 1 });
    logger.info('second', { n: 2 });
    expect(chunks).toHaveLength(0);
    await logger.flush();
    expect(chunks).toHaveLength(1);
    const lines = (chunks[0] ?? '')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as unknown);
    expect(lines).toMatchObject([
      { message: 'first', fields: { n: 1 } },
      { message: 'second', fields: { n: 2 } },
    ]);
    logger.$testReset();
  });

  it('[3.1.3] personal data of the context is masked by the schema and learned for bare values', () => {
    logger.$testReset();
    knownPii.$testReset();
    const lines = logger.$testCapture();
    expect(asl.isPii(profile.tokens.email)).toBe(true);
    expect(asl.isPii(profile.tokens.tenant)).toBe(false);
    LeyyoSchemaProvider.create()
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
    expect(lines[0]?.mapped).toEqual({ email: '[Redacted]', tenant: 't1' });
    expect(lines[0]?.fields).toEqual({ contact: '[Redacted]' });
    knownPii.$testReset();
    logger.$testReset();
  });

  it('[3.1.4] an uncaught error is written as fatal, the writer flushed, then the process ends', async () => {
    logger.$testReset();
    const lines = logger.$testCapture();
    const codes: number[] = [];
    const handle = uncaughtHandler({ exitCode: 3, exit: (code) => codes.push(code) });
    await handle('rejection', new Error('lost promise'));
    expect(lines[0]).toMatchObject({
      level: 'fatal',
      logger: 'leyyo.node.Process',
      message: 'unhandled rejection',
      error: { message: 'lost promise' },
    });
    expect(codes).toEqual([3]);
    logger.$testReset();
  });
});

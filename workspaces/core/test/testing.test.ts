import { config, DeveloperError, Field, Config, Injectable, OnBootstrap } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

afterEach(() => {
  config.$testReset();
});

describe('[48.1] config sources', () => {
  it('[48.1.1] an empty source gives no keys and is named test', () => {
    const source = testTool.source();
    expect(source.name).toBe('test');
    expect([...source.keys()]).toEqual([]);
    expect(source.get('ANY')).toBeUndefined();
  });

  it('[48.1.2] a source reads its values live and clears them from the given values', () => {
    @Config('testing.test.Db', { prefix: 'TT_DB' })
    class DbConfig {
      @Field('integer') port = 1;
    }
    const values: Record<string, unknown> = { TT_DB_PORT: '7000', OTHER: 'x' };
    const source = testTool.source(values, 'env');
    expect(source.name).toBe('env');
    config.load({ sources: [source] });
    expect(config.get(DbConfig).port).toBe(7000);
    source.clear?.(['OTHER']);
    expect(source.cleared).toEqual(['OTHER']);
    expect(source.get('OTHER')).toBeUndefined();
    expect(values).toEqual({ TT_DB_PORT: '7000' });
    values['TT_DB_PORT'] = '7001';
    config.load({ sources: [source] });
    expect(config.get(DbConfig).port).toBe(7001);
    expect(source.get('toString')).toBeUndefined();
  });
});

describe('[48.2] what a call throws', () => {
  it('[48.2.1] errorOf gives the thrown value, undefined when the call returns', () => {
    const error = new DeveloperError('testing-test.wrong');
    expect(
      testTool.errorOf(() => {
        throw error;
      }),
    ).toBe(error);
    expect(testTool.errorOf(() => 1)).toBeUndefined();
  });

  it('[48.2.2] rejectionOf takes a promise or a call, sync throws included', async () => {
    const error = new DeveloperError('testing-test.wrong');
    expect(await testTool.rejectionOf(Promise.reject(error))).toBe(error);
    expect(
      await testTool.rejectionOf(() => {
        throw error;
      }),
    ).toBe(error);
    expect(await testTool.rejectionOf(() => Promise.resolve(1))).toBeUndefined();
  });

  it('[48.2.3] codeOf gives the key of a developer error and names any other error', async () => {
    expect(
      testTool.codeOf(() => {
        throw new DeveloperError('testing-test.wrong');
      }),
    ).toBe('testing-test.wrong');
    expect(testTool.codeOf(() => undefined)).toBeUndefined();
    expect(
      testTool.codeOf(() => {
        throw new TypeError('bad');
      }),
    ).toBe('not-developer-error: TypeError: bad');
    expect(
      await testTool.rejectionCodeOf(Promise.reject(new DeveloperError('testing-test.late'))),
    ).toBe('testing-test.late');
    expect(await testTool.rejectionCodeOf(() => Promise.resolve())).toBeUndefined();
  });
});

describe('[48.3] waiting', () => {
  it('[48.3.1] settle runs after the timers queued before it, flush after queued I/O callbacks', async () => {
    const order: string[] = [];
    setTimeout(() => order.push('timer'), 0);
    setImmediate(() => order.push('immediate'));
    await testTool.flush();
    expect(order).toContain('immediate');
    await testTool.settle();
    expect(order).toEqual(expect.arrayContaining(['timer', 'immediate']));
    const started = Date.now();
    await testTool.settle(20);
    expect(Date.now() - started).toBeGreaterThanOrEqual(15);
  });
});

describe('[48.4] the recording transport', () => {
  it('[48.4.1] keeps what it is sent, also in a list of the test', async () => {
    const mine: { channel: string; data: object }[] = [];
    const transport = testTool.transport(mine);
    await transport.send('a', { x: 1 });
    expect(transport.sent).toEqual([{ channel: 'a', data: { x: 1 } }]);
    expect(mine).toEqual(transport.sent);
  });

  it('[48.4.2] answers requests with its answer, rejects with an Error answer', async () => {
    const transport = testTool.transport();
    expect(await transport.request('q')).toBeUndefined();
    transport.answer = { ok: true };
    expect(await transport.request('q')).toEqual({ ok: true });
    const error = new DeveloperError('testing-test.down');
    transport.answer = error;
    expect(await testTool.rejectionOf(transport.request('q'))).toBe(error);
    expect(transport.asked).toEqual(['q', 'q', 'q']);
  });

  it('[48.4.3] delivers to a consumed channel until the consumer stops', async () => {
    const transport = testTool.transport();
    const got: unknown[] = [];
    const stop = await transport.consume(
      'c',
      (data) => {
        got.push(data);
        return Promise.resolve();
      },
      { mode: 'broadcast' },
    );
    expect(transport.modes.get('c')).toBe('broadcast');
    await transport.deliver('c', 1);
    expect(got).toEqual([1]);
    await stop();
    expect(await testTool.rejectionCodeOf(transport.deliver('c', 2))).toBe(
      'leyyo.core.testing.not-consumed',
    );
  });
});

describe('[48.5] a lifecycle of its own', () => {
  it('[48.5.1] sees only the given classes and passes the other options on', async () => {
    const log: string[] = [];
    @Injectable()
    class Db {
      @OnBootstrap() open(): void {
        log.push('open');
      }
    }
    const lifecycle = testTool.lifecycle([Db], { hookTimeoutMs: 1000 });
    try {
      await lifecycle.start();
      expect(log).toEqual(['open']);
    } finally {
      await lifecycle.stop();
    }
  });
});

describe('[48.6] the keys of a server suite', () => {
  it('[48.6.1] envOf takes the non-empty keys of a prefix in camelCase', () => {
    const env = {
      GRAPHDB_NEO4J_URL: 'bolt://localhost:7687',
      GRAPHDB_NEO4J_USER: 'neo4j',
      GRAPHDB_NEO4J_PASSWORD: '',
      GRAPHDB_NEO4J_EMBEDDING_MODEL: 'm1',
      GRAPHDB_NEO4JX_URL: 'other',
      OTHER: 'x',
    };
    expect(testTool.envOf('GRAPHDB_NEO4J', env)).toEqual({
      url: 'bolt://localhost:7687',
      user: 'neo4j',
      embeddingModel: 'm1',
    });
    expect(testTool.envOf('NONE', env)).toEqual({});
  });

  it('[48.6.2] reads process.env by default', () => {
    process.env['TESTING_TEST_KEY_NAME'] = 'v';
    try {
      expect(testTool.envOf('TESTING_TEST')).toEqual({ keyName: 'v' });
    } finally {
      delete process.env['TESTING_TEST_KEY_NAME'];
    }
  });
});

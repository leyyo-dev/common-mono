import { config, DeveloperError, Field, Config, Injectable, OnBootstrap } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';

afterEach(() => {
  config.$testReset();
});

describe('[48.1] config sources', () => {
  test('[48.1.1] an empty source gives no keys and is named test', () => {
    const source = testTool.source();
    assert.equal(source.name, 'test');
    testMatch.same([...source.keys()], []);
    assert.equal(source.get('ANY'), undefined);
  });

  test('[48.1.2] a source reads its values live and clears them from the given values', () => {
    @Config('testing.test.Db', { prefix: 'TT_DB' })
    class DbConfig {
      @Field('integer') port = 1;
    }
    const values: Record<string, unknown> = { TT_DB_PORT: '7000', OTHER: 'x' };
    const source = testTool.source(values, 'env');
    assert.equal(source.name, 'env');
    config.load({ sources: [source] });
    assert.equal(config.get(DbConfig).port, 7000);
    source.clear?.(['OTHER']);
    testMatch.same(source.cleared, ['OTHER']);
    assert.equal(source.get('OTHER'), undefined);
    testMatch.same(values, { TT_DB_PORT: '7000' });
    values['TT_DB_PORT'] = '7001';
    config.load({ sources: [source] });
    assert.equal(config.get(DbConfig).port, 7001);
    assert.equal(source.get('toString'), undefined);
  });
});

describe('[48.2] what a call throws', () => {
  test('[48.2.1] errorOf gives the thrown value, undefined when the call returns', () => {
    const error = new DeveloperError('testing-test.wrong');
    assert.equal(
      testTool.errorOf(() => {
        throw error;
      }),
      error,
    );
    assert.equal(
      testTool.errorOf(() => 1),
      undefined,
    );
  });

  test('[48.2.2] rejectionOf takes a promise or a call, sync throws included', async () => {
    const error = new DeveloperError('testing-test.wrong');
    assert.equal(await testTool.rejectionOf(Promise.reject(error)), error);
    assert.equal(
      await testTool.rejectionOf(() => {
        throw error;
      }),
      error,
    );
    assert.equal(await testTool.rejectionOf(() => Promise.resolve(1)), undefined);
  });

  test('[48.2.3] codeOf gives the key of a developer error and names any other error', async () => {
    assert.equal(
      testTool.codeOf(() => {
        throw new DeveloperError('testing-test.wrong');
      }),
      'testing-test.wrong',
    );
    assert.equal(
      testTool.codeOf(() => undefined),
      undefined,
    );
    assert.equal(
      testTool.codeOf(() => {
        throw new TypeError('bad');
      }),
      'not-developer-error: TypeError: bad',
    );
    assert.equal(
      await testTool.rejectionCodeOf(Promise.reject(new DeveloperError('testing-test.late'))),
      'testing-test.late',
    );
    assert.equal(await testTool.rejectionCodeOf(() => Promise.resolve()), undefined);
  });
});

describe('[48.3] waiting', () => {
  test('[48.3.1] settle runs after the timers queued before it, flush after queued I/O callbacks', async () => {
    const order: string[] = [];
    setTimeout(() => order.push('timer'), 0);
    setImmediate(() => order.push('immediate'));
    await testTool.flush();
    assert.ok(order.includes('immediate'));
    await testTool.settle();
    testMatch.same(order, testMatch.someOf(['timer', 'immediate']));
    const started = Date.now();
    await testTool.settle(20);
    assert.ok(Date.now() - started >= 15);
  });
});

describe('[48.4] the recording transport', () => {
  test('[48.4.1] keeps what it is sent, also in a list of the test', async () => {
    const mine: { channel: string; data: object }[] = [];
    const transport = testTool.transport(mine);
    await transport.send('a', { x: 1 });
    testMatch.same(transport.sent, [{ channel: 'a', data: { x: 1 } }]);
    testMatch.same(mine, transport.sent);
  });

  test('[48.4.2] answers requests with its answer, rejects with an Error answer', async () => {
    const transport = testTool.transport();
    assert.equal(await transport.request('q'), undefined);
    transport.answer = { ok: true };
    testMatch.same(await transport.request('q'), { ok: true });
    const error = new DeveloperError('testing-test.down');
    transport.answer = error;
    assert.equal(await testTool.rejectionOf(transport.request('q')), error);
    testMatch.same(transport.asked, ['q', 'q', 'q']);
  });

  test('[48.4.3] delivers to a consumed channel until the consumer stops', async () => {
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
    assert.equal(transport.modes.get('c'), 'broadcast');
    await transport.deliver('c', 1);
    testMatch.same(got, [1]);
    await stop();
    assert.equal(
      await testTool.rejectionCodeOf(transport.deliver('c', 2)),
      'leyyo.core.testing.not-consumed',
    );
  });
});

describe('[48.5] a lifecycle of its own', () => {
  test('[48.5.1] sees only the given classes and passes the other options on', async () => {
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
      testMatch.same(log, ['open']);
    } finally {
      await lifecycle.stop();
    }
  });
});

describe('[48.6] the keys of a server suite', () => {
  test('[48.6.1] envOf takes the non-empty keys of a prefix in camelCase', () => {
    const env = {
      GRAPHDB_NEO4J_URL: 'bolt://localhost:7687',
      GRAPHDB_NEO4J_USER: 'neo4j',
      GRAPHDB_NEO4J_PASSWORD: '',
      GRAPHDB_NEO4J_EMBEDDING_MODEL: 'm1',
      GRAPHDB_NEO4JX_URL: 'other',
      OTHER: 'x',
    };
    testMatch.same(testTool.envOf('GRAPHDB_NEO4J', env), {
      url: 'bolt://localhost:7687',
      user: 'neo4j',
      embeddingModel: 'm1',
    });
    testMatch.same(testTool.envOf('NONE', env), {});
  });

  test('[48.6.2] reads process.env by default', () => {
    process.env['TESTING_TEST_KEY_NAME'] = 'v';
    try {
      testMatch.same(testTool.envOf('TESTING_TEST'), { keyName: 'v' });
    } finally {
      delete process.env['TESTING_TEST_KEY_NAME'];
    }
  });
});

describe('[48.7] matching like toEqual and toMatchObject', () => {
  class List<T> extends Array<T> {}
  class Range {
    constructor(
      readonly from: number,
      readonly to: number,
    ) {}
  }

  test('[48.7.1] same: deep equality without prototypes, undefined keys left out', () => {
    assert.doesNotThrow(() => {
      testMatch.same(List.from([1, 2]), [1, 2]);
      testMatch.same(new Range(1, 2), { from: 1, to: 2 });
      testMatch.same({ a: 1, b: undefined }, { a: 1 });
      testMatch.same(new Date(5), new Date(5));
      testMatch.same(new Map([['k', [1]]]), new Map([['k', [1]]]));
    });
    assert.throws(
      () => {
        testMatch.same({ a: 1, b: 2 }, { a: 1 });
      },
      { message: /b/ },
    );
    assert.throws(() => {
      testMatch.same([1, 2], [1, 2, 3]);
    });
  });

  test('[48.7.2] like: a partial match, deep, arrays of the same length', () => {
    assert.doesNotThrow(() => {
      testMatch.like(
        { a: 1, b: { c: 2, d: 3 }, e: [{ f: 1, g: 2 }] },
        { b: { c: 2 }, e: [{ f: 1 }] },
      );
      testMatch.like(new Range(1, 2), { to: 2 });
    });
    assert.throws(
      () => {
        testMatch.like({ b: { c: 2 } }, { b: { c: 3 } });
      },
      { message: /b\.c/ },
    );
    assert.throws(() => {
      testMatch.like({ e: [1, 2] }, { e: [1] });
    });
  });

  test('[48.7.3] like reads an error by its fields: name, message, code and params', () => {
    const error = new DeveloperError('test.key', 'A message', { a: 1, b: 2 });
    assert.doesNotThrow(() => {
      testMatch.like(error, { code: 'test.key', params: { a: 1 } });
      testMatch.like(error, { message: 'A message' });
    });
    assert.throws(() => {
      testMatch.like(error, { params: { a: 2 } });
    });
  });

  test('[48.7.4] error: a check for assert.throws and assert.rejects', async () => {
    const check = testMatch.error({ code: 'test.key' });
    assert.equal(check(new DeveloperError('test.key', 'x')), true);
    assert.throws(() => check(new DeveloperError('other.key', 'x')));
    assert.equal(
      await Promise.reject(new DeveloperError('test.key', 'x')).catch((e: unknown) => check(e)),
      true,
    );
  });

  test('[48.7.5] markers: anyOf, text and someOf inside same and like', () => {
    assert.doesNotThrow(() => {
      testMatch.same(
        { at: new Date(1), id: 'order-7', tags: ['a', 'b', 'c'] },
        {
          at: testMatch.anyOf(Date),
          id: testMatch.text(/^order-\d+$/),
          tags: testMatch.someOf(['c', 'a']),
        },
      );
      testMatch.like({ message: 'the order 7 is late' }, { message: testMatch.text('order 7') });
    });
    assert.throws(() => {
      testMatch.same({ id: 'x' }, { id: testMatch.text(/^order/) });
    });
    assert.throws(() => {
      testMatch.same({ at: 'x' }, { at: testMatch.anyOf(Date) });
    });
    assert.throws(() => {
      testMatch.same(['a'], testMatch.someOf(['b']));
    });
  });

  test('[48.7.6] maps and sets compare in any order; someOf inside like matches its items partially', () => {
    assert.doesNotThrow(() => {
      testMatch.same(new Set(['b', 'a', { id: 1 }]), new Set([{ id: 1 }, 'a', 'b']));
      testMatch.same(
        new Map<string, number>([
          ['y', 2],
          ['x', 1],
        ]),
        new Map<string, number>([
          ['x', 1],
          ['y', 2],
        ]),
      );
      testMatch.like(
        [
          { id: 1, role: 'reader', extra: true },
          { id: 2, role: 'writer' },
        ],
        testMatch.someOf([{ role: 'writer' }, { role: 'reader' }]),
      );
    });
    assert.throws(() => {
      testMatch.same(new Set(['a']), new Set(['a', 'b']));
    });
    assert.throws(() => {
      testMatch.same(new Set(['a', 'c']), new Set(['a', 'b']));
    });
    assert.throws(() => {
      testMatch.same([{ id: 1, extra: true }], testMatch.someOf([{ id: 1 }]));
    });
  });
});

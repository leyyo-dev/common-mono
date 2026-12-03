import {
  config,
  DeveloperError,
  Field,
  Config,
  Injectable,
  OnBootstrap,
  registry,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

afterEach(() => {
  config.$testReset();
});

/** The CPU time of this thread spent in `work`, in milliseconds. */
function cpuMs(work: () => void): number {
  const startedAt = process.threadCpuUsage();
  work();
  const spent = process.threadCpuUsage(startedAt);
  return (spent.user + spent.system) / 1000;
}

/**
 * Asserts that work over an input 10 times as large costs about 10 times as much, not the 100
 * times of quadratic work. It measures the CPU time of this thread, not the wall time: other
 * processes and threads of a loaded machine (parallel test files, a build) take turns on the CPU
 * but add no CPU time to this thread, so the ratio stays the ratio of the work done. The two sizes
 * run in turns, three times each, and the fastest run of each is compared: a run slowed down by a
 * garbage collection or a cold cache is left out, and the two best runs come from the same window
 * of time. The bound (30 times, plus 50 ms of noise) is generous for linear work and far below
 * quadratic. `small` runs four times, `large` three.
 */
function assertLinear(small: () => void, large: () => void): void {
  // Warms the code up, so the first measured run is not the one that compiles it.
  small();
  let smallMs = Number.POSITIVE_INFINITY;
  let largeMs = Number.POSITIVE_INFINITY;
  for (let run = 0; run < 3; run++) {
    smallMs = Math.min(smallMs, cpuMs(small));
    largeMs = Math.min(largeMs, cpuMs(large));
  }
  assert.ok(
    largeMs < smallMs * 30 + 50,
    `10 times the input took ${largeMs.toFixed(1)} ms of CPU against ${smallMs.toFixed(1)} ms`,
  );
}

describe('config sources', () => {
  test('[common-t1054] an empty source gives no keys and is named test', () => {
    const source = testTool.source();
    assert.equal(source.name, 'test');
    testMatch.same([...source.keys()], []);
    assert.equal(source.get('ANY'), undefined);
  });

  test('[common-t1055] a source reads its values live and clears them from the given values', () => {
    @Config('testing.test.Db', { prefix: 'TT_DB' })
    class DbConfig {
      @Field('leyyo.core.Integer')
      port = 1;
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

describe('what a call throws', () => {
  test('[common-t1056] errorOf gives the thrown value, undefined when the call returns', () => {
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

  test('[common-t1057] rejectionOf takes a promise or a call, sync throws included', async () => {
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

  test('[common-t1058] codeOf gives the key of a developer error and names any other error', async () => {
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

describe('waiting', () => {
  test('[common-t1059] settle runs after the timers queued before it, flush after queued I/O callbacks', async () => {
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

describe('the recording transport', () => {
  test('[common-t1060] keeps what it is sent, also in a list of the test', async () => {
    const mine: { channel: string; data: object }[] = [];
    const transport = testTool.transport(mine);
    await transport.send('a', { x: 1 });
    testMatch.same(transport.sent, [{ channel: 'a', data: { x: 1 } }]);
    testMatch.same(mine, transport.sent);
  });

  test('[common-t1061] answers requests with its answer, rejects with an Error answer', async () => {
    const transport = testTool.transport();
    assert.equal(await transport.request('q'), undefined);
    transport.answer = { ok: true };
    testMatch.same(await transport.request('q'), { ok: true });
    const error = new DeveloperError('testing-test.down');
    transport.answer = error;
    assert.equal(await testTool.rejectionOf(transport.request('q')), error);
    testMatch.same(transport.asked, ['q', 'q', 'q']);
  });

  test('[common-t1062] delivers to a consumed channel until the consumer stops', async () => {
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
    const refused = await transport.deliver('c', 2).catch((e: unknown) => e);
    assert.ok(refused instanceof DeveloperError);
    assert.equal(refused.code, 'leyyo.core.testing.not-consumed');
    assert.match(String(refused.params['fix']), /Start the code that consumes c/);
  });
});

describe('a lifecycle of its own', () => {
  test('[common-t1063] sees only the given classes and passes the other options on', async () => {
    const log: string[] = [];
    @Injectable()
    class Db {
      @OnBootstrap()
      open(): void {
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

describe('a test lifecycle checks the real registry (common-150)', () => {
  test('[common-t1064] its start checks the process registry and leaves it open for the other tests', async () => {
    const check = vi.spyOn(registry, 'check');
    onTestFinished(() => {
      check.mockRestore();
    });
    const lifecycle = testTool.lifecycle([]);
    await lifecycle.start();
    await lifecycle.stop();
    assert.ok(check.mock.calls.length > 0);
    assert.equal(registry.isLocked, false);
  });
});

describe('the keys of a server suite', () => {
  test('[common-t1065] envOf takes the non-empty keys of a prefix in camelCase', () => {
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

  test('[common-t1066] reads process.env by default', () => {
    vi.stubEnv('TESTING_TEST_KEY_NAME', 'v');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    testMatch.same(testTool.envOf('TESTING_TEST'), { keyName: 'v' });
  });
});

describe('matching like toEqual and toMatchObject', () => {
  class List<T> extends Array<T> {}
  class Range {
    constructor(
      readonly from: number,
      readonly to: number,
    ) {}
  }

  test('[common-t1067] same: deep equality without prototypes, undefined keys left out', () => {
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

  test('[common-t1068] like: a partial match, deep, arrays of the same length', () => {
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

  test('[common-t1069] like reads an error by its fields: name, message, code and params', () => {
    const error = new DeveloperError('test.key', 'A message', { a: 1, b: 2 });
    assert.doesNotThrow(() => {
      testMatch.like(error, { code: 'test.key', params: { a: 1 } });
      testMatch.like(error, { message: 'A message' });
    });
    assert.throws(() => {
      testMatch.like(error, { params: { a: 2 } });
    });
  });

  test('[common-t1070] error: a check for assert.throws and assert.rejects', async () => {
    const check = testMatch.error({ code: 'test.key' });
    assert.equal(check(new DeveloperError('test.key', 'x')), true);
    assert.throws(() => check(new DeveloperError('other.key', 'x')));
    assert.equal(
      await Promise.reject(new DeveloperError('test.key', 'x')).catch((e: unknown) => check(e)),
      true,
    );
  });

  test('[common-t1071] markers: anyOf, text and someOf inside same and like', () => {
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

  test('[common-t1072] maps and sets compare in any order; someOf inside like matches its items partially', () => {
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

  test('[common-t1073] typed arrays and DataViews compare in linear time, by element and by byte', () => {
    const size = 256 * 1024;
    const bytesOf = (n: number): Uint8Array => new Uint8Array(n).map((_v, index) => index % 251);
    const bytes = bytesOf(size);
    const compare = (given: Uint8Array): void => {
      const n = given.length;
      testMatch.same(new Uint8Array(given), given);
      testMatch.same(Buffer.from(given), given);
      testMatch.like(new Uint8Array(given), given.subarray(0, n / 2));
      testMatch.same(new DataView(given.buffer), new DataView(new Uint8Array(given).buffer));
      const changed = new Uint8Array(given);
      changed[n - 1] = 7;
      assert.throws(
        () => {
          testMatch.same({ body: changed }, { body: given });
        },
        { message: new RegExp(`body\\.${String(n - 1)}: 7 is not`) },
      );
    };
    const large = bytesOf(size * 10);
    assertLinear(
      () => {
        compare(bytes);
      },
      () => {
        compare(large);
      },
    );
    const changed = new Uint8Array(bytes);
    changed[size - 1] = 7;
    // Elements, not bytes: the same bytes of another element type are other values.
    assert.throws(() => {
      testMatch.same(new Int8Array([-1]), new Uint8Array([255]));
    });
    testMatch.same(new Float64Array([Number.NaN]), new Float64Array([Number.NaN]));
    assert.throws(() => {
      testMatch.same(new Float64Array([-0]), new Float64Array([0]));
    });
    assert.throws(() => {
      testMatch.same(bytes.subarray(1), bytes);
    }, /length/);
    assert.throws(
      () => {
        testMatch.same(new DataView(changed.buffer), new DataView(bytes.buffer));
      },
      new RegExp(`byte ${String(size - 1)}`),
    );
    // Another kind of value still compares by its keys, as before.
    testMatch.same([1, 2], new Uint8Array([1, 2]));
  });

  test('[common-t1074] a large object checks its keys in linear time', () => {
    const objectOf = (n: number): Record<string, number> => {
      const made: Record<string, number> = {};
      for (let index = 0; index < n; index++) {
        made[`k${String(index)}`] = index;
      }
      return made;
    };
    // The copies are made before the clock runs: copying 100 000 keys is not what is measured.
    const comparerOf = (n: number): (() => void) => {
      const expected = objectOf(n);
      const copies = Array.from({ length: 4 }, () => ({ ...expected }));
      const longer = Array.from({ length: 4 }, () => ({ ...expected, more: 1 }));
      let run = 0;
      return () => {
        const copy = copies[run] ?? {};
        const more = longer[run] ?? {};
        run++;
        testMatch.same(copy, expected);
        testMatch.like(more, expected);
        assert.throws(
          () => {
            testMatch.same(more, expected);
          },
          { message: /has more not expected/ },
        );
      };
    };
    assertLinear(comparerOf(10_000), comparerOf(100_000));
  });
});

describe('waiting for a condition', () => {
  test('[common-t1075] until resolves with the first truthy value; a throw counts as not yet', async () => {
    let calls = 0;
    const value = await testTool.until(
      () => {
        calls += 1;
        if (calls === 1) {
          throw new TypeError('not ready');
        }
        return calls >= 3 ? { bikes: calls } : undefined;
      },
      { intervalMs: 1 },
    );
    testMatch.same(value, { bikes: 3 });
    assert.equal(await testTool.until(() => Promise.resolve('ready')), 'ready');
  });

  test('[common-t1076] until fails as a developer error after its timeout, with the last error', async () => {
    const error = await testTool.rejectionOf(
      testTool.until(
        () => {
          throw new TypeError('still down');
        },
        { timeoutMs: 20, intervalMs: 5 },
      ),
    );
    assert.equal(
      testTool.codeOf(() => {
        throw error;
      }),
      'leyyo.core.testing.until-timed-out',
    );
    testMatch.like(error, { params: { timeoutMs: 20 } });
  });
});

describe('the testing entry', () => {
  test('[common-t1705] imports no test runner and is never imported by the rest of the core', () => {
    const src = fileURLToPath(new URL('../src', import.meta.url));
    const testing = path.join(src, 'testing');
    const files = fs
      .readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts'))
      .map((f) => path.join(src, f));
    const importsOf = (file: string): string[] =>
      [...fs.readFileSync(file, 'utf8').matchAll(/from '([^']+)'|import\('([^']+)'\)/g)].map(
        (m) => m[1] ?? m[2] ?? '',
      );
    const runners = /^(vitest|node:test|jest|mocha|@jest\/.*|@vitest\/.*)$/;
    for (const file of files.filter((f) => f.startsWith(testing + path.sep))) {
      for (const spec of importsOf(file)) {
        assert.ok(!runners.test(spec), `${file} imports ${spec}`);
      }
    }
    for (const file of files.filter((f) => !f.startsWith(testing + path.sep))) {
      for (const spec of importsOf(file)) {
        const target = spec.startsWith('.') ? path.resolve(path.dirname(file), spec) : spec;
        assert.ok(
          !target.startsWith(testing + path.sep) && spec !== '@leyyo/core/testing',
          `${file} imports ${spec}`,
        );
      }
    }
  });
});

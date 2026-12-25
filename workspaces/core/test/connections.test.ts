import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseError,
  config,
  closing,
  Injectable,
  lifecycleExtensions,
  LifecycleTimeoutError,
  OnBootstrap,
  ConnectionDirectionItems,
  healthChecks,
  setupChecks,
  connections,
  type ConnectionSpec,
  DeveloperError,
  Logger,
  logger,
  ServiceUnavailableError,
  testResets,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { RetryBackoff } from '../src/provider/retry-backoff.ts';

afterEach(async () => {
  vi.useRealTimers();
  await testResets.$testRun();
});

class TestUnavailableError extends ServiceUnavailableError {}

/** A connection whose open fails while `state.isDown`. */
function spec(name: string, state: { isDown: boolean; opens: number }) {
  return {
    area: 'test-area',
    name,
    open: () => {
      state.opens += 1;
      return state.isDown ? Promise.reject(new TestUnavailableError()) : Promise.resolve();
    },
    unavailable: () => new TestUnavailableError(),
  };
}

describe('connections', () => {
  test('[common-t365] a required connection that cannot open rethrows its error', async () => {
    const state = { isDown: true, opens: 0 };
    await assert.rejects(connections.open(spec('main', state)), TestUnavailableError);
    assert.equal(connections.find('test-area', 'main')?.isRequired, true);
  });

  test('[common-t2167] a live connection registered or opened again keeps its state and its open under way', async () => {
    let opens = 0;
    let release = (): void => undefined;
    const slow = {
      ...spec('again', { isDown: false, opens: 0 }),
      open: () => {
        opens += 1;
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      },
    };
    const first = connections.open(slow);
    const second = connections.open(slow);
    await new Promise((resolve) => setTimeout(resolve, 1));
    assert.equal(opens, 1);
    release();
    await Promise.all([first, second]);
    const connection = await first;
    connection.report(new TestUnavailableError());
    assert.equal(connection.isUp, false);
    connections.register(slow);
    assert.equal(connection.isUp, false);
  });

  test('[common-t1941] startAll waits for every start before the first error comes out (llm-12)', async () => {
    let isSlowDone = false;
    const failing = connections.startAll([
      {
        area: 'test-area',
        name: 'broken',
        isEager: true,
        open: () => Promise.reject(new DeveloperError('test.broken', 'broken setup')),
        unavailable: () => new TestUnavailableError(),
      },
      {
        area: 'test-area',
        name: 'slow',
        isEager: true,
        open: async () => {
          await new Promise((resolve) => setTimeout(resolve, 30));
          isSlowDone = true;
        },
        unavailable: () => new TestUnavailableError(),
      },
    ]);
    await assert.rejects(failing, (e: unknown) => {
      assert.ok(e instanceof DeveloperError);
      // The slow one finished first: nothing opens after the failed start.
      assert.equal(isSlowDone, true);
      return true;
    });
    await connections.startAll([]);
  });

  test('[common-t1811] a required connection that opens at start is tried again before the start fails', async () => {
    vi.useFakeTimers();
    const late = { isDown: true, opens: 0 };
    const starting = connections.start({ ...spec('late', late), isEager: true });
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(late.opens, 1);
    late.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    await starting;
    assert.equal(connections.find('test-area', 'late')?.isUp, true);
    const gone = { isDown: true, opens: 0 };
    const failing = testTool.rejectionOf(
      connections.start({ ...spec('gone', gone), isEager: true }),
    );
    await vi.advanceTimersByTimeAsync(40_000);
    assert.ok((await failing) instanceof TestUnavailableError);
    assert.ok(gone.opens >= 6);
  });

  test('[common-t1867] the start tries outlast the limit of the bootstrap hook that starts them; the last failure is the cause', async () => {
    const state = { isDown: true, opens: 0 };
    @Injectable()
    class StoreHost {
      @OnBootstrap()
      async connect(): Promise<void> {
        await connections.start({ ...spec('slow', state), isEager: true });
      }
    }
    // Up after 1.2 s, past the hook's 300 ms: the waits of the tries extend it.
    const run = testTool.lifecycle([StoreHost], { hookTimeoutMs: 300 });
    const flip = setTimeout(() => {
      state.isDown = false;
    }, 1_200);
    try {
      await run.start();
    } finally {
      clearTimeout(flip);
    }
    assert.ok(state.opens >= 2);
    assert.equal(connections.find('test-area', 'slow')?.isUp, true);
    await run.stop();
    await testResets.$testRun();
    // Never up: the tries end, and the start fails on the connection, not on the hook's time.
    config.load({ sources: [testTool.source({ CONNECTIONS_START_TRIES: '2' })] });
    const gone = { isDown: true, opens: 0 };
    @Injectable()
    class GoneHost {
      @OnBootstrap()
      async connect(): Promise<void> {
        await connections.start({ ...spec('gone', gone), isEager: true });
      }
    }
    const error = await testTool.rejectionOf(
      testTool.lifecycle([GoneHost], { hookTimeoutMs: 300 }).start(),
    );
    assert.equal(gone.opens, 2);
    assert.ok(!(error instanceof LifecycleTimeoutError), String(error));
    assert.ok(error instanceof BaseError);
    assert.ok(error.$causes[0] instanceof TestUnavailableError, String(error));
  });

  test('[common-t366] an optional one is logged down once, tried again in the background and logged back', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const state = { isDown: true, opens: 0 };
    connections.markOptional('test-area', 'cache');
    const connection = await connections.open(spec('cache', state));
    assert.equal(connection.isRequired, false);
    assert.equal(connection.isUp, false);
    assert.throws(() => {
      connection.assertUp();
    }, TestUnavailableError);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    assert.equal(state.opens, 3);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(4000);
    assert.equal(connection.isUp, true);
    connection.assertUp();
    testMatch.same(
      lines.map((l) => l.message),
      ['connection down', 'connection back'],
    );
    testMatch.like(lines[0]?.fields, {
      area: 'test-area',
      connection: 'cache',
      required: false,
    });
  });

  test('[common-t367] operations report: an unavailable error marks it down once, a success up', () => {
    const lines = logger.$testCapture();
    connections.markOptional('test-area', 'cache');
    return connections.open(spec('cache', { isDown: false, opens: 0 })).then((connection) => {
      connection.report(new Error('a query failed'));
      assert.equal(connection.isUp, true);
      connection.report(new TestUnavailableError());
      connection.report(new TestUnavailableError());
      assert.equal(connection.isUp, false);
      connection.report();
      assert.equal(connection.isUp, true);
      testMatch.same(
        lines.map((l) => l.message),
        ['connection down', 'connection back'],
      );
    });
  });

  test('[common-t368] a required one down never fails fast and is not tried in the background', async () => {
    vi.useFakeTimers();
    const state = { isDown: false, opens: 0 };
    const connection = await connections.open(spec('main', state));
    connection.report(new TestUnavailableError());
    assert.equal(connection.isUp, false);
    connection.assertUp();
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(state.opens, 1);
  });

  test('[common-t369] users are kept once; stop ends the tries of an area', async () => {
    vi.useFakeTimers();
    const state = { isDown: true, opens: 0 };
    connections.markOptional('test-area', 'cache');
    const connection = await connections.open(spec('cache', state));
    connection.use('OrderRepo');
    connection.use('OrderRepo');
    connection.use('ItemRepo');
    testMatch.same(connection.users, ['OrderRepo', 'ItemRepo']);
    connections.stop('test-area');
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(state.opens, 1);
    testMatch.same(connections.list(), [connection]);
  });

  test('[common-t370] a developer error of an optional connection stops the start', async () => {
    connections.markOptional('test-area', 'cache');
    const wrong = new DeveloperError('test.wrong-server');
    await assert.rejects(
      connections.open({
        area: 'test-area',
        name: 'cache',
        open: () => Promise.reject(wrong),
        unavailable: () => new TestUnavailableError(),
      }),
      (e: unknown) => {
        assert.equal(e, wrong);
        return true;
      },
    );
  });

  test('[common-t371] a probe that times out is logged; no other try runs while it is out, its late success brings it up', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    connections.markOptional('test-area', 'cache');
    let probes = 0;
    let settleFirst: (() => void) | undefined;
    const connection = await connections.open({
      area: 'test-area',
      name: 'cache',
      open: () => Promise.reject(new TestUnavailableError()),
      probe: () => {
        probes += 1;
        // The first probe hangs; it succeeds only after its deadline.
        return probes === 1
          ? new Promise<void>((resolve) => {
              settleFirst = resolve;
            })
          : Promise.reject(new TestUnavailableError());
      },
      unavailable: () => new TestUnavailableError(),
    });
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(probes, 1);
    await vi.advanceTimersByTimeAsync(10_000);
    testMatch.same(
      lines.map((l) => l.message),
      ['connection down', 'connection probe timed out'],
    );
    testMatch.like(lines[1]?.fields, {
      area: 'test-area',
      connection: 'cache',
      timeoutMs: 10_000,
    });
    // No second open while the first is out: a driver without a timeout would leak a client.
    await vi.advanceTimersByTimeAsync(4000);
    assert.equal(probes, 1);
    // The probe given up opens the connection after all: it is up.
    settleFirst?.();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(connection.isUp, true);
  });

  test('[common-t372] the probe deadline comes from CONNECTIONS_PROBE_TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    config.load({ sources: [testTool.source({ CONNECTIONS_PROBE_TIMEOUT_MS: '500' }, 'env')] });
    const lines = logger.$testCapture();
    connections.markOptional('test-area', 'cache');
    let probes = 0;
    await connections.open({
      area: 'test-area',
      name: 'cache',
      open: () => Promise.reject(new TestUnavailableError()),
      probe: () => {
        probes += 1;
        return new Promise<void>(() => undefined);
      },
      unavailable: () => new TestUnavailableError(),
    });
    await vi.advanceTimersByTimeAsync(1500);
    testMatch.like(lines[1]?.fields, { timeoutMs: 500 });
    // A try given up is waited for five deadlines (2.5 seconds here), then tried again.
    await vi.advanceTimersByTimeAsync(10_000);
    assert.ok(probes >= 2);
  });

  test('[common-t373] a connection opened again after stop is tried again in the background', async () => {
    vi.useFakeTimers();
    const state = { isDown: true, opens: 0 };
    connections.markOptional('test-area', 'cache');
    await connections.open(spec('cache', state));
    connections.stop('test-area');
    const connection = await connections.open(spec('cache', state));
    assert.equal(state.opens, 2);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(state.opens, 3);
    assert.equal(connection.isUp, true);
  });

  test('[common-t374] a probe that never settles is waited for five deadlines, then the tries go on', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    connections.markOptional('test-area', 'cache');
    let probes = 0;
    await connections.open({
      area: 'test-area',
      name: 'cache',
      open: () => Promise.reject(new TestUnavailableError()),
      probe: () => {
        probes += 1;
        return probes === 1
          ? new Promise<void>(() => undefined)
          : Promise.reject(new TestUnavailableError());
      },
      unavailable: () => new TestUnavailableError(),
    });
    await vi.advanceTimersByTimeAsync(11_000);
    testMatch.same(probes, 1);
    await vi.advanceTimersByTimeAsync(30_000);
    testMatch.same(probes, 1);
    await vi.advanceTimersByTimeAsync(60_000);
    assert.ok(probes >= 2);
  });

  test('[common-t375] a probe and an open are called on their spec, so a class with this works', async () => {
    vi.useFakeTimers();
    connections.markOptional('test-area', 'pool');
    class PoolSpec {
      readonly area = 'test-area';
      readonly name = 'pool';
      isDown = true;
      probes = 0;
      open(): Promise<void> {
        return this.isDown ? Promise.reject(new TestUnavailableError()) : Promise.resolve();
      }
      probe(): Promise<void> {
        this.probes += 1;
        return this.open();
      }
      unavailable(): TestUnavailableError {
        return new TestUnavailableError();
      }
    }
    const pool = new PoolSpec();
    const connection = await connections.open(pool);
    assert.equal(connection.isUp, false);
    pool.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(pool.probes, 1);
    assert.equal(connection.isUp, true);
  });
});

describe('retry backoff', () => {
  test('[common-t376] waits between half of the step and the step; the step doubles up to 30 s', () => {
    const lowest = new RetryBackoff(() => 0);
    testMatch.same(
      Array.from({ length: 7 }, () => lowest.next()),
      [500, 1000, 2000, 4000, 8000, 15_000, 15_000],
    );
    const highest = new RetryBackoff(() => 0.999_999);
    testMatch.same(
      Array.from({ length: 7 }, () => highest.next()),
      [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000],
    );
  });

  test('[common-t2130] a largest step of its own caps every wait, also below the first step', () => {
    const capped = new RetryBackoff(() => 0.999_999, 4000);
    testMatch.same(
      Array.from({ length: 6 }, () => capped.next()),
      [1000, 2000, 4000, 4000, 4000, 4000],
    );
    capped.reset();
    assert.equal(capped.next(), 1000);
    const tiny = new RetryBackoff(() => 0, 200);
    testMatch.same([tiny.next(), tiny.next()], [100, 100]);
  });

  test('[common-t377] reset starts from the first step again', () => {
    const backoff = new RetryBackoff(() => 0);
    backoff.next();
    backoff.next();
    backoff.reset();
    assert.equal(backoff.next(), 500);
  });

  test('[common-t378] the default waits differ between instances (jitter)', () => {
    const waits = new Set(Array.from({ length: 20 }, () => new RetryBackoff().next()));
    assert.ok(waits.size > 1);
    for (const wait of waits) {
      assert.ok(wait >= 500 && wait <= 1000);
    }
  });

  test('[common-t379] the probe pings a connected source and connects one that is not', async () => {
    const calls: string[] = [];
    const source = {
      isConnected: true,
      ping: () => {
        calls.push('ping');
        return Promise.resolve();
      },
      connect: () => {
        calls.push('connect');
        return Promise.resolve();
      },
    };
    await connections.probe(source);
    source.isConnected = false;
    await connections.probe(source);
    testMatch.same(calls, ['ping', 'connect']);
  });
});

describe('closing clients', () => {
  test('[common-t380] a failed close is logged as warn and never thrown', async () => {
    const lines = logger.$testCapture();
    await closing.quietly(() => Promise.reject(new TypeError('socket gone')), {
      area: 'cache',
      connection: 'rentals',
    });
    await closing.quietly(
      () => {
        throw new TypeError('already closed');
      },
      { area: 'cache' },
    );
    await closing.quietly(() => undefined, { area: 'cache' });
    testMatch.like(lines, [
      {
        level: 'warn',
        message: 'a client did not close cleanly',
        fields: { area: 'cache', connection: 'rentals' },
      },
      { level: 'warn', message: 'a client did not close cleanly' },
    ]);
    assert.equal(lines.length, 2);
  });
});

describe('checks of a setup', () => {
  test('[common-t381] a setup method twice and a change after attach are developer errors of the core', () => {
    const subject = { area: 'bucket', name: 'invoices', className: 'BucketS3' };
    setupChecks.once(undefined, 'configure', subject);
    setupChecks.open(false, subject);
    assert.equal(
      testTool.codeOf(() => {
        setupChecks.once({}, 'configure', subject);
      }),
      'leyyo.core.setup.repeated-option',
    );
    const attached = testTool.errorOf(() => {
      setupChecks.open(true, { area: 'bucket', name: 'invoices' });
    });
    assert.ok(attached instanceof DeveloperError);
    assert.equal(attached.code, 'leyyo.core.setup.attached');
    testMatch.like(attached.params, { area: 'bucket', name: 'invoices' });
  });

  test('[common-t1330] the example of the fix calls the method the check is about', () => {
    const subject = { area: 'sms', name: 'main', className: 'SmsGateway' };
    const repeated = testTool.errorOf(() => {
      setupChecks.once({}, 'sender', subject);
    });
    assert.ok(repeated instanceof DeveloperError);
    const fix = String(repeated.params['fix']);
    assert.ok(fix.includes('.sender(...) call'));
    assert.ok(fix.endsWith("e.g. SmsGateway.named('other-name').sender(...)."));
    assert.ok(!fix.includes('.configure('));
    const attached = testTool.errorOf(() => {
      setupChecks.open(true, subject, 'sender');
    });
    assert.ok(attached instanceof DeveloperError);
    assert.equal(attached.params['method'], 'sender');
    assert.ok(
      String(attached.params['fix']).endsWith("e.g. SmsGateway.named('other-name').sender(...)."),
    );
    const plain = testTool.errorOf(() => {
      setupChecks.open(true, subject);
    });
    assert.ok(plain instanceof DeveloperError);
    assert.ok(String(plain.params['fix']).endsWith("e.g. SmsGateway.named('other-name')."));
  });

  test('[common-t1334] the class a setup names is the one of its driver, from its config class', () => {
    class SqlSqliteConfig {
      file = 'a.db';
    }
    class Plain {
      file = 'a.db';
    }
    assert.equal(setupChecks.classOf(SqlSqliteConfig, 'SqlPostgres'), 'SqlSqlite');
    assert.equal(setupChecks.classOf(undefined, 'SqlPostgres'), 'SqlPostgres');
    assert.equal(setupChecks.classOf(Plain, 'SqlPostgres'), 'SqlPostgres');
    assert.equal(setupChecks.configTokenOf('SqlSqlite'), 'SQL_SQLITE_CONFIG');
    assert.equal(setupChecks.configTokenOf('WidecolumnHbase'), 'WIDECOLUMN_HBASE_CONFIG');
  });
});

describe('connections opened on first use', () => {
  /** A spec of the direction that counts its opens; `wait` holds every open until it resolves. */
  function lazySpec(
    name: string,
    state: { isDown: boolean; opens: number; wait?: Promise<void> },
    extra: { direction?: 'inbound' | 'outbound' | 'mixed'; isEager?: boolean } = {},
  ) {
    return {
      ...spec(name, state),
      ...extra,
      open: async () => {
        state.opens += 1;
        await state.wait;
        if (state.isDown) {
          throw new TestUnavailableError();
        }
      },
    };
  }

  test('[common-t1888] an idle connection whose client another driver opened counts as opened', async () => {
    const state = { isDown: false, opens: 0 };
    let isClientOpen = false;
    const connection = await connections.start({
      ...lazySpec('shared', state),
      isOpen: () => isClientOpen,
    });
    assert.equal(connection.isIdle, true);
    // A search engine over the same pool opened the client with its own connect().
    isClientOpen = true;
    assert.equal(connection.isIdle, false);
    await connection.ensureOpen();
    // Nothing opened it again through the spec.
    assert.equal(state.opens, 0);
  });

  test('[common-t1481] start opens only an eager or inbound connection, or one with an inbound user', async () => {
    assert.deepEqual([...ConnectionDirectionItems], ['inbound', 'outbound', 'mixed']);
    const mixed = { isDown: false, opens: 0 };
    const outbound = { isDown: false, opens: 0 };
    const eager = { isDown: false, opens: 0 };
    const inbound = { isDown: false, opens: 0 };
    const used = { isDown: false, opens: 0 };
    const idle = await connections.start(lazySpec('mixed', mixed));
    await connections.start(lazySpec('outbound', outbound, { direction: 'outbound' }));
    await connections.start(lazySpec('eager', eager, { direction: 'outbound', isEager: true }));
    await connections.start(lazySpec('inbound', inbound, { direction: 'inbound' }));
    const listened = connections.register(lazySpec('used', used));
    listened.use('OrderListener', 'inbound');
    listened.use('OrderProducer');
    await connections.start(lazySpec('used', used));
    testMatch.same(
      [mixed.opens, outbound.opens, eager.opens, inbound.opens, used.opens],
      [0, 0, 1, 1, 1],
    );
    assert.equal(idle.direction, 'mixed');
    assert.equal(idle.isIdle, true);
    assert.equal(idle.isUp, true);
    assert.equal(idle.shouldOpenAtStart, false);
    assert.equal(listened.hasInbound, true);
    assert.equal(listened.isIdle, false);
    testMatch.same(listened.users, ['OrderListener', 'OrderProducer']);
  });

  test('[common-t1482] the first uses share one open, a later use opens nothing, a failed required open is tried again', async () => {
    let release = (): void => undefined;
    const state = {
      isDown: false,
      opens: 0,
      wait: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    const connection = await connections.start(lazySpec('main', state, { direction: 'outbound' }));
    const uses = [connection.ensureOpen(), connection.ensureOpen(), connection.ensureOpen()];
    release();
    await Promise.all(uses);
    await connection.ensureOpen();
    assert.equal(state.opens, 1);
    assert.equal(connection.isIdle, false);
    const failing = { isDown: true, opens: 0 };
    const required = await connections.start(lazySpec('other', failing));
    await assert.rejects(required.ensureOpen(), TestUnavailableError);
    await assert.rejects(required.ensureOpen(), TestUnavailableError);
    failing.isDown = false;
    await required.ensureOpen();
    assert.equal(failing.opens, 3);
    // Stopped at shutdown: an idle one never opens again.
    const late = { isDown: false, opens: 0 };
    const idle = await connections.start(lazySpec('late', late));
    connections.stop('test-area');
    await assert.rejects(idle.ensureOpen(), TestUnavailableError);
    assert.equal(late.opens, 0);
  });

  test('[common-t1780] a shared first open times out without starting another driver open', async () => {
    vi.useFakeTimers();
    config.load({ sources: [testTool.source({ CONNECTIONS_OPEN_TIMEOUT_MS: '50' }, 'env')] });
    const result = Promise.withResolvers<undefined>();
    const open = vi.fn<(signal?: AbortSignal) => Promise<undefined>>(() => result.promise);
    const connection = await connections.start({
      area: 'test-area',
      name: 'hung',
      direction: 'outbound',
      open,
      unavailable: () => new TestUnavailableError(),
    });

    try {
      const first = assert.rejects(connection.ensureOpen(), ServiceUnavailableError);
      const second = assert.rejects(connection.ensureOpen(), ServiceUnavailableError);
      await vi.advanceTimersByTimeAsync(50);
      await Promise.all([first, second]);
      assert.equal(connection.isUp, false);
      assert.equal(open.mock.calls[0]?.[0]?.aborted, true);
      await assert.rejects(connection.ensureOpen(), ServiceUnavailableError);
      await vi.advanceTimersByTimeAsync(5000);
      assert.equal(open.mock.calls.length, 1);

      result.resolve(undefined);
      await vi.advanceTimersByTimeAsync(0);
      assert.equal(connection.isUp, true);
      await connection.ensureOpen();
      assert.equal(open.mock.calls.length, 1);
    } finally {
      result.resolve(undefined);
    }
  });

  test('[common-t2116] an optional connection whose open hangs holds the start no longer than a background try, a required one its whole open time; both are up when the open ends after all', async () => {
    vi.useFakeTimers();
    config.load({
      sources: [
        testTool.source(
          {
            CONNECTIONS_OPEN_TIMEOUT_MS: '30000',
            CONNECTIONS_PROBE_TIMEOUT_MS: '2000',
            CONNECTIONS_START_TRIES: '1',
          },
          'env',
        ),
      ],
    });
    const hung = Promise.withResolvers<undefined>();
    connections.markOptional('test-area', 'reports');
    const open = vi.fn(() => hung.promise);
    const specOf = (name: string): ConnectionSpec => ({
      area: 'test-area',
      name,
      direction: 'inbound',
      open,
      unavailable: () => new TestUnavailableError(),
    });
    const startedAt = Date.now();
    const optional = connections.start(specOf('reports'));
    const required = connections.start(specOf('main'));
    const refused = assert.rejects(required, ServiceUnavailableError);
    try {
      await vi.advanceTimersByTimeAsync(2000);
      const reports = await optional;
      assert.equal(Date.now() - startedAt, 2000);
      assert.equal(reports.isUp, false);
      await vi.advanceTimersByTimeAsync(28_000);
      await refused;
      hung.resolve(undefined);
      await vi.advanceTimersByTimeAsync(0);
      assert.equal(reports.isUp, true);
    } finally {
      hung.resolve(undefined);
    }
  });

  test('[common-t1781] stopping rejects opening callers and disposes a client that opens late', async () => {
    vi.useFakeTimers();
    const result = Promise.withResolvers<undefined>();
    const open = vi.fn<(signal?: AbortSignal) => Promise<undefined>>(() => result.promise);
    const closeLate = vi.fn(() => Promise.resolve());
    const connection = await connections.start({
      area: 'test-area',
      name: 'late',
      direction: 'outbound',
      open,
      closeLate,
      unavailable: () => new TestUnavailableError(),
    });

    try {
      const failed = assert.rejects(connection.ensureOpen(), TestUnavailableError);
      await vi.advanceTimersByTimeAsync(0);
      assert.equal(open.mock.calls.length, 1);
      connections.stop('test-area');
      await failed;
      assert.equal(open.mock.calls[0]?.[0]?.aborted, true);
      await assert.rejects(connection.ensureOpen(), TestUnavailableError);

      result.resolve(undefined);
      await vi.advanceTimersByTimeAsync(0);
      assert.equal(closeLate.mock.calls.length, 1);
      assert.equal(connection.isUp, false);
      await assert.rejects(connection.ensureOpen(), TestUnavailableError);
    } finally {
      result.resolve(undefined);
    }
  });

  test('[common-t1783] a host started again after a stop does not wait for an open of the old host that never settled', async () => {
    vi.useFakeTimers();
    const stale = Promise.withResolvers<undefined>();
    const opens: number[] = [];
    const closeLate = vi.fn(() => Promise.resolve());
    const spec = {
      area: 'test-area',
      name: 'restarted',
      direction: 'outbound' as const,
      open: (): Promise<undefined> => {
        opens.push(opens.length);
        return opens.length === 1 ? stale.promise : Promise.resolve(undefined);
      },
      closeLate,
      unavailable: () => new TestUnavailableError(),
    };
    const connection = await connections.start(spec);

    try {
      const failed = assert.rejects(connection.ensureOpen(), TestUnavailableError);
      await vi.advanceTimersByTimeAsync(0);
      connections.stop('test-area');
      await failed;

      const again = await connections.start(spec);
      await again.ensureOpen();
      assert.equal(opens.length, 2);
      assert.equal(again.isUp, true);

      stale.resolve(undefined);
      await vi.advanceTimersByTimeAsync(0);
      assert.equal(closeLate.mock.calls.length, 1);
      assert.equal(again.isUp, true);
    } finally {
      stale.resolve(undefined);
    }
  });

  test('[common-t1755] a required one that never opened is tried again in the background once it is down', async () => {
    vi.useFakeTimers();
    const state = { isDown: true, opens: 0 };
    const connection = await connections.start(lazySpec('main', state));
    await assert.rejects(connection.ensureOpen(), TestUnavailableError);
    // Its health check fails (the database is down): marked down, and tried again (nvl-t688).
    connection.report(new TestUnavailableError());
    assert.equal(connection.isUp, false);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(connection.isUp, true);
    assert.equal(state.opens, 2);
    // Opened now: down again, it is left to the library as before.
    connection.report(new TestUnavailableError());
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(state.opens, 2);
  });

  test('[common-t2146] an open that never settles is left after five deadlines, so the connection comes back', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    config.load({
      sources: [
        testTool.source(
          { CONNECTIONS_OPEN_TIMEOUT_MS: '50', CONNECTIONS_PROBE_TIMEOUT_MS: '100' },
          'env',
        ),
      ],
    });
    let opens = 0;
    const connection = await connections.start({
      ...lazySpec('main', { isDown: false, opens: 0 }),
      open: () => {
        opens += 1;
        return opens === 1 ? new Promise<void>(() => undefined) : Promise.resolve();
      },
    });
    const first = assert.rejects(connection.ensureOpen(), TestUnavailableError);
    await vi.advanceTimersByTimeAsync(50);
    await first;
    await vi.advanceTimersByTimeAsync(400);
    assert.equal(opens, 1);
    // No call needed: the background tries go on.
    await vi.advanceTimersByTimeAsync(5000);
    assert.equal(opens, 2);
    assert.equal(connection.isUp, true);
    await connection.ensureOpen();
    assert.equal(opens, 2);
  });

  test('[common-t2147] a required first use that fails is marked down, logged once and tried in the background', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const state = { isDown: true, opens: 0 };
    const connection = await connections.start(lazySpec('main', state));
    await assert.rejects(connection.ensureOpen(), TestUnavailableError);
    await assert.rejects(connection.ensureOpen(), TestUnavailableError);
    assert.equal(connection.isUp, false);
    assert.equal(lines.filter((l) => l.message === 'connection down').length, 1);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(5000);
    assert.equal(connection.isUp, true);
    assert.equal(state.opens, 3);
  });

  test('[common-t2148] a call during a background open shares it: a driver never makes a second client', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const second = Promise.withResolvers<undefined>();
    let opens = 0;
    const connection = await connections.start({
      ...lazySpec('main', { isDown: false, opens: 0 }),
      open: () => {
        opens += 1;
        return opens === 1 ? Promise.reject(new TestUnavailableError()) : second.promise;
      },
    });
    await assert.rejects(connection.ensureOpen(), TestUnavailableError);
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(opens, 2);
    const call = connection.ensureOpen();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(opens, 2);
    second.resolve(undefined);
    await call;
    assert.equal(connection.isUp, true);
  });

  test('[common-t2149] an open past its deadline fails with the error of its area, and the reason of the driver is logged', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ CONNECTIONS_OPEN_TIMEOUT_MS: '50' }, 'env')] });
    const result = Promise.withResolvers<undefined>();
    const connection = await connections.start({
      ...lazySpec('main', { isDown: false, opens: 0 }),
      open: () => result.promise,
    });
    const failed = testTool.rejectionOf(connection.ensureOpen());
    await vi.advanceTimersByTimeAsync(50);
    const error = await failed;
    assert.ok(error instanceof TestUnavailableError);
    const [cause] = error.$causes;
    assert.ok(cause instanceof ServiceUnavailableError);
    testMatch.like(cause.params, { op: 'open-timeout', timeoutMs: 50, connection: 'main' });
    const reason = new TestUnavailableError({ reason: 'dns' });
    result.reject(reason);
    await vi.advanceTimersByTimeAsync(0);
    const late = lines.find((l) => l.message === 'an open past its deadline failed');
    testMatch.like(late?.fields, { connection: 'main', timeoutMs: 50 });
  });

  test('[common-t2150] the first open at start may take longer than the hook that starts it', async () => {
    @Injectable()
    class SlowHost {
      @OnBootstrap()
      async connect(): Promise<void> {
        await connections.start({
          ...spec('slow', { isDown: false, opens: 0 }),
          open: () => new Promise<void>((resolve) => setTimeout(resolve, 300)),
          isEager: true,
        });
      }
    }
    const run = testTool.lifecycle([SlowHost], { hookTimeoutMs: 100 });
    await run.start();
    assert.equal(connections.find('test-area', 'slow')?.isUp, true);
    await run.stop();
  });

  test('[common-t2151] an optional connection that hangs in the bootstrap of an extension does not stop the start', async () => {
    logger.$testCapture();
    config.load({ sources: [testTool.source({ CONNECTIONS_PROBE_TIMEOUT_MS: '100' }, 'env')] });
    connections.markOptional('test-area', 'settings');
    lifecycleExtensions.add({
      name: 'test.Settings',
      attach: () => () => undefined,
      bootstrap: async () => {
        await connections.open({
          ...spec('settings', { isDown: false, opens: 0 }),
          open: () => new Promise<void>(() => undefined),
        });
      },
    });
    const run = testTool.lifecycle([], { hookTimeoutMs: 100 });
    await run.start();
    assert.equal(connections.find('test-area', 'settings')?.isUp, false);
    await run.stop();
  });

  test('[common-t1483] readiness counts an idle optional connection healthy without asking its server', async () => {
    const infra = testTool.infra();
    connections.markOptional('test-area', 'main');
    const connection = await connections.start(lazySpec('main', { isDown: false, opens: 0 }));
    let asked = 0;
    healthChecks.register({
      name: 'test-main',
      critical: false,
      connection,
      idleDetails: () => ({ held: ['OrderListener'] }),
      check: () => {
        asked += 1;
        return Promise.reject(new TestUnavailableError());
      },
    });
    const check = infra.checks.get('test-main');
    assert.ok(check !== undefined);
    testMatch.same(await check.check(new AbortController().signal), {
      status: 'UP',
      details: { connection: 'idle', held: ['OrderListener'] },
    });
    assert.equal(asked, 0);
    await connection.ensureOpen();
    await assert.rejects(check.check(new AbortController().signal), TestUnavailableError);
    assert.equal(asked, 1);
  });

  test('[common-t1819] readiness opens an idle required connection: a server that is down reads DOWN before the first call', async () => {
    const infra = testTool.infra();
    const state = { isDown: true, opens: 0 };
    const connection = await connections.start(lazySpec('main', state));
    assert.equal(connection.isIdle, true);
    let asked = 0;
    healthChecks.register({
      name: 'test-main',
      connection,
      check: () => {
        asked += 1;
        return Promise.resolve();
      },
    });
    const check = infra.checks.get('test-main');
    assert.ok(check !== undefined);
    await assert.rejects(check.check(new AbortController().signal), TestUnavailableError);
    assert.equal(state.opens, 1);
    assert.equal(asked, 0);
    state.isDown = false;
    await check.check(new AbortController().signal);
    assert.equal(asked, 1);
    assert.equal(connection.isIdle, false);
  });

  test('[common-t1484] an inbound user of an outbound connection is a developer error; an optional first use that fails marks it down', async () => {
    const outbound = connections.register(
      lazySpec('out', { isDown: false, opens: 0 }, { direction: 'outbound' }),
    );
    assert.equal(
      testTool.codeOf(() => {
        outbound.use('OrderListener', 'inbound');
      }),
      'leyyo.core.connections.inbound-on-outbound',
    );
    assert.equal(
      testTool.codeOf(() => {
        outbound.assertInbound('HeldListener');
      }),
      'leyyo.core.connections.inbound-on-outbound',
    );
    outbound.use('OrderProducer', 'outbound');
    assert.equal(outbound.hasInbound, false);
    vi.useFakeTimers();
    logger.$testCapture();
    connections.markOptional('test-area', 'cache');
    const state = { isDown: true, opens: 0 };
    const optional = await connections.start(lazySpec('cache', state));
    assert.equal(state.opens, 0);
    await assert.rejects(optional.ensureOpen(), TestUnavailableError);
    assert.equal(optional.isUp, false);
    // Known down: the next use fails at once, the background tries open it.
    await assert.rejects(optional.ensureOpen(), TestUnavailableError);
    assert.equal(state.opens, 1);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(optional.isUp, true);
    await optional.ensureOpen();
    assert.equal(state.opens, 2);
  });

  test('[common-t1668] a connection left for its first use is logged at start, and its first open once', async () => {
    const lines = logger.$testCapture();
    const state = { isDown: true, opens: 0 };
    const connection = await connections.start(lazySpec('mail', state, { direction: 'outbound' }));
    await connections.start(lazySpec('eager', { isDown: false, opens: 0 }, { isEager: true }));
    const left = lines.filter((l) => l.message === 'connection left for its first use');
    assert.equal(left.length, 1);
    testMatch.like(left[0]?.fields, {
      area: 'test-area',
      connection: 'mail',
      direction: 'outbound',
      required: true,
    });
    assert.equal(left[0]?.level, 'info');
    await assert.rejects(connection.ensureOpen(), TestUnavailableError);
    state.isDown = false;
    await Promise.all([connection.ensureOpen(), connection.ensureOpen()]);
    await connection.ensureOpen();
    const opened = lines.filter((l) => l.message === 'connection opened on its first use');
    assert.equal(opened.length, 1);
    testMatch.like(opened[0]?.fields, { area: 'test-area', connection: 'mail' });
  });
});

describe('restore of what waited for a connection', () => {
  /** An optional connection that is down; its restore fails with `state.restoreError` while set. */
  async function downWithRestore(state: {
    isDown: boolean;
    opens: number;
    restores: number;
    restoreError?: Error | undefined;
  }) {
    connections.markOptional('test-area', 'cache');
    return connections.open({
      ...spec('cache', state),
      restore: () => {
        state.restores += 1;
        return state.restoreError === undefined
          ? Promise.resolve()
          : Promise.reject(state.restoreError);
      },
    });
  }

  test('[common-t1622] runs once the connection is back, by a probe or by an operation', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const state = { isDown: true, opens: 0, restores: 0 };
    const connection = await downWithRestore(state);
    assert.equal(state.restores, 0);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(connection.isUp, true);
    assert.equal(state.restores, 1);
    assert.equal(connection.isRestoring, false);
    // Down after an operation, back after another: the restore runs again, no probe needed.
    connection.report(new TestUnavailableError());
    connection.report();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(state.restores, 2);
    // An operation that succeeds while it is up restores nothing.
    connection.report();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(state.restores, 2);
  });

  test('[common-t1623] a restore that fails with any error is run again with backoff, logged once, and the check is DOWN meanwhile', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const infra = testTool.infra();
    const state = {
      isDown: true,
      opens: 0,
      restores: 0,
      restoreError: new Error('subscribe refused') as Error | undefined,
    };
    const connection = await downWithRestore(state);
    healthChecks.register({
      name: 'test-cache',
      critical: false,
      connection,
      check: () => Promise.resolve({ status: 'UP', details: { waiting: ['OrderListener'] } }),
    });
    const check = infra.checks.get('test-cache');
    assert.ok(check !== undefined);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(connection.isUp, true);
    assert.equal(connection.isRestoring, true);
    testMatch.same(await check.check(new AbortController().signal), {
      status: 'DOWN',
      details: { waiting: ['OrderListener'], connection: 'restoring' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    assert.equal(state.restores, 3);
    state.restoreError = undefined;
    await vi.advanceTimersByTimeAsync(4000);
    assert.equal(state.restores, 4);
    assert.equal(connection.isRestoring, false);
    testMatch.same(await check.check(new AbortController().signal), {
      status: 'UP',
      details: { waiting: ['OrderListener'] },
    });
    testMatch.same(
      lines.map((l) => l.message),
      ['connection down', 'connection back', 'connection restore failed', 'connection restored'],
    );
  });

  test('[common-t1624] an unavailable error of the restore marks the connection down; its return runs it again', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const state = {
      isDown: true,
      opens: 0,
      restores: 0,
      restoreError: new TestUnavailableError() as Error | undefined,
    };
    const connection = await downWithRestore(state);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(state.restores, 1);
    assert.equal(connection.isUp, false);
    assert.equal(connection.isRestoring, true);
    state.restoreError = undefined;
    await vi.advanceTimersByTimeAsync(2000);
    assert.equal(connection.isUp, true);
    assert.equal(state.restores, 2);
    assert.equal(connection.isRestoring, false);
  });

  test('[common-t1625] stopping the area stops the runs of a failed restore', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const state = {
      isDown: true,
      opens: 0,
      restores: 0,
      restoreError: new Error('subscribe refused') as Error | undefined,
    };
    await downWithRestore(state);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(state.restores, 1);
    connections.stop('test-area');
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(state.restores, 1);
  });

  test('[common-t1629] listeners of the return run beside the restore, each retried on its own; isRestoring waits for all', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const state = { isDown: true, opens: 0, restores: 0 };
    const connection = await downWithRestore(state);
    const runs = { first: 0, second: 0 };
    let secondError: Error | undefined = new Error('index refused');
    connection.onRestore(() => {
      runs.first += 1;
      return Promise.resolve();
    });
    connection.onRestore(() => {
      runs.second += 1;
      return secondError === undefined ? Promise.resolve() : Promise.reject(secondError);
    });
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    testMatch.same([state.restores, runs.first, runs.second], [1, 1, 1]);
    // The second failed: the connection still restores, only the second runs again.
    assert.equal(connection.isRestoring, true);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    testMatch.same([state.restores, runs.first, runs.second], [1, 1, 3]);
    secondError = undefined;
    await vi.advanceTimersByTimeAsync(4000);
    testMatch.same([state.restores, runs.first, runs.second], [1, 1, 4]);
    assert.equal(connection.isRestoring, false);
    // Back again after it went down: every listener runs again.
    connection.report(new TestUnavailableError());
    connection.report();
    await vi.advanceTimersByTimeAsync(0);
    testMatch.same([state.restores, runs.first, runs.second], [2, 2, 5]);
  });

  test('[common-t1630] a listener runs only on a return; its unsubscribe removes it, an unavailable error marks the connection down', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const state = { isDown: false, opens: 0 };
    connections.markOptional('test-area', 'cache');
    const connection = await connections.open(spec('cache', state));
    let runs = 0;
    let error: Error | undefined = new TestUnavailableError();
    const off = connection.onRestore(() => {
      runs += 1;
      return error === undefined ? Promise.resolve() : Promise.reject(error);
    });
    // Added while it is up: nothing to put back.
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(runs, 0);
    connection.report(new TestUnavailableError());
    connection.report();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(runs, 1);
    assert.equal(connection.isUp, false);
    error = undefined;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(connection.isUp, true);
    assert.equal(runs, 2);
    off();
    off();
    connection.report(new TestUnavailableError());
    connection.report();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(runs, 2);
    assert.equal(connection.isRestoring, false);
  });

  test('[common-t1631] stopping the area removes the listeners and stops their runs', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const state = { isDown: true, opens: 0 };
    connections.markOptional('test-area', 'cache');
    const connection = await connections.open(spec('cache', state));
    let runs = 0;
    connection.onRestore(() => {
      runs += 1;
      return Promise.reject(new Error('index refused'));
    });
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(runs, 1);
    connections.stop('test-area');
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(runs, 1);
    // Opened again: the listener is gone, a return runs nothing.
    const again = await connections.open(spec('cache', state));
    again.report(new TestUnavailableError());
    again.report();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(runs, 1);
    assert.equal(again.isRestoring, false);
  });
});

describe('the waits of the start tries (nvl-1047)', () => {
  test('[common-t2131] CONNECTIONS_START_MAX_WAIT_MS caps the waits between the start tries; by default 9 tries wait at most 4 s each', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const waits: unknown[] = [];
    const proto = Logger.prototype as unknown as { readonly warn: unknown };
    const logged = vi.spyOn(proto, 'warn', 'get').mockReturnValue((...args: unknown[]) => {
      const extra = args[2] as { waitMs?: unknown } | undefined;
      waits.push(extra?.waitMs);
    });
    onTestFinished(() => {
      logged.mockRestore();
    });
    const gone = { isDown: true, opens: 0 };
    const failing = testTool.rejectionOf(
      connections.start({ ...spec('gone', gone), isEager: true }),
    );
    await vi.advanceTimersByTimeAsync(40_000);
    assert.ok((await failing) instanceof TestUnavailableError);
    assert.equal(gone.opens, 9);
    assert.equal(waits.length, 8);
    assert.ok(
      waits.every((w) => typeof w === 'number' && w <= 4000),
      String(waits),
    );
    await testResets.$testRun();
    waits.length = 0;
    config.load({
      sources: [
        testTool.source({ CONNECTIONS_START_TRIES: '4', CONNECTIONS_START_MAX_WAIT_MS: '600' }),
      ],
    });
    const short = { isDown: true, opens: 0 };
    const fails = testTool.rejectionOf(
      connections.start({ ...spec('short', short), isEager: true }),
    );
    await vi.advanceTimersByTimeAsync(5_000);
    assert.ok((await fails) instanceof TestUnavailableError);
    assert.equal(short.opens, 4);
    assert.ok(
      waits.every((w) => typeof w === 'number' && w >= 300 && w <= 600),
      String(waits),
    );
  });
});

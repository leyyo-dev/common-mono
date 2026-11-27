import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  config,
  closing,
  ConnectionDirectionItems,
  healthChecks,
  setupChecks,
  connections,
  DeveloperError,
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

  test('[common-t1483] readiness counts an idle connection healthy without asking its server', async () => {
    const infra = testTool.infra();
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
});

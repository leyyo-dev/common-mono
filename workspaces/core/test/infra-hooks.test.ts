import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  drainNeeds,
  healthChecks,
  metricFactory,
  testResets,
  type HealthCheckSpec,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

/** A check that answers at once. */
function checkOf(name: string): HealthCheckSpec {
  return { name, critical: false, check: () => Promise.resolve() };
}

describe('healthChecks', () => {
  test('[common-t781] registers without a backend, does nothing and is ready', async () => {
    healthChecks.register(checkOf('sql-main'));
    assert.equal(healthChecks.isOn, false);
    assert.equal(healthChecks.has('sql-main'), true);
    assert.equal(healthChecks.has('sql-other'), false);
    assert.equal(await healthChecks.isReady(), true);
  });

  test('[common-t782] hands the earlier checks to the backend and forwards the later ones', () => {
    healthChecks.register(checkOf('sql-main'));
    const infra = testTool.infra();
    assert.equal(healthChecks.isOn, true);
    healthChecks.register(checkOf('cache-main'));
    assert.deepEqual([...infra.checks.keys()], ['sql-main', 'cache-main']);
  });

  test('[common-t783] is ready while the report is UP or DEGRADED', async () => {
    const infra = testTool.infra();
    assert.equal(await healthChecks.isReady(), true);
    infra.status = 'DEGRADED';
    assert.equal(await healthChecks.isReady(), true);
    infra.status = 'DOWN';
    assert.equal(await healthChecks.isReady(), false);
  });

  test('[common-t784] refuses a name that is not kebab-case and a repeated one', () => {
    assert.equal(
      testTool.codeOf(() => {
        healthChecks.register(checkOf('Sql_Main'));
      }),
      'leyyo.core.health-checks.invalid-name',
    );
    healthChecks.register(checkOf('sql-main'));
    assert.equal(
      testTool.codeOf(() => {
        healthChecks.register(checkOf('sql-main'));
      }),
      'leyyo.core.health-checks.duplicate',
    );
  });

  test('[common-t785] takes the same backend again, refuses another one', () => {
    const backend = { register: () => undefined, check: () => Promise.resolve({ status: 'UP' }) };
    healthChecks.use(backend);
    healthChecks.use(backend);
    assert.equal(
      testTool.codeOf(() => {
        healthChecks.use({ ...backend });
      }),
      'leyyo.core.health-checks.taken',
    );
  });

  test('[common-t1389] a check that ignores its signal still gives up with its reason when the signal aborts', async () => {
    const infra = testTool.infra();
    let isDone = false;
    healthChecks.register({
      name: 'stuck-main',
      // A driver that ignores the signal and never answers.
      check: () => new Promise<void>(() => undefined),
    });
    const spec = infra.checks.get('stuck-main');
    assert.ok(spec);
    const reason = new Error('out of time');
    const aborted = new AbortController();
    aborted.abort(reason);
    await assert.rejects(spec.check(aborted.signal), (e: unknown) => e === reason);
    const later = new AbortController();
    const running = spec.check(later.signal).finally(() => {
      isDone = true;
    });
    await Promise.resolve();
    assert.equal(isDone, false);
    later.abort(reason);
    await assert.rejects(running, (e: unknown) => e === reason);
  });

  test('[common-t1390] a check answers as it did without an abort: its value, or its error, thrown or rejected', async () => {
    const infra = testTool.infra();
    const failure = new Error('down');
    healthChecks.register({ name: 'up-main', check: () => Promise.resolve({ status: 'UP' }) });
    healthChecks.register({
      name: 'down-main',
      check: () => {
        throw failure;
      },
    });
    const signal = new AbortController().signal;
    assert.deepEqual(await infra.checks.get('up-main')?.check(signal), { status: 'UP' });
    await assert.rejects(
      infra.checks.get('down-main')?.check(signal) ?? Promise.resolve(),
      (e: unknown) => e === failure,
    );
  });

  test('[common-t786] $testReset forgets the checks and unplugs the backend', () => {
    testTool.infra();
    healthChecks.register(checkOf('sql-main'));
    healthChecks.$testReset();
    assert.equal(healthChecks.isOn, false);
    assert.equal(healthChecks.has('sql-main'), false);
  });
});

describe('metricFactory', () => {
  const spec = { name: 'orders_total', help: 'Orders', labelNames: ['channel'] };

  test('[common-t787] creates metrics without a backend that measure nothing', () => {
    const counter = metricFactory.createCounter(spec);
    counter.inc({ channel: 'web' });
    assert.equal(metricFactory.isOn, false);
    const infra = testTool.infra();
    // Created in the backend when it is plugged in; the earlier value is lost.
    assert.deepEqual(infra.metrics.get('orders_total')?.calls, []);
    counter.inc({ channel: 'web' }, 2);
    assert.deepEqual(infra.metrics.get('orders_total')?.calls, [
      { op: 'inc', labels: { channel: 'web' }, value: 2 },
    ]);
  });

  test('[common-t1942] collect reads the backend: none without one or without collect', async () => {
    testMatch.same(await metricFactory.collect(), []);
    const snapshot = [
      { kind: 'counter' as const, name: 'orders_total', help: 'Orders', samples: [] },
    ];
    const noop = { inc: () => undefined, dec: () => undefined, observe: () => undefined };
    metricFactory.use({
      createCounter: () => noop,
      createHistogram: () => noop,
      createGauge: () => noop,
      collect: () => Promise.resolve(snapshot),
    });
    testMatch.same(await metricFactory.collect(), snapshot);
  });

  test('[common-t788] forwards counters, histograms and gauges to the plugged backend', () => {
    const infra = testTool.infra();
    metricFactory.createCounter(spec).inc({ channel: 'web' });
    metricFactory
      .createHistogram({ name: 'orders_duration_seconds', help: 'Took', labelNames: [] })
      .observe({}, 0.5);
    const gauge = metricFactory.createGauge({ name: 'carts', help: 'Open', labelNames: [] });
    gauge.inc({});
    gauge.dec({}, 1);
    assert.deepEqual(
      [...infra.metrics.values()].map((m) => [m.kind, m.spec.name, m.calls.map((c) => c.op)]),
      [
        ['counter', 'orders_total', ['inc']],
        ['histogram', 'orders_duration_seconds', ['observe']],
        ['gauge', 'carts', ['inc', 'dec']],
      ],
    );
  });

  test('[common-t789] refuses a name or a label that is not snake_case, and a repeated name', () => {
    assert.equal(
      testTool.codeOf(() => metricFactory.createCounter({ ...spec, name: 'ordersTotal' })),
      'leyyo.core.metric-factory.invalid-name',
    );
    assert.equal(
      testTool.codeOf(() => metricFactory.createCounter({ ...spec, labelNames: ['Channel'] })),
      'leyyo.core.metric-factory.invalid-name',
    );
    metricFactory.createCounter(spec);
    assert.equal(
      testTool.codeOf(() => metricFactory.createHistogram(spec)),
      'leyyo.core.metric-factory.duplicate',
    );
  });

  test('[common-t790] takes the same backend again, refuses another one', () => {
    const counter = { inc: () => undefined };
    const backend = {
      createCounter: () => counter,
      createHistogram: () => ({ observe: () => undefined }),
      createGauge: () => ({ ...counter, dec: () => undefined }),
    };
    metricFactory.use(backend);
    metricFactory.use(backend);
    assert.equal(
      testTool.codeOf(() => {
        metricFactory.use({ ...backend });
      }),
      'leyyo.core.metric-factory.taken',
    );
  });

  test('[common-t791] $testReset forgets the metrics and unplugs the backend', () => {
    testTool.infra();
    metricFactory.createCounter(spec);
    metricFactory.$testReset();
    assert.equal(metricFactory.isOn, false);
    // The name is free again.
    metricFactory.createCounter(spec);
  });
});

describe('drainNeeds', () => {
  test('[common-t792] hands the earlier needs to the backend and forwards the later ones', () => {
    drainNeeds.need('scheduler', 60_000);
    drainNeeds.need('scheduler', 30_000);
    assert.equal(drainNeeds.isOn, false);
    const infra = testTool.infra();
    drainNeeds.need('queue', 5_000);
    assert.equal(drainNeeds.isOn, true);
    assert.deepEqual(Object.fromEntries(infra.needs), { scheduler: 30_000, queue: 5_000 });
  });

  test('[common-t793] takes the same backend again, refuses another one', () => {
    const backend = { need: () => undefined };
    drainNeeds.use(backend);
    drainNeeds.use(backend);
    assert.equal(
      testTool.codeOf(() => {
        drainNeeds.use({ need: () => undefined });
      }),
      'leyyo.core.drain-needs.taken',
    );
  });

  test('[common-t794] $testReset forgets the needs and unplugs the backend', () => {
    testTool.infra();
    drainNeeds.need('scheduler', 1_000);
    drainNeeds.$testReset();
    assert.equal(drainNeeds.isOn, false);
    const told: string[] = [];
    drainNeeds.use({ need: (owner) => told.push(owner) });
    assert.deepEqual(told, []);
  });
});

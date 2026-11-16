import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  drainNeeds,
  healthChecks,
  metricFactory,
  testResets,
  type HealthCheckSpec,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

/** A check that answers at once. */
function checkOf(name: string): HealthCheckSpec {
  return { name, critical: false, check: () => Promise.resolve() };
}

describe('[51.1] healthChecks', () => {
  test('[51.1.1] registers without a backend, does nothing and is ready', async () => {
    healthChecks.register(checkOf('sql-main'));
    assert.equal(healthChecks.isOn, false);
    assert.equal(healthChecks.has('sql-main'), true);
    assert.equal(healthChecks.has('sql-other'), false);
    assert.equal(await healthChecks.isReady(), true);
  });

  test('[51.1.2] hands the earlier checks to the backend and forwards the later ones', () => {
    healthChecks.register(checkOf('sql-main'));
    const infra = testTool.infra();
    assert.equal(healthChecks.isOn, true);
    healthChecks.register(checkOf('cache-main'));
    assert.deepEqual([...infra.checks.keys()], ['sql-main', 'cache-main']);
  });

  test('[51.1.3] is ready while the report is UP or DEGRADED', async () => {
    const infra = testTool.infra();
    assert.equal(await healthChecks.isReady(), true);
    infra.status = 'DEGRADED';
    assert.equal(await healthChecks.isReady(), true);
    infra.status = 'DOWN';
    assert.equal(await healthChecks.isReady(), false);
  });

  test('[51.1.4] refuses a name that is not kebab-case and a repeated one', () => {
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

  test('[51.1.5] takes the same backend again, refuses another one', () => {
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

  test('[51.1.6] $testReset forgets the checks and unplugs the backend', () => {
    testTool.infra();
    healthChecks.register(checkOf('sql-main'));
    healthChecks.$testReset();
    assert.equal(healthChecks.isOn, false);
    assert.equal(healthChecks.has('sql-main'), false);
  });
});

describe('[51.2] metricFactory', () => {
  const spec = { name: 'orders_total', help: 'Orders', labelNames: ['channel'] };

  test('[51.2.1] creates metrics without a backend that measure nothing', () => {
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

  test('[51.2.2] forwards counters, histograms and gauges to the plugged backend', () => {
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

  test('[51.2.3] refuses a name or a label that is not snake_case, and a repeated name', () => {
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

  test('[51.2.4] takes the same backend again, refuses another one', () => {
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

  test('[51.2.5] $testReset forgets the metrics and unplugs the backend', () => {
    testTool.infra();
    metricFactory.createCounter(spec);
    metricFactory.$testReset();
    assert.equal(metricFactory.isOn, false);
    // The name is free again.
    metricFactory.createCounter(spec);
  });
});

describe('[51.3] drainNeeds', () => {
  test('[51.3.1] hands the earlier needs to the backend and forwards the later ones', () => {
    drainNeeds.need('scheduler', 60_000);
    drainNeeds.need('scheduler', 30_000);
    assert.equal(drainNeeds.isOn, false);
    const infra = testTool.infra();
    drainNeeds.need('queue', 5_000);
    assert.equal(drainNeeds.isOn, true);
    assert.deepEqual(Object.fromEntries(infra.needs), { scheduler: 30_000, queue: 5_000 });
  });

  test('[51.3.2] takes the same backend again, refuses another one', () => {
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

  test('[51.3.3] $testReset forgets the needs and unplugs the backend', () => {
    testTool.infra();
    drainNeeds.need('scheduler', 1_000);
    drainNeeds.$testReset();
    assert.equal(drainNeeds.isOn, false);
    const told: string[] = [];
    drainNeeds.use({ need: (owner) => told.push(owner) });
    assert.deepEqual(told, []);
  });
});

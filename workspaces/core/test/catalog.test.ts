import { afterEach, beforeEach, describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  catalog,
  DeveloperError,
  developerWarnings,
  Field,
  Fqn,
  Injectable,
  registry,
  Suppress,
  Container,
  container as globalContainer,
  defineUnit,
  lazyEntry,
  Lifecycle,
  MultipleError,
  logger,
  Registry,
  UnitLoadError,
  type AnyClass,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** A container that sees only the named classes, and a lifecycle over it. */
function setup(...names: string[]) {
  const container = new Container({ classes: (cls: AnyClass) => names.includes(cls.name) });
  const lifecycle = new Lifecycle({ container, registry: new Registry() });
  return { container, lifecycle, options: { container, lifecycle } };
}

const greeterModule = () => import('./fixtures/unit-greeter.ts');

describe('catalog and loading', () => {
  test('[common-t294] knows the entries of a unit before anything is loaded', () => {
    const unit = defineUnit('unit-test.catalog.Known', {
      entries: { 'unit-test.catalog.known.Thing': () => Promise.resolve() },
    });
    assert.equal(catalog.unitOf('unit-test.catalog.known.Thing'), unit);
    assert.ok(catalog.units.includes(unit));
    assert.equal(unit.state, 'defined');
    testMatch.same(unit.entries, ['unit-test.catalog.known.Thing']);
    assert.throws(
      () =>
        defineUnit('unit-test.catalog.Other', {
          entries: { 'unit-test.catalog.known.Thing': () => Promise.resolve() },
        }),
      { message: /unit-test\.catalog\.known\.Thing is listed by units/ },
    );
    assert.throws(
      () =>
        defineUnit('unit-test.catalog.Bad', { entries: { 'not a name': () => Promise.resolve() } }),
      { message: /Invalid entry FQN "not a name"/ },
    );
  });

  test('[common-t295] a unit loaded before the start joins the start', async () => {
    const { greeterLog, GREETING, Greeter } = await greeterModule();
    greeterLog.length = 0;
    const unit = defineUnit('unit-test.catalog.Early', {
      entries: { 'unit-test.greeter.Greeter': greeterModule },
      setup(scope) {
        scope.provide(GREETING, { useValue: 'early' });
      },
    });
    const { container, lifecycle, options } = setup('Greeter');
    await unit.load(options);
    assert.equal(unit.state, 'ready');
    testMatch.same(greeterLog, []);
    await lifecycle.start();
    testMatch.same(greeterLog, ['bootstrap early']);
    assert.equal(container.get(Greeter).greeting, 'early');
    await lifecycle.stop();
    testMatch.same(greeterLog, ['bootstrap early', 'shutdown greeter']);
  });

  test('[common-t296] a unit loaded while running resolves its providers and runs its hooks at once', async () => {
    const lateModule = () => import('./fixtures/unit-late.ts');
    const unit = defineUnit('unit-test.catalog.Late', {
      entries: { 'unit-test.late.LateGreeter': lateModule },
      async setup(scope) {
        const { LATE_VALUE } = await lateModule();
        scope.provide(LATE_VALUE, { useFactory: () => Promise.resolve('late') });
      },
    });
    const { container, lifecycle, options } = setup('LateGreeter');
    await lifecycle.start();
    assert.equal(container.isLocked, true);
    const target = await catalog.resolve('unit-test.late.LateGreeter', options);
    const { lateLog } = await lateModule();
    assert.equal(unit.state, 'ready');
    testMatch.same(lateLog, ['bootstrap late']);
    assert.equal(container.isResolved(target as AnyClass), true);
    await lifecycle.stop();
    testMatch.same(lateLog, ['bootstrap late', 'shutdown late']);
  });

  test('[common-t1883] a container given its own class list sees the classes a unit brings', async () => {
    const listedModule = () => import('./fixtures/unit-listed.ts');
    defineUnit('unit-test.catalog.Listed', {
      entries: { 'unit-test.listed.ListedShop': listedModule },
    });
    // As testTool.lifecycle([...]) or an application's own list: neither class is in it.
    const container = new Container({ classes: [] });
    const lifecycle = new Lifecycle({ container, registry: new Registry() });
    await lifecycle.start();
    const target = await catalog.resolve('unit-test.listed.ListedShop', { container, lifecycle });
    const shop = container.get(target as AnyClass) as { prices: { of(): number } };
    assert.equal(shop.prices.of(), 450);
    await lifecycle.stop();
  });

  test('[common-t297] loads dependencies first and shares one load between callers', async () => {
    const order: string[] = [];
    const base = defineUnit('unit-test.catalog.Base', {
      entries: {
        'unit-test.catalog.base.Item': () => {
          order.push('base');
          return Promise.resolve();
        },
      },
    });
    const top = defineUnit('unit-test.catalog.Top', {
      deps: [() => base],
      entries: {
        'unit-test.catalog.top.Item': () => {
          order.push('top');
          return Promise.resolve();
        },
      },
    });
    const { options } = setup();
    const first = top.load(options);
    assert.equal(top.load(options), first);
    // base's entry defines no target, so base fails and top stops before importing its entries.
    const error = await testTool.rejectionOf(first);
    assert.equal((error as DeveloperError).code, 'leyyo.core.unit.entry-missing');
    testMatch.same(order, ['base']);
    assert.equal(base.state, 'failed');
    assert.equal(top.state, 'failed');
  });

  test('[common-t2248] an entry a bundler renamed (X2) is named as such, with keepNames as the fix (nvl-1055)', async () => {
    const unit = defineUnit('unit-test.catalog.Bundled', {
      entries: {
        'unit-test.catalog.RentalsController': () => {
          // As esbuild without keepNames emits it: the class takes the renamed variable's name,
          // and @Fqn(FQN) adds that name.
          @Fqn('unit-test.catalog.RentalsController2')
          class RentalsController2 {}
          assert.ok(RentalsController2);
          return Promise.resolve();
        },
      },
    });
    const { options } = setup();
    const error = await testTool.rejectionOf(unit.load(options));
    testMatch.like(error, {
      code: 'leyyo.core.unit.entry-missing',
      params: {
        fqn: 'unit-test.catalog.RentalsController',
        defined: 'unit-test.catalog.RentalsController2',
      },
    });
    assert.match(
      (error as DeveloperError).message,
      /a bundler renamed the class \(esbuild without keepNames\)/,
    );
    assert.match(String((error as DeveloperError).params['fix']), /keepNames: true/);
  });

  test('[common-t1696] defining a unit calls none of its deps; only its load does', async () => {
    let calls = 0;
    const base = defineUnit('unit-test.catalog.QuietBase', { entries: {} });
    const top = defineUnit('unit-test.catalog.QuietTop', {
      deps: [
        () => {
          calls += 1;
          return base;
        },
      ],
      entries: {},
    });
    assert.equal(calls, 0);
    assert.equal(base.state, 'defined');
    const { options } = setup();
    await top.load(options);
    assert.equal(calls, 1);
    assert.equal(base.state, 'ready');
  });

  test('[common-t298] resolve() rejects an FQN that no unit lists', async () => {
    const error = await testTool.rejectionOf(catalog.resolve('unit-test.catalog.Nowhere'));
    assert.equal((error as DeveloperError).code, 'leyyo.core.catalog.unknown-entry');
  });
});

describe('failures', () => {
  test('[common-t299] a failing hook hides the unit, shuts down what it created, and a retry works', async () => {
    const brokenModule = () => import('./fixtures/unit-broken.ts');
    const unit = defineUnit('unit-test.catalog.Broken', {
      entries: {
        'unit-test.broken.Pool': brokenModule,
        'unit-test.broken.Broken': brokenModule,
      },
    });
    const { container, lifecycle, options } = setup('Pool', 'Broken');
    await lifecycle.start();
    const error = await testTool.rejectionOf(unit.load(options));
    assert.ok(error instanceof UnitLoadError);
    assert.equal(error.message, 'Unit unit-test.catalog.Broken could not be loaded');
    assert.equal(unit.state, 'failed');
    const { brokenLog, brokenSwitch, Broken } = await brokenModule();
    testMatch.same(brokenLog, ['pool closed']);
    assert.equal(container.has(Broken), false);

    brokenSwitch.shouldFail = false;
    await unit.load(options);
    assert.equal(unit.state, 'ready');
    assert.equal(container.has(Broken), true);
    testMatch.same(brokenLog, ['pool closed', 'broken started']);
  });

  test('[common-t300] an entry whose module defines no target with its FQN fails the load', async () => {
    const unit = defineUnit('unit-test.catalog.Plain', {
      entries: { 'unit-test.plain.Value': () => import('./fixtures/unit-plain.ts') },
    });
    const error = await testTool.rejectionOf(unit.load(setup().options));
    assert.equal((error as DeveloperError).code, 'leyyo.core.unit.entry-missing');
  });

  test('[common-t301] reports units that depend on each other', async () => {
    const left = defineUnit('unit-test.catalog.Left', {
      deps: [() => right],
      entries: {},
    });
    const right = defineUnit('unit-test.catalog.Right', {
      deps: [() => left],
      entries: {},
    });
    const error = await testTool.rejectionOf(left.load(setup().options));
    assert.equal((error as DeveloperError).code, 'leyyo.core.unit.cycle');
  });

  test('[common-t302] refuses to load after the application stopped', async () => {
    const unit = defineUnit('unit-test.catalog.TooLate', { entries: {} });
    const { lifecycle, options } = setup();
    await lifecycle.start();
    await lifecycle.stop();
    const error = await testTool.rejectionOf(unit.load(options));
    assert.equal((error as DeveloperError).code, 'leyyo.core.unit.lifecycle-busy');
  });

  test('[common-t303] wraps an import failure', async () => {
    const unit = defineUnit('unit-test.catalog.Missing', {
      entries: { 'unit-test.missing.Thing': () => Promise.reject(new Error('module not found')) },
    });
    const error = await testTool.rejectionOf(unit.load(setup().options));
    assert.ok(error instanceof UnitLoadError);
  });

  test('[common-t304] a unit that keeps failing keeps a bounded number of reports; the rest is counted and logged', async () => {
    const unit = defineUnit('unit-test.catalog.Retried', {
      entries: { 'unit-test.retried.Failing': () => import('./fixtures/unit-retried.ts') },
    });
    const container = new Container({ classes: (cls: AnyClass) => cls.name === 'Failing' });
    const lifecycle = new Lifecycle({ container, registry: new Registry(), maxUnitReports: 5 });
    const lines = logger.$testCapture();
    try {
      await lifecycle.start();
      const started = lifecycle.reports.length;
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await testTool.rejectionOf(unit.load({ container, lifecycle }));
      }
      assert.equal(lifecycle.reports.length, started + 5);
      assert.ok(lifecycle.droppedReports > 15);
      assert.equal(lines.filter((l) => l.message === 'lifecycle unit reports dropped').length, 1);
      // The stop's reports are kept beside them.
      const stopped = await lifecycle.stop();
      assert.equal(lifecycle.reports.length, started + 5 + stopped.length);
    } finally {
      logger.$testReset();
    }
  });
});

describe('lazy entries', () => {
  const lazyModule = () => import('./fixtures/unit-lazy.ts');
  type LazyReports = InstanceType<Awaited<ReturnType<typeof lazyModule>>['LazyReports']>;
  // One unit lists the fixture's entries: an entry belongs to one unit.
  defineUnit('unit-test.catalog.Lazy', {
    entries: { 'unit-test.lazy.LazyReports': lazyModule, 'unit-test.lazy.Value': lazyModule },
  });
  // Earlier tests started applications: a lazy entry is checked by the next start only after a reset.
  beforeEach(() => {
    catalog.$testReset();
  });
  afterEach(() => {
    catalog.$testReset();
  });

  test('[common-t1476] loads the class of an entry and its instance, typed, without a cast', async () => {
    const reports = lazyEntry<LazyReports>('unit-test.lazy.LazyReports');
    assert.equal(reports.fqn, 'unit-test.lazy.LazyReports');
    const { LazyReports } = await lazyModule();
    assert.equal(await reports.load(), LazyReports);
    const instance = await reports.get();
    assert.equal(instance.monthly('2026-11'), 'report of 2026-11');
    assert.equal(instance, globalContainer.get(LazyReports));
    const value = lazyEntry<string>('unit-test.lazy.Value');
    const error = await testTool.rejectionOf(value.load());
    assert.equal((error as DeveloperError).code, 'leyyo.core.catalog.not-a-class');
  });

  test('[common-t1477] get(container) takes the instance from the given container', async () => {
    const { container } = setup('LazyReports');
    const reports = lazyEntry<LazyReports>('unit-test.lazy.LazyReports');
    const instance = await reports.get(container);
    const { LazyReports } = await lazyModule();
    assert.equal(instance, container.get(LazyReports));
    assert.notEqual(instance, new Container({ classes: () => true }).get(LazyReports));
  });

  test('[common-t1478] a lazy entry made before the start that no unit lists fails the start', async () => {
    lazyEntry<LazyReports>('unit-test.lazy.LazyReports');
    lazyEntry<LazyReports>('unit-test.lazy.LazyTypo');
    const { lifecycle } = setup();
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.equal((error as DeveloperError).code, 'leyyo.core.catalog.unknown-entry');
    assert.equal((error as DeveloperError).message, 'No unit lists unit-test.lazy.LazyTypo');
    testMatch.like((error as DeveloperError).params, { fqn: 'unit-test.lazy.LazyTypo' });

    catalog.$testReset();
    lazyEntry<LazyReports>('unit-test.lazy.First');
    lazyEntry<LazyReports>('unit-test.lazy.Second');
    const several = await testTool.rejectionOf(setup().lifecycle.start());
    assert.ok(several instanceof MultipleError);
    assert.equal(several.items.length, 2);

    // A known entry passes the start.
    catalog.$testReset();
    lazyEntry<LazyReports>('unit-test.lazy.LazyReports');
    const started = setup();
    await started.lifecycle.start();
    await started.lifecycle.stop();
  });

  test('[common-t1479] a lazy entry made after the start is checked at its first use', async () => {
    const { lifecycle } = setup();
    await lifecycle.start();
    const late = lazyEntry<LazyReports>('unit-test.lazy.LateTypo');
    const next = setup();
    // Made after a start, it is not held for another one.
    await next.lifecycle.start();
    const error = await testTool.rejectionOf(late.get());
    assert.equal((error as DeveloperError).code, 'leyyo.core.catalog.unknown-entry');
    await next.lifecycle.stop();
    await lifecycle.stop();
  });
});

describe('checks of the classes a unit loads after the start', () => {
  const checkedModule = () => import('./fixtures/unit-checked.ts');
  const refusedModule = () => import('./fixtures/unit-refused.ts');
  afterEach(() => {
    catalog.$testReset();
  });

  test('[common-t1523] gives the listeners the classes of a unit loaded after the start, before its hooks run', async () => {
    const events: { unit: string; classes: string[]; hooks: string[] }[] = [];
    const stop = catalog.onLoaded(async ({ unit: loaded, classes, container }) => {
      const { checkedLog } = await checkedModule();
      assert.ok(container instanceof Container);
      events.push({
        unit: loaded.fqn,
        classes: classes.map((c) => c.name),
        hooks: [...checkedLog],
      });
    });
    // Loaded before the start, a unit is not given: the start sees its classes.
    await defineUnit('unit-test.catalog.CheckedEarly', { entries: {} }).load(setup().options);
    testMatch.same(events, []);

    const unit = defineUnit('unit-test.catalog.Checked', {
      entries: { 'unit-test.checked.Checked': checkedModule },
    });
    const { lifecycle, options } = setup('Checked', 'CheckedHelper');
    await lifecycle.start();
    await unit.load(options);
    const { checkedLog } = await checkedModule();
    // The entry and the class its module defined next to it, before the bootstrap hook ran.
    testMatch.same(events, [
      { unit: 'unit-test.catalog.Checked', classes: ['Checked', 'CheckedHelper'], hooks: [] },
    ]);
    testMatch.same(checkedLog, ['bootstrap checked']);

    // A removed listener is not called again.
    stop();
    const other = defineUnit('unit-test.catalog.CheckedOther', { entries: {} });
    await other.load(options);
    assert.equal(events.length, 1);
    await lifecycle.stop();
  });

  test('[common-t1524] a listener that throws fails the load with its error, unlogged, and a retry is checked again', async () => {
    const seen: string[][] = [];
    let refuses = true;
    catalog.onLoaded(({ classes }) => {
      seen.push(classes.map((c) => c.name));
      if (refuses) {
        throw new DeveloperError('unit-test.checked.refused', 'Refused is refused');
      }
    });
    const passed: string[] = [];
    catalog.onLoaded(({ unit: loaded }) => {
      passed.push(loaded.fqn);
    });
    const unit = defineUnit('unit-test.catalog.Refused', {
      entries: { 'unit-test.refused.Refused': refusedModule },
    });
    const { container, lifecycle, options } = setup('Refused', 'RefusedHelper');
    await lifecycle.start();
    const records = logger.$testCapture();
    const error = await testTool.rejectionOf(catalog.resolve('unit-test.refused.Refused', options));
    // Not logged by the load: its caller handles the error and logs it once (common-1525).
    testMatch.same(
      records.filter((r) => r.level === 'error').map((r) => r.message),
      [],
    );
    // Thrown as it is, with its key; the listeners after it did not run.
    assert.equal((error as DeveloperError).code, 'unit-test.checked.refused');
    testMatch.same(passed, []);
    assert.equal(unit.state, 'failed');
    const { Refused, refusedLog } = await refusedModule();
    // Nothing of the unit was created or called.
    testMatch.same(refusedLog, []);
    assert.equal(container.isResolved(Refused), false);
    assert.equal(container.has(Refused), false);

    // A retry finds the module evaluated and checks the same classes again.
    const again = await testTool.rejectionOf(unit.load(options));
    assert.equal((again as DeveloperError).code, 'unit-test.checked.refused');
    testMatch.same(seen, [
      ['Refused', 'RefusedHelper'],
      ['Refused', 'RefusedHelper'],
    ]);

    refuses = false;
    await unit.load(options);
    assert.equal(unit.state, 'ready');
    testMatch.same(passed, ['unit-test.catalog.Refused']);
    testMatch.same(refusedLog, ['bootstrap refused']);
    await lifecycle.stop();
  });
});

describe('classes defined after the start outside a unit (common-1525)', () => {
  test('[common-t1926] warn once; a class a unit imports, one linked on its first query and a suppressed one do not', async () => {
    const container = new Container({ classes: () => false });
    const lifecycle = new Lifecycle({ container, registry });
    onTestFinished(async () => {
      await lifecycle.stop();
      registry.$testUnlock();
      catalog.$testReset();
      developerWarnings.$testReset();
      logger.$testReset();
    });
    await lifecycle.start();
    const lines = logger.$testCapture();
    const warned = (): unknown[] =>
      lines
        .filter((l) => l.error?.code === 'leyyo.core.class.late.linked')
        .map((l) => l.error?.params?.['class']);

    // A plain import() after the start: its module defines the class.
    const defineLate = (): AnyClass => {
      @Injectable()
      class LateService {}
      return LateService;
    };
    defineLate();
    // The same module evaluated again (a test, a second import) warns no more.
    defineLate();

    // A unit's import: the start's checks run on it.
    await defineUnit('unit-test.late.LateUnit', {
      entries: {
        'unit-test.late.InUnit': () => {
          @Fqn('unit-test.late.InUnit')
          @Injectable()
          class InUnit {}
          return Promise.resolve(InUnit);
        },
      },
    }).load({ container, lifecycle });

    // Only member decorators: linked on its first query, maybe defined before the start.
    class OnlyFields {
      @Field('string')
      name = '';
    }
    registry.decoratorsOf(OnlyFields);

    // A class made at runtime on purpose.
    @Suppress('leyyo.core.class.late.linked', 'made at runtime by a factory')
    @Injectable()
    class MadeAtRuntime {}
    assert.ok(registry.$leyyo.linked().includes(MadeAtRuntime));

    testMatch.same(warned(), ['LateService']);
  });
});

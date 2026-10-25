import { describe, expect, it } from 'vitest';
import type { DeveloperError } from '@leyyo/core';
import {
  catalog,
  Container,
  defineUnit,
  Lifecycle,
  Registry,
  UnitLoadError,
  type AnyClass,
} from '@leyyo/core';

const errorOf = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  return undefined;
};

/** A container that sees only the named classes, and a lifecycle over it. */
function setup(...names: string[]) {
  const container = new Container({ classes: (cls: AnyClass) => names.includes(cls.name) });
  const lifecycle = new Lifecycle({ container, registry: new Registry() });
  return { container, lifecycle, options: { container, lifecycle } };
}

const greeterModule = () => import('./fixtures/unit-greeter.ts');

describe('[8.1] catalog and loading', () => {
  it('[8.1.1] knows the entries of a unit before anything is loaded', () => {
    const unit = defineUnit('unit-test.catalog.Known', {
      entries: { 'unit-test.catalog.known.Thing': () => Promise.resolve() },
    });
    expect(catalog.unitOf('unit-test.catalog.known.Thing')).toBe(unit);
    expect(catalog.units).toContain(unit);
    expect(unit.state).toBe('defined');
    expect(unit.entries).toEqual(['unit-test.catalog.known.Thing']);
    expect(() =>
      defineUnit('unit-test.catalog.Other', {
        entries: { 'unit-test.catalog.known.Thing': () => Promise.resolve() },
      }),
    ).toThrow('unit-test.catalog.known.Thing is listed by units');
    expect(() =>
      defineUnit('unit-test.catalog.Bad', { entries: { 'not a name': () => Promise.resolve() } }),
    ).toThrow('Invalid entry FQN "not a name"');
  });

  it('[8.1.2] a unit loaded before the start joins the start', async () => {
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
    expect(unit.state).toBe('ready');
    expect(greeterLog).toEqual([]);
    await lifecycle.start();
    expect(greeterLog).toEqual(['bootstrap early']);
    expect(container.get(Greeter).greeting).toBe('early');
    await lifecycle.stop();
    expect(greeterLog).toEqual(['bootstrap early', 'shutdown greeter']);
  });

  it('[8.1.3] a unit loaded while running resolves its providers and runs its hooks at once', async () => {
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
    expect(container.isLocked).toBe(true);
    const target = await catalog.resolve('unit-test.late.LateGreeter', options);
    const { lateLog } = await lateModule();
    expect(unit.state).toBe('ready');
    expect(lateLog).toEqual(['bootstrap late']);
    expect(container.isResolved(target as AnyClass)).toBe(true);
    await lifecycle.stop();
    expect(lateLog).toEqual(['bootstrap late', 'shutdown late']);
  });

  it('[8.1.4] loads dependencies first and shares one load between callers', async () => {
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
    expect(top.load(options)).toBe(first);
    // base's entry defines no target, so base fails and top stops before importing its entries.
    const error = await errorOf(first);
    expect((error as DeveloperError).code).toBe('leyyo.core.unit.entry-missing');
    expect(order).toEqual(['base']);
    expect(base.state).toBe('failed');
    expect(top.state).toBe('failed');
  });

  it('[8.1.5] resolve() rejects an FQN that no unit lists', async () => {
    const error = await errorOf(catalog.resolve('unit-test.catalog.Nowhere'));
    expect((error as DeveloperError).code).toBe('leyyo.core.catalog.unknown-entry');
  });
});

describe('[8.2] failures', () => {
  it('[8.2.1] a failing hook hides the unit, shuts down what it created, and a retry works', async () => {
    const brokenModule = () => import('./fixtures/unit-broken.ts');
    const unit = defineUnit('unit-test.catalog.Broken', {
      entries: {
        'unit-test.broken.Pool': brokenModule,
        'unit-test.broken.Broken': brokenModule,
      },
    });
    const { container, lifecycle, options } = setup('Pool', 'Broken');
    await lifecycle.start();
    const error = await errorOf(unit.load(options));
    expect(error).toBeInstanceOf(UnitLoadError);
    expect((error as UnitLoadError).message).toBe(
      'Unit unit-test.catalog.Broken could not be loaded',
    );
    expect(unit.state).toBe('failed');
    const { brokenLog, brokenSwitch, Broken } = await brokenModule();
    expect(brokenLog).toEqual(['pool closed']);
    expect(container.has(Broken)).toBe(false);

    brokenSwitch.shouldFail = false;
    await unit.load(options);
    expect(unit.state).toBe('ready');
    expect(container.has(Broken)).toBe(true);
    expect(brokenLog).toEqual(['pool closed', 'broken started']);
  });

  it('[8.2.2] an entry whose module defines no target with its FQN fails the load', async () => {
    const unit = defineUnit('unit-test.catalog.Plain', {
      entries: { 'unit-test.plain.Value': () => import('./fixtures/unit-plain.ts') },
    });
    const error = await errorOf(unit.load(setup().options));
    expect((error as DeveloperError).code).toBe('leyyo.core.unit.entry-missing');
  });

  it('[8.2.3] reports units that depend on each other', async () => {
    const left = defineUnit('unit-test.catalog.Left', {
      deps: [() => right],
      entries: {},
    });
    const right = defineUnit('unit-test.catalog.Right', {
      deps: [() => left],
      entries: {},
    });
    const error = await errorOf(left.load(setup().options));
    expect((error as DeveloperError).code).toBe('leyyo.core.unit.cycle');
  });

  it('[8.2.4] refuses to load after the application stopped', async () => {
    const unit = defineUnit('unit-test.catalog.TooLate', { entries: {} });
    const { lifecycle, options } = setup();
    await lifecycle.start();
    await lifecycle.stop();
    const error = await errorOf(unit.load(options));
    expect((error as DeveloperError).code).toBe('leyyo.core.unit.lifecycle-busy');
  });

  it('[8.2.5] wraps an import failure', async () => {
    const unit = defineUnit('unit-test.catalog.Missing', {
      entries: { 'unit-test.missing.Thing': () => Promise.reject(new Error('module not found')) },
    });
    const error = await errorOf(unit.load(setup().options));
    expect(error).toBeInstanceOf(UnitLoadError);
  });
});

import { afterEach, describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  catalog,
  Container,
  defineEndpoint,
  defineHost,
  defineUnit,
  DeveloperError,
  Fqn,
  Lazy,
  lazyRecords,
  Lifecycle,
  logger,
  Registry,
  testResets,
  type AnyClass,
  type LazyRecord,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

let sequence = 0;

interface Recorded {
  readonly fqn: string;
  readonly record: LazyRecord;
  /** How many times the record's file was imported. */
  imports: number;
}

/**
 * A record of a lazy class under a new FQN, whose import defines the class (`@Lazy()`), counting
 * the imports, as `src/leyyo/gen/lazy.ts` would register it. Not registered yet.
 */
const recorded = (data: Record<string, unknown> = { pattern: '0 3 * * *' }): Recorded => {
  sequence++;
  const fqn = `unit-test.lazy-records.Report${String(sequence)}`;
  const result: Recorded = {
    fqn,
    imports: 0,
    record: {
      fqn,
      kind: 'unit-test',
      file: `src/report-${String(sequence)}.ts`,
      data,
      hash: lazyRecords.hashOf('unit-test', data),
      load: () => {
        result.imports++;
        defineLazy(fqn);
        return Promise.resolve();
      },
    },
  };
  return result;
};

/** Defines a lazy class under the FQN, as its module does when it is imported. */
const defineLazy = (fqn: string, unit?: string): AnyClass => {
  @Fqn(fqn)
  @Lazy(unit === undefined ? undefined : { unit })
  class Report {}
  return Report;
};

/** A lifecycle over a container of its own that sees no class. */
const setup = (): { container: Container; lifecycle: Lifecycle } => {
  const container = new Container({ classes: () => false });
  return { container, lifecycle: new Lifecycle({ container, registry: new Registry() }) };
};

/** Sets `LEYYO_LAZY` for the test. */
const lazyEnv = (value: string): void => {
  process.env['LEYYO_LAZY'] = value;
  onTestFinished(() => {
    delete process.env['LEYYO_LAZY'];
  });
};

const codeOf = (work: () => unknown): string | undefined => {
  try {
    work();
  } catch (e) {
    return e instanceof DeveloperError ? e.code : 'not a developer error';
  }
  return undefined;
};

/** The developer warnings of the key about the FQN among the captured lines. */
const warningsOf = (
  lines: ReturnType<typeof logger.$testCapture>,
  key: string,
  fqn: string,
): number => lines.filter((l) => l.error?.code === key && l.error.params?.['fqn'] === fqn).length;

describe('the records of lazy classes', () => {
  test('[common-t1508] a record is an entry of a unit of its own, loaded on its first use only', async () => {
    const report = recorded();
    const entry = lazyRecords.register<object>(report.record);
    assert.equal(entry.fqn, report.fqn);
    assert.equal(catalog.unitOf(report.fqn)?.fqn, `${report.fqn}.lazy`);
    assert.equal(lazyRecords.find(report.fqn), report.record);
    assert.ok(lazyRecords.of('unit-test').includes(report.record));
    testMatch.same(lazyRecords.of('another-area'), []);
    // The generated module loaded twice registers the same record again.
    assert.equal(lazyRecords.register<object>(report.record).fqn, report.fqn);
    assert.equal(report.imports, 0);

    const other = recorded({ pattern: '0 4 * * *' });
    assert.equal(
      codeOf(() => lazyRecords.register({ ...other.record, fqn: report.fqn })),
      'leyyo.core.lazy.duplicate-record',
    );
    assert.equal(
      codeOf(() => lazyRecords.register({ ...other.record, fqn: 'not a name' })),
      'leyyo.core.fqn.invalid',
    );

    const cls = await entry.load();
    assert.equal(cls.name, 'Report');
    await entry.load();
    assert.equal(report.imports, 1);
  });

  test('[common-t1509] a lazy class loaded at start says so, recorded or not', async () => {
    const imported = recorded();
    lazyRecords.register(imported.record);
    defineLazy(imported.fqn);
    const untouched = recorded();
    lazyRecords.register(untouched.record);
    sequence++;
    const unrecorded = `unit-test.lazy-records.Unrecorded${String(sequence)}`;
    defineLazy(unrecorded);

    const lines = logger.$testCapture();
    const { lifecycle } = setup();
    await lifecycle.start();
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.loaded.at.start', imported.fqn), 1);
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.loaded.at.start', unrecorded), 1);
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.loaded.at.start', untouched.fqn), 0);
    assert.equal(untouched.imports, 0);
    await lifecycle.stop();
  });

  test('[common-t1510] LEYYO_LAZY=off loads every recorded class before the start', async () => {
    lazyEnv('off');
    assert.equal(lazyRecords.isOff, true);
    const report = recorded();
    lazyRecords.register(report.record);
    sequence++;
    const unrecorded = `unit-test.lazy-records.Unrecorded${String(sequence)}`;
    defineLazy(unrecorded);

    const lines = logger.$testCapture();
    const { lifecycle } = setup();
    await lifecycle.start();
    assert.equal(report.imports, 1);
    assert.equal(catalog.unitOf(report.fqn)?.state, 'ready');
    // Loaded on purpose: no warning; a class without a record still has one.
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.loaded.at.start', report.fqn), 0);
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.loaded.at.start', unrecorded), 1);
    await lifecycle.stop();

    lazyEnv('sometimes');
    const error = await testTool.rejectionOf(setup().lifecycle.start());
    assert.equal((error as DeveloperError).code, 'leyyo.core.lazy.invalid-mode');
  });

  test('[common-t1511] a record whose class declares something else is stale', () => {
    assert.equal(
      lazyRecords.hashOf('scheduler', { pattern: '0 3 * * *', timeoutMs: 60_000 }),
      lazyRecords.hashOf('scheduler', {
        timeoutMs: 60_000,
        pattern: '0 3 * * *',
        onError: undefined,
      }),
    );
    assert.notEqual(
      lazyRecords.hashOf('scheduler', { pattern: '0 3 * * *' }),
      lazyRecords.hashOf('listener', { pattern: '0 3 * * *' }),
    );
    const report = recorded({ pattern: '0 3 * * *', nested: { b: [1, 2], a: true } });
    lazyRecords.register(report.record);

    const lines = logger.$testCapture();
    assert.equal(
      lazyRecords.verify(report.fqn, { nested: { a: true, b: [1, 2] }, pattern: '0 3 * * *' }),
      true,
    );
    assert.equal(lazyRecords.verify('unit-test.lazy-records.NoRecord', { pattern: 'x' }), true);
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.stale.record', report.fqn), 0);
    assert.equal(lazyRecords.verify(report.fqn, { pattern: '0 4 * * *' }), false);
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.stale.record', report.fqn), 1);
    testMatch.like(lines.at(-1)?.error?.params, { file: report.record.file, kind: 'unit-test' });
  });

  test('[common-t1513] hostDataOf builds the data of a record from a loaded host class, in the order leyyo extract writes it', () => {
    const hostDef = defineHost<{ purpose?: string } | undefined>({
      fqn: 'unit-test.lazy-records.Host',
      context: 'event',
    });
    const onDef = defineEndpoint<readonly string[]>({
      fqn: 'unit-test.lazy-records.On',
      context: 'event',
    });
    const Host = hostDef.factory((options?: { purpose?: string }) => hostDef.decorate(options));
    const On = onDef.factory((topic: string, ...more: string[]) =>
      onDef.decorate([topic, ...more]),
    );
    @Host({ purpose: 'reports' })
    class Reports {
      @On('reports.b-asked')
      b(): string {
        return this.constructor.name;
      }
      @On('reports.a-asked', 'reports.c-asked')
      a(): string {
        return this.constructor.name;
      }
    }
    @Host()
    class Bare {
      @On('reports.d-asked')
      d(): string {
        return this.constructor.name;
      }
    }
    const data = lazyRecords.hostDataOf(Reports, { host: Host, method: On });
    // The literal leyyo extract writes: methods by member, the rest arguments as they were written.
    const written = {
      options: { purpose: 'reports' },
      methods: [
        { member: 'a', args: ['reports.a-asked', 'reports.c-asked'] },
        { member: 'b', args: ['reports.b-asked'] },
      ],
    };
    testMatch.same(data, written);
    assert.equal(lazyRecords.hashOf('listener', data), lazyRecords.hashOf('listener', written));
    testMatch.same(lazyRecords.hostDataOf(Bare, { host: hostDef, method: onDef }), {
      options: {},
      methods: [{ member: 'd', args: ['reports.d-asked'] }],
    });
  });

  test('[common-t1514] keepArgs keeps the arguments of a decorator that turns them into other options', () => {
    interface JobSpec {
      readonly queue: string;
      readonly concurrency?: number;
    }
    const hostDef = defineHost({ fqn: 'unit-test.lazy-records.JobHost', context: 'event' });
    const onDef = defineEndpoint<JobSpec>({
      fqn: 'unit-test.lazy-records.OnJob',
      context: 'event',
    });
    const onPlainDef = defineEndpoint<JobSpec>({
      fqn: 'unit-test.lazy-records.OnPlainJob',
      context: 'event',
    });
    const Host = hostDef.factory(() => hostDef.decorate());
    const OnJob = onDef.factory((...args: [queue: string, options?: { concurrency?: number }]) =>
      onDef.decorate(lazyRecords.keepArgs({ ...args[1], queue: args[0] }, args)),
    );
    const OnPlainJob = onPlainDef.factory((queue: string, options: { concurrency?: number } = {}) =>
      onPlainDef.decorate({ ...options, queue }),
    );
    @Host()
    class Jobs {
      @OnJob('emails.send-welcome', { concurrency: 5 })
      send(): string {
        return this.constructor.name;
      }
      @OnJob('emails.send-reminder', undefined)
      remind(): string {
        return this.constructor.name;
      }
      @OnJob('emails.send-digest', {})
      digest(): string {
        return this.constructor.name;
      }
    }
    @Host()
    class PlainJobs {
      @OnPlainJob('emails.send-welcome', { concurrency: 5 })
      send(): string {
        return this.constructor.name;
      }
    }
    testMatch.same(lazyRecords.hostDataOf(Jobs, { host: Host, method: OnJob }), {
      options: {},
      methods: [
        // The arguments as written; a trailing undefined is left out, as leyyo extract leaves it out.
        { member: 'digest', args: ['emails.send-digest', {}] },
        { member: 'remind', args: ['emails.send-reminder'] },
        { member: 'send', args: ['emails.send-welcome', { concurrency: 5 }] },
      ],
    });
    // Without them the stored options are the one argument, which no record written from the
    // source matches.
    testMatch.same(lazyRecords.hostDataOf(PlainJobs, { host: Host, method: OnPlainJob }).methods, [
      { member: 'send', args: [{ concurrency: 5, queue: 'emails.send-welcome' }] },
    ]);
  });

  test('[common-t1527] a record keeps the URL of its file and whether its class is isolated; an isolated one needs its URL', () => {
    const plain = recorded();
    const url = 'file:///app/src/jobs/report.ts';
    lazyRecords.register({ ...plain.record, url, isolated: true });
    testMatch.like(lazyRecords.find(plain.fqn), { url, isolated: true });
    const loose = recorded();
    assert.throws(
      () => lazyRecords.register({ ...loose.record, isolated: true }),
      (e: unknown) =>
        e instanceof DeveloperError && e.code === 'leyyo.core.lazy.isolated-without-url',
    );
    assert.equal(lazyRecords.find(loose.fqn), undefined);
    // A record of a module generated before the URL was written still registers.
    lazyRecords.register(loose.record);
    assert.equal(lazyRecords.find(loose.fqn)?.url, undefined);
  });
});

describe('lazy classes that share a unit', () => {
  /** Two records of one shared unit, defined as `src/leyyo/gen/lazy.ts` defines it; not registered. */
  const shared = (): { unit: string; first: Recorded; second: Recorded } => {
    const [first, second] = [recorded(), recorded()];
    const unit = `unit-test.lazy-records.Shared${String(sequence)}Unit`;
    defineUnit(unit, {
      entries: { [first.fqn]: first.record.load, [second.fqn]: second.record.load },
    });
    return { unit, first, second };
  };

  test('[common-t2035] the records of @Lazy({ unit }) load through the one unit the generated module defines', async () => {
    const { unit, first, second } = shared();
    const entry = lazyRecords.register<object>({ ...first.record, unit });
    lazyRecords.register<object>({ ...second.record, unit });
    assert.equal(catalog.unitOf(first.fqn)?.fqn, unit);
    assert.equal(catalog.unitOf(second.fqn), catalog.unitOf(first.fqn));
    assert.equal(lazyRecords.find(second.fqn)?.unit, unit);
    testMatch.same([first.imports, second.imports], [0, 0]);
    // The first use of one imports the files of both.
    assert.equal((await entry.load()).name, 'Report');
    testMatch.same([first.imports, second.imports], [1, 1]);
    assert.equal(catalog.unitOf(second.fqn)?.state, 'ready');
    // A record without the option keeps a unit of its own.
    const alone = recorded();
    lazyRecords.register(alone.record);
    assert.equal(catalog.unitOf(alone.fqn)?.fqn, `${alone.fqn}.lazy`);
  });

  test('[common-t2036] a unit that is no name, an isolated class in a unit and a unit that does not list its class are developer errors', () => {
    assert.equal(
      codeOf(() => defineLazy('unit-test.lazy-records.BadUnit', 'Rentals Unit')),
      'leyyo.core.lazy.invalid-unit',
    );
    assert.equal(
      codeOf(() => defineLazy('unit-test.lazy-records.EmptyUnit', '')),
      'leyyo.core.lazy.invalid-unit',
    );
    assert.equal(
      codeOf(() => defineLazy('unit-test.lazy-records.DottedUnit', 'velo.rentals.RentalsUnit')),
      undefined,
    );
    const { unit, first, second } = shared();
    assert.equal(
      codeOf(() =>
        lazyRecords.register({ ...first.record, unit, isolated: true, url: 'file:///x.js' }),
      ),
      'leyyo.core.lazy.isolated-in-unit',
    );
    // Named, but never defined: the record was copied out of its module.
    const loose = recorded();
    assert.equal(
      codeOf(() => lazyRecords.register({ ...loose.record, unit })),
      'leyyo.core.lazy.unit-missing',
    );
    // Listed by another unit than the one the record names.
    try {
      lazyRecords.register({ ...second.record, unit: `${unit}Other` });
      assert.fail('registered');
    } catch (e) {
      testMatch.like((e as DeveloperError).params, { unit: `${unit}Other`, listedBy: unit });
    }
    assert.equal(lazyRecords.find(second.fqn), undefined);
  });

  test('[common-t2037] a record whose class names another unit is stale', () => {
    const { unit, first, second } = shared();
    lazyRecords.register({ ...first.record, unit });
    lazyRecords.register({ ...second.record, unit });
    const alone = recorded();
    lazyRecords.register(alone.record);
    const lines = logger.$testCapture();
    // Not loaded yet: nothing to compare.
    assert.equal(lazyRecords.verify(first.fqn, first.record.data), true);
    // The plain name is the last part of the unit's FQN; the whole FQN fits too.
    defineLazy(first.fqn, unit.slice(unit.lastIndexOf('.') + 1));
    assert.equal(lazyRecords.verify(first.fqn, first.record.data), true);
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.stale.record', first.fqn), 0);
    defineLazy(second.fqn, 'OtherUnit');
    assert.equal(lazyRecords.verify(second.fqn, second.record.data), false);
    assert.equal(warningsOf(lines, 'leyyo.core.lazy.stale.record', second.fqn), 1);
    testMatch.like(lines.at(-1)?.error?.params, { recorded: unit, declared: 'OtherUnit' });
    // A class that took a unit after its record was written alone.
    defineLazy(alone.fqn, 'LateUnit');
    assert.equal(lazyRecords.verify(alone.fqn, alone.record.data), false);
  });
});

describe('loading the lazy classes of kinds', () => {
  test('[common-t1943] loads every record of the kinds once, leaves isolated ones out and lists a failed one', async () => {
    const first = recorded();
    const second = recorded();
    const isolated = recorded();
    const broken = recorded();
    lazyRecords.register(first.record);
    lazyRecords.register({ ...second.record, kind: 'unit-test-other' });
    lazyRecords.register({ ...isolated.record, isolated: true, url: 'file:///x.js' });
    lazyRecords.register({
      ...broken.record,
      load: () => Promise.reject(new Error('the file is missing')),
    });
    const lines = logger.$testCapture();
    const result = await lazyRecords.load(['unit-test', 'unit-test-other']);
    testMatch.same(
      result.classes.map((c) => c.name),
      ['Report', 'Report'],
    );
    testMatch.same(result.failed, [broken.fqn]);
    assert.equal(isolated.imports, 0);
    assert.equal(lines.filter((l) => l.message === 'a lazy class could not be loaded').length, 1);
    await lazyRecords.load(['unit-test']);
    assert.equal(first.imports, 1);
    testMatch.same((await lazyRecords.load(['another-area'])).classes, []);
  });
});

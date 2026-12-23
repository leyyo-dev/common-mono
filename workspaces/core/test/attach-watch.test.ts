import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  createAttachWatch,
  dataSourcePools,
  DeveloperError,
  testResets,
  type AttachWatch,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

interface FakeItem {
  readonly name: string;
}

/** A promise settled from outside, as the open of a late connection. */
class Work {
  readonly promise: Promise<string>;
  private _resolve: (value: string) => void = () => undefined;
  private _reject: (e: unknown) => void = () => undefined;

  constructor() {
    this.promise = new Promise<string>((resolve, reject) => {
      this._resolve = resolve;
      this._reject = reject;
    });
  }

  pass(): void {
    this._resolve('opened');
  }

  fail(e: unknown): void {
    this._reject(e);
  }
}

const refusal = (item: FakeItem): DeveloperError =>
  new DeveloperError('leyyo.fake.late', 'Attached after the host mounted', { name: item.name });

/** The key of an error an observer failed with. */
const codeOf = (e: unknown): string => (e instanceof DeveloperError ? e.code : 'other');

describe('createAttachWatch', () => {
  test('[common-t2061] tells every listener of an attached item in the order they began to watch, the same function once, and nobody without a listener', () => {
    const watch: AttachWatch<FakeItem> = createAttachWatch<FakeItem>();
    const told: string[] = [];
    const first = (item: FakeItem): void => {
      told.push(`first:${item.name}`);
    };
    const second = (item: FakeItem): void => {
      told.push(`second:${item.name}`);
    };
    watch.added({ name: 'early' });
    watch.watch(first);
    watch.watch(second);
    watch.watch(first);
    watch.added({ name: 'main' });
    assert.deepEqual(told, ['first:main', 'second:main']);
    // Each maker has its own listeners.
    const other = createAttachWatch<FakeItem>();
    other.added({ name: 'elsewhere' });
    assert.deepEqual(told, ['first:main', 'second:main']);
  });

  test('[common-t2062] what a listener throws is thrown by added, and the listeners after it are not told', () => {
    const watch = createAttachWatch<FakeItem>();
    const told: string[] = [];
    watch.watch((item) => {
      if (item.name === 'late') {
        throw refusal(item);
      }
      told.push(`host:${item.name}`);
    });
    watch.watch((item) => {
      told.push(`warn:${item.name}`);
    });
    assert.throws(
      () => {
        watch.added({ name: 'late' });
      },
      testMatch.error({ code: 'leyyo.fake.late', params: { name: 'late' } }),
    );
    watch.added({ name: 'fine' });
    assert.deepEqual(told, ['host:fine', 'warn:fine']);
  });

  test('[common-t2063] unwatch ends the watch of one listener, also while it is told, and of all without one', () => {
    const watch = createAttachWatch<FakeItem>();
    const told: string[] = [];
    const once = (item: FakeItem): void => {
      told.push(`once:${item.name}`);
      watch.unwatch(once);
    };
    const kept = (item: FakeItem): void => {
      told.push(`kept:${item.name}`);
    };
    watch.watch(once);
    watch.watch(kept);
    watch.added({ name: 'a' });
    watch.added({ name: 'b' });
    assert.deepEqual(told, ['once:a', 'kept:a', 'kept:b']);
    watch.unwatch();
    watch.added({ name: 'c' });
    assert.deepEqual(told, ['once:a', 'kept:a', 'kept:b']);
  });

  test('[common-t2064] late work of the start is waited for by settle, which throws its error as it is; work begun while it waits is waited for too', async () => {
    const watch = createAttachWatch<FakeItem>();
    const reported: unknown[] = [];
    const report = (e: unknown): void => {
      reported.push(e);
    };
    watch.begin();
    assert.equal(watch.isStarting, true);
    const first = new Work();
    const second = new Work();
    watch.late(first.promise, report);
    let isSettled = false;
    const settling = watch.settle(false).then(() => {
      isSettled = true;
    });
    // Attached by a hook that runs while the host waits for the first.
    watch.late(second.promise, report);
    first.pass();
    await testTool.settle();
    assert.equal(isSettled, false);
    second.pass();
    await settling;
    // Not the last stage: the start goes on, and a failing open stops it at the next one.
    assert.equal(watch.isStarting, true);
    const failing = new Work();
    const failure = refusal({ name: 'reports' });
    watch.late(failing.promise, report);
    failing.fail(failure);
    await assert.rejects(watch.settle(), (e) => e === failure);
    assert.equal(watch.isStarting, false);
    assert.deepEqual(reported, []);
    // Nothing is left to wait for.
    await watch.settle();
  });

  test('[common-t2065] late work after the start, or without one, goes to its report, and a failure of the start is never an unhandled rejection', async () => {
    const watch = createAttachWatch<FakeItem>();
    const reported: unknown[] = [];
    const report = (e: unknown): void => {
      reported.push(e);
    };
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown): void => {
      unhandled.push(e);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const before = refusal({ name: 'before' });
      watch.late(Promise.reject(before), report);
      watch.begin();
      // A start that is rolled back never settles: its failed work is dropped silently.
      watch.late(Promise.reject(refusal({ name: 'dropped' })), report);
      watch.unwatch();
      watch.begin();
      await watch.settle();
      const after = refusal({ name: 'after' });
      watch.late(Promise.reject(after), report);
      watch.late(Promise.resolve('opened'), report);
      await testTool.until(() => reported.length === 2);
      assert.deepEqual(reported, [before, after]);
      await testTool.settle(5);
      assert.deepEqual(unhandled, []);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  test('[common-t2066] pending gives the late work that has not ended, failed or not, and nothing without any', async () => {
    const watch = createAttachWatch<FakeItem>();
    assert.equal(watch.pending(), undefined);
    const listen = new Work();
    const other = new Work();
    watch.late(listen.promise, () => undefined);
    watch.late(other.promise, () => undefined);
    const pending = watch.pending();
    assert.notEqual(pending, undefined);
    let isEnded = false;
    void pending?.then(() => {
      isEnded = true;
    });
    listen.fail(refusal({ name: 'broker' }));
    await testTool.settle();
    assert.equal(isEnded, false);
    other.pass();
    await pending;
    await testTool.until(() => watch.pending() === undefined);
    // The one host of an area forgets it as it stops.
    watch.late(new Work().promise, () => undefined);
    watch.unwatch();
    assert.equal(watch.pending(), undefined);
  });

  test('[common-t2067] a watch made with a reset key is put back by testResets: no listener, no start, no late work', async () => {
    const watch = createAttachWatch<FakeItem>('leyyo.fake.attach-watch');
    assert.ok(testResets.names.includes('leyyo.fake.attach-watch'));
    const told: string[] = [];
    watch.watch((item) => {
      told.push(item.name);
    });
    watch.begin();
    watch.late(new Work().promise, () => undefined);
    await testResets.$testRun();
    watch.added({ name: 'later' });
    assert.deepEqual(told, []);
    assert.equal(watch.isStarting, false);
    assert.equal(watch.pending(), undefined);
    await watch.settle();
  });

  test('[common-t2068] a data-source pool tells its watch of every instance after onAdd, a refusal fails the attach, and the reset of the pool ends the watch', () => {
    const order: string[] = [];
    const pool = dataSourcePools.create<FakeItem>({
      errors: {
        notFound: (name) => new DeveloperError('leyyo.fake.not-found', 'None', { name }),
        duplicateName: (item) =>
          new DeveloperError('leyyo.fake.duplicate-name', 'Twice', { name: item.name }),
      },
      onAdd: (item) => {
        order.push(`onAdd:${item.name}`);
      },
    });
    pool.$leyyo.add({}, { name: 'main' });
    pool.$leyyo.watch.watch((item) => {
      order.push(`host:${item.name}`);
      if (item.name === 'refused') {
        throw refusal(item);
      }
    });
    pool.$leyyo.add({}, { name: 'reports' });
    assert.throws(
      () => {
        pool.$leyyo.add({}, { name: 'refused' });
      },
      testMatch.error({ code: 'leyyo.fake.late' }),
    );
    // As with onAdd: the instance stays in the pool, so the shutdown still finds it.
    assert.equal(pool.find('refused')?.name, 'refused');
    pool.$testReset();
    pool.$leyyo.add({}, { name: 'again' });
    assert.deepEqual(order, [
      'onAdd:main',
      'onAdd:reports',
      'host:reports',
      'onAdd:refused',
      'host:refused',
      'onAdd:again',
    ]);
  });
  // The ids sql-t457 … sql-t459 come from the sql block (record-39): the brief of this work
  // reserved one run of ids for its tests in every repository, as the flow ids of a saga test.
  test('[sql-t457] an observer is told once every listener took the item, in the order they began to observe, the same function once, and never of an item a listener refused', () => {
    const watch: AttachWatch<FakeItem> = createAttachWatch<FakeItem>();
    const told: string[] = [];
    const reported: unknown[] = [];
    const report = (e: unknown): void => {
      reported.push(e);
    };
    const warn = (item: FakeItem): void => {
      told.push(`warn:${item.name}`);
    };
    const count = (item: FakeItem): void => {
      told.push(`count:${item.name}`);
    };
    // Before any listener: an observer is told all the same, there is nobody to wait for.
    watch.observe(warn, report);
    watch.added({ name: 'alone' });
    watch.observe(count, report);
    watch.observe(warn, report);
    watch.watch((item) => {
      told.push(`host:${item.name}`);
      if (item.name === 'refused') {
        throw refusal(item);
      }
    });
    watch.watch((item) => {
      told.push(`second-host:${item.name}`);
    });
    watch.added({ name: 'main' });
    assert.throws(
      () => {
        watch.added({ name: 'refused' });
      },
      testMatch.error({ code: 'leyyo.fake.late' }),
    );
    assert.deepEqual(told, [
      'warn:alone',
      'host:main',
      'second-host:main',
      'warn:main',
      'count:main',
      'host:refused',
    ]);
    assert.deepEqual(reported, []);
  });

  test('[sql-t458] what an observer throws or rejects with goes to its own report: the attach stays, the observers after it are told, and a failing report stops nothing', async () => {
    const told: string[] = [];
    const reported: string[] = [];
    const pool = dataSourcePools.create<FakeItem>({
      errors: {
        notFound: (name) => new DeveloperError('leyyo.fake.not-found', 'None', { name }),
        duplicateName: (item) =>
          new DeveloperError('leyyo.fake.duplicate-name', 'Twice', { name: item.name }),
      },
    });
    const watch = pool.$leyyo.watch;
    const work = new Work();
    watch.begin();
    watch.watch((item) => {
      told.push(`host:${item.name}`);
      watch.late(work.promise, () => undefined);
    });
    watch.observe(
      (item) => {
        throw refusal(item);
      },
      (e) => {
        reported.push(`thrown:${codeOf(e)}`);
      },
    );
    watch.observe(
      async (item) => {
        await Promise.resolve();
        throw refusal(item);
      },
      (e) => {
        reported.push(`rejected:${codeOf(e)}`);
      },
    );
    watch.observe(
      (item) => {
        throw refusal(item);
      },
      () => {
        throw new DeveloperError('leyyo.fake.report', 'The report failed');
      },
    );
    watch.observe(
      (item) => {
        told.push(`last:${item.name}`);
      },
      () => undefined,
    );
    pool.$leyyo.add({}, { name: 'reports' });
    assert.equal(pool.find('reports')?.name, 'reports');
    assert.deepEqual(told, ['host:reports', 'last:reports']);
    assert.deepEqual(reported, ['thrown:leyyo.fake.late']);
    await testTool.until(() => reported.length === 2);
    assert.deepEqual(reported, ['thrown:leyyo.fake.late', 'rejected:leyyo.fake.late']);
    // The contract of the host is untouched: its late work is still the start's to wait for.
    assert.equal(watch.isStarting, true);
    work.pass();
    await watch.settle();
    assert.equal(watch.pending(), undefined);
  });

  test('[sql-t459] unwatch ends the watch of one observer and leaves the listeners; without a listener, and at the reset, the observers end too', async () => {
    const watch = createAttachWatch<FakeItem>('leyyo.fake.observed-watch');
    const told: string[] = [];
    const host = (item: FakeItem): void => {
      told.push(`host:${item.name}`);
    };
    const warn = (item: FakeItem): void => {
      told.push(`warn:${item.name}`);
    };
    const count = (item: FakeItem): void => {
      told.push(`count:${item.name}`);
    };
    watch.watch(host);
    watch.observe(warn, () => undefined);
    watch.observe(count, () => undefined);
    watch.unwatch(warn);
    watch.added({ name: 'one' });
    assert.deepEqual(told, ['host:one', 'count:one']);
    // The one host of an area stops: nobody is told of what is attached after it.
    watch.unwatch();
    watch.added({ name: 'two' });
    assert.deepEqual(told, ['host:one', 'count:one']);
    watch.observe(warn, () => undefined);
    await testResets.$testRun();
    watch.added({ name: 'three' });
    assert.deepEqual(told, ['host:one', 'count:one']);
  });
});

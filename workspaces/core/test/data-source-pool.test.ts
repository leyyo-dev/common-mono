import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  DataSourcePoolImpl,
  dataSourcePools,
  DeveloperError,
  HookSet,
  testResets,
  type DataSourcePool,
  type DataSourcePoolErrors,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

class FakeBase {
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
}
class FakeOne extends FakeBase {}
class FakeTwo extends FakeBase {}

interface FakeHook {
  opened?(name: string): void;
}

const errors: DataSourcePoolErrors<FakeBase> = {
  notFound: (name, attached) =>
    new DeveloperError('leyyo.fake.not-found', 'No fake connection of this name', {
      name,
      attached,
    }),
  duplicateName: (item) =>
    new DeveloperError('leyyo.fake.duplicate-name', 'A fake connection of this name exists', {
      name: item.name,
    }),
};

/** A setup that tracks itself on creation and adds its connection on `attach()`. */
class FakeSetup {
  attaches = 0;
  private readonly _pool: DataSourcePool<FakeBase, FakeHook>;
  private readonly _make: () => FakeBase;
  constructor(pool: DataSourcePool<FakeBase, FakeHook>, make: () => FakeBase) {
    this._pool = pool;
    this._make = make;
    pool.$leyyo.track(this);
  }
  attach(): FakeBase {
    this.attaches += 1;
    const item = this._make();
    this._pool.$leyyo.add(this, item);
    return item;
  }
}

function poolOf(extra: Partial<Parameters<typeof dataSourcePools.create>[0]> = {}) {
  return dataSourcePools.create<FakeBase, FakeHook>({
    errors,
    hooks: new HookSet<FakeHook>('fake', '@leyyo/fake'),
    ...extra,
  });
}

describe('dataSourcePools', () => {
  test('[common-t1988] gets, finds and lists the attached instances by name, main by default', () => {
    const pool = poolOf();
    const main = new FakeSetup(pool, () => new FakeOne('main')).attach();
    const reports = new FakeSetup(pool, () => new FakeTwo('reports')).attach();
    assert.equal(pool.get(), main);
    assert.equal(pool.get('reports'), reports);
    assert.equal(pool.get(FakeTwo, 'reports'), reports);
    assert.equal(pool.get(FakeBase), main);
    assert.equal(pool.find('none'), undefined);
    assert.deepEqual(pool.list(), [main, reports]);
  });

  test('[common-t1989] throws the area errors for a missing name and a second one of a name', () => {
    const pool = poolOf();
    new FakeSetup(pool, () => new FakeOne('main')).attach();
    assert.throws(
      () => pool.get('other'),
      testMatch.error({ code: 'leyyo.fake.not-found', params: { attached: ['main'] } }),
    );
    assert.throws(
      () => new FakeSetup(pool, () => new FakeOne('main')).attach(),
      testMatch.error({ code: 'leyyo.fake.duplicate-name' }),
    );
  });

  test('[common-t1990] checks the class, with the area error or the core one', () => {
    const own = poolOf({
      errors: {
        ...errors,
        wrongClass: (name) => new DeveloperError('leyyo.fake.wrong-class', 'Wrong', { name }),
      },
    });
    new FakeSetup(own, () => new FakeOne('main')).attach();
    assert.throws(() => own.get(FakeTwo), testMatch.error({ code: 'leyyo.fake.wrong-class' }));
    own.$testReset();
    const plain = poolOf();
    new FakeSetup(plain, () => new FakeOne('main')).attach();
    assert.throws(
      () => plain.get(FakeTwo),
      testMatch.error({
        code: 'leyyo.core.data-source.wrong-class',
        params: { expected: 'FakeTwo', actual: 'FakeOne' },
      }),
    );
  });

  test('[common-t1991] verify attaches the setups left without attach, in the order they were created', () => {
    const pool = poolOf();
    const first = new FakeSetup(pool, () => new FakeOne('first'));
    const second = new FakeSetup(pool, () => new FakeOne('second'));
    pool.$leyyo.verify();
    pool.$leyyo.verify();
    assert.deepEqual(
      pool.list().map((i) => i.name),
      ['first', 'second'],
    );
    assert.equal(first.attaches, 1);
    assert.equal(second.attaches, 1);
  });

  test('[common-t1992] a read attaches the leftovers first, also from inside an attach', () => {
    const pool = poolOf();
    const seen: string[][] = [];
    new FakeSetup(pool, () => {
      // A read inside an attach does not attach the leftovers again.
      seen.push(pool.list().map((i) => i.name));
      return new FakeOne('main');
    });
    const reports = new FakeSetup(pool, () => new FakeTwo('reports'));
    assert.equal(pool.get('reports').name, 'reports');
    assert.equal(reports.attaches, 1);
    assert.deepEqual(seen, [[]]);
    const left = new FakeSetup(pool, () => new FakeOne('left'));
    assert.deepEqual(
      pool.$leyyo.attached().map((i) => i.name),
      ['main', 'reports'],
    );
    pool.$leyyo.untrack(left);
    const built = new FakeSetup(pool, () => new FakeOne('built'));
    pool.$leyyo.untrack(built);
    assert.equal(pool.find('built'), undefined);
  });

  test('[common-t1993] onAdd sees every instance once it is in the pool', () => {
    const added: string[] = [];
    const pool = poolOf({
      onAdd: (item: FakeBase) => {
        added.push(item.name);
      },
    });
    new FakeSetup(pool, () => new FakeOne('main')).attach();
    assert.deepEqual(added, ['main']);
  });

  test('[common-t1994] attaches hooks to the area set, and refuses them without one', () => {
    const hooks = new HookSet<FakeHook>('fake', '@leyyo/fake');
    const pool = poolOf({ hooks });
    pool.hook({ opened: () => undefined });
    assert.equal(hooks.isEmpty, false);
    pool.$testReset();
    assert.equal(hooks.isEmpty, true);
    const bare = dataSourcePools.create<FakeBase>({ errors });
    assert.throws(
      () => {
        bare.hook({});
      },
      testMatch.error({ code: 'leyyo.core.data-source.no-hooks' }),
    );
  });

  test('[common-t1995] registers its reset under the reset key', async () => {
    const pool = poolOf({ resetKey: 'leyyo.fake.test-pool' });
    new FakeSetup(pool, () => new FakeOne('main')).attach();
    new FakeSetup(pool, () => new FakeOne('left'));
    await testResets.$testRun();
    assert.deepEqual(pool.list(), []);
  });

  test('[common-t1996] an area extends the class with members of its own', () => {
    class FakePool extends DataSourcePoolImpl<FakeBase, FakeHook> {
      names(): string {
        return this.list()
          .map((i) => i.name)
          .join(',');
      }
    }
    const pool = new FakePool({ errors });
    new FakeSetup(pool, () => new FakeOne('a'));
    new FakeSetup(pool, () => new FakeOne('b'));
    assert.equal(pool.names(), 'a,b');
  });
});

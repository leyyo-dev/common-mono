import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseAttach,
  Container,
  dataSourcePools,
  DeveloperError,
  Injectable,
  Lifecycle,
  logger,
  OnBootstrap,
  packageGuard,
  Registry,
  testResets,
  type Attachable,
  type DataSourcePool,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import { applyHere, companyAdded, companyAttach, createHere } from './fixtures/company/company.ts';

const COMPANY = '@test/company';
const PACKAGES = [COMPANY, '@test/chain-pool', '@test/chain-base'];

afterEach(async () => {
  companyAdded.length = 0;
  for (const name of PACKAGES) {
    packageGuard.$testReset(name);
  }
  logger.$testReset();
  await testResets.$testRun();
});

function registerCompany(): void {
  const url = (path: string): string => new URL(`./fixtures/${path}`, import.meta.url).href;
  packageGuard.register(COMPANY, url('company/company.ts'));
  packageGuard.register('@test/chain-pool', url('chain/pool/pool.ts'));
  packageGuard.register('@test/chain-base', url('chain/base/base.ts'));
}

/** An attach that notes its name in `ran`, after the attaches it uses. */
class NamedAttach extends BaseAttach {
  readonly uses: BaseAttach[] = [];
  private readonly _ran: string[];
  private readonly _name: string;

  constructor(ran: string[], name: string, uses: readonly BaseAttach[] = []) {
    super();
    this._ran = ran;
    this._name = name;
    this.uses.push(...uses);
  }

  protected override ancestors(): void {
    for (const other of this.uses) {
      this.use(other);
    }
  }

  protected process(): void {
    this.add({ attach: () => this._ran.push(this._name) });
  }
}

/** An attach whose `process()` is the given function. */
class InlineAttach extends BaseAttach {
  private readonly _work: (add: (item: Attachable) => void) => unknown;

  constructor(work: (add: (item: Attachable) => void) => unknown) {
    super();
    this._work = work;
  }

  protected process(): void {
    return this._work((item) => {
      this.add(item);
    }) as undefined;
  }
}

interface FakeSource {
  readonly name: string;
}

function poolOf(area: string): DataSourcePool<FakeSource> {
  return dataSourcePools.create<FakeSource>({
    errors: {
      notFound: (name, attached) =>
        new DeveloperError(`leyyo.${area}.not-found`, 'No source of this name', {
          name,
          attached,
          fix: `Attach the ${area} source ${name}.`,
        }),
      duplicateName: (item) =>
        new DeveloperError(`leyyo.${area}.duplicate-name`, 'A source of this name exists', {
          name: item.name,
        }),
    },
    resetKey: `leyyo.${area}.test-pool`,
  });
}

/** The setup of a source of the pool. */
function sourceOf(pool: DataSourcePool<FakeSource>, name: string): Attachable {
  const setup: Attachable = {
    attach: () => {
      pool.$leyyo.add(setup, { name });
    },
  };
  return setup;
}

function lifecycleOf(classes: ConstructorParameters<typeof Container>[0] = { classes: [] }) {
  return new Lifecycle({ container: new Container(classes), registry: new Registry() });
}

describe('BaseAttach', () => {
  test('[common-t2265] the ancestors run before the attach, each after its own ancestors', () => {
    const ran: string[] = [];
    const base = new NamedAttach(ran, 'base');
    const company = new NamedAttach(ran, 'company', [base]);
    const app = new NamedAttach(ran, 'app', [company]);
    testMatch.same(ran, []);
    app.apply();
    testMatch.same(ran, ['base', 'company', 'app']);
  });

  test('[common-t2266] an attach reached by two ways runs once, and a second apply() does nothing', () => {
    const ran: string[] = [];
    const base = new NamedAttach(ran, 'base');
    const app = new NamedAttach(ran, 'app', [
      new NamedAttach(ran, 'left', [base]),
      new NamedAttach(ran, 'right', [base]),
    ]);
    app.apply();
    app.apply();
    testMatch.same(ran, ['base', 'left', 'right', 'app']);
  });

  test('[common-t2267] attaches that use each other in a circle are refused, with the path', () => {
    const ran: string[] = [];
    const one = new NamedAttach(ran, 'one');
    const two = new NamedAttach(ran, 'two', [one]);
    one.uses.push(two);
    assert.throws(
      () => {
        one.apply();
      },
      testMatch.error({
        code: 'leyyo.core.attach.circular',
        params: { path: ['NamedAttach', 'NamedAttach', 'NamedAttach'] },
      }),
    );
    testMatch.same(ran, []);
  });

  test('[common-t2268] an attach that failed runs again at the next apply()', () => {
    let isBroken = true;
    let count = 0;
    const attach = new InlineAttach(() => {
      if (isBroken) {
        throw new DeveloperError('test.broken');
      }
      count += 1;
    });
    assert.throws(
      () => {
        attach.apply();
      },
      testMatch.error({ code: 'test.broken' }),
    );
    isBroken = false;
    attach.apply();
    assert.equal(count, 1);
  });

  test('[common-t2269] add() in the constructor and use() in process() are refused', () => {
    class EagerAttach extends BaseAttach {
      constructor() {
        super();
        this.add({ attach: () => undefined });
      }
      protected process(): void {
        // Nothing to add.
      }
    }
    class LateUseAttach extends BaseAttach {
      protected process(): void {
        this.use(companyAttach);
      }
    }
    assert.throws(
      () => new EagerAttach(),
      testMatch.error({
        code: 'leyyo.core.attach.wrong-step',
        params: { attach: 'EagerAttach', method: 'add' },
      }),
    );
    assert.throws(
      () => {
        new LateUseAttach().apply();
      },
      testMatch.error({
        code: 'leyyo.core.attach.wrong-step',
        params: { attach: 'LateUseAttach', method: 'use' },
      }),
    );
  });

  test('[common-t2270] an async process() is refused', () => {
    const attach = new InlineAttach(async (add) => {
      await Promise.resolve();
      add({ attach: () => undefined });
    });
    assert.throws(
      () => {
        attach.apply();
      },
      testMatch.error({ code: 'leyyo.core.attach.async' }),
    );
  });

  test('[common-t2271] a test reset lets an attach run again', async () => {
    const ran: string[] = [];
    const attach = new NamedAttach(ran, 'app');
    attach.apply();
    await testResets.$testRun();
    attach.apply();
    testMatch.same(ran, ['app', 'app']);
  });

  test('[common-t2272] a source an ancestor attached cannot be attached again by the application', () => {
    const pool = poolOf('fake');
    const company = new InlineAttach((add) => {
      add(sourceOf(pool, 'main'));
    });
    class AppAttach extends BaseAttach {
      protected override ancestors(): void {
        this.use(company);
      }
      protected process(): void {
        this.add(sourceOf(pool, 'reports'));
        this.add(sourceOf(pool, 'main'));
      }
    }
    assert.throws(
      () => {
        new AppAttach().apply();
      },
      testMatch.error({ code: 'leyyo.fake.duplicate-name', params: { name: 'main' } }),
    );
    testMatch.same(
      pool.list().map((s) => s.name),
      ['main', 'reports'],
    );
  });
});

describe('the attach of a library', () => {
  test('[common-t2273] attaches from its own code when the application uses it', () => {
    registerCompany();
    class AppAttach extends BaseAttach {
      protected override ancestors(): void {
        this.use(companyAttach);
      }
      protected process(): void {
        // The library's sources are all it needs.
      }
    }
    new AppAttach().apply();
    testMatch.same(companyAdded, ['company']);
  });

  test('[common-t2274] is refused when the library applies it itself', () => {
    registerCompany();
    assert.throws(
      () => {
        applyHere();
      },
      testMatch.error({
        code: 'leyyo.core.pool.attach-from-package',
        params: { package: COMPANY, name: 'CompanyAttach' },
      }),
    );
    testMatch.same(companyAdded, []);
  });

  test('[common-t2275] opens nothing for the library outside its process(), also after a failed one', () => {
    registerCompany();
    const refused = testMatch.error({
      code: 'leyyo.core.pool.attach-from-package',
      params: { package: COMPANY },
    });
    companyAttach.apply();
    assert.throws(() => createHere('later'), refused);
    const broken = new InlineAttach(() => {
      throw new DeveloperError('test.broken');
    });
    assert.throws(
      () => {
        broken.apply();
      },
      testMatch.error({ code: 'test.broken' }),
    );
    assert.throws(() => createHere('later'), refused);
  });

  test('[common-t2276] is refused while the container creates an instance', () => {
    @Injectable()
    class Applier {
      constructor() {
        companyAttach.apply();
      }
    }
    assert.throws(
      () => new Container().get(Applier),
      testMatch.error({ code: 'leyyo.core.pool.attach-in-construction' }),
    );
  });
});

describe('needs() of a data-source pool', () => {
  test('[common-t2277] the start names every needed source that is not attached, of every pool', async () => {
    const sqls = poolOf('testsql');
    const caches = poolOf('testcache');
    sqls.needs('orders');
    sqls.needs('reports');
    caches.needs();
    new InlineAttach((add) => {
      add(sourceOf(sqls, 'reports'));
    }).apply();
    await assert.rejects(lifecycleOf().start(), (e: unknown) => {
      assert.ok(e instanceof DeveloperError);
      assert.equal(e.code, 'leyyo.core.data-source.needed');
      assert.equal(
        e.message,
        'The application needs sources that are not attached: testsql "orders", testcache "main"',
      );
      assert.match(e.where ?? '', /base-attach\.test\.ts:\d+/);
      assert.match(String(e.params['fix']), /Attach the testsql source orders\./);
      return true;
    });
  });

  test('[common-t2278] a source attached by a bootstrap hook is in time', async () => {
    const pool = poolOf('fake');
    pool.needs('late');
    @Injectable()
    class AppSetup {
      @OnBootstrap()
      attach(): void {
        sourceOf(pool, 'late').attach();
      }
    }
    const lifecycle = lifecycleOf({ classes: [AppSetup] });
    await lifecycle.start();
    assert.equal(pool.get('late').name, 'late');
    await lifecycle.stop();
  });

  test('[common-t2279] a test reset forgets what was needed', async () => {
    const pool = poolOf('fake');
    pool.needs('orders');
    await testResets.$testRun();
    const lifecycle = lifecycleOf();
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(pool.find('orders'), undefined);
  });
});

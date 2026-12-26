import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  BUILTIN_PROVIDER_AREAS,
  Container,
  DeveloperError,
  fork,
  Injectable,
  logger,
  packageGuard,
  token,
  LogWriterProvider,
  LogWriterSetup,
  Provider,
  provider,
  ProviderSetup,
  type LogFormat,
  type LogWriterOptions,
  type ProviderFactory,
} from '@leyyo/core';

afterEach(() => {
  logger.$testReset();
  provider.$testForgetPending();
});

/** A cache area of this test, holding several caches by name. */
abstract class TestCacheProvider extends Provider<Map<string, unknown>> {
  readonly area = 'test-cache';
}

interface MemoryOptions {
  readonly memory?: { readonly size?: number };
}

class MemorySetup extends ProviderSetup<MemoryCacheProvider, MemoryOptions> {
  memory(options: { readonly size?: number }): this {
    return this.set('memory', options);
  }
}

class MemoryCacheProvider extends TestCacheProvider {
  readonly native = new Map<string, unknown>();
  readonly size: number;

  static create(name?: string): MemorySetup {
    const factory: ProviderFactory<MemoryCacheProvider, MemoryOptions> = (o, n) =>
      new MemoryCacheProvider(n, o.memory?.size ?? 10);
    return new MemorySetup(name, factory);
  }

  protected constructor(name: string | undefined, size: number) {
    super('memory', name);
    this.size = size;
  }
}

abstract class TestQueueProvider extends Provider<undefined> {
  readonly area = 'test-queue';
}

class FakeQueueProvider extends TestQueueProvider {
  readonly native = undefined;

  static create(name?: string): ProviderSetup<FakeQueueProvider> {
    return new ProviderSetup(name, (_o, n) => new FakeQueueProvider(n));
  }

  protected constructor(name?: string) {
    super('fake', name);
  }
}

class SilentWriterProvider extends LogWriterProvider<undefined> {
  readonly formats: readonly LogFormat[] = ['json', 'text'];
  readonly native = undefined;

  static create(name?: string): LogWriterSetup<SilentWriterProvider> {
    return new LogWriterSetup(name, (o, n) => new SilentWriterProvider(n, o.writer));
  }

  protected constructor(name: string | undefined, options?: LogWriterOptions) {
    super('silent', name, options);
  }

  protected write(): void {
    // writes nothing
  }
}

provider.defineArea<TestCacheProvider>({
  area: 'test-cache',
  base: TestCacheProvider,
  multiple: true,
});
provider.defineArea<TestQueueProvider>({
  area: 'test-queue',
  base: TestQueueProvider,
  requires: ['test-cache'],
});

/** What the area `test-watch` was told of, and what its hook does next. */
const watched: string[] = [];
const watch: { fail: boolean } = { fail: false };

abstract class TestWatchProvider extends Provider<undefined> {
  readonly area = 'test-watch';
}

class FakeWatchProvider extends TestWatchProvider {
  readonly native = undefined;

  static create(name?: string): ProviderSetup<FakeWatchProvider> {
    return new ProviderSetup(name, (_o, n) => new FakeWatchProvider(n));
  }

  protected constructor(name?: string) {
    super('fake', name);
  }
}

provider.defineArea<TestWatchProvider>({
  area: 'test-watch',
  base: TestWatchProvider,
  multiple: true,
  onAttach: (attached) => {
    // In the pool already when the area is told.
    watched.push(
      `${attached.name}:${String(provider.find(TestWatchProvider, attached.name) === attached)}`,
    );
    if (watch.fail) {
      throw new DeveloperError('test.watch.refused', 'The area refuses the provider');
    }
  },
});

function clearTestAreas(): void {
  provider.$testClear('test-cache');
  provider.$testClear('test-queue');
}

describe('provider pool', () => {
  test('[common-t930] the core attaches no log providers; an attached writer takes the lines', () => {
    assert.equal(provider.report()['log-writer'], undefined);
    assert.equal(provider.report()['log-schema'], undefined);
    assert.equal(logger.writer, undefined);
    const silent = SilentWriterProvider.create('quiet').attach();
    assert.equal(provider.report()['log-writer'], 'silent:quiet');
    assert.equal(logger.writer, silent);
    assert.equal(provider.get(LogWriterProvider), silent);
    assert.equal(provider.get(SilentWriterProvider), silent);
  });

  test('[common-t931] one provider per area unless it holds several; class, area and requirements are checked', () => {
    clearTestAreas();
    assert.equal(provider.find(TestQueueProvider), undefined);
    assert.throws(() => provider.get(TestQueueProvider), {
      message: /No provider extends TestQueueProvider/,
    });
    FakeQueueProvider.create().attach();
    assert.throws(
      () => {
        provider.verify();
      },
      { message: /test-queue needs test-cache/ },
    );
    assert.throws(() => FakeQueueProvider.create('other').attach(), {
      message: /already has a provider \(fake\)/,
    });
    MemoryCacheProvider.create('main').memory({ size: 5 }).attach();
    MemoryCacheProvider.create('orders').attach();
    assert.doesNotThrow(() => {
      provider.verify();
    });
    assert.equal(provider.get(TestCacheProvider, 'orders').label, 'memory:orders');
    assert.equal(provider.get(MemoryCacheProvider, 'main').size, 5);
    assert.equal(provider.report()['test-cache'], 'memory:main, memory:orders');
    assert.throws(() => MemoryCacheProvider.create('main').attach(), {
      message: /already has a provider named "main"/,
    });
    assert.throws(() => MemoryCacheProvider.create('Main').attach(), { message: /kebab-case/ });
    testMatch.same(provider.areas(), testMatch.someOf(['log-writer', 'test-cache']));
    clearTestAreas();
  });

  test('[common-t932] prints the report as one log line', () => {
    const lines = logger.$testCapture();
    provider.print();
    testMatch.like(lines[0], {
      logger: 'leyyo.core.ProviderPool',
      message: 'providers',
    });
  });

  test('[common-t933] a setup has only setup methods, each once; it attaches once; the provider has none', () => {
    clearTestAreas();
    const setup = MemoryCacheProvider.create('cache-a').memory({ size: 1 });
    assert.equal('native' in setup, false);
    assert.throws(() => setup.memory({ size: 2 }), { message: /\.memory\(\) can be called once/ });
    const cache = setup.attach();
    assert.equal('memory' in cache, false);
    assert.equal('attach' in cache, false);
    assert.throws(() => setup.attach(), { message: /already attached/ });
    assert.throws(() => setup.memory({ size: 3 }), { message: /already attached/ });
    clearTestAreas();
  });

  test('[common-t934] a setup left without attach() is attached at the start, then closed', () => {
    const setup = MemoryCacheProvider.create('later');
    provider.verify();
    assert.equal(provider.find(MemoryCacheProvider, 'later')?.name, 'later');
    assert.throws(() => setup.attach(), testMatch.error({ code: 'leyyo.core.provider.attached' }));
  });

  test('[common-t935] named(name) is create(name)', () => {
    assert.equal(MemoryCacheProvider.named('second').attach().name, 'second');
  });

  test('[common-t936] the areas of Leyyo include the gRPC server and client', () => {
    testMatch.same(
      BUILTIN_PROVIDER_AREAS,
      testMatch.someOf(['http-server', 'http-client', 'grpc-server', 'grpc-client']),
    );
  });
});

describe('an area is told of every attach', () => {
  afterEach(() => {
    provider.$testClear('test-watch');
    watched.length = 0;
    watch.fail = false;
  });

  test('[common-t2055] onAttach of an area is called once per attach, with the provider already in the pool, also for a setup left without attach()', () => {
    const first = FakeWatchProvider.create('first').attach();
    testMatch.same(watched, ['first:true']);
    FakeWatchProvider.create('left');
    testMatch.same(watched, ['first:true']);
    provider.verify();
    testMatch.same(watched, ['first:true', 'left:true']);
    // Reading the pool tells nobody again.
    assert.equal(provider.get(TestWatchProvider, 'first'), first);
    provider.verify();
    testMatch.same(watched, ['first:true', 'left:true']);
  });

  test('[common-t2056] a refused attach is not told; other areas are not told of it', () => {
    FakeWatchProvider.create('one').attach();
    assert.throws(
      () => FakeWatchProvider.create('one').attach(),
      testMatch.error({ code: 'leyyo.core.provider.duplicate-name' }),
    );
    clearTestAreas();
    MemoryCacheProvider.create('other-area').attach();
    testMatch.same(watched, ['one:true']);
    clearTestAreas();
  });

  test('[common-t2057] what onAttach throws fails the attach; the provider stays in the pool and its setup is used', () => {
    watch.fail = true;
    const setup = FakeWatchProvider.create('refused');
    assert.throws(() => setup.attach(), testMatch.error({ code: 'test.watch.refused' }));
    testMatch.same(watched, ['refused:true']);
    assert.equal(provider.find(TestWatchProvider, 'refused')?.name, 'refused');
    assert.throws(() => setup.attach(), testMatch.error({ code: 'leyyo.core.provider.attached' }));
    // A setup left without attach() fails the start the same way.
    FakeWatchProvider.create('left-refused');
    assert.throws(
      () => {
        provider.verify();
      },
      testMatch.error({ code: 'test.watch.refused' }),
    );
  });

  test('[common-t2058] a test reset empties the area and keeps its hook; only a definition sets it', () => {
    FakeWatchProvider.create('again').attach();
    provider.$testClear('test-watch');
    FakeWatchProvider.create('again').attach();
    provider.$testReset();
    FakeWatchProvider.create('again').attach();
    testMatch.same(watched, ['again:true', 'again:true', 'again:true']);
    // Another class cannot take the area over, with or without a hook of its own.
    assert.throws(
      () => {
        provider.defineArea<TestQueueProvider>({
          area: 'test-watch',
          base: TestQueueProvider,
          onAttach: () => {
            watched.push('taken-over');
          },
        });
      },
      testMatch.error({ code: 'leyyo.core.provider.duplicate-area' }),
    );
    FakeWatchProvider.create('after').attach();
    testMatch.same(watched.slice(3), ['after:true']);
  });
});

// The fake packages of a driver built on another driver (`test/fixtures/chain`).
const CHAIN = ['@test/chain-pool', '@test/chain-base', '@test/chain-ext', '@test/chain-third'];
const REFUSED = testMatch.error({ code: 'leyyo.core.pool.attach-from-package' });

function chainUrl(name: string): string {
  return new URL(`./fixtures/chain/${name}/${name}.ts`, import.meta.url).href;
}

// The pool, the base driver and the third package; the driver on the driver registers per test.
function registerChain(): void {
  packageGuard.register('@test/chain-pool', chainUrl('pool'));
  packageGuard.register('@test/chain-base', chainUrl('base'));
  packageGuard.register('@test/chain-third', chainUrl('third'));
}

describe('only the application attaches', () => {
  afterEach(() => {
    clearTestAreas();
    packageGuard.$testReset('@test/attacher');
    for (const name of CHAIN) {
      packageGuard.$testReset(name);
    }
  });

  test('[common-t937] an attach while the container creates an instance is refused, also in a fork', () => {
    @Injectable()
    class Opener {
      readonly cache = MemoryCacheProvider.create('in-ctor').attach();
    }
    const scope = new Container();
    assert.throws(
      () => scope.get(Opener),
      testMatch.error({ code: 'leyyo.core.pool.attach-in-construction' }),
    );
    const Forked = fork(Opener, 'test.provider.ForkedOpener');
    assert.throws(
      () => scope.get(Forked),
      testMatch.error({ code: 'leyyo.core.pool.attach-in-construction' }),
    );
    const made = token<unknown>('test.provider.Made');
    scope.provide(made, { useFactory: () => MemoryCacheProvider.create('in-factory').attach() });
    assert.throws(
      () => scope.get(made),
      testMatch.error({ code: 'leyyo.core.pool.attach-in-construction' }),
    );
  });

  test('[common-t2282] a package whose guard stands in the folder of leyyo is known by its code beside it', async () => {
    const { attachHere } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@test/attacher',
      new URL('./fixtures/attacher/leyyo/guard.ts', import.meta.url).href,
    );
    try {
      assert.throws(
        () => attachHere(MemoryCacheProvider.create('from-lib')),
        testMatch.error({
          code: 'leyyo.core.pool.attach-from-package',
          params: { package: '@test/attacher' },
        }),
      );
    } finally {
      packageGuard.$testReset('@test/attacher');
    }
  });

  test('[common-t938] an attach from the code of another package is refused', async () => {
    const { attachHere } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@test/attacher',
      new URL('./fixtures/attacher/attach.ts', import.meta.url).href,
    );
    assert.throws(
      () => attachHere(MemoryCacheProvider.create('from-lib')),
      testMatch.error({
        code: 'leyyo.core.pool.attach-from-package',
        params: { package: '@test/attacher' },
      }),
    );
  });

  test('[common-t939] the application attaches, also through a callback a package calls', async () => {
    const { callBack } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@test/attacher',
      new URL('./fixtures/attacher/attach.ts', import.meta.url).href,
    );
    assert.equal(MemoryCacheProvider.create('from-app').attach().name, 'from-app');
    const attached = callBack(() => MemoryCacheProvider.create('via-callback').attach());
    assert.equal((attached as Provider).name, 'via-callback');
    assert.equal(
      packageGuard.packageOf(new URL('../src/index.ts', import.meta.url).href),
      '@leyyo/core',
    );
    assert.equal(packageGuard.packageOf(import.meta.url), undefined);
  });

  test('[common-t940] a built package owns its src too, where source maps point its frames', () => {
    packageGuard.register('@test/built', 'file:///work/built/dist/guard.js');
    try {
      assert.equal(packageGuard.packageOf('/work/built/dist/setup.js'), '@test/built');
      assert.equal(packageGuard.packageOf('/work/built/src/setup.ts'), '@test/built');
      assert.equal(packageGuard.packageOf('/work/built/test/fixture.ts'), undefined);
    } finally {
      packageGuard.$testReset('@test/built');
    }
  });

  test('[common-t941] the test kit attaches for the application', async () => {
    const { attachHere } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@leyyo/test',
      new URL('./fixtures/attacher/attach.ts', import.meta.url).href,
    );
    try {
      assert.equal(
        (attachHere(MemoryCacheProvider.create('from-kit')) as Provider).name,
        'from-kit',
      );
    } finally {
      packageGuard.$testReset('@leyyo/test');
    }
  });

  test('[common-t942] without buildsOn, two drivers in a row are two packages: the outer one is refused', async () => {
    const { createExt } = await import('./fixtures/chain/ext/ext.ts');
    registerChain();
    packageGuard.register('@test/chain-ext', chainUrl('ext'));
    assert.throws(
      () => createExt('no-chain'),
      testMatch.error({
        code: 'leyyo.core.pool.attach-from-package',
        params: { package: '@test/chain-ext' },
      }),
    );
  });

  test('[common-t943] with buildsOn, creates from both drivers pass; the application creates and attaches', async () => {
    const { createBase } = await import('./fixtures/chain/base/base.ts');
    const { createExt } = await import('./fixtures/chain/ext/ext.ts');
    registerChain();
    packageGuard.register('@test/chain-ext', chainUrl('ext'), {
      buildsOn: ['@test/chain-base', '@test/chain-pool'],
    });
    assert.equal(createBase('base').attach(), 'base');
    // The driver on the driver creates, and its attach() override sits in the stack.
    assert.equal(createExt('ext').attach(), 'ext');
  });

  test('[common-t944] with buildsOn, a third package is refused: its creates and its attaches', async () => {
    const { createExt } = await import('./fixtures/chain/ext/ext.ts');
    const { attachHere, createBaseHere, createExtHere } =
      await import('./fixtures/chain/third/third.ts');
    registerChain();
    packageGuard.register('@test/chain-ext', chainUrl('ext'), {
      buildsOn: ['@test/chain-base', '@test/chain-pool'],
    });
    assert.throws(() => createExtHere('third-ext'), REFUSED);
    assert.throws(() => createBaseHere('third-base'), REFUSED);
    assert.throws(
      () => attachHere(createExt('lent')),
      testMatch.error({
        code: 'leyyo.core.pool.attach-from-package',
        params: { package: '@test/chain-third' },
      }),
    );
  });
});

/** A queue a test attaches in place of the application's own. */
class StandInQueueProvider extends TestQueueProvider {
  readonly native = undefined;

  static create(name?: string): ProviderSetup<StandInQueueProvider> {
    return new ProviderSetup(name, (_o, n) => new StandInQueueProvider(n));
  }

  protected constructor(name?: string) {
    super('stand-in', name);
  }

  override isStandIn(): boolean {
    return true;
  }
}

/** A cache a test attaches in place of the application's cache of one name. */
class StandInCacheProvider extends TestCacheProvider {
  readonly native = new Map<string, unknown>();

  static create(name?: string): ProviderSetup<StandInCacheProvider> {
    return new ProviderSetup(name, (_o, n) => new StandInCacheProvider(n));
  }

  protected constructor(name?: string) {
    super('stand-in', name);
  }

  override isStandIn(): boolean {
    return true;
  }
}

describe('a stand-in of a test (nvl-1036)', () => {
  afterEach(() => {
    clearTestAreas();
  });

  test("[common-t2141] a stand-in attached first makes the application's attach of its own provider attach nothing and return the stand-in", () => {
    MemoryCacheProvider.create().attach();
    const standIn = StandInQueueProvider.create().attach();
    assert.equal(FakeQueueProvider.create().attach(), standIn);
    assert.equal(provider.get(TestQueueProvider), standIn);
    // Without isStandIn the second provider is refused, as before.
    clearTestAreas();
    MemoryCacheProvider.create().attach();
    FakeQueueProvider.create().attach();
    assert.throws(
      () => FakeQueueProvider.create().attach(),
      testMatch.error({ code: 'leyyo.core.provider.already-defined' }),
    );
  });

  test('[common-t2142] in an area of several the stand-in replaces only the provider of its name', () => {
    // Without a name a provider is named after its technology, so the names are given.
    const main = StandInCacheProvider.create('main').attach();
    assert.equal(MemoryCacheProvider.create('main').attach(), main);
    const other = MemoryCacheProvider.create('other').attach();
    assert.ok(other instanceof MemoryCacheProvider);
    testMatch.same(
      [provider.get(TestCacheProvider, 'main'), provider.get(TestCacheProvider, 'other')],
      [main, other],
    );
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import {
  BUILTIN_PROVIDER_AREAS,
  Container,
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

function clearTestAreas(): void {
  provider.$testClear('test-cache');
  provider.$testClear('test-queue');
}

describe('[15.1] provider pool', () => {
  it('[15.1.1] the core attaches no log providers; an attached writer takes the lines', () => {
    expect(provider.report()['log-writer']).toBeUndefined();
    expect(provider.report()['log-schema']).toBeUndefined();
    expect(logger.writer).toBeUndefined();
    const silent = SilentWriterProvider.create('quiet').attach();
    expect(provider.report()['log-writer']).toBe('silent:quiet');
    expect(logger.writer).toBe(silent);
    expect(provider.get(LogWriterProvider)).toBe(silent);
    expect(provider.get(SilentWriterProvider)).toBe(silent);
  });

  it('[15.1.2] one provider per area unless it holds several; class, area and requirements are checked', () => {
    clearTestAreas();
    expect(provider.find(TestQueueProvider)).toBeUndefined();
    expect(() => provider.get(TestQueueProvider)).toThrow('No provider extends TestQueueProvider');
    FakeQueueProvider.create().attach();
    expect(() => {
      provider.verify();
    }).toThrow('test-queue needs test-cache');
    expect(() => FakeQueueProvider.create('other').attach()).toThrow(
      'already has a provider (fake)',
    );
    MemoryCacheProvider.create('main').memory({ size: 5 }).attach();
    MemoryCacheProvider.create('orders').attach();
    expect(() => {
      provider.verify();
    }).not.toThrow();
    expect(provider.get(TestCacheProvider, 'orders').label).toBe('memory:orders');
    expect(provider.get(MemoryCacheProvider, 'main').size).toBe(5);
    expect(provider.report()['test-cache']).toBe('memory:main, memory:orders');
    expect(() => MemoryCacheProvider.create('main').attach()).toThrow(
      'already has a provider named "main"',
    );
    expect(() => MemoryCacheProvider.create('Main').attach()).toThrow('kebab-case');
    expect(provider.areas()).toEqual(expect.arrayContaining(['log-writer', 'test-cache']));
    clearTestAreas();
  });

  it('[15.1.3] prints the report as one log line', () => {
    const lines = logger.$testCapture();
    provider.print();
    expect(lines[0]).toMatchObject({
      logger: 'leyyo.core.ProviderPool',
      message: 'providers',
    });
  });

  it('[15.1.4] a setup has only setup methods, each once; it attaches once; the provider has none', () => {
    clearTestAreas();
    const setup = MemoryCacheProvider.create('cache-a').memory({ size: 1 });
    expect('native' in setup).toBe(false);
    expect(() => setup.memory({ size: 2 })).toThrow('.memory() can be called once');
    const cache = setup.attach();
    expect('memory' in cache).toBe(false);
    expect('attach' in cache).toBe(false);
    expect(() => setup.attach()).toThrow('already attached');
    expect(() => setup.memory({ size: 3 })).toThrow('already attached');
    clearTestAreas();
  });

  it('[15.1.5] a setup left without attach() is attached at the start, then closed', () => {
    const setup = MemoryCacheProvider.create('later');
    provider.verify();
    expect(provider.find(MemoryCacheProvider, 'later')?.name).toBe('later');
    expect(() => setup.attach()).toThrow(
      expect.objectContaining({ code: 'leyyo.core.provider.attached' }),
    );
  });

  it('[15.1.6] named(name) is create(name)', () => {
    expect(MemoryCacheProvider.named('second').attach().name).toBe('second');
  });

  it('[15.1.7] the areas of Leyyo include the gRPC server and client', () => {
    expect(BUILTIN_PROVIDER_AREAS).toEqual(
      expect.arrayContaining(['http-server', 'http-client', 'grpc-server', 'grpc-client']),
    );
  });
});

// The fake packages of a driver built on another driver (`test/fixtures/chain`).
const CHAIN = ['@test/chain-pool', '@test/chain-base', '@test/chain-ext', '@test/chain-third'];
const REFUSED: unknown = expect.objectContaining({ code: 'leyyo.core.pool.attach-from-package' });

function chainUrl(name: string): string {
  return new URL(`./fixtures/chain/${name}/${name}.ts`, import.meta.url).href;
}

// The pool, the base driver and the third package; the driver on the driver registers per test.
function registerChain(): void {
  packageGuard.register('@test/chain-pool', chainUrl('pool'));
  packageGuard.register('@test/chain-base', chainUrl('base'));
  packageGuard.register('@test/chain-third', chainUrl('third'));
}

describe('[15.2] only the application attaches', () => {
  afterEach(() => {
    clearTestAreas();
    packageGuard.$testReset('@test/attacher');
    for (const name of CHAIN) {
      packageGuard.$testReset(name);
    }
  });

  it('[15.2.1] an attach while the container creates an instance is refused, also in a fork', () => {
    @Injectable()
    class Opener {
      readonly cache = MemoryCacheProvider.create('in-ctor').attach();
    }
    const scope = new Container();
    expect(() => scope.get(Opener)).toThrow(
      expect.objectContaining({ code: 'leyyo.core.pool.attach-in-construction' }),
    );
    const Forked = fork(Opener, 'test.provider.ForkedOpener');
    expect(() => scope.get(Forked)).toThrow(
      expect.objectContaining({ code: 'leyyo.core.pool.attach-in-construction' }),
    );
    const made = token<unknown>('test.provider.Made');
    scope.provide(made, { useFactory: () => MemoryCacheProvider.create('in-factory').attach() });
    expect(() => scope.get(made)).toThrow(
      expect.objectContaining({ code: 'leyyo.core.pool.attach-in-construction' }),
    );
  });

  it('[15.2.2] an attach from the code of another package is refused', async () => {
    const { attachHere } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@test/attacher',
      new URL('./fixtures/attacher/attach.ts', import.meta.url).href,
    );
    expect(() => attachHere(MemoryCacheProvider.create('from-lib'))).toThrow(
      expect.objectContaining({
        code: 'leyyo.core.pool.attach-from-package',
        params: expect.objectContaining({ package: '@test/attacher' }) as unknown,
      }),
    );
  });

  it('[15.2.3] the application attaches, also through a callback a package calls', async () => {
    const { callBack } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@test/attacher',
      new URL('./fixtures/attacher/attach.ts', import.meta.url).href,
    );
    expect(MemoryCacheProvider.create('from-app').attach().name).toBe('from-app');
    const attached = callBack(() => MemoryCacheProvider.create('via-callback').attach());
    expect((attached as Provider).name).toBe('via-callback');
    expect(packageGuard.packageOf(new URL('../src/index.ts', import.meta.url).href)).toBe(
      '@leyyo/core',
    );
    expect(packageGuard.packageOf(import.meta.url)).toBeUndefined();
  });

  it('[15.2.4] a built package owns its src too, where source maps point its frames', () => {
    packageGuard.register('@test/built', 'file:///work/built/dist/guard.js');
    try {
      expect(packageGuard.packageOf('/work/built/dist/setup.js')).toBe('@test/built');
      expect(packageGuard.packageOf('/work/built/src/setup.ts')).toBe('@test/built');
      expect(packageGuard.packageOf('/work/built/test/fixture.ts')).toBeUndefined();
    } finally {
      packageGuard.$testReset('@test/built');
    }
  });

  it('[15.2.5] the test kit attaches for the application', async () => {
    const { attachHere } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@leyyo/test',
      new URL('./fixtures/attacher/attach.ts', import.meta.url).href,
    );
    try {
      expect((attachHere(MemoryCacheProvider.create('from-kit')) as Provider).name).toBe(
        'from-kit',
      );
    } finally {
      packageGuard.$testReset('@leyyo/test');
    }
  });

  it('[15.2.6] without buildsOn, two drivers in a row are two packages: the outer one is refused', async () => {
    const { createExt } = await import('./fixtures/chain/ext/ext.ts');
    registerChain();
    packageGuard.register('@test/chain-ext', chainUrl('ext'));
    expect(() => createExt('no-chain')).toThrow(
      expect.objectContaining({
        code: 'leyyo.core.pool.attach-from-package',
        params: expect.objectContaining({ package: '@test/chain-ext' }) as unknown,
      }),
    );
  });

  it('[15.2.7] with buildsOn, creates from both drivers pass; the application creates and attaches', async () => {
    const { createBase } = await import('./fixtures/chain/base/base.ts');
    const { createExt } = await import('./fixtures/chain/ext/ext.ts');
    registerChain();
    packageGuard.register('@test/chain-ext', chainUrl('ext'), {
      buildsOn: ['@test/chain-base', '@test/chain-pool'],
    });
    expect(createBase('base').attach()).toBe('base');
    // The driver on the driver creates, and its attach() override sits in the stack.
    expect(createExt('ext').attach()).toBe('ext');
  });

  it('[15.2.8] with buildsOn, a third package is refused: its creates and its attaches', async () => {
    const { createExt } = await import('./fixtures/chain/ext/ext.ts');
    const { attachHere, createBaseHere, createExtHere } =
      await import('./fixtures/chain/third/third.ts');
    registerChain();
    packageGuard.register('@test/chain-ext', chainUrl('ext'), {
      buildsOn: ['@test/chain-base', '@test/chain-pool'],
    });
    expect(() => createExtHere('third-ext')).toThrow(REFUSED);
    expect(() => createBaseHere('third-base')).toThrow(REFUSED);
    expect(() => attachHere(createExt('lent'))).toThrow(
      expect.objectContaining({
        code: 'leyyo.core.pool.attach-from-package',
        params: expect.objectContaining({ package: '@test/chain-third' }) as unknown,
      }),
    );
  });
});

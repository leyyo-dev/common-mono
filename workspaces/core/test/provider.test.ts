import { afterEach, describe, expect, it } from 'vitest';
import {
  logger,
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
  provider.setSlot('test-cache', undefined, false);
  provider.setSlot('test-queue', undefined, false);
}

describe('[15.1] provider pool', () => {
  it('[15.1.1] shows the default log providers; an attached writer replaces the default', () => {
    // Before any reset: on Node.js the default writer is stdout.
    expect(provider.report()).toMatchObject({ 'log-writer': 'stdout', 'log-schema': 'leyyo' });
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
      fields: { 'log-writer': 'capture' },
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

  it('[15.1.5] a setup that was never attached stops the start', () => {
    MemoryCacheProvider.create('forgotten');
    expect(() => {
      provider.verify();
    }).toThrow('never attached');
  });
});

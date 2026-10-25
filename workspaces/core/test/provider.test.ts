import { afterEach, describe, expect, it } from 'vitest';
import { logger, Provider, provider, type LogFormat, LogWriterProvider } from '@leyyo/core';

afterEach(() => {
  logger.$testReset();
});

/** A cache area of this test, with one fake technology. */
abstract class TestCacheProvider extends Provider<Map<string, unknown>> {
  readonly area = 'test-cache';
}

class MemoryCacheProvider extends TestCacheProvider {
  readonly native = new Map<string, unknown>();
  constructor(name?: string) {
    super('memory', name);
  }
}

abstract class TestQueueProvider extends Provider<undefined> {
  readonly area = 'test-queue';
}

class FakeQueueProvider extends TestQueueProvider {
  readonly native = undefined;
  constructor(name?: string) {
    super('fake', name);
  }
}

provider.defineArea<TestCacheProvider>({
  area: 'test-cache',
  base: TestCacheProvider,
});
provider.defineArea<TestQueueProvider>({
  area: 'test-queue',
  base: TestQueueProvider,
  requires: ['test-cache'],
});

describe('[15.1] provider pool', () => {
  it('[15.1.1] shows the default log providers; a defined writer replaces the default', () => {
    expect(provider.report()).toMatchObject({ 'log-writer': 'console', 'log-schema': 'leyyo' });
    class Silent extends LogWriterProvider<undefined> {
      readonly formats: readonly LogFormat[] = ['json', 'text'];
      readonly native = undefined;
      protected write(): void {
        // writes nothing
      }
    }
    const silent = new Silent('silent', { name: 'quiet' });
    provider.define(silent);
    expect(provider.report()['log-writer']).toBe('silent:quiet');
    expect(logger.writer).toBe(silent);
    expect(provider.get(LogWriterProvider)).toBe(silent);
    expect(provider.get(Silent)).toBe(silent);
  });

  it('[15.1.2] one provider per area; the class and the area are checked; required areas too', () => {
    provider.setSlot('test-cache', undefined, false);
    provider.setSlot('test-queue', undefined, false);
    expect(provider.find(TestCacheProvider)).toBeUndefined();
    expect(() => provider.get(TestCacheProvider)).toThrow('No provider extends TestCacheProvider');
    provider.define(new FakeQueueProvider());
    expect(() => {
      provider.verify();
    }).toThrow('test-queue needs test-cache');
    provider.define(new MemoryCacheProvider('main'));
    expect(() => {
      provider.verify();
    }).not.toThrow();
    expect(provider.get(TestCacheProvider).label).toBe('memory:main');
    expect(() => {
      provider.define(new MemoryCacheProvider('other'));
    }).toThrow('already has a provider (memory:main)');
    expect(() => {
      provider.define({ area: 'test-cache', name: 'x' } as unknown as Provider);
    }).toThrow('must extend TestCacheProvider');
    expect(() => {
      provider.define({ area: 'nowhere', name: 'x' } as unknown as Provider);
    }).toThrow('is not defined');
    expect(() => new MemoryCacheProvider('Main')).toThrow('kebab-case');
    expect(provider.areas()).toEqual(expect.arrayContaining(['log-writer', 'test-cache']));
    provider.setSlot('test-cache', undefined, false);
    provider.setSlot('test-queue', undefined, false);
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
});

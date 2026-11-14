import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestStage, DeveloperError, packageGuard, systemInfo } from '@leyyo/core';

// The packages the tests below register; each test starts without them.
const registered = ['@leyyo/test-guard', '@leyyo/test-app', '@leyyo/test-lib'];
const mainName = systemInfo.name;
const isMainFree = mainName !== undefined && !packageGuard.has(mainName);

describe('[24.1] package guard', () => {
  afterEach(() => {
    for (const name of [...registered, ...(isMainFree ? [mainName] : [])]) {
      packageGuard.$testReset(name);
    }
  });

  it('[24.1.1] leyyo/core sets its key on globalThis under the shared symbol', () => {
    expect((globalThis as Record<symbol, unknown>)[Symbol.for('@leyyo/core/registry')]).toBe(true);
    expect(packageGuard.has('@leyyo/core')).toBe(true);
  });

  it('[24.1.2] importing leyyo/core again throws duplicate-package with its name', async () => {
    vi.resetModules();
    const error = await import('@leyyo/core').then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as DeveloperError).name).toBe('DeveloperError');
    expect((error as DeveloperError).code).toBe('leyyo.core.package.duplicate');
    expect((error as DeveloperError).params['packageName']).toBe('@leyyo/core');
  });

  it('[24.1.3] a package registers once; $testReset lets it register again', () => {
    packageGuard.register('@leyyo/test-guard');
    expect(() => {
      packageGuard.register('@leyyo/test-guard');
    }).toThrow(DeveloperError);
    packageGuard.$testReset('@leyyo/test-guard');
    expect(packageGuard.has('@leyyo/test-guard')).toBe(false);
    packageGuard.register('@leyyo/test-guard');
    expect(packageGuard.has('@leyyo/test-guard')).toBe(true);
  });

  it('[24.1.4] the application registers its guard: its assets are found, its files are its own', () => {
    const url = new URL('./fixtures/app/src/guard.ts', import.meta.url).href;
    const file = new URL('./fixtures/app/src/main.ts', import.meta.url).href;
    packageGuard.register('@leyyo/test-app', url, { isApplication: true });
    packageGuard.register(
      '@leyyo/test-lib',
      new URL('./fixtures/lib/src/guard.ts', import.meta.url).href,
    );
    // The application's files are no package's, so it may attach from them.
    expect(packageGuard.packageOf(file)).toBeUndefined();
    expect(packageGuard.packageOf(new URL('./fixtures/lib/src/x.ts', import.meta.url).href)).toBe(
      '@leyyo/test-lib',
    );
  });

  // Runs only where the main script belongs to a package that has not registered itself.
  it.runIf(isMainFree)(
    '[24.1.5] without the option, the package of the main script is the application',
    () => {
      packageGuard.register(
        mainName ?? '',
        new URL('./fixtures/main/src/guard.ts', import.meta.url).href,
      );
      expect(
        packageGuard.packageOf(new URL('./fixtures/main/src/main.ts', import.meta.url).href),
      ).toBeUndefined();
    },
  );

  it('[24.1.6] chainOf: the packages built on and building on, each way to its end; no siblings', () => {
    const names = ['@leyyo/test-pool', '@leyyo/test-base', '@leyyo/test-ext', '@leyyo/test-side'];
    try {
      packageGuard.register('@leyyo/test-pool');
      packageGuard.register('@leyyo/test-base', undefined, { buildsOn: ['@leyyo/test-pool'] });
      packageGuard.register('@leyyo/test-ext', undefined, { buildsOn: ['@leyyo/test-base'] });
      packageGuard.register('@leyyo/test-side', undefined, { buildsOn: ['@leyyo/test-base'] });
      expect([...packageGuard.chainOf('@leyyo/test-ext')].sort()).toEqual([
        '@leyyo/test-base',
        '@leyyo/test-ext',
        '@leyyo/test-pool',
      ]);
      expect([...packageGuard.chainOf('@leyyo/test-pool')].sort()).toEqual([...names].sort());
      expect([...packageGuard.chainOf('@leyyo/test-other')]).toEqual(['@leyyo/test-other']);
      packageGuard.$testReset('@leyyo/test-ext');
      expect(packageGuard.chainOf('@leyyo/test-ext').size).toBe(1);
    } finally {
      for (const name of names) {
        packageGuard.$testReset(name);
      }
    }
  });
});

describe('[24.2] test stage', () => {
  it('[24.2.1] every store is its own; unstage gives the value back once', () => {
    const first = createTestStage<string, number>();
    const second = createTestStage<string, number>();
    first.stage('a', 1);
    expect(first.has('a')).toBe(true);
    expect(second.has('a')).toBe(false);
    expect(first.unstage('a')).toBe(1);
    expect(first.unstage('a')).toBeUndefined();
  });
});

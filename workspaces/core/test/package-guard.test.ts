import { describe, expect, it, vi } from 'vitest';
import { createTestStage, DeveloperError, packageGuard } from '@leyyo/core';

describe('[24.1] package guard', () => {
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
    packageGuard.$testReset('@leyyo/test-guard');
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

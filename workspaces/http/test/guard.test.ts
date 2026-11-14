import { describe, expect, it } from 'vitest';
import { packageGuard } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import '@leyyo/common-http';

describe('[2.1] one copy per process', () => {
  it('[2.1.1] the key is set on globalThis under the shared symbol', () => {
    expect((globalThis as Record<symbol, unknown>)[Symbol.for('@leyyo/common-http/registry')]).toBe(
      true,
    );
    expect(packageGuard.has('@leyyo/common-http')).toBe(true);
  });

  it('[2.1.2] a second copy of the guard throws a duplicate-package error with its name', async () => {
    // Another module id of the same file: a second copy of the package next to the first.
    const again = '../src/guard.ts?again';
    const error = await testTool.rejectionOf(import(again));
    expect(
      testTool.codeOf(() => {
        throw error;
      }),
    ).toBe('leyyo.core.package.duplicate');
    expect((error as { params: Record<string, unknown> }).params['packageName']).toBe(
      '@leyyo/common-http',
    );
  });
});

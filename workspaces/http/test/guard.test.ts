import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { packageGuard } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import '@leyyo/common-http';

describe('[2.1] one copy per process', () => {
  test('[2.1.1] the key is set on globalThis under the shared symbol', () => {
    assert.equal(
      (globalThis as Record<symbol, unknown>)[Symbol.for('@leyyo/common-http/registry')],
      true,
    );
    assert.equal(packageGuard.has('@leyyo/common-http'), true);
  });

  test('[2.1.2] a second copy of the guard throws a duplicate-package error with its name', async () => {
    // Another module id of the same file: a second copy of the package next to the first.
    const again = '../src/guard.ts?again';
    const error = await testTool.rejectionOf(import(again));
    assert.equal(
      testTool.codeOf(() => {
        throw error;
      }),
      'leyyo.core.package.duplicate',
    );
    assert.equal(
      (error as { params: Record<string, unknown> }).params['packageName'],
      '@leyyo/common-http',
    );
  });
});

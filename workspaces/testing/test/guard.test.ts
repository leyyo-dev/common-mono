import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { packageGuard } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import '@leyyo/common-testing';

describe('one copy per process', () => {
  test('[common-t2310] the key is set on globalThis under the shared symbol', () => {
    assert.equal(
      (globalThis as Record<symbol, unknown>)[Symbol.for('@leyyo/common-testing/registry')],
      true,
    );
    assert.equal(packageGuard.has('@leyyo/common-testing'), true);
  });

  test('[common-t2311] a second copy of the guard throws a duplicate-package error with its name', async () => {
    // Another module id of the same file: a second copy of the package next to the first.
    const again = '../src/leyyo/guard.ts?again';
    const error = await testTool.rejectionOf(import(again));
    assert.equal(
      testTool.codeOf(() => {
        throw error;
      }),
      'leyyo.core.package.duplicate',
    );
    assert.equal(
      (error as { params: Record<string, unknown> }).params['packageName'],
      '@leyyo/common-testing',
    );
  });
});

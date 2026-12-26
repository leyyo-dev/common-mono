import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import { createTestStage, DeveloperError, packageGuard, systemInfo } from '@leyyo/core';

// The packages the tests below register; each test starts without them.
const registered = ['@leyyo/test-guard', '@leyyo/test-app', '@leyyo/test-lib'];
const mainName = systemInfo.name;
const isMainFree = mainName !== undefined && !packageGuard.has(mainName);

describe('package guard', () => {
  afterEach(() => {
    for (const name of [...registered, ...(isMainFree ? [mainName] : [])]) {
      packageGuard.$testReset(name);
    }
  });

  test('[common-t876] leyyo/core sets its key on globalThis under the shared symbol', () => {
    assert.equal((globalThis as Record<symbol, unknown>)[Symbol.for('@leyyo/core/registry')], true);
    assert.equal(packageGuard.has('@leyyo/core'), true);
  });

  test('[common-t877] importing leyyo/core again throws duplicate-package with its name', async () => {
    vi.resetModules();
    const error = await import('@leyyo/core').then(
      () => undefined,
      (e: unknown) => e,
    );
    assert.ok(error instanceof Error);
    assert.equal((error as DeveloperError).name, 'DeveloperError');
    assert.equal((error as DeveloperError).code, 'leyyo.core.package.duplicate');
    assert.equal((error as DeveloperError).params['packageName'], '@leyyo/core');
    // No frame is the application's, so the params name the second copy's folder.
    assert.equal(typeof (error as DeveloperError).params['second'], 'string');
  });

  test('[common-t878] a package registers once, a second copy names both folders; $testReset lets it register again', () => {
    packageGuard.register('@leyyo/test-guard');
    assert.throws(() => {
      packageGuard.register('@leyyo/test-guard');
    }, DeveloperError);
    packageGuard.$testReset('@leyyo/test-guard');
    // With the guards' addresses, both copies are named.
    packageGuard.register('@leyyo/test-guard', 'file:///app/node_modules/a/dist/guard.js');
    assert.throws(
      () => {
        packageGuard.register('@leyyo/test-guard', 'file:///app/node_modules/b/dist/guard.js');
      },
      (e: unknown) =>
        e instanceof DeveloperError &&
        e.params['first'] === '/app/node_modules/a/dist/' &&
        e.params['second'] === '/app/node_modules/b/dist/' &&
        e.message.includes('from /app/node_modules/b/dist/;'),
    );
    packageGuard.$testReset('@leyyo/test-guard');
    assert.equal(packageGuard.has('@leyyo/test-guard'), false);
    packageGuard.register('@leyyo/test-guard');
    assert.equal(packageGuard.has('@leyyo/test-guard'), true);
  });

  test('[common-t2280] a guard in the folder of leyyo registers the folder above it, built and as a source', () => {
    packageGuard.register('@leyyo/test-guard', 'file:///app/node_modules/a/dist/leyyo/guard.js');
    packageGuard.register('@leyyo/test-lib', 'file:///repo/workspaces/lib/src/leyyo/guard.ts');
    for (const [file, name] of [
      ['/app/node_modules/a/dist/orders/order.js', '@leyyo/test-guard'],
      ['/app/node_modules/a/dist/leyyo/namespace.js', '@leyyo/test-guard'],
      // Where the source maps point the frames of the built files.
      ['/app/node_modules/a/src/orders/order.ts', '@leyyo/test-guard'],
      ['/repo/workspaces/lib/src/index.ts', '@leyyo/test-lib'],
      ['/repo/workspaces/lib/test/index.test.ts', undefined],
      ['/app/node_modules/a/other/x.js', undefined],
    ] as const) {
      assert.equal(packageGuard.packageOf(file), name, file);
    }
    // A second copy names the folders of the packages, whichever place its guard has.
    assert.throws(
      () => {
        packageGuard.register(
          '@leyyo/test-guard',
          'file:///app/node_modules/b/dist/leyyo/guard.js',
        );
      },
      testMatch.error({
        code: 'leyyo.core.package.duplicate',
        params: { first: '/app/node_modules/a/dist/', second: '/app/node_modules/b/dist/' },
      }),
    );
    packageGuard.$testReset('@leyyo/test-guard');
    // Only a guard file moves up: a bundle in a folder of that name keeps its own.
    packageGuard.register('@leyyo/test-guard', 'file:///srv/leyyo/main.js');
    assert.equal(packageGuard.packageOf('/srv/leyyo/chunk.js'), '@leyyo/test-guard');
    assert.equal(packageGuard.packageOf('/srv/other.js'), undefined);
  });

  test('[common-t879] the application registers its guard: its assets are found, its files are its own', () => {
    const url = new URL('./fixtures/app/src/guard.ts', import.meta.url).href;
    const file = new URL('./fixtures/app/src/main.ts', import.meta.url).href;
    packageGuard.register('@leyyo/test-app', url, { isApplication: true });
    packageGuard.register(
      '@leyyo/test-lib',
      new URL('./fixtures/lib/src/guard.ts', import.meta.url).href,
    );
    // The application's files are no package's, so it may attach from them.
    assert.equal(packageGuard.packageOf(file), undefined);
    assert.equal(
      packageGuard.packageOf(new URL('./fixtures/lib/src/x.ts', import.meta.url).href),
      '@leyyo/test-lib',
    );
  });

  // Runs only where the main script belongs to a package that has not registered itself.
  test.runIf(isMainFree)(
    '[common-t880] without the option, the package of the main script is the application',
    () => {
      packageGuard.register(
        mainName ?? '',
        new URL('./fixtures/main/src/guard.ts', import.meta.url).href,
      );
      assert.equal(
        packageGuard.packageOf(new URL('./fixtures/main/src/main.ts', import.meta.url).href),
        undefined,
      );
    },
  );

  test('[common-t881] chainOf: the packages built on and building on, each way to its end; no siblings', () => {
    const names = ['@leyyo/test-pool', '@leyyo/test-base', '@leyyo/test-ext', '@leyyo/test-side'];
    try {
      packageGuard.register('@leyyo/test-pool');
      packageGuard.register('@leyyo/test-base', undefined, { buildsOn: ['@leyyo/test-pool'] });
      packageGuard.register('@leyyo/test-ext', undefined, { buildsOn: ['@leyyo/test-base'] });
      packageGuard.register('@leyyo/test-side', undefined, { buildsOn: ['@leyyo/test-base'] });
      testMatch.same([...packageGuard.chainOf('@leyyo/test-ext')].sort(), [
        '@leyyo/test-base',
        '@leyyo/test-ext',
        '@leyyo/test-pool',
      ]);
      testMatch.same([...packageGuard.chainOf('@leyyo/test-pool')].sort(), [...names].sort());
      testMatch.same([...packageGuard.chainOf('@leyyo/test-other')], ['@leyyo/test-other']);
      packageGuard.$testReset('@leyyo/test-ext');
      assert.equal(packageGuard.chainOf('@leyyo/test-ext').size, 1);
    } finally {
      for (const name of names) {
        packageGuard.$testReset(name);
      }
    }
  });
});

describe('test stage', () => {
  test('[common-t882] every store is its own; unstage gives the value back once', () => {
    const first = createTestStage<string, number>();
    const second = createTestStage<string, number>();
    first.stage('a', 1);
    assert.equal(first.has('a'), true);
    assert.equal(second.has('a'), false);
    assert.equal(first.unstage('a'), 1);
    assert.equal(first.unstage('a'), undefined);
  });
});

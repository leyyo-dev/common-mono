import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import type { EventEmitter } from 'node:events';
import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DeveloperError, logger, packageAssets, packageGuard } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const roots: string[] = [];

/** A folder with `assets/<kind>/<name>` files, and the URL of a guard file next to `assets`. */
function folder(files: Readonly<Record<string, string>>): { dir: string; url: string } {
  const dir = mkdtempSync(join(tmpdir(), 'leyyo-assets-'));
  roots.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, 'assets', path, '..'), { recursive: true });
    writeFileSync(join(dir, 'assets', path), text);
  }
  return { dir, url: pathToFileURL(join(dir, 'guard.js')).href };
}

afterEach(() => {
  packageAssets.$testReset();
  packageGuard.$testReset('@test/a');
  packageGuard.$testReset('@test/b');
  packageGuard.$testReset('@test/watch-error');
  logger.$testReset();
  for (const dir of roots.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('reading', () => {
  test('[common-t258] reads the packages as they registered, then the application', () => {
    const a = folder({ 'i18n/en.json': '{"x":1}', 'i18n/tr.json': '{"x":2}' });
    const b = folder({ 'i18n/en.json': '{"x":3}' });
    const app = folder({ 'i18n/en.json': '{"x":4}', 'i18n/notes.txt': 'skipped' });
    packageGuard.register('@test/a', a.url);
    packageGuard.register('@test/b', b.url);
    packageAssets.useAppDir(join(app.dir, 'assets'));
    // @leyyo/core registers its own texts too; the order of the test packages is what counts.
    const read = packageAssets.read('i18n').filter((f) => f.origin !== '@leyyo/core');
    testMatch.same(
      read.map((f) => [f.origin, f.name, f.value]),
      [
        ['@test/a', 'en.json', { x: 1 }],
        ['@test/a', 'tr.json', { x: 2 }],
        ['@test/b', 'en.json', { x: 3 }],
        ['app', 'en.json', { x: 4 }],
      ],
    );
    testMatch.same(
      packageAssets.read('i18n', 'tr.json').map((f) => f.origin),
      ['@test/a'],
    );
    testMatch.same(packageAssets.read('settings'), []);
  });

  test('[common-t259] a folder that is both a package and the application is read once, as the application', () => {
    const a = folder({ 'i18n/en.json': '{}' });
    packageGuard.register('@test/a', a.url);
    packageAssets.useAppDir(join(a.dir, 'assets'));
    testMatch.same(
      packageAssets.folders().map((f) => f.origin),
      ['app'],
    );
  });

  test('[common-t260] a file that is not JSON is a developer error with its path', () => {
    const a = folder({ 'i18n/en.json': '{ nope' });
    packageGuard.register('@test/a', a.url);
    packageAssets.useAppDir(join(a.dir, 'none'));
    const error = (() => {
      try {
        packageAssets.read('i18n');
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.assets.invalid-file');
    assert.equal(error.params['origin'], '@test/a');
  });

  test('[common-t261] the application folder defaults to assets next to the main script', () => {
    assert.equal(packageAssets.appDir, join(process.argv[1] ?? '', '..', 'assets'));
  });

  test('[common-t2238] an entry in a subfolder finds the assets above it, up to the folder of its package.json', () => {
    const root = mkdtempSync(join(tmpdir(), 'leyyo-assets-'));
    roots.push(root);
    const main = process.argv[1];
    onTestFinished(() => {
      process.argv[1] = main ?? '';
    });
    const folderOf = (script: string): string => {
      process.argv[1] = join(root, script);
      return packageAssets.appDir.slice(root.length + 1);
    };
    const make = (path: string): void => {
      mkdirSync(join(root, path), { recursive: true });
    };
    make('dist/orders');
    make('dist/assets');
    make('assets');
    // Outside a package nothing says how far up the application goes: only the folder next to it.
    assert.equal(folderOf('dist/orders/main.js'), join('dist', 'orders', 'assets'));
    writeFileSync(join(root, 'package.json'), '{}');
    assert.equal(folderOf('dist/orders/main.js'), join('dist', 'assets'));
    assert.equal(folderOf('dist/main.js'), join('dist', 'assets'));
    // Its own folder wins.
    make('dist/catalog/assets');
    assert.equal(folderOf('dist/catalog/main.js'), join('dist', 'catalog', 'assets'));
    // The assets next to package.json are not the built ones: never taken from below.
    assert.equal(folderOf('build/orders/main.js'), join('build', 'orders', 'assets'));
    assert.equal(folderOf('main.js'), 'assets');
  });

  test('[common-t262] in a bundle every package reads its own folder of the shared assets', () => {
    const bundle = folder({
      '@test/a/i18n/en.json': '{"from":"a"}',
      '@test/b/i18n/en.json': '{"from":"b"}',
      'i18n/en.json': '{"from":"app"}',
    });
    packageAssets.add('@test/a', bundle.url);
    packageAssets.add('@test/b', bundle.url);
    packageAssets.useAppDir(join(bundle.dir, 'assets'));
    testMatch.same(
      packageAssets.read('i18n', 'en.json').map((f) => [f.origin, f.value]),
      [
        ['@test/a', { from: 'a' }],
        ['@test/b', { from: 'b' }],
        ['app', { from: 'app' }],
      ],
    );
  });

  test('[common-t2281] a guard in the folder of leyyo reads the assets beside that folder, in a bundle too', () => {
    const at = (dir: string, file: string): string => pathToFileURL(join(dir, file)).href;
    const a = folder({ 'i18n/en.json': '{"from":"a"}', 'leyyo/types.json': '{"types":"a"}' });
    packageGuard.register('@test/a', at(a.dir, 'leyyo/guard.js'));
    // A bundle run from a folder named leyyo: its assets are beside the bundle.
    const bundle = folder({});
    mkdirSync(join(bundle.dir, 'leyyo/assets/@test/b/i18n'), { recursive: true });
    writeFileSync(join(bundle.dir, 'leyyo/assets/@test/b/i18n/en.json'), '{"from":"b"}');
    packageGuard.register('@test/b', at(bundle.dir, 'leyyo/main.js'));
    packageAssets.useAppDir(join(bundle.dir, 'none'));
    const read = (kind: string, name: string): unknown[] =>
      packageAssets
        .read(kind, name)
        .filter((f) => f.origin !== '@leyyo/core')
        .map((f) => [f.origin, f.value]);
    testMatch.same(read('i18n', 'en.json'), [
      ['@test/a', { from: 'a' }],
      ['@test/b', { from: 'b' }],
    ]);
    testMatch.same(read('leyyo', 'types.json'), [['@test/a', { types: 'a' }]]);
  });

  test('[common-t2207] in a bundle the folder of the application stays its own, whatever registers from there', () => {
    const bundle = folder({
      '@test/a/i18n/en.json': '{"from":"a"}',
      'leyyo/types.json': '{"from":"app"}',
    });
    packageGuard.register('@test/a', bundle.url);
    // A package that ships no files, and the application itself.
    packageGuard.register('@test/b', bundle.url);
    packageGuard.register('@test/watch-error', bundle.url, { isApplication: true });
    packageAssets.useAppDir(join(bundle.dir, 'assets'));
    testMatch.same(
      packageAssets.folders().map((f) => f.origin),
      ['@test/a', 'app'],
    );
    testMatch.same(
      packageAssets.read('leyyo', 'types.json').map((f) => f.origin),
      ['app'],
    );
  });
});

describe('watching', () => {
  test('[common-t263] calls the listener once for a burst of changes, and stops', async () => {
    const a = folder({ 'settings/default.json': '{}' });
    packageGuard.register('@test/a', a.url);
    packageAssets.useAppDir(join(a.dir, 'none'));
    let calls = 0;
    const stop = packageAssets.watch('settings', () => calls++, 200);
    onTestFinished(stop);
    // The file watcher needs a moment before it sees changes, more under a loaded test run.
    await testTool.settle(100);
    writeFileSync(join(a.dir, 'assets/settings/default.json'), '{"a":1}');
    writeFileSync(join(a.dir, 'assets/settings/default.json'), '{"a":2}');
    await vi.waitFor(
      () => {
        assert.ok(calls > 0);
      },
      { timeout: 3000, interval: 50 },
    );
    // Nothing more comes: longer than the 200 ms of the burst.
    await testTool.settle(400);
    assert.equal(calls, 1);
    stop();
    writeFileSync(join(a.dir, 'assets/settings/default.json'), '{"a":3}');
    await testTool.settle(300);
    assert.equal(calls, 1);
  });

  test('[common-t264] a watcher that fails is logged and closed; the process goes on', async () => {
    const a = folder({ 'settings/default.json': '{}' });
    packageGuard.register('@test/watch-error', a.url);
    packageAssets.useAppDir(join(a.dir, 'none'));
    const records = logger.$testCapture();
    const emitters: EventEmitter[] = [];
    const real = fs.watch;
    const spy = vi.spyOn(fs, 'watch').mockImplementation((...args: Parameters<typeof fs.watch>) => {
      const watcher = real(...args);
      emitters.push(watcher);
      return watcher;
    });
    syncBuiltinESMExports();
    const stop = packageAssets.watch('settings', () => undefined);
    onTestFinished(stop);
    spy.mockRestore();
    syncBuiltinESMExports();
    assert.ok(emitters.length > 0);
    assert.doesNotThrow(() => emitters[0]?.emit('error', new Error('ENOENT')));
    await vi.waitFor(
      () => {
        assert.ok(records.map((r) => r.message).includes('asset folder watch stopped'));
      },
      { timeout: 1000, interval: 20 },
    );
  });

  test('[common-t265] a folder that cannot be watched (ENOSPC) is logged and skipped; the start goes on', async () => {
    const a = folder({ 'settings/default.json': '{}' });
    packageGuard.register('@test/watch-limit', a.url);
    packageAssets.useAppDir(join(a.dir, 'none'));
    const records = logger.$testCapture();
    const spy = vi.spyOn(fs, 'watch').mockImplementation(() => {
      throw new Error('ENOSPC: System limit for number of file watchers reached');
    });
    syncBuiltinESMExports();
    onTestFinished(() => {
      spy.mockRestore();
      syncBuiltinESMExports();
    });
    let stop: (() => void) | undefined;
    assert.doesNotThrow(() => {
      stop = packageAssets.watch('settings', () => undefined);
    });
    stop?.();
    await vi.waitFor(
      () => {
        assert.ok(records.map((r) => r.message).includes('asset folder not watched'));
      },
      { timeout: 1000, interval: 20 },
    );
  });
});

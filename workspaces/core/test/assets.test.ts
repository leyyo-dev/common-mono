import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { EventEmitter } from 'node:events';
import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DeveloperError, logger, packageAssets, packageGuard } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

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

describe('[29.1] reading', () => {
  it('[29.1.1] reads the packages as they registered, then the application', () => {
    const a = folder({ 'i18n/en.json': '{"x":1}', 'i18n/tr.json': '{"x":2}' });
    const b = folder({ 'i18n/en.json': '{"x":3}' });
    const app = folder({ 'i18n/en.json': '{"x":4}', 'i18n/notes.txt': 'skipped' });
    packageGuard.register('@test/a', a.url);
    packageGuard.register('@test/b', b.url);
    packageAssets.useAppDir(join(app.dir, 'assets'));
    // @leyyo/core registers its own texts too; the order of the test packages is what counts.
    const read = packageAssets.read('i18n').filter((f) => f.origin !== '@leyyo/core');
    expect(read.map((f) => [f.origin, f.name, f.value])).toEqual([
      ['@test/a', 'en.json', { x: 1 }],
      ['@test/a', 'tr.json', { x: 2 }],
      ['@test/b', 'en.json', { x: 3 }],
      ['app', 'en.json', { x: 4 }],
    ]);
    expect(packageAssets.read('i18n', 'tr.json').map((f) => f.origin)).toEqual(['@test/a']);
    expect(packageAssets.read('settings')).toEqual([]);
  });

  it('[29.1.2] a folder that is both a package and the application is read once', () => {
    const a = folder({ 'i18n/en.json': '{}' });
    packageGuard.register('@test/a', a.url);
    packageAssets.useAppDir(join(a.dir, 'assets'));
    expect(packageAssets.folders().map((f) => f.origin)).toEqual(['@test/a']);
  });

  it('[29.1.3] a file that is not JSON is a developer error with its path', () => {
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
    expect(error).toBeInstanceOf(DeveloperError);
    expect((error as DeveloperError).code).toBe('leyyo.core.assets.invalid-file');
    expect((error as DeveloperError).params['origin']).toBe('@test/a');
  });

  it('[29.1.4] the application folder defaults to assets next to the main script', () => {
    expect(packageAssets.appDir).toBe(join(process.argv[1] ?? '', '..', 'assets'));
  });
});

describe('[29.2] watching', () => {
  it('[29.2.1] calls the listener once for a burst of changes, and stops', async () => {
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
        expect(calls).toBeGreaterThan(0);
      },
      { timeout: 3000, interval: 50 },
    );
    // Nothing more comes: longer than the 200 ms of the burst.
    await testTool.settle(400);
    expect(calls).toBe(1);
    stop();
    writeFileSync(join(a.dir, 'assets/settings/default.json'), '{"a":3}');
    await testTool.settle(300);
    expect(calls).toBe(1);
  });

  it('[29.2.2] a watcher that fails is logged and closed; the process goes on', async () => {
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
    expect(emitters.length).toBeGreaterThan(0);
    expect(() => emitters[0]?.emit('error', new Error('ENOENT'))).not.toThrow();
    await vi.waitFor(
      () => {
        expect(records.map((r) => r.message)).toContain('asset folder watch stopped');
      },
      { timeout: 1000, interval: 20 },
    );
  });
});

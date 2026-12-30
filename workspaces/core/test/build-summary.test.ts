import { describe, onTestFinished, test, vi } from 'vitest';
import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { namespaceTool, readProject, readSystemInfo } from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

// What a running service reads of its build at the start: `dist/leyyo.summary.json` only, never
// `dist/leyyo.manifest.json` (decided 2026-12-23).

const SUMMARY = {
  version: 1,
  package: { name: '@acme/orders', version: '1.2.3' },
  namespace: { prefix: 'acme.orders', derivedFrom: '@acme/orders' },
  project: 'shop',
};
/** A manifest that names another namespace and project, so a read of it would show. */
const MANIFEST = {
  namespace: { prefix: 'acme.other', derivedFrom: '@acme/other' },
  fqnPrefix: 'acme.other',
  project: 'other',
  entries: [],
};

/** A package folder (outside a monorepo) with the given files of `dist/`; removed after the test. */
function packageWith(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'leyyo-summary-'));
  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(join(root, 'dist'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@acme/orders' }));
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(root, 'dist', name), text);
  }
  return root;
}

/** The files of `dist/` that `existsSync` or `readFileSync` are asked for from now on, by name. */
function touchedFiles(root: string): string[] {
  const touched: string[] = [];
  const note = (file: unknown): void => {
    if (String(file).startsWith(join(root, 'dist'))) {
      touched.push(String(file).slice(join(root, 'dist').length + 1));
    }
  };
  const realExists = fs.existsSync;
  const realRead = fs.readFileSync;
  const exists = vi.spyOn(fs, 'existsSync').mockImplementation((file) => {
    note(file);
    return realExists(file);
  });
  const read = vi
    .spyOn(fs, 'readFileSync')
    .mockImplementation((...args: Parameters<typeof fs.readFileSync>) => {
      note(args[0]);
      return realRead(...args);
    });
  // The core reads through the named exports of `node:fs`, also in its bundle.
  syncBuiltinESMExports();
  onTestFinished(() => {
    exists.mockRestore();
    read.mockRestore();
    syncBuiltinESMExports();
  });
  return touched;
}

describe("the build's summary at the start", () => {
  test('[common-t2088] the namespace lock comes from the summary and the manifest is never opened', () => {
    const root = packageWith({
      'leyyo.summary.json': JSON.stringify(SUMMARY),
      'leyyo.manifest.json': JSON.stringify(MANIFEST),
    });
    const touched = touchedFiles(root);
    testMatch.same(namespaceTool.lockOf(root), {
      prefix: 'acme.orders',
      derivedFrom: '@acme/orders',
    });
    assert.ok(touched.length > 0);
    assert.deepEqual([...new Set(touched)], ['leyyo.summary.json']);
  });

  test('[common-t2089] the project comes from the summary and the manifest is never opened', () => {
    const root = packageWith({
      'leyyo.summary.json': JSON.stringify(SUMMARY),
      'leyyo.manifest.json': JSON.stringify(MANIFEST),
    });
    const touched = touchedFiles(root);
    assert.equal(readProject(root), 'shop');
    assert.ok(touched.length > 0);
    assert.deepEqual([...new Set(touched)], ['leyyo.summary.json']);
  });

  test('[common-t2090] a package with a manifest but no summary has no lock and no project', () => {
    // Don't do it: ship a dist built by a build older than the summary; build it again.
    const root = packageWith({ 'leyyo.manifest.json': JSON.stringify(MANIFEST) });
    const touched = touchedFiles(root);
    assert.equal(namespaceTool.lockOf(root), undefined);
    assert.equal(readProject(root), undefined);
    assert.equal(touched.includes('leyyo.manifest.json'), false);
    // Without a lock a derived namespace is taken as it is: no warning.
    assert.equal(namespaceTool.check('@acme/orders', 'acme.orders', undefined), undefined);
  });

  test('[common-t2091] a broken summary, or one without the keys, gives no lock and no project', () => {
    for (const text of [
      '{ "namespace": { "prefix": "acme.ord',
      '',
      'null',
      '[]',
      '{"version":1}',
    ]) {
      const root = packageWith({
        'leyyo.summary.json': text,
        'leyyo.manifest.json': JSON.stringify(MANIFEST),
      });
      assert.equal(namespaceTool.lockOf(root), undefined, text);
      assert.equal(readProject(root), undefined, text);
    }
    // Values of another type are not taken either.
    const root = packageWith({
      'leyyo.summary.json': JSON.stringify({ namespace: { prefix: 7 }, project: ' ' }),
    });
    assert.equal(namespaceTool.lockOf(root), undefined);
    assert.equal(readProject(root), undefined);
  });

  test('[common-t2324] a process that runs from dist names the manifest it was built with', () => {
    const digest = `sha256:${'a'.repeat(64)}`;
    const root = packageWith({
      'leyyo.summary.json': JSON.stringify({
        ...SUMMARY,
        package: { name: '@acme/orders' },
        manifest: { digest },
      }),
    });
    const touched = touchedFiles(root);
    assert.equal(readSystemInfo(join(root, 'dist', 'main.js')).manifestDigest, digest);
    assert.equal(touched.includes('leyyo.manifest.json'), false);
    // The sources beside a build run something the build does not tell of.
    assert.equal(readSystemInfo(join(root, 'src', 'main.ts')).manifestDigest, undefined);
  });

  test('[common-t2325] a build of another version, or one without the digest, names no manifest', () => {
    const digest = `sha256:${'a'.repeat(64)}`;
    for (const summary of [
      { ...SUMMARY, manifest: { digest } }, // The package.json has no version, the build 1.2.3.
      { package: { name: '@acme/other' }, manifest: { digest } },
      { package: { name: '@acme/orders' } },
      { package: { name: '@acme/orders' }, manifest: { digest: 7 } },
    ]) {
      const root = packageWith({ 'leyyo.summary.json': JSON.stringify(summary) });
      assert.equal(readSystemInfo(join(root, 'dist', 'main.js')).manifestDigest, undefined);
    }
  });
});

import { describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/** Loads the core where what Cloudflare Workers refuse while a module loads is refused. */
const LOAD = `
const refused = (name) => function () { throw new TypeError(name + ' while a module loads'); };
for (const name of ['AbortController', 'setTimeout', 'setInterval', 'setImmediate', 'fetch']) {
  Object.defineProperty(globalThis, name, { value: refused(name), configurable: true });
}
AbortSignal.timeout = refused('AbortSignal.timeout');
crypto.getRandomValues = refused('getRandomValues');
await import('file://' + process.argv[1]);
process.stdout.write('loaded');
`;

describe('loading the core', () => {
  test('[common-t2221] makes no controller, timer, random value or request, which Cloudflare Workers refuse there', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'leyyo-core-load-'));
    onTestFinished(() => {
      rmSync(folder, { recursive: true, force: true });
    });
    const outfile = join(folder, 'core.mjs');
    await build({
      entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
      outfile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'es2024',
      keepNames: true,
      logLevel: 'error',
    });
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', LOAD, outfile], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.equal(out, 'loaded');
  });
});

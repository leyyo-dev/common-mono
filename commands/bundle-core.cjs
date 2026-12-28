'use strict';

/**
 * Bundles `@leyyo/core` into ES modules (the leyyo `tol.2.3` rule): its cold start is the number of
 * files it loads, and one bundle halves its import time. Run in `workspaces/core` after
 * `leyyo build` (`npm run build`): the declarations, assets and manifest of `dist` stay, the code
 * tsc wrote file by file is cleared for the bundle.
 *
 *   node ../../commands/bundle-core.cjs                  writes dist/
 *   node ../../commands/bundle-core.cjs --outdir <dir>   writes <dir> (the test of the bundle)
 *
 * Every `exports` entry and the isolated worker are bundled together (`splitting`), so the modules
 * they share are one copy: `dist/index.js`, `dist/testing/index.js`, `dist/editor/index.js`,
 * `dist/worker-main.js` and the shared `dist/chunk-*.js`. The chunks and the worker sit at the root
 * of `dist`, beside each other: the guard's `import.meta.url` is `dist/`, so `dist/assets` is found
 * as before, and the isolated runner finds `./worker-main.js` beside it. Every dependency stays
 * external; `keepNames` keeps class and function names (FQNs and error messages rely on them).
 * Source maps carry the mappings only, no `sourcesContent`: a `where` reads the line of the source
 * through them, and the sources (2.2 MB) are not shipped, neither as `src` nor in the maps. Two things make the
 * order of the chunks safe (esbuild runs shared chunks before the code of an entry): the polyfill
 * and the core's copy check are injected into every module, so they run first wherever the bundle
 * starts.
 */

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const CORE = process.cwd();
const OUT_AT = process.argv.indexOf('--outdir');
const OUTDIR = OUT_AT === -1 ? 'dist' : path.resolve(process.argv[OUT_AT + 1] ?? 'dist');
const PKG = JSON.parse(fs.readFileSync(path.join(CORE, 'package.json'), 'utf8'));

if (PKG.name !== '@leyyo/core') {
  console.error(`bundle-core: run in workspaces/core, not in ${PKG.name ?? CORE}`);
  process.exit(1);
}

if (OUTDIR === 'dist') {
  const dist = path.join(CORE, 'dist');
  for (const name of fs.readdirSync(dist, { recursive: true, encoding: 'utf8' })) {
    if (/\.js(\.map)?$/.test(name) && name.split(path.sep)[0] !== 'assets') {
      fs.rmSync(path.join(dist, name));
    }
  }
}

/** The out name (without `.js`) of each entry: the `exports` entries and the isolated worker. */
const ENTRIES = { 'worker-main': 'src/isolated/worker-main.ts' };
/** `./wire` runs in a browser too: bundled on its own, without the polyfill and the copy check. */
const WIRE = PKG.exports['./wire'];
for (const [key, target] of Object.entries(PKG.exports)) {
  if (key === './wire') {
    continue;
  }
  const source = target['@leyyo/common-mono'];
  const built = target.default;
  // An entry of types only (`./wire`) has no code to bundle.
  if (built === undefined && typeof target.types === 'string') {
    continue;
  }
  if (typeof source !== 'string' || typeof built !== 'string') {
    console.error(`bundle-core: exports["${key}"] needs "@leyyo/common-mono" and "default"`);
    process.exit(1);
  }
  ENTRIES[built.replace(/^\.\/dist\//, '').replace(/\.js$/, '')] = source;
}

const wire =
  WIRE?.default === undefined
    ? Promise.resolve()
    : esbuild.build({
        absWorkingDir: CORE,
        entryPoints: { wire: WIRE['@leyyo/common-mono'] },
        outdir: OUTDIR,
        bundle: true,
        format: 'esm',
        platform: 'neutral',
        target: 'es2022',
        sourcemap: 'linked',
        sourcesContent: false,
        tsconfig: 'tsconfig.build.json',
        logLevel: 'warning',
      });

wire
  .then(() => esbuild.build({
    absWorkingDir: CORE,
    entryPoints: ENTRIES,
    outdir: OUTDIR,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'node',
    target: 'es2025',
    packages: 'external',
    keepNames: true,
    sourcemap: 'linked',
    sourcesContent: false,
    chunkNames: 'chunk-[hash]',
    tsconfig: 'tsconfig.build.json',
    // Run first in every chunk: the polyfill, and the check that fails a second copy of the core.
    inject: ['src/polyfill.ts', 'src/registry/copy-check.ts'],
    logLevel: 'warning',
    metafile: true,
  }))
  .then((result) => {
    const outputs = Object.keys(result.metafile.outputs).filter((f) => f.endsWith('.js'));
    const chunks = outputs.filter((f) => path.basename(f).startsWith('chunk-'));
    console.log(
      `bundle-core: ${outputs.length - chunks.length} entries, ${chunks.length} chunks in ${OUTDIR}`,
    );
  })
  .catch(() => process.exit(1));

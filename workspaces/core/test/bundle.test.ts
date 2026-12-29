import { describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The build bundles @leyyo/core with esbuild (commands/bundle-core.cjs, the leyyo tol.2.3 rule).
// These tests bundle it into a folder of their own, so they need no `npm run build`.
const CORE = fileURLToPath(new URL('..', import.meta.url));
const COMMAND = fileURLToPath(new URL('../../../commands/bundle-core.cjs', import.meta.url));

/** Bundles the core into a new temporary folder, removed when the test ends. */
function bundle(): string {
  const dir = mkdtempSync(join(tmpdir(), 'leyyo-core-bundle-'));
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  execFileSync(process.execPath, [COMMAND, '--outdir', dir], { cwd: CORE, stdio: 'pipe' });
  return dir;
}

/** Every `.js` file below `dir`, relative to it, with `/` between folders. */
function scriptsOf(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.js'))
    .map((f) => f.split('\\').join('/'))
    .sort();
}

// Prints what a loaded core defined: the FQNs of its decorators and of its exports, and the names
// of its exported classes and functions (keepNames).
const REPORT = `
const m = await import(process.argv[1]);
const fqns = new Set(m.registry.definitions().map((d) => d.fqn));
const names = [];
for (const [key, value] of Object.entries(m)) {
  if (typeof value === 'function') {
    names.push(key + '=' + value.name);
    const fqn = m.getFqn(value);
    if (fqn !== undefined) fqns.add(fqn);
  }
}
process.stdout.write(JSON.stringify({ fqns: [...fqns].sort(), names: names.sort() }));
`;

interface Report {
  readonly fqns: readonly string[];
  readonly names: readonly string[];
}

/** What the core loaded from `spec` defines, read in a process of its own. */
function reportOf(spec: string, execArgv: readonly string[]): Report {
  const out = execFileSync(
    process.execPath,
    [...execArgv, '--input-type=module', '--eval', REPORT, spec],
    { cwd: CORE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  return JSON.parse(out) as Report;
}

describe('bundle of the core', () => {
  test('[common-t2304] the build script runs the bundle after leyyo build', () => {
    // The tests below bundle on their own, so they pass also when the build leaves the bundle out.
    const { scripts } = JSON.parse(readFileSync(join(CORE, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    assert.equal(scripts['build'], 'leyyo build && node ../../commands/bundle-core.cjs');
  });

  test('[common-t1579] has one file per exports entry and the worker; the chunks sit beside them', () => {
    const dir = bundle();
    const scripts = scriptsOf(dir);
    const entries = scripts.filter((f) => !/^chunk-[A-Z0-9]+\.js$/.test(f));
    assert.deepEqual(entries, [
      'editor/index.js',
      'index.js',
      'testing/index.js',
      'wire.js',
      'worker-main.js',
    ]);
    const pkg = JSON.parse(readFileSync(join(CORE, 'package.json'), 'utf8')) as {
      exports: Record<string, { default?: string }>;
    };
    for (const target of Object.values(pkg.exports).flatMap((t) =>
      t.default === undefined ? [] : [{ default: t.default }],
    )) {
      assert.ok(entries.includes(target.default.replace(/^\.\/dist\//, '')), target.default);
    }
    assert.ok(scripts.length > entries.length, 'the entries share chunks');
    // `wire.js` runs in a browser: bundled on its own, it imports nothing (common-t1857).
    assert.equal(/^import /m.test(readFileSync(join(dir, 'wire.js'), 'utf8')), false);
  });

  test('[common-t1580] reads paths beside a module only at the root, where the chunks and the worker are', () => {
    const dir = bundle();
    const nested = scriptsOf(dir).filter(
      (f) => f.includes('/') && readFileSync(join(dir, f), 'utf8').includes('import.meta.url'),
    );
    assert.deepEqual(nested, []);
    // The isolated runner starts `./worker-main.js` beside its own chunk.
    const runner = scriptsOf(dir).find((f) =>
      readFileSync(join(dir, f), 'utf8').includes('"./worker-main.js"'),
    );
    assert.ok(runner !== undefined && !runner.includes('/'), String(runner));
  });

  test('[common-t1581] defines the same FQNs and keeps the same names as the sources', () => {
    const dir = bundle();
    const built = reportOf(pathToFileURL(join(dir, 'index.js')).href, []);
    const source = reportOf('@leyyo/core', ['--conditions=@leyyo/common-mono', '--import', 'tsx']);
    assert.ok(built.fqns.length > 100, `${String(built.fqns.length)} FQNs`);
    assert.deepEqual(built.fqns, source.fqns);
    assert.deepEqual(built.names, source.names);
  });

  test('[common-t1582] a second copy fails in the package guard before it defines anything', () => {
    const first = bundle();
    const second = bundle();
    const out = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `await import(process.argv[1]);
         const error = await import(process.argv[2]).then(() => undefined, (e) => e);
         process.stdout.write(JSON.stringify({ name: error?.name, message: error?.message }));`,
        pathToFileURL(join(first, 'index.js')).href,
        pathToFileURL(join(second, 'index.js')).href,
      ],
      { cwd: CORE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    assert.deepEqual(JSON.parse(out), {
      name: 'DeveloperError',
      // Node resolves the module's real path (macOS's /var is /private/var).
      message: `A second copy of @leyyo/core was loaded from ${realpathSync(second)}${sep}; force one version with overrides`,
    });
  });

  test('[common-t2283] the source maps carry the mappings and no sources, and still map a line of a chunk to a source file', async () => {
    const { SourceMap } = await import('node:module');
    const dir = bundle();
    const maps = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) =>
      f.endsWith('.js.map'),
    );
    assert.ok(maps.length > 0);
    let mapped = 0;
    for (const file of maps) {
      const payload = JSON.parse(readFileSync(join(dir, file), 'utf8')) as {
        readonly sources: readonly string[];
        readonly mappings: string;
        readonly sourcesContent?: unknown;
      };
      assert.equal(payload.sourcesContent, undefined, file);
      // A chunk that only re-exports has no sources and no mappings.
      assert.equal(payload.mappings.length > 0, payload.sources.length > 0, file);
      // The first class of the chunk maps to the source file that declares it.
      const lines = readFileSync(join(dir, file.slice(0, -'.map'.length)), 'utf8').split('\n');
      const line = lines.findIndex((l) => /^var \w+ = class /.test(l));
      if (line !== -1) {
        const entry = new SourceMap(payload as never).findEntry(line, 0);
        if ('originalSource' in entry && entry.originalSource.includes('src/')) {
          mapped++;
        }
      }
    }
    assert.ok(mapped > 0);
  });
});

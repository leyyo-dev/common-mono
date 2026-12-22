'use strict';

/**
 * The ids of the leyyo projects' numbered things: `{project}-{kind}{n}` (`t` a test, `u` a use
 * case, `e` an edge case, `d` a mistake not to make) and `{project}-{n}` for to-do items, where `n`
 * comes from one counter per project, shared by every kind and never going back, so a number is
 * never given twice, also after its thing was deleted (the leyyo `tdo` and `tst` rules). The
 * counters live in `docs/ids.json`.
 *
 *   node commands/next-id.cjs <project> [count] [--kind t|u|e|d]   takes the next ids and prints them
 *   node commands/next-id.cjs --check                               checks every id of every project
 *
 * `--check` reads the to-do list, the label lines of every `docs/use-cases.md` (`**server-u43**
 * server-t1290, ...`), the use-case headings still numbered the old way (`## [server-43] Title`)
 * and the test names of every `*.test.ts` and of the shared suites and helpers that define tests
 * (`src/testing`, `src/vitest`, `test/`). It fails when an id is above its project's counter
 * (taken by hand, not from here), when a number is used twice within its project, or when a use
 * case names a test that does not exist.
 */

const fs = require('node:fs');
const path = require('node:path');

const MONO = path.resolve(__dirname, '..');
const LEYYO = path.resolve(MONO, '..');
const IDS = path.join(MONO, 'docs', 'ids.json');
const LOCK = `${IDS}.lock`;
const PROJECT = /^[a-z0-9]+$/;

function withLock(work) {
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      fs.closeSync(fs.openSync(LOCK, 'wx'));
      break;
    } catch (e) {
      if (e.code !== 'EEXIST' || Date.now() > deadline) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    return work();
  } finally {
    fs.rmSync(LOCK, { force: true });
  }
}

function readIds() {
  return JSON.parse(fs.readFileSync(IDS, 'utf8'));
}

function take(project, count, kind) {
  if (!PROJECT.test(project)) {
    console.error(`not a project name: ${project} (its folder without -mono, e.g. server)`);
    process.exit(2);
  }
  return withLock(() => {
    const ids = readIds();
    const from = (ids[project] ?? 0) + 1;
    ids[project] = from + count - 1;
    const sorted = Object.fromEntries(Object.keys(ids).sort().map((k) => [k, ids[k]]));
    fs.writeFileSync(`${IDS}.tmp`, `${JSON.stringify(sorted, null, 2)}\n`);
    fs.renameSync(`${IDS}.tmp`, IDS);
    return Array.from({ length: count }, (_, i) => `${project}-${kind}${from + i}`);
  });
}

const SAMPLE_PROJECTS = new Set(['velo']);

function walk(dir, test, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.') || e.name === '_backup') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, test, out);
    else if (test(e.name)) out.push(full);
  }
  return out;
}

function check() {
  const ids = readIds();
  const numbers = new Map();
  const tests = new Set();
  const named = [];
  const problems = [];
  const at = (file, text, index) => `${path.relative(LEYYO, file)}:${text.slice(0, index).split('\n').length}`;
  const add = (project, kind, n, where) => {
    // The sample application of nest-vs-leyyo-mono numbers its own tests, the same on both sides.
    if (SAMPLE_PROJECTS.has(project)) return;
    const id = `${project}-${kind}${n}`;
    if (n > (ids[project] ?? 0)) problems.push(`${where}: ${id} is above the counter of ${project} (${ids[project] ?? 0})`);
    const key = `${project}-${n}`;
    if (numbers.has(key)) problems.push(`${where}: number ${key} is used twice (${id}, also ${numbers.get(key)})`);
    else numbers.set(key, `${id} at ${where}`);
  };
  const todo = path.join(MONO, 'docs', 'todo.md');
  const todoText = fs.readFileSync(todo, 'utf8');
  for (const m of todoText.matchAll(/^- \[([a-z0-9]+)-(\d+)\]/gm)) add(m[1], '', +m[2], at(todo, todoText, m.index));
  for (const dir of fs.readdirSync(LEYYO)) {
    const file = path.join(LEYYO, dir, 'docs', 'use-cases.md');
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/^#+ \[([a-z0-9]+)-(\d+)\]/gm)) add(m[1], 'u', +m[2], at(file, text, m.index));
    for (const m of text.matchAll(/^\*\*([a-z0-9]+)-([ued])(\d+)\*\*(.*)$/gm)) {
      const where = at(file, text, m.index);
      add(m[1], m[2], +m[3], where);
      for (const t of m[4].split(' — ')[0].matchAll(/\b([a-z0-9]+-t\d+)\b/g)) named.push([t[1], where]);
    }
  }
  // Test files, and the shared suites and helpers that define tests (`src/testing`, `src/vitest`, `test/`)
  const isTestSource = (file) =>
    file.endsWith('.test.ts') || (file.endsWith('.ts') && !file.endsWith('.d.ts') && /\/(test|testing|vitest)\//.test(file));
  for (const file of walk(LEYYO, (n) => n.endsWith('.ts'), []).filter(isTestSource)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/[(,]\s*['"`]\[([a-z0-9]+)-t(\d+)\] /g)) {
      // A title quoted in a comment (`[bucket-t47] ...`) is an example, not a test.
      if (/^\s*(\*|\/\/|\/\*)/.test(text.slice(text.lastIndexOf('\n', m.index) + 1, m.index))) continue;
      add(m[1], 't', +m[2], at(file, text, m.index));
      tests.add(`${m[1]}-t${m[2]}`);
    }
    // A shared suite that takes the id of its one test: `entrySuite({ id: 'server-t645', ... })`.
    if (file.endsWith('.test.ts')) {
      for (const m of text.matchAll(/^\s*id:\s*['"]([a-z0-9]+)-t(\d+)['"]/gm)) {
        add(m[1], 't', +m[2], at(file, text, m.index));
        tests.add(`${m[1]}-t${m[2]}`);
      }
    }
  }
  for (const [id, where] of named) if (!tests.has(id)) problems.push(`${where}: ${id} names no test`);
  for (const p of problems) console.error(p);
  console.log(problems.length === 0 ? `ok, ${numbers.size} ids (${tests.size} tests)` : `${problems.length} problem(s)`);
  process.exit(problems.length === 0 ? 0 : 1);
}

const args = process.argv.slice(2);
const kindAt = args.indexOf('--kind');
const kind = kindAt === -1 ? '' : (args.splice(kindAt, 2)[1] ?? '');
const [arg, count] = args;
if (arg === undefined || !/^[tued]?$/.test(kind)) {
  console.error('usage: node commands/next-id.cjs <project> [count] [--kind t|u|e|d] | --check');
  process.exit(2);
}
if (arg === '--check') check();
else console.log(take(arg, Math.max(1, Number(count ?? 1) || 1), kind).join('\n'));

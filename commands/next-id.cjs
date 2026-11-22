'use strict';

/**
 * The ids of the leyyo projects' numbered things (to-do items, use cases): `{project}-{n}`, where
 * `n` comes from one counter per project, shared by every kind and never going back, so a number
 * is never given twice, also after its item was deleted (the leyyo `tdo` rules). The counters
 * live in `docs/ids.json`.
 *
 *   node commands/next-id.cjs <project> [count]   takes the next ids of a project and prints them
 *   node commands/next-id.cjs --check             checks the to-do list and every use-case file
 *
 * `--check` fails when an id is above its project's counter (taken by hand, not from here) or
 * is used twice within its project across the to-do list and the use cases.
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

function take(project, count) {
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
    return Array.from({ length: count }, (_, i) => `${project}-${from + i}`);
  });
}

function sources() {
  const files = [path.join(MONO, 'docs', 'todo.md')];
  for (const dir of fs.readdirSync(LEYYO)) {
    const file = path.join(LEYYO, dir, 'docs', 'use-cases.md');
    if (fs.existsSync(file)) files.push(file);
  }
  return files;
}

function check() {
  const ids = readIds();
  const seen = new Map();
  const problems = [];
  const pattern = /^(?:- |#+ )\[([a-z0-9]+)-(\d+)\]/gm;
  for (const file of sources()) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(pattern)) {
      const id = `${m[1]}-${m[2]}`;
      const where = `${path.relative(LEYYO, file)}:${text.slice(0, m.index).split('\n').length}`;
      if (+m[2] > (ids[m[1]] ?? 0)) problems.push(`${where}: ${id} is above the counter of ${m[1]} (${ids[m[1]] ?? 0})`);
      if (seen.has(id)) problems.push(`${where}: ${id} is used twice (also ${seen.get(id)})`);
      else seen.set(id, where);
    }
  }
  for (const p of problems) console.error(p);
  console.log(problems.length === 0 ? `ok, ${seen.size} ids` : `${problems.length} problem(s)`);
  process.exit(problems.length === 0 ? 0 : 1);
}

const [arg, count] = process.argv.slice(2);
if (arg === undefined) {
  console.error('usage: node commands/next-id.cjs <project> [count] | --check');
  process.exit(2);
}
if (arg === '--check') check();
else console.log(take(arg, Math.max(1, Number(count ?? 1) || 1)).join('\n'));

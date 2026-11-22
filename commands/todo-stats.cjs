'use strict';

/**
 * Counts the items of `docs/todo.md` by level, and the 1.0 scope (`hot` and `mid` until the
 * release, `docs/release.md`) per project, so the weekly check of the release plan is one command.
 *
 *   node commands/todo-stats.cjs            the counts
 *   node commands/todo-stats.cjs --json     the same as JSON
 */

const fs = require('node:fs');
const path = require('node:path');

const text = fs.readFileSync(path.resolve(__dirname, '..', 'docs', 'todo.md'), 'utf8');
const levels = {};
const scope = {};
for (const m of text.matchAll(/^- \[([a-z0-9]+)-\d+\]\[([a-z]+)\]/gm)) {
  const [, project, level] = m;
  levels[level] = (levels[level] ?? 0) + 1;
  if (level === 'hot' || level === 'mid') {
    scope[project] ??= { hot: 0, mid: 0 };
    scope[project][level]++;
  }
}
const open = (levels.hot ?? 0) + (levels.mid ?? 0);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ date: new Date().toISOString().slice(0, 10), levels, open, scope }, null, 2));
} else {
  console.log(`levels: ${Object.entries(levels).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`1.0 scope open: ${open} (hot ${levels.hot ?? 0}, mid ${levels.mid ?? 0})`);
  for (const [p, c] of Object.entries(scope).sort((a, b) => b[1].hot + b[1].mid - (a[1].hot + a[1].mid))) {
    console.log(`  ${p.padEnd(12)} ${String(c.hot + c.mid).padStart(3)}  (hot ${c.hot}, mid ${c.mid})`);
  }
}

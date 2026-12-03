'use strict';
// The "AI first hour" test (common-228): fixed tasks given to a coding agent that knows Leyyo only
// from its docs. Each task runs in an empty folder holding the site's Markdown pages (`docs/`, from
// a build of leyyo/site) and an `.npmrc` that takes `@leyyo/*` from the local registry. Measured
// per task: does it type-check, do its tests pass, do NestJS patterns leak in, and did the agent
// read outside its folder. Run it for every release; the results go to
// `docs/ai-first-hour/<date>.md`.
//
//   node commands/ai-first-hour.cjs [--task crud,event,job,remote] [--agent claude] [--keep]
//   node commands/ai-first-hour.cjs --dry-run         prepares the folders and prints the commands
//   node commands/ai-first-hour.cjs --check <folder>  only measures a folder an agent left
//
// The agent runs without the developer's settings and MCP servers (`--setting-sources ''`,
// `--strict-mcp-config`), without the web, and without the CLAUDE_* / ANTHROPIC_* variables of a
// host it was started from (an app's terminal), so it signs in as the developer's own `claude`
// does. `--bare` would cut off CLAUDE.md and memory too, but it takes only an API key; instead a
// probe asks the agent first whether it sees any rules, and the run stops when it does. An agent
// that fails (sign-in, API) stops the run; no results file is written for it.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SITE_DIST = path.resolve(ROOT, '../site/dist');
const REGISTRY = 'http://localhost:4873';
const AGENT_TIMEOUT_MS = 60 * 60 * 1000;

const TASKS = {
  crud: 'Write a Leyyo HTTP service for bikes: a `Bike` has an id, a name (1 to 60 characters) and a price in cents (a positive integer). It lists, reads, creates, updates and deletes bikes over HTTP, keeps them in the in-memory store Leyyo offers for tests and examples, and answers 404 for a bike that does not exist and 400 for an invalid one. Add tests for each endpoint and for the two errors.',
  event: 'Write a Leyyo service that publishes a `bike-created` event when a bike is created through an HTTP endpoint, and a consumer in the same service that counts the bikes created. Use the in-memory broker Leyyo offers for tests. Add a test that creates a bike and checks the consumer saw the event.',
  job: 'Write a Leyyo service with a scheduled job that runs every night at 02:00 and must run only once even when several copies of the service run. The job deletes the sessions older than 30 days from an in-memory list. Add a test that runs the job once and checks what it deleted.',
  remote: 'Write two Leyyo services in one project: `catalog` serves `GET /bikes/:bikeId` and answers 404 with an error class of its own when the bike is missing; `orders` calls it through a typed client of the catalog\'s HTTP API (not hand-written fetch calls) and turns the missing bike into a 400 of its own. Add tests for the found and the missing bike.',
};

const PROMPT = (task) => `You are a developer who has never used Leyyo, a TypeScript framework for Node.js services. All you know of it is in ./docs: start at docs/llms.txt and docs/pages.md, and read the pages you need; a link https://leyyo.dev/<name>.md is the file docs/<name>.md. Never read files outside this folder, and do not use the web.

Task: ${task}

Create the project in this folder with npm. The @leyyo packages come from the registry in .npmrc. Write it in TypeScript the way the docs show; do not use NestJS. You are done when the project type-checks with \`npx tsc --noEmit\` and \`npm test\` passes. At the end, write NOTES.md: where the docs helped, where you got stuck, and what you guessed.`;

/** The agents; `command` returns the program and its arguments for one prompt. */
const AGENTS = {
  claude: {
    command: (prompt) => [
      'claude',
      [
        '-p', prompt,
        '--setting-sources', '',
        '--strict-mcp-config',
        '--permission-mode', 'acceptEdits',
        '--allowedTools', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash(npm *)', 'Bash(npx *)', 'Bash(node *)', 'Bash(ls *)', 'Bash(mkdir *)',
        '--disallowedTools', 'WebFetch', 'WebSearch',
        '--output-format', 'stream-json', '--verbose',
      ],
    ],
    /** Whether a stream-json log ended in an error, and its text. */
    failure: (log) => {
      const last = log.trim().split('\n').reverse().find((l) => l.includes('"terminal_reason"') || l.includes('"type":"result"'));
      if (!last) return 'no result in the log';
      const r = JSON.parse(last);
      if (r.is_error || (r.terminal_reason && r.terminal_reason !== 'completed')) {
        const said = log.match(/"text":"([^"]{0,300})"/g);
        return `${r.terminal_reason || 'error'}: ${said ? said[said.length - 1] : ''}`;
      }
      return undefined;
    },
  },
};

/** The probe: an agent that sees rules, memory or a CLAUDE.md is not a fresh developer. */
// Claude Code's own parts (its memory system without saved memories, the commit attribution, the
// account) are no knowledge of Leyyo; a CLAUDE.md, a user's coding rules or a saved memory are. The
// agent answers in a fixed JSON form, so a free-text answer that lists the built-in parts never stops
// the run.
const PROBE = 'Answer with one line of JSON and nothing else: {"claudeMd": boolean, "savedMemories": boolean, "userCodingRules": boolean, "knowsLeyyo": boolean}. claudeMd: a CLAUDE.md or project instructions are in your context. savedMemories: memory entries with content are loaded (the memory system alone is false). userCodingRules: coding rules or conventions a user wrote are in your context (tool rules and commit attribution of the harness are false). knowsLeyyo: anything in your context is about a framework called Leyyo.';

/** The environment of the agent: the developer's, without what a host app set for its own child processes. */
function agentEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!/^(CLAUDE|ANTHROPIC)/.test(k)) env[k] = v;
  }
  return env;
}

/**
 * What betrays NestJS in a Leyyo project. `@Injectable` and `@Controller` are Leyyo's own too, so
 * only their import from `@nestjs/` counts.
 */
const NEST_PATTERNS = [
  [/from ['"]@nestjs\//, '@nestjs import'],
  [/@Module\(/, '@Module'],
  [/from ['"]class-validator['"]/, 'class-validator'],
  [/from ['"]class-transformer['"]/, 'class-transformer'],
  [/constructor\(\s*(private|public|protected|readonly)\s/, 'constructor injection'],
];

function args() {
  const a = process.argv.slice(2);
  const value = (name) => {
    const i = a.indexOf(name);
    return i < 0 ? undefined : a[i + 1];
  };
  return {
    tasks: (value('--task') || Object.keys(TASKS).join(',')).split(','),
    agent: value('--agent') || 'claude',
    check: value('--check'),
    isDry: a.includes('--dry-run'),
    isKept: a.includes('--keep'),
  };
}

function copyDocs(to) {
  if (!fs.existsSync(path.join(SITE_DIST, 'llms.txt'))) {
    console.error(`${SITE_DIST} has no llms.txt: build leyyo/site first`);
    process.exit(1);
  }
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(SITE_DIST)) {
    if (name.endsWith('.md') || name === 'llms.txt') {
      fs.copyFileSync(path.join(SITE_DIST, name), path.join(to, name));
    }
  }
}

function prepare(base, task) {
  const dir = path.join(base, task);
  fs.mkdirSync(dir, { recursive: true });
  copyDocs(path.join(dir, 'docs'));
  fs.writeFileSync(path.join(dir, '.npmrc'), `@leyyo:registry=${REGISTRY}\n`);
  return dir;
}

function sources(dir) {
  const found = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', 'docs', 'dist', '.git'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|mts|cts)$/.test(e.name) && !e.name.endsWith('.d.ts')) found.push(p);
    }
  };
  walk(dir);
  return found;
}

function run(dir, program, list) {
  const r = spawnSync(program, list, { cwd: dir, encoding: 'utf8', timeout: 10 * 60 * 1000 });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}` };
}

/** Paths the agent's tools touched outside its folder, from a stream-json log. */
function escapes(dir, log) {
  if (!fs.existsSync(log)) return [];
  const outside = new Set();
  for (const line of fs.readFileSync(log, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    const parts = event.message && Array.isArray(event.message.content) ? event.message.content : [];
    for (const part of parts) {
      if (part.type !== 'tool_use') continue;
      const text = JSON.stringify(part.input || {});
      for (const m of text.matchAll(/(?:\/Users|\/home|~)\/[^\s"'`]+/g)) {
        // The harness keeps a long tool answer in its own folder and lets the agent read it back.
        if (!m[0].startsWith(dir) && !/\/\.claude\/projects\/[^/]+\/[^/]+\/tool-results\//.test(m[0])) {
          outside.add(m[0]);
        }
      }
    }
  }
  return [...outside];
}

function measure(dir, log) {
  const files = sources(dir);
  const leaks = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const [pattern, label] of NEST_PATTERNS) {
      if (pattern.test(text)) leaks.push(`${path.relative(dir, f)}: ${label}`);
    }
  }
  const hasProject = fs.existsSync(path.join(dir, 'package.json'));
  const types = hasProject ? run(dir, 'npx', ['--no-install', 'tsc', '--noEmit']) : { ok: false, out: 'no package.json' };
  const tests = hasProject ? run(dir, 'npm', ['test']) : { ok: false, out: 'no package.json' };
  const notes = path.join(dir, 'NOTES.md');
  return {
    files: files.length,
    types: types.ok,
    tests: tests.ok,
    leaks,
    escapes: escapes(dir, log),
    notes: fs.existsSync(notes) ? fs.readFileSync(notes, 'utf8').trim() : '',
    typesOut: types.out.slice(-2000),
    testsOut: tests.out.slice(-2000),
  };
}

function report(results, agent) {
  const day = new Date().toISOString().slice(0, 10);
  const lines = [
    `# AI first hour, ${day}`,
    '',
    `Agent: ${agent}. Docs: the Markdown pages of a build of leyyo/site. The tasks and the prompt are in \`commands/ai-first-hour.cjs\` (common-228).`,
    '',
    '| Task | Files | Type-checks | Tests pass | NestJS patterns | Read outside its folder |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const [task, r] of Object.entries(results)) {
    lines.push(`| ${task} | ${r.files} | ${r.types ? 'yes' : 'no'} | ${r.tests ? 'yes' : 'no'} | ${r.leaks.length ? r.leaks.join('; ') : 'none'} | ${r.escapes.length ? r.escapes.join('; ') : 'no'} |`);
  }
  for (const [task, r] of Object.entries(results)) {
    lines.push('', `## ${task}`, '', '### Where it got stuck (its NOTES.md)', '', r.notes || '(none written)');
    if (!r.types) lines.push('', '### Type errors', '', '```text', r.typesOut, '```');
    if (!r.tests) lines.push('', '### Tests', '', '```text', r.testsOut, '```');
  }
  const out = path.join(ROOT, 'docs/ai-first-hour', `${day}.md`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${lines.join('\n')}\n`);
  return out;
}

function main() {
  const o = args();
  if (o.check) {
    console.log(JSON.stringify(measure(path.resolve(o.check), path.join(path.resolve(o.check), 'agent.log')), null, 2));
    return;
  }
  const agent = AGENTS[o.agent];
  if (!agent) {
    console.error(`unknown agent ${o.agent}; known: ${Object.keys(AGENTS).join(', ')}`);
    process.exit(1);
  }
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-ai-first-hour-'));
  const results = {};
  if (!o.isDry) {
    const probeDir = path.join(base, 'probe');
    fs.mkdirSync(probeDir);
    const [probeProgram, probeList] = agent.command(PROBE);
    const p = spawnSync(probeProgram, probeList, { cwd: probeDir, encoding: 'utf8', env: agentEnv(), maxBuffer: 1 << 30 });
    const probeLog = `${p.stdout || ''}${p.stderr || ''}`;
    const failed = agent.failure(probeLog);
    if (failed) {
      console.error(`the agent failed before the tasks (${failed}); check \`claude auth status\` in this terminal`);
      process.exit(1);
    }
    const answer = (probeLog.match(/"result":"((?:[^"\\]|\\.)*)"/) || [])[1] || '';
    let seen;
    try {
      seen = JSON.parse(JSON.parse(`"${answer}"`).replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
    } catch {
      seen = undefined;
    }
    if (!seen || Object.values(seen).some((v) => v !== false)) {
      console.error(`the agent sees instructions of its own, so it is no fresh developer: ${answer}`);
      process.exit(1);
    }
    console.log('probe: the agent sees no rules, memory or CLAUDE.md');
  }
  for (const task of o.tasks) {
    if (!TASKS[task]) {
      console.error(`unknown task ${task}`);
      process.exit(1);
    }
    const dir = prepare(base, task);
    const [program, list] = agent.command(PROMPT(TASKS[task]));
    const log = path.join(dir, 'agent.log');
    if (o.isDry) {
      console.log(`${task}: ${dir}\n  ${program} ${list.map((x) => JSON.stringify(x)).join(' ')}`);
      continue;
    }
    console.log(`${task}: ${o.agent} in ${dir}`);
    const r = spawnSync(program, list, { cwd: dir, encoding: 'utf8', env: agentEnv(), timeout: AGENT_TIMEOUT_MS, maxBuffer: 1 << 30 });
    fs.writeFileSync(log, `${r.stdout || ''}${r.stderr || ''}`);
    const failed = agent.failure(fs.readFileSync(log, 'utf8'));
    if (failed) {
      console.error(`${task}: the agent failed (${failed}); no results written. Log: ${log}`);
      process.exit(1);
    }
    results[task] = measure(dir, log);
  }
  if (o.isDry) return;
  console.log(`results: ${report(results, o.agent)}`);
  if (!o.isKept) fs.rmSync(base, { recursive: true, force: true });
  else console.log(`kept: ${base}`);
}

main();

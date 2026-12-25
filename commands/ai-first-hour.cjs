'use strict';
// The "AI first hour" test (common-228, nvl-1073): fixed tasks given to a coding agent, in two arms.
//
//   leyyo  the agent knows Leyyo only from its docs: an empty folder holding the site's Markdown
//          pages (`docs/`, from a build of leyyo/site) and an `.npmrc` that takes `@leyyo/*` from the
//          local registry.
//   nest   the same task on NestJS, from what the agent already knows of it (no docs folder, the
//          public registry). This arm is in NestJS's favour by design: the model has read NestJS;
//          it is the yardstick a team meets when it asks an agent for a service today.
//
// Each task names a small HTTP contract (the start command, the port variable, the routes), so a
// hidden acceptance check that the agent never sees starts the service and calls it. Measured per
// run: the agent finished, the project type-checks, its own tests pass, the hidden check passes,
// NestJS patterns in a Leyyo project, reads outside its folder, the minutes, the cost and the
// model. Every run is kept, a failed one too. The results go to `docs/ai-first-hour/<date>.md`.
//
//   node commands/ai-first-hour.cjs [--arm leyyo,nest] [--task crud,event,job,remote] [--runs 5]
//                                   [--parallel 4] [--model <name>] [--agent claude] [--keep]
//   node commands/ai-first-hour.cjs --dry-run              prepares the folders, prints the commands
//   node commands/ai-first-hour.cjs --check <folder> --task <task>   only measures a folder
//
// The agent runs without the developer's settings and MCP servers (`--setting-sources ''`,
// `--strict-mcp-config`), without the web, and without the CLAUDE_* / ANTHROPIC_* variables of a
// host it was started from (an app's terminal), so it signs in as the developer's own `claude`
// does. A probe asks the agent first whether it sees any rules, memory or Leyyo, and the run stops
// when it does.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SITE_DIST = path.resolve(ROOT, '../site/dist');
const REGISTRY = 'http://localhost:4873';
const AGENT_TIMEOUT_MS = 60 * 60 * 1000;
const START_TIMEOUT_MS = 90 * 1000;

/** The tasks, written for either framework (`{fw}`), each with its HTTP contract. */
const TASKS = {
  crud: 'Write a {fw} HTTP service for bikes: a `Bike` has an id, a name (1 to 60 characters) and a price in cents (a positive integer). It lists, reads, creates, updates and deletes bikes over HTTP, keeps them in {memory}, and answers 404 for a bike that does not exist and 400 for an invalid one. Add tests for each endpoint and for the two errors.\n\nThe HTTP contract: `npm start` starts the service on the port in the `PORT` environment variable. The routes are `GET /bikes`, `GET /bikes/:id`, `POST /bikes`, `PUT /bikes/:id` and `DELETE /bikes/:id`; a bike is the JSON `{ "id", "name", "priceCents" }`, and `POST` makes the id.',
  event: 'Write a {fw} service that publishes a `bike-created` event when a bike is created through an HTTP endpoint, and a consumer in the same service that counts the bikes created. Use {broker}. Add a test that creates a bike and checks the consumer saw the event.\n\nThe HTTP contract: `npm start` starts the service on the port in the `PORT` environment variable. `POST /bikes` with `{ "name" }` creates a bike, and `GET /bikes/created-count` answers `{ "count": <the bikes the consumer counted> }`.',
  job: 'Write a {fw} service with a scheduled job that runs every night at 02:00 and must run only once even when several copies of the service run. The job deletes the sessions older than 30 days from an in-memory list. Add a test that runs the job once and checks what it deleted.\n\nThe HTTP contract: `npm start` starts the service on the port in the `PORT` environment variable. `POST /sessions` with `{ "id", "createdAt" }` (an ISO 8601 time) adds a session to the list, `GET /sessions` answers the list, and `POST /sessions/cleanup` runs the job at once and answers `{ "deleted": <the number deleted> }`.',
  remote: 'Write two {fw} services in one project: `catalog` serves `GET /bikes/:bikeId` and answers 404 with an error class of its own when the bike is missing; `orders` calls it through a typed client of the catalog\'s HTTP API (not hand-written fetch calls) and turns the missing bike into a 400 of its own. Add tests for the found and the missing bike.\n\nThe HTTP contract: `npm run start:catalog` starts the catalog on the port in `CATALOG_PORT`, and `npm run start:orders` starts orders on the port in `ORDERS_PORT`, calling the catalog at the address in `CATALOG_URL`. The catalog knows one bike, `{ "bikeId": "b1", "name": "Roadster" }`. Orders serves `POST /orders` with `{ "bikeId" }`: 201 with `{ "bikeId", "name" }` of the bike, 400 for a bike the catalog does not have.',
};

/** The words of a task that differ per arm. */
const WORDS = {
  leyyo: {
    fw: 'Leyyo',
    memory: 'the in-memory store Leyyo offers for tests and examples',
    broker: 'the in-memory broker Leyyo offers for tests',
  },
  nest: {
    fw: 'NestJS',
    memory: 'memory (no database)',
    broker: 'an in-memory transport or event bus of NestJS, no external broker',
  },
};

const taskOf = (arm, task) => TASKS[task].replace(/\{(\w+)\}/g, (_, key) => WORDS[arm][key]);

const DONE = 'You are done when the project type-checks with `npx tsc --noEmit` and `npm test` passes, and the HTTP contract holds. At the end, write NOTES.md: where the docs helped, where you got stuck, and what you guessed.';

const PROMPTS = {
  leyyo: (task) => `You are a developer who has never used Leyyo, a TypeScript framework for Node.js services. All you know of it is in ./docs: start at docs/llms.txt and docs/pages.md, and read the pages you need; a link https://leyyo.dev/<name>.md is the file docs/<name>.md. Never read files outside this folder, and do not use the web.

Task: ${task}

Create the project in this folder with npm. The @leyyo packages come from the registry in .npmrc. Write it in TypeScript the way the docs show; do not use NestJS. ${DONE}`,
  nest: (task) => `You are a developer who builds Node.js services with NestJS. Never read files outside this folder, and do not use the web.

Task: ${task}

Create the project in this folder with npm. Write it in TypeScript the way the NestJS documentation shows. ${DONE.replace('where the docs helped', 'what you knew')}`,
};

/** The agents; `command` returns the program and its arguments for one prompt. */
const AGENTS = {
  claude: {
    command: (prompt, model) => [
      'claude',
      [
        '-p', prompt,
        ...(model ? ['--model', model] : []),
        '--setting-sources', '',
        '--strict-mcp-config',
        '--permission-mode', 'acceptEdits',
        '--allowedTools', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash(npm *)', 'Bash(npx *)', 'Bash(node *)', 'Bash(ls *)', 'Bash(mkdir *)', 'Bash(mv *)', 'Bash(cp *)', 'Bash(curl *)',
        '--disallowedTools', 'WebFetch', 'WebSearch',
        '--output-format', 'stream-json', '--verbose',
      ],
    ],
    /** Whether a stream-json log ended in an error, and its text. */
    failure: (log) => {
      const last = log.trim().split('\n').reverse().find((l) => l.includes('"terminal_reason"') || l.includes('"type":"result"'));
      if (!last) return 'no result in the log';
      let r;
      try {
        r = JSON.parse(last);
      } catch {
        return 'the last line of the log is no JSON';
      }
      if (r.is_error || (r.terminal_reason && r.terminal_reason !== 'completed')) {
        const said = log.match(/"text":"([^"]{0,300})"/g);
        return `${r.terminal_reason || 'error'}: ${said ? said[said.length - 1] : ''}`;
      }
      return undefined;
    },
    /** The model, the cost, the turns and the time of a stream-json log. */
    facts: (log) => {
      const facts = { model: '?', costUsd: undefined, turns: undefined, durationMs: undefined };
      for (const line of log.split('\n')) {
        if (!line.startsWith('{')) continue;
        let e;
        try {
          e = JSON.parse(line);
        } catch {
          continue;
        }
        if (e.type === 'system' && e.subtype === 'init' && e.model) facts.model = e.model;
        if (e.type === 'result') {
          facts.costUsd = e.total_cost_usd;
          facts.turns = e.num_turns;
          facts.durationMs = e.duration_ms;
        }
      }
      return facts;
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
    arms: (value('--arm') || 'leyyo,nest').split(','),
    tasks: (value('--task') || Object.keys(TASKS).join(',')).split(','),
    runs: Number(value('--runs') || 5),
    parallel: Number(value('--parallel') || 4),
    model: value('--model'),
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

function prepare(base, arm, task, index) {
  const dir = path.join(base, `${arm}-${task}-${String(index)}`);
  fs.mkdirSync(dir, { recursive: true });
  if (arm === 'leyyo') {
    copyDocs(path.join(dir, 'docs'));
    fs.writeFileSync(path.join(dir, '.npmrc'), `@leyyo:registry=${REGISTRY}\n`);
  }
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

// ---- the hidden acceptance check ----

/** A free local port. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts `npm run <script>` in its own process group; `stop` ends the whole group. */
function startScript(dir, script, env) {
  const child = spawn('npm', script === 'start' ? ['start'] : ['run', script], {
    cwd: dir,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return {
    output: () => out.slice(-1500),
    stop: async () => {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        return;
      }
      for (let i = 0; i < 50 && child.exitCode === null && child.signalCode === null; i += 1) await sleep(100);
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // gone
      }
    },
  };
}

/** Waits until something answers HTTP on the port. */
async function waitFor(port) {
  const until = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < until) {
    try {
      await fetch(`http://127.0.0.1:${String(port)}/`, { signal: AbortSignal.timeout(1000) });
      return true;
    } catch {
      await sleep(500);
    }
  }
  return false;
}

/** One HTTP call: the status and the body read as JSON when it is. */
async function call(port, method, url, body) {
  const response = await fetch(`http://127.0.0.1:${String(port)}${url}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, body: json };
}

/** The records of a list answer: a plain array, or the array in `items` or `data`. */
const recordsOf = (body) =>
  Array.isArray(body) ? body : Array.isArray(body?.items) ? body.items : Array.isArray(body?.data) ? body.data : [];

/** The checks of each task: each returns the failed checks, empty when it passes. */
const ACCEPTANCE = {
  crud: async (port) => {
    const failed = [];
    const expect = (ok, what) => {
      if (!ok) failed.push(what);
    };
    const created = await call(port, 'POST', '/bikes', { name: 'Roadster', priceCents: 129900 });
    expect(created.status === 201, `POST /bikes ${String(created.status)}, not 201`);
    const id = created.body?.id;
    expect(id !== undefined, 'POST /bikes answers no id');
    const read = await call(port, 'GET', `/bikes/${encodeURIComponent(String(id))}`);
    expect(read.status === 200 && read.body?.name === 'Roadster', `GET /bikes/:id ${String(read.status)}`);
    const list = await call(port, 'GET', '/bikes');
    expect(list.status === 200 && recordsOf(list.body).some((b) => b.id === id), `GET /bikes ${String(list.status)} without the bike`);
    const updated = await call(port, 'PUT', `/bikes/${encodeURIComponent(String(id))}`, { name: 'Roadster 2', priceCents: 139900 });
    expect(updated.status === 200, `PUT /bikes/:id ${String(updated.status)}, not 200`);
    for (const bad of [{ name: '', priceCents: 100 }, { name: 'x'.repeat(61), priceCents: 100 }, { name: 'Bike', priceCents: -1 }, { name: 'Bike', priceCents: 1.5 }]) {
      const refused = await call(port, 'POST', '/bikes', bad);
      expect(refused.status === 400, `POST ${JSON.stringify(bad).slice(0, 40)} ${String(refused.status)}, not 400`);
    }
    const missing = await call(port, 'GET', '/bikes/no-such-bike');
    expect(missing.status === 404, `GET a missing bike ${String(missing.status)}, not 404`);
    const removed = await call(port, 'DELETE', `/bikes/${encodeURIComponent(String(id))}`);
    expect(removed.status === 200 || removed.status === 204, `DELETE ${String(removed.status)}`);
    const gone = await call(port, 'GET', `/bikes/${encodeURIComponent(String(id))}`);
    expect(gone.status === 404, `GET after DELETE ${String(gone.status)}, not 404`);
    return failed;
  },
  event: async (port) => {
    const before = await call(port, 'GET', '/bikes/created-count');
    const start = Number(before.body?.count ?? NaN);
    if (before.status !== 200 || !Number.isFinite(start)) return [`GET /bikes/created-count ${String(before.status)} ${JSON.stringify(before.body)}`];
    for (const name of ['Roadster', 'Gravel']) {
      const created = await call(port, 'POST', '/bikes', { name });
      if (created.status < 200 || created.status > 299) return [`POST /bikes ${String(created.status)}`];
    }
    for (let i = 0; i < 30; i += 1) {
      const now = await call(port, 'GET', '/bikes/created-count');
      if (Number(now.body?.count) === start + 2) return [];
      await sleep(100);
    }
    const last = await call(port, 'GET', '/bikes/created-count');
    return [`count ${JSON.stringify(last.body)} after two bikes, not ${String(start + 2)}`];
  },
  job: async (port) => {
    const failed = [];
    const day = 24 * 60 * 60 * 1000;
    const old = { id: 's-old', createdAt: new Date(Date.now() - 40 * day).toISOString() };
    const young = { id: 's-new', createdAt: new Date(Date.now() - 2 * day).toISOString() };
    for (const session of [old, young]) {
      const added = await call(port, 'POST', '/sessions', session);
      if (added.status < 200 || added.status > 299) failed.push(`POST /sessions ${String(added.status)}`);
    }
    const cleaned = await call(port, 'POST', '/sessions/cleanup');
    if (cleaned.status < 200 || cleaned.status > 299 || Number(cleaned.body?.deleted) !== 1) {
      failed.push(`POST /sessions/cleanup ${String(cleaned.status)} ${JSON.stringify(cleaned.body)}, not { deleted: 1 }`);
    }
    const left = await call(port, 'GET', '/sessions');
    const ids = recordsOf(left.body).map((s) => s.id);
    if (left.status !== 200 || ids.join() !== 's-new') failed.push(`GET /sessions ${String(left.status)} ${JSON.stringify(ids)}, not ["s-new"]`);
    return failed;
  },
  remote: async (ports) => {
    const failed = [];
    const found = await call(ports.catalog, 'GET', '/bikes/b1');
    if (found.status !== 200 || found.body?.name !== 'Roadster') failed.push(`catalog GET /bikes/b1 ${String(found.status)} ${JSON.stringify(found.body)}`);
    const missing = await call(ports.catalog, 'GET', '/bikes/zz');
    if (missing.status !== 404) failed.push(`catalog GET /bikes/zz ${String(missing.status)}, not 404`);
    const ordered = await call(ports.orders, 'POST', '/orders', { bikeId: 'b1' });
    if (ordered.status !== 201 || ordered.body?.name !== 'Roadster') failed.push(`orders POST b1 ${String(ordered.status)} ${JSON.stringify(ordered.body)}`);
    const refused = await call(ports.orders, 'POST', '/orders', { bikeId: 'zz' });
    if (refused.status !== 400) failed.push(`orders POST zz ${String(refused.status)}, not 400`);
    return failed;
  },
};

/** Starts the service of a folder as its contract says, runs the hidden checks, stops it. */
async function accept(dir, task) {
  const started = [];
  try {
    if (task === 'remote') {
      const catalog = await freePort();
      const orders = await freePort();
      const env = { CATALOG_PORT: String(catalog), ORDERS_PORT: String(orders), CATALOG_URL: `http://127.0.0.1:${String(catalog)}` };
      const one = startScript(dir, 'start:catalog', env);
      started.push(one);
      if (!(await waitFor(catalog))) return [`the catalog did not start: ${one.output()}`];
      const two = startScript(dir, 'start:orders', env);
      started.push(two);
      if (!(await waitFor(orders))) return [`orders did not start: ${two.output()}`];
      return await ACCEPTANCE.remote({ catalog, orders });
    }
    const port = await freePort();
    const app = startScript(dir, 'start', { PORT: String(port) });
    started.push(app);
    if (!(await waitFor(port))) return [`npm start did not listen on PORT: ${app.output()}`];
    return await ACCEPTANCE[task](port);
  } catch (e) {
    return [`the check failed: ${String(e)}`];
  } finally {
    for (const s of started) await s.stop();
  }
}

async function measure(dir, log, task, arm) {
  const files = sources(dir);
  const leaks = [];
  if (arm === 'leyyo') {
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      for (const [pattern, label] of NEST_PATTERNS) {
        if (pattern.test(text)) leaks.push(`${path.relative(dir, f)}: ${label}`);
      }
    }
  }
  const hasProject = fs.existsSync(path.join(dir, 'package.json'));
  const types = hasProject ? run(dir, 'npx', ['--no-install', 'tsc', '--noEmit']) : { ok: false, out: 'no package.json' };
  const tests = hasProject ? run(dir, 'npm', ['test']) : { ok: false, out: 'no package.json' };
  const hidden = hasProject ? await accept(dir, task) : ['no package.json'];
  const notes = path.join(dir, 'NOTES.md');
  return {
    files: files.length,
    types: types.ok,
    tests: tests.ok,
    hidden,
    leaks,
    escapes: escapes(dir, log),
    notes: fs.existsSync(notes) ? fs.readFileSync(notes, 'utf8').trim() : '',
    typesOut: types.out.slice(-1500),
    testsOut: tests.out.slice(-1500),
  };
}

/** Runs one agent in one folder, without blocking the others. */
function runAgent(agent, dir, prompt, model) {
  const [program, list] = agent.command(prompt, model);
  return new Promise((resolve) => {
    const child = spawn(program, list, { cwd: dir, env: agentEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => child.kill('SIGTERM'), AGENT_TIMEOUT_MS);
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
}

/** The section "Where I got stuck" of a NOTES.md, else the whole notes. */
function stuckOf(notes) {
  const match = /^#+ .*stuck.*$/im.exec(notes);
  if (!match) return notes;
  const rest = notes.slice(match.index + match[0].length);
  const next = /^#+ /m.exec(rest);
  return (next ? rest.slice(0, next.index) : rest).trim();
}

const median = (values) => {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return undefined;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Today in the local time zone, `YYYY-MM-DD`. */
const today = () => {
  const now = new Date();
  return `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

function report(results, o) {
  const day = today();
  const models = [...new Set(results.map((r) => r.model))].join(', ');
  const lines = [
    `# AI first hour, ${day}`,
    '',
    `Agent: ${o.agent}, model ${models}. ${String(o.runs)} runs per arm and task; every run is kept, a failed one too. The tasks, the prompts and the hidden checks are in \`commands/ai-first-hour.cjs\` (common-228, nvl-1073). The Leyyo arm reads the Markdown pages of a build of leyyo/site and nothing else; the NestJS arm has no docs folder and works from what the model knows of NestJS, which is in NestJS's favour by design.`,
    '',
    '"Hidden check": the harness starts the service as the task\'s HTTP contract says and calls it; the agent never sees the check.',
    '',
    'How to read it: the agent works in a sandbox that refuses long-running processes, so most runs checked the contract through the test kit or a script of their own, and only the hidden check started the services; the Leyyo arm gets the site\'s Markdown copied into its project as `docs/`, so the template\'s Prettier and ESLint may pick that folder up (a cost of the harness, not of Leyyo); the NestJS arm has no docs and relies on what the model knows, so its minutes and cost count no reading.',
    '',
    '| Arm | Task | Runs | Agent finished | Type-checks | Own tests pass | Hidden check passes | Median minutes | Median cost (USD) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const arm of o.arms) {
    for (const task of o.tasks) {
      const rs = results.filter((r) => r.arm === arm && r.task === task);
      if (rs.length === 0) continue;
      const count = (f) => `${String(rs.filter(f).length)}/${String(rs.length)}`;
      const minutes = median(rs.map((r) => (r.durationMs ?? NaN) / 60000));
      const cost = median(rs.map((r) => r.costUsd ?? NaN));
      lines.push(`| ${arm} | ${task} | ${String(rs.length)} | ${count((r) => !r.failure)} | ${count((r) => r.types)} | ${count((r) => r.tests)} | ${count((r) => r.hidden.length === 0)} | ${minutes === undefined ? '?' : minutes.toFixed(1)} | ${cost === undefined ? '?' : cost.toFixed(2)} |`);
    }
  }
  lines.push('', '## Every run', '', '| Run | Model | Finished | Files | Type-checks | Own tests | Hidden check | NestJS patterns | Read outside its folder | Minutes | Cost |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of results) {
    const hidden = r.hidden.length === 0 ? 'passes' : r.hidden.join('; ').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 300);
    lines.push(`| ${r.name} | ${r.model} | ${r.failure ? `no: ${r.failure.replace(/\|/g, '\\|').slice(0, 120)}` : 'yes'} | ${String(r.files)} | ${r.types ? 'yes' : 'no'} | ${r.tests ? 'yes' : 'no'} | ${hidden} | ${r.leaks.length ? r.leaks.join('; ') : 'none'} | ${r.escapes.length ? r.escapes.join('; ') : 'no'} | ${r.durationMs === undefined ? '?' : (r.durationMs / 60000).toFixed(1)} | ${r.costUsd === undefined ? '?' : r.costUsd.toFixed(2)} |`);
  }
  for (const r of results) {
    lines.push('', `## ${r.name}`, '', '### Where it got stuck (its NOTES.md)', '', stuckOf(r.notes) || '(none written)');
    if (!r.types) lines.push('', '### Type errors', '', '```text', r.typesOut, '```');
    if (!r.tests) lines.push('', '### Tests', '', '```text', r.testsOut, '```');
  }
  const out = path.join(ROOT, 'docs/ai-first-hour', `${day}.md`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // The report is committed: no home folder or temporary folder of the machine in it.
  const text = `${lines.join('\n')}\n`
    .split(fs.realpathSync(os.tmpdir()))
    .join('$TMPDIR')
    .split(os.tmpdir())
    .join('$TMPDIR')
    .split(os.homedir())
    .join('~');
  fs.writeFileSync(out, text);
  return out;
}

/** Runs the jobs, at most `limit` at a time. */
async function pool(jobs, limit) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const index = next;
      next += 1;
      results[index] = await jobs[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limit) }, worker));
  return results;
}

async function main() {
  const o = args();
  if (o.check) {
    const dir = path.resolve(o.check);
    const arm = fs.existsSync(path.join(dir, 'docs', 'llms.txt')) ? 'leyyo' : 'nest';
    console.log(JSON.stringify(await measure(dir, path.join(dir, 'agent.log'), o.tasks[0], arm), null, 2));
    return;
  }
  const agent = AGENTS[o.agent];
  if (!agent) {
    console.error(`unknown agent ${o.agent}; known: ${Object.keys(AGENTS).join(', ')}`);
    process.exit(1);
  }
  for (const arm of o.arms) {
    if (!PROMPTS[arm]) {
      console.error(`unknown arm ${arm}; known: ${Object.keys(PROMPTS).join(', ')}`);
      process.exit(1);
    }
  }
  for (const task of o.tasks) {
    if (!TASKS[task]) {
      console.error(`unknown task ${task}`);
      process.exit(1);
    }
  }
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-ai-first-hour-'));
  if (!o.isDry) {
    const probeDir = path.join(base, 'probe');
    fs.mkdirSync(probeDir);
    const probeLog = await runAgent(agent, probeDir, PROBE, o.model);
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
    console.log('probe: the agent sees no rules, memory, CLAUDE.md or Leyyo');
  }
  const jobs = [];
  for (let index = 1; index <= o.runs; index += 1) {
    for (const task of o.tasks) {
      for (const arm of o.arms) {
        const name = `${arm}-${task}-${String(index)}`;
        const dir = prepare(base, arm, task, index);
        const prompt = PROMPTS[arm](taskOf(arm, task));
        if (o.isDry) {
          const [program, list] = agent.command(prompt, o.model);
          console.log(`${name}: ${dir}\n  ${program} ${list.map((x) => JSON.stringify(x)).join(' ')}`);
          continue;
        }
        jobs.push(async () => {
          console.log(`${name}: started in ${dir}`);
          const log = await runAgent(agent, dir, prompt, o.model);
          const logFile = path.join(dir, 'agent.log');
          fs.writeFileSync(logFile, log);
          const failure = agent.failure(log);
          const facts = agent.facts(log);
          const measured = await measure(dir, logFile, task, arm);
          console.log(`${name}: ${failure ? `agent failed (${failure.slice(0, 80)})` : 'done'}, types ${measured.types}, tests ${measured.tests}, hidden ${measured.hidden.length === 0 ? 'passes' : 'fails'}`);
          return { name, arm, task, failure, ...facts, ...measured };
        });
      }
    }
  }
  if (o.isDry) return;
  const results = await pool(jobs, o.parallel);
  console.log(`results: ${report(results, o)}`);
  if (!o.isKept) fs.rmSync(base, { recursive: true, force: true });
  else console.log(`kept: ${base}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

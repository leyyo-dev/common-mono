'use strict';

/**
 * Refuses a name two leyyo packages export for different things: a decorator, a validator, a pipe
 * or an error class. Such a name makes an import a guess (`@Timeout` of which package?), and an
 * editor offers both.
 *
 *   node commands/name-clashes.cjs          fails when such a name is in two packages
 *   node commands/name-clashes.cjs --all    also lists the types, functions and other values two
 *                                           packages export; it never fails for them
 *
 * It reads the sources (`exports` of every published workspace of every leyyo repository next to
 * this one, by its `src` condition), so it needs no build. A name that is exported again from
 * another package (`export { X } from '@leyyo/...'`) is the same thing and no clash.
 *
 * `ALLOWED` names the clashes that stay, each with its packages and its reason. A new package on an
 * allowed name fails too, and so does an entry that is no longer needed.
 */

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const LEYYO = path.resolve(__dirname, '..', '..');
/** Repositories of samples and measurements; their packages are not for an application. */
const SKIPPED = new Set(['nest-vs-leyyo-mono', 'playbook-mono', 'samples-mono']);

/**
 * The package whose types name the rules and formats of other packages (`Email` of core, as a type
 * for an interface): its types are the same thing as the decorator of that name.
 */
const TYPE_TWINS = '@leyyo/rule-types';

const ORMS = ['@leyyo/orm-drizzle', '@leyyo/orm-mikroorm', '@leyyo/orm-mongoose', '@leyyo/orm-sequelize', '@leyyo/orm-typeorm'];
const ORM_REASON = 'the mark of the same idea for each ORM, named as the ORM names it; an application has one of them';
const LAYER_REASON = 'the same mark in the two data layers; a class is an entity or a model, never both';

const ALLOWED = {
  I18n: {
    packages: ['@leyyo/common-i18n', '@leyyo/entity'],
    reason: 'the type of the `i18n` instance, and the mark of a text in several languages; a type can never be taken where a decorator is meant',
  },
  InLookup: { packages: ['@leyyo/entity', '@leyyo/orm'], reason: LAYER_REASON },
  Index: { packages: ORMS, reason: ORM_REASON },
  ManyToMany: { packages: ORMS, reason: ORM_REASON },
  ManyToOne: { packages: ORMS, reason: ORM_REASON },
  OneToMany: { packages: ORMS, reason: ORM_REASON },
  OneToOne: { packages: ORMS, reason: ORM_REASON },
  PrimaryKey: { packages: ORMS, reason: ORM_REASON },
  Search: { packages: ['@leyyo/entity', '@leyyo/orm'], reason: LAYER_REASON },
};

const files = new Map();

/** The parsed file, with what it declares, exports and imports. */
function read(file) {
  let known = files.get(file);
  if (known) return known;
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  known = { source, declared: new Map(), exported: new Map(), stars: [], imported: new Map() };
  files.set(file, known);
  const declare = (name, node, statement) => {
    if (!known.declared.has(name) || !ts.isInterfaceDeclaration(node)) known.declared.set(name, node);
    if (ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) known.exported.set(name, { name });
  };
  for (const s of source.statements) {
    if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) declare(d.name.text, d, s);
    } else if (ts.isExportDeclaration(s)) {
      const from = s.moduleSpecifier?.text;
      if (!s.exportClause) known.stars.push(from);
      else if (ts.isNamedExports(s.exportClause)) {
        for (const e of s.exportClause.elements) known.exported.set(e.name.text, { name: (e.propertyName ?? e.name).text, from });
      }
    } else if (ts.isImportDeclaration(s)) {
      const named = s.importClause?.namedBindings;
      if (named && ts.isNamedImports(named)) {
        for (const e of named.elements) known.imported.set(e.name.text, { name: (e.propertyName ?? e.name).text, from: s.moduleSpecifier.text });
      }
    } else if (s.name && ts.isIdentifier(s.name)) declare(s.name.text, s, s);
  }
  return known;
}

/** Where a name of a file is declared; `undefined` when another package declares it. */
function resolve(file, name) {
  const known = read(file);
  const own = known.exported.get(name);
  const target = own?.from ? own : (known.imported.get(own?.name ?? name) ?? own);
  if (target?.from) {
    return target.from.startsWith('.') ? resolve(path.resolve(path.dirname(file), target.from), target.name) : undefined;
  }
  const node = known.declared.get(own?.name ?? name);
  if (node) return { file, node };
  for (const star of known.stars) {
    const found = star.startsWith('.') ? resolve(path.resolve(path.dirname(file), star), name) : undefined;
    if (found) return found;
  }
  return undefined;
}

/** Every name a file exports, those of its `export *` too. */
function namesOf(file) {
  const known = read(file);
  const stars = known.stars.filter((s) => s.startsWith('.')).flatMap((s) => namesOf(path.resolve(path.dirname(file), s)));
  return [...new Set([...known.exported.keys(), ...stars])];
}

/** `error`, `decorator` (validators and pipes too), or `other`. */
function kindOf(name, { node }) {
  if (ts.isClassDeclaration(node)) return name.endsWith('Error') ? 'error' : 'other';
  if (!/^[A-Z][a-zA-Z0-9]*[a-z]/.test(name)) return 'other';
  if (ts.isFunctionDeclaration(node)) return 'decorator';
  if (!ts.isVariableDeclaration(node)) return 'other';
  // A list of a literal (`HttpMethodItems`) is a value; every other value in PascalCase decorates.
  return name.endsWith('Items') ? 'other' : 'decorator';
}

function sourcesOf(exportsField) {
  const found = [];
  const visit = (value) => {
    if (typeof value === 'string') {
      if (/^\.\/src\/.*\.ts$/.test(value) && !value.includes('*')) found.push(value);
    } else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(exportsField);
  return [...new Set(found)];
}

const uses = new Map();
let packages = 0;
for (const repo of fs.readdirSync(LEYYO).filter((d) => d.endsWith('-mono') && !SKIPPED.has(d)).sort()) {
  const root = path.join(LEYYO, repo, 'workspaces');
  if (!fs.existsSync(root)) continue;
  for (const workspace of fs.readdirSync(root)) {
    const manifest = path.join(root, workspace, 'package.json');
    if (!fs.existsSync(manifest)) continue;
    const json = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    if (json.private === true || !json.name?.startsWith('@leyyo/')) continue;
    packages++;
    for (const entry of sourcesOf(json.exports)) {
      const file = path.join(root, workspace, entry);
      if (!fs.existsSync(file)) continue;
      for (const name of namesOf(file)) {
        const found = resolve(file, name);
        if (!found) continue;
        if (json.name === TYPE_TWINS && (ts.isTypeAliasDeclaration(found.node) || ts.isInterfaceDeclaration(found.node))) continue;
        const kinds = uses.get(name) ?? new Map();
        const { line } = found.node.getSourceFile().getLineAndCharacterOfPosition(found.node.getStart());
        kinds.set(json.name, { kind: kindOf(name, found), at: `${path.relative(LEYYO, found.file)}:${line + 1}` });
        uses.set(name, kinds);
      }
    }
  }
}

const problems = [];
const others = [];
const seen = new Set();
for (const [name, found] of [...uses].sort(([a], [b]) => (a < b ? -1 : 1))) {
  // Two packages that name the same declaration are no clash.
  if (new Set([...found.values()].map((f) => f.at)).size < 2) continue;
  const text = [...found].map(([pkg, f]) => `  ${pkg} (${f.at})`).join('\n');
  // A decorator or an error next to a type of the same name is a clash too: the import is the same.
  if ([...found.values()].every((f) => f.kind === 'other')) {
    others.push(`${name}\n${text}`);
    continue;
  }
  const allowed = ALLOWED[name];
  seen.add(name);
  if (!allowed) problems.push(`${name} means different things in ${found.size} packages; give one its own name:\n${text}`);
  else {
    const extra = [...found.keys()].filter((p) => !allowed.packages.includes(p));
    if (extra.length > 0) problems.push(`${name} is allowed in ${allowed.packages.join(', ')} only, not in ${extra.join(', ')}:\n${text}`);
  }
}
for (const name of Object.keys(ALLOWED)) if (!seen.has(name)) problems.push(`${name} is no clash any more; take it out of ALLOWED`);

if (process.argv.includes('--all')) for (const o of others) console.log(o);
for (const p of problems) console.error(p);
console.log(
  problems.length === 0
    ? `ok, ${packages} packages, ${Object.keys(ALLOWED).length} allowed; ${others.length} other names in two packages (--all)`
    : `${problems.length} problem(s)`,
);
process.exit(problems.length === 0 ? 0 : 1);

import path from 'node:path';
import type ts from 'typescript';
import type {
  EditorCompletion,
  EditorContext,
  EditorDiagnostic,
  EditorEntry,
  EditorFix,
  EditorPackage,
  EditorSpan,
  TypeScript,
} from '@leyyo/cli-ts';
import { keyOfName } from '../config/key-name.ts';
import { editorDefinitions } from './definitions.ts';
import { editorFiles } from './files.ts';
import { editorManifests } from './manifests.ts';
import { editorSyntax } from './syntax.ts';

/**
 * The env files a required key is looked for in, in the folder of the package: the developer's
 * own `.env` (`node --env-file=.env`, `env.4.9`) and `.env.example`, the committed list of the
 * keys. A package with neither (a library) is not checked: its sections are filled by the
 * applications that use it.
 */
export const EDITOR_ENV_FILES: readonly string[] = Object.freeze(['.env', '.env.example']);

/** The rule of the diagnostic: a required key of a config section in none of the env files. */
const RULE_MISSING = 'leyyo.env.missing';

/** Prefixes no section may take (`env.3.7`); `LOG` belongs to `LogConfig`. */
const RESERVED = new Set(['NODE', 'NPM', 'YARN', 'PNPM', 'LOG']);

/** `LEYYO_DIAGNOSTIC_CODE` of `@leyyo/cli-ts`, the code of every leyyo diagnostic (a value import would load it). */
const LEYYO_DIAGNOSTIC_CODE = 97000;

/** How deep nested DTOs of a section are followed. */
const MAX_DEPTH = 5;

/** A key line of an env file: `KEY=value`, `export KEY=value`. */
const KEY_LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;

/** The keys of the env files of a package. */
interface EnvKeys {
  /** The files that exist, by name (`.env`). */
  readonly files: readonly string[];
  /** Every key with its value, of all files (a later file does not hide an earlier key). */
  readonly values: ReadonlyMap<string, string>;
}

/** A required key of a section, at the field that asks for it. */
interface RequiredKey {
  readonly key: string;
  /** The keys it is also read from: its `@Alias`es and the `fallback` prefix. */
  readonly others: readonly string[];
  /** The field name (of the class in this file) the diagnostic is shown at. */
  readonly at: ts.Node;
}

/**
 * The config features of `@leyyo/core` (`@Config`), in TypeScript files, since `.env` files are
 * not the language service's:
 * - `leyyo.env.missing`: a required field of a `@Config` section (no initializer, not optional,
 *   no `@ConfigKey` of a section with a `path`) whose key, aliases and fallback key are in none of
 *   `.env` and `.env.example` of the package; on the field, with the fix that adds `KEY=` to
 *   `.env.example` (`.env` when it is the only one). `onDemand` sections and switchable ones
 *   turned `off` are skipped;
 * - completions of `prefix` in `@Config(fqn, { prefix: '…' })` and `forkConfig`: the prefix of
 *   the class name (`OrdersDbConfig` → `ORDERS_DB`), then the prefixes of the keys of the env
 *   files that no section of the package or its dependencies claims.
 */
class EnvEditorImpl implements EditorEntry {
  readonly name = '@leyyo/core (env)';

  completions(context: EditorContext, position: number): readonly EditorCompletion[] {
    const { ts, sourceFile, pkg } = context;
    const literal = editorSyntax.stringAt(ts, sourceFile, position);
    const owner = literal === undefined ? undefined : this._prefixOwner(ts, literal);
    if (literal === undefined || owner === undefined || pkg === undefined) {
      return [];
    }
    const replacement = editorSyntax.contentOf(literal, sourceFile);
    const found: EditorCompletion[] = [];
    if (owner.className !== undefined) {
      const name = owner.className.replace(/Config$/, '');
      if (name !== '') {
        found.push({
          name: keyOfName(name, 'upper-snake'),
          detail: `the prefix of ${owner.className}`,
          replacement,
        });
      }
    }
    const names = new Set(found.map((c) => c.name));
    for (const [prefix, count] of this._unclaimed(context, pkg)) {
      if (!names.has(prefix)) {
        found.push({
          name: prefix,
          detail: `${String(count)} key${count === 1 ? '' : 's'} of the env files`,
          replacement,
        });
      }
    }
    return found;
  }

  diagnostics(context: EditorContext): readonly EditorDiagnostic[] {
    const { sourceFile, pkg } = context;
    if (pkg === undefined || !sourceFile.text.includes('Config')) {
      return [];
    }
    const env = this._envOf(pkg);
    if (env.files.length === 0) {
      return [];
    }
    const where = env.files.join(', ');
    return this._missing(context, env).map((r) => ({
      start: r.at.getStart(sourceFile),
      length: r.at.getWidth(sourceFile),
      rule: RULE_MISSING,
      severity: 'warning' as const,
      message: `${r.key} is required, but set in none of ${where}`,
    }));
  }

  fixes(context: EditorContext, span: EditorSpan, codes: readonly number[]): readonly EditorFix[] {
    const { sourceFile, pkg } = context;
    if (pkg === undefined || !codes.includes(LEYYO_DIAGNOSTIC_CODE)) {
      return [];
    }
    const env = this._envOf(pkg);
    const target = env.files.includes('.env.example') ? '.env.example' : env.files[0];
    if (target === undefined) {
      return [];
    }
    const file = path.join(pkg.dir, target);
    const text = editorFiles.text(file) ?? '';
    const newline = text === '' || text.endsWith('\n') ? '' : '\n';
    return this._missing(context, env)
      .filter((r) =>
        editorSyntax.overlaps(
          { start: r.at.getStart(sourceFile), length: r.at.getWidth(sourceFile) },
          span,
        ),
      )
      .map((r) => ({
        name: 'leyyo-env-add-key',
        description: `Add ${r.key} to ${target}`,
        changes: [
          { file, edits: [{ start: text.length, length: 0, newText: `${newline}${r.key}=\n` }] },
        ],
      }));
  }

  /** The required keys of the sections of this file that no env file sets. */
  private _missing(context: EditorContext, env: EnvKeys): RequiredKey[] {
    const { ts, sourceFile } = context;
    const missing: RequiredKey[] = [];
    for (const statement of sourceFile.statements) {
      if (!ts.isClassDeclaration(statement)) {
        continue;
      }
      const config = editorSyntax.decorator(ts, statement, 'Config');
      const options = config?.arguments[1];
      const prefix = editorSyntax.stringOf(ts, editorSyntax.property(ts, options, 'prefix'));
      if (config === undefined || prefix === undefined || prefix === '') {
        continue;
      }
      const flag = (name: string): boolean =>
        editorSyntax.property(ts, options, name)?.kind === ts.SyntaxKind.TrueKeyword;
      if (flag('onDemand') || (flag('switchable') && env.values.get(prefix) === 'off')) {
        continue;
      }
      const hasPath = editorSyntax.property(ts, options, 'path') !== undefined;
      const fallback = editorSyntax.stringOf(ts, editorSyntax.property(ts, options, 'fallback'));
      for (const r of this._required(context, statement, prefix, fallback, hasPath, 0)) {
        if (![r.key, ...r.others].some((k) => env.values.has(k))) {
          missing.push(r);
        }
      }
    }
    return missing;
  }

  /** The required keys of the fields of a section or of a nested DTO, at the field `at`. */
  private _required(
    context: EditorContext,
    cls: ts.ClassDeclaration,
    prefix: string,
    fallback: string | undefined,
    hasPath: boolean,
    depth: number,
    at?: ts.Node,
  ): RequiredKey[] {
    const { ts } = context;
    const keys: RequiredKey[] = [];
    for (const member of cls.members) {
      const field = ts.isPropertyDeclaration(member)
        ? editorSyntax.decorator(ts, member, 'Field')
        : undefined;
      if (
        field === undefined ||
        !ts.isPropertyDeclaration(member) ||
        !ts.isIdentifier(member.name)
      ) {
        continue;
      }
      const words = keyOfName(member.name.text, 'upper-snake');
      const key = `${prefix}_${words}`;
      const nested = depth < MAX_DEPTH ? this._dtoOf(context, field.arguments[0]) : undefined;
      if (nested !== undefined) {
        keys.push(
          ...this._required(
            context,
            nested,
            key,
            fallback === undefined ? undefined : `${fallback}_${words}`,
            hasPath,
            depth + 1,
            at ?? member.name,
          ),
        );
        continue;
      }
      const isSecret = editorSyntax.decorator(ts, member, 'Secret') !== undefined;
      const isFromPath = hasPath && editorSyntax.decorator(ts, member, 'ConfigKey') !== undefined;
      if (!this._isRequired(ts, member) || isFromPath) {
        continue;
      }
      const aliases = (editorSyntax.decorator(ts, member, 'Alias')?.arguments ?? [])
        .map((a) => editorSyntax.stringOf(ts, a))
        .filter((a) => a !== undefined);
      const others =
        fallback === undefined || isSecret ? aliases : [...aliases, `${fallback}_${words}`];
      keys.push({ key, others, at: at ?? member.name });
    }
    return keys;
  }

  /** Whether a field has no value without its key: no initializer, not `?`, no `undefined`. */
  private _isRequired(ts: TypeScript, member: ts.PropertyDeclaration): boolean {
    if (member.initializer !== undefined || member.questionToken !== undefined) {
      return false;
    }
    const type = member.type;
    return !(
      type !== undefined &&
      ts.isUnionTypeNode(type) &&
      type.types.some((t) => t.kind === ts.SyntaxKind.UndefinedKeyword)
    );
  }

  /** The class of a nested DTO given to `@Field(AddressDto)`; `undefined` for other types. */
  private _dtoOf(
    context: EditorContext,
    node: ts.Node | undefined,
  ): ts.ClassDeclaration | undefined {
    const { ts, program } = context;
    if (node === undefined || !ts.isIdentifier(node)) {
      return undefined;
    }
    const checker = program.getTypeChecker();
    let symbol = checker.getSymbolAtLocation(node);
    if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) {
      symbol = checker.getAliasedSymbol(symbol);
    }
    const declaration = symbol?.declarations?.find((d) => ts.isClassDeclaration(d));
    return declaration !== undefined &&
      ts.isClassDeclaration(declaration) &&
      declaration.members.some((m) => editorSyntax.decorator(ts, m, 'Field') !== undefined)
      ? declaration
      : undefined;
  }

  /** The `prefix` string of `@Config(fqn, { prefix })` or `forkConfig(c, fqn, { prefix })`. */
  private _prefixOwner(
    ts: TypeScript,
    literal: ts.StringLiteralLike,
  ): { className: string | undefined } | undefined {
    const property = literal.parent;
    if (
      !ts.isPropertyAssignment(property) ||
      property.initializer !== literal ||
      property.name.getText() !== 'prefix' ||
      !ts.isObjectLiteralExpression(property.parent) ||
      !ts.isCallExpression(property.parent.parent)
    ) {
      return undefined;
    }
    const call = property.parent.parent;
    const name = editorSyntax.calleeName(ts, call);
    if (name === 'forkConfig' && call.arguments[2] === property.parent) {
      const fqn = call.arguments[1];
      const of =
        fqn !== undefined && ts.isCallExpression(fqn)
          ? editorSyntax.stringOf(ts, fqn.arguments[0])
          : undefined;
      return { className: of };
    }
    if (name !== 'Config' || call.arguments[1] !== property.parent) {
      return undefined;
    }
    const cls = call.parent.parent;
    return { className: ts.isClassDeclaration(cls) ? cls.name?.text : undefined };
  }

  /**
   * The prefixes of the env keys that no section claims, with how many keys each has, the most
   * used first: `ORDERS_DB_HOST` and `ORDERS_DB_PORT` give `ORDERS` and `ORDERS_DB`.
   */
  private _unclaimed(context: EditorContext, pkg: EditorPackage): [string, number][] {
    const claimed = [
      ...editorDefinitions.of(context).prefixes,
      ...editorManifests
        .entries(pkg.dir, pkg.json)
        .filter((e) => e.kind === 'config' && typeof e.prefix === 'string' && e.prefix !== '')
        .map((e) => e.prefix ?? ''),
    ];
    const counts = new Map<string, number>();
    for (const key of this._envOf(pkg).values.keys()) {
      if (claimed.some((p) => key === p || key.startsWith(`${p}_`))) {
        continue;
      }
      const segments = key.split('_');
      for (let end = 1; end < segments.length; end++) {
        const prefix = segments.slice(0, end).join('_');
        if (prefix !== '' && !RESERVED.has(segments[0] ?? '')) {
          counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
        }
      }
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  /** The keys of the env files of a package. */
  private _envOf(pkg: EditorPackage): EnvKeys {
    const files: string[] = [];
    const values = new Map<string, string>();
    for (const name of EDITOR_ENV_FILES) {
      const text = editorFiles.text(path.join(pkg.dir, name));
      if (text === undefined) {
        continue;
      }
      files.push(name);
      for (const line of text.split(/\r?\n/)) {
        const match = KEY_LINE.exec(line);
        if (match?.[1] !== undefined && !values.has(match[1])) {
          values.set(match[1], (match[2] ?? '').trim().replace(/^(['"])(.*)\1$/, '$2'));
        }
      }
    }
    return { files, values };
  }
}

/** The config features of `@leyyo/core`. */
export const envEditor: EditorEntry = new EnvEditorImpl();

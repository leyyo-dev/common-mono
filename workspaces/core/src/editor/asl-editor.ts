import type ts from 'typescript';
import type {
  EditorCompletion,
  EditorContext,
  EditorDiagnostic,
  EditorEntry,
  TypeScript,
} from './protocol.ts';
import { editorDefinitions } from './definitions.ts';
import { editorManifests } from './manifests.ts';
import { editorSyntax } from './syntax.ts';

/**
 * The built-in types of the type registry (`BUILTIN_TYPES` of `@leyyo/core`): a copy, because
 * the editor entry never loads the core itself. A test keeps the two the same.
 */
export const EDITOR_BUILTIN_TYPES: readonly string[] = Object.freeze([
  'unknown',
  'any',
  'undefined',
  'string',
  'leyyo.core.PlainText',
  'number',
  'leyyo.core.Integer',
  'boolean',
  'bigint',
  'date',
  'symbol',
  'object',
  'Array',
  'List',
  'Set',
  'Map',
  'Record',
]);

/** The rule of the diagnostic: a type name of a context field that no package defines. */
const RULE_TYPE = 'leyyo.ctx.type';

/** A name in a type expression: `leyyo.core.PlainText` of `List<leyyo.core.PlainText>`. */
const NAME = /[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g;

/** The words of a type expression that are values, not types. */
const KEYWORDS = new Set(['true', 'false', 'null']);

/** A string of a `defineAslRules` schema that holds a type expression. */
interface TypeSite {
  readonly literal: ts.StringLiteralLike;
  /** The FQN of the rule set. */
  readonly ruleSet: string | undefined;
  readonly field: string;
}

/**
 * The context features of `@leyyo/core` (`defineAslRules`):
 * - completions of the type names in a schema, `tenantId: 'leyyo.core.|'` and
 *   `{ type: '…' }`: the built-in types, the types of the dependencies (their manifests) and
 *   those the package defines;
 * - `leyyo.ctx.type`: a type name nobody defines; `set` would fail at run time with
 *   `leyyo.core.asl.invalid-value` only when the field is first written.
 *
 * The field names are left to TypeScript: `AslSchema<T>` already completes and checks the fields
 * of `T` in the schema, and `ctx.set('…')`, `ctx.tokens.x` take only the fields of `T`.
 */
class AslEditorImpl implements EditorEntry {
  readonly name = '@leyyo/core (ctx)';
  private readonly _sites = new WeakMap<ts.SourceFile, readonly TypeSite[]>();

  completions(context: EditorContext, position: number): readonly EditorCompletion[] {
    const { ts, sourceFile } = context;
    const literal = editorSyntax.stringAt(ts, sourceFile, position);
    if (
      literal === undefined ||
      !this._sitesOf(ts, sourceFile).some((s) => s.literal === literal)
    ) {
      return [];
    }
    const start = literal.getStart(sourceFile) + 1;
    const offset = position - start;
    const text = literal.text;
    const isWord = (c: string | undefined): boolean => c !== undefined && /[\w$.]/.test(c);
    let from = offset;
    while (from > 0 && isWord(text[from - 1])) {
      from -= 1;
    }
    let to = offset;
    while (to < text.length && isWord(text[to])) {
      to += 1;
    }
    const replacement = { start: start + from, length: to - from };
    const known = this._known(context);
    return [
      ...EDITOR_BUILTIN_TYPES.map((name) => ({ name, detail: 'a built-in type', replacement })),
      ...[...known.own]
        .sort()
        .map((name) => ({ name, detail: 'a type of this package', replacement })),
      ...[...known.others]
        .filter((n) => !known.own.has(n))
        .sort()
        .map((name) => ({ name, detail: 'a type of a dependency', replacement })),
    ];
  }

  diagnostics(context: EditorContext): readonly EditorDiagnostic[] {
    const { ts, sourceFile, pkg } = context;
    const sites = this._sitesOf(ts, sourceFile);
    if (sites.length === 0 || pkg === undefined) {
      return [];
    }
    const builtins = new Set(EDITOR_BUILTIN_TYPES);
    let known: { own: ReadonlySet<string>; others: ReadonlySet<string> } | undefined;
    const found: EditorDiagnostic[] = [];
    for (const site of sites) {
      const start = site.literal.getStart(sourceFile) + 1;
      // Quoted literal types (`'red' | 'blue'`) hold no type names.
      const text = site.literal.text.replace(/'[^']*'|"[^"]*"/g, (q) => ' '.repeat(q.length));
      for (const match of text.matchAll(NAME)) {
        const name = match[0];
        if (builtins.has(name) || KEYWORDS.has(name)) {
          continue;
        }
        known ??= this._known(context);
        const message = this._unknown(name, known, pkg.fqnPrefix);
        if (message !== undefined) {
          found.push({
            start: start + match.index,
            length: name.length,
            rule: RULE_TYPE,
            severity: 'warning',
            message: `${site.field} of ${site.ruleSet ?? 'defineAslRules'}: ${message}`,
          });
        }
      }
    }
    return found;
  }

  /**
   * Why `name` is unknown, or `undefined` when it may be known. A bare name in lower case is no
   * built-in (`text` and `integer` became `leyyo.core.PlainText` and `leyyo.core.Integer`); a
   * dotted one is checked only below a namespace the editor knows all of (the package's prefix, a
   * namespace of a dependency's manifest), since a type may come from a package not installed here.
   */
  private _unknown(
    name: string,
    known: { own: ReadonlySet<string>; others: ReadonlySet<string> },
    prefix: string | undefined,
  ): string | undefined {
    const dot = name.lastIndexOf('.');
    if (dot === -1) {
      return /^[a-z]/.test(name) ? `'${name}' is not a built-in type` : undefined;
    }
    if (known.own.has(name) || known.others.has(name)) {
      return undefined;
    }
    const namespace = name.slice(0, dot);
    const namespaces = new Set(
      [...known.own, ...known.others, ...EDITOR_BUILTIN_TYPES]
        .filter((n) => n.includes('.'))
        .map((n) => n.slice(0, n.lastIndexOf('.'))),
    );
    if (prefix !== undefined) {
      namespaces.add(prefix);
    }
    return namespaces.has(namespace)
      ? `the type '${name}' is not defined in ${namespace}`
      : undefined;
  }

  /** The types the package defines and those of its dependencies. */
  private _known(context: EditorContext): {
    own: ReadonlySet<string>;
    others: ReadonlySet<string>;
  } {
    const pkg = context.pkg;
    return {
      own: new Set(editorDefinitions.of(context).types),
      others: pkg === undefined ? new Set<string>() : editorManifests.types(pkg.dir, pkg.json),
    };
  }

  /** The type strings of the `defineAslRules` schemas of a file. */
  private _sitesOf(ts: TypeScript, sourceFile: ts.SourceFile): readonly TypeSite[] {
    const cached = this._sites.get(sourceFile);
    if (cached !== undefined) {
      return cached;
    }
    const sites: TypeSite[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && editorSyntax.calleeName(ts, node) === 'defineAslRules') {
        const [fqn, schema] = node.arguments;
        const ruleSet = editorSyntax.stringOf(ts, fqn) ?? fqn?.getText(sourceFile);
        if (schema !== undefined && ts.isObjectLiteralExpression(schema)) {
          for (const p of schema.properties) {
            if (!ts.isPropertyAssignment(p)) {
              continue;
            }
            const field = p.name.getText(sourceFile);
            const value = ts.isObjectLiteralExpression(p.initializer)
              ? editorSyntax.property(ts, p.initializer, 'type')
              : p.initializer;
            if (value !== undefined && ts.isStringLiteralLike(value)) {
              sites.push({ literal: value, ruleSet, field });
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    this._sites.set(sourceFile, sites);
    return sites;
  }
}

/** The context features of `@leyyo/core`. */
export const aslEditor: EditorEntry = new AslEditorImpl();

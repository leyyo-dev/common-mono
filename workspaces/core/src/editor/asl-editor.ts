import path from 'node:path';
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
/** The rule of the diagnostic: a type name of `@Field`, `@Input`, `@Output` or `@InputFor`. */
const RULE_IO_TYPE = 'leyyo.type.name';
/**
 * The rule of the diagnostic: a type of the package whose module only `import type` reaches, so
 * it never runs and its `@Fqn` is never set (nvl-1039).
 */
const RULE_UNLOADED = 'leyyo.type.unloaded';
/** The extensions a relative import may name its module with. */
const MODULE_EXTENSION = /\.(?:[cm]?[jt]s|tsx|jsx)$/;

/** How the modules of the package are imported: by the path without its extension. */
interface ImportIndex {
  /** The modules some file imports as a value, for its side effects or with `import()`. */
  readonly values: ReadonlySet<string>;
  /** The modules some file imports with `import type` only. */
  readonly types: ReadonlySet<string>;
}

/**
 * The decorators of `@leyyo/core` that take a type expression, by name, with the index of the
 * argument that holds it: `@Field('…')`, `@Input('…')`, `@Output('…')`,
 * `@InputFor('application/json-patch+json', '…')`.
 */
const TYPE_DECORATORS: ReadonlyMap<string, number> = new Map([
  ['Field', 0],
  ['Input', 0],
  ['Output', 0],
  ['InputFor', 1],
]);

/** A name in a type expression: `leyyo.core.PlainText` of `List<leyyo.core.PlainText>`. */
const NAME = /[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g;

/** The words of a type expression that are values, not types. */
const KEYWORDS = new Set(['true', 'false', 'null']);

/**
 * A string that holds a type expression: of a `defineAslRules` schema, or the type of a decorator
 * of `TYPE_DECORATORS`.
 */
interface TypeSite {
  readonly literal: ts.StringLiteralLike;
  /** Where it is, for the message: `tenantId of FQN.of('OrderCtx')`, `@Field of Order.total`. */
  readonly where: string;
  /** The rule of its diagnostic. */
  readonly rule: string;
}

/**
 * The type names of `@leyyo/core` in strings: the schemas of `defineAslRules` and the types of
 * `@Field('…')`, `@Input('…')`, `@Output('…')` and `@InputFor(mediaType, '…')` imported from
 * `@leyyo/core` (cli-710):
 * - completions of the type names, `tenantId: 'leyyo.core.|'`, `{ type: '…' }`,
 *   `@Field('leyyo.core.|')`: the built-in types, the types of the dependencies (their manifests)
 *   and those the package defines;
 * - `leyyo.ctx.type`: a type name of a schema nobody defines; `set` would fail at run time with
 *   `leyyo.core.asl.invalid-value` only when the field is first written;
 * - `leyyo.type.name`: a type name of a decorator nobody defines; the type registry would refuse
 *   it only when the class is first used;
 * - `leyyo.type.unloaded`: a type the package defines in a module that its files import only with
 *   `import type` (as `consistent-type-imports` of typescript-eslint asks for a class named only by
 *   its FQN): the module never runs, so the start refuses the handler with
 *   `leyyo.core.handler.unknown-type` (nvl-1039). A module that no file imports at all is not
 *   warned of: it may be an entry, or loaded by path.
 *
 * The field names are left to TypeScript: `AslSchema<T>` already completes and checks the fields
 * of `T` in the schema, and `ctx.set('…')`, `ctx.tokens.x` take only the fields of `T`.
 */
class AslEditorImpl implements EditorEntry {
  readonly name = '@leyyo/core (ctx)';
  private readonly _sites = new WeakMap<ts.SourceFile, readonly TypeSite[]>();
  private readonly _imports = new WeakMap<ts.Program, ImportIndex>();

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
    // A built-in the manifest of the core lists too is completed once, as a built-in.
    const builtins = new Set(EDITOR_BUILTIN_TYPES);
    return [
      ...EDITOR_BUILTIN_TYPES.map((name) => ({ name, detail: 'a built-in type', replacement })),
      ...[...known.own]
        .sort()
        .map((name) => ({ name, detail: 'a type of this package', replacement })),
      ...[...known.others]
        .filter((n) => !known.own.has(n) && !builtins.has(n))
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
        const unknown = this._unknown(name, known, pkg.fqnPrefix);
        const unloaded = unknown === undefined ? this._unloaded(context, name, known) : undefined;
        const message = unknown ?? unloaded;
        if (message !== undefined) {
          found.push({
            start: start + match.index,
            length: name.length,
            rule: unloaded === undefined ? site.rule : RULE_UNLOADED,
            severity: 'warning',
            message: `${site.where}: ${message}`,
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

  /**
   * Why the own type `name` is not loaded, or `undefined`: its module (another file of the
   * package) is imported somewhere with `import type` and nowhere as a value. A value import whose
   * names are only types counts as a value, since without `verbatimModuleSyntax` the compiler may
   * keep it.
   */
  private _unloaded(
    context: EditorContext,
    name: string,
    known: { own: ReadonlySet<string> },
  ): string | undefined {
    if (!known.own.has(name)) {
      return undefined;
    }
    const { ts, sourceFile, pkg } = context;
    const file = editorDefinitions
      .files(context)
      .find((f) => editorDefinitions.ofFile(ts, f, pkg?.fqnPrefix).types.includes(name));
    if (file === undefined || file === sourceFile) {
      return undefined;
    }
    const key = file.fileName.replace(MODULE_EXTENSION, '');
    const index = this._importIndex(context);
    if (!index.types.has(key) || index.values.has(key)) {
      return undefined;
    }
    let shown = path.relative(path.dirname(sourceFile.fileName), file.fileName);
    shown = shown.startsWith('.') ? shown : `./${shown}`;
    return `the module ${shown} of '${name}' is imported only with import type, so it never runs and the start refuses the type (leyyo.core.handler.unknown-type); add import '${shown}';`;
  }

  /** How the source files of the package import each other, once per program. */
  private _importIndex(context: EditorContext): ImportIndex {
    const cached = this._imports.get(context.program);
    if (cached !== undefined) {
      return cached;
    }
    const { ts } = context;
    const values = new Set<string>();
    const types = new Set<string>();
    for (const file of editorDefinitions.files(context)) {
      const keyOf = (specifier: ts.Expression | undefined): string | undefined =>
        specifier !== undefined &&
        ts.isStringLiteralLike(specifier) &&
        specifier.text.startsWith('.')
          ? path.resolve(path.dirname(file.fileName), specifier.text).replace(MODULE_EXTENSION, '')
          : undefined;
      const add = (key: string | undefined, isValue: boolean): void => {
        if (key !== undefined) {
          (isValue ? values : types).add(key);
        }
      };
      for (const statement of file.statements) {
        if (ts.isImportDeclaration(statement)) {
          add(keyOf(statement.moduleSpecifier), !this._isTypeImport(ts, statement));
        } else if (ts.isExportDeclaration(statement)) {
          add(keyOf(statement.moduleSpecifier), !statement.isTypeOnly);
        }
      }
      const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          add(keyOf(node.arguments[0]), true);
        }
        ts.forEachChild(node, visit);
      };
      if (file.text.includes('import(')) {
        visit(file);
      }
    }
    const index = { values, types };
    this._imports.set(context.program, index);
    return index;
  }

  /** Whether an import declaration brings in types only: `import type`, or every name typed. */
  private _isTypeImport(ts: TypeScript, statement: ts.ImportDeclaration): boolean {
    const clause = statement.importClause;
    if (clause === undefined) {
      return false;
    }
    if (editorSyntax.isTypeOnly(ts, clause)) {
      return true;
    }
    const bindings = clause.namedBindings;
    return (
      clause.name === undefined &&
      bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      bindings.elements.length > 0 &&
      bindings.elements.every((e) => e.isTypeOnly)
    );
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

  /** The type strings of a file: of `defineAslRules` schemas and of the type decorators. */
  private _sitesOf(ts: TypeScript, sourceFile: ts.SourceFile): readonly TypeSite[] {
    const cached = this._sites.get(sourceFile);
    if (cached !== undefined) {
      return cached;
    }
    const sites: TypeSite[] = [];
    const decorators = this._typeDecoratorsOf(ts, sourceFile);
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
              sites.push({
                literal: value,
                where: `${field} of ${ruleSet ?? 'defineAslRules'}`,
                rule: RULE_TYPE,
              });
            }
          }
        }
      }
      if (decorators.size > 0 && ts.canHaveDecorators(node)) {
        for (const d of ts.getDecorators(node) ?? []) {
          const site = this._decoratorSite(ts, sourceFile, node, d, decorators);
          if (site !== undefined) {
            sites.push(site);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    this._sites.set(sourceFile, sites);
    return sites;
  }

  /** The type string of a decorator of `TYPE_DECORATORS`; `undefined` for any other. */
  private _decoratorSite(
    ts: TypeScript,
    sourceFile: ts.SourceFile,
    node: ts.Node,
    d: ts.Decorator,
    decorators: ReadonlyMap<string, string>,
  ): TypeSite | undefined {
    const call = d.expression;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) {
      return undefined;
    }
    const name = decorators.get(call.expression.text);
    const index = name === undefined ? undefined : TYPE_DECORATORS.get(name);
    const value = index === undefined ? undefined : call.arguments[index];
    if (value === undefined || !ts.isStringLiteralLike(value)) {
      return undefined;
    }
    return {
      literal: value,
      where: `@${name ?? ''} of ${editorSyntax.memberOf(ts, sourceFile, node)}`,
      rule: RULE_IO_TYPE,
    };
  }

  /**
   * The decorators of `TYPE_DECORATORS` a file imports from `@leyyo/core`, by their local name
   * (`import { Field as F }` is `F` → `Field`); a decorator of another library with the same name
   * is never read.
   */
  private _typeDecoratorsOf(ts: TypeScript, sourceFile: ts.SourceFile): Map<string, string> {
    const found = new Map<string, string>();
    for (const [local, imported] of editorSyntax.importsOf(ts, sourceFile)) {
      if (imported.module === '@leyyo/core' && TYPE_DECORATORS.has(imported.name)) {
        found.set(local, imported.name);
      }
    }
    return found;
  }
}

/** The context features of `@leyyo/core`. */
export const aslEditor: EditorEntry = new AslEditorImpl();

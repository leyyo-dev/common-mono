import path from 'node:path';
import type ts from 'typescript';
import {
  editorFiles,
  editorSyntax,
  type EditorCompletion,
  type EditorContext,
  type EditorDiagnostic,
  type EditorEdit,
  type EditorEntry,
  type EditorFileChange,
  type EditorFix,
  type EditorPackage,
  type EditorSpan,
  type TypeScript,
} from '@leyyo/core/editor';

// The editor entry of @leyyo/common-i18n, loaded by @leyyo/cli-ts inside tsserver through
// "leyyo": { "editor" } of the package.json. It loads neither this package nor @leyyo/core (only
// the readers of @leyyo/core/editor): no texts are read through the runtime, only the files.

/** The file of the English texts of a package, relative to its folder (`txt.1.1`). */
export const EDITOR_TEXT_FILE = 'src/assets/i18n/en.json';

/** The rule of the diagnostic: an error class without its English text. */
const RULE_ERROR_TEXT = 'leyyo.i18n.error-text';

/** `LEYYO_DIAGNOSTIC_CODE` of `@leyyo/cli-ts` (a value import would load it). */
const LEYYO_DIAGNOSTIC_CODE = 97000;

/** The package of the texts and of the error classes. */
const I18N_PACKAGE = '@leyyo/common-i18n';
const CORE_PACKAGE = '@leyyo/core';

/** The error classes of `@leyyo/core` whose subclasses have no texts (`txt.1.5`). */
const DEVELOPER_ERRORS = new Set(['DeveloperError', 'LateSetupError']);

/** The texts of one file: root → key (`property.title` for nested objects) → text. */
type TextRoots = ReadonlyMap<string, ReadonlyMap<string, string>>;

/** An error class of the file that should have a text. */
interface ErrorClass {
  readonly name: ts.Identifier;
  /** The root of its text, `velo.orders.error`. */
  readonly root: string;
  /** The key of its text, the last segment of its FQN. */
  readonly key: string;
  /** The text a fix writes: the message of `@ErrorDef`, else the words of the class name. */
  readonly text: string;
}

/**
 * The text features of `@leyyo/common-i18n`:
 * - completions in `texts.find('<root>', '<key>')` and `texts.entries('<root>')` (`texts` of
 *   `@leyyo/common-i18n`): the roots, then the keys of a root, of the `en.json` of the package and
 *   of its dependencies (`dist/assets/i18n/en.json`);
 * - `leyyo.i18n.error-text`: an exported error class (a subclass of `BaseError` of `@leyyo/core`,
 *   not a developer error) with an FQN whose text is missing from `src/assets/i18n/en.json` under
 *   `<package FQN>.error` (`txt.1.2`, `txt.1.5`), with the fix that inserts it, keeping the file's
 *   indentation and the order of sorted keys.
 *
 * A text key that is not in the files is not warned about: a text server may bring it
 * (`txt.1.8`).
 */
class I18nEditorImpl implements EditorEntry {
  readonly name = I18N_PACKAGE;
  /** The package name of a folder, by folder (`@leyyo/core` for its `src/errors`). */
  private readonly _owners = new Map<string, string | undefined>();

  completions(context: EditorContext, position: number): readonly EditorCompletion[] {
    const { ts, sourceFile, pkg } = context;
    const literal = editorSyntax.stringAt(ts, sourceFile, position);
    const call = literal === undefined ? undefined : this._lookupOf(ts, sourceFile, literal);
    if (literal === undefined || call === undefined || pkg === undefined) {
      return [];
    }
    const replacement = editorSyntax.contentOf(literal, sourceFile);
    const texts = this._texts(pkg);
    if (call.argument === 0) {
      return [...texts.keys()].sort().map((name) => ({
        name,
        detail: `${String(texts.get(name)?.size ?? 0)} texts`,
        replacement,
      }));
    }
    const root = editorSyntax.stringOf(ts, call.call.arguments[0]);
    const keys = root === undefined ? undefined : texts.get(root);
    return [...(keys ?? new Map<string, string>())]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, text]) => ({ name, detail: text, replacement }));
  }

  diagnostics(context: EditorContext): readonly EditorDiagnostic[] {
    const { sourceFile, pkg } = context;
    if (pkg === undefined || !sourceFile.text.includes('Error')) {
      return [];
    }
    const own = this._own(pkg);
    return this._errors(context)
      .filter((e) => own.get(e.root)?.get(e.key) === undefined)
      .map((e) => ({
        start: e.name.getStart(sourceFile),
        length: e.name.getWidth(sourceFile),
        rule: RULE_ERROR_TEXT,
        severity: 'warning' as const,
        message: `${e.name.text} has no text in ${EDITOR_TEXT_FILE} under "${e.root}"`,
      }));
  }

  fixes(context: EditorContext, span: EditorSpan, codes: readonly number[]): readonly EditorFix[] {
    const { ts, sourceFile, pkg } = context;
    if (pkg === undefined || !codes.includes(LEYYO_DIAGNOSTIC_CODE)) {
      return [];
    }
    const own = this._own(pkg);
    return this._errors(context)
      .filter(
        (e) =>
          own.get(e.root)?.get(e.key) === undefined &&
          editorSyntax.overlaps(
            { start: e.name.getStart(sourceFile), length: e.name.getWidth(sourceFile) },
            span,
          ),
      )
      .flatMap((e) => {
        const change = this._insert(ts, path.join(pkg.dir, EDITOR_TEXT_FILE), e);
        return change === undefined
          ? []
          : [
              {
                name: 'leyyo-i18n-error-text',
                description: `Add the text of ${e.name.text} to ${EDITOR_TEXT_FILE}`,
                changes: [change],
              },
            ];
      });
  }

  /** The `texts.find` / `texts.entries` call whose root (0) or key (1) is `literal`. */
  private _lookupOf(
    ts: TypeScript,
    sourceFile: ts.SourceFile,
    literal: ts.StringLiteralLike,
  ): { call: ts.CallExpression; argument: number } | undefined {
    const call = literal.parent;
    if (
      !ts.isCallExpression(call) ||
      !ts.isPropertyAccessExpression(call.expression) ||
      !ts.isIdentifier(call.expression.expression)
    ) {
      return undefined;
    }
    const method = call.expression.name.text;
    const argument = call.arguments.indexOf(literal);
    const isLookup =
      (method === 'find' && (argument === 0 || argument === 1)) ||
      (method === 'entries' && argument === 0);
    return isLookup && this._isTexts(ts, sourceFile, call.expression.expression.text)
      ? { call, argument }
      : undefined;
  }

  /** Whether `local` is `texts` imported from `@leyyo/common-i18n` (with any local name). */
  private _isTexts(ts: TypeScript, sourceFile: ts.SourceFile, local: string): boolean {
    return sourceFile.statements.some(
      (s) =>
        ts.isImportDeclaration(s) &&
        ts.isStringLiteral(s.moduleSpecifier) &&
        s.moduleSpecifier.text === I18N_PACKAGE &&
        s.importClause?.namedBindings !== undefined &&
        ts.isNamedImports(s.importClause.namedBindings) &&
        s.importClause.namedBindings.elements.some(
          (e) =>
            e.name.text === local && (e.propertyName?.getText(sourceFile) ?? local) === 'texts',
        ),
    );
  }

  /** The error classes of the file that should have a text. */
  private _errors(context: EditorContext): ErrorClass[] {
    const { ts, sourceFile, pkg } = context;
    const found: ErrorClass[] = [];
    for (const s of sourceFile.statements) {
      if (
        !ts.isClassDeclaration(s) ||
        s.name === undefined ||
        !(ts.getCombinedModifierFlags(s) & ts.ModifierFlags.Export) ||
        (ts.getCombinedModifierFlags(s) & ts.ModifierFlags.Abstract) !== 0
      ) {
        continue;
      }
      // `@ErrorDef(FQN, { message })`, or the older `@ErrorDef({ fqn, message })`.
      const def = editorSyntax.decorator(ts, s, 'ErrorDef');
      const [first, second] = def?.arguments ?? [];
      const isOld = first !== undefined && ts.isObjectLiteralExpression(first);
      const options = isOld ? first : second;
      const given = isOld ? editorSyntax.property(ts, first, 'fqn') : first;
      const fqn =
        editorSyntax.fqnOf(ts, given, pkg?.fqnPrefix, s.name.text) ??
        editorSyntax.fqnOf(
          ts,
          editorSyntax.decorator(ts, s, 'Fqn')?.arguments[0],
          pkg?.fqnPrefix,
          s.name.text,
        );
      const dot = fqn?.lastIndexOf('.') ?? -1;
      if (fqn === undefined || dot <= 0 || this._kindOf(context, s) !== 'error') {
        continue;
      }
      found.push({
        name: s.name,
        root: `${fqn.slice(0, dot)}.error`,
        key: fqn.slice(dot + 1),
        text:
          editorSyntax.stringOf(ts, editorSyntax.property(ts, options, 'message')) ??
          this._defMessage(ts, s) ??
          this._words(s.name.text),
      });
    }
    return found;
  }

  /**
   * Whether a class is an error of `@leyyo/core` (its chain of base classes reaches `BaseError`
   * of the core) and not a developer error, by the type checker of the program.
   */
  private _kindOf(
    context: EditorContext,
    cls: ts.ClassDeclaration,
  ): 'error' | 'developer' | undefined {
    const { ts, program } = context;
    const checker = program.getTypeChecker();
    let current: ts.ClassLikeDeclaration | undefined = cls;
    for (let depth = 0; current !== undefined && depth < 32; depth++) {
      const base = current.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)
        ?.types[0]?.expression;
      if (base === undefined) {
        return undefined;
      }
      let symbol = checker.getSymbolAtLocation(base);
      if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) {
        symbol = checker.getAliasedSymbol(symbol);
      }
      const declaration = symbol?.declarations?.find((d) => ts.isClassLike(d));
      current = declaration !== undefined && ts.isClassLike(declaration) ? declaration : undefined;
      const name = current?.name?.text;
      if (current !== undefined && name !== undefined && this._isCore(current.getSourceFile())) {
        if (DEVELOPER_ERRORS.has(name)) {
          return 'developer';
        }
        if (name === 'BaseError') {
          return 'error';
        }
      }
    }
    return undefined;
  }

  /** Whether a file belongs to `@leyyo/core` (its source or its `dist`). */
  private _isCore(file: ts.SourceFile): boolean {
    for (let dir = path.dirname(file.fileName); ; dir = path.dirname(dir)) {
      let owner = this._owners.get(dir);
      if (!this._owners.has(dir)) {
        const json = editorFiles.json(path.join(dir, 'package.json')) as
          { name?: unknown } | undefined;
        owner = typeof json?.name === 'string' ? json.name : undefined;
        this._owners.set(dir, owner);
      }
      if (owner !== undefined) {
        return owner === CORE_PACKAGE;
      }
      if (path.dirname(dir) === dir) {
        return false;
      }
    }
  }

  /** `static override readonly defMessage = '…'` of an error class. */
  private _defMessage(ts: TypeScript, cls: ts.ClassDeclaration): string | undefined {
    for (const m of cls.members) {
      if (ts.isPropertyDeclaration(m) && m.name.getText() === 'defMessage') {
        return editorSyntax.stringOf(ts, m.initializer);
      }
    }
    return undefined;
  }

  /** The words of a class name as a sentence: `OutOfStockError` → `Out of stock`. */
  private _words(name: string): string {
    const words = name
      .replace(/Error$/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
      .split(' ')
      .filter((w) => w !== '');
    return words.map((w, i) => (i === 0 || /^[A-Z0-9]+$/.test(w) ? w : w.toLowerCase())).join(' ');
  }

  /** The texts of the package's own `en.json`. */
  private _own(pkg: EditorPackage): TextRoots {
    return this._rootsOf(editorFiles.json(path.join(pkg.dir, EDITOR_TEXT_FILE)));
  }

  /** The texts of the package and of its dependencies, the package's own winning. */
  private _texts(pkg: EditorPackage): TextRoots {
    const merged = new Map<string, Map<string, string>>();
    const files = [
      ...editorFiles
        .dependencies(pkg.dir, pkg.json)
        .flatMap((d) => [
          path.join(d, 'dist', 'assets', 'i18n', 'en.json'),
          path.join(d, EDITOR_TEXT_FILE),
        ]),
      path.join(pkg.dir, EDITOR_TEXT_FILE),
    ];
    for (const file of files) {
      for (const [root, keys] of this._rootsOf(editorFiles.json(file))) {
        const target = merged.get(root) ?? new Map<string, string>();
        keys.forEach((text, key) => target.set(key, text));
        merged.set(root, target);
      }
    }
    return merged;
  }

  /** The roots of a parsed text file; nested objects give dotted keys (`property.title`). */
  private _rootsOf(json: unknown): TextRoots {
    const roots = new Map<string, Map<string, string>>();
    const isObject = (v: unknown): v is Record<string, unknown> =>
      typeof v === 'object' && v !== null && !Array.isArray(v);
    if (!isObject(json)) {
      return roots;
    }
    const add = (
      keys: Map<string, string>,
      prefix: string,
      value: Record<string, unknown>,
    ): void => {
      for (const [name, text] of Object.entries(value)) {
        if (typeof text === 'string') {
          keys.set(`${prefix}${name}`, text);
        } else if (isObject(text)) {
          add(keys, `${prefix}${name}.`, text);
        }
      }
    };
    for (const [root, value] of Object.entries(json)) {
      if (isObject(value)) {
        const keys = new Map<string, string>();
        add(keys, '', value);
        roots.set(root, keys);
      }
    }
    return roots;
  }

  /**
   * The change that inserts the text of an error into the text file: a new file, a new root
   * after the last one, or a key in its root (before the first greater key when the keys are
   * sorted, else at the end), indented like the file.
   */
  private _insert(ts: TypeScript, file: string, error: ErrorClass): EditorFileChange | undefined {
    const entry = `${JSON.stringify(error.key)}: ${JSON.stringify(error.text)}`;
    const text = editorFiles.text(file);
    if (text === undefined) {
      const content = `{\n  ${JSON.stringify(error.root)}: {\n    ${entry}\n  }\n}\n`;
      return { file, isNew: true, edits: [{ start: 0, length: 0, newText: content }] };
    }
    const json = ts.parseJsonText(file, text);
    const top = json.statements[0]?.expression;
    if (top === undefined || !ts.isObjectLiteralExpression(top)) {
      return undefined;
    }
    const indentOf = (node: ts.Node): string => {
      const start = node.getStart(json);
      const line = text.lastIndexOf('\n', start - 1) + 1;
      const indent = text.slice(line, start);
      return /^[ \t]*$/.test(indent) ? indent : '';
    };
    const first = top.properties[0];
    const unit = first === undefined ? '  ' : indentOf(first) || '  ';
    const rootProperty = top.properties.find(
      (p) => ts.isPropertyAssignment(p) && ts.isStringLiteral(p.name) && p.name.text === error.root,
    );
    let edit: EditorEdit;
    if (rootProperty === undefined || !ts.isPropertyAssignment(rootProperty)) {
      const block = `${JSON.stringify(error.root)}: {\n${unit}${unit}${entry}\n${unit}}`;
      edit = this._append(top, `${unit}${block}`, `\n`, json);
    } else if (!ts.isObjectLiteralExpression(rootProperty.initializer)) {
      return undefined;
    } else {
      const object = rootProperty.initializer;
      const keys = object.properties;
      const inner = keys[0] === undefined ? `${indentOf(rootProperty)}${unit}` : indentOf(keys[0]);
      const names = keys.map((p) =>
        p.name !== undefined && ts.isStringLiteral(p.name) ? p.name.text : '',
      );
      const isSorted = names.every((n, i) => i === 0 || (names[i - 1] ?? '') <= n);
      const before = isSorted ? keys.find((_, i) => (names[i] ?? '') > error.key) : undefined;
      edit =
        before === undefined
          ? this._append(object, `${inner}${entry}`, `\n${indentOf(rootProperty)}`, json)
          : { start: before.getStart(json), length: 0, newText: `${entry},\n${inner}` };
    }
    return { file, edits: [edit] };
  }

  /** The edit that adds `line` (with its indentation) as the last member of an object. */
  private _append(
    object: ts.ObjectLiteralExpression,
    line: string,
    closing: string,
    json: ts.JsonSourceFile,
  ): EditorEdit {
    const last = object.properties[object.properties.length - 1];
    if (last === undefined) {
      // `{}`: the whole object is written again.
      return {
        start: object.getStart(json),
        length: object.getWidth(json),
        newText: `{\n${line}${closing}}`,
      };
    }
    return { start: last.getEnd(), length: 0, newText: `,\n${line}` };
  }
}

/** The text features of `@leyyo/common-i18n` for `@leyyo/cli-ts`. */
export const editor: EditorEntry = new I18nEditorImpl();

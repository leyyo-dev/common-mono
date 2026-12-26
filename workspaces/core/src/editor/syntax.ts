import type ts from 'typescript';
import type { EditorSpan, TypeScript } from './protocol.ts';

/**
 * Small readers of the language service's AST shared by the editor entries of `@leyyo/core` and
 * the area packages. They take the `typescript` of the running tsserver (`context.ts`), never an
 * imported one.
 */
export interface EditorSyntax {
  /**
   * Whether an import clause is `import type`: `phaseModifier` since TypeScript 6, `isTypeOnly`
   * before; the editor runs on the project's TypeScript, which may be either.
   */
  isTypeOnly(ts: TypeScript, clause: ts.ImportClause | undefined): boolean;
  /** The string literal the cursor is inside (between its quotes); `undefined` elsewhere. */
  stringAt(
    ts: TypeScript,
    sourceFile: ts.SourceFile,
    position: number,
  ): ts.StringLiteralLike | undefined;
  /** The span of the content of a string literal, without its quotes. */
  contentOf(literal: ts.StringLiteralLike, sourceFile: ts.SourceFile): EditorSpan;
  /** The call of the decorator `name` on `node` (`@Config(...)`); `undefined` without. */
  decorator(ts: TypeScript, node: ts.Node, name: string): ts.CallExpression | undefined;
  /** The name a call is made by: `defineAslRules` of `defineAslRules(...)` and `x.defineAslRules(...)`. */
  calleeName(ts: TypeScript, call: ts.CallExpression): string | undefined;
  /** The property `name` of an object literal; `undefined` when it is missing or not a literal. */
  property(ts: TypeScript, node: ts.Node | undefined, name: string): ts.Expression | undefined;
  /** The text of a string literal (or a template without expressions); `undefined` otherwise. */
  stringOf(ts: TypeScript, node: ts.Node | undefined): string | undefined;
  /**
   * The FQN an expression gives, as `leyyo g` writes them: a string, `FQN.of('Name')` with the
   * package's `prefix`, `FQN` alone (`@Fqn(FQN)`) with `prefix` and `className`.
   */
  fqnOf(
    ts: TypeScript,
    node: ts.Node | undefined,
    prefix: string | undefined,
    className?: string,
  ): string | undefined;
  /** Whether two spans touch or overlap (a fix is asked at the cursor, a zero-length span). */
  overlaps(a: EditorSpan, b: EditorSpan): boolean;
  /**
   * The named imports of a file by their local name, with the module and the exported name:
   * `import { Post as P } from '@leyyo/common-http'` is `P` → `{ module: '@leyyo/common-http',
   * name: 'Post' }`. Type-only imports are left out.
   */
  importsOf(ts: TypeScript, sourceFile: ts.SourceFile): ReadonlyMap<string, ImportedName>;
  /**
   * The name of a class or a member of it, for messages: `Order` for a class, `Order.total` for a
   * member, `(anonymous)` for a class without a name.
   */
  memberOf(ts: TypeScript, sourceFile: ts.SourceFile, node: ts.Node): string;
}

/** A name a file imports: its module and the name the module exports it by. */
export interface ImportedName {
  readonly module: string;
  readonly name: string;
}

class EditorSyntaxImpl implements EditorSyntax {
  stringAt(
    ts: TypeScript,
    sourceFile: ts.SourceFile,
    position: number,
  ): ts.StringLiteralLike | undefined {
    let found: ts.StringLiteralLike | undefined;
    const visit = (node: ts.Node): void => {
      if (found !== undefined || position < node.getFullStart() || position > node.getEnd()) {
        return;
      }
      if (
        ts.isStringLiteralLike(node) &&
        position > node.getStart(sourceFile) &&
        position < node.getEnd()
      ) {
        found = node;
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return found;
  }

  contentOf(literal: ts.StringLiteralLike, sourceFile: ts.SourceFile): EditorSpan {
    return { start: literal.getStart(sourceFile) + 1, length: literal.text.length };
  }

  decorator(ts: TypeScript, node: ts.Node, name: string): ts.CallExpression | undefined {
    const decorators = ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
    for (const d of decorators) {
      if (ts.isCallExpression(d.expression) && this.calleeName(ts, d.expression) === name) {
        return d.expression;
      }
    }
    return undefined;
  }

  calleeName(ts: TypeScript, call: ts.CallExpression): string | undefined {
    const callee = call.expression;
    if (ts.isIdentifier(callee)) {
      return callee.text;
    }
    return ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
  }

  property(ts: TypeScript, node: ts.Node | undefined, name: string): ts.Expression | undefined {
    if (node === undefined || !ts.isObjectLiteralExpression(node)) {
      return undefined;
    }
    for (const p of node.properties) {
      if (
        ts.isPropertyAssignment(p) &&
        (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) &&
        p.name.text === name
      ) {
        return p.initializer;
      }
    }
    return undefined;
  }

  stringOf(ts: TypeScript, node: ts.Node | undefined): string | undefined {
    return node !== undefined && ts.isStringLiteralLike(node) ? node.text : undefined;
  }

  fqnOf(
    ts: TypeScript,
    node: ts.Node | undefined,
    prefix: string | undefined,
    className?: string,
  ): string | undefined {
    if (node === undefined) {
      return undefined;
    }
    const text = this.stringOf(ts, node);
    if (text !== undefined) {
      return text;
    }
    if (prefix === undefined) {
      return undefined;
    }
    if (ts.isIdentifier(node) && node.text === 'FQN') {
      return className === undefined ? undefined : `${prefix}.${className}`;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'FQN' &&
      node.expression.name.text === 'of'
    ) {
      const name = this.stringOf(ts, node.arguments[0]);
      return name === undefined ? undefined : `${prefix}.${name}`;
    }
    return undefined;
  }

  overlaps(a: EditorSpan, b: EditorSpan): boolean {
    return a.start <= b.start + b.length && b.start <= a.start + a.length;
  }

  importsOf(ts: TypeScript, sourceFile: ts.SourceFile): ReadonlyMap<string, ImportedName> {
    const cached = this._imports.get(sourceFile);
    if (cached !== undefined) {
      return cached;
    }
    const found = new Map<string, ImportedName>();
    for (const statement of sourceFile.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        this.isTypeOnly(ts, statement.importClause)
      ) {
        continue;
      }
      const module = statement.moduleSpecifier.text;
      const bindings = statement.importClause?.namedBindings;
      if (bindings === undefined || !ts.isNamedImports(bindings)) {
        continue;
      }
      for (const element of bindings.elements) {
        if (!element.isTypeOnly) {
          found.set(element.name.text, {
            module,
            name: (element.propertyName ?? element.name).text,
          });
        }
      }
    }
    this._imports.set(sourceFile, found);
    return found;
  }

  memberOf(ts: TypeScript, sourceFile: ts.SourceFile, node: ts.Node): string {
    const classOf = (n: ts.Node): string =>
      (ts.isClassDeclaration(n) || ts.isClassExpression(n)) && n.name !== undefined
        ? n.name.text
        : '(anonymous)';
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      return classOf(node);
    }
    const name = (node as { readonly name?: ts.Node }).name;
    const member = name === undefined ? '(anonymous)' : name.getText(sourceFile);
    return `${classOf(node.parent)}.${member}`;
  }

  isTypeOnly(ts: TypeScript, clause: ts.ImportClause | undefined): boolean {
    const read = clause as
      { readonly phaseModifier?: ts.SyntaxKind; readonly isTypeOnly?: boolean } | undefined;
    return read?.phaseModifier === ts.SyntaxKind.TypeKeyword || read?.isTypeOnly === true;
  }

  /** The imports of each file version. */
  private readonly _imports = new WeakMap<ts.SourceFile, ReadonlyMap<string, ImportedName>>();
}

/** The AST readers of the editor entries. */
export const editorSyntax: EditorSyntax = new EditorSyntaxImpl();

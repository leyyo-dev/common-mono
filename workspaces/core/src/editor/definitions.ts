import type ts from 'typescript';
import type { EditorContext, TypeScript } from './protocol.ts';
import { editorSyntax } from './syntax.ts';

/** What the files of a package define, as far as the editor entries of `@leyyo/core` need it. */
export interface Definitions {
  /**
   * The FQNs of the types it defines: enums, literals, validators, formats, types, DTOs, the
   * classes of `@Fqn`, `@Entity` and `setFqn`.
   */
  readonly types: readonly string[];
  /** The prefixes of its config sections (`@Config(fqn, { prefix })`, `forkConfig`). */
  readonly prefixes: readonly string[];
}

/** The definers whose first argument is a value and second the FQN. */
const VALUE_DEFINERS = new Set(['defineEnum', 'defineLiteral']);
/** The definers whose spec holds the FQN as `fqn` (or `name`, for `defineType`). */
const SPEC_DEFINERS = new Set(['defineValidator', 'defineFormat', 'defineType', 'definePipe']);

/**
 * The definitions of the source files of a package, read from the program the editor holds
 * (saved or not), each file once per version.
 */
export interface EditorDefinitions {
  /** The definitions of every source file of the package of `context` (no tests). */
  of(context: EditorContext): Definitions;
  /** The definitions of one file, its FQNs made with `prefix`. */
  ofFile(ts: TypeScript, sourceFile: ts.SourceFile, prefix: string | undefined): Definitions;
  /** The source files of the package of `context`: under its `src/`, no tests, no `.d.ts`. */
  files(context: EditorContext): readonly ts.SourceFile[];
}

class EditorDefinitionsImpl implements EditorDefinitions {
  private readonly _cache = new WeakMap<ts.SourceFile, { prefix: string; found: Definitions }>();

  of(context: EditorContext): Definitions {
    const types: string[] = [];
    const prefixes: string[] = [];
    for (const file of this.files(context)) {
      const found = this.ofFile(context.ts, file, context.pkg?.fqnPrefix);
      types.push(...found.types);
      prefixes.push(...found.prefixes);
    }
    return { types, prefixes };
  }

  files(context: EditorContext): readonly ts.SourceFile[] {
    const dir = context.pkg?.dir;
    if (dir === undefined) {
      return [];
    }
    return context.program
      .getSourceFiles()
      .filter(
        (f) =>
          f.fileName.startsWith(`${dir}/src/`) &&
          !/\.(test|spec)\.[cm]?tsx?$/.test(f.fileName) &&
          !f.isDeclarationFile,
      );
  }

  ofFile(ts: TypeScript, sourceFile: ts.SourceFile, prefix: string | undefined): Definitions {
    const cached = this._cache.get(sourceFile);
    if (cached?.prefix === (prefix ?? '')) {
      return cached.found;
    }
    const types: string[] = [];
    const prefixes: string[] = [];
    const add = (list: string[], value: string | undefined): void => {
      if (value !== undefined) {
        list.push(value);
      }
    };
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const name = editorSyntax.calleeName(ts, node);
        if (name !== undefined && VALUE_DEFINERS.has(name)) {
          add(types, editorSyntax.fqnOf(ts, node.arguments[1], prefix));
        } else if (name !== undefined && SPEC_DEFINERS.has(name)) {
          const spec = node.arguments[0];
          add(
            types,
            editorSyntax.fqnOf(
              ts,
              editorSyntax.property(ts, spec, 'fqn') ?? editorSyntax.property(ts, spec, 'name'),
              prefix,
            ),
          );
        } else if (name === 'setFqn') {
          // `setFqn(OrderView, 'velo.orders.OrderView')`: a class named in code (cli-710).
          add(types, editorSyntax.fqnOf(ts, node.arguments[1], prefix));
        } else if (name === 'forkConfig') {
          add(
            prefixes,
            editorSyntax.stringOf(ts, editorSyntax.property(ts, node.arguments[2], 'prefix')),
          );
        }
      } else if (ts.isClassDeclaration(node) && node.name !== undefined) {
        const config = editorSyntax.decorator(ts, node, 'Config');
        // `@Entity('velo.orders.Order')` of `@leyyo/entity` names the class like `@Fqn` (cli-710).
        const fqn =
          editorSyntax.decorator(ts, node, 'Fqn') ?? editorSyntax.decorator(ts, node, 'Entity');
        if (config !== undefined) {
          add(
            prefixes,
            editorSyntax.stringOf(ts, editorSyntax.property(ts, config.arguments[1], 'prefix')),
          );
        } else if (fqn !== undefined) {
          add(types, editorSyntax.fqnOf(ts, fqn.arguments[0], prefix, node.name.text));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    const found = { types, prefixes };
    this._cache.set(sourceFile, { prefix: prefix ?? '', found });
    return found;
  }
}

/** The definitions of the source files of a package. */
export const editorDefinitions: EditorDefinitions = new EditorDefinitionsImpl();

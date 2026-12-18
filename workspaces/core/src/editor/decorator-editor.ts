import type ts from 'typescript';
import type { EditorContext, EditorDiagnostic, EditorEntry, TypeScript } from './protocol.ts';
import { editorManifests } from './manifests.ts';
import { editorSyntax } from './syntax.ts';

/** The rule of the diagnostic: a decorator on a target its definition does not take. */
const RULE_TARGET = 'leyyo.decorator.target';

/** The names of the targets, as a sentence says them. */
const TARGET_TEXTS: Readonly<Record<string, string>> = {
  class: 'a class',
  method: 'a method',
  getter: 'a getter',
  setter: 'a setter',
  field: 'a field',
  accessor: 'an accessor',
};

/**
 * The targets of the decorators of the installed packages (cli-710): a decorator imported from a
 * package whose manifest (`dist/leyyo.manifest.json`, written by `leyyo-build manifest`) names
 * its targets is underlined on any other (`@Post()` on a field, `@Field()` on a method):
 * `leyyo.decorator.target`. The registry refuses it only when the class is defined, at run time;
 * the decorators of Leyyo are typed for every target, so TypeScript does not.
 *
 * Only the named imports of a package are checked (not a relative import: the package's own
 * decorators have no manifest until it is built), and only decorators the manifest lists with
 * targets; anything else is left alone.
 */
class DecoratorEditorImpl implements EditorEntry {
  readonly name = '@leyyo/core (decorators)';

  diagnostics(context: EditorContext): readonly EditorDiagnostic[] {
    const { ts, sourceFile, pkg } = context;
    if (pkg === undefined) {
      return [];
    }
    const imports = editorSyntax.importsOf(ts, sourceFile);
    if (imports.size === 0) {
      return [];
    }
    /** The targets of a decorator by `module` and exported name, read once per module. */
    const targetsBy = new Map<string, ReadonlyMap<string, readonly string[]>>();
    const targetsOf = (module: string, name: string): readonly string[] | undefined => {
      let byName = targetsBy.get(module);
      if (byName === undefined) {
        byName = new Map(
          editorManifests
            .ofPackage(pkg.dir, module)
            .filter((e) => e.kind === 'decorator' && Array.isArray(e.targets))
            .map((e) => [e.name, e.targets ?? []] as const),
        );
        targetsBy.set(module, byName);
      }
      return byName.get(name);
    };
    const found: EditorDiagnostic[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.canHaveDecorators(node)) {
        const target = this._targetOf(ts, node);
        for (const d of target === undefined ? [] : (ts.getDecorators(node) ?? [])) {
          const callee = ts.isCallExpression(d.expression) ? d.expression.expression : d.expression;
          const imported = ts.isIdentifier(callee) ? imports.get(callee.text) : undefined;
          if (imported === undefined || imported.module.startsWith('.')) {
            continue;
          }
          const targets = targetsOf(imported.module, imported.name);
          if (targets === undefined || target === undefined || targets.includes(target)) {
            continue;
          }
          const takes = targets.map((t) => TARGET_TEXTS[t] ?? t).join(' or ');
          found.push({
            start: d.getStart(sourceFile),
            length: d.getEnd() - d.getStart(sourceFile),
            rule: RULE_TARGET,
            severity: 'error',
            message: `@${imported.name} of ${imported.module} goes on ${takes}, not on ${TARGET_TEXTS[target] ?? target} (${editorSyntax.memberOf(ts, sourceFile, node)})`,
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return found;
  }

  /**
   * The TC39 target of a decorated node (`DecoratorContext['kind']`); `undefined` for a node no
   * decorator of a class can stand on (a parameter).
   */
  private _targetOf(ts: TypeScript, node: ts.Node): string | undefined {
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      return 'class';
    }
    if (ts.isMethodDeclaration(node)) {
      return 'method';
    }
    if (ts.isGetAccessorDeclaration(node)) {
      return 'getter';
    }
    if (ts.isSetAccessorDeclaration(node)) {
      return 'setter';
    }
    if (ts.isPropertyDeclaration(node)) {
      const isAccessor = (ts.getModifiers(node) ?? []).some(
        (m) => m.kind === ts.SyntaxKind.AccessorKeyword,
      );
      return isAccessor ? 'accessor' : 'field';
    }
    return undefined;
  }
}

/** The targets of the decorators of the installed packages. */
export const decoratorEditor: EditorEntry = new DecoratorEditorImpl();

import type {
  EditorCompletion,
  EditorContext,
  EditorDiagnostic,
  EditorEntry,
  EditorFix,
  EditorSpan,
} from './protocol.ts';
import { aslEditor } from './asl-editor.ts';
import { decoratorEditor } from './decorator-editor.ts';
import { envEditor } from './env-editor.ts';

// The editor entry of @leyyo/core, loaded by @leyyo/cli-ts inside tsserver through
// "leyyo": { "editor" } of the package.json. It never imports the core itself (no registry, no
// polyfill, no config sources): only node:fs, node:path and the readers in this folder.

/** The entries of `@leyyo/core`, asked one after the other. */
const PARTS: readonly EditorEntry[] = [aslEditor, decoratorEditor, envEditor];

/**
 * The editor features of `@leyyo/core` for `@leyyo/cli-ts`: the type names of the
 * `defineAslRules` schemas (`leyyo.ctx.type`) and of `@Field`, `@Input`, `@Output` and `@InputFor`
 * (`leyyo.type.name`), the decorators of the installed packages on a wrong target
 * (`leyyo.decorator.target`), and the config sections of `@Config` against the env files
 * (`leyyo.env.*`).
 */
export const editor: EditorEntry = {
  name: '@leyyo/core',
  /** The completions of every part at the cursor. */
  completions: (context: EditorContext, position: number): readonly EditorCompletion[] =>
    PARTS.flatMap((p) => p.completions?.(context, position) ?? []),
  /** The findings of every part in the file. */
  diagnostics: (context: EditorContext): readonly EditorDiagnostic[] =>
    PARTS.flatMap((p) => p.diagnostics?.(context) ?? []),
  /** The fixes of every part for the findings at `span`. */
  fixes: (
    context: EditorContext,
    span: EditorSpan,
    codes: readonly number[],
  ): readonly EditorFix[] => PARTS.flatMap((p) => p.fixes?.(context, span, codes) ?? []),
};

export { EDITOR_BUILTIN_TYPES } from './asl-editor.ts';
export { EDITOR_ENV_FILES } from './env-editor.ts';
export { editorDefinitions, type Definitions, type EditorDefinitions } from './definitions.ts';
export { editorFiles, type EditorFiles } from './files.ts';
export { editorManifests, type EditorManifests, type ManifestEntry } from './manifests.ts';
export { editorSyntax, type EditorSyntax, type ImportedName } from './syntax.ts';

export type {
  EditorCompletion,
  EditorContext,
  EditorDiagnostic,
  EditorEdit,
  EditorEntry,
  EditorFileChange,
  EditorFix,
  EditorPackage,
  EditorSeverity,
  EditorSpan,
  TypeScript,
} from './protocol.ts';

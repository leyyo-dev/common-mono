import type ts from 'typescript';

/**
 * The `typescript` module of the language service that runs the plugin (tsserver's own, handed to
 * the plugin by `init`). An entry works on its nodes and kinds, never on a `typescript` it imports
 * itself: the numbers of `SyntaxKind` differ between versions.
 */
export type TypeScript = typeof ts;

/** The package a source file belongs to: the folder above its last `src/` with a package.json. */
export interface EditorPackage {
  /** The folder of its package.json. */
  readonly dir: string;
  /** The package name. */
  readonly name: string;
  /** The prefix of `defineNamespace('<prefix>')` in its `src/namespace.ts`; `undefined` without. */
  readonly fqnPrefix: string | undefined;
  /** Its package.json. */
  readonly json: Readonly<Record<string, unknown>>;
}

/** What an entry gets for a file: the language service's program and the file in it. */
export interface EditorContext {
  readonly ts: TypeScript;
  readonly program: ts.Program;
  readonly sourceFile: ts.SourceFile;
  /** The package of the file; `undefined` for a file outside a `src` folder of a package. */
  readonly pkg: EditorPackage | undefined;
  /** Writes a line to the log of the language service (the tsserver log). */
  log(message: string): void;
}

/** A part of a file, by its offset and length. */
export interface EditorSpan {
  readonly start: number;
  readonly length: number;
}

/** A completion: the text it inserts, in place of `replacement` when given. */
export interface EditorCompletion {
  readonly name: string;
  /** A short description shown next to it (`the class name`). */
  readonly detail?: string;
  /** The text it replaces (the content of a string typed so far); the word at the cursor without. */
  readonly replacement?: EditorSpan;
}

/** How a diagnostic is shown. */
export type EditorSeverity = 'error' | 'warning' | 'suggestion';

/**
 * A finding in a file. Every diagnostic of the plugin and of the areas has the code
 * `LEYYO_DIAGNOSTIC_CODE` and the source `leyyo`; `rule` tells them apart.
 */
export interface EditorDiagnostic extends EditorSpan {
  /** The id of the check, dotted: `leyyo.fqn.name`, `<area>.<check>`. */
  readonly rule: string;
  readonly message: string;
  readonly severity: EditorSeverity;
}

/** A text change: `length` characters at `start` replaced by `newText`. */
export interface EditorEdit extends EditorSpan {
  readonly newText: string;
}

/** The changes of a fix in one file; `isNew` creates the file with the one edit at 0. */
export interface EditorFileChange {
  /** The absolute path of the file. */
  readonly file: string;
  readonly isNew?: boolean;
  readonly edits: readonly EditorEdit[];
}

/** A quick fix: what the editor shows and the changes it applies when chosen. */
export interface EditorFix {
  /** The id of the fix, kebab-case: `leyyo-add-fqn`. */
  readonly name: string;
  /** The text of the quick fix in the editor. */
  readonly description: string;
  readonly changes: readonly EditorFileChange[];
}

/**
 * The editor features of an area: completions, diagnostics and quick fixes. A package brings one
 * by naming its module in package.json, next to `"leyyo": { "cli" }`:
 * `"leyyo": { "editor": { "entry": "./dist/editor.js" } }`; the module exports it as `editor` (or
 * as its default export). `@leyyo/cli-ts` loads it with `require` from the project's
 * `node_modules`, so it runs on the project's versions; the CLI never depends on the area.
 *
 * Every method is optional and synchronous (the language service asks synchronously), works on
 * the file of `context` and its program only, and answers what it finds; it never writes files. A
 * method that throws is logged and left out; the editor goes on.
 */
export interface EditorEntry {
  /** The name of the entry in the log: its package (`@leyyo/i18n`). */
  readonly name: string;
  /** The completions at `position`, shown before those of TypeScript. */
  completions?(context: EditorContext, position: number): readonly EditorCompletion[];
  /** The findings of the file. */
  diagnostics?(context: EditorContext): readonly EditorDiagnostic[];
  /**
   * The quick fixes for the diagnostics at `span`, whose codes are `codes`: the entry finds its
   * own findings there again (`LEYYO_DIAGNOSTIC_CODE`) or fixes an error of TypeScript (a code of
   * its own, such as 2307 for a missing module).
   */
  fixes?(context: EditorContext, span: EditorSpan, codes: readonly number[]): readonly EditorFix[];
}

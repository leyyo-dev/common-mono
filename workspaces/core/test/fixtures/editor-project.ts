import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { onTestFinished } from 'vitest';
import ts from 'typescript';
import type { EditorContext, EditorEntry, EditorFix } from '@leyyo/cli-ts';

/** A project on disk with a language service over its TypeScript files, for an editor entry. */
export interface EditorProject {
  readonly root: string;
  /** The absolute path of a file of the project. */
  file(name: string): string;
  /** The offset of `marker` in a file as written, plus `shift`. */
  at(name: string, marker: string, shift?: number): number;
  /** The context the plugin gives an entry for a file. */
  context(name: string): EditorContext;
  /** The diagnostics of `entry` in a file: `rule: message`. */
  diagnostics(entry: EditorEntry, name: string): string[];
  /** The completion names of `entry` at an offset of a file. */
  completions(entry: EditorEntry, name: string, position: number): string[];
  /** The fixes of `entry` at an offset of a file. */
  fixes(entry: EditorEntry, name: string, position: number): readonly EditorFix[];
  /** The text of a file after the edits of a fix to it. */
  applied(fix: EditorFix, name: string): string;
}

/**
 * Writes `files` (paths relative to the root) into a folder of its own, removed when the test
 * ends, and opens a language service over its `src/**.ts` files. The package is the root
 * (`package.json` among the files), its FQN prefix the one given.
 */
export function editorProject(
  files: Readonly<Record<string, string>>,
  fqnPrefix: string | undefined = 'velo.orders',
): EditorProject {
  const root = mkdtempSync(join(tmpdir(), 'leyyo-editor-'));
  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  const names = Object.keys(files)
    .filter((f) => f.startsWith('src/') && f.endsWith('.ts'))
    .map((f) => join(root, f));
  const read = (f: string): string | undefined => {
    try {
      return readFileSync(f, 'utf8');
    } catch {
      return undefined;
    }
  };
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => names,
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => {
      const text = read(f);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => root,
    getCompilationSettings: () => ({
      module: ts.ModuleKind.NodeNext,
      target: ts.ScriptTarget.ES2022,
      allowImportingTsExtensions: true,
      noEmit: true,
      types: [],
    }),
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (f) => read(f) !== undefined,
    readFile: read,
  };
  const ls = ts.createLanguageService(host);
  const json = JSON.parse(files['package.json'] ?? '{}') as Record<string, unknown>;
  const project: EditorProject = {
    root,
    file: (name) => join(root, name),
    at: (name, marker, shift = 0) => (files[name] ?? '').indexOf(marker) + shift,
    context: (name) => {
      const program = ls.getProgram();
      const sourceFile = program?.getSourceFile(join(root, name));
      if (program === undefined || sourceFile === undefined) {
        throw new TypeError(`${name} is not in the program`);
      }
      return {
        ts,
        program,
        sourceFile,
        pkg: {
          dir: root,
          name: typeof json['name'] === 'string' ? json['name'] : 'velo-orders',
          fqnPrefix,
          json,
        },
        log: () => undefined,
      };
    },
    diagnostics: (entry, name) =>
      (entry.diagnostics?.(project.context(name)) ?? []).map((d) => `${d.rule}: ${d.message}`),
    completions: (entry, name, position) =>
      (entry.completions?.(project.context(name), position) ?? []).map((c) => c.name),
    fixes: (entry, name, position) =>
      entry.fixes?.(project.context(name), { start: position, length: 0 }, [97000]) ?? [],
    applied: (fix, name) => {
      const file = join(root, name);
      const edits = fix.changes.filter((c) => c.file === file).flatMap((c) => c.edits);
      return [...edits]
        .sort((a, b) => b.start - a.start)
        .reduce(
          (text, e) => text.slice(0, e.start) + e.newText + text.slice(e.start + e.length),
          read(file) ?? '',
        );
    },
  };
  return project;
}

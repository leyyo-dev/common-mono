import path from 'node:path';
import { editorFiles } from './files.ts';

/** The parts of an entry of `leyyo.manifest.json` (written by `leyyo-build manifest`) read here. */
export interface ManifestEntry {
  readonly kind: string;
  readonly name: string;
  readonly fqn?: string;
  /** The prefix of a config section. */
  readonly prefix?: string;
  /** The fields of a config section, with their environment keys. */
  readonly fields?: readonly { readonly name: string; readonly env?: string }[];
}

/** The kinds of manifest entries that name a type usable in a type expression. */
const TYPE_KINDS = new Set(['validator', 'literal', 'enum', 'type', 'dto']);

/**
 * The manifests (`dist/leyyo.manifest.json`) of the installed dependencies of a package: what
 * the editor knows of other packages without running them.
 */
export interface EditorManifests {
  /** The entries of every dependency's manifest, by package folder. */
  entries(dir: string, json: Readonly<Record<string, unknown>>): readonly ManifestEntry[];
  /** The FQNs of the types the dependencies define (validators, literals, enums, DTOs). */
  types(dir: string, json: Readonly<Record<string, unknown>>): ReadonlySet<string>;
}

class EditorManifestsImpl implements EditorManifests {
  entries(dir: string, json: Readonly<Record<string, unknown>>): readonly ManifestEntry[] {
    return editorFiles.dependencies(dir, json).flatMap((d) => {
      const manifest = editorFiles.json(path.join(d, 'dist', 'leyyo.manifest.json'));
      const entries = (manifest as { entries?: unknown } | undefined)?.entries;
      return Array.isArray(entries) ? (entries as ManifestEntry[]) : [];
    });
  }

  types(dir: string, json: Readonly<Record<string, unknown>>): ReadonlySet<string> {
    return new Set(
      this.entries(dir, json)
        .filter((e) => TYPE_KINDS.has(e.kind) && typeof e.fqn === 'string')
        .map((e) => e.fqn ?? ''),
    );
  }
}

/** The manifests of the dependencies of a package. */
export const editorManifests: EditorManifests = new EditorManifestsImpl();

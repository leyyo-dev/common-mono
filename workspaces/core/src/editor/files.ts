import fs from 'node:fs';
import path from 'node:path';

/** A file read once per change: its modification time and what was made of it. */
interface Cached {
  readonly mtimeMs: number;
  readonly value: unknown;
}

/**
 * The files the editor entries read beside the program (`.env`, `assets/i18n/en.json`, the
 * manifests of the dependencies), each read again only when its modification time changed: the
 * entries run on every keystroke, a `stat` is all a call costs once a file was read.
 */
export interface EditorFiles {
  /** The text of `file`; `undefined` when it does not exist or cannot be read. */
  text(file: string): string | undefined;
  /**
   * The JSON of `file`; `undefined` when it does not exist or is no JSON (a file being typed).
   */
  json(file: string): unknown;
  /**
   * The folder of package `name` as Node finds it from `dir`: `node_modules` there or above;
   * `undefined` when it is not installed.
   */
  installed(dir: string, name: string): string | undefined;
  /**
   * The folders of the installed dependencies (`dependencies`, `devDependencies`,
   * `peerDependencies`) of the package at `dir`, from its package.json `json`.
   */
  dependencies(dir: string, json: Readonly<Record<string, unknown>>): readonly string[];
}

class EditorFilesImpl implements EditorFiles {
  private readonly _cache = new Map<string, Cached>();

  text(file: string): string | undefined {
    return this._read(`text:${file}`, file, (raw) => raw) as string | undefined;
  }

  json(file: string): unknown {
    return this._read(`json:${file}`, file, (raw) => {
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        return undefined;
      }
    });
  }

  installed(dir: string, name: string): string | undefined {
    for (let at = path.resolve(dir); ; at = path.dirname(at)) {
      const candidate = path.join(at, 'node_modules', name);
      if (fs.existsSync(path.join(candidate, 'package.json'))) {
        return candidate;
      }
      if (path.dirname(at) === at) {
        return undefined;
      }
    }
  }

  dependencies(dir: string, json: Readonly<Record<string, unknown>>): readonly string[] {
    const names = new Set<string>();
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
      const deps = json[field];
      if (typeof deps === 'object' && deps !== null) {
        Object.keys(deps).forEach((n) => names.add(n));
      }
    }
    return [...names]
      .sort()
      .map((n) => this.installed(dir, n))
      .filter((d) => d !== undefined);
  }

  private _read(key: string, file: string, parse: (raw: string) => unknown): unknown {
    const mtimeMs = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
    if (mtimeMs === undefined) {
      this._cache.delete(key);
      return undefined;
    }
    const cached = this._cache.get(key);
    if (cached?.mtimeMs === mtimeMs) {
      return cached.value;
    }
    let value: unknown;
    try {
      value = parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // A folder, a file without read rights: nothing to read.
      value = undefined;
    }
    this._cache.set(key, { mtimeMs, value });
    return value;
  }
}

/** The files of the editor entries, cached by modification time. */
export const editorFiles: EditorFiles = new EditorFilesImpl();

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DeveloperError } from '../errors/base.error.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import { fileFramesOf } from '../errors/developer-where.ts';

/**
 * The namespace a package's build keeps (`dist/leyyo.summary.json`, field `namespace`), so a
 * derived namespace never changes silently: FQNs are lasting ids (errors revived across services,
 * text keys, stored values). `leyyo-build manifest` writes the summary beside the manifest; a
 * running service reads only the summary at the start, never the manifest (decided 2026-12-23).
 */
export interface NamespaceLock {
  /** The prefix the package uses, e.g. `acme.salesapi`. */
  readonly prefix: string;
  /** The package name it was derived from; missing when the prefix was written explicitly. */
  readonly derivedFrom?: string;
}

/** The package a source file belongs to: its name and the folder of its package.json. */
export interface PackageOfFile {
  readonly name: string;
  readonly root: string;
}

/**
 * The derived namespaces of packages (common-220): `defineNamespace()` without a prefix takes the
 * one derived from the name of the package that calls it, checked against the lock of its
 * build (`dist/leyyo.summary.json`). The CLI (`leyyo new`, `leyyo extract`, the build) uses the same rule.
 */
export interface NamespaceTool {
  /**
   * The namespace of a package name: the scope and the name joined with a dot, without the `@`
   * and the dashes: `@acme/sales-api` → `acme.salesapi`, `sales-api` → `salesapi`.
   * @throws {DeveloperError} `leyyo.core.fqn.underivable` when the result is no valid prefix.
   */
  derive(packageName: string): string;
  /** The package of a file: the nearest package.json with a name above it, or `undefined`. */
  packageOf(file: string): PackageOfFile | undefined;
  /** The lock in the summary of the package at `root` (`dist/leyyo.summary.json`), or `undefined` without one. */
  lockOf(root: string): NamespaceLock | undefined;
  /**
   * The warning for a derived prefix that differs from the lock (`leyyo.core.namespace.changed`),
   * or `undefined` when it keeps it. The build fails on the same condition until the developer
   * confirms the new namespace (`--rename-namespace`) or writes the old prefix explicitly.
   */
  check(
    packageName: string,
    derived: string,
    lock: NamespaceLock | undefined,
  ): DeveloperWarning | undefined;
  /**
   * The namespace of the package that calls `defineNamespace()`: derived from its name, with the
   * warning of `check` when it left its lock.
   * @throws {DeveloperError} `leyyo.core.fqn.no-package` when no package.json is found above the
   * caller.
   */
  fromCaller(stack: string | undefined): {
    readonly prefix: string;
    readonly warning: DeveloperWarning | undefined;
  };
}

/**
 * The folders of the core's own code, so its frames are skipped: `src/` and `dist/` of its package
 * (the bundle puts this module in `dist/`, the sources in `src/registry/`; a frame mapped by a
 * source map names `src/` while the code runs from `dist/`); none where modules have no URL.
 */
const OWN_DIRS = ((): readonly string[] => {
  // A bundle run by a runtime without module URLs (Cloudflare Workers) has none: no frame is
  // skipped then, as the whole application is one file anyway.
  const url = (import.meta as { readonly url?: string }).url;
  if (url === undefined) {
    return [];
  }
  let dir = dirname(fileURLToPath(url));
  while (!['src', 'dist'].includes(basename(dir)) && dirname(dir) !== dir) {
    dir = dirname(dir);
  }
  const root = dirname(dir);
  return [join(root, 'src') + sep, join(root, 'dist') + sep];
})();

class NamespaceToolImpl implements NamespaceTool {
  private readonly _packages = new Map<string, PackageOfFile | undefined>();

  derive(packageName: string): string {
    const name = packageName.startsWith('@') ? packageName.slice(1) : packageName;
    const prefix = name.replace('/', '.').replaceAll('-', '');
    if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(prefix)) {
      throw new DeveloperError(
        'leyyo.core.fqn.underivable',
        `No namespace can be derived from the package name "${packageName}"`,
        {
          packageName,
          derived: prefix,
          hint: 'A derived namespace is the scope and the name without @ and dashes; each segment must start with a letter, _ or $.',
          fix: "Write the prefix in src/namespace.ts: export const FQN = defineNamespace('acme.sales');",
        },
      );
    }
    return prefix;
  }

  packageOf(file: string): PackageOfFile | undefined {
    const path = file.startsWith('file:') ? fileURLToPath(file) : file;
    let dir = dirname(path);
    const visited: string[] = [];
    for (;;) {
      if (this._packages.has(dir)) {
        return this._remember(visited, this._packages.get(dir));
      }
      visited.push(dir);
      const found = this._read(dir);
      if (found !== undefined) {
        return this._remember(visited, found);
      }
      const parent = dirname(dir);
      if (parent === dir) {
        return this._remember(visited, undefined);
      }
      dir = parent;
    }
  }

  lockOf(root: string): NamespaceLock | undefined {
    const file = join(root, 'dist', 'leyyo.summary.json');
    if (!existsSync(file)) {
      return undefined;
    }
    try {
      const summary = JSON.parse(readFileSync(file, 'utf8')) as {
        namespace?: { prefix?: unknown; derivedFrom?: unknown };
      } | null;
      const prefix = summary?.namespace?.prefix;
      if (typeof prefix !== 'string') {
        return undefined;
      }
      const derivedFrom = summary?.namespace?.derivedFrom;
      return typeof derivedFrom === 'string' ? { prefix, derivedFrom } : { prefix };
    } catch {
      // A summary being written or broken locks nothing; the build checks it again.
      return undefined;
    }
  }

  check(
    packageName: string,
    derived: string,
    lock: NamespaceLock | undefined,
  ): DeveloperWarning | undefined {
    if (lock === undefined || lock.prefix === derived) {
      return undefined;
    }
    return new DeveloperWarning(
      'leyyo.core.namespace.changed',
      `The namespace of ${packageName} is now derived as ${derived}, but its manifest keeps ${lock.prefix}`,
      {
        packageName,
        derived,
        locked: lock.prefix,
        hint: 'FQNs are lasting ids (errors revived by other services, text keys, stored values); a derived namespace changes when the package is renamed, which would change every FQN of the package.',
        fix: `Keep the old FQNs: export const FQN = defineNamespace('${lock.prefix}');\nor confirm the new namespace: leyyo build --rename-namespace`,
      },
    );
  }

  fromCaller(stack: string | undefined): {
    readonly prefix: string;
    readonly warning: DeveloperWarning | undefined;
  } {
    const caller = fileFramesOf(stack).find((f) => {
      const path = f.file.startsWith('file:') ? fileURLToPath(f.file) : f.file;
      return !OWN_DIRS.some((dir) => path.startsWith(dir));
    });
    const pkg = caller === undefined ? undefined : this.packageOf(caller.file);
    if (pkg === undefined) {
      throw new DeveloperError(
        'leyyo.core.fqn.no-package',
        'defineNamespace() found no package.json above the file that calls it',
        {
          ...(caller === undefined ? {} : { file: caller.file }),
          hint: 'Without a prefix the namespace is derived from the name in the package.json of the calling package.',
          fix: "Write the prefix: export const FQN = defineNamespace('acme.sales');",
        },
      );
    }
    const prefix = this.derive(pkg.name);
    return { prefix, warning: this.check(pkg.name, prefix, this.lockOf(pkg.root)) };
  }

  /** The package.json of `dir` when it has a name. */
  private _read(dir: string): PackageOfFile | undefined {
    const file = join(dir, 'package.json');
    if (!existsSync(file)) {
      return undefined;
    }
    try {
      const name = (JSON.parse(readFileSync(file, 'utf8')) as { name?: unknown }).name;
      return typeof name === 'string' && name !== '' ? { name, root: dir } : undefined;
    } catch {
      return undefined;
    }
  }

  /** Keeps the answer for every folder walked, so the next file of the package reads nothing. */
  private _remember(
    dirs: readonly string[],
    found: PackageOfFile | undefined,
  ): PackageOfFile | undefined {
    for (const dir of dirs) {
      this._packages.set(dir, found);
    }
    return found;
  }
}

/** The derived namespaces of packages. */
export const namespaceTool: NamespaceTool = new NamespaceToolImpl();

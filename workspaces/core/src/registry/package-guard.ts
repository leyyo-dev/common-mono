import { dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemInfo } from '../config/system.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { developerWhere } from '../errors/developer-where.ts';
import { packageAssets } from './package-assets.ts';

/** Options of `packageGuard.register`. */
export interface PackageRegisterOptions {
  /**
   * The application registers its own guard: its files are the application's, never a package's,
   * so it may attach (`prv.6.5`) and developer errors point at them. When left out, the package of
   * the main script (`systemInfo.name`) is the application.
   */
  readonly isApplication?: boolean;
}

/** The global key of a registered package. */
function keyOf(packageName: string): symbol {
  return Symbol.for(`${packageName}/registry`);
}

/**
 * Keeps every package to one copy per process. Two copies have their own classes and their own
 * state, so `instanceof` checks fail silently across them; a package registers itself on import
 * and a second copy fails at once instead. The application picks the version it uses.
 */
export class PackageGuard {
  /**
   * The folders of each package that gave its guard's URL: the folder of that file and, for a
   * built `dist/`, the `src/` next to it, where source maps point frames of the built files.
   */
  private readonly _dirs = new Map<string, readonly string[]>();

  /**
   * Registers `packageName`; called once in the entry point of the package, with its own name.
   * A package that ships assets (texts, settings) gives `import.meta.url` of its guard file too:
   * its `assets` folder is the one next to that file (see `packageAssets`). An application that
   * registers its own guard is no package: its files stay the application's (`options`).
   * @throws {DeveloperError} `leyyo.core.package.duplicate` when a copy is already registered, also
   * one of the same version.
   */
  register(packageName: string, moduleUrl?: string, options: PackageRegisterOptions = {}): void {
    const global = globalThis as Record<symbol, unknown>;
    const key = keyOf(packageName);
    if (global[key] !== undefined) {
      throw new DeveloperError(
        'leyyo.core.package.duplicate',
        `A second copy of ${packageName} was loaded; force one version with overrides`,
        {
          packageName,
          hint: 'Two copies of a package have their own classes and state, so instanceof checks would fail silently across them.',
          fix: `Find the copies with npm ls ${packageName} and force one version with overrides in package.json:\n"overrides": { "${packageName}": "<version>" }`,
        },
      );
    }
    global[key] = true;
    if (moduleUrl !== undefined) {
      packageAssets.add(packageName, moduleUrl);
      // The application's own files belong to no package: its assets are found, its code is its own.
      if (options.isApplication ?? packageName === systemInfo.name) {
        return;
      }
      const file = moduleUrl.startsWith('file:') ? fileURLToPath(moduleUrl) : moduleUrl;
      const dir = dirname(file) + sep;
      const built = `${sep}dist${sep}`;
      this._dirs.set(
        packageName,
        dir.endsWith(built) ? [dir, `${dir.slice(0, -built.length)}${sep}src${sep}`] : [dir],
      );
    }
  }

  /** Whether `packageName` is registered. */
  has(packageName: string): boolean {
    return (globalThis as Record<symbol, unknown>)[keyOf(packageName)] !== undefined;
  }

  /**
   * The package a source file belongs to: the one whose guard's folder holds it (the deepest one),
   * or `undefined` for the application's own files. Only packages that registered with
   * `import.meta.url` are known.
   */
  packageOf(file: string): string | undefined {
    const path = file.startsWith('file:') ? fileURLToPath(file) : file;
    let found: string | undefined;
    let length = 0;
    for (const [name, dirs] of this._dirs) {
      for (const dir of dirs) {
        if (path.startsWith(dir) && dir.length > length) {
          found = name;
          length = dir.length;
        }
      }
    }
    return found;
  }

  /** Only for tests: forgets `packageName`, so a fresh copy can be imported. */
  $testReset(packageName: string): void {
    Reflect.deleteProperty(globalThis, keyOf(packageName));
    this._dirs.delete(packageName);
    packageAssets.$testReset(packageName);
  }
}

/** The package guard of the process. */
export const packageGuard: PackageGuard = new PackageGuard();

// Developer errors point at the application's code: the frames of these packages are skipped.
developerWhere.usePackages((file) => packageGuard.packageOf(file));

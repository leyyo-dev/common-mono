import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemInfo } from '../config/system.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { developerWhere } from '../errors/developer-where.ts';
import { guardFolder } from './guard-folder.ts';
import { packageAssets } from './package-assets.ts';

/** Options of `packageGuard.register`. */
export interface PackageRegisterOptions {
  /**
   * The application registers its own guard: its files are the application's, never a package's,
   * so it may attach (`prv.6.5`) and developer errors point at them. When left out, the package of
   * the main script (`systemInfo.name`) is the application.
   */
  readonly isApplication?: boolean;
  /**
   * The packages whose setup classes this package's setups extend: a driver built on another driver
   * (`@leyyo/sql-postgres`) and, when its setup overrides a method of the pool's setup
   * (`attach()`), the pool's package (`@leyyo/sql`). Their frames and this package's in a row are
   * one creator for `attachGuard` (`chainOf`).
   */
  readonly buildsOn?: readonly string[];
}

/** Where the first copy of the core keeps how to build the error of a second copy. */
const DUPLICATE_KEY = Symbol.for('leyyo.core.package-duplicate');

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
   * The folders of each package that gave its guard's URL: the folder of that file (the one
   * above for a guard in `src/leyyo/`, `guardFolder`) and, for a built `dist/`, the `src/` next to
   * it, where source maps point frames of the built files.
   */
  private readonly _dirs = new Map<string, readonly string[]>();

  /** The packages each package builds on, as its guard gave them (`buildsOn`). */
  private readonly _bases = new Map<string, readonly string[]>();

  /**
   * Registers `packageName`; called once in the entry point of the package, with its own name.
   * A package that ships assets (texts, settings) gives `import.meta.url` of its guard file too:
   * its `assets` folder is the one next to that file, or next to its folder for a guard in
   * `src/leyyo/` (see `packageAssets`). An application that
   * registers its own guard is no package: its files stay the application's (`options`). A driver
   * whose setups extend another package's gives `buildsOn` (`options`).
   * @throws {DeveloperError} `leyyo.core.package.duplicate` when a copy is already registered, also
   * one of the same version.
   */
  register(packageName: string, moduleUrl?: string, options: PackageRegisterOptions = {}): void {
    const global = globalThis as Record<symbol, unknown>;
    const key = keyOf(packageName);
    if (global[key] !== undefined) {
      throw this.duplicateOf(packageName, moduleUrl);
    }
    global[key] = true;
    if (options.buildsOn !== undefined && options.buildsOn.length > 0) {
      this._bases.set(packageName, [...options.buildsOn]);
    }
    if (moduleUrl !== undefined) {
      packageAssets.add(packageName, moduleUrl);
      // The application's own files belong to no package: its assets are found, its code is its own.
      if (options.isApplication ?? packageName === systemInfo.name) {
        return;
      }
      const dir = guardFolder.of(moduleUrl) + sep;
      const built = `${sep}dist${sep}`;
      this._dirs.set(
        packageName,
        dir.endsWith(built) ? [dir, `${dir.slice(0, -built.length)}${sep}src${sep}`] : [dir],
      );
    }
  }

  /**
   * The error of a second copy of `packageName`, with the folders of both copies when they are
   * known: the error has no `where` of its own, as no frame of its stack is the application's.
   * @param packageName - The package that has a second copy.
   * @param moduleUrl - The `import.meta.url` of the second copy's guard.
   * @internal
   */
  duplicateOf(packageName: string, moduleUrl?: string): DeveloperError {
    const second = moduleUrl === undefined ? undefined : guardFolder.of(moduleUrl) + sep;
    const first = this._dirs.get(packageName)?.[0];
    return new DeveloperError(
      'leyyo.core.package.duplicate',
      `A second copy of ${packageName} was loaded${second === undefined ? '' : ` from ${second}`}; force one version with overrides`,
      {
        packageName,
        ...(first === undefined ? {} : { first }),
        ...(second === undefined ? {} : { second }),
        hint: 'Two copies of a package have their own classes and state, so instanceof checks would fail silently across them.',
        fix: `Find the copies with npm ls ${packageName} and force one version with overrides in package.json:\n"overrides": { "${packageName}": "<version>" }`,
      },
    );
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

  /**
   * The chain of `packageName`: itself, the packages it builds on and the packages that build on it
   * (`buildsOn`), each direction followed to its end; never its siblings (another driver on the same
   * base). Only `buildsOn` of registered guards is known.
   */
  chainOf(packageName: string): ReadonlySet<string> {
    const chain = new Set<string>([packageName]);
    for (const name of this._walk(packageName, (n) => this._bases.get(n) ?? [])) {
      chain.add(name);
    }
    const extenders = (n: string): string[] =>
      [...this._bases].filter(([, bases]) => bases.includes(n)).map(([name]) => name);
    for (const name of this._walk(packageName, extenders)) {
      chain.add(name);
    }
    return chain;
  }

  /** Only for tests: forgets `packageName`, so a fresh copy can be imported. */
  $testReset(packageName: string): void {
    Reflect.deleteProperty(globalThis, keyOf(packageName));
    this._dirs.delete(packageName);
    this._bases.delete(packageName);
    packageAssets.$testReset(packageName);
  }

  /** The packages reached from `start` (itself left out) by following `next`. */
  private _walk(start: string, next: (name: string) => readonly string[]): string[] {
    const reached: string[] = [];
    const seen = new Set<string>([start]);
    const queue = [start];
    // The loop also visits the names pushed while it runs.
    for (const current of queue) {
      for (const name of next(current)) {
        if (!seen.has(name)) {
          seen.add(name);
          reached.push(name);
          queue.push(name);
        }
      }
    }
    return reached;
  }
}

/** The package guard of the process. */
export const packageGuard: PackageGuard = new PackageGuard();

// The error of a second copy, for `copy-check.ts` of a second copy of the core: it throws it before
// that copy defines anything (also from its bundle, which may run the copy's guard late). The first
// copy sets it.
(globalThis as Record<symbol, unknown>)[DUPLICATE_KEY] ??= (
  packageName: string,
  moduleUrl?: string,
): DeveloperError => packageGuard.duplicateOf(packageName, moduleUrl);

// Developer errors point at the application's code: the frames of these packages are skipped.
developerWhere.usePackages((file) => packageGuard.packageOf(file));

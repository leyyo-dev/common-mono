import { DeveloperError } from '../errors/base.error.ts';
import { packageAssets } from './package-assets.ts';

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
   * Registers `packageName`; called once in the entry point of the package, with its own name.
   * A package that ships assets (texts, settings) gives `import.meta.url` of its guard file too:
   * its `assets` folder is the one next to that file (see `packageAssets`).
   * @throws {DeveloperError} `leyyo.core.package.duplicate` when a copy is already registered, also
   * one of the same version.
   */
  register(packageName: string, moduleUrl?: string): void {
    const global = globalThis as Record<symbol, unknown>;
    const key = keyOf(packageName);
    if (global[key] !== undefined) {
      throw new DeveloperError(
        'leyyo.core.package.duplicate',
        `A second copy of ${packageName} was loaded; force one version with overrides`,
        { packageName },
      );
    }
    global[key] = true;
    if (moduleUrl !== undefined) {
      packageAssets.add(packageName, moduleUrl);
    }
  }

  /** Whether `packageName` is registered. */
  has(packageName: string): boolean {
    return (globalThis as Record<symbol, unknown>)[keyOf(packageName)] !== undefined;
  }

  /** Only for tests: forgets `packageName`, so a fresh copy can be imported. */
  $testReset(packageName: string): void {
    Reflect.deleteProperty(globalThis, keyOf(packageName));
    packageAssets.$testReset(packageName);
  }
}

/** The package guard of the process. */
export const packageGuard: PackageGuard = new PackageGuard();

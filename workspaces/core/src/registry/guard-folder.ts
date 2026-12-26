import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder of leyyo in a package (leyyo `fil.2.1`). */
const LEYYO_FOLDER = 'leyyo';
/** The guard file, as a source or built. */
const GUARD_FILE = /^guard\.[cm]?[jt]s$/;

/** Finds the folder of a package's code from its guard. */
export interface GuardFolder {
  /**
   * The folder of the package's code (`src/`, `dist/`), without a separator at its end: the one
   * the guard file of `moduleUrl` stands in, or the one above it for a guard in the folder of
   * leyyo (`src/leyyo/guard.ts`). Only a file named `guard` moves up, so a bundle that runs from a
   * folder named `leyyo` keeps its own folder.
   * @param moduleUrl - The `import.meta.url` of the guard, or its path.
   */
  of(moduleUrl: string): string;
}

class GuardFolderImpl implements GuardFolder {
  of(moduleUrl: string): string {
    const file = moduleUrl.startsWith('file:') ? fileURLToPath(moduleUrl) : moduleUrl;
    const dir = dirname(file);
    return basename(dir) === LEYYO_FOLDER && GUARD_FILE.test(basename(file)) ? dirname(dir) : dir;
  }
}

/** The folder of a package's code, from the URL of its guard. */
export const guardFolder: GuardFolder = new GuardFolderImpl();

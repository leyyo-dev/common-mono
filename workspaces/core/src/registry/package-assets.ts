import { existsSync, readdirSync, readFileSync, watch, type FSWatcher } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DeveloperError } from '../errors/base.error.ts';

/** A JSON file of an asset folder, with where it comes from. */
export interface AssetFile {
  /** The package name, or `app` for the application's own assets. */
  readonly origin: string;
  /** The file name, e.g. `en.json`. */
  readonly name: string;
  /** The absolute path of the file. */
  readonly path: string;
  /** The parsed JSON. */
  readonly value: unknown;
}

/** An asset folder: a package's or the application's. */
export interface AssetFolder {
  /** The package name, or `app`. */
  readonly origin: string;
  /** The absolute path of the `assets` folder. */
  readonly dir: string;
}

/**
 * The `assets` folders of the packages and of the application: files shipped as they are (texts,
 * settings), read in layers: the packages in the order they registered, then the application, so
 * the application's files win. A package's folder is the `assets` folder next to its guard file
 * (`dist/assets` when built, `src/assets` in its own repository); the application's is the
 * `assets` folder next to its main script (`dist/assets` for `node dist/main.js`).
 */
export class PackageAssets {
  private readonly _packages = new Map<string, string>();
  private _appDir: string | undefined;

  /**
   * Adds the asset folder of a package: the `assets` folder next to the module of `moduleUrl`
   * (`import.meta.url` of the package's guard file), or the package's own folder inside it when
   * it runs from a bundle (`assets/@leyyo/core`). `packageGuard.register` calls it.
   */
  add(packageName: string, moduleUrl: string): void {
    const assets = join(dirname(fileURLToPath(moduleUrl)), 'assets');
    // In a bundle every package's module is the bundle, so `leyyo-build assets` puts each
    // package's files into a folder of its own (`assets/@leyyo/core/...`); it wins when it exists.
    const own = join(assets, ...packageName.split('/'));
    this._packages.set(packageName, existsSync(own) ? own : assets);
  }

  /** Sets the application's asset folder, instead of the one next to the main script. */
  useAppDir(dir: string): void {
    this._appDir = resolve(dir);
  }

  /** The application's asset folder. */
  get appDir(): string {
    const main = process.argv[1];
    return this._appDir ?? join(main === undefined ? process.cwd() : dirname(main), 'assets');
  }

  /** Every asset folder in layer order: the packages as they registered, then the application. */
  folders(): readonly AssetFolder[] {
    const out: AssetFolder[] = [...this._packages].map(([origin, dir]) => ({ origin, dir }));
    const app = this.appDir;
    // In a package's own repository its folder may be the application's too; it is read once.
    return out.some((f) => f.dir === app) ? out : [...out, { origin: 'app', dir: app }];
  }

  /**
   * The JSON files of a kind (`<assets>/<kind>/*.json`, or only `file`), in layer order and by
   * name within a folder; missing folders and files are skipped.
   * @throws {DeveloperError} `leyyo.core.assets.invalid-file` for a file that is not valid JSON.
   */
  read(kind: string, file?: string): readonly AssetFile[] {
    const out: AssetFile[] = [];
    for (const folder of this.folders()) {
      const dir = join(folder.dir, kind);
      if (!existsSync(dir)) {
        continue;
      }
      const names =
        file === undefined
          ? readdirSync(dir)
              .filter((n) => n.endsWith('.json'))
              .sort()
          : [file];
      for (const name of names) {
        const path = join(dir, name);
        if (!existsSync(path)) {
          continue;
        }
        let value: unknown;
        try {
          value = JSON.parse(readFileSync(path, 'utf8'));
        } catch (e) {
          throw DeveloperError.from(e, `Asset file ${path} is not valid JSON`, {
            $code: 'leyyo.core.assets.invalid-file',
            origin: folder.origin,
            path,
            hint: 'Asset files are read as JSON when they load; one that does not parse would leave its texts or settings out.',
            fix: `Fix the JSON syntax of ${path} (a trailing comma or a missing quote is the usual cause), or remove the file.`,
          });
        }
        out.push({ origin: folder.origin, name, path, value });
      }
    }
    return out;
  }

  /**
   * Calls `listener` when a file of a kind changes, once for a burst of changes. The folders are
   * watched, not the files, so a Kubernetes ConfigMap update (a symbolic link swapped) is seen too;
   * only folders that exist when it starts are watched. The listener handles its own failures; a
   * folder whose watch fails (removed) is logged and no longer watched.
   * Returns a function that stops watching.
   */
  watch(kind: string, listener: () => void, delayMs = 100): () => void {
    let timer: NodeJS.Timeout | undefined;
    const watchers: FSWatcher[] = [];
    for (const folder of this.folders()) {
      const dir = join(folder.dir, kind);
      if (!existsSync(dir)) {
        continue;
      }
      let watcher: FSWatcher;
      try {
        watcher = watch(dir, () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            // A listener that throws would end the process from this timer.
            try {
              listener();
            } catch (e) {
              this._warn('asset change listener failed', e, dir);
            }
          }, delayMs);
          timer.unref();
        });
      } catch (e) {
        // ENOSPC (the inotify limit), EMFILE, EPERM: the folder is not watched, the start goes on.
        this._warn('asset folder not watched', e, dir);
        continue;
      }
      // A folder removed while watched (a ConfigMap taken away) ends this watcher, never the
      // process.
      watcher.on('error', (e) => {
        watcher.close();
        this._warn('asset folder watch stopped', e, dir);
      });
      // Watching never keeps the process alive.
      watcher.unref();
      watchers.push(watcher);
    }
    return () => {
      clearTimeout(timer);
      for (const watcher of watchers) {
        watcher.close();
      }
    };
  }

  /** Logs a failed watch; the logger is loaded then, as it imports this module itself. */
  private _warn(message: string, e: unknown, dir: string): void {
    // A warning that cannot be written is dropped: it runs in a watcher, never awaited.
    void import('../log/logger.ts')
      .then(({ logger }) => {
        logger.named('leyyo.core.PackageAssets').warn(message, e, { dir });
      })
      .catch(() => undefined);
  }

  /** Forgets the folders of `packageName`, or of every package and the application. Only for tests. */
  $testReset(packageName?: string): void {
    if (packageName === undefined) {
      this._packages.clear();
      this._appDir = undefined;
    } else {
      this._packages.delete(packageName);
    }
  }
}

/** The asset folders of the process. */
export const packageAssets: PackageAssets = new PackageAssets();

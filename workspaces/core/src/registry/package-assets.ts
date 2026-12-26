import { DeveloperError } from '../errors/base.error.ts';
import { nodeAssetSource, type AssetSource } from './asset-source.ts';
import { backgroundWork } from '../lifecycle/background-work.ts';

/** A JSON file of an asset folder, with where it comes from. */
export interface AssetFile {
  /** The package name, or `app` for the application's own assets. */
  readonly origin: string;
  /** The file name, e.g. `en.json`. */
  readonly name: string;
  /** The location of the file in the asset source: its absolute path on Node.js. */
  readonly path: string;
  /** The parsed JSON. */
  readonly value: unknown;
}

/** An asset folder: a package's or the application's. */
export interface AssetFolder {
  /** The package name, or `app`. */
  readonly origin: string;
  /**
   * The location of the `assets` folder in the asset source: its absolute path on Node.js, a key
   * of the bundle on an edge runtime. Read its files through `packageAssets.source`.
   */
  readonly dir: string;
}

/**
 * The `assets` folders of the packages and of the application: files shipped as they are (texts,
 * settings), read in layers: the packages in the order they registered, then the application, so
 * the application's files win. A package's folder is the `assets` folder next to its guard file, or
 * next to the folder `leyyo` the guard stands in (`dist/assets` when built, `src/assets` in its own repository); the application's is the
 * `assets` folder next to its main script (`dist/assets` for `node dist/main.js`), else the nearest
 * one above it in the same package (`dist/assets` for `node dist/orders/main.js`). Every file is
 * read through the asset source (`useSource`): the disk on Node.js, a module of the bundle on an
 * edge runtime.
 */
export class PackageAssets {
  private readonly _packages = new Map<string, { readonly moduleUrl: string }>();
  private _appDir: string | undefined;
  private _source: AssetSource = nodeAssetSource;
  /** The location of each package's folder in the current source, found on first use. */
  private readonly _located = new Map<string, string>();

  /** The source every shipped file is read from; `nodeAssetSource` by default. */
  get source(): AssetSource {
    return this._source;
  }

  /**
   * Reads every shipped file from `source` from now on: on an edge runtime the bundled files
   * (`new BundledAssetSource(files)`), before the application starts. The folders of the packages
   * registered so far are located in it again.
   */
  useSource(source: AssetSource): void {
    this._source = source;
    this._located.clear();
  }

  /**
   * Adds the asset folder of a package: the `assets` folder next to the module of `moduleUrl`
   * (`import.meta.url` of the package's guard file; above `leyyo/` for a guard there), or the package's own folder inside it when
   * it runs from a bundle (`assets/@leyyo/core`). `packageGuard.register` calls it.
   */
  add(packageName: string, moduleUrl: string): void {
    // Located when read, so a source set later (`useSource`) finds the folder too.
    this._packages.set(packageName, { moduleUrl });
    this._located.delete(packageName);
  }

  /**
   * Sets the application's asset folder, instead of the one found from the main script (next to it
   * or above it in the package).
   */
  useAppDir(dir: string): void {
    this._appDir = this._source.resolve(dir);
  }

  /** The location of the application's asset folder. */
  get appDir(): string {
    return this._appDir ?? this._source.appLocation();
  }

  /**
   * Every asset folder in layer order: the packages as they registered, then the application, which
   * is always there; a package that shares its folder has no entry of its own.
   */
  folders(): readonly AssetFolder[] {
    const out: AssetFolder[] = [...this._packages].map(([origin, { moduleUrl }]) => {
      let dir = this._located.get(origin);
      if (dir === undefined) {
        dir = this._source.locate(origin, moduleUrl);
        this._located.set(origin, dir);
      }
      return { origin, dir };
    });
    const app = this.appDir;
    // A folder that is a package's and the application's too is read once, as the application's: in
    // a bundle a package without a folder of its own (`assets/<name>`), as the application itself
    // when it registers its guard, is located in the application's folder.
    return [...out.filter((f) => f.dir !== app), { origin: 'app', dir: app }];
  }

  /**
   * The JSON files of a kind (`<assets>/<kind>/*.json`, or only `file`), in layer order and by
   * name within a folder; missing folders and files are skipped.
   * @throws {DeveloperError} `leyyo.core.assets.invalid-file` for a file that is not valid JSON.
   */
  read(kind: string, file?: string): readonly AssetFile[] {
    const out: AssetFile[] = [];
    const source = this._source;
    for (const folder of this.folders()) {
      const dir = source.join(folder.dir, kind);
      const entries = source.list(dir);
      if (entries === undefined) {
        continue;
      }
      const names = file === undefined ? entries.filter((n) => n.endsWith('.json')).sort() : [file];
      for (const name of names) {
        const path = source.join(dir, name);
        const text = source.readText(path);
        if (text === undefined) {
          continue;
        }
        let value: unknown;
        try {
          value = JSON.parse(text);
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
    let cancel: (() => void) | undefined;
    const stops: (() => void)[] = [];
    for (const folder of this.folders()) {
      const dir = this._source.join(folder.dir, kind);
      const stop = this._source.watch(
        dir,
        () => {
          cancel?.();
          // Waiting never keeps the process alive (`backgroundWork`).
          cancel = backgroundWork.retryLater('leyyo.core.PackageAssets.watch', delayMs, () => {
            // A listener that throws would end the process from this timer.
            try {
              listener();
            } catch (e) {
              this._warn('asset change listener failed', e, dir);
            }
          });
        },
        (message, e) => {
          this._warn(message, e, dir);
        },
      );
      if (stop !== undefined) {
        stops.push(stop);
      }
    }
    return () => {
      cancel?.();
      for (const stop of stops) {
        stop();
      }
    };
  }

  /** Logs a failed watch; the logger is loaded then, as it imports this module itself. */
  private _warn(message: string, e: unknown, dir: string): void {
    // It runs in a watcher, never awaited.
    backgroundWork.defer(
      import('../log/logger.ts').then(({ logger }) => {
        logger.named('leyyo.core.PackageAssets').warn(message, e, { dir });
      }),
    );
  }

  /**
   * Forgets the folders of `packageName`, or of every package, the application and the source.
   * Only for tests.
   */
  $testReset(packageName?: string): void {
    if (packageName === undefined) {
      this._packages.clear();
      this._appDir = undefined;
      this._source = nodeAssetSource;
      this._located.clear();
    } else {
      this._packages.delete(packageName);
      this._located.delete(packageName);
    }
  }
}

/** The asset folders of the process. */
export const packageAssets: PackageAssets = new PackageAssets();

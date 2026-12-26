import { existsSync, readdirSync, readFileSync, statSync, watch, type FSWatcher } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardFolder } from './guard-folder.ts';

/** A package installed for another one, as `AssetSource.installed` finds it. */
export interface InstalledPackage {
  /** The location of the package's root folder (where its `package.json` is). */
  readonly location: string;
  /** The `version` of its `package.json`, when it has one. */
  readonly version: string | undefined;
}

/**
 * Where the files shipped with the packages and the application come from: the assets (texts,
 * settings, `types.json`, templates), the config files and the files of installed packages (the
 * viewers of the API documents). Every reader of core and of the leyyo packages goes through it,
 * so the same code runs on Node.js, where they are folders on the disk (`nodeAssetSource`), and on
 * an edge runtime, which has no file system, where they are a module of the bundle
 * (`BundledAssetSource`, generated at build time).
 *
 * A location is opaque: an absolute path on Node.js, a key of the bundle on an edge runtime. It is
 * built only with `join`, `locate`, `appLocation` and `workLocation`, never by hand.
 */
export interface AssetSource {
  /** The name of the source, for reports: `node-fs`, `bundled`. */
  readonly name: string;
  /**
   * The location of a package's asset folder, from the URL of its guard module
   * (`import.meta.url`): the `assets` folder next to it (next to `leyyo/` for a guard in that
   * folder), or the package's own folder inside it when it runs from a bundle
   * (`assets/@leyyo/core`).
   */
  locate(packageName: string, moduleUrl: string): string;
  /**
   * The application's asset folder: on Node.js `assets` next to the main script, else the nearest
   * one in a folder above it inside the same package, so an entry in a subfolder
   * (`dist/orders/main.js`) finds `dist/assets`. The folder of the `package.json` itself is not
   * searched. Without any it is the one next to the main script.
   */
  appLocation(): string;
  /** The working folder (the current directory on Node.js), where `config/` is looked for. */
  workLocation(): string;
  /** A location given by the application (`useAppDir`): a path made absolute on Node.js. */
  resolve(location: string): string;
  /** The location of `parts` below `location`. */
  join(location: string, ...parts: string[]): string;
  /** The names of the entries of a folder, unsorted; `undefined` when there is no such folder. */
  list(location: string): readonly string[] | undefined;
  /** The text (UTF-8) of a file; `undefined` when there is no such file. */
  readText(location: string): string | undefined;
  /** The bytes of a file; `undefined` when there is no such file. */
  readBytes(location: string): Uint8Array | undefined;
  /**
   * Calls `onChange` when the content of a folder changes; `onError` when the watch fails or
   * ends. `undefined` when the folder cannot be watched (missing, or a source that never changes).
   * Returns a function that stops watching.
   */
  watch(
    location: string,
    onChange: () => void,
    onError: (message: string, e: unknown) => void,
  ): (() => void) | undefined;
  /**
   * A package installed for the file or folder at `from` (a location or a `file:` URL), by
   * Node.js's lookup: `node_modules/<name>` there or in a folder above. `undefined` when none is.
   */
  installed(name: string, from: string): InstalledPackage | undefined;
}

/** The package.json fields `installed` reads. */
interface PackageVersion {
  version?: unknown;
}

/** The files on the disk, as Node.js runs: what `packageAssets` read before it had a source. */
class NodeAssetSourceImpl implements AssetSource {
  readonly name = 'node-fs';

  locate(packageName: string, moduleUrl: string): string {
    const assets = join(guardFolder.of(moduleUrl), 'assets');
    // In a bundle every package's module is the bundle, so `leyyo-build assets` puts each
    // package's files into a folder of its own (`assets/@leyyo/core/...`); it wins when it exists.
    const own = join(assets, ...packageName.split('/'));
    return existsSync(own) ? own : assets;
  }

  appLocation(): string {
    const main = process.argv[1];
    if (main === undefined) {
      return join(process.cwd(), 'assets');
    }
    const next = join(dirname(main), 'assets');
    if (existsSync(next)) {
      return next;
    }
    return this._assetsAbove(resolve(dirname(main))) ?? next;
  }

  /**
   * The nearest `assets` folder above `folder`, up to the package it is in: the search ends at the
   * folder of a `package.json`, whose own `assets` is not the built one. `undefined` without one,
   * and outside a package, where nothing says how far up the application goes.
   */
  private _assetsAbove(folder: string): string | undefined {
    let found: string | undefined;
    for (let at = folder; !existsSync(join(at, 'package.json')); at = dirname(at)) {
      if (dirname(at) === at) {
        return undefined;
      }
      const assets = join(at, 'assets');
      if (found === undefined && existsSync(assets)) {
        found = assets;
      }
    }
    return found;
  }

  workLocation(): string {
    return process.cwd();
  }

  resolve(location: string): string {
    return resolve(location);
  }

  join(location: string, ...parts: string[]): string {
    return join(location, ...parts);
  }

  list(location: string): readonly string[] | undefined {
    return existsSync(location) ? readdirSync(location) : undefined;
  }

  readText(location: string): string | undefined {
    return existsSync(location) ? readFileSync(location, 'utf8') : undefined;
  }

  readBytes(location: string): Uint8Array | undefined {
    return existsSync(location) && statSync(location).isFile() ? readFileSync(location) : undefined;
  }

  watch(
    location: string,
    onChange: () => void,
    onError: (message: string, e: unknown) => void,
  ): (() => void) | undefined {
    if (!existsSync(location)) {
      return undefined;
    }
    let watcher: FSWatcher;
    try {
      watcher = watch(location, onChange);
    } catch (e) {
      // ENOSPC (the inotify limit), EMFILE, EPERM: the folder is not watched, the start goes on.
      onError('asset folder not watched', e);
      return undefined;
    }
    // A folder removed while watched (a ConfigMap taken away) ends this watcher, never the
    // process.
    watcher.on('error', (e) => {
      watcher.close();
      onError('asset folder watch stopped', e);
    });
    // Watching never keeps the process alive.
    watcher.unref();
    return () => {
      watcher.close();
    };
  }

  installed(name: string, from: string): InstalledPackage | undefined {
    const start = from.startsWith('file:') ? fileURLToPath(from) : from;
    const folder = existsSync(start) && statSync(start).isDirectory() ? start : dirname(start);
    for (let at = resolve(folder); ; at = dirname(at)) {
      const candidate = join(at, 'node_modules', name);
      const file = join(candidate, 'package.json');
      if (existsSync(file)) {
        const version = (JSON.parse(readFileSync(file, 'utf8')) as PackageVersion).version;
        return { location: candidate, version: typeof version === 'string' ? version : undefined };
      }
      if (dirname(at) === at) {
        return undefined;
      }
    }
  }
}

/**
 * The files on the disk: the asset folders next to the guard modules and the main script, the
 * `config` folder of the working directory, `node_modules` for installed packages, and `fs.watch`
 * for changes (a Kubernetes ConfigMap). The source of Node.js, and the default.
 */
export const nodeAssetSource: AssetSource = new NodeAssetSourceImpl();

/**
 * The files of a bundle, for a runtime without a file system (Cloudflare Workers, Vercel Edge): a
 * map from a key to the content of a file, which `leyyo-build assets` generates as a module the
 * bundle imports. The keys are paths joined with `/`:
 *
 * | Key | File |
 * | --- | --- |
 * | `<package>/<path>` | a file of a package's `assets` folder (`@leyyo/core/i18n/en.json`) |
 * | `app/<path>` | a file of the application's `assets` folder (`app/settings/default.json`) |
 * | `config/<file>` | a config file (`config/default.json`) |
 * | `node_modules/<package>/<path>` | a file of an installed package, `package.json` among them |
 *
 * Nothing changes while it runs, so it watches nothing.
 */
export class BundledAssetSource implements AssetSource {
  readonly name = 'bundled';
  private readonly _files: ReadonlyMap<string, string | Uint8Array>;

  /** @param files The content of each file by its key: text, or bytes for a binary file. */
  constructor(files: Readonly<Record<string, string | Uint8Array>>) {
    this._files = new Map(Object.entries(files).map(([key, value]) => [this._clean(key), value]));
  }

  locate(packageName: string): string {
    return packageName;
  }

  appLocation(): string {
    return 'app';
  }

  workLocation(): string {
    return '';
  }

  resolve(location: string): string {
    return this._clean(location);
  }

  join(location: string, ...parts: string[]): string {
    return this._clean([location, ...parts].join('/'));
  }

  list(location: string): readonly string[] | undefined {
    const prefix = location === '' ? '' : `${location}/`;
    const names = new Set<string>();
    for (const key of this._files.keys()) {
      if (key.startsWith(prefix)) {
        const [name] = key.slice(prefix.length).split('/');
        if (name !== undefined && name !== '') {
          names.add(name);
        }
      }
    }
    return names.size === 0 ? undefined : [...names];
  }

  readText(location: string): string | undefined {
    const content = this._files.get(location);
    return typeof content === 'string' || content === undefined
      ? content
      : new TextDecoder('utf-8', { ignoreBOM: true }).decode(content);
  }

  readBytes(location: string): Uint8Array | undefined {
    const content = this._files.get(location);
    return typeof content === 'string' ? new TextEncoder().encode(content) : content;
  }

  watch(): undefined {
    return undefined;
  }

  installed(name: string): InstalledPackage | undefined {
    const location = this.join('node_modules', name);
    if (this.list(location) === undefined) {
      return undefined;
    }
    const text = this.readText(this.join(location, 'package.json'));
    const version = text === undefined ? undefined : (JSON.parse(text) as PackageVersion).version;
    return { location, version: typeof version === 'string' ? version : undefined };
  }

  /** A key without empty, `.` and leading or trailing segments. */
  private _clean(key: string): string {
    return key
      .split('/')
      .filter((s) => s !== '' && s !== '.')
      .join('/');
  }
}

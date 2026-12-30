import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import corePackage from '../../package.json' with { type: 'json' };

/**
 * Values the system sets by itself: the application's package, the runtime and the process.
 * The fields of a Node.js process (`nodeVersion`, `pid`, `hostname`) are `undefined` on a runtime
 * without them (an isolate of an edge runtime); `instance` always names the running instance.
 */
export interface SystemInfo {
  /** Package name of the application, e.g. `@yelmer/foobar-service`. */
  readonly name: string | undefined;
  /** The name without its npm scope, e.g. `foobar-service`. */
  readonly serviceName: string | undefined;
  readonly version: string | undefined;
  /** The `description` of the application's package.json. */
  readonly description: string | undefined;
  /**
   * The project group of the application, e.g. `gateway` for `gateway-service` and
   * `gateway-manager`; `undefined` when none is given (see `readProject`). Permissions named
   * `this:<action>` in code stand for `<project>:<action>`.
   */
  readonly project: string | undefined;
  /**
   * The content id of the manifest the application was built with (`sha256:...`), from
   * `dist/leyyo.summary.json`: the one `leyyo sync manifest` publishes for this version.
   * `undefined` when the process does not run from `dist` (the sources, a bundle elsewhere), when
   * the build is of another version, and without a build that writes it.
   */
  readonly manifestDigest: string | undefined;
  /** The version of `@leyyo/core` the process runs on. */
  readonly coreVersion: string | undefined;
  /** The version of Node.js (also given by Bun and Deno); `undefined` without it. */
  readonly nodeVersion: string | undefined;
  /** The operating system (`linux`, `darwin`); `unknown` where the runtime does not say. */
  readonly platform: string;
  /** The processor architecture (`x64`, `arm64`); `unknown` where the runtime does not say. */
  readonly arch: string;
  /** The id of the process; `undefined` without one. */
  readonly pid: number | undefined;
  /** The name of the host (the pod in Kubernetes); `undefined` without one. */
  readonly hostname: string | undefined;
  /**
   * The name of this running instance, never empty: the host name (the pod) where there is one,
   * else an id made once per isolate (`isolate-<8 hex>`). Hub messages and reports name the pod
   * with it.
   */
  readonly instance: string;
  readonly startedAt: Date;
}

/** The fields of a package.json (and of the build's summary) that the system reads. */
interface PackageJson {
  name?: string;
  version?: string;
  description?: string;
  workspaces?: unknown;
  leyyo?: { project?: unknown };
  /** In `dist/leyyo.summary.json`, like the two below. */
  project?: unknown;
  package?: { name?: unknown; version?: unknown };
  manifest?: { digest?: unknown };
}

/** A package.json and its folder. */
interface FoundPackage {
  readonly dir: string;
  readonly json: PackageJson;
}

function readJson(file: string): PackageJson | undefined {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as PackageJson;
  } catch {
    return undefined;
  }
}

/**
 * The application's package.json: the first one upwards from the main script, skipping
 * `node_modules`, so a test runner's own package.json is not taken.
 */
function findPackage(from: string | undefined): FoundPackage | undefined {
  for (let dir = from; dir !== undefined && dir !== dirname(dir); dir = dirname(dir)) {
    if (dir.split(sep).includes('node_modules')) {
      continue;
    }
    const file = join(dir, 'package.json');
    if (existsSync(file)) {
      const json = readJson(file);
      return json === undefined ? undefined : { dir, json };
    }
  }
  return undefined;
}

/** A non-empty trimmed string, else `undefined`. */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/**
 * The project of the monorepo that holds `dir` (`{name}` of `{name}-mono`, the leyyo `mon` rule):
 * the first folder upwards with a `workspaces` field, by its package name without the npm scope,
 * else its folder name. `undefined` outside a monorepo or when its name doesn't end with `-mono`.
 */
function monorepoProjectOf(dir: string): string | undefined {
  for (let at = dir; at !== dirname(at); at = dirname(at)) {
    const json = existsSync(join(at, 'package.json'))
      ? readJson(join(at, 'package.json'))
      : undefined;
    if (json?.workspaces !== undefined) {
      const name = textOf(json.name)?.replace(/^@[^/]+\//, '') ?? basename(at);
      return name.endsWith('-mono') && name.length > 5 ? name.slice(0, -5) : undefined;
    }
  }
  return undefined;
}

/**
 * The project group of the package in `dir`, the first that is given:
 * 1. `leyyo.project` of its package.json, for a package outside a monorepo or another group;
 * 2. the monorepo it is built in: `gateway` for a package of `gateway-mono`;
 * 3. `project` of its `dist/leyyo.summary.json`, written by the build (`@leyyo/build`) beside the
 *    manifest, since a running image has no monorepo. The manifest itself is never read at the
 *    start (decided 2026-12-23).
 */
export function readProject(dir: string): string | undefined {
  const json = readJson(join(dir, 'package.json'));
  return (
    textOf(json?.leyyo?.project) ??
    monorepoProjectOf(dir) ??
    textOf(readJson(join(dir, 'dist', 'leyyo.summary.json'))?.project)
  );
}

/**
 * The digest of the manifest `main` was built with. The build tells only of what runs from it: a
 * process on the sources beside an older `dist`, or a version raised after the build, names none.
 */
function readManifestDigest(found: FoundPackage, main: string): string | undefined {
  const dist = join(found.dir, 'dist');
  if (!main.startsWith(dist + sep)) {
    return undefined;
  }
  const summary = readJson(join(dist, 'leyyo.summary.json'));
  return summary?.package?.name === found.json.name &&
    summary?.package?.version === found.json.version
    ? textOf(summary?.manifest?.digest)
    : undefined;
}

/**
 * When core was loaded. An isolate that reads the clock while it loads gets the epoch (Cloudflare
 * Workers), so the first read of `systemInfo` takes its place there.
 */
const loadedAt = Date.now();

/**
 * The version of `@leyyo/core`, from its package.json: read by the import in the sources, written
 * into the bundle by the build (nothing reads a path relative to a bundled module).
 */
function readCoreVersion(): string | undefined {
  return corePackage.version;
}

/** The host name, or `undefined` where the runtime has none (or `node:os` throws). */
function readHostname(): string | undefined {
  try {
    const name = hostname();
    return name === '' ? undefined : name;
  } catch {
    return undefined;
  }
}

/** The `process` object where the runtime has one. */
function processOf(): NodeJS.Process | undefined {
  return (globalThis as { process?: NodeJS.Process }).process;
}

/**
 * Reads the system values; the package falls back to `npm_package_*` when none is found. A
 * runtime without a process (an isolate) leaves its fields `undefined` and gets a made-up
 * instance name.
 */
export function readSystemInfo(main: string | undefined = processOf()?.argv[1]): SystemInfo {
  const proc = processOf();
  const env = proc?.env ?? {};
  const found = findPackage(main === undefined ? undefined : dirname(main));
  const pkg = found?.json;
  const name = pkg?.name ?? env['npm_package_name'];
  const host = proc === undefined ? undefined : readHostname();
  return Object.freeze({
    name,
    serviceName: name?.replace(/^@[^/]+\//, ''),
    version: pkg?.version ?? env['npm_package_version'],
    description: pkg?.description ?? env['npm_package_description'],
    project: found === undefined ? undefined : readProject(found.dir),
    manifestDigest:
      found === undefined || main === undefined ? undefined : readManifestDigest(found, main),
    coreVersion: readCoreVersion(),
    nodeVersion: proc?.versions.node,
    platform: proc?.platform ?? 'unknown',
    arch: proc?.arch ?? 'unknown',
    pid: proc?.pid,
    hostname: host,
    instance: host ?? `isolate-${randomUUID().slice(0, 8)}`,
    startedAt: new Date(loadedAt > 0 ? loadedAt : Date.now()),
  });
}

/** The values a runtime cannot read itself, given by the application (`runtimeInfo.use`). */
export type SystemInfoValues = Partial<Omit<SystemInfo, 'serviceName'>>;

/**
 * Reads the system values once, on first use rather than when core loads: an edge runtime runs
 * no I/O and has no clock while a module loads, and a value read early would be wrong there.
 * Values the runtime cannot read (the name and version of the application in a bundle, which has
 * no package.json) are given with `use`.
 */
export interface RuntimeInfo {
  /** The system values; read on the first call. */
  read(): SystemInfo;
  /**
   * Gives values instead of reading them; they win over what is read (`serviceName` follows
   * `name`). Call it before the application starts; a later call replaces the values read.
   * @example runtimeInfo.use({ name: '@acme/orders', version: '1.4.0' });
   */
  use(values: SystemInfoValues): void;
  /** Forgets the values read and given. Only for tests. */
  $testReset(): void;
}

class RuntimeInfoImpl implements RuntimeInfo {
  private _info: SystemInfo | undefined;
  private _given: SystemInfoValues = {};

  read(): SystemInfo {
    if (this._info === undefined) {
      const read = readSystemInfo();
      const name = this._given.name ?? read.name;
      this._info = Object.freeze({
        ...read,
        ...this._given,
        serviceName: name?.replace(/^@[^/]+\//, ''),
      });
    }
    return this._info;
  }

  use(values: SystemInfoValues): void {
    this._given = { ...this._given, ...values };
    this._info = undefined;
  }

  $testReset(): void {
    this._info = undefined;
    this._given = {};
  }
}

/** The system values of the process, read on first use: `runtimeInfo.read().version`. */
export const runtimeInfo: RuntimeInfo = new RuntimeInfoImpl();

/** A view of `runtimeInfo.read()`: each field is read on its first use, not when core loads. */
class SystemInfoView implements SystemInfo {
  get name(): string | undefined {
    return runtimeInfo.read().name;
  }
  get serviceName(): string | undefined {
    return runtimeInfo.read().serviceName;
  }
  get version(): string | undefined {
    return runtimeInfo.read().version;
  }
  get description(): string | undefined {
    return runtimeInfo.read().description;
  }
  get project(): string | undefined {
    return runtimeInfo.read().project;
  }
  get manifestDigest(): string | undefined {
    return runtimeInfo.read().manifestDigest;
  }
  get coreVersion(): string | undefined {
    return runtimeInfo.read().coreVersion;
  }
  get nodeVersion(): string | undefined {
    return runtimeInfo.read().nodeVersion;
  }
  get platform(): string {
    return runtimeInfo.read().platform;
  }
  get arch(): string {
    return runtimeInfo.read().arch;
  }
  get pid(): number | undefined {
    return runtimeInfo.read().pid;
  }
  get hostname(): string | undefined {
    return runtimeInfo.read().hostname;
  }
  get instance(): string {
    return runtimeInfo.read().instance;
  }
  get startedAt(): Date {
    return runtimeInfo.read().startedAt;
  }
  /** The values as a plain object, for logs and JSON. */
  toJSON(): SystemInfo {
    return runtimeInfo.read();
  }
}

/** The system values of this process, read on first use (see `runtimeInfo`). */
export const systemInfo: SystemInfo = new SystemInfoView();

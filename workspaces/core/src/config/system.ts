import { existsSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Values the system sets by itself: the application's package, Node.js and the process. */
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
  /** The version of `@leyyo/core` the process runs on. */
  readonly coreVersion: string | undefined;
  readonly nodeVersion: string;
  readonly platform: string;
  readonly arch: string;
  readonly pid: number;
  readonly hostname: string;
  readonly startedAt: Date;
}

/** The fields of a package.json (and of the manifest) that the system reads. */
interface PackageJson {
  name?: string;
  version?: string;
  description?: string;
  workspaces?: unknown;
  leyyo?: { project?: unknown };
  /** In `dist/leyyo.manifest.json`. */
  project?: unknown;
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
 * 3. `project` of its `dist/leyyo.manifest.json`, written by the build (`@leyyo/build`), since a
 *    running image has no monorepo.
 */
export function readProject(dir: string): string | undefined {
  const json = readJson(join(dir, 'package.json'));
  return (
    textOf(json?.leyyo?.project) ??
    monorepoProjectOf(dir) ??
    textOf(readJson(join(dir, 'dist', 'leyyo.manifest.json'))?.project)
  );
}

const startedAt = new Date();

/** The version of `@leyyo/core`: its package.json, two folders above this file (`src/config`, `dist/config`). */
function readCoreVersion(): string | undefined {
  try {
    const file = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json');
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string };
    return pkg.name === '@leyyo/core' ? pkg.version : undefined;
  } catch {
    return undefined;
  }
}

/** Reads the system values; the package falls back to `npm_package_*` when none is found. */
export function readSystemInfo(main: string | undefined = process.argv[1]): SystemInfo {
  const found = findPackage(main === undefined ? undefined : dirname(main));
  const pkg = found?.json;
  const name = pkg?.name ?? process.env['npm_package_name'];
  return Object.freeze({
    name,
    serviceName: name?.replace(/^@[^/]+\//, ''),
    version: pkg?.version ?? process.env['npm_package_version'],
    description: pkg?.description ?? process.env['npm_package_description'],
    project: found === undefined ? undefined : readProject(found.dir),
    coreVersion: readCoreVersion(),
    nodeVersion: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid,
    hostname: hostname(),
    startedAt,
  });
}

/** The system values of this process. */
export const systemInfo: SystemInfo = readSystemInfo();

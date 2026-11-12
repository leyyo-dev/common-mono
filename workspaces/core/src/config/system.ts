import { existsSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, join, sep } from 'node:path';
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
  /** The version of `@leyyo/core` the process runs on. */
  readonly coreVersion: string | undefined;
  readonly nodeVersion: string;
  readonly platform: string;
  readonly arch: string;
  readonly pid: number;
  readonly hostname: string;
  readonly startedAt: Date;
}

/**
 * The application's package.json: the first one upwards from the main script, skipping
 * `node_modules`, so a test runner's own package.json is not taken.
 */
/** The fields of a package.json that the system reads. */
interface PackageJson {
  name?: string;
  version?: string;
  description?: string;
}

function findPackage(from: string | undefined): PackageJson | undefined {
  for (let dir = from; dir !== undefined && dir !== dirname(dir); dir = dirname(dir)) {
    if (dir.split(sep).includes('node_modules')) {
      continue;
    }
    const file = join(dir, 'package.json');
    if (existsSync(file)) {
      try {
        return JSON.parse(readFileSync(file, 'utf8')) as PackageJson;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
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
  const pkg = findPackage(main === undefined ? undefined : dirname(main));
  const name = pkg?.name ?? process.env['npm_package_name'];
  return Object.freeze({
    name,
    serviceName: name?.replace(/^@[^/]+\//, ''),
    version: pkg?.version ?? process.env['npm_package_version'],
    description: pkg?.description ?? process.env['npm_package_description'],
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

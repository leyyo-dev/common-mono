import { DeveloperError } from '../errors/base.error.ts';
import type { AssetSource } from '../registry/asset-source.ts';
import { packageAssets } from '../registry/package-assets.ts';
import { flattenConfig, type ConfigSource } from './engine.ts';

/** Options of `envSource`. */
export interface EnvSourceOptions {
  /** The variables; `process.env` by default (tests pass their own). */
  readonly env?: Record<string, string | undefined>;
  /** Keys ignore case; true on Windows by default, where environment keys do. */
  readonly caseInsensitive?: boolean;
}

/**
 * Environment variables as a config source. `clear` deletes keys after a successful load (every
 * spelling of a key when keys ignore case), so child processes and dumps never see them.
 */
export function envSource(options: EnvSourceOptions = {}): ConfigSource {
  const env = options.env ?? process.env;
  const isCaseInsensitive = options.caseInsensitive ?? process.platform === 'win32';
  const spellings = (key: string): string[] =>
    isCaseInsensitive
      ? Object.keys(env).filter((k) => k.toUpperCase() === key.toUpperCase())
      : Object.hasOwn(env, key)
        ? [key]
        : [];
  return {
    name: 'env',
    keys: () => Object.keys(env).map((k) => (isCaseInsensitive ? k.toUpperCase() : k)),
    get: (key) => {
      const [found] = spellings(key);
      return found === undefined ? undefined : env[found];
    },
    clear: (keys) => {
      for (const key of keys) {
        for (const spelling of spellings(key)) {
          Reflect.deleteProperty(env, spelling);
        }
      }
    },
  };
}

/** Options of `fileSource`. */
export interface FileSourceOptions {
  /**
   * Folder of the files, a location of `source`; `config` under the working directory by default
   * (the key `config` of a bundle).
   */
  readonly dir?: string;
  /** Where the files are read from; the asset source of `packageAssets` by default. */
  readonly source?: AssetSource;
  /** The environment whose file is read after `default.json`, e.g. `production`. */
  readonly environment?: string;
  /** Variables for `${VAR}` in values; `process.env` by default. */
  readonly env?: Record<string, string | undefined>;
}

const VAR = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/**
 * The environment whose config file is read: `DEPLOY_ENV`, else `NODE_ENV`; a blank value is
 * unset, so `DEPLOY_ENV=` never hides `NODE_ENV`.
 */
export function deployEnvironment(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  for (const value of [env['DEPLOY_ENV'], env['NODE_ENV']]) {
    if (value !== undefined && value.trim() !== '') {
      return value.trim();
    }
  }
  return undefined;
}

/**
 * JSON files as a config source: `<dir>/default.json`, then `<dir>/<environment>.json` (later
 * wins); missing files are skipped. They have the config server's shape, by section path and
 * key: `{ "mrp.work-orders": { "timeout": 34 } }` fills the `@ConfigKey` fields of the section
 * with that path (a flat value, `{ "DB_HOST": "db" }`, is an environment key). JSON types are
 * kept (lists are arrays); `${VAR}` in strings is replaced from the environment.
 * @throws {DeveloperError} `leyyo.core.config.invalid-file` for a file that is not valid JSON or
 * that names an unknown variable.
 */
export function fileSource(options: FileSourceOptions = {}): ConfigSource {
  const source = options.source ?? packageAssets.source;
  const dir = options.dir ?? source.join(source.workLocation(), 'config');
  const env = options.env ?? process.env;
  const values = new Map<string, unknown>();
  const files = [
    'default.json',
    ...(options.environment === undefined ? [] : [`${options.environment}.json`]),
  ];
  for (const file of files) {
    const path = source.join(dir, file);
    const text = source.readText(path);
    if (text === undefined) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      throw DeveloperError.from(e, `Config file ${file} is not valid JSON`, {
        $code: 'leyyo.core.config.invalid-file',
        file,
        hint: 'Config files are read as JSON at start; a file that does not parse stops the load.',
        fix: `Correct the JSON of ${path} (the cause gives the position); no comments or trailing commas.`,
      });
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new DeveloperError(
        'leyyo.core.config.invalid-file',
        `Config file ${file} must be an object of sections`,
        {
          file,
          hint: 'A config file holds sections by their path, or flat environment keys, so its top level is an object.',
          fix: `Write ${path} as { "mrp.work-orders": { "timeout": 34 } } or { "DB_HOST": "db" }.`,
        },
      );
    }
    for (const [key, value] of flattenConfig(parsed as Record<string, unknown>)) {
      values.set(key, value);
    }
  }
  for (const [key, value] of values) {
    if (typeof value === 'string') {
      values.set(
        key,
        value.replace(VAR, (_all, name: string) => {
          const replacement = env[name];
          if (replacement === undefined) {
            throw new DeveloperError(
              'leyyo.core.config.invalid-file',
              `${key} refers to \${${name}}, which is not set`,
              {
                key,
                variable: name,
                hint: '${VAR} in a config file is replaced from the environment at start; a variable that is not set has no value.',
                fix: `Set ${name} in the environment (or .env), or write the value of ${key} without \${${name}}.`,
              },
            );
          }
          return replacement;
        }),
      );
    }
  }
  return {
    name: 'file',
    keys: () => values.keys(),
    get: (key) => values.get(key),
  };
}

import { DeveloperError } from '../errors/base.error.ts';
import { injectableDef } from '../di/container.ts';
import type { LazyRef } from '../di/token.ts';
import { definePipe } from '../pipeline/rules.ts';
import { builtin } from '../registry/builtins.ts';
import { setFqn } from '../registry/fqn.ts';
import { registry, type AnyClass, type UniversalDecorator } from '../registry/registry.ts';

/** How `@ConfigKey()` turns a field's name into its key: `maxBatch` as is, or `max-batch`... */
export const ConfigKeyCaseItems = ['as-is', 'kebab', 'snake', 'upper-snake'] as const;
/** One of `ConfigKeyCaseItems`. */
export type ConfigKeyCase = (typeof ConfigKeyCaseItems)[number];

/** Options of `@Config`. */
export interface ConfigOptions {
  /**
   * Prefix of the section's environment keys, UPPER_SNAKE_CASE: `DB` gives `DB_HOST`,
   * `DB_POOL_SIZE`. Empty only for the built-in common section.
   */
  readonly prefix: string;
  /** `<PREFIX>=off` turns the whole section off: nothing is read, `config.isEnabled` is false. */
  readonly switchable?: boolean;
  /**
   * The section's name in a config server and in JSON config files: the root key of
   * `{ "mrp.work-orders": { "timeout": 34 } }`. Its `@ConfigKey` fields are the keys below it.
   * Never derived from `prefix`; without it, the section is read from the environment only.
   */
  readonly path?: string;
  /** How `@ConfigKey()` without a name turns field names into keys; `config.configure` by default. */
  readonly keyCase?: ConfigKeyCase;
}

/** Options of `@Secret`. */
export interface SecretOptions {
  /** Removes the key from the environment after a successful load; true by default. */
  readonly clearEnv?: boolean;
}

/** Decides from the read value whether `@ClearEnv` removes the key. */
export type ClearEnvCheck = (value: unknown) => boolean;

/** A config section class, created by the engine without arguments. */
export type ConfigClass<T = unknown> = new () => T;

const RESERVED_PREFIXES = ['NODE', 'NPM', 'YARN', 'PNPM'];
const PREFIX = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;
/** A key of a config server: letters, digits, `_` and `-`; the path of a section may have dots. */
const KEY = /^[A-Za-z][A-Za-z0-9_-]*$/;
const PATH = /^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z][A-Za-z0-9_-]*)*$/;

const configDef = builtin('leyyo.core.Config', () =>
  registry.define<ConfigOptions>({
    fqn: 'leyyo.core.Config',
    targets: ['class'],
    inherit: 'none',
    tags: ['config'],
    stereotype: 'config',
    validate(options) {
      const { prefix, path, keyCase } = options;
      if (prefix !== '' && (!PREFIX.test(prefix) || RESERVED_PREFIXES.includes(prefix))) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-prefix',
          `Config prefix "${prefix}" must be UPPER_SNAKE_CASE and not one of ${RESERVED_PREFIXES.join(', ')}`,
          { prefix },
        );
      }
      if (path !== undefined && !PATH.test(path)) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-path',
          `Config path "${path}" must be names (letters, digits, _ and -) separated by dots`,
          { path },
        );
      }
      if (keyCase !== undefined && !(ConfigKeyCaseItems as readonly string[]).includes(keyCase)) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-key-case',
          `keyCase must be one of ${ConfigKeyCaseItems.join(', ')}`,
          { keyCase },
        );
      }
    },
  }),
);

/**
 * Declares a config section: a DTO whose `@Field`s are read from the config sources under
 * `<prefix>_<FIELD>` keys, e.g.
 * `@Config(FQN.of('Db'), { prefix: 'DB' }) class DbConfig { @Field('text') host!: string }`.
 */
export const Config = configDef.factory(
  (fqn: string, options: ConfigOptions): UniversalDecorator =>
    (value, context) => {
      configDef.decorate(options)(value, context);
      context.addInitializer(function (this: unknown) {
        setFqn(this as object, fqn);
      });
    },
);

/** Options of a config section, inherited ones included; `undefined` for other classes. */
export function configOptionsOf(cls: AnyClass): ConfigOptions | undefined {
  const [entry] = registry.decoratorsOf(cls, { def: configDef });
  return entry?.options as ConfigOptions | undefined;
}

/**
 * Config section classes the registry knows.
 * @internal
 */
export function configClasses(): readonly AnyClass[] {
  return registry.classesBy(configDef);
}

/**
 * A second copy of a section under its own FQN and prefix, e.g. a replica database:
 * `const ReplicaDbConfig = forkConfig(DbConfig, FQN.of('ReplicaDb'), { prefix: 'DB_REPLICA' })`.
 */
export function forkConfig<T>(
  base: ConfigClass<T>,
  fqn: string,
  options: ConfigOptions,
): ConfigClass<T> {
  const Forked = class extends (base as unknown as new () => object) {};
  Object.defineProperty(Forked, 'name', {
    value: fqn.slice(fqn.lastIndexOf('.') + 1),
    configurable: true,
  });
  setFqn(Forked, fqn);
  registry.assign(Forked, configDef, options);
  return Forked as unknown as ConfigClass<T>;
}

/**
 * Marks a field as a secret: masked in logs (like `@Pii`), never shown in reports or errors,
 * not changed by OTA (only by a rotation), and removed from the environment after a successful
 * load unless `clearEnv` is false.
 */
export const Secret = definePipe<SecretOptions | undefined>({
  fqn: 'leyyo.core.Secret',
  mode: 'log',
  scopes: ['self'],
  transform: (value) => (value === undefined || value === null ? value : '***'),
  // Read from input, never sent out.
  properties: { 'json-schema': () => ({ writeOnly: true }) },
});

/** Changes a value that OTA brings before it is checked; a throw refuses the change. */
export type OtaTransform = (next: unknown, current: unknown) => unknown;

/** Options of `@ConfigKey`. */
export interface ConfigKeyOptions {
  /** The key below the section's path; the field's name (in the section's `keyCase`) by default. */
  readonly name?: string;
  /**
   * False: the config server gives the value at the start, but OTA never changes it (connection
   * settings that need a restart). True by default.
   */
  readonly ota?: boolean;
  /** Runs on a value OTA brings, before its type and validators: clamp it, normalize it, refuse it. */
  readonly otaTransform?: OtaTransform;
}

const configKeyDef = builtin('leyyo.core.ConfigKey', () =>
  registry.define<ConfigKeyOptions>({
    fqn: 'leyyo.core.ConfigKey',
    targets: ['field', 'accessor'],
    tags: ['config'],
    validate(options) {
      if (options.name !== undefined && !KEY.test(options.name)) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-key',
          `Config key "${options.name}" must be letters, digits, _ and -, without dots`,
          { key: options.name },
        );
      }
    },
  }),
);

/**
 * Makes the field part of the config server: read under the section's path
 * (`{ "mrp.work-orders": { "timeout": 34 } }`) and changeable while running through OTA
 * (unless `ota: false`). `@ConfigKey()` takes the field's name in the section's `keyCase`;
 * `@ConfigKey('max-batch')` gives the key itself. Fields without it are read from the
 * environment and the files only.
 */
export const ConfigKey = configKeyDef.factory(
  (nameOrOptions?: string | ConfigKeyOptions, options: ConfigKeyOptions = {}) =>
    configKeyDef.decorate(
      typeof nameOrOptions === 'string'
        ? { ...options, name: nameOrOptions }
        : (nameOrOptions ?? {}),
    ),
);

/**
 * The key of a field name in a key case.
 * @internal
 */
export function keyOfName(name: string, keyCase: ConfigKeyCase): string {
  if (keyCase === 'as-is') {
    return name;
  }
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter((w) => w !== '')
    .map((w) => w.toLowerCase());
  switch (keyCase) {
    case 'kebab':
      return words.join('-');
    case 'snake':
      return words.join('_');
    case 'upper-snake':
      return words.join('_').toUpperCase();
  }
}

const clearEnvDef = builtin('leyyo.core.ClearEnv', () =>
  registry.define<ClearEnvCheck | undefined>({
    fqn: 'leyyo.core.ClearEnv',
    targets: ['field'],
    tags: ['config'],
  }),
);

/**
 * Removes the field's key from the environment after a successful load (always, or when `check`
 * returns true for the read value), so child processes and dumps never see it.
 */
export const ClearEnv = clearEnvDef.factory((check?: ClearEnvCheck) => clearEnvDef.decorate(check));

const onConfigChangeDef = builtin('leyyo.core.OnConfigChange', () =>
  registry.define<AnyClass | LazyRef<AnyClass>>({
    fqn: 'leyyo.core.OnConfigChange',
    targets: ['method'],
    category: 'lifecycle',
    repeat: 'multiple',
    requiresClass: [injectableDef],
  }),
);

/**
 * Calls the method with `(next, previous)` when the section changes (OTA or a rotation); a throw
 * rolls the change back. Only in `@Injectable` classes.
 */
export const OnConfigChange = onConfigChangeDef.factory((section: AnyClass | LazyRef<AnyClass>) =>
  onConfigChangeDef.decorate(section),
);

/**
 * Config markers of a section field.
 * @internal
 */
export interface FieldMarks {
  readonly isSecret: boolean;
  readonly clearEnv: boolean | ClearEnvCheck;
  /** `@ConfigKey` of the field, if it has one. */
  readonly configKey: ConfigKeyOptions | undefined;
}

/**
 * The config markers of a field.
 * @internal
 */
export function fieldMarks(cls: AnyClass, member: string): FieldMarks {
  const entries = registry.decoratorsOf(cls, { member });
  const secret = entries.find((e) => e.def.isA(registry.get(Secret)));
  const clear = entries.find((e) => e.def.isA(clearEnvDef));
  const isSecret = secret !== undefined;
  const secretClears =
    isSecret && (secret.options as SecretOptions | undefined)?.clearEnv !== false;
  return {
    isSecret,
    clearEnv:
      clear === undefined ? secretClears : ((clear.options as ClearEnvCheck | undefined) ?? true),
    configKey: entries.find((e) => e.def.isA(configKeyDef))?.options as
      ConfigKeyOptions | undefined,
  };
}

/**
 * Methods of a class that listen to a section, with the section they listen to.
 * @internal
 */
export function changeHooksOf(
  cls: AnyClass,
): readonly { readonly member: string; readonly section: AnyClass | LazyRef<AnyClass> }[] {
  return registry
    .decoratorsOf(cls, { def: onConfigChangeDef })
    .flatMap((e) =>
      e.member === undefined
        ? []
        : [{ member: e.member, section: e.options as AnyClass | LazyRef<AnyClass> }],
    );
}

/**
 * Definition of `@OnConfigChange`.
 * @internal
 */
export const onConfigChangeDefinition = onConfigChangeDef;

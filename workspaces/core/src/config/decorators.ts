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
  /**
   * `config.load()` skips the section; it is built when it is first read (`config.get`,
   * `config.isEnabled`), so its required keys are asked for only by the code that uses it, e.g.
   * the config of a driver that an application may also set up from code. A fork keeps it unless
   * its own options say otherwise.
   */
  readonly onDemand?: boolean;
  /**
   * A prefix whose keys every field falls back to, after its own key and its `@Alias` keys: a
   * fork for a driver built on another driver reads `VECTOR_PG_HOST`, then `SQL_PG_HOST` with
   * `fallback: 'SQL_PG'`. Never for `@Secret` fields; not followed further.
   */
  readonly fallback?: string;
  /**
   * Checks the whole section after its types and rules, at the load and before a change while
   * running: false (or a throw) refuses the values, e.g. `(v) => v['min'] <= v['max']`.
   */
  readonly validate?: (values: Readonly<Record<string, unknown>>) => boolean;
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

/**
 * Where a config section is found: its FQN, the class itself, or an arrow returning the class
 * (for import cycles). `config.classOf(ref)` resolves it.
 */
export type ConfigRef<T = unknown> = string | ConfigClass<T> | (() => ConfigClass<T>);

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
      const { prefix, path, keyCase, fallback } = options;
      if (prefix !== '' && (!PREFIX.test(prefix) || RESERVED_PREFIXES.includes(prefix))) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-prefix',
          `Config prefix "${prefix}" must be UPPER_SNAKE_CASE and not one of ${RESERVED_PREFIXES.join(', ')}`,
          {
            prefix,
            hint: 'The prefix starts every environment key of the section (DB gives DB_HOST); NODE, NPM, YARN and PNPM belong to the tools.',
            fix: "Give an UPPER_SNAKE_CASE prefix of your own: @Config(FQN.of('Db'), { prefix: 'DB' }).",
          },
        );
      }
      if (fallback !== undefined && (!PREFIX.test(fallback) || fallback === prefix)) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-fallback',
          `Config fallback "${fallback}" must be UPPER_SNAKE_CASE and not the section's own prefix`,
          {
            prefix,
            fallback,
            hint: "A fallback is another section's prefix whose keys a field reads after its own; its own prefix would read the same keys again.",
            fix: `Name the prefix of the section to fall back to, e.g. { prefix: '${prefix}', fallback: 'SQL_PG' }, or leave fallback out.`,
          },
        );
      }
      if (path !== undefined && !PATH.test(path)) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-path',
          `Config path "${path}" must be names (letters, digits, _ and -) separated by dots`,
          {
            path,
            hint: 'The path is the root key of the section in a config server and in JSON config files.',
            fix: "Write names of letters, digits, _ and - joined by dots: { path: 'mrp.work-orders' }.",
          },
        );
      }
      if (keyCase !== undefined && !(ConfigKeyCaseItems as readonly string[]).includes(keyCase)) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-key-case',
          `keyCase must be one of ${ConfigKeyCaseItems.join(', ')}`,
          {
            keyCase,
            hint: '@ConfigKey() without a name turns field names into keys with one of the known cases.',
            fix: `Use one of ${ConfigKeyCaseItems.map((i) => `'${i}'`).join(', ')}, or leave keyCase out for the default of config.configure.`,
          },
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
 * The fork keeps the fields with their markers (`@Secret`, `@Alias`, ...) and the base's
 * `onDemand`, unless `options` gives its own.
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
  const onDemand = options.onDemand ?? configOptionsOf(base)?.onDemand;
  registry.assign(Forked, configDef, onDemand === undefined ? options : { ...options, onDemand });
  return Forked as unknown as ConfigClass<T>;
}

/** An environment key: letters, digits and `_`, not starting with a digit. */
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

const aliasDef = builtin('leyyo.core.Alias', () =>
  registry.define<readonly string[]>({
    fqn: 'leyyo.core.Alias',
    targets: ['field', 'accessor'],
    tags: ['config'],
    validate(names) {
      if (names.length === 0) {
        throw new DeveloperError(
          'leyyo.core.config.empty-alias',
          '@Alias needs at least one environment key',
          {
            hint: '@Alias lists the other environment keys a field is read from; without a key it does nothing.',
            fix: "Give the keys: @Alias('PGHOST'), or remove the @Alias.",
          },
        );
      }
      for (const name of names) {
        if (!ENV_KEY.test(name)) {
          throw new DeveloperError(
            'leyyo.core.config.invalid-alias',
            `Alias "${name}" must be an environment key: letters, digits and _`,
            {
              alias: name,
              hint: 'An alias is a full environment key, read as it is, without the prefix or path of the section.',
              fix: "Use letters, digits and _, not starting with a digit: @Alias('PG_HOST').",
            },
          );
        }
      }
      const repeated = names.find((name, index) => names.indexOf(name) !== index);
      if (repeated !== undefined) {
        throw new DeveloperError(
          'leyyo.core.config.repeated-alias',
          `Alias "${repeated}" is given twice`,
          {
            alias: repeated,
            hint: 'The aliases of a field are read in order; a key given twice is read twice and is a typo.',
            fix: `Give ${repeated} once in the @Alias of the field.`,
          },
        );
      }
    },
  }),
);

/**
 * Other environment keys of a field, read in order when the field's own key (`<PREFIX>_<FIELD>`)
 * is not set: `@Alias('PGHOST')`, `@Alias('PG_STATEMENT_TIMEOUT_MS', 'DB_TIMEOUT_MS')`. Each is a
 * full key, without the section's prefix, and may be shared by several fields or be another
 * field's own key. Aliases are not followed further, and they are read from the environment and
 * file sources by key, never under a section's path. A `@Secret` field has no aliases, and no
 * alias names the key of a `@Secret` field: secrets never move through aliases.
 */
export const Alias = aliasDef.factory((...names: string[]) => aliasDef.decorate(names));

/**
 * Marks a field as a secret: masked in logs (like `@Pii`), never shown in reports or errors,
 * never changed while running (only by a rotation of a config package), and removed from the
 * environment after a successful load unless `clearEnv` is false.
 */
export const Secret = definePipe<SecretOptions | undefined>({
  fqn: 'leyyo.core.Secret',
  mode: 'log',
  scopes: ['self'],
  transform: (value) => (value === undefined || value === null ? value : '***'),
  // Read from input, never sent out.
  properties: { 'json-schema': () => ({ writeOnly: true }) },
});

/** Options of `@ConfigKey`. */
export interface ConfigKeyOptions {
  /** The key below the section's path; the field's name (in the section's `keyCase`) by default. */
  readonly name?: string;
  /**
   * Checks the field's value after its type and rules, at the load and before a change while
   * running: false (or a throw) refuses it, e.g. `(v) => Number(v) <= 120`.
   */
  readonly validate?: (value: unknown) => boolean;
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
          {
            key: options.name,
            hint: "A config key is one name below the section's path; dots would make it a deeper path.",
            fix: "Use letters, digits, _ and -: @ConfigKey('max-batch'); put a deeper level into the section's path.",
          },
        );
      }
    },
  }),
);

/**
 * Makes the field part of the config server: read under the section's path
 * (`{ "mrp.work-orders": { "timeout": 34 } }`). `@ConfigKey()` takes the field's name in the
 * section's `keyCase`; `@ConfigKey('max-batch')` gives the key itself. Fields without it are read
 * from the environment and the files only. It may change while running only when someone listens
 * to it (`config.onChange`, `@OnConfigChange`) and a config package applies changes.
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

const sealedDef = builtin('leyyo.core.Sealed', () =>
  registry.define({
    fqn: 'leyyo.core.Sealed',
    targets: ['field', 'accessor'],
    tags: ['config'],
  }),
);

/**
 * Marks a field that never changes while running, such as the connection fields of a data
 * source: a change that names it is dropped, and listening to it is a developer error. Its value
 * still comes from the sources at the start. A field may be both sealed and secret.
 */
export const Sealed = sealedDef.factory(() => sealedDef.decorate());

/** Options of `@OnConfigChange`: the section, and the field when it listens to one. */
interface OnConfigChangeOptions {
  readonly section: AnyClass | LazyRef<AnyClass>;
  readonly field: string | undefined;
}

const onConfigChangeDef = builtin('leyyo.core.OnConfigChange', () =>
  registry.define<OnConfigChangeOptions>({
    fqn: 'leyyo.core.OnConfigChange',
    targets: ['method'],
    category: 'lifecycle',
    repeat: 'multiple',
    requiresClass: [injectableDef],
  }),
);

/**
 * Listens to changes of a section (`@Config` or `@Settings`) while running, like
 * `config.onChange`: on the section the method takes the changed fields
 * (`{ field: { previous, next } }`) and opens every field that is neither sealed nor secret; on
 * one field (`@OnConfigChange(DbConfig, 'poolSize')`) it takes `(next, previous)` and opens that
 * field. Only a config package applies changes; without one, values stay as loaded. A throw rolls
 * the change back. Only in `@Injectable` classes.
 */
export const OnConfigChange = onConfigChangeDef.factory(
  (section: AnyClass | LazyRef<AnyClass>, field?: string) =>
    onConfigChangeDef.decorate({ section, field }),
);

/**
 * Config markers of a section field.
 * @internal
 */
export interface FieldMarks {
  readonly isSecret: boolean;
  readonly isSealed: boolean;
  readonly clearEnv: boolean | ClearEnvCheck;
  /** `@ConfigKey` of the field, if it has one. */
  readonly configKey: ConfigKeyOptions | undefined;
  /** `@Alias` keys of the field, in order; empty without it. */
  readonly aliases: readonly string[];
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
    isSealed: entries.some((e) => e.def.isA(sealedDef)),
    clearEnv:
      clear === undefined ? secretClears : ((clear.options as ClearEnvCheck | undefined) ?? true),
    configKey: entries.find((e) => e.def.isA(configKeyDef))?.options as
      ConfigKeyOptions | undefined,
    aliases:
      (entries.find((e) => e.def.isA(aliasDef))?.options as readonly string[] | undefined) ?? [],
  };
}

/**
 * Methods of a class that listen to a section, with the section and the field they listen to.
 * @internal
 */
export function changeHooksOf(cls: AnyClass): readonly {
  readonly member: string;
  readonly section: AnyClass | LazyRef<AnyClass>;
  readonly field: string | undefined;
}[] {
  return registry.decoratorsOf(cls, { def: onConfigChangeDef }).flatMap((e) => {
    const options = e.options as OnConfigChangeOptions;
    return e.member === undefined
      ? []
      : [{ member: e.member, section: options.section, field: options.field }];
  });
}

/**
 * Definition of `@OnConfigChange`.
 * @internal
 */
export const onConfigChangeDefinition = onConfigChangeDef;

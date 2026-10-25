import { DeveloperError } from '../errors/base.error.ts';
import { injectableDef } from '../di/container.ts';
import type { LazyRef } from '../di/token.ts';
import { definePipe } from '../pipeline/rules.ts';
import { builtin } from '../registry/builtins.ts';
import { setFqn } from '../registry/fqn.ts';
import { registry, type AnyClass, type UniversalDecorator } from '../registry/registry.ts';

/** Options of `@Config`. */
export interface ConfigOptions {
  /**
   * Prefix of the section's keys, UPPER_SNAKE_CASE: `DB` gives `DB_HOST`, `DB_POOL_SIZE`. Empty
   * only for the built-in common section.
   */
  readonly prefix: string;
  /** `<PREFIX>=off` turns the whole section off: nothing is read, `config.isEnabled` is false. */
  readonly switchable?: boolean;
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

const configDef = builtin('leyyo.core.Config', () =>
  registry.define<ConfigOptions>({
    fqn: 'leyyo.core.Config',
    targets: ['class'],
    inherit: 'none',
    tags: ['config'],
    validate(options) {
      const { prefix } = options;
      if (prefix !== '' && (!PREFIX.test(prefix) || RESERVED_PREFIXES.includes(prefix))) {
        throw new DeveloperError(
          'leyyo.core.config.invalid-prefix',
          `Config prefix "${prefix}" must be UPPER_SNAKE_CASE and not one of ${RESERVED_PREFIXES.join(', ')}`,
          { prefix },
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
  transform: (value) => (value === undefined || value === null ? value : '***'),
});

const otaDef = builtin('leyyo.core.Ota', () =>
  registry.define({ fqn: 'leyyo.core.Ota', targets: ['field'], tags: ['config'] }),
);

/** Lets OTA change the field while the application runs; other fields are fixed after the load. */
export const Ota = otaDef.factory(() => otaDef.decorate());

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
  readonly isOta: boolean;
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
    isOta: entries.some((e) => e.def.isA(otaDef)),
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

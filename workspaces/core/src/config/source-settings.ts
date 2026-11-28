import { DeveloperError } from '../errors/base.error.ts';
import { getFqn } from '../registry/fqn.ts';
import type { AnyClass } from '../registry/registry.ts';
import { configOptionsOf, forkConfig, type ConfigClass, type ConfigRef } from './decorators.ts';
import { config } from './engine.ts';

/**
 * Where a named instance of a data source (a SQL connection, a cache, ...) takes its settings
 * from: the options themselves, or the config section to read them from once the config is
 * loaded. Made by `.configure(...)` of the data source's setup (the leyyo `dsr` rule).
 */
export type SourceSettings<O extends object, C extends object> =
  | { readonly options: O; readonly own?: ConfigClass<C> }
  | {
      /** What `.configure(...)` was given. */
      readonly ref: ConfigRef<C>;
      /** The driver's own config class, which the reference must name. */
      readonly own: ConfigClass<C>;
      /** The section read: the driver's own, or its fork for a named instance. */
      readonly section: ConfigClass<C>;
    };

/**
 * Who asks, for the params of the errors (`leyyo.core.config.no-config`,
 * `leyyo.core.config.wrong-config`): the area and the instance name.
 */
export interface SourceOwner {
  /** The area of the data source, e.g. `sql`, `cache`. */
  readonly area: string;
  /** The name of the instance. */
  readonly name: string;
}

/** Turns what `.configure(...)` takes into settings, and settings into values. */
export interface SourceSettingsTool {
  /**
   * The settings of a value of `.configure(...)`: an object is the options; a reference names the
   * driver's config, read under the instance's name. The default name reads the driver's own
   * section; another name reads a fork of it, made once, with the name added to the prefix
   * (`SQL_POSTGRES_REPORTS_*`) and the FQN, so its keys are known before the load. The section of
   * a reference is demanded (`config.$leyyo.demand`): the start builds it before the first driver
   * opens, together with every other section, so one `ConfigLoadError` names every missing key of
   * every driver.
   * @throws {DeveloperError} `leyyo.core.config.no-config` (the area in params) for a reference to a
   * driver without a config.
   */
  of<O extends object, C extends object>(
    value: O | ConfigRef<C>,
    own: ConfigClass<C> | undefined,
    owner: SourceOwner,
    defaultName: string,
  ): SourceSettings<O, C>;
  /**
   * The values of settings: the options as they are, or the section's values (a `C`), read after
   * the config is loaded.
   * @throws {DeveloperError} `leyyo.core.config.wrong-config` (the area in params) when the reference
   * names another section,
   * {ConfigLoadError} when the section's values are missing or wrong.
   */
  read<O extends object, C extends object>(
    settings: SourceSettings<O, C>,
    owner: SourceOwner,
  ): { readonly options: O } | { readonly config: C };
}

class SourceSettingsToolImpl implements SourceSettingsTool {
  // One fork per driver config and instance name, so a name read again finds the same section.
  private readonly _forks = new Map<AnyClass, Map<string, AnyClass>>();

  of<O extends object, C extends object>(
    value: O | ConfigRef<C>,
    own: ConfigClass<C> | undefined,
    owner: SourceOwner,
    defaultName: string,
  ): SourceSettings<O, C> {
    if (typeof value === 'object') {
      // The driver's config class, kept so the hooks know which fields are secrets.
      return own === undefined ? { options: value } : { options: value, own };
    }
    if (own === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.no-config',
        `The ${owner.area} driver of ${owner.name} has no config; give .configure(...) its options`,
        {
          area: owner.area,
          name: owner.name,
          hint: 'A config reference is read from the config section of the driver; this driver has none, so it takes only options.',
          fix: "Pass the options object to .configure(...): .configure({ ... }) with the fields of the driver's options.",
        },
      );
    }
    const section = owner.name === defaultName ? own : this._forkOf(own, owner.name, owner);
    // Read at bootstrap, so the start checks it with every other section in one pass (also for a
    // connection that opens on its first use, `dsr.3.8`): one start lists every missing key.
    config.$leyyo.demand(section);
    return { ref: value, own, section };
  }

  read<O extends object, C extends object>(
    settings: SourceSettings<O, C>,
    owner: SourceOwner,
  ): { readonly options: O } | { readonly config: C } {
    if ('options' in settings) {
      return { options: settings.options };
    }
    const named = config.classOf(settings.ref);
    if (named !== settings.own) {
      throw new DeveloperError(
        'leyyo.core.config.wrong-config',
        `.configure(...) of the ${owner.area} driver of ${owner.name} takes the driver's own config, ${settings.own.name}`,
        {
          area: owner.area,
          name: owner.name,
          expected: settings.own.name,
          actual: named.name,
          hint: "A named instance reads a fork of the driver's own section; another section has other keys and fields.",
          fix: `Pass ${settings.own.name} (or its FQN) to .configure(...) instead of ${named.name}, or pass the options object.`,
        },
      );
    }
    return { config: config.get(settings.section) };
  }

  /** A fork of the driver's config for a name, made once. */
  private _forkOf<C>(own: ConfigClass<C>, name: string, owner: SourceOwner): ConfigClass<C> {
    const byName = this._forks.get(own) ?? new Map<string, AnyClass>();
    this._forks.set(own, byName);
    const known = byName.get(name);
    if (known !== undefined) {
      return known as unknown as ConfigClass<C>;
    }
    const options = configOptionsOf(own);
    const fqn = getFqn(own) ?? own.name;
    if (options === undefined) {
      throw new DeveloperError(
        'leyyo.core.config.no-config',
        `${fqn}, the config of the ${owner.area} driver of ${name}, is not a @Config class`,
        {
          area: owner.area,
          name,
          hint: 'A named instance reads a fork of the driver config, which is made from the options of its @Config.',
          fix: `Mark ${fqn} with @Config(FQN.of(...), { prefix: '...' }), or pass the options object to .configure(...).`,
        },
      );
    }
    const words = name.split('-');
    const pascal = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
    const forkFqn = fqn.endsWith('Config')
      ? `${fqn.slice(0, -'Config'.length)}${pascal}Config`
      : `${fqn}${pascal}`;
    const fork = forkConfig(own, forkFqn, {
      prefix: `${options.prefix}_${words.join('_').toUpperCase()}`,
      ...(options.path === undefined ? {} : { path: `${options.path}.${name}` }),
    });
    byName.set(name, fork);
    return fork;
  }
}

/** The settings of the named instances of data sources (the leyyo `dsr` rule). */
export const sourceSettings: SourceSettingsTool = new SourceSettingsToolImpl();

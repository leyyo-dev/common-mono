import { DeveloperError } from '../errors/base.error.ts';
import type { AnyClass } from '../registry/registry.ts';

/** The setup a check is about: its area, its name and, for the fix, the class to name. */
export interface SetupCheckSubject {
  /** The area: `bucket`, `sql`, `broker`, ... */
  readonly area: string;
  /** The name of the setup (`main` by default). */
  readonly name: string;
  /** A driver class of the area for the example of the fix (`BucketS3`); left out without one. */
  readonly className?: string;
}

/**
 * The two checks every setup of a named connection makes (the data sources, the messaging areas):
 * each setup method is called once, and nothing changes after `.attach()`. One key for every area,
 * the area in the params, so the repositories keep no copy of their own.
 */
export interface SetupChecks {
  /**
   * Fails when the setup method was called already (`value` is what it set, `undefined` before).
   * @throws {DeveloperError} `leyyo.core.setup.repeated-option`.
   */
  once(value: unknown, method: string, setup: SetupCheckSubject): void;
  /**
   * Fails when the setup is attached already (`isUsed`).
   * @param isUsed Whether the setup is attached already.
   * @param setup The setup the check is about.
   * @param method The setup method called too late (`sender`), for the example of the fix; without
   * it the example names only the new setup.
   * @throws {DeveloperError} `leyyo.core.setup.attached`.
   */
  open(isUsed: boolean, setup: SetupCheckSubject, method?: string): void;
  /**
   * The driver class a setup builds, for the examples of its errors: the name of the driver's own
   * config class without `Config` (`SqlSqliteConfig` -> `SqlSqlite`); `example` for a setup without
   * one (a memory driver), so a SQLite setup never names `SqlPostgres` in its fix.
   */
  classOf(config: AnyClass | undefined, example: string): string;
  /**
   * The FQN token of a driver's config, as its fix names it: `SqlSqlite` -> `SQL_SQLITE_CONFIG`.
   */
  configTokenOf(className: string): string;
}

class SetupChecksImpl implements SetupChecks {
  once(value: unknown, method: string, setup: SetupCheckSubject): void {
    if (value === undefined) {
      return;
    }
    const { area, name } = setup;
    throw new DeveloperError(
      'leyyo.core.setup.repeated-option',
      `.${method}() can be called once on a ${area} setup`,
      {
        area,
        name,
        method,
        hint: 'Each setup method sets one group of options; a second call would silently replace the first.',
        fix: `Pass everything in one .${method}(...) call on the "${name}" setup; for a second connection create another setup${this._example(setup, method)}.`,
      },
    );
  }

  open(isUsed: boolean, setup: SetupCheckSubject, method?: string): void {
    if (!isUsed) {
      return;
    }
    const { area, name } = setup;
    throw new DeveloperError(
      'leyyo.core.setup.attached',
      `This ${area} setup is already attached; create a new one`,
      {
        area,
        name,
        ...(method === undefined ? {} : { method }),
        hint: 'A setup builds its connection once, at .attach() or at bootstrap; changing it afterwards would not reach the connection.',
        fix: `Call the setup methods (.configure, .native, .hook, ...) before .attach() on the "${name}" setup; for another connection create a new setup${this._example(setup, method)}.`,
      },
    );
  }

  classOf(config: AnyClass | undefined, example: string): string {
    const name = config?.name ?? '';
    return name.endsWith('Config') && name.length > 'Config'.length
      ? name.slice(0, -'Config'.length)
      : example;
  }

  configTokenOf(className: string): string {
    return `${className.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_CONFIG`;
  }

  /**
   * `, e.g. BucketS3.named('other-name').sender(...)` when the class is known, with the method the
   * check is about (`.named('other-name')` alone without one).
   */
  private _example(setup: SetupCheckSubject, method: string | undefined): string {
    if (setup.className === undefined) {
      return ' with another name';
    }
    const call = method === undefined ? '' : `.${method}(...)`;
    return `, e.g. ${setup.className}.named('other-name')${call}`;
  }
}

/** The checks of the setups of named connections. */
export const setupChecks: SetupChecks = new SetupChecksImpl();

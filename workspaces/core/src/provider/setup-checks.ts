import { DeveloperError } from '../errors/base.error.ts';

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
   * @throws {DeveloperError} `leyyo.core.setup.attached`.
   */
  open(isUsed: boolean, setup: SetupCheckSubject): void;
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
        fix: `Pass everything in one .${method}(...) call on the "${name}" setup; for a second connection create another setup${this._example(setup)}.`,
      },
    );
  }

  open(isUsed: boolean, setup: SetupCheckSubject): void {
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
        hint: 'A setup builds its connection once, at .attach() or at bootstrap; changing it afterwards would not reach the connection.',
        fix: `Call the setup methods (.configure, .native, .hook, ...) before .attach() on the "${name}" setup; for another connection create a new setup${this._example(setup)}.`,
      },
    );
  }

  /** `, e.g. BucketS3.named('other-name').configure(...)` when the class is known. */
  private _example(setup: SetupCheckSubject): string {
    return setup.className === undefined
      ? ' with another name'
      : `, e.g. ${setup.className}.named('other-name').configure(...)`;
  }
}

/** The checks of the setups of named connections. */
export const setupChecks: SetupChecks = new SetupChecksImpl();

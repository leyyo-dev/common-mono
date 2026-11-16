import { DeveloperError } from '../errors/base.error.ts';

/**
 * The shutdown package plugged into the core (`shutdown` of `@leyyo/app-infra`): it learns how long
 * each owner needs to drain and warns when its force exit comes sooner.
 */
export interface DrainBackend {
  /** Tells how long `owner` needs to drain at most, in milliseconds. */
  need(owner: string, ms: number): void;
}

/**
 * How long the owners of the process need to drain at shutdown (a scheduler: its wait for the
 * running runs). Nothing is checked until a shutdown package is plugged in (`@leyyo/app-infra`
 * does it when the application imports it); the needs told before are handed to it then.
 */
export interface DrainNeeds {
  /** Whether a shutdown package is plugged in. */
  readonly isOn: boolean;
  /** Tells how long `owner` needs to drain at most; a later call of the same owner replaces it. */
  need(owner: string, ms: number): void;
  /**
   * Plugs in the shutdown package and hands it the needs told so far; a shutdown package does it
   * once. The same backend again does nothing.
   * @throws {DeveloperError} `leyyo.core.drain-needs.taken` when another backend is plugged in.
   */
  use(backend: DrainBackend): void;
  /** Only for tests: forgets the needs and unplugs the backend. */
  $testReset(): void;
}

class DrainNeedsImpl implements DrainNeeds {
  private readonly _needs = new Map<string, number>();
  private _backend: DrainBackend | undefined;

  get isOn(): boolean {
    return this._backend !== undefined;
  }

  need(owner: string, ms: number): void {
    this._needs.set(owner, ms);
    this._backend?.need(owner, ms);
  }

  use(backend: DrainBackend): void {
    if (this._backend === backend) {
      return;
    }
    if (this._backend !== undefined) {
      throw new DeveloperError(
        'leyyo.core.drain-needs.taken',
        'A shutdown package is plugged in already; only one may run',
        {
          hint: 'One shutdown package owns the signals and the force exit; a second one would check the drain needs against another deadline.',
          fix: 'Import one shutdown package (@leyyo/app-infra) in the application; in a test, reset the core first (testResets.$testRun() or drainNeeds.$testReset()).',
        },
      );
    }
    this._backend = backend;
    for (const [owner, ms] of this._needs) {
      backend.need(owner, ms);
    }
  }

  $testReset(): void {
    this._needs.clear();
    this._backend = undefined;
  }
}

/**
 * The drain needs of the process: `drainNeeds.need('scheduler', ms)`; `@leyyo/app-infra` plugs in
 * its shutdown.
 */
export const drainNeeds: DrainNeeds = new DrainNeedsImpl();

import { DeveloperError } from '../errors/base.error.ts';
import { container as globalContainer, type Container } from '../di/container.ts';
import type { AbstractType } from '../di/token.ts';
import { catalog } from './catalog.ts';
import type { UnitLoadOptions } from './unit.ts';

/**
 * A typed handle on a class that a unit lists among its entries: the call site names the class
 * once, where the handle is made, and loads it without a string or a cast. The class is imported
 * only by `load` or `get`, so a type-only import of it keeps the unit lazy.
 */
export interface LazyEntry<T> {
  /** The FQN of the entry, as the unit lists it. */
  readonly fqn: string;
  /**
   * Loads the unit that lists the entry (once; later calls find it loaded) and returns the class.
   * @throws {DeveloperError} `leyyo.core.catalog.unknown-entry` when no unit lists the FQN;
   * `leyyo.core.catalog.not-a-class` when the entry's target is not a class; the errors of
   * `Unit.load`.
   */
  load(options?: UnitLoadOptions): Promise<AbstractType<T>>;
  /**
   * Loads the unit into `container` and returns the instance of the class from it. Without a
   * container it is the process-wide one, where `Unit.load` loads by default; a class created by a
   * container of its own passes `containerOf(this)`.
   * @throws {DeveloperError} as `load`, and the errors of `container.get`.
   */
  get(container?: Container): Promise<T>;
}

class LazyEntryImpl<T> implements LazyEntry<T> {
  constructor(readonly fqn: string) {}

  async load(options?: UnitLoadOptions): Promise<AbstractType<T>> {
    const target = await catalog.resolve(this.fqn, options);
    if (typeof target !== 'function') {
      throw new DeveloperError(
        'leyyo.core.catalog.not-a-class',
        `${this.fqn} is not a class; lazyEntry() loads classes`,
        {
          fqn: this.fqn,
          hint: 'A lazy entry gives the class of a unit entry and its instance from the container; the module defines something else under the FQN (a token, an error, a value).',
          fix: `Point lazyEntry at the FQN of a class the unit lists, or load the entry with catalog.resolve('${this.fqn}').`,
        },
      );
    }
    // A unit entry is found by its FQN, so the type is the caller's word; the FQN ties it.
    return target as AbstractType<T>;
  }

  async get(container: Container = globalContainer): Promise<T> {
    return container.get(await this.load({ container }));
  }
}

/**
 * A typed handle on the class a unit lists under `fqn`, e.g. in a controller:
 * `const reports = lazyEntry<ReportsService>('velo.shop.ReportsService');` and in its handler
 * `(await reports.get()).monthly('2026-11')`. Take the class with `import type`, so the handle
 * does not import it at start. A handle made before the start is checked by it: an FQN that no unit
 * lists fails the start (`leyyo.core.catalog.unknown-entry`), not the first call; one made later
 * is checked at its first use.
 */
export function lazyEntry<T>(fqn: string): LazyEntry<T> {
  catalog.$leyyo.expect(fqn);
  return new LazyEntryImpl<T>(fqn);
}

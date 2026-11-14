import { DeveloperError } from '../errors/base.error.ts';
import type { Unit, UnitLoadOptions } from './unit.ts';

/**
 * The members of `Catalog` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
interface CatalogLeyyo {
  /** Adds a unit; called by its constructor. */
  add(unit: Unit): void;
}

/** Every defined unit, and which unit holds which entry. */
export class Catalog {
  private _view: CatalogLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): CatalogLeyyo {
    this._view ??= {
      add: (unit) => {
        this._add(unit);
      },
    };
    return this._view;
  }

  private readonly _units = new Map<string, Unit>();
  private readonly _byEntry = new Map<string, Unit>();

  /**
   * Adds a unit; called by its constructor.
   * @internal
   */
  private _add(unit: Unit): void {
    for (const entry of unit.entries) {
      const owner = this._byEntry.get(entry);
      if (owner !== undefined) {
        throw new DeveloperError(
          'leyyo.core.catalog.duplicate-entry',
          `${entry} is listed by units ${owner.fqn} and ${unit.fqn}`,
          {
            fqn: entry,
            units: [owner.fqn, unit.fqn],
            hint: 'The catalog finds the unit of a target by its FQN, so every entry belongs to one unit.',
            fix: `List ${entry} in one unit only: remove it from ${owner.fqn} or ${unit.fqn}, and let the other list that unit in its deps.`,
          },
        );
      }
    }
    this._units.set(unit.fqn, unit);
    for (const entry of unit.entries) {
      this._byEntry.set(entry, unit);
    }
  }

  /** Every unit, in definition order. */
  get units(): readonly Unit[] {
    return [...this._units.values()];
  }

  /** The unit that holds the entry, without loading anything. */
  unitOf(fqn: string): Unit | undefined {
    return this._byEntry.get(fqn);
  }

  /**
   * Loads the unit that holds the entry and returns the entry's target.
   * @throws {DeveloperError} `leyyo.core.catalog.unknown-entry` when no unit lists the FQN.
   */
  async resolve(fqn: string, options?: UnitLoadOptions): Promise<object> {
    const unit = this._byEntry.get(fqn);
    if (unit === undefined) {
      throw new DeveloperError('leyyo.core.catalog.unknown-entry', `No unit lists ${fqn}`, {
        fqn,
        hint: 'catalog.resolve(...) loads the unit that lists the FQN among its entries; no defined unit lists it.',
        fix: `Add ${fqn} to the entries of a unit: entries: { '${fqn}': () => import('./the-module.ts') }, and check the FQN for a typo.`,
      });
    }
    await unit.load(options);
    return unit.targetOf(fqn);
  }
}

const CATALOG_KEY = Symbol.for('leyyo.core.catalog');

/** The catalog of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const catalog: Catalog = ((globalThis as Record<symbol, Catalog | undefined>)[
  CATALOG_KEY
] ??= new Catalog());

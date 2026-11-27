import { DeveloperError } from '../errors/base.error.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import type { Unit, UnitLoadOptions } from './unit.ts';

/**
 * The members of `Catalog` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
interface CatalogLeyyo {
  /** Adds a unit; called by its constructor. */
  add(unit: Unit): void;
  /**
   * Notes the FQN of a `lazyEntry` made before the start, so the start checks that a unit lists
   * it; after the start nothing is noted and the entry is checked at its first use.
   */
  expect(fqn: string): void;
  /**
   * Checks the noted FQNs; called by the start at the bootstrap stage. Later entries are checked
   * at their first use.
   * @throws {DeveloperError} `leyyo.core.catalog.unknown-entry` for an FQN that no unit lists.
   * @throws {MultipleError} of those errors when several FQNs are unknown.
   */
  check(): void;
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
      expect: (fqn) => {
        if (!this._isChecked) {
          this._expected.add(fqn);
        }
      },
      check: () => {
        this._check();
      },
    };
    return this._view;
  }

  private readonly _units = new Map<string, Unit>();
  private readonly _byEntry = new Map<string, Unit>();
  /** FQNs of the lazy entries made before the start, checked by it. */
  private readonly _expected = new Set<string>();
  private _isChecked = false;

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
      throw this._unknown(
        fqn,
        'catalog.resolve(...) loads the unit that lists the FQN among its entries; no defined unit lists it.',
      );
    }
    await unit.load(options);
    return unit.targetOf(fqn);
  }

  /**
   * Forgets the lazy entries noted before a start and that a start checked them; the units stay,
   * as their modules defined them when they loaded. Only for tests.
   */
  $testReset(): void {
    this._expected.clear();
    this._isChecked = false;
  }

  private _check(): void {
    this._isChecked = true;
    const unknown = [...this._expected].filter((fqn) => !this._byEntry.has(fqn));
    // Checked once: a failed start does not leave them for the next one.
    this._expected.clear();
    const errors = unknown.map((fqn) =>
      this._unknown(
        fqn,
        `lazyEntry('${fqn}') was made before the start, so the start checks that a defined unit lists the FQN among its entries; none does.`,
      ),
    );
    const [first] = errors;
    if (first !== undefined && errors.length === 1) {
      throw first;
    }
    if (errors.length > 1) {
      throw MultipleError.of(errors, 'Lazy entries name FQNs that no unit lists', {
        fqns: unknown,
      });
    }
  }

  private _unknown(fqn: string, hint: string): DeveloperError {
    return new DeveloperError('leyyo.core.catalog.unknown-entry', `No unit lists ${fqn}`, {
      fqn,
      hint,
      fix: `Add ${fqn} to the entries of a unit: entries: { '${fqn}': () => import('./the-module.ts') }, check the FQN for a typo, and import the module that defines the unit before the start.`,
    });
  }
}

const CATALOG_KEY = Symbol.for('leyyo.core.catalog');

/** The catalog of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const catalog: Catalog = ((globalThis as Record<symbol, Catalog | undefined>)[
  CATALOG_KEY
] ??= new Catalog());

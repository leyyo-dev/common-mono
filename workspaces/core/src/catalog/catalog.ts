import type { Container } from '../di/container.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { peekFqn } from '../registry/fqn.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { testResets } from '../registry/test-resets.ts';
import { lazyDef, lazyMode, type LazyRecord } from './lazy.ts';
import type { Unit, UnitLoadOptions } from './unit.ts';
import { isolatedWorkerMode } from '../isolated/worker-mode.ts';

/**
 * A unit that loads while the application is ready or running (`unit.load()`, a `lazyEntry`, a
 * `lazyHost`, ...), given to the `catalog.onLoaded` listeners before any of its classes is created
 * or called.
 */
export interface UnitLoadedEvent {
  /** The unit that loads. */
  readonly unit: Unit;
  /**
   * The classes the unit brings: those of its entries and every class its imports linked to the
   * registry (in this load or an earlier one that failed), each once. The start never saw them.
   */
  readonly classes: readonly AnyClass[];
  /** The container the unit loads into. */
  readonly container: Container;
}

/**
 * A listener of `catalog.onLoaded`: it checks the classes of a unit loaded after the start, as the
 * start checked the classes it saw. Awaited; a throw (or a rejection) fails the load.
 */
export type UnitLoadedListener = (event: UnitLoadedEvent) => void | Promise<void>;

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
  /** Adds the record of a lazy class with the unit that imports its file; `lazyRecords.register`. */
  addRecord(record: LazyRecord, unit: Unit): void;
  /** The record of the lazy class with the FQN; `undefined` without one. */
  recordOf(fqn: string): LazyRecord | undefined;
  /** The records, in the order they were added. */
  records(): readonly LazyRecord[];
  /** The unit made for the record of the FQN, also after a `$testReset` forgot the record. */
  recordUnitOf(fqn: string): Unit | undefined;
  /**
   * Called by the start before anything else: with `LEYYO_LAZY=off` it loads the unit of every
   * record, as if the entry imported the classes; otherwise nothing.
   * @throws {DeveloperError} `leyyo.core.lazy.invalid-mode`, and the errors of `Unit.load`.
   */
  loadRecords(options: UnitLoadOptions): Promise<void>;
  /**
   * Runs the `onLoaded` listeners for a unit that loads after the start, one after the other in
   * the order they were added; called by `Unit.load` before the unit's providers are resolved and
   * its hooks run. The first listener that throws stops the rest: its error is thrown as it is,
   * unlogged, so the load fails with it and its caller logs it once.
   */
  loaded(event: UnitLoadedEvent): Promise<void>;
  /**
   * Marks a unit importing its entries until the returned function is called, so a class its
   * modules define is known to come with a unit (`isImporting`).
   */
  beginImport(): () => void;
  /** Whether a unit is importing its entries now. */
  readonly isImporting: boolean;
}

/** Every defined unit, and which unit holds which entry. */
export class Catalog {
  private _view: CatalogLeyyo | undefined;
  /** How many units are importing their entries now (`$leyyo.beginImport`). */
  private _imports = 0;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): CatalogLeyyo {
    const imports = (): number => this._imports;
    this._view ??= {
      beginImport: () => {
        this._imports++;
        let isDone = false;
        return () => {
          if (!isDone) {
            isDone = true;
            this._imports--;
          }
        };
      },
      get isImporting(): boolean {
        return imports() > 0;
      },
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
        this._checkLazy();
      },
      addRecord: (record, unit) => {
        this._records.set(record.fqn, record);
        this._recordUnits.set(record.fqn, unit);
      },
      recordOf: (fqn) => this._records.get(fqn),
      records: () => [...this._records.values()],
      recordUnitOf: (fqn) => this._recordUnits.get(fqn),
      loadRecords: async (options) => {
        if (!lazyMode.isOff) {
          return;
        }
        const units = [...this._records.keys()].flatMap((fqn) => {
          const unit = this._recordUnits.get(fqn);
          return unit === undefined ? [] : [unit];
        });
        await Promise.all(units.map((unit) => unit.load(options)));
      },
      loaded: (event) => this._loaded(event),
    };
    return this._view;
  }

  private readonly _units = new Map<string, Unit>();
  private readonly _byEntry = new Map<string, Unit>();
  /** FQNs of the lazy entries made before the start, checked by it. */
  private readonly _expected = new Set<string>();
  private _isChecked = false;
  /** The records of the lazy classes (`@Lazy`), by FQN. */
  private readonly _records = new Map<string, LazyRecord>();
  /** The unit made for each record; kept by `$testReset`, as the catalog keeps every unit. */
  private readonly _recordUnits = new Map<string, Unit>();
  /** The listeners of `onLoaded`, in the order they were added. */
  private _loadedListeners: UnitLoadedListener[] = [];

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
   * Adds a listener for the units that load after the start (while the application is ready or
   * running): it gets the classes each one brings before any of them is created or called, so a
   * check that the start ran on the classes it saw runs on these too. Listeners run one after the
   * other, each awaited; the first that throws fails the load (the unit is hidden, a later load
   * tries again and runs the listeners again), so a class that fails a check never serves. A unit
   * loaded before the start is not given: the start sees its classes.
   * ```ts
   * lifecycleExtensions.add({
   *   name: 'velo.audit.Audited',
   *   attach: () => {
   *     verifyAudited(registry.classesBy(Audited));
   *     return catalog.onLoaded(({ classes }) => {
   *       verifyAudited(classes.filter((c) => registry.has(c, Audited)));
   *     });
   *   },
   * });
   * ```
   * @returns What removes the listener.
   */
  onLoaded(listener: UnitLoadedListener): () => void {
    this._loadedListeners.push(listener);
    return () => {
      this._loadedListeners = this._loadedListeners.filter((l) => l !== listener);
    };
  }

  /**
   * Forgets the lazy entries noted before a start, that a start checked them and the records of
   * the lazy classes and the `onLoaded` listeners; the units stay, as their modules defined them when they loaded (a record
   * registered again takes its unit back). Only for tests.
   */
  $testReset(): void {
    this._expected.clear();
    this._isChecked = false;
    this._records.clear();
    this._loadedListeners = [];
  }

  /**
   * Runs the `onLoaded` listeners in order; the first error is thrown as it is. It is never logged
   * here (log.5.3, common-1525): the caller of the load handles it (an answer, a failed try, the
   * application's own `catch`) and logs it once.
   */
  private async _loaded(event: UnitLoadedEvent): Promise<void> {
    // A copy: a listener removed (or added) meanwhile does not shift the others.
    for (const listener of [...this._loadedListeners]) {
      await listener(event);
    }
  }

  /**
   * Warns of every lazy class (`@Lazy`) already loaded at the start: it works as an eager one, so
   * its file is in memory from the start. Without a record it always warns (`leyyo extract` was not
   * run); with one only while `LEYYO_LAZY` is on (`off` loads them all on purpose).
   */
  private _checkLazy(): void {
    if (isolatedWorkerMode.isActive) {
      // An isolated worker imports the module of its class on purpose, without the records.
      return;
    }
    const isOff = lazyMode.isOff;
    for (const cls of registry.classesBy(lazyDef)) {
      const fqn = peekFqn(cls);
      const record = fqn === undefined ? undefined : this._records.get(fqn);
      if (record === undefined) {
        developerWarnings.warn(
          'leyyo.core.lazy.loaded.at.start',
          `${fqn ?? cls.name} is marked @Lazy() but has no record; it loads at start`,
          {
            class: cls.name,
            fqn,
            hint: 'A lazy class is known at start from its record in src/leyyo/gen/lazy.ts, which leyyo extract writes; without one only an import loads it, and that import happened at start.',
            fix: 'Run leyyo extract (npm run dev keeps it fresh), import ./leyyo/gen/lazy.ts in main.ts, give the class an FQN (@Fqn(FQN)), and remove the imports of its file.',
          },
        );
      } else if (!isOff) {
        developerWarnings.warn(
          'leyyo.core.lazy.loaded.at.start',
          `${record.fqn} is marked @Lazy() but was loaded at start`,
          {
            class: cls.name,
            fqn: record.fqn,
            file: record.file,
            hint: 'A lazy class is imported on its first use, through its record; another module imported its file before the start, so it runs as an eager class and stays in memory.',
            fix: `Remove the imports of ${record.file} (a value import of the class; import type keeps it lazy) and use the entry of src/leyyo/gen/lazy.ts, or remove @Lazy().`,
          },
        );
      }
    }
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

testResets.register('leyyo.core.catalog', () => {
  catalog.$testReset();
});

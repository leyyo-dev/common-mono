import { stereotypes } from '../registry/stereotype.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { ErrorDef } from '../errors/error-def.ts';
import {
  container as globalContainer,
  type Container,
  type ProviderSpec,
} from '../di/container.ts';
import type { InjectionKey } from '../di/token.ts';
import { lifecycle as globalLifecycle, type Lifecycle } from '../lifecycle/lifecycle.ts';
import { findByFqn, isValidFqn, setFqn } from '../registry/fqn.ts';
import type { AnyClass } from '../registry/registry.ts';

/** Stages of a unit: `defined → loading → resolving → ready`, or `failed` (a later load retries). */
export type UnitState = 'defined' | 'loading' | 'resolving' | 'ready' | 'failed';

/** What a unit's `setup` can do: register its own providers, also after the lock. */
export interface UnitScope {
  /** Registers a provider of the unit; a key that is already provided cannot be replaced. */
  provide<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void;
}

/** Definition of a unit, passed to `defineUnit`. */
export interface UnitSpec {
  /** Units loaded before this one, e.g. `() => import('@leyyo/core').then((m) => m.coreUnit)`. */
  readonly deps?: readonly (() => Unit | Promise<Unit>)[];
  /**
   * What the unit holds, by FQN: each entry imports the module that defines the target with that
   * FQN (a class with `@Fqn`, an error with `@ErrorDef({ fqn })`, a token...).
   */
  readonly entries: Readonly<Record<string, () => Promise<unknown>>>;
  /**
   * Registers the unit's own providers; runs after the entries are imported. It may be async,
   * e.g. to take a token from a module of the unit.
   */
  readonly setup?: (scope: UnitScope) => void | Promise<void>;
}

/** Where a unit loads into; the global container and lifecycle by default. */
export interface UnitLoadOptions {
  readonly container?: Container;
  readonly lifecycle?: Lifecycle;
}

/** A unit could not be loaded: an entry failed to import, a provider or a hook failed. */
@ErrorDef({
  message: 'Unit {{unit}} could not be loaded',
  fqn: 'leyyo.core.UnitLoadError',
})
export class UnitLoadError extends BaseError {}

/** Units each loading unit is waiting for; used to find dependency cycles between loads. */
const waits = new Map<Unit, Set<Unit>>();

function waitsFor(from: Unit, to: Unit, seen = new Set<Unit>()): boolean {
  if (from === to) {
    return true;
  }
  if (seen.has(from)) {
    return false;
  }
  seen.add(from);
  return [...(waits.get(from) ?? [])].some((next) => waitsFor(next, to, seen));
}

/**
 * A unit of code loaded on demand (`import()`), with its dependencies. Its entries are known by
 * FQN before anything is loaded, so the catalog can tell which unit holds a name. Loading is
 * deduplicated (one promise) and all-or-nothing as far as the container can see: a unit that
 * fails is hidden from lookups, its providers and instances are dropped, and a later `load()`
 * tries again. Modules already evaluated stay in memory; JavaScript cannot unload them.
 */
export class Unit {
  /** Fully qualified name of the unit, e.g. `leyyo.slugify`. */
  readonly fqn: string;
  private readonly _spec: UnitSpec;
  private _state: UnitState = 'defined';
  private _loading: Promise<void> | undefined;
  private _targets: object[] = [];
  private _keys: InjectionKey[] = [];

  /**
   * Creates the unit and adds it to the catalog; use `defineUnit`.
   * @throws {DeveloperError} `leyyo.core.fqn.invalid` for a malformed entry FQN;
   * `leyyo.core.catalog.duplicate-entry` when another unit already holds an entry.
   */
  constructor(fqn: string, spec: UnitSpec) {
    for (const entry of Object.keys(spec.entries)) {
      if (!isValidFqn(entry)) {
        throw new DeveloperError(
          'leyyo.core.fqn.invalid',
          `Invalid entry FQN "${entry}" in unit ${fqn}`,
          {
            unit: fqn,
            fqn: entry,
            hint: 'An entry is the FQN of a target its module defines, so the catalog knows the name before anything is loaded.',
            fix: "Key the entry by the target's dotted FQN: entries: { 'com.acme.sales.OrderService': () => import('./order-service.ts') }.",
          },
        );
      }
    }
    setFqn(this, fqn);
    this.fqn = fqn;
    this._spec = spec;
    catalog.$leyyo.add(this);
    stereotypes.$leyyo.mark(this, 'unit');
  }

  /** The current stage. */
  get state(): UnitState {
    return this._state;
  }

  /** FQNs of the unit's entries. */
  get entries(): readonly string[] {
    return Object.keys(this._spec.entries);
  }

  /**
   * Loads the unit after its dependencies; resolves when it is ready. While the application
   * runs, its providers are resolved and its hooks run; before the start, the start does it.
   * Calls during a load share it; calls after a failure load again.
   * @throws {DeveloperError} `leyyo.core.unit.cycle`, `leyyo.core.unit.entry-missing`,
   * `leyyo.core.unit.lifecycle-busy` (during a start or after a stop).
   * @throws {UnitLoadError} wrapping any other failure.
   */
  load(options: UnitLoadOptions = {}): Promise<void> {
    if (this._state === 'ready') {
      return Promise.resolve();
    }
    if (this._loading === undefined) {
      this._loading = this._run(options);
      // Loaded during the start, the start waits for it.
      (options.lifecycle ?? globalLifecycle).$leyyo.track(this._loading);
    }
    return this._loading;
  }

  /**
   * The target of one of the unit's entries, once the unit is loaded.
   * @throws {DeveloperError} `leyyo.core.unit.entry-missing` when no target has the FQN.
   */
  targetOf(fqn: string): object {
    return this._findTarget(fqn);
  }

  /** `unit` waits for this unit; refuses when this unit (indirectly) waits for `unit`. */
  private async _awaitedBy(unit: Unit, options: UnitLoadOptions): Promise<void> {
    if (waitsFor(this, unit)) {
      throw new DeveloperError(
        'leyyo.core.unit.cycle',
        `Units depend on each other: ${unit.fqn} → ${this.fqn} → … → ${unit.fqn}`,
        {
          unit: unit.fqn,
          dependency: this.fqn,
          hint: 'A unit loads its deps before itself, so two units that list each other never finish loading.',
          fix: `Remove ${unit.fqn} from the deps of ${this.fqn} (or the other way round), or move what both need into a third unit both list.`,
        },
      );
    }
    const set = waits.get(unit) ?? new Set();
    set.add(this);
    waits.set(unit, set);
    try {
      await this.load(options);
    } finally {
      set.delete(this);
    }
  }

  private async _run(options: UnitLoadOptions): Promise<void> {
    const container = options.container ?? globalContainer;
    const lifecycle = options.lifecycle ?? globalLifecycle;
    let classes: AnyClass[] = [];
    let hasJoined = false;
    container.$leyyo.reveal(this._targets);
    try {
      this._state = 'loading';
      const deps = await Promise.all((this._spec.deps ?? []).map((dep) => Promise.resolve(dep())));
      await Promise.all(deps.map((dep) => dep._awaitedBy(this, options)));
      await Promise.all(Object.values(this._spec.entries).map((entry) => entry()));
      this._targets = this.entries.map((fqn) => this._findTarget(fqn));
      classes = this._targets.filter((t): t is AnyClass => typeof t === 'function');

      this._state = 'resolving';
      const timing = lifecycle.$leyyo.unitTiming();
      if (timing === 'never') {
        throw new DeveloperError(
          'leyyo.core.unit.lifecycle-busy',
          `Unit ${this.fqn} cannot be loaded while the application is ${lifecycle.state}`,
          {
            unit: this.fqn,
            state: lifecycle.state,
            hint: 'Units join the application before it starts or once it is ready; during start and stop its classes cannot join the lifecycle.',
            fix: `Load ${this.fqn} before lifecycle.start() or after it, e.g. in an @OnReady hook or in a handler, never in @OnBootstrap or during the shutdown.`,
          },
        );
      }
      await this._spec.setup?.({
        provide: (key, provider) => {
          container.$leyyo.provideLate(key, provider);
          this._keys.push(key);
        },
      });
      if (timing === 'now') {
        await container.init({ keys: this._keys, classes });
        hasJoined = true;
        await lifecycle.$leyyo.join(classes);
      }
      this._state = 'ready';
    } catch (e) {
      if (hasJoined) {
        await lifecycle.$leyyo.leave(classes);
      }
      container.$leyyo.forget([...this._keys, ...classes]);
      container.$leyyo.hide(this._targets);
      this._keys = [];
      this._state = 'failed';
      this._loading = undefined;
      throw e instanceof DeveloperError ? e : UnitLoadError.from(e, { unit: this.fqn });
    }
  }

  private _findTarget(fqn: string): object {
    const target = findByFqn(fqn);
    if (target === undefined) {
      throw new DeveloperError(
        'leyyo.core.unit.entry-missing',
        `Unit ${this.fqn} lists ${fqn}, but its module defines no target with that FQN; ` +
          'give the target its FQN at definition (e.g. @Fqn)',
        {
          unit: this.fqn,
          fqn,
          hint: 'A unit finds its entries by FQN after importing their modules; the imported module defined nothing under it.',
          fix: `Check the entry's import and its target:\nentries: { '${fqn}': () => import('./the-module.ts') }\n@Fqn('${fqn}') on the class it defines (a typo in either name is the usual cause).`,
        },
      );
    }
    return target;
  }
}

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

/** Defines a unit and adds it to the catalog; see `UnitSpec`. */
export function defineUnit(fqn: string, spec: UnitSpec): Unit {
  return new Unit(fqn, spec);
}

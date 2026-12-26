import { stereotypes } from '../registry/stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import {
  container as globalContainer,
  type Container,
  type ProviderSpec,
} from '../di/container.ts';
import type { InjectionKey } from '../di/token.ts';
import { lifecycle as globalLifecycle, type Lifecycle } from '../lifecycle/lifecycle.ts';
import { findByFqn, isValidFqn, knownFqns, setFqn } from '../registry/fqn.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { catalog } from './catalog.ts';
import { UnitLoadError } from './unit-load.error.ts';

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
   * The classes the imports of the unit linked to the registry, kept over failed loads: a retry
   * finds the modules evaluated, links nothing new, and still checks them.
   */
  private readonly _linked = new Set<AnyClass>();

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
            fix: "Key the entry by the target's dotted FQN: entries: { 'velo.sales.OrderService': () => import('./order-service.ts') }.",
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
   * runs, the `catalog.onLoaded` listeners check its classes first (one that throws fails the
   * load with its error), then its providers are resolved and its hooks run; before the start,
   * the start does it.
   * Calls during a load share it; calls after a failure load again.
   * @throws {DeveloperError} `leyyo.core.unit.cycle`, `leyyo.core.unit.entry-missing`,
   * `leyyo.core.unit.lifecycle-busy` (during a start or after a stop).
   * @throws {UnitLoadError} wrapping any other failure; a `DeveloperError` of an `onLoaded`
   * listener is thrown as it is.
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
      const linkedBefore = registry.$leyyo.linked().length;
      const endImport = catalog.$leyyo.beginImport();
      try {
        await Promise.all(Object.values(this._spec.entries).map((entry) => entry()));
      } finally {
        endImport();
      }
      for (const cls of registry.$leyyo.linked().slice(linkedBefore)) {
        this._linked.add(cls);
      }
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
      if (timing === 'now') {
        // The start checked the classes it saw; these it never saw. Checked before anything of
        // the unit is provided, created or called: a refused class never serves.
        await catalog.$leyyo.loaded({
          unit: this,
          classes: [...new Set([...classes, ...this._linked])],
          container,
        });
      }
      // A container given its own classes sees what the unit brings (common-1526).
      container.$leyyo.admit([...classes, ...this._linked]);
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
    const renamed = target === undefined ? this._renamedOf(fqn) : undefined;
    if (renamed !== undefined) {
      // `@Fqn(FQN)` takes the class name, which a bundler without keepNames renamed (nvl-1055).
      throw new DeveloperError(
        'leyyo.core.unit.entry-missing',
        `Unit ${this.fqn} lists ${fqn}, but its module defines ${renamed}: a bundler renamed the class ` +
          '(esbuild without keepNames), and its FQN took the new name',
        {
          unit: this.fqn,
          fqn,
          defined: renamed,
          hint: 'A class decorated in TypeScript is emitted as `var X = class {...}`; a bundler that renames the variable to keep names apart (X2) renames the class, and @Fqn(FQN) adds the class name it finds.',
          fix: "Bundle with the names kept: esbuild `keepNames: true` (terser `keep_classnames: true`), or give the class its whole FQN by hand: @Fqn(FQN.of('X')).",
        },
      );
    }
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

  /** An FQN `fqn` with digits after it (`RentalsController2`), as a bundler renames a class. */
  private _renamedOf(fqn: string): string | undefined {
    for (const known of knownFqns()) {
      if (
        known.length > fqn.length &&
        known.startsWith(fqn) &&
        /^\d+$/.test(known.slice(fqn.length))
      ) {
        return known;
      }
    }
    return undefined;
  }
}

/** Defines a unit and adds it to the catalog; see `UnitSpec`. */
export function defineUnit(fqn: string, spec: UnitSpec): Unit {
  return new Unit(fqn, spec);
}

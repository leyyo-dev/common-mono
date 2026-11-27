import { catalog } from '../catalog/catalog.ts';
import type { LazyEntry } from '../catalog/lazy-entry.ts';
import type { UnitLoadOptions } from '../catalog/unit.ts';
import type { DeveloperError } from '../errors/base.error.ts';
import { isValidFqn } from '../registry/fqn.ts';

/**
 * What a lazy declaration names: the FQN of a class a unit lists among its entries, or its typed
 * handle (`lazyEntry<T>(fqn)`).
 */
export type LazyEntryLike = string | LazyEntry<unknown>;

/**
 * The errors of the area that declares lazy classes (the scheduler, the broker, ...). Each builds
 * a `DeveloperError` with a key of the area, written there as a literal (the leyyo `err.2.4`
 * rule); the host only decides when each is thrown.
 */
export interface LazyHostErrors {
  /** The FQN is no dotted name; thrown by `lazyHost` itself, where the class is declared. */
  readonly invalid: (fqn: string) => DeveloperError;
  /**
   * No unit lists the FQN; thrown by `check`, which the area calls at its start, so a typo fails
   * the start instead of the first use.
   */
  readonly unlisted: (fqn: string) => DeveloperError;
  /**
   * The unit that lists the FQN did not load (a missing module, an error at its top level, a
   * dependency of the unit), with that failure as `cause`. Thrown by `load`.
   */
  readonly loadFailed: (cause: unknown, fqn: string) => DeveloperError;
}

/** How a lazy declaration of an area loads, passed to `lazyHost`. */
export interface LazyHostSpec<L> {
  /** The area's errors, keyed in the area. */
  readonly errors: LazyHostErrors;
  /**
   * Turns the target the catalog gave for the FQN into what the area runs: checks that it is a
   * class of the area (a job, a listener) and compiles its handlers. Runs once per successful
   * load; what it throws reaches the caller of `load` as it is.
   */
  readonly prepare: (target: object, fqn: string) => L | Promise<L>;
  /** Called once a load succeeded, with how long the import and `prepare` took, e.g. to log it. */
  readonly onLoaded?: (loaded: L, loadMs: number) => void;
}

/**
 * A class declared by its FQN, whose file is imported on its first use rather than at start: the
 * lazy form shared by the areas that run handlers (scheduled jobs, broker listeners, queue
 * workers, subscribers, socket gateways). The area keeps what it reads at start (a pattern, the
 * topics, the options) and the host keeps the class: one load, shared by concurrent first uses,
 * and forgotten when it fails, so the next use tries again. What a failure means (a failed run, a
 * message tried again or sent to the dead letters) is the area's decision; the host only throws it.
 */
export interface LazyHost<L> {
  /** The FQN of the declared class. */
  readonly fqn: string;
  /** Whether a load succeeded; it stays loaded for the life of the process. */
  readonly isLoaded: boolean;
  /** What `prepare` made of the class, once loaded; `undefined` before. */
  readonly loaded: L | undefined;
  /**
   * Checks that a unit lists the FQN, without importing anything; the area calls it at its start.
   * @throws {DeveloperError} the area's `unlisted` error.
   */
  check(): void;
  /**
   * Loads the unit that lists the FQN, through the catalog, and prepares the class, once: calls
   * during a load share it, calls after a success get its result, and calls after a failure load
   * again. The options of the first call of a load decide where the unit loads.
   * @throws {DeveloperError} the area's `loadFailed` error when the unit does not load, and what
   * `prepare` throws as it is.
   */
  load(options?: UnitLoadOptions): Promise<L>;
}

class LazyHostImpl<L> implements LazyHost<L> {
  private _loaded: L | undefined;
  private _loading: Promise<L> | undefined;

  constructor(
    readonly fqn: string,
    private readonly _spec: LazyHostSpec<L>,
  ) {}

  get isLoaded(): boolean {
    return this._loaded !== undefined;
  }

  get loaded(): L | undefined {
    return this._loaded;
  }

  check(): void {
    if (catalog.unitOf(this.fqn) === undefined) {
      throw this._spec.errors.unlisted(this.fqn);
    }
  }

  load(options?: UnitLoadOptions): Promise<L> {
    if (this._loaded !== undefined) {
      return Promise.resolve(this._loaded);
    }
    if (this._loading === undefined) {
      const loading = this._import(options);
      this._loading = loading;
      loading.then(
        (loaded) => {
          this._loaded = loaded;
          this._loading = undefined;
        },
        () => {
          // Forgotten, so the next use loads again; the caller of `load` gets the error.
          if (this._loading === loading) {
            this._loading = undefined;
          }
        },
      );
    }
    return this._loading;
  }

  /** Imports the unit through the catalog and prepares its class. */
  private async _import(options: UnitLoadOptions | undefined): Promise<L> {
    const begun = Date.now();
    let target: object;
    try {
      target = await catalog.resolve(this.fqn, options);
    } catch (e) {
      throw this._spec.errors.loadFailed(e, this.fqn);
    }
    const loaded = await this._spec.prepare(target, this.fqn);
    this._spec.onLoaded?.(loaded, Date.now() - begun);
    return loaded;
  }
}

/**
 * The FQN a lazy declaration names: the string itself, or the FQN of a `lazyEntry` handle.
 */
export function lazyFqnOf(entry: LazyEntryLike): string {
  return typeof entry === 'string' ? entry : entry.fqn;
}

/**
 * Declares a class by the FQN of its unit entry (or by its `lazyEntry` handle) for an area that
 * loads it on its first use, e.g. in `scheduler.lazy(...)`:
 * ```ts
 * const host = lazyHost<LoadedJob>(fqn, {
 *   errors: { invalid, unlisted, loadFailed },
 *   prepare: (target) => compileJob(target),
 * });
 * host.check(); // at the area's start: no unit lists the FQN → the start fails
 * const job = await host.load(); // on the first run, message or call
 * ```
 * Every call gives a new host, with its own load; the area keeps one per declaration.
 * @throws {DeveloperError} the area's `invalid` error for an FQN that is no dotted name.
 */
export function lazyHost<L>(entry: LazyEntryLike, spec: LazyHostSpec<L>): LazyHost<L> {
  const fqn = lazyFqnOf(entry);
  if (!isValidFqn(fqn)) {
    throw spec.errors.invalid(fqn);
  }
  return new LazyHostImpl<L>(fqn, spec);
}

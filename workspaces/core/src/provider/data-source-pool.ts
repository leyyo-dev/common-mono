import { DeveloperError } from '../errors/base.error.ts';
import { developerWhere } from '../errors/developer-where.ts';
import type { HookSet } from '../hook/hook-set.ts';
import type { HookAddOptions, HookTransport } from '../hook/hook-transport.ts';
import { testResets } from '../registry/test-resets.ts';
import { attachGuard } from './attach-guard.ts';
import { createAttachWatch, type AttachWatch } from './attach-watch.ts';
import { sourceNeeds, type MissingSource } from './source-needs.ts';

/** The name of an instance created without one (`dsr.4.4`). */
const DEFAULT_NAME = 'main';

/** What every instance of a data-source pool has: its name, unique in its pool. */
export interface DataSourceItem {
  /** The name of the instance (`main` by default). */
  readonly name: string;
}

/**
 * A class of instances of a pool, abstract ones included. Only its prototype and name are needed,
 * so classes with a protected constructor (every driver) fit too.
 */
export interface DataSourceClass<D> {
  /** The prototype every instance of the class has. */
  readonly prototype: D;
  /** The class name, for messages. */
  readonly name: string;
}

/**
 * The developer errors of a pool. The pool gives the values; each area writes its own key,
 * message, `hint` and `fix` as literals (`err.2.4`, `err.2.11`), so its keys stay what they are
 * (`leyyo.sql.not-found`) and the error pages of leyyo/site find every one.
 */
export interface DataSourcePoolErrors<D extends DataSourceItem> {
  /** `.not-found`: no instance of the name; `attached` are the names in the pool. */
  readonly notFound: (name: string, attached: readonly string[]) => DeveloperError;
  /** `.duplicate-name`: an instance of the name is already in the pool; `item` is the second. */
  readonly duplicateName: (item: D) => DeveloperError;
  /**
   * `.wrong-class`: `get(Class, name)` found an instance of another class. Without it the pool
   * throws `leyyo.core.data-source.wrong-class`.
   */
  readonly wrongClass?: (name: string, expected: string, found: D) => DeveloperError;
}

/** How an area makes its pool: `dataSourcePools.create<SqlBase, SqlHook>({ ... })`. */
export interface DataSourcePoolSpec<D extends DataSourceItem, H extends object> {
  /** The developer errors, with the area's own keys. */
  readonly errors: DataSourcePoolErrors<D>;
  /** The hooks of the area, attached with `hook(...)`; an area without hooks leaves it out. */
  readonly hooks?: HookSet<H>;
  /** Called once an instance is in the pool, e.g. to mark its stereotype. */
  readonly onAdd?: (item: D) => void;
  /**
   * The key the pool registers in `testResets` (`leyyo.sql.sqls`), so `testResets.$testRun()`
   * empties it; left out, the area registers it itself.
   */
  readonly resetKey?: string;
}

/**
 * The instances of a data-source area, by name: `sqls`, `brokers`, `caches`. A read (`get`,
 * `find`, `list`) attaches the setups left without `.attach()` first, so an application without
 * the area's host finds them too (sql-315).
 */
export interface DataSourcePool<D extends DataSourceItem, H extends object = object> {
  /**
   * The instance of the name (`main` when none is given).
   * @throws {DeveloperError} the area's `not-found` error when there is none.
   */
  get(name?: string): D;
  /**
   * The instance of the name, typed by its class (`main` when no name is given).
   * @throws {DeveloperError} the area's `not-found` error when there is none, its `wrong-class`
   * error when it is of another class.
   */
  get<C extends D>(cls: DataSourceClass<C>, name?: string): C;
  /** The instance of the name (`main` when none is given), or `undefined`. */
  find(name?: string): D | undefined;
  /** Every instance, in the order they were attached. */
  list(): D[];
  /**
   * Says the application needs an instance of the name (`main` when none is given), whatever its
   * technology: `sqls.needs('orders')`. It attaches nothing, so a package may call it too. The
   * start fails with `leyyo.core.data-source.needed`, naming every needed source of every pool
   * that was not attached by then.
   */
  needs(name?: string): void;
  /**
   * Attaches a hook of the area (`docs/hooks.md`): an object of its hook interface, or a transport
   * whose `send` takes its events. Only the application attaches.
   * @throws {DeveloperError} `leyyo.core.pool.attach-in-construction`,
   * `leyyo.core.pool.attach-from-package`, `leyyo.core.data-source.no-hooks` for an area without
   * hooks.
   */
  hook(hook: H | HookTransport, options?: HookAddOptions): void;
  /** Only for tests: forgets every instance, setup and hook without closing them. */
  $testReset(): void;
  /**
   * Members only leyyo packages use.
   * @internal
   */
  readonly $leyyo: DataSourcePoolLeyyo<D>;
}

/**
 * The members of `DataSourcePool` only leyyo packages use: its `$leyyo` view, for the setups and
 * the host of the area.
 * @internal
 */
export interface DataSourcePoolLeyyo<D extends DataSourceItem> {
  /** Remembers a setup until it is attached; the setup's constructor calls it. */
  track(setup: object): void;
  /** Forgets a setup that was built outside the pool (`$leyyo.build()` of a setup). */
  untrack(setup: object): void;
  /**
   * Adds an attached instance; `.attach()` of the setup calls it.
   * @throws {DeveloperError} the area's `duplicate-name` error.
   */
  add(setup: object, item: D): void;
  /**
   * Attaches every setup left without `.attach()`, in the order they were created; the area's host
   * calls it before it opens the connections.
   * @throws {DeveloperError} the errors of `attach()`.
   */
  verify(): void;
  /**
   * Every instance attached so far, without attaching the leftovers first: for a close at
   * shutdown, which must not build what was never started.
   */
  attached(): D[];
  /**
   * The watch of the pool: told of every instance once it is in the pool, after `onAdd`. The
   * area's host watches from its bootstrap hook to its shutdown, so one attached later joins the
   * lifecycle too, and keeps the opens it begins there until the start waited for them.
   */
  readonly watch: AttachWatch<D>;
}

/**
 * The pool of a data-source area. Exported so an area with members of its own (`scanners.scan`,
 * the relayed connections of an isolated worker) extends it; any other area takes its instance from
 * `dataSourcePools.create(...)`.
 */
export class DataSourcePoolImpl<
  D extends DataSourceItem,
  H extends object = object,
> implements DataSourcePool<D, H> {
  private readonly _spec: DataSourcePoolSpec<D, H>;
  private readonly _items = new Map<string, D>();
  private readonly _pending = new Set<object>();
  /** The names the application needs, each with the line that says so. */
  private readonly _needs = new Map<string, string | undefined>();
  private _view: DataSourcePoolLeyyo<D> | undefined;
  private readonly _watch: AttachWatch<D> = createAttachWatch<D>();
  /** Whether the leftovers are being attached; a read inside an attach does not start again. */
  private _isAttaching = false;

  /** Takes the spec of the area: its errors, hooks and what it does with a new instance. */
  constructor(spec: DataSourcePoolSpec<D, H>) {
    this._spec = spec;
    if (spec.resetKey !== undefined) {
      // Back to the start in a test: testResets.$testRun().
      testResets.register(spec.resetKey, () => {
        this.$testReset();
      });
    }
  }

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): DataSourcePoolLeyyo<D> {
    this._view ??= {
      track: (setup) => {
        this._pending.add(setup);
      },
      untrack: (setup) => {
        this._pending.delete(setup);
      },
      add: (setup, item) => {
        this._add(setup, item);
      },
      verify: () => {
        this._attachLeftovers();
      },
      attached: () => [...this._items.values()],
      watch: this._watch,
    };
    return this._view;
  }

  /** The instance of the name. */
  get(name?: string): D;
  /** The instance of the name, typed by its class. */
  get<C extends D>(cls: DataSourceClass<C>, name?: string): C;
  get<C extends D>(clsOrName?: string | DataSourceClass<C>, name?: string): D | C {
    const cls = typeof clsOrName === 'string' ? undefined : clsOrName;
    const given = (typeof clsOrName === 'string' ? clsOrName : name) ?? DEFAULT_NAME;
    const found = this.find(given);
    if (found === undefined) {
      throw this._spec.errors.notFound(given, [...this._items.keys()]);
    }
    if (cls !== undefined && !Object.prototype.isPrototypeOf.call(cls.prototype, found)) {
      throw this._wrongClass(given, cls.name, found);
    }
    return found;
  }

  find(name = DEFAULT_NAME): D | undefined {
    this._attachLeftovers();
    return this._items.get(name);
  }

  list(): D[] {
    this._attachLeftovers();
    return [...this._items.values()];
  }

  needs(name = DEFAULT_NAME): void {
    if (this._needs.has(name)) {
      return;
    }
    const holder: { stack?: string } = {};
    Error.captureStackTrace(holder);
    this._needs.set(name, developerWhere.find(holder.stack));
    sourceNeeds.add(this._missing);
  }

  hook(hook: H | HookTransport, options?: HookAddOptions): void {
    const hooks = this._spec.hooks;
    if (hooks === undefined) {
      throw new DeveloperError('leyyo.core.data-source.no-hooks', 'This pool takes no hooks', {
        hint: 'Only the areas with hooks of their own (docs/hooks.md) take them through their pool.',
        fix: 'Attach the hook to an area that has hooks (sqls.hook(...), brokers.hook(...)), or to every data source with dataSourceHooks.',
      });
    }
    hooks.add(hook, options);
  }

  $testReset(): void {
    this._items.clear();
    this._pending.clear();
    this._needs.clear();
    this._isAttaching = false;
    this._watch.$testReset();
    this._spec.hooks?.$testReset();
  }

  /** The needed instances the pool does not hold; one function, so the pool is added once. */
  private readonly _missing = (): readonly MissingSource[] =>
    [...this._needs]
      .filter(([name]) => this.find(name) === undefined)
      .map(([name, where]) => ({
        name,
        where,
        error: this._spec.errors.notFound(name, [...this._items.keys()]),
      }));

  /**
   * Adds an attached instance.
   * @throws {DeveloperError} the area's `duplicate-name` error.
   */
  private _add(setup: object, item: D): void {
    this._pending.delete(setup);
    if (this._items.has(item.name)) {
      throw this._spec.errors.duplicateName(item);
    }
    this._items.set(item.name, item);
    this._spec.onAdd?.(item);
    this._watch.added(item);
  }

  /**
   * Attaches every setup left without `.attach()`, in the order they were created. They were
   * checked where they were created, so the attach guard does not ask who reads the pool.
   */
  private _attachLeftovers(): void {
    if (this._pending.size === 0 || this._isAttaching) {
      return;
    }
    this._isAttaching = true;
    try {
      attachGuard.$leyyo.leftovers(() => {
        for (const setup of [...this._pending]) {
          (setup as { attach(): unknown }).attach();
        }
      });
    } finally {
      this._isAttaching = false;
    }
  }

  /** The area's `wrong-class` error, or the core's when the area has none. */
  private _wrongClass(name: string, expected: string, found: D): DeveloperError {
    const own = this._spec.errors.wrongClass;
    if (own !== undefined) {
      return own(name, expected, found);
    }
    const actual = found.constructor.name;
    return new DeveloperError(
      'leyyo.core.data-source.wrong-class',
      `The instance "${name}" of the pool is a ${actual}, not a ${expected}`,
      {
        name,
        expected,
        actual,
        hint: 'get(Class, name) checks that the instance of the name was created by that class or a subclass of it.',
        fix: `Ask with the class it was created with: get(${actual}, '${name}'), or ask for the name of a ${expected}.`,
      },
    );
  }
}

/** Makes the pools of the data-source areas. */
export interface DataSourcePools {
  /**
   * A new pool with its own state; each area creates one, once:
   * `export const sqls: SqlPool = dataSourcePools.create<SqlBase, SqlHook>({ errors, hooks })`.
   */
  create<D extends DataSourceItem, H extends object = object>(
    spec: DataSourcePoolSpec<D, H>,
  ): DataSourcePool<D, H>;
}

class DataSourcePoolsImpl implements DataSourcePools {
  create<D extends DataSourceItem, H extends object = object>(
    spec: DataSourcePoolSpec<D, H>,
  ): DataSourcePool<D, H> {
    return new DataSourcePoolImpl<D, H>(spec);
  }
}

/** Makes the pools of the data-source areas: `dataSourcePools.create(...)`. */
export const dataSourcePools: DataSourcePools = new DataSourcePoolsImpl();

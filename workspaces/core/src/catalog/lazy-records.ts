import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { logger } from '../log/logger.ts';
import { findByFqn, isValidFqn } from '../registry/fqn.ts';
import { registry, type AnyClass, type DecoratorLike } from '../registry/registry.ts';
import { catalog } from './catalog.ts';
import { lazyEntry, type LazyEntry } from './lazy-entry.ts';
import { lazyDef, lazyHashOf, lazyMode, type LazyOptions, type LazyRecord } from './lazy.ts';
import { defineUnit, type Unit } from './unit.ts';

/**
 * A method of a lazy host class in its record: the member and the arguments its method decorator
 * was given, as written (`{ member: 'created', args: ['orders.order-created'] }`). A method with
 * the decorator twice gives two.
 */
export interface LazyRecordMethod {
  readonly member: string;
  readonly args: readonly unknown[];
}

/**
 * The `data` of the record of a lazy host class (a listener, a worker, a subscriber): the first
 * argument of its class decorator, `{}` without one, and its methods with the area's method
 * decorator, sorted by member, then by the JSON of their arguments. `leyyo extract` writes it from the
 * source; `lazyRecords.hostDataOf` builds the same from a loaded class.
 */
export interface LazyHostData {
  readonly options: Readonly<Record<string, unknown>>;
  readonly methods: readonly LazyRecordMethod[];
}

/** The decorators of a lazy host area: the one of its classes and the one of their methods. */
export interface LazyHostDecorators {
  /** The class decorator (`Listener`), its definition or its factory. */
  readonly host: DecoratorLike;
  /** The method decorator (`OnEvent`), its definition or its factory. */
  readonly method: DecoratorLike;
}

/**
 * The records of the lazy classes (`@Lazy()`): `src/leyyo/gen/lazy.ts`, written by `leyyo extract`,
 * registers one per class, and the areas read them at their start instead of importing the
 * classes. Each record is the entry of a unit of its own, so the class loads through the catalog
 * (`lazyEntry`, `lazyHost`) on its first use, with its providers and hooks.
 */
export interface LazyRecords {
  /** Whether `LEYYO_LAZY=off`: every recorded class is imported before the start (tests). */
  readonly isOff: boolean;
  /**
   * Registers a record; the generated module calls it, once per class:
   * `export const reportSchedulerEntry: LazyEntry<ReportScheduler> = lazyRecords.register({ fqn,
   * kind: 'scheduler', file, data: { pattern: '0 3 * * *' }, hash, load: () => import('./x.ts') })`.
   * The same record registered again (a module loaded twice) gives the entry again.
   * @returns The typed handle on the class (`lazyEntry`).
   * @throws {DeveloperError} `leyyo.core.fqn.invalid` for an FQN that is no dotted name;
   * `leyyo.core.lazy.duplicate-record` when another record has the FQN;
   * `leyyo.core.lazy.isolated-without-url` for an isolated record without its URL;
   * `leyyo.core.lazy.isolated-in-unit` for an isolated record that names a shared unit;
   * `leyyo.core.lazy.unit-missing` when the shared unit a record names does not list its class.
   */
  register<T>(record: LazyRecord): LazyEntry<T>;
  /** The records of an area (`scheduler`, ...), in the order they were registered. */
  of(kind: string): readonly LazyRecord[];
  /** The record of the class with the FQN; `undefined` without one. */
  find(fqn: string): LazyRecord | undefined;
  /** The hash of a declaration, as `leyyo extract` writes it into a record. */
  hashOf(kind: string, data: unknown): string;
  /**
   * Compares the declaration of a loaded class (for a job: the options of its `@Scheduler`) with
   * its record; the area calls it once the class is loaded (at start for a class loaded then, on
   * the first use for a lazy one). A record that differs is stale: `leyyo extract` was not run after
   * the declaration changed, and the area timed the class by the old one until the next start.
   * Logged as the developer warning `leyyo.core.lazy.stale.record`; nothing is thrown.
   * @returns `false` when the record is stale; `true` when it fits or there is none.
   */
  verify(fqn: string, data: unknown): boolean;
  /**
   * The declaration of a loaded host class in the shape of its record (`LazyHostData`), in the
   * order `leyyo extract` writes it, so `verify(fqn, lazyRecords.hostDataOf(cls, ...))` compares the
   * two. The arguments of a method are those `keepArgs` kept with its options; without them the
   * options themselves when they are an array (a decorator of rest arguments, `@OnEvent('a', 'b')`),
   * else the options as the one argument. Trailing `undefined` arguments are left out, as
   * `leyyo extract` leaves them out. Static methods are not read, as `leyyo extract` reads none.
   */
  hostDataOf(cls: AnyClass, decorators: LazyHostDecorators): LazyHostData;
  /**
   * Loads the classes of every record of the kinds (`['listener', 'worker']`), through the catalog
   * as their first use does (once; a loaded one is found loaded), for what is built from every
   * class of an area when it is asked for (the AsyncAPI document): a lazy class exists only once it
   * is loaded. An isolated record (`@Isolated()`) is left out: the main thread never imports it.
   * A record whose load fails is logged as a warning and listed in `failed`; nothing is thrown.
   */
  load(kinds: readonly string[]): Promise<LazyLoadResult>;
  /**
   * Keeps the arguments a method decorator was given with the options it stores, for a decorator
   * that turns them into other options (`@OnJob('emails.send', { concurrency: 5 })` stores
   * `{ queue, concurrency }`): `hostDataOf` reads them back, so the record (the arguments as
   * written) and the loaded class compare alike. The options are kept by identity: a definition
   * with defaults copies them, so its arguments are lost; such a decorator keeps nothing.
   * ```ts
   * export const OnJob = onJobDef.factory((...args: [queue: MessagingTarget, options?: OnJobOptions]) =>
   *   onJobDef.decorate(lazyRecords.keepArgs(specOf(...args), args)),
   * );
   * ```
   * @returns The options.
   */
  keepArgs<O extends object>(options: O, args: readonly unknown[]): O;
}

/** What `lazyRecords.load` loaded. */
export interface LazyLoadResult {
  /** The classes loaded now or before, in the order their records were registered. */
  readonly classes: readonly AnyClass[];
  /** The FQNs of the records whose load failed (logged); the next call tries them again. */
  readonly failed: readonly string[];
}

const log = logger.named('leyyo.core.LazyRecords');

/** The key that orders the methods of a record: by member, then by the JSON of the arguments. */
const methodKeyOf = (m: LazyRecordMethod): string => `${m.member}\u0000${JSON.stringify(m.args)}`;

class LazyRecordsImpl implements LazyRecords {
  /** The arguments of the method decorators that turn them into other options, by those options. */
  private readonly _args = new WeakMap<object, readonly unknown[]>();

  get isOff(): boolean {
    return lazyMode.isOff;
  }

  register<T>(record: LazyRecord): LazyEntry<T> {
    if (!isValidFqn(record.fqn)) {
      throw new DeveloperError(
        'leyyo.core.fqn.invalid',
        `Invalid FQN of a lazy class "${record.fqn}"`,
        {
          fqn: record.fqn,
          file: record.file,
          hint: 'A lazy class is known at start by its FQN, the entry of the unit that imports its file.',
          fix: 'Give the class its FQN (@Fqn(FQN)) and run leyyo extract again; never edit src/leyyo/gen/lazy.ts by hand.',
        },
      );
    }
    if (record.isolated === true && record.url === undefined) {
      throw new DeveloperError(
        'leyyo.core.lazy.isolated-without-url',
        `The record of the isolated class ${record.fqn} has no URL`,
        {
          fqn: record.fqn,
          file: record.file,
          hint: 'An isolated class (@Isolated) runs in a worker, which imports its file by the URL of the record; the load thunk cannot cross into a worker.',
          fix: 'Run leyyo extract again: it writes url beside load; never edit src/leyyo/gen/lazy.ts by hand.',
        },
      );
    }
    if (record.isolated === true && record.unit !== undefined) {
      throw new DeveloperError(
        'leyyo.core.lazy.isolated-in-unit',
        `The isolated class ${record.fqn} cannot share the unit ${record.unit}`,
        {
          fqn: record.fqn,
          unit: record.unit,
          file: record.file,
          hint: 'A shared unit imports the files of all its classes on the main thread at the first use of one; an isolated class (@Isolated) is never imported there, each of its calls runs in a worker that imports its file alone.',
          fix: `Remove the unit from @Lazy on the class in ${record.file} (@Lazy() with @Isolated()), or remove @Isolated(); then run leyyo extract again.`,
        },
      );
    }
    const known = catalog.$leyyo.recordOf(record.fqn);
    if (
      known !== undefined &&
      (known.hash !== record.hash || known.file !== record.file || known.unit !== record.unit)
    ) {
      throw new DeveloperError(
        'leyyo.core.lazy.duplicate-record',
        `Two lazy classes are recorded as ${record.fqn}`,
        {
          fqn: record.fqn,
          files: [known.file, record.file],
          hint: 'A lazy class is found by its FQN; two records with one FQN are two classes of one name, or two generated modules of one package.',
          fix: `Give one of the classes in ${known.file} and ${record.file} its own FQN, and import one src/leyyo/gen/lazy.ts per package.`,
        },
      );
    }
    if (known === undefined) {
      // A record forgotten by a test reset takes its unit back: the catalog keeps every unit.
      const unit =
        record.unit === undefined
          ? (catalog.$leyyo.recordUnitOf(record.fqn) ??
            defineUnit(`${record.fqn}.lazy`, { entries: { [record.fqn]: record.load } }))
          : this._sharedUnitOf(record, record.unit);
      catalog.$leyyo.addRecord(record, unit);
    }
    return lazyEntry<T>(record.fqn);
  }

  of(kind: string): readonly LazyRecord[] {
    return catalog.$leyyo.records().filter((r) => r.kind === kind);
  }

  find(fqn: string): LazyRecord | undefined {
    return catalog.$leyyo.recordOf(fqn);
  }

  hashOf(kind: string, data: unknown): string {
    return lazyHashOf(kind, data);
  }

  verify(fqn: string, data: unknown): boolean {
    const record = catalog.$leyyo.recordOf(fqn);
    if (record === undefined) {
      return true;
    }
    const isUnitKept = this._verifyUnit(record);
    if (lazyHashOf(record.kind, data) === record.hash) {
      return isUnitKept;
    }
    developerWarnings.warn(
      'leyyo.core.lazy.stale.record',
      `The record of ${fqn} is stale: its class declares something else`,
      {
        fqn,
        kind: record.kind,
        file: record.file,
        recorded: record.data,
        hint: 'The area read the record at start, so it runs the class by the recorded declaration until the next start; leyyo extract was not run after the declaration of the class changed.',
        fix: 'Run leyyo extract (npm run dev runs it on every change) and commit src/leyyo/gen/lazy.ts; leyyo extract --check in the commit hook and the CI catches it before.',
      },
    );
    return false;
  }

  hostDataOf(cls: AnyClass, decorators: LazyHostDecorators): LazyHostData {
    const [host] = registry.decoratorsOf(cls, { def: decorators.host });
    const options = (host?.options ?? {}) as Readonly<Record<string, unknown>>;
    const methods = registry
      .decoratorsOf(cls, { def: decorators.method })
      .filter((e) => !e.isStatic)
      .map((e) => ({ member: e.member ?? '', args: this._argsOf(e.options) }))
      .sort((a, b) => {
        const [left, right] = [methodKeyOf(a), methodKeyOf(b)];
        return left < right ? -1 : left > right ? 1 : 0;
      });
    return { options, methods };
  }

  keepArgs<O extends object>(options: O, args: readonly unknown[]): O {
    this._args.set(options, [...args]);
    return options;
  }

  async load(kinds: readonly string[]): Promise<LazyLoadResult> {
    const records = catalog.$leyyo
      .records()
      .filter((r) => kinds.includes(r.kind) && r.isolated !== true);
    const classes: AnyClass[] = [];
    const failed: string[] = [];
    for (const record of records) {
      try {
        classes.push(await lazyEntry(record.fqn).load());
      } catch (e) {
        log.warn('a lazy class could not be loaded', BaseError.cast(e), {
          fqn: record.fqn,
          kind: record.kind,
          file: record.file,
        });
        failed.push(record.fqn);
      }
    }
    return { classes, failed };
  }

  /**
   * Compares the unit the loaded class names (`@Lazy({ unit })`) with the one of its record: a
   * plain name is the last part of the recorded FQN, a dotted one the whole. A class that is not
   * found by its FQN (not loaded) fits.
   * @returns `false`, with the warning `leyyo.core.lazy.stale.record`, when they differ.
   */
  private _verifyUnit(record: LazyRecord): boolean {
    const cls = findByFqn(record.fqn);
    if (typeof cls !== 'function') {
      return true;
    }
    const [lazy] = registry.decoratorsOf(cls as AnyClass, { def: lazyDef });
    if (lazy === undefined) {
      return true;
    }
    const declared = (lazy.options as LazyOptions | undefined)?.unit;
    const isKept =
      declared === undefined
        ? record.unit === undefined
        : record.unit === declared || record.unit?.endsWith(`.${declared}`) === true;
    if (!isKept) {
      developerWarnings.warn(
        'leyyo.core.lazy.stale.record',
        `The record of ${record.fqn} is stale: its class names another unit`,
        {
          fqn: record.fqn,
          kind: record.kind,
          file: record.file,
          recorded: record.unit,
          declared,
          hint: 'The class loaded with the unit of its record, so it came alone or with other classes than @Lazy({ unit }) says now; leyyo extract was not run after the unit of the class changed.',
          fix: 'Run leyyo extract (npm run dev runs it on every change) and commit src/leyyo/gen/lazy.ts; leyyo extract --check in the commit hook and the CI catches it before.',
        },
      );
    }
    return isKept;
  }

  /**
   * The shared unit a record names (`@Lazy({ unit })`): the one the generated module defined
   * before the record, which lists the class among its entries.
   * @throws {DeveloperError} `leyyo.core.lazy.unit-missing` when no unit of that FQN lists it.
   */
  private _sharedUnitOf(record: LazyRecord, fqn: string): Unit {
    const unit = catalog.unitOf(record.fqn);
    if (unit?.fqn !== fqn) {
      throw new DeveloperError(
        'leyyo.core.lazy.unit-missing',
        `The unit ${fqn} of the lazy class ${record.fqn} does not list it`,
        {
          fqn: record.fqn,
          unit: fqn,
          listedBy: unit?.fqn,
          file: record.file,
          hint: 'A class of @Lazy({ unit }) loads through the unit of that name, which src/leyyo/gen/lazy.ts defines (defineUnit) with the files of all its classes before it registers their records; the record was registered without it, or another unit lists the class.',
          fix:
            unit === undefined
              ? 'Run leyyo extract again and import the whole src/leyyo/gen/lazy.ts; never edit it or copy records out of it by hand.'
              : `Remove ${record.fqn} from the entries of ${unit.fqn}, or remove the unit from @Lazy on the class in ${record.file}; then run leyyo extract again.`,
        },
      );
    }
    return unit;
  }

  /** The arguments of a method decorator from the options it stored (`hostDataOf`). */
  private _argsOf(options: unknown): readonly unknown[] {
    const kept =
      typeof options === 'object' && options !== null ? this._args.get(options) : undefined;
    const args = [...(kept ?? (Array.isArray(options) ? (options as unknown[]) : [options]))];
    while (args.length > 0 && args.at(-1) === undefined) {
      args.pop();
    }
    return args;
  }
}

/** The records of the lazy classes of the process. */
export const lazyRecords: LazyRecords = new LazyRecordsImpl();

import { DeveloperError } from '../errors/base.error.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { isValidFqn } from '../registry/fqn.ts';
import { catalog } from './catalog.ts';
import { lazyEntry, type LazyEntry } from './lazy-entry.ts';
import { lazyHashOf, lazyMode, type LazyRecord } from './lazy.ts';
import { defineUnit } from './unit.ts';

/**
 * The records of the lazy classes (`@Lazy()`): `src/leyyo.lazy.gen.ts`, written by `leyyo gen`,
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
   * `leyyo.core.lazy.duplicate-record` when another record has the FQN.
   */
  register<T>(record: LazyRecord): LazyEntry<T>;
  /** The records of an area (`scheduler`, ...), in the order they were registered. */
  of(kind: string): readonly LazyRecord[];
  /** The record of the class with the FQN; `undefined` without one. */
  find(fqn: string): LazyRecord | undefined;
  /** The hash of a declaration, as `leyyo gen` writes it into a record. */
  hashOf(kind: string, data: unknown): string;
  /**
   * Compares the declaration of a loaded class (for a job: the options of its `@Scheduler`) with
   * its record; the area calls it once the class is loaded (at start for a class loaded then, on
   * the first use for a lazy one). A record that differs is stale: `leyyo gen` was not run after
   * the declaration changed, and the area timed the class by the old one until the next start.
   * Logged as the developer warning `leyyo.core.lazy.stale.record`; nothing is thrown.
   * @returns `false` when the record is stale; `true` when it fits or there is none.
   */
  verify(fqn: string, data: unknown): boolean;
}

class LazyRecordsImpl implements LazyRecords {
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
          fix: 'Give the class its FQN (@Fqn(FQN)) and run leyyo gen again; never edit src/leyyo.lazy.gen.ts by hand.',
        },
      );
    }
    const known = catalog.$leyyo.recordOf(record.fqn);
    if (known !== undefined && (known.hash !== record.hash || known.file !== record.file)) {
      throw new DeveloperError(
        'leyyo.core.lazy.duplicate-record',
        `Two lazy classes are recorded as ${record.fqn}`,
        {
          fqn: record.fqn,
          files: [known.file, record.file],
          hint: 'A lazy class is found by its FQN; two records with one FQN are two classes of one name, or two generated modules of one package.',
          fix: `Give one of the classes in ${known.file} and ${record.file} its own FQN, and import one src/leyyo.lazy.gen.ts per package.`,
        },
      );
    }
    if (known === undefined) {
      // A record forgotten by a test reset takes its unit back: the catalog keeps every unit.
      const unit =
        catalog.$leyyo.recordUnitOf(record.fqn) ??
        defineUnit(`${record.fqn}.lazy`, { entries: { [record.fqn]: record.load } });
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
    if (record === undefined || lazyHashOf(record.kind, data) === record.hash) {
      return true;
    }
    developerWarnings.warn(
      'leyyo.core.lazy.stale.record',
      `The record of ${fqn} is stale: its class declares something else`,
      {
        fqn,
        kind: record.kind,
        file: record.file,
        recorded: record.data,
        hint: 'The area read the record at start, so it runs the class by the recorded declaration until the next start; leyyo gen was not run after the declaration of the class changed.',
        fix: 'Run leyyo gen (npm run dev runs it on every change) and commit src/leyyo.lazy.gen.ts; leyyo gen --check in the commit hook and the CI catches it before.',
      },
    );
    return false;
  }
}

/** The records of the lazy classes of the process. */
export const lazyRecords: LazyRecords = new LazyRecordsImpl();

import { createHash } from 'node:crypto';
import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import { registry } from '../registry/registry.ts';

/**
 * The record of a lazy class (`@Lazy()`), written by `leyyo gen` into `src/leyyo.lazy.gen.ts` and
 * passed to `lazyRecords.register`: what the start needs of the class, without importing it.
 */
export interface LazyRecord {
  /** The FQN of the class. */
  readonly fqn: string;
  /**
   * The area the class belongs to, which reads the record at its start: `scheduler` (a job of
   * `@Scheduler`); later `listener`, `controller`, ...
   */
  readonly kind: string;
  /** The file of the class, relative to the package (`src/jobs/report.scheduler.ts`), for messages. */
  readonly file: string;
  /**
   * The declaration the area needs at start, as `leyyo gen` read it from the decorator of the area
   * (for a job: the options of `@Scheduler`); plain JSON values only.
   */
  readonly data: Readonly<Record<string, unknown>>;
  /** `lazyRecords.hashOf(kind, data)` when `leyyo gen` wrote it: a stale record is told by it. */
  readonly hash: string;
  /** Imports the file of the class: a literal `() => import('./x.ts')`, so bundlers see it. */
  readonly load: () => Promise<unknown>;
  /**
   * The absolute URL of the file of the class, beside `load`:
   * `new URL('./jobs/x.ts', import.meta.url).href`. A worker imports it by itself (`isolated`),
   * where the `load` thunk cannot go; in a build, where the `.ts` file is missing, the `.js` beside
   * it is read. Modules generated before it was written have none.
   */
  readonly url?: string;
  /**
   * `true` when the class carries `@Isolated()`: its area runs it in a worker of its own
   * (`isolated.entry(fqn, url)`), and the main thread never imports it.
   */
  readonly isolated?: boolean;
}

/** The modes of `LEYYO_LAZY`. */
const MODES: readonly string[] = ['on', 'off'];

/**
 * How lazy classes load in this process, from `LEYYO_LAZY`: `on` (the default) imports the file
 * of a class on its first use, `off` imports every recorded class before the start (tests), as if
 * the entry imported them. Read from the environment like `LEYYO_TASK`, at the start.
 */
export interface LazyMode {
  /**
   * Whether `LEYYO_LAZY=off`.
   * @throws {DeveloperError} `leyyo.core.lazy.invalid-mode` for a value other than `on` and `off`.
   */
  readonly isOff: boolean;
}

class LazyModeImpl implements LazyMode {
  get isOff(): boolean {
    const value = process.env['LEYYO_LAZY'];
    if (value === undefined || value === '') {
      return false;
    }
    if (!MODES.includes(value)) {
      throw new DeveloperError(
        'leyyo.core.lazy.invalid-mode',
        `LEYYO_LAZY is on or off: ${value}`,
        {
          value,
          hint: 'LEYYO_LAZY=off imports every lazy class (@Lazy) before the start, as tests want; on (the default) imports each on its first use.',
          fix: 'Set LEYYO_LAZY=off in the test setup (vitest.config.ts: test.env), or leave it out.',
        },
      );
    }
    return value === 'off';
  }
}

/** The mode of the process. */
export const lazyMode: LazyMode = new LazyModeImpl();

/** The value with the keys of its plain objects sorted, so two equal declarations hash alike. */
const canonicalOf = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((i) => canonicalOf(i));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalOf((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
};

/**
 * The hash of a declaration: the first 16 hex digits of the SHA-256 of its canonical JSON (keys
 * sorted; `undefined` and functions left out, as JSON leaves them). `leyyo gen` writes it into a
 * record and the area compares it with the class's own declaration once the class is loaded.
 */
export function lazyHashOf(kind: string, data: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify({ kind, data: canonicalOf(data) }))
    .digest('hex')
    .slice(0, 16);
}

/** The definition of `@Lazy`. */
export const lazyDef = builtin('leyyo.core.Lazy', () =>
  registry.$leyyo.defineSystem({
    fqn: 'leyyo.core.Lazy',
    targets: ['class'],
    inherit: 'none',
  }),
);

/**
 * Marks a class whose file stays unloaded until its first use: `leyyo gen` writes its record
 * (`src/leyyo.lazy.gen.ts`) with the declaration its area needs at start, e.g. a job's pattern,
 * and the area takes the job from the record instead of the class. The declaration stays on the
 * class:
 * ```ts
 * @Lazy()
 * @Scheduler({ pattern: '0 3 * * *' })
 * export class ReportScheduler extends BaseScheduler { ... }
 * ```
 * A marked class that loads at start anyway (imported by other code, or without a record since
 * `leyyo gen` was not run) works as an eager one, with the warning `leyyo.core.lazy.loaded.at.start`.
 */
export const Lazy = lazyDef.factory(() => lazyDef.decorate());

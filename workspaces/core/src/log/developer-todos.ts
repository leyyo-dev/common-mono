import fs from 'node:fs';
import path from 'node:path';
import { CommonConfig } from '../config/common.config.ts';
import { config } from '../config/engine.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { peekFqn } from '../registry/fqn.ts';
import { developerSink } from './developer-sink.ts';
import { logger } from './logger.ts';

const log = logger.named('leyyo.core.DeveloperTodos');

/** The file of the developer's to-dos, in the folder the application runs from. */
const FILE_NAME = '.TODO.md';

/** How many problems found before the config is loaded wait for the file. */
const MAX_PENDING = 50;

/**
 * The problems found while running that only a developer can fix (a missing type record, a
 * missing permission, a wrong setup), written to `.TODO.md` in the folder the application runs
 * from, on a developer machine only (`IS_LOCAL`; g:tdo.1). It is the one sink of the developer's
 * mistakes (common-1719): every log line that carries a `DeveloperError` (also as a cause of the
 * logged error), every warning `developerWarnings` logs and what is reported or written here
 * directly. An entry is complete: the key, `where`, the hint and the fix, the params with the
 * sensitive values, the stack and its causes, so the developer acts on it without the logs. A
 * problem is written once per run (by its object, and a developer error or warning by its key,
 * place and message), so a mistake that fails every call is one entry. Problems found before the
 * config is loaded wait (at most 50) until it says whether this is a developer machine. The file is
 * never committed (`.gitignore`); the lifecycle deletes it when it starts, so it holds the problems
 * of the current run.
 */
export interface DeveloperTodos {
  /** The path of the file. */
  readonly path: string;
  /** Whether the application runs on a developer machine (`IS_LOCAL` of `CommonConfig`). */
  readonly isOn: boolean;
  /**
   * On a developer machine logs `error` at `error` and writes it to the file, and returns `true`:
   * the caller goes on without throwing. Elsewhere returns `false`: the caller throws it, and it is
   * logged once where it is handled. Writing never throws; a file that cannot be written is
   * logged.
   */
  report(error: unknown): boolean;
  /**
   * Writes `problem` (an error or a `DeveloperWarning`) to the file on a developer machine without
   * logging it: for a problem the caller throws anyway, which is logged once where it is handled.
   * Never throws.
   */
  write(problem: unknown): void;
  /**
   * Deletes the file and forgets what was written, then writes the problems that waited for the
   * config; the lifecycle calls it when it starts on a developer machine.
   */
  clear(): void;
  /**
   * Starts the file of this run with `problem` when the config could not load: a wrong value of
   * the environment stops the start before `isOn` can be read, so the caller says whether the
   * process runs on a developer machine (`IS_LOCAL` from the sources as they are). Never throws.
   */
  writeUnloaded(problem: unknown, isLocal: boolean): void;
  /** Forgets what was written and what waits. Only for tests. */
  $testReset(): void;
}

type Problem = BaseError | DeveloperWarning;

class DeveloperTodosImpl implements DeveloperTodos {
  /** The problems written in this run, so a problem logged twice is one entry. */
  private _written = new WeakSet<object>();
  /** The key, place and message of the developer problems written in this run. */
  private _ids = new Set<string>();
  /** The problems found before the config was loaded. */
  private _pending: Problem[] = [];

  get path(): string {
    return path.join(process.cwd(), FILE_NAME);
  }

  get isOn(): boolean {
    return config.isLoaded && config.get(CommonConfig).isLocal;
  }

  report(error: unknown): boolean {
    if (!this.isOn) {
      return false;
    }
    const cast = BaseError.cast(error);
    // The line hands a developer error over to the sink, which writes it; written here otherwise.
    log.error('a problem for the developer, written to .TODO.md', cast);
    this._take(cast);
    return true;
  }

  write(problem: unknown): void {
    this._take(problem instanceof DeveloperWarning ? problem : BaseError.cast(problem));
  }

  clear(): void {
    this._written = new WeakSet();
    this._ids = new Set();
    try {
      fs.rmSync(this.path, { force: true });
    } catch (e) {
      log.warn('.TODO.md could not be deleted', e, {
        path: this.path,
      });
    }
    if (this.isOn) {
      this._flush();
    }
  }

  writeUnloaded(problem: unknown, isLocal: boolean): void {
    if (!isLocal) {
      return;
    }
    this._written = new WeakSet();
    this._ids = new Set();
    try {
      fs.rmSync(this.path, { force: true });
    } catch {
      // The entry below says what could not be written.
    }
    this._flush();
    this._append(problem instanceof DeveloperWarning ? problem : BaseError.cast(problem));
  }

  $testReset(): void {
    this._written = new WeakSet();
    this._ids = new Set();
    this._pending = [];
  }

  /** Writes a problem on a developer machine; keeps it until the config is loaded. */
  private _take(problem: Problem): void {
    if (!config.isLoaded) {
      if (this._pending.length < MAX_PENDING) {
        this._pending.push(problem);
      }
      return;
    }
    if (!this.isOn) {
      this._pending = [];
      return;
    }
    this._flush();
    this._append(problem);
  }

  /** Writes the problems that waited for the config. */
  private _flush(): void {
    const pending = this._pending;
    this._pending = [];
    for (const problem of pending) {
      this._append(problem);
    }
  }

  private _append(problem: Problem): void {
    if (this._written.has(problem)) {
      return;
    }
    this._written.add(problem);
    const id = this._idOf(problem);
    if (id !== undefined) {
      if (this._ids.has(id)) {
        return;
      }
      this._ids.add(id);
    }
    try {
      fs.appendFileSync(this.path, this._entryOf(problem));
    } catch (e) {
      log.warn('.TODO.md could not be written', e, {
        path: this.path,
      });
    }
  }

  /** The key, place and message of a developer error or warning; `undefined` for other errors. */
  private _idOf(problem: Problem): string | undefined {
    if (problem instanceof DeveloperWarning) {
      return ['warning', problem.key, problem.where ?? '', problem.message].join('\u0000');
    }
    if (problem instanceof DeveloperError) {
      return ['error', problem.code, problem.where ?? '', problem.message].join('\u0000');
    }
    return undefined;
  }

  /**
   * One entry: a heading, the page of a leyyo key on the site, the key, `where`, the hint and the
   * fix, the params with the sensitive values, the stack with its causes (none for a warning,
   * which is never thrown).
   */
  private _entryOf(problem: Problem): string {
    const isWarning = problem instanceof DeveloperWarning;
    const values = isWarning ? { ...problem.params } : { ...problem.params, ...problem.sensitive };
    const key = isWarning
      ? problem.key
      : problem instanceof DeveloperError
        ? problem.code
        : undefined;
    const where = isWarning || problem instanceof DeveloperError ? problem.where : undefined;
    const address = isWarning || problem instanceof DeveloperError ? problem.address : undefined;
    const hint = problem.params['hint'];
    const fix = problem.params['fix'];
    const facts = [
      ...(key === undefined ? [] : [`- Key: \`${key}\``]),
      ...(where === undefined ? [] : [`- Where: ${where}`]),
      ...(typeof hint === 'string' ? [`- Hint: ${hint}`] : []),
      ...(typeof fix === 'string' ? ['- Fix:', '', '```text', fix, '```'] : []),
    ];
    return [
      // Named by the FQN of its class, as its log line names it (`leyyo.core.DeveloperError`).
      `## ${new Date().toISOString()} ${peekFqn(problem.constructor) ?? problem.name}: ${problem.message}`,
      '',
      ...(address === undefined ? [] : [`See ${address}`, '']),
      ...(facts.length === 0 ? [] : [...facts, '']),
      '```json',
      this._json(values),
      '```',
      '',
      ...(isWarning
        ? []
        : ['```text', problem.stack ?? `${problem.name}: ${problem.message}`, '```', '']),
      '',
    ].join('\n');
  }

  /** The values as JSON; a value JSON cannot write (a bigint, a cycle) as its text. */
  private _json(values: object): string {
    const seen = new WeakSet<object>();
    try {
      return JSON.stringify(
        values,
        (_key, value: unknown) => {
          if (typeof value === 'bigint') {
            return value.toString();
          }
          if (typeof value === 'object' && value !== null) {
            if (seen.has(value)) {
              return '[cycle]';
            }
            seen.add(value);
          }
          return value;
        },
        2,
      );
    } catch {
      return '(values that cannot be written as JSON)';
    }
  }
}

/** The developer's to-dos of the current run (`.TODO.md`). */
export const developerTodos: DeveloperTodos = new DeveloperTodosImpl();

// Every developer error on a log line and every developer warning (common-1719).
developerSink.onProblem((problem) => {
  developerTodos.write(problem);
});

// A missing type record is a problem for the developer: written here, thrown by `get` all the same.
typeRecords.onMissing((error) => {
  developerTodos.write(error);
});

import fs from 'node:fs';
import path from 'node:path';
import { CommonConfig } from '../config/common.config.ts';
import { config } from '../config/engine.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { peekFqn } from '../registry/fqn.ts';
import { logger } from './logger.ts';

const log = logger.named('leyyo.core.DeveloperTodos');

/** The file of the developer's to-dos, in the folder the application runs from. */
const FILE_NAME = '.TODO.md';

/**
 * The problems found while running that only a developer can fix (a missing type record, a
 * missing permission, a wrong setup), written to `.TODO.md` in the folder the application runs
 * from, on a developer machine only (`IS_LOCAL`; g:tdo.1). An entry is complete: the message, the
 * params with the sensitive values, the stack and its causes, so the developer acts on it without
 * the logs. The file is never committed (`.gitignore`); the lifecycle deletes it when it starts,
 * so it holds the problems of the current run.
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
   * Writes `error` to the file on a developer machine without logging it: for a problem the caller
   * throws anyway, which is logged once where it is handled. Never throws.
   */
  write(error: unknown): void;
  /** Deletes the file; the lifecycle calls it when it starts on a developer machine. */
  clear(): void;
}

class DeveloperTodosImpl implements DeveloperTodos {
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
    log.error('a problem for the developer, written to .TODO.md', cast);
    this._append(cast);
    return true;
  }

  write(error: unknown): void {
    if (this.isOn) {
      this._append(BaseError.cast(error));
    }
  }

  clear(): void {
    try {
      fs.rmSync(this.path, { force: true });
    } catch (e) {
      log.warn('.TODO.md could not be deleted', e, {
        path: this.path,
      });
    }
  }

  private _append(error: BaseError): void {
    try {
      fs.appendFileSync(this.path, this._entryOf(error));
    } catch (e) {
      log.warn('.TODO.md could not be written', e, {
        path: this.path,
      });
    }
  }

  /**
   * One entry: a heading, the page of a leyyo key on the site, the params with the sensitive
   * values, the stack with its causes.
   */
  private _entryOf(error: BaseError): string {
    const values = { ...error.params, ...error.sensitive };
    const address = error instanceof DeveloperError ? error.address : undefined;
    return [
      // Named by the FQN of its class, as its log line names it (`leyyo.core.DeveloperError`).
      `## ${new Date().toISOString()} ${peekFqn(error.constructor) ?? error.name}: ${error.message}`,
      '',
      ...(address === undefined ? [] : [`See ${address}`, '']),
      '```json',
      this._json(values),
      '```',
      '',
      '```text',
      error.stack ?? `${error.name}: ${error.message}`,
      '```',
      '',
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

// A missing type record is a problem for the developer: written here, thrown by `get` all the same.
typeRecords.onMissing((error) => {
  developerTodos.write(error);
});

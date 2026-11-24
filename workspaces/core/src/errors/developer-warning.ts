import { DeveloperError } from './base.error.ts';
import { developerWhere } from './developer-where.ts';
import type { ErrorParams } from './types.ts';

/** A key of a warning: lowercase words joined by `.`, at least two (`leyyo.core.config.unmatched`). */
const KEY = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/;

/**
 * A recommendation the code does not follow (a class grown too large, a setting that works but is
 * discouraged): the parts of a `DeveloperError` without its failure. It never extends `Error` and
 * is never thrown; `developerWarnings.emit(...)` logs it at `warn`, once per key and place, and the
 * text log of a developer machine prints it as the same block as a developer error. Like Node's
 * `process.emitWarning` and Angular's dev-mode warnings.
 *
 * It guides like a developer error: the message says what happened, `where` is the line of the
 * application's code, the `hint` param why it is recommended, the `fix` param how to follow it.
 */
export class DeveloperWarning {
  /** Always `DeveloperWarning`; the log writes it as the name. */
  readonly name: string = 'DeveloperWarning';
  /** Always `developer`, the group of developer errors. */
  readonly group: string = 'developer';
  /** The stable key of the case, e.g. `leyyo.core.override.empty`. */
  readonly key: string;
  readonly message: string;
  /** Structured data of the case, with `hint` and `fix`. */
  readonly params: Readonly<ErrorParams>;
  /**
   * The line of the application's code it points at: the `where` param when the caller knows it,
   * else the first frame of the stack outside leyyo.
   */
  readonly where: string | undefined;

  /**
   * Creates a warning whose message is its key.
   * @param key Stable key of the case, e.g. `leyyo.core.override.empty`.
   * @param params Structured data of the case.
   */
  constructor(key: string, params?: ErrorParams);

  /**
   * Creates a warning with its own message.
   * @param key Stable key of the case, e.g. `leyyo.core.override.empty`.
   * @param message Developer-facing explanation.
   * @param params Structured data of the case.
   */
  constructor(key: string, message: string, params?: ErrorParams);

  constructor(key: string, messageOrParams: string | ErrorParams = {}, params: ErrorParams = {}) {
    DeveloperWarning.check(key);
    const hasMessage = typeof messageOrParams === 'string';
    this.key = key;
    this.message = hasMessage ? messageOrParams : key;
    this.params = hasMessage ? params : messageOrParams;
    const given = this.params['where'];
    if (typeof given === 'string') {
      this.where = given;
    } else {
      const holder: { stack?: string } = {};
      // The frames from the caller of the constructor on; the first line is the header.
      Error.captureStackTrace(holder, DeveloperWarning);
      this.where = developerWhere.find(holder.stack);
    }
  }

  /**
   * The page of the key on the leyyo site, `https://leyyo.dev/e-<key>/` (common-229); `undefined`
   * for a key outside leyyo. Kept out of the message and the params; the logs print it.
   */
  get address(): string | undefined {
    return DeveloperError.addressOf(this.key);
  }

  /** Whether `key` has the form of a warning key: dot case, at least two words. */
  static isKey(key: string): boolean {
    return KEY.test(key);
  }

  /**
   * Throws when `key` is not a warning key.
   * @throws {DeveloperError} `leyyo.core.warning.invalid-key`.
   */
  static check(key: string): void {
    if (!KEY.test(key)) {
      throw new DeveloperError(
        'leyyo.core.warning.invalid-key',
        `A developer warning key is lowercase words joined by dots: ${key}`,
        {
          key,
          hint: 'Warning keys are dot case (leyyo.core.override.empty) and kebab keys belong to developer errors, so @Suppress can tell a warning from an error.',
          fix: `Write the key as words joined by dots, e.g. ${key
            .toLowerCase()
            .replaceAll(/[^a-z0-9.]+/g, '.')
            .replaceAll(/\.{2,}/g, '.')}.`,
        },
      );
    }
  }
}

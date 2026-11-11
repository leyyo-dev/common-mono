import { DeveloperWarning } from '../errors/developer-warning.ts';
import type { ErrorParams } from '../errors/types.ts';
import { logger } from './logger.ts';

/**
 * Logs developer warnings (`DeveloperWarning`): at `warn`, once per key and place, so a check that
 * runs again (at every start of a test, in a loop) never repeats a line.
 */
export interface DeveloperWarnings {
  /**
   * Logs a warning, unless one with the same key and place was logged before.
   * @returns Whether it was logged now.
   */
  emit(warning: DeveloperWarning): boolean;
  /**
   * Creates the warning and logs it: `developerWarnings.warn('leyyo.core.size.endpoints',
   * 'OrderController has 14 endpoints', { hint, fix, where })`.
   * @returns The warning, logged or not.
   */
  warn(key: string, message: string, params?: ErrorParams): DeveloperWarning;
  /** Forgets which warnings were logged. Only for tests. */
  $testReset(): void;
}

class DeveloperWarningsImpl implements DeveloperWarnings {
  private readonly _seen = new Set<string>();

  emit(warning: DeveloperWarning): boolean {
    const id = `${warning.key}\u0000${warning.where ?? ''}`;
    if (this._seen.has(id)) {
      return false;
    }
    this._seen.add(id);
    logger.named('leyyo.core.DeveloperWarning').warn('developer warning', warning, {});
    return true;
  }

  warn(key: string, message: string, params: ErrorParams = {}): DeveloperWarning {
    const warning = new DeveloperWarning(key, message, params);
    this.emit(warning);
    return warning;
  }

  $testReset(): void {
    this._seen.clear();
  }
}

/** Logs developer warnings once per key and place. */
export const developerWarnings: DeveloperWarnings = new DeveloperWarningsImpl();

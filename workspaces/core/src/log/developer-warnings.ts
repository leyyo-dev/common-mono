import { settings } from '../config/settings.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import type { ErrorParams } from '../errors/types.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { contractNames } from '../types/contract-names.ts';
import { developerSink } from './developer-sink.ts';
import { logger } from './logger.ts';
import { suppressions, type WarningTarget } from './suppress.ts';
import { WarningSettings } from './warning.settings.ts';

const log = logger.named('leyyo.core.DeveloperWarning');

/**
 * Logs developer warnings (`DeveloperWarning`): at `warn`, once per key, place and message, so a
 * check that runs again (at every start of a test, in a loop) never repeats a line. A warning about
 * a class (or a member of it) that carries `@Suppress(key, reason)` is logged at `debug` with the
 * reason instead. A warning logged at `warn` goes to the developer's to-dos (`.TODO.md`) on a
 * developer machine, also when the level `warn` is off.
 */
export interface DeveloperWarnings {
  /**
   * Logs a warning, unless one with the same key, place and message was logged before.
   * @param warning The warning.
   * @param target The class (and member) it is about; its `@Suppress` decorators can silence it.
   * @returns Whether it was logged now at `warn`; `false` for a repeat or a silenced one.
   */
  emit(warning: DeveloperWarning, target?: WarningTarget): boolean;
  /**
   * Creates the warning and logs it: `developerWarnings.warn('leyyo.core.override.empty',
   * 'PriceOverrider writes no member of PriceService', { hint, fix }, { cls: PriceOverrider })`.
   * @throws {DeveloperError} `leyyo.core.warning.invalid-key` for a key that is not dot case.
   * @returns The warning, logged or not.
   */
  warn(
    key: string,
    message: string,
    params?: ErrorParams,
    target?: WarningTarget,
  ): DeveloperWarning;
  /** Forgets which warnings were logged. Only for tests. */
  $testReset(): void;
}

class DeveloperWarningsImpl implements DeveloperWarnings {
  private readonly _seen = new Set<string>();

  emit(warning: DeveloperWarning, target?: WarningTarget): boolean {
    const about = target === undefined ? '' : `${target.cls.name}.${target.member ?? ''}`;
    const id = [warning.key, warning.where ?? '', about, warning.message].join('\u0000');
    if (this._seen.has(id)) {
      return false;
    }
    this._seen.add(id);
    const byClass = target === undefined ? undefined : suppressions.reasonOf(warning.key, target);
    const reason = byClass ?? this._settingsReason(warning.key);
    if (reason !== undefined) {
      log.debug('developer warning suppressed', {
        key: warning.key,
        message: warning.message,
        reason,
        by: byClass === undefined ? 'settings' : 'decorator',
        ...(target === undefined ? {} : { class: target.cls.name }),
        ...(target?.member === undefined ? {} : { member: target.member }),
      });
      return false;
    }
    // To the developer's to-dos also when `warn` is off (common-1719); the line hands it over too,
    // and the to-dos write a warning once.
    developerSink.offer(warning);
    log.warn('developer warning', warning, {});
    return true;
  }

  warn(
    key: string,
    message: string,
    params: ErrorParams = {},
    target?: WarningTarget,
  ): DeveloperWarning {
    // `key` is passed through as it is: every caller of `warn` writes it as a literal, with its
    // message, `hint` and `fix`, and the site's catalog of keys reads them there.
    // eslint-disable-next-line leyyo/developer-warning-key -- forwarded; every caller of warn writes it as a literal
    const warning = new DeveloperWarning(key, message, params);
    this.emit(warning, target);
    return warning;
  }

  $testReset(): void {
    this._seen.clear();
  }

  /**
   * The reason of `key` in `suppress` of `WarningSettings`, read at every warning so a change
   * while running applies; `undefined` before the settings are loaded (reading them would load
   * them out of the lifecycle's order).
   */
  private _settingsReason(key: string): string | undefined {
    if (!settings.isLoaded) {
      return undefined;
    }
    const list = settings.get(WarningSettings).suppress;
    return Object.hasOwn(list, key) ? list[key] : undefined;
  }
}

/**
 * Logs developer warnings once per key, place and message; `@Suppress` and `WarningSettings`
 * silence them.
 */
export const developerWarnings: DeveloperWarnings = new DeveloperWarningsImpl();

// The type records cannot import this module (an import cycle through the log): they hand their
// warnings over here.
typeRecords.onWarning((warning) => {
  developerWarnings.emit(warning);
});
// So does the naming of contracts: the type walk names types through it.
contractNames.onWarning((warning, target) => {
  developerWarnings.emit(warning, target);
});

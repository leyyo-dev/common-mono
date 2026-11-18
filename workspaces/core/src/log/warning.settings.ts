import { Settings } from '../config/settings.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import { defineValidator, Field } from '../pipeline/rules.ts';

/** The dot-case key of a developer warning (`leyyo.core.security.none`). */
const WarningKey = defineValidator({
  fqn: 'leyyo.core.WarningKey',
  primitive: 'string',
  message: 'Must be the dot-case key of a developer warning',
  check: (value) => (typeof value === 'string' && DeveloperWarning.isKey(value) ? undefined : {}),
});

/**
 * The settings of developer warnings (`leyyo.core.WarningSettings` in
 * `assets/settings/default.json`).
 */
@Settings('leyyo.core.WarningSettings')
export class WarningSettings {
  /**
   * Warnings silenced everywhere, by key, with the reason:
   * `{ "leyyo.core.security.none": "an internal tool without users" }`. A listed warning is logged
   * at `debug` with its reason instead of at `warn`, like one under `@Suppress`. It is the way to
   * silence the warnings that name no class (settings, the security layer, the hub, messaging
   * policies); for a warning about a class, `@Suppress(key, reason)` on that class is the narrower
   * choice, as the list silences the key for every class. A key that is not dot case or an empty
   * reason fails the settings (`ConfigLoadError`). The layers merge key by key; a change while
   * running applies to the next warning.
   */
  @Field('Record<leyyo.core.PlainText, leyyo.core.PlainText>')
  @WarningKey.keys()
  suppress: Record<string, string> = {};
}

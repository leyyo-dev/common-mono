import { DEFAULT_HUB_CALL_TIMEOUT_MS, HubConfig } from '../config/hub.config.ts';
import { config } from '../config/engine.ts';
import { MAX_TIMER_MS } from '../constants.ts';

/**
 * `HUB_CALL_TIMEOUT_MS`, the default before the config is loaded; `0` turns the limit off. The
 * calls of the hub and the hooks an area delivers or emits wait at most this long.
 * @internal
 */
export function hubCallTimeoutMs(): number {
  const ms = config.isLoaded ? config.get(HubConfig).callTimeoutMs : DEFAULT_HUB_CALL_TIMEOUT_MS;
  return ms <= 0 ? 0 : Math.min(ms, MAX_TIMER_MS);
}

import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';

/**
 * A call of the hub to its transport or topic source (consume, request, send, subscribe, stopping
 * a consumer) did not answer within `HUB_CALL_TIMEOUT_MS`. Its params say which `step`, and the
 * `area`, `channel` or `topics` it was for.
 */
@ErrorDef({
  message: 'The hub {{step}} did not answer within {{timeoutMs}} ms',
  fqn: 'leyyo.core.HubTimeoutError',
})
export class HubTimeoutError extends BaseError {}

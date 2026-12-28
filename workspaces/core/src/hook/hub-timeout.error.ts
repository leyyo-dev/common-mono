import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * A call of the hub to its transport or topic source (consume, request, send, subscribe, stopping
 * a consumer) did not answer within `HUB_CALL_TIMEOUT_MS`. Its params say which `step`, and the
 * `area`, `channel` or `topics` it was for.
 */
@ErrorDef(FQN, {
  message: 'The hub {{step}} did not answer within {{timeoutMs}} ms',
})
export class HubTimeoutError extends BaseError {}

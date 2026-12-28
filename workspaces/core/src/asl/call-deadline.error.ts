import { ErrorDef } from '../errors/error-def.ts';
import { GatewayTimeoutError } from '../errors/http.errors.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * The deadline of the call passed: the time its caller gave it (`Request-Timeout`, or the
 * deadline set in code) ran out, so its answer would come too late to be read (504).
 */
@ErrorDef(FQN, {
  message: 'The deadline of the call passed {{timeoutMs}} ms after it was set',
})
export class CallDeadlineError extends GatewayTimeoutError {}

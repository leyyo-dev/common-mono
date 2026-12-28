import { ErrorDef } from '../errors/error-def.ts';
import { GatewayTimeoutError } from '../errors/http.errors.ts';
import { FQN } from '../leyyo/namespace.ts';

/** A handler call took longer than its `@Timeout`. */
@ErrorDef(FQN, {
  message: 'The call took longer than {{timeoutMs}} ms',
})
export class HandlerTimeoutError extends GatewayTimeoutError {}

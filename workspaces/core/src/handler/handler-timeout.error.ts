import { ErrorDef } from '../errors/error-def.ts';
import { GatewayTimeoutError } from '../errors/http.errors.ts';

/** A handler call took longer than its `@Timeout`. */
@ErrorDef({
  message: 'The call took longer than {{timeoutMs}} ms',
  fqn: 'leyyo.core.HandlerTimeoutError',
})
export class HandlerTimeoutError extends GatewayTimeoutError {}

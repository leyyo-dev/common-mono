import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** A lifecycle hook did not finish within its time limit. */
@ErrorDef(FQN, {
  message: '{{stage}} hook {{target}}.{{member}} did not finish within {{timeoutMs}} ms',
})
export class LifecycleTimeoutError extends BaseError {}

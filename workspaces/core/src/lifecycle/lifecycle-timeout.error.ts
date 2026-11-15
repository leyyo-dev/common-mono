import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';

/** A lifecycle hook did not finish within its time limit. */
@ErrorDef({
  message: '{{stage}} hook {{target}}.{{member}} did not finish within {{timeoutMs}} ms',
  fqn: 'leyyo.core.LifecycleTimeoutError',
})
export class LifecycleTimeoutError extends BaseError {}

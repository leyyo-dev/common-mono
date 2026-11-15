import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';

/** A lifecycle hook threw. */
@ErrorDef({
  message: '{{stage}} hook {{target}}.{{member}} failed',
  fqn: 'leyyo.core.LifecycleHookError',
})
export class LifecycleHookError extends BaseError {}

import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** A lifecycle hook threw. */
@ErrorDef(FQN, {
  message: '{{stage}} hook {{target}}.{{member}} failed',
})
export class LifecycleHookError extends BaseError {}

import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** An isolated call did not end by its deadline; its worker was told to abort, then terminated. */
@ErrorDef(FQN, {
  message: 'Isolated call {{target}}.{{method}} did not end by its deadline',
})
export class IsolatedTimeoutError extends BaseError {}

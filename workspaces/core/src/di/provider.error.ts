import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** A provider failed while it was being resolved. */
@ErrorDef(FQN, {
  message: 'Provider {{provider}} could not be resolved',
})
export class ProviderError extends BaseError {}

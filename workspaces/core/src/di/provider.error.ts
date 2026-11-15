import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';

/** A provider failed while it was being resolved. */
@ErrorDef({
  message: 'Provider {{provider}} could not be resolved',
  fqn: 'leyyo.core.ProviderError',
})
export class ProviderError extends BaseError {}

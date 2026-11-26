import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../namespace.ts';

/** A unit could not be loaded: an entry failed to import, a provider or a hook failed. */
@ErrorDef(FQN, {
  message: 'Unit {{unit}} could not be loaded',
})
export class UnitLoadError extends BaseError {}

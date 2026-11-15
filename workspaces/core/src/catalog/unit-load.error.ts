import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';

/** A unit could not be loaded: an entry failed to import, a provider or a hook failed. */
@ErrorDef({
  message: 'Unit {{unit}} could not be loaded',
  fqn: 'leyyo.core.UnitLoadError',
})
export class UnitLoadError extends BaseError {}

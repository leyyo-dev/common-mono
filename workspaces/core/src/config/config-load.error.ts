import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';

/** Config could not be loaded; `items` holds one error per problem, by key. */
@ErrorDef({
  message: 'Config could not be loaded',
  fqn: 'leyyo.core.ConfigLoadError',
  // A configuration mistake: the deployment has to be fixed.
  group: 'developer',
})
export class ConfigLoadError extends MultipleError {}

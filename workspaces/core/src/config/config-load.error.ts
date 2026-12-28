import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** Config could not be loaded; `items` holds one error per problem, by key. */
@ErrorDef(FQN, {
  message: 'Config could not be loaded',
  // A configuration mistake: the deployment has to be fixed.
  group: 'developer',
})
export class ConfigLoadError extends MultipleError {}

import { ErrorDef, NotAcceptableError } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

/**
 * The client asked for an answer in a version the route does not have (`Accept: application/json;
 * version=3`), or refused every version it has. 406.
 */
@ErrorDef(FQN, {
  message: '{{method}} {{path}} has no answer of version {{version}}; it has {{versions}}',
})
export class UnacceptableVersionError extends NotAcceptableError {}

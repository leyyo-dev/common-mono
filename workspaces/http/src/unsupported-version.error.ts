import { ErrorDef, UnsupportedMediaTypeError } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

/**
 * The client sent a body of a version the route does not have (`Content-Type: application/json;
 * version=3`). 415.
 */
@ErrorDef(FQN, {
  message: '{{method}} {{path}} takes no body of version {{version}}; it has {{versions}}',
})
export class UnsupportedVersionError extends UnsupportedMediaTypeError {}

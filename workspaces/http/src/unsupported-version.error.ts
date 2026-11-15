import { ErrorDef, UnsupportedMediaTypeError } from '@leyyo/core';

/**
 * The client sent a body of a version the route does not have (`Content-Type: application/json;
 * version=3`). 415.
 */
@ErrorDef({
  message: '{{method}} {{path}} takes no body of version {{version}}; it has {{versions}}',
  fqn: 'leyyo.http.UnsupportedVersionError',
})
export class UnsupportedVersionError extends UnsupportedMediaTypeError {}

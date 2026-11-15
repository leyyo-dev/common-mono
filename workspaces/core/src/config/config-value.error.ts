import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';

/** One key has a value that does not fit. Its value is never shown: it may be a secret. */
@ErrorDef({
  message: '{{key}}: {{problem}}',
  fqn: 'leyyo.core.ConfigValueError',
  group: 'developer',
})
export class ConfigValueError extends BaseError {}

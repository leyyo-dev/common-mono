import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** One key has a value that does not fit. Its value is never shown: it may be a secret. */
@ErrorDef(FQN, {
  message: '{{key}}: {{problem}}',
  group: 'developer',
})
export class ConfigValueError extends BaseError {}

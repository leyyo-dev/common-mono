import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';

/**
 * Input does not pass the pipeline: `items` holds one `TypeMismatchError` per value of a wrong
 * type and one `RuleViolationError` per broken validator, each with its path.
 */
@ErrorDef({
  status: 422,
  message: 'Input is not valid',
  fqn: 'leyyo.core.ValidationError',
  group: 'validation',
})
export class ValidationError extends MultipleError {}

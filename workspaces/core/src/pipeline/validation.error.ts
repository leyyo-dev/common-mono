import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * Input does not pass the pipeline: `items` holds one `TypeMismatchError` per value of a wrong
 * type and one `RuleViolationError` per broken validator, each with its path.
 */
@ErrorDef(FQN, {
  status: 422,
  message: 'Input is not valid',
  group: 'validation',
})
export class ValidationError extends MultipleError {}

import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import type { RuleViolationError } from '../pipeline/rule-violation.error.ts';
import type { TypeMismatchError } from './type-mismatch.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * A value does not match its type; `items` holds one `TypeMismatchError` per wrong field and one
 * `RuleViolationError` per broken rule of a format inside it (`Email[]`), each with its path.
 */
@ErrorDef(FQN, {
  status: 422,
  message: 'Value does not match {{type}}',
  group: 'validation',
})
export class TypeCheckError extends MultipleError {
  /** The mismatches, one per wrong field, and the broken rules of formats, one per value. */
  declare readonly items: (TypeMismatchError | RuleViolationError)[];
}

import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import type { TypeMismatchError } from './type-mismatch.error.ts';
import { FQN } from '../namespace.ts';

/** A value does not match its type; `items` holds one `TypeMismatchError` per wrong field. */
@ErrorDef(FQN, {
  status: 422,
  message: 'Value does not match {{type}}',
  group: 'validation',
})
export class TypeCheckError extends MultipleError {
  /** The mismatches, one per wrong field. */
  declare readonly items: TypeMismatchError[];
}

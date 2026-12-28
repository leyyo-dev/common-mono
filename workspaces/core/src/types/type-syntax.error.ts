import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** A type expression could not be parsed. `column` is 1-based. */
@ErrorDef(FQN, {
  status: 400,
  message: 'Invalid type expression at column {{column}}: {{reason}}',
})
export class TypeSyntaxError extends BaseError {
  /**
   * Creates the error.
   * @param expression The whole type expression.
   * @param column 1-based column of the problem.
   * @param reason What was expected or found.
   */
  constructor(expression: string, column: number, reason: string) {
    super({ expression, column, reason });
  }
}

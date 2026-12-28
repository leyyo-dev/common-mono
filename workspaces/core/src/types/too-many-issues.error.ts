import { ErrorDef } from '../errors/error-def.ts';
import { FQN } from '../leyyo/namespace.ts';
import { TypeMismatchError } from './type-mismatch.error.ts';

/**
 * A walk found as many problems as its `maxIssues` and stopped: the last item of the list, so a
 * caller knows that the rest of the value was not checked. One input cannot make the service build
 * hundreds of thousands of errors (each with a stack). It is a `TypeMismatchError`, so the issues
 * of a walk stay one type; `expected` and `actual` are empty and no value is kept.
 */
@ErrorDef(FQN, {
  status: 422,
  message: 'More than {{limit}} problems below {{path}}; the rest is not checked',
  group: 'validation',
})
export class TooManyIssuesError extends TypeMismatchError {
  /**
   * Creates the error.
   * @param path The root path of the walk, e.g. `$`.
   * @param limit The walk's `maxIssues`.
   */
  constructor(path: string, limit: number) {
    super(path, '', '', undefined, undefined, { limit });
  }

  /** The walk's `maxIssues`. */
  get limit(): number {
    return this.params['limit'] as number;
  }
}

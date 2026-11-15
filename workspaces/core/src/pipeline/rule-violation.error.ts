import { ErrorDef } from '../errors/error-def.ts';
import { UnprocessableContentError } from '../errors/http.errors.ts';

/** A value breaks a validator. Its code is the validator's FQN, also the i18n key of its text. */
@ErrorDef({ status: 422, fqn: 'leyyo.core.RuleViolationError', group: 'validation' })
export class RuleViolationError extends UnprocessableContentError {
  /** Where the value is, e.g. `$.user.name`. */
  get path(): string {
    return this.params['path'] as string;
  }
}

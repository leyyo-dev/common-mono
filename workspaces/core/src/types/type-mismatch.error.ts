import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import type { ErrorParams } from '../errors/types.ts';

/**
 * One value does not match its type. Only type names are kept in params; the value itself goes to
 * `sensitive`, because it may be personal data.
 */
@ErrorDef({
  status: 422,
  message: 'Expected {{expected}} at {{path}}, got {{actual}}',
  fqn: 'leyyo.core.TypeMismatchError',
  group: 'validation',
})
export class TypeMismatchError extends BaseError {
  /**
   * Creates the error.
   * @param path Where the value is, e.g. `$.user.tags[2]`.
   * @param expected The expected type, e.g. `leyyo.core.Integer` or `'a' | 'b'`.
   * @param actual Kind of the value found, e.g. `string`, `null`, `Map`.
   * @param value The value found; kept only in `sensitive`.
   * @param reason Extra detail, e.g. `empty`, `not an integer`.
   * @param extra Further params of a subclass, e.g. the allowed values of `ChoiceMismatchError`.
   */
  constructor(
    path: string,
    expected: string,
    actual: string,
    value: unknown,
    reason?: string,
    extra: ErrorParams = {},
  ) {
    super({
      ...extra,
      path,
      expected,
      actual,
      ...(reason === undefined ? {} : { reason }),
      $sensitive: { value },
    });
  }

  /** Where the value is, e.g. `$.user.tags[2]`. */
  get path(): string {
    return this.params['path'] as string;
  }
}

/** How many allowed values `ChoiceMismatchError` names; a longer list ends with `…`. */
const ALLOWED_SHOWN = 10;

/**
 * A value that is none of the allowed values of a literal or an enum: the message names them (the
 * first ten), so the caller can correct it without reading the documents.
 */
@ErrorDef({
  status: 422,
  message: 'Expected one of {{allowed}} at {{path}} ({{expected}})',
  fqn: 'leyyo.core.ChoiceMismatchError',
  group: 'validation',
})
export class ChoiceMismatchError extends TypeMismatchError {
  /**
   * Creates the error.
   * @param path Where the value is, e.g. `$.bike.kind`.
   * @param expected The FQN of the literal or the enum.
   * @param actual Kind of the value found, e.g. `string`.
   * @param value The value found; kept only in `sensitive`.
   * @param allowed The allowed values, in their order.
   */
  constructor(
    path: string,
    expected: string,
    actual: string,
    value: unknown,
    allowed: readonly (string | number)[],
  ) {
    const shown = allowed.slice(0, ALLOWED_SHOWN).map(String);
    super(path, expected, actual, value, undefined, {
      allowed: allowed.length > ALLOWED_SHOWN ? [...shown, '…'] : shown,
    });
  }
}

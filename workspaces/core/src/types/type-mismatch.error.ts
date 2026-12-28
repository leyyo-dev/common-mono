import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import type { ErrorParams } from '../errors/types.ts';
import { FQN } from '../leyyo/namespace.ts';

/** The message of a `TypeMismatchError` that knows why the value failed. */
const REASON_MESSAGE = 'Expected {{expected}} at {{path}}, got {{actual}} ({{reason}})';

/**
 * One value does not match its type. Only type names are kept in params; the value itself goes to
 * `sensitive`, because it may be personal data.
 */
@ErrorDef(FQN, {
  status: 422,
  message: 'Expected {{expected}} at {{path}}, got {{actual}}',
  group: 'validation',
  // An item of a `ValidationError` or `TypeCheckError`, which has the frames.
  hasFrames: false,
})
export class TypeMismatchError extends BaseError {
  /**
   * Creates the error.
   * @param path Where the value is, e.g. `$.user.tags[2]`.
   * @param expected The expected type, e.g. `leyyo.core.Integer` or `'a' | 'b'`.
   * @param actual Kind of the value found, e.g. `string`, `null`, `Map`.
   * @param value The value found; kept only in `sensitive`.
   * @param reason Why it failed, e.g. `empty`, `not an integer`, `more than 50 items`; said in the
   *   message too: `Expected leyyo.core.PlainText at $.tags[0], got string (empty)`.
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
    const params = { ...extra, path, expected, actual, $sensitive: { value } };
    // The reason is in the sentence too (common-1729): `got array` alone hides that the list was
    // too long, `got string` that the text was empty. Its text is `TypeMismatchError#reason`.
    if (reason === undefined) {
      super(params);
    } else {
      super(REASON_MESSAGE, { ...params, reason, $variant: 'reason' });
    }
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
@ErrorDef(FQN, {
  status: 422,
  message: 'Expected one of {{allowed}} at {{path}} ({{expected}})',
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

import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { MultipleError } from '../errors/multiple.error.ts';

/**
 * One value does not match its type. Only type names are kept in params; the value itself goes to
 * `sensitive`, because it may be personal data.
 */
@ErrorDef({
  code: 'leyyo.core.type.mismatch',
  status: 400,
  message: 'Expected {{expected}} at {{path}}, got {{actual}}',
  group: 'validation',
})
export class TypeMismatchError extends BaseError {
  /**
   * Creates the error.
   * @param path Where the value is, e.g. `$.user.tags[2]`.
   * @param expected The expected type, e.g. `integer` or `'a' | 'b'`.
   * @param actual Kind of the value found, e.g. `string`, `null`, `Map`.
   * @param value The value found; kept only in `sensitive`.
   * @param reason Extra detail, e.g. `empty`, `not an integer`.
   */
  constructor(path: string, expected: string, actual: string, value: unknown, reason?: string) {
    super({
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

/** A value does not match its type; `items` holds one `TypeMismatchError` per wrong field. */
@ErrorDef({
  code: 'leyyo.core.type.invalid',
  status: 400,
  message: 'Value does not match {{type}}',
  group: 'validation',
})
export class TypeCheckError extends MultipleError {
  /** The mismatches, one per wrong field. */
  declare readonly items: TypeMismatchError[];
}

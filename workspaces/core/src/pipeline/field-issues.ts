import { DeveloperError } from '../errors/base.error.ts';
import type { BaseError } from '../errors/base.error.ts';
import type { ErrorParams } from '../errors/types.ts';
import { token } from '../di/token.ts';
import { ValidationError } from './validation.error.ts';

/**
 * The field errors of one input, reported one per wrong field instead of thrown one by one, and
 * thrown together as one `ValidationError` (422) in the body of the input pipeline: one item per
 * error, each with its `path` in its params. An input-stage check or enricher of a handler finds
 * them in its context (`ctx.get(FIELD_ISSUES)`, common-1429); the repositories of
 * `@leyyo/entity` give them to `beforeInsert` and `beforeUpdate`.
 *
 * ```ts
 * if (!(await coupons.isValid(input.couponCode))) {
 *   ctx.get(FIELD_ISSUES).add('$.couponCode', new InvalidCouponError({ code: input.couponCode }));
 * }
 * ```
 */
export interface FieldIssues {
  /**
   * Adds the error of a field. One error class per kind of problem, with the values it needs in
   * its params (`InvalidCouponError({ code })`); `path` is put into them, so the same class
   * serves every field.
   * @param path The field: a JSON path from the input (`$.couponCode`, `$.lines[0].sku`), or a
   * field name (`couponCode`, taken as `$.couponCode`).
   * @param error The error of the field.
   * @throws {DeveloperError} `leyyo.core.issues.invalid-path` when `path` is empty or starts
   * with `$` but not with `$.` or `$[`.
   */
  add(path: string, error: BaseError): void;
  /**
   * Whether a field, or a path below it, already has an error, so a check skips a wrong field.
   * @param path As in `add`.
   */
  has(path: string): boolean;
  /** Whether no field has an error yet. */
  readonly isEmpty: boolean;
}

/** The field issues of one input, in the context of an input-stage check (common-1429). */
export const FIELD_ISSUES = token<FieldIssues>('leyyo.core.FieldIssues');

/** The field errors of one input; the owner of the input makes one and throws them at the end. */
export class FieldIssueList implements FieldIssues {
  private readonly _items: BaseError[] = [];
  private _params: ErrorParams | undefined;

  add(path: string, error: BaseError): void {
    const full = this._path(path);
    error.params = { ...error.params, path: full };
    this._items.push(error);
  }

  has(path: string): boolean {
    const full = this._path(path);
    return this._items.some((i) => {
      const at = i.params['path'];
      return (
        typeof at === 'string' &&
        (at === full || at.startsWith(`${full}.`) || at.startsWith(`${full}[`))
      );
    });
  }

  get isEmpty(): boolean {
    return this._items.length === 0;
  }

  /**
   * Takes the items of the input pipeline's `ValidationError` as they are (they carry their
   * paths) and keeps its params (`type`) for the error thrown at the end.
   * @returns The top-level fields that have an error (`$.address.city` -> `address`).
   */
  addPipeline(error: ValidationError): string[] {
    this._params = error.params;
    const fields = new Set<string>();
    for (const item of error.leaves) {
      this._items.push(item);
      const at = item.params['path'];
      const field = typeof at === 'string' ? TOP_FIELD.exec(at)?.[1] : undefined;
      if (field !== undefined) {
        fields.add(field);
      }
    }
    return [...fields];
  }

  /**
   * Throws every error as one `ValidationError`, when there is one.
   * @param params The params of the error when the input pipeline gave none (`type`).
   * @throws {ValidationError}.
   */
  throwIfAny(params: () => ErrorParams): void {
    if (this._items.length > 0) {
      throw ValidationError.of(this._items, this._params ?? params());
    }
  }

  private _path(path: string): string {
    if (path === '' || (path.startsWith('$') && !PATH_START.test(path))) {
      throw new DeveloperError('leyyo.core.issues.invalid-path', `${path} is not a field path`, {
        path,
        hint: 'A field error names its field by a JSON path from the input, as the input pipeline does.',
        fix: "issues.add('$.couponCode', error), or issues.add('couponCode', error).",
      });
    }
    return path.startsWith('$') ? path : `$.${path}`;
  }
}

/** The start of a JSON path below the input: `$.` or `$[`. */
const PATH_START = /^\$[.[]/;
/** The top-level field of a path: `$.address.city` and `$.tags[0]` -> `address`, `tags`. */
const TOP_FIELD = /^\$\.([^.[]+)/;

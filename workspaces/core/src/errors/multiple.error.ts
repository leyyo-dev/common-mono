import { kindTool, type ErrorClass } from './kind.ts';
import { assignItems, createError, BaseError, hearError } from './base.error.ts';
import { paramTool } from './param-tool.ts';
import { stackTool } from './stack.ts';
import type { ErrorParams, PublicError, SerializedMultipleError } from './types.ts';

/**
 * Collects several errors into one, e.g. all validation errors of a form. Create it with
 * `MultipleError.of(items)`. A native `AggregateError` is turned into a MultipleError whenever it
 * is wrapped, so its errors become the items.
 */
export class MultipleError extends BaseError {
  static override readonly defMessage: string = 'Multiple errors occurred';

  /** Collected errors, in the order they were given. Non-enumerable, like `$causes`. */
  declare readonly items: BaseError[];

  /**
   * Creates an error of this class holding `items`. Values that are not BaseErrors are wrapped.
   * Unless `$status` is given or set in `defParams`, it is derived from the items: their common
   * status, else 500 if any is 5xx, else 400.
   */
  static of<T extends MultipleError>(
    this: ErrorClass<T>,
    items: readonly unknown[],
    messageOrParams?: string | ErrorParams,
    params?: ErrorParams,
  ): T {
    const [message, explicitParams] = paramTool.splitArgs(messageOrParams, params);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- only a stack boundary, never called
    const boundary = MultipleError.of;
    const err = createError(this, message, explicitParams, boundary);
    assignItems(err, items, boundary, explicitParams);
    stackTool.defineLazy(err, boundary);
    // Heard once it holds its items, so a watcher sees them.
    hearError(err);
    return err;
  }

  /** JSON for logs, including the JSON of every item. */
  override toJSON(): SerializedMultipleError {
    return { ...super.toJSON(), items: this.items.map((item) => item.toJSON()) };
  }

  /**
   * The items, one level: a nested MultipleError gives its own leaves in its place, so every error
   * of the list stands on its own (one per refused field).
   */
  get leaves(): BaseError[] {
    return this.items.flatMap((item) => (item instanceof MultipleError ? item.leaves : [item]));
  }

  /** JSON for clients and other services, with the public JSON of every leaf as its items. */
  override toPublicJSON(): PublicError {
    return {
      ...super.toPublicJSON(),
      items: this.leaves.map((item) => {
        const { name, message, params } = item.toPublicJSON();
        return { name, message, params };
      }),
    };
  }
}

kindTool.registerMultiple(MultipleError);

/** Predicate used by `List.deleteByLambda`. */
export type ListPredicate<T> = (item: T, index: number, list: readonly T[]) => boolean;

/**
 * An array with a few collection helpers. It is a real `Array` (so `Array.isArray`, spreading and
 * JSON work as usual) and the `List<T>` type of the type system.
 */
export class List<T = unknown> extends Array<T> {
  /** Array methods that create arrays (`map`, `filter`...) return plain arrays, not lists. */
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  /**
   * Creates a list holding `items`. Unlike `new Array(3)`, a single number is an item. For large
   * arrays use `List.from`: spreading them into arguments overflows the call stack.
   */
  static override of<T>(...items: T[]): List<T> {
    return List.from(items);
  }

  /** Creates a list from any iterable or array-like value, of any size. */
  static override from<T>(items: Iterable<T> | ArrayLike<T>): List<T> {
    const list = new List<T>();
    // One push per item: `push(...items)` passes every item as an argument and overflows the stack.
    for (const item of Array.from(items)) {
      list.push(item);
    }
    return list;
  }

  /** Removes every item; returns how many were removed. */
  clear(): number {
    const size = this.length;
    this.length = 0;
    return size;
  }

  /** Removes the first occurrence of `item`; returns whether one was removed. */
  delete(item: T): boolean {
    const index = this.indexOf(item);
    if (index < 0) {
      return false;
    }
    this.splice(index, 1);
    return true;
  }

  /** Removes the first item matching `predicate`; returns whether one was removed. */
  deleteByLambda(predicate: ListPredicate<T>): boolean {
    const index = this.findIndex(predicate);
    if (index < 0) {
      return false;
    }
    this.splice(index, 1);
    return true;
  }
}

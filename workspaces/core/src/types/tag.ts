import type { TypeNode } from './node.ts';

/**
 * Key of the logical type tag on arrays and plain objects, e.g. an array that is logically a
 * `Set<string>` or an object that is a `Record<string, number>`. Non-enumerable, so it never shows
 * up in JSON, spreading or `console.log`.
 */
export const TYPE_TAG: unique symbol = Symbol.for('leyyo.type') as never;

/** Tags of objects that cannot take a property (frozen, sealed, non-extensible). */
const sideTable = new WeakMap<object, TypeNode>();

/** Attaches the logical type to `target`; frozen objects keep it in a side table. */
export function tagType(target: object, type: TypeNode): void {
  if (Object.isExtensible(target) || Object.hasOwn(target, TYPE_TAG)) {
    try {
      Object.defineProperty(target, TYPE_TAG, {
        value: type,
        writable: true,
        enumerable: false,
        configurable: true,
      });
      return;
    } catch {
      // A non-configurable existing tag: fall back to the side table.
    }
  }
  sideTable.set(target, type);
}

/** Returns the logical type of `target`, if it was tagged. */
export function getTypeTag(target: unknown): TypeNode | undefined {
  if (typeof target !== 'object' || target === null) {
    return undefined;
  }
  const own = (target as { [TYPE_TAG]?: TypeNode })[TYPE_TAG];
  return own ?? sideTable.get(target);
}

/** Tags `target` and returns it, e.g. `asType([], parseType('Set<string>'))`. */
export function asType<T extends object>(target: T, type: TypeNode): T {
  tagType(target, type);
  return target;
}

/** Shallow copy of an array or plain object that keeps its logical type tag. */
export function cloneTagged<T extends object>(target: T): T {
  const copy = (Array.isArray(target) ? [...target] : { ...target }) as T;
  const tag = getTypeTag(target);
  if (tag !== undefined) {
    tagType(copy, tag);
  }
  return copy;
}

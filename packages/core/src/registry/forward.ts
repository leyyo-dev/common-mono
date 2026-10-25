import { DeveloperError } from '../errors/base.error.ts';

/**
 * Forwarding pointer: when a decorator replaces a class or a method, the old reference is linked
 * to the new one. The registry, DI and FQN resolve every reference to its latest form.
 */
const replacedBy = new WeakMap<object, object>();
const originalOf = new WeakMap<object, object>();

/**
 * Links a replaced class or method to its replacement.
 * @throws {DeveloperError} `leyyo.core.forward.cycle` when the link would create a cycle.
 */
export function linkReplacement(original: object, replacement: object): void {
  if (original === replacement) {
    return;
  }
  if (resolveForward(replacement) === original) {
    throw new DeveloperError('leyyo.core.forward.cycle', 'Replacement would create a cycle');
  }
  replacedBy.set(original, replacement);
  originalOf.set(replacement, originalOf.get(original) ?? original);
}

/** Follows the chain to its end (for A → B → C, A resolves to C) and shortens the path. */
export function resolveForward<T extends object>(target: T): T {
  let current: object = target;
  const visited: object[] = [];
  for (let next = replacedBy.get(current); next !== undefined; next = replacedBy.get(current)) {
    visited.push(current);
    current = next;
  }
  for (const node of visited.slice(0, -1)) {
    replacedBy.set(node, current);
  }
  return current as T;
}

/** Returns the first (original) form of a replaced reference. */
export function resolveOriginal<T extends object>(target: T): T {
  return (originalOf.get(target) ?? target) as T;
}

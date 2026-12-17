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
    const name = (target: object): string =>
      typeof target === 'function' && target.name !== '' ? target.name : typeof target;
    throw new DeveloperError(
      'leyyo.core.forward.cycle',
      `${name(original)} cannot be replaced by ${name(replacement)}: ${name(replacement)} already resolves to ${name(original)}`,
      {
        original: name(original),
        replacement: name(replacement),
        hint: 'Replacements form a chain to the latest form; two classes that replace each other have no latest form.',
        fix: `Keep one direction: remove the override of ${name(original)} by ${name(replacement)}, or the one the other way round.`,
      },
    );
  }
  replacedBy.set(original, replacement);
  originalOf.set(replacement, originalOf.get(original) ?? original);
}

/** Follows the chain to its end (for A → B → C, A resolves to C) and shortens the path. */
export function resolveForward<T extends object>(target: T): T {
  // Most targets are replaced by nothing: no arrays for them, a lookup runs many times a call
  // (common-1892).
  const first = replacedBy.get(target);
  if (first === undefined) {
    return target;
  }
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

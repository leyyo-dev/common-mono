import { DeveloperError } from '../errors/base.error.ts';

/** A constraint between two items of an order. */
export interface OrderConstraint<T> {
  /** `before` must come before `after`. */
  readonly before: T;
  /** `after` must come after `before`. */
  readonly after: T;
  /** Who set the constraint (shown in error messages). */
  readonly source?: string;
}

const label = (item: unknown): string =>
  typeof item === 'function' && item.name !== '' ? item.name : String(item);

/**
 * Stable topological sort: the initial order is kept; constraints change it only where needed.
 * Constraints on items missing from the list are ignored (optional dependencies).
 * On a conflict, throws an error that shows the cycle and the source of each constraint.
 */
export function stableTopologicalSort<T>(
  items: readonly T[],
  constraints: readonly OrderConstraint<T>[],
): T[] {
  const index = new Map<T, number>();
  items.forEach((item, i) => {
    if (!index.has(item)) {
      index.set(item, i);
    }
  });
  const unique = [...index.keys()];
  const outgoing = new Map<T, OrderConstraint<T>[]>(unique.map((item) => [item, []]));
  const inDegree = new Map<T, number>(unique.map((item) => [item, 0]));
  for (const c of constraints) {
    if (!index.has(c.before) || !index.has(c.after) || c.before === c.after) {
      continue;
    }
    outgoing.get(c.before)?.push(c);
    inDegree.set(c.after, (inDegree.get(c.after) ?? 0) + 1);
  }

  const order = (item: T): number => index.get(item) ?? 0;
  const ready = unique.filter((item) => inDegree.get(item) === 0);
  const result: T[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => order(a) - order(b));
    const item = ready.shift() as T;
    result.push(item);
    for (const c of outgoing.get(item) ?? []) {
      const remaining = (inDegree.get(c.after) ?? 0) - 1;
      inDegree.set(c.after, remaining);
      if (remaining === 0) {
        ready.push(c.after);
      }
    }
  }

  if (result.length < unique.length) {
    const blocked = new Set(unique.filter((item) => !result.includes(item)));
    const involved = constraints.filter((c) => blocked.has(c.before) && blocked.has(c.after));
    const detail = involved
      .map((c) => `${label(c.before)} → ${label(c.after)}${c.source ? ` (${c.source})` : ''}`)
      .join(', ');
    throw new DeveloperError(
      'leyyo.core.order.cycle',
      `Order constraints form a cycle: ${detail}`,
      {
        items: [...blocked].map(label),
        constraints: involved.map((c) => ({
          before: label(c.before),
          after: label(c.after),
          source: c.source,
        })),
        hint: 'Each "after" constraint puts one item behind another; constraints that lead back to their start cannot all hold.',
        fix: `Remove one of these constraints so the chain ends: ${detail}.`,
      },
    );
  }
  return result;
}

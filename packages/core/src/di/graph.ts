/**
 * Strongly connected components of a directed graph (Tarjan, one pass). An edge `a → b` means
 * "a depends on b". Components come out dependencies first: a component is emitted only after
 * every component it depends on, so the flattened result is a valid startup order. Nodes of one
 * component keep the order of `nodes`. Edges to nodes missing from `nodes` are ignored.
 */
export function stronglyConnected<T>(
  nodes: readonly T[],
  edgesOf: (node: T) => Iterable<T>,
): T[][] {
  const known = new Set(nodes);
  const position = new Map(nodes.map((node, i) => [node, i]));
  const index = new Map<T, number>();
  const lowLink = new Map<T, number>();
  const onStack = new Set<T>();
  const stack: T[] = [];
  const components: T[][] = [];
  let counter = 0;

  const visit = (node: T): void => {
    index.set(node, counter);
    lowLink.set(node, counter);
    counter += 1;
    stack.push(node);
    onStack.add(node);
    for (const next of edgesOf(node)) {
      if (!known.has(next)) {
        continue;
      }
      if (!index.has(next)) {
        visit(next);
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, lowLink.get(next) ?? 0));
      } else if (onStack.has(next)) {
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, index.get(next) ?? 0));
      }
    }
    if (lowLink.get(node) === index.get(node)) {
      const component: T[] = [];
      let member: T | undefined;
      do {
        member = stack.pop();
        if (member !== undefined) {
          onStack.delete(member);
          component.push(member);
        }
      } while (member !== undefined && member !== node);
      components.push(component.sort((a, b) => (position.get(a) ?? 0) - (position.get(b) ?? 0)));
    }
  };

  for (const node of nodes) {
    if (!index.has(node)) {
      visit(node);
    }
  }
  return components;
}

/**
 * Finds a cycle inside a component (or a self-loop) and returns it as a path whose first and last
 * items are the same, e.g. `[A, B, C, A]`; `undefined` when the component has no cycle.
 */
export function cycleIn<T>(
  component: readonly T[],
  edgesOf: (node: T) => Iterable<T>,
): T[] | undefined {
  const [start] = component;
  if (start === undefined) {
    return undefined;
  }
  const members = new Set(component);
  if (component.length === 1) {
    return [...edgesOf(start)].includes(start) ? [start, start] : undefined;
  }
  // Every node of a component with two or more members reaches every other one, so following
  // edges inside the component always comes back to a visited node.
  const path: T[] = [start];
  const seen = new Map<T, number>([[start, 0]]);
  let current = start;
  for (;;) {
    const next = [...edgesOf(current)].find((n) => members.has(n));
    if (next === undefined) {
      return undefined;
    }
    const at = seen.get(next);
    if (at !== undefined) {
      return [...path.slice(at), next];
    }
    seen.set(next, path.length);
    path.push(next);
    current = next;
  }
}

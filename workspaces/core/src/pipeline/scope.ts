import { List } from '../types/list.ts';
import type { TypeNode } from '../types/node.ts';
import { getTypeTag, tagType } from '../types/tag.ts';
import type { PathSegment } from '../types/walk.ts';

/**
 * What a validator or pipe of a field applies to: the value itself (`self`), every item of an
 * `Array`, `List` or `Set` (`items`), or every key or value of a `Map` or `Record` (`keys`,
 * `values`). Chosen at use: `@MinLength(3)`, `@MinLength.items(3)`.
 */
export type RuleScope = 'self' | 'items' | 'keys' | 'values';

const COLLECTIONS = ['Array', 'List', 'Set'];
const KEYED = ['Map', 'Record'];

/** The node itself, or the one member of an optional union (`string[] | undefined`). */
function unwrapOptional(node: TypeNode): TypeNode | undefined {
  if (node.kind !== 'union') {
    return node;
  }
  const members = node.items.filter(
    (item) =>
      !(item.kind === 'literal' && item.value === null) &&
      !(item.kind === 'ref' && ['undefined', 'null'].includes(item.name)),
  );
  return members.length === 1 ? members[0] : undefined;
}

/**
 * The type a rule of `scope` sees in a field of type `node`: the node itself for `self`, the
 * item, key or value type for the others; `undefined` when the field has no such part (`items`
 * on a `string`, `keys` on an array).
 */
export function scopeNodeOf(node: TypeNode, scope: RuleScope): TypeNode | undefined {
  if (scope === 'self') {
    return node;
  }
  const inner = unwrapOptional(node);
  if (inner === undefined) {
    return undefined;
  }
  if (scope === 'items') {
    if (inner.kind === 'array') {
      return inner.item;
    }
    return inner.kind === 'ref' && COLLECTIONS.includes(inner.name) ? inner.args[0] : undefined;
  }
  if (inner.kind !== 'ref' || !KEYED.includes(inner.name)) {
    return undefined;
  }
  return scope === 'keys' ? inner.args[0] : inner.args[1];
}

/** Path segment of a key or value, as the walk writes it. */
function entrySegment(scope: 'keys' | 'values', key: unknown, index: number): PathSegment {
  if (scope === 'keys') {
    return { key: index };
  }
  return typeof key === 'string' || typeof key === 'number' ? key : index;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === null || proto === Object.prototype;
}

/** Copies the logical type tag of `source` to `target` and returns `target`. */
function keepTag<T extends object>(source: object, target: T): T {
  const tag = getTypeTag(source);
  if (tag !== undefined) {
    tagType(target, tag);
  }
  return target;
}

/**
 * Applies `fn` to every part of `value` that `scope` names and returns a copy of the same kind
 * (array, `List`, `Set`, `Map`, plain object; type tag kept); the value is never changed. `skip`
 * as a result leaves the item, key or entry out. Empty values stay as they are; any other value
 * in `items` scope stands for a one-item collection, as in the cast.
 */
export function mapScope(
  value: unknown,
  scope: Exclude<RuleScope, 'self'>,
  fn: (part: unknown, segment: PathSegment) => unknown,
  skip?: unknown,
): unknown {
  if (value === undefined || value === null) {
    return value;
  }
  if (scope === 'items') {
    if (Array.isArray(value)) {
      const items = (value as unknown[])
        .map((item, index) => fn(item, index))
        .filter((item) => skip === undefined || item !== skip);
      return value instanceof List ? List.from(items) : keepTag(value, items);
    }
    if (value instanceof Set) {
      const items = [...(value as Set<unknown>)].map((item, index) => fn(item, index));
      return new Set(items.filter((item) => skip === undefined || item !== skip));
    }
    return fn(value, 0);
  }
  const pick = (key: unknown, item: unknown, index: number): [unknown, unknown] => {
    const segment = entrySegment(scope, key, index);
    return scope === 'keys' ? [fn(key, segment), item] : [key, fn(item, segment)];
  };
  const isKept = ([key, item]: [unknown, unknown]): boolean =>
    skip === undefined || (key !== skip && item !== skip);
  if (value instanceof Map) {
    return new Map(
      [...(value as Map<unknown, unknown>)]
        .map(([key, item], index) => pick(key, item, index))
        .filter(isKept),
    );
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value)
      .map(([key, item], index) => pick(key, item, index))
      .filter(isKept)
      .map(([key, item]) => [String(key), item] as const);
    // `Object.fromEntries` defines own properties, so a `__proto__` key stays a key.
    return keepTag(value, Object.fromEntries(entries));
  }
  return value;
}

/** Calls `fn` for every part of `value` that `scope` names, without copying it. */
export function eachScope(
  value: unknown,
  scope: Exclude<RuleScope, 'self'>,
  fn: (part: unknown, segment: PathSegment) => void,
): void {
  if (value === undefined || value === null) {
    return;
  }
  if (scope === 'items') {
    if (Array.isArray(value) || value instanceof Set) {
      let index = 0;
      for (const item of value as Iterable<unknown>) {
        fn(item, index++);
      }
      return;
    }
    fn(value, 0);
    return;
  }
  const entries =
    value instanceof Map
      ? [...(value as Map<unknown, unknown>)]
      : isPlainObject(value)
        ? Object.entries(value)
        : [];
  for (const [index, [key, item]] of entries.entries()) {
    fn(scope === 'keys' ? key : item, entrySegment(scope, key, index));
  }
}

import { isPlainObject } from '../constants.ts';
import type { TypeNode } from '../types/node.ts';

/**
 * The limits a context field's rule puts on its value (`maxLength`, `maxItems` of `AslFieldRule`):
 * every text of the value (the value itself, an item, a key or a value of a map) and every list,
 * set, map or record in it, at any depth outside a DTO, whose fields bound themselves.
 */
interface BaggageLimits {
  readonly maxLength?: number | undefined;
  readonly maxItems?: number | undefined;
}

/** A part of a value past a limit of its field. */
interface BaggageLimitBreach {
  /** Where in the value: `$`, `$[2]`, `${key}`, `$.code`. */
  readonly path: string;
  readonly limit: 'maxLength' | 'maxItems';
  /** The limit of the rule. */
  readonly max: number;
  /** The length or the number of items found. */
  readonly size: number;
}

/**
 * Checks a context field's value against the limits of its rule, so the worst case the start
 * counted (`baggageBudget`) holds for every value set or suggested.
 * @internal
 */
interface BaggageLimitCheck {
  /** The first part of `value` (of type `node`) past `limits`; `undefined` when it fits. */
  breach(value: unknown, node: TypeNode, limits: BaggageLimits): BaggageLimitBreach | undefined;
}

/** How a part fits its node: it fits, it is not of the node's shape, or it is past a limit. */
type Fit = 'ok' | 'mismatch' | BaggageLimitBreach;

/** A part of a value: the part, its node and its path. */
type Part = readonly [unknown, TypeNode, string];

const COLLECTIONS = new Set(['Array', 'List', 'Set']);
const KEYED = new Set(['Map', 'Record']);

class BaggageLimitCheckImpl implements BaggageLimitCheck {
  breach(value: unknown, node: TypeNode, limits: BaggageLimits): BaggageLimitBreach | undefined {
    if (limits.maxLength === undefined && limits.maxItems === undefined) {
      return undefined;
    }
    const fit = this._fit(value, node, limits, '$');
    return typeof fit === 'object' ? fit : undefined;
  }

  private _fit(value: unknown, node: TypeNode, limits: BaggageLimits, path: string): Fit {
    if (value === undefined || value === null) {
      return 'ok';
    }
    switch (node.kind) {
      case 'literal':
        return 'ok';
      case 'union':
        return this._union(value, node.items, limits, path);
      case 'tuple': {
        if (!Array.isArray(value)) {
          return 'mismatch';
        }
        const items = value as unknown[];
        return this._all(
          node.items.map((item, index): Part => [items[index], item, `${path}[${String(index)}]`]),
          limits,
        );
      }
      case 'array':
        return this._list(value, node.item, limits, path);
      case 'intersection':
        return this._text(value, limits, path);
      case 'ref':
        if (COLLECTIONS.has(node.name)) {
          return this._list(value, node.args[0], limits, path);
        }
        if (KEYED.has(node.name)) {
          return this._keyed(value, node.args[0], node.args[1], limits, path);
        }
        // A text of any type is held to `maxLength`; a DTO, a number or a flag is not a text.
        return this._text(value, limits, path);
    }
  }

  /** The value fits a member: a member it fits wins, else the first breach. */
  private _union(
    value: unknown,
    members: readonly TypeNode[],
    limits: BaggageLimits,
    path: string,
  ): Fit {
    let first: BaggageLimitBreach | undefined;
    for (const member of members) {
      const fit = this._fit(value, member, limits, path);
      if (fit === 'ok') {
        return 'ok';
      }
      if (fit !== 'mismatch') {
        first ??= fit;
      }
    }
    return first ?? 'mismatch';
  }

  private _text(value: unknown, limits: BaggageLimits, path: string): Fit {
    if (typeof value !== 'string') {
      return 'mismatch';
    }
    const max = limits.maxLength;
    return max !== undefined && value.length > max
      ? { path, limit: 'maxLength', max, size: value.length }
      : 'ok';
  }

  private _count(count: number, limits: BaggageLimits, path: string): Fit {
    const max = limits.maxItems;
    return max !== undefined && count > max ? { path, limit: 'maxItems', max, size: count } : 'ok';
  }

  private _list(
    value: unknown,
    item: TypeNode | undefined,
    limits: BaggageLimits,
    path: string,
  ): Fit {
    const items = Array.isArray(value)
      ? (value as unknown[])
      : value instanceof Set
        ? [...(value as Set<unknown>)]
        : undefined;
    if (items === undefined) {
      return 'mismatch';
    }
    const count = this._count(items.length, limits, path);
    if (count !== 'ok' || item === undefined) {
      return count;
    }
    return this._all(
      items.map((i, index): Part => [i, item, `${path}[${String(index)}]`]),
      limits,
    );
  }

  private _keyed(
    value: unknown,
    key: TypeNode | undefined,
    item: TypeNode | undefined,
    limits: BaggageLimits,
    path: string,
  ): Fit {
    const entries =
      value instanceof Map
        ? [...(value as Map<unknown, unknown>)]
        : isPlainObject(value)
          ? Object.entries(value)
          : undefined;
    if (entries === undefined) {
      return 'mismatch';
    }
    const count = this._count(entries.length, limits, path);
    if (count !== 'ok') {
      return count;
    }
    const parts: Part[] = [];
    for (const [k, v] of entries) {
      const at = `${path}{${String(k)}}`;
      if (key !== undefined) {
        parts.push([k, key, at]);
      }
      if (item !== undefined) {
        parts.push([v, item, at]);
      }
    }
    return this._all(parts, limits);
  }

  /** The first breach among the parts; a part of another shape is no breach. */
  private _all(parts: readonly Part[], limits: BaggageLimits): Fit {
    for (const [value, node, path] of parts) {
      const fit = this._fit(value, node, limits, path);
      if (typeof fit === 'object') {
        return fit;
      }
    }
    return 'ok';
  }
}

/**
 * The limit check of the context fields' values.
 * @internal
 */
export const baggageLimitCheck: BaggageLimitCheck = new BaggageLimitCheckImpl();

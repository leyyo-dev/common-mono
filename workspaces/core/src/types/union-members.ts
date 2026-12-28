import { contractNames } from './contract-names.ts';
import { formatType, unionType, type TypeNode } from './node.ts';

/** A member of a union that another member already holds, with what the union means. */
export interface HeldMember {
  /** The member that is held (`leyyo.core.Email`). */
  readonly member: string;
  /** The member that holds it (`string`). */
  readonly holder: string;
  /** The union as written. */
  readonly union: string;
  /** Why: a format of its own primitive, or two spellings of one type. */
  readonly reason: 'format' | 'spelling';
  /** The union without the holder (`Email | Phone` of `string | Email | Phone`). */
  readonly rest: string;
}

/**
 * Finds the members of a union whose values all fall inside another member
 * (`docs/type-reflection.md` of leyyo/common-mono, "Members that hold each other"): a format with
 * its own primitive (`string | Email`, `number | Integer`) never picks the format, and two
 * spellings of one type (`List<T> | T[]`) never pick the second. The primitive of a format comes
 * from `primitiveOf` (the core asks its validators, `leyyo extract` the formats it knows).
 */
export interface UnionMembers {
  /** The first held member of any union in `node`, or `undefined`. */
  heldOf(node: TypeNode, primitiveOf: (name: string) => string | undefined): HeldMember | undefined;
}

class UnionMembersImpl implements UnionMembers {
  heldOf(
    node: TypeNode,
    primitiveOf: (name: string) => string | undefined,
  ): HeldMember | undefined {
    switch (node.kind) {
      case 'union':
        return this._union(node, primitiveOf) ?? this._first(node.items, primitiveOf);
      case 'intersection':
      case 'tuple':
        return this._first(node.items, primitiveOf);
      case 'array':
        return this.heldOf(node.item, primitiveOf);
      case 'ref':
        return this._first(node.args, primitiveOf);
      case 'literal':
        return undefined;
    }
  }

  private _first(
    nodes: readonly TypeNode[],
    primitiveOf: (name: string) => string | undefined,
  ): HeldMember | undefined {
    for (const item of nodes) {
      const found = this.heldOf(item, primitiveOf);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }

  private _union(
    union: TypeNode & { readonly kind: 'union' },
    primitiveOf: (name: string) => string | undefined,
  ): HeldMember | undefined {
    // The texts are for errors: `labelOf`, never the registry's key of a class (`OrderDto$3`).
    const text = contractNames.labelOf(union);
    const names = new Set(union.items.flatMap((i) => (i.kind === 'ref' ? [i.name] : [])));
    for (const item of union.items) {
      if (item.kind !== 'ref' || item.args.length > 0) {
        continue;
      }
      const primitive = primitiveOf(item.name);
      if (primitive !== undefined && primitive !== item.name && names.has(primitive)) {
        const rest = contractNames.labelOf(
          unionType(...union.items.filter((i) => !(i.kind === 'ref' && i.name === primitive))),
        );
        return { member: item.name, holder: primitive, union: text, reason: 'format', rest };
      }
    }
    // `T[]`, `Array<T>` and `List<T>` are one type.
    const seen = new Map<string, string>();
    for (const item of union.items) {
      const element =
        item.kind === 'array'
          ? item.item
          : item.kind === 'ref' && (item.name === 'Array' || item.name === 'List')
            ? item.args[0]
            : undefined;
      if (element === undefined) {
        continue;
      }
      const key = formatType(element);
      const spelled = contractNames.labelOf(item);
      const earlier = seen.get(key);
      if (earlier !== undefined) {
        return { member: spelled, holder: earlier, union: text, reason: 'spelling', rest: text };
      }
      seen.set(key, spelled);
    }
    return undefined;
  }
}

/** Finds the members of unions that another member holds. */
export const unionMembers: UnionMembers = new UnionMembersImpl();

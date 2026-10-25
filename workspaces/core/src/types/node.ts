/** A literal value usable in a type expression, e.g. `'active'`, `1`, `true`, `null`. */
export type LiteralValue = string | number | boolean | null;

/** A named type, optionally with generic arguments, e.g. `string`, `Map<string, number>`, `com.x.User`. */
export interface RefNode {
  readonly kind: 'ref';
  readonly name: string;
  readonly args: readonly TypeNode[];
}

/** An array type written as `T[]`. Equivalent to `Array<T>`. */
export interface ArrayNode {
  readonly kind: 'array';
  readonly item: TypeNode;
}

/** A fixed-length array, e.g. `[string, number]`. */
export interface TupleNode {
  readonly kind: 'tuple';
  readonly items: readonly TypeNode[];
}

/** One of several types, e.g. `string | number`. */
export interface UnionNode {
  readonly kind: 'union';
  readonly items: readonly TypeNode[];
}

/** All of several types, e.g. `A & B`. */
export interface IntersectionNode {
  readonly kind: 'intersection';
  readonly items: readonly TypeNode[];
}

/** A literal type, e.g. `'active'` or `42`. */
export interface LiteralNode {
  readonly kind: 'literal';
  readonly value: LiteralValue;
}

/**
 * Tree form of a type expression. Produced by `parseType` at runtime and (later) by the compile-time
 * extractor; cast, assert, the logical type tag and the traversal engine all work on this tree.
 */
export type TypeNode = RefNode | ArrayNode | TupleNode | UnionNode | IntersectionNode | LiteralNode;

/** Creates a named type node. */
export function refType(name: string, ...args: TypeNode[]): RefNode {
  return Object.freeze({ kind: 'ref', name, args: Object.freeze(args) });
}

/** Creates a `T[]` node. */
export function arrayType(item: TypeNode): ArrayNode {
  return Object.freeze({ kind: 'array', item });
}

/** Creates a tuple node. */
export function tupleType(...items: TypeNode[]): TupleNode {
  return Object.freeze({ kind: 'tuple', items: Object.freeze(items) });
}

/** Creates a union node; a single item is returned as is. */
export function unionType(...items: TypeNode[]): TypeNode {
  return items.length === 1 && items[0] !== undefined
    ? items[0]
    : Object.freeze({ kind: 'union', items: Object.freeze(items) });
}

/** Creates an intersection node; a single item is returned as is. */
export function intersectionType(...items: TypeNode[]): TypeNode {
  return items.length === 1 && items[0] !== undefined
    ? items[0]
    : Object.freeze({ kind: 'intersection', items: Object.freeze(items) });
}

/** Creates a literal node. */
export function literalType(value: LiteralValue): LiteralNode {
  return Object.freeze({ kind: 'literal', value });
}

/** Binding power of each node kind when printed; higher binds tighter. */
function precedence(node: TypeNode): number {
  switch (node.kind) {
    case 'union':
      return 1;
    case 'intersection':
      return 2;
    case 'array':
    case 'ref':
    case 'tuple':
    case 'literal':
      return 3;
  }
}

function formatLiteral(value: LiteralValue): string {
  return typeof value === 'string'
    ? `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
    : String(value);
}

function formatChild(node: TypeNode, minPrecedence: number): string {
  const text = formatType(node);
  return precedence(node) < minPrecedence ? `(${text})` : text;
}

/** Prints a type node as a type expression; `parseType(formatType(node))` gives the same tree. */
export function formatType(node: TypeNode): string {
  switch (node.kind) {
    case 'ref':
      return node.args.length === 0
        ? node.name
        : `${node.name}<${node.args.map((arg) => formatType(arg)).join(', ')}>`;
    case 'array':
      return `${formatChild(node.item, 3)}[]`;
    case 'tuple':
      return `[${node.items.map((item) => formatType(item)).join(', ')}]`;
    case 'union':
      return node.items.map((item) => formatChild(item, 2)).join(' | ');
    case 'intersection':
      return node.items.map((item) => formatChild(item, 3)).join(' & ');
    case 'literal':
      return formatLiteral(node.value);
  }
}

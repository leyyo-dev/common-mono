import { DeveloperError } from '../errors/base.error.ts';
import { contractNames } from '../types/contract-names.ts';
import { formatType, refType, type TypeNode } from '../types/node.ts';
import {
  classNode,
  classOfNode,
  defineBuiltinType,
  setIntersectionProvider,
} from '../types/type-registry.ts';
import type { TypeDef } from '../types/walk.ts';
import {
  IntersectionType,
  OmitType,
  MergePatchType,
  PartialType,
  PickType,
  ReplaceFieldsType,
  RequiredType,
  withoutNothing,
  type DtoClass,
} from './mapped.ts';
import { isDto } from './rules.ts';

// TypeScript's utility types in a type expression, over DTOs given by their FQN:
// `Partial<velo.OrderDto>`, `Pick<velo.OrderDto, 'id' | 'total'>`,
// `velo.OrderDto & velo.Audited`, and Leyyo's `ReplaceFields<velo.JobPause, date | undefined,
// string>`, the form of a mapped type alias (`{ [K in keyof T]: T[K] extends From ? To : T[K] }`).
// Each makes the mapped DTO of `mapped.ts` once and walks the value as that class, so nested forms
// and their paths behave as with any DTO.

/** The mapped classes made from type expressions, by the expression. */
const made = new Map<string, DtoClass>();

/** How each utility type makes its mapped DTO from its arguments. */
const MAKERS: Readonly<Record<string, (args: readonly TypeNode[]) => DtoClass>> = {
  Partial: (args) => PartialType(dtoOf(first(args), 'Partial')),
  MergePatch: (args) => MergePatchType(dtoOf(first(args), 'MergePatch')),
  Required: (args) => RequiredType(dtoOf(first(args), 'Required')),
  Pick: (args) => PickType(dtoOf(first(args), 'Pick'), keysOf(second(args), 'Pick') as never[]),
  Omit: (args) => OmitType(dtoOf(first(args), 'Omit'), keysOf(second(args), 'Omit') as never[]),
  ReplaceFields: (args) =>
    ReplaceFieldsType(dtoOf(first(args), 'ReplaceFields'), second(args), third(args)),
};

/** The number of type arguments of each utility type. */
const PARAMS: Readonly<Record<string, number>> = { Pick: 2, Omit: 2, ReplaceFields: 3 };

function first(args: readonly TypeNode[]): TypeNode {
  return args[0] ?? refType('unknown');
}

function second(args: readonly TypeNode[]): TypeNode {
  return args[1] ?? refType('unknown');
}

function third(args: readonly TypeNode[]): TypeNode {
  return args[2] ?? refType('unknown');
}

/**
 * The DTO class a node names: a class by its FQN, a utility type over one
 * (`Pick<velo.OrderDto, 'id'>`) or an intersection of them; `undefined` for anything else.
 */
function dtoClassOf(node: TypeNode): DtoClass | undefined {
  if (node.kind === 'ref') {
    const make = MAKERS[node.name];
    if (make !== undefined && node.args.length > 0) {
      return made.get(keyOf(node)) ?? remember(keyOf(node), () => make(node.args));
    }
    const cls = node.args.length === 0 ? classOfNode(node) : undefined;
    return cls !== undefined && isDto(cls) ? (cls as DtoClass) : undefined;
  }
  if (node.kind === 'intersection') {
    const classes = node.items.map((i) => dtoClassOf(i));
    if (classes.every((c) => c !== undefined)) {
      return (
        made.get(keyOf(node)) ??
        remember(keyOf(node), () => classes.reduce((a, b) => IntersectionType(a, b)))
      );
    }
  }
  return undefined;
}

/** The DTO class a type argument names, or the developer error of the operator. */
function dtoOf(node: TypeNode, operator: string): DtoClass {
  const cls = dtoClassOf(node);
  if (cls === undefined) {
    const type = contractNames.labelOf(node);
    throw new DeveloperError(
      'leyyo.core.type.not-dto',
      `${operator} takes a DTO class, not ${type}`,
      {
        operator,
        type,
        hint: `${operator} of a type expression maps the fields of a DTO class, named by its FQN.`,
        fix: `Name a DTO class by its FQN: ${operator}<velo.OrderDto>; for another type write the type itself.`,
      },
    );
  }
  return cls;
}

/** The field names of a `Pick` or `Omit`: a string literal or a union of them. */
function keysOf(node: TypeNode, operator: string): string[] {
  const items = node.kind === 'union' ? node.items : [node];
  const keys = items.flatMap((i) =>
    i.kind === 'literal' && typeof i.value === 'string' ? [i.value] : [],
  );
  if (keys.length !== items.length) {
    const type = contractNames.labelOf(node);
    throw new DeveloperError(
      'leyyo.core.type.not-keys',
      `${operator} takes field names, not ${type}`,
      {
        operator,
        type,
        hint: `The second argument of ${operator} names fields as string literals.`,
        fix: `Write the names as literals: ${operator}<velo.OrderDto, 'id' | 'total'>.`,
      },
    );
  }
  return keys;
}

function keyOf(node: TypeNode): string {
  return formatType(node);
}

/** Makes the mapped class of an expression once. */
function remember(key: string, make: () => DtoClass): DtoClass {
  const cls = make();
  made.set(key, cls);
  return cls;
}

for (const [name, make] of Object.entries(MAKERS)) {
  defineBuiltinType({
    name,
    params: PARAMS[name] ?? 1,
    apply: (value, args, ctx) => {
      const node = refType(name, ...args);
      const cls = made.get(keyOf(node)) ?? remember(keyOf(node), () => make(args));
      return ctx.visit(value, classNode(cls));
    },
  } satisfies TypeDef);
}
defineBuiltinType({
  name: 'NonNullable',
  params: 1,
  apply: (value, args, ctx) => ctx.visit(value, withoutNothing(first(args))),
});

// `A & B` of DTOs is one DTO with the fields of all; other intersections walk member by member.
setIntersectionProvider((node) => {
  const cls = dtoClassOf(node);
  return cls === undefined ? undefined : classNode(cls);
});

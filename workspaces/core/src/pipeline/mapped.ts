import { stereotypes } from '../registry/stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { formatType, literalType, refType, unionType, type TypeNode } from '../types/node.ts';
import { classOfNode } from '../types/type-registry.ts';
import { derivedNames, type DerivationContext, type DerivedName } from '../types/derived-name.ts';
import {
  fieldsOf,
  isDto,
  setMappedBases,
  setMappedFields,
  type FieldPipe,
  type FieldSpec,
  type MappedKind,
  type PipeMode,
} from './rules.ts';

/** A DTO class: created by cast without arguments. */
export type DtoClass<T = unknown> = new () => T;

/** A field with another type and validators (and pipes), the rest kept (lazy type included). */
function withType(
  field: FieldSpec,
  node: () => TypeNode,
  validators: FieldSpec['validators'],
  pipes: () => FieldSpec['pipes'] = () => field.pipes,
): FieldSpec {
  let ownPipes: FieldSpec['pipes'] | undefined;
  return {
    name: field.name,
    get node(): TypeNode {
      return node();
    },
    validators,
    get pipes(): FieldSpec['pipes'] {
      return (ownPipes ??= pipes());
    },
    expose: field.expose,
    exclude: field.exclude,
    groups: field.groups,
    validateIf: field.validateIf,
    serverSet: field.serverSet,
  };
}

/**
 * The pipes without the ones that fill a missing value (`PipeSpec.isDefault`): a partial update
 * leaves a field it was not sent out (01b-04).
 */
function withoutDefaults(pipes: FieldSpec['pipes']): FieldSpec['pipes'] {
  const kept = new Map<PipeMode, readonly FieldPipe[]>();
  for (const [mode, list] of pipes) {
    kept.set(
      mode,
      list.filter((p) => p.spec.isDefault !== true),
    );
  }
  return kept;
}

function isOptional(node: TypeNode): boolean {
  return (
    node.kind === 'union' && node.items.some((i) => i.kind === 'ref' && i.name === 'undefined')
  );
}

/**
 * Makes a DTO class holding `fields` (resolved on first use). It takes the type parameters of
 * `bases`; their field initializers are its defaults too, unless `hasDefaults` is false.
 */
function mapped<T>(
  name: string,
  fields: () => readonly FieldSpec[],
  bases: readonly DtoClass[],
  hasDefaults: boolean,
  sub: MappedKind,
  derived: DerivedName,
  has: (field: string) => boolean = () => true,
): DtoClass<T> {
  let resolved: readonly FieldSpec[] | undefined;
  const fieldsOnce = (): readonly FieldSpec[] => (resolved ??= fields());
  // eslint-disable-next-line @typescript-eslint/no-extraneous-class -- its fields come from the mapped type, not from members
  const Mapped = class {
    constructor() {
      if (!hasDefaults) {
        return;
      }
      const names = new Set(fieldsOnce().map((f) => f.name));
      for (const base of bases) {
        const defaults = new base() as Record<string, unknown>;
        for (const key of Object.keys(defaults)) {
          if (names.has(key) && defaults[key] !== undefined) {
            (this as Record<string, unknown>)[key] = defaults[key];
          }
        }
      }
    }
  };
  Object.defineProperty(Mapped, 'name', { value: name, configurable: true });
  setMappedFields(Mapped, fieldsOnce);
  setMappedBases(Mapped, bases, sub, has);
  stereotypes.$leyyo.mark(Mapped, 'dto', { sub });
  derivedNames.set(Mapped, derived);
  return Mapped as unknown as DtoClass<T>;
}

/**
 * The contract name of a mapped type, in the namespace of its base: `PartialType` of
 * `velo.orders.OrderDto` is `velo.orders.PartialOrderDto`, as its class is `PartialOrderDto`.
 */
function prefixed(ctx: DerivationContext, base: DtoClass, prefix: string, suffix = ''): string {
  const name = ctx.nameOf(base);
  const at = name.lastIndexOf('.') + 1;
  return `${name.slice(0, at)}${prefix}${name.slice(at)}${suffix}`;
}

/**
 * How a mapped type of one base is named in contracts: `velo.orders.PickOrderDto`. Its key is the
 * base and the names picked or omitted, so two `PartialType(OrderDto)` are one type, and two picks
 * of other fields are two (a clash of one name: the developer names them with subclasses).
 */
function derivedOf(
  sub: string,
  prefix: string,
  base: DtoClass,
  keys?: readonly string[],
): DerivedName {
  const list = keys === undefined ? '' : `, [${[...keys].sort().join(', ')}]`;
  return {
    name: (ctx) => prefixed(ctx, base, prefix),
    key: (ctx) => `${sub}(${ctx.keyOf(base)}${list})`,
    origin: (ctx) => `${prefix}Type(${ctx.nameOf(base)}${list})`,
  };
}

/** Fails for names the class has no field of. */
function checkNames(base: DtoClass, keys: readonly string[], helper: string): void {
  const known = new Set(fieldsOf(base).map((f) => f.name));
  const unknown = keys.filter((k) => !known.has(k));
  if (unknown.length > 0) {
    throw new DeveloperError(
      'leyyo.core.dto.unknown-field',
      `${helper}(${base.name}) names fields it does not have: ${unknown.join(', ')}`,
      {
        dto: base.name,
        fields: unknown,
        hint: `${helper} keeps or drops fields by name, so every name must be a @Field of ${base.name}.`,
        fix: `Use only field names of ${base.name} (check the spelling), or add @Field to the property in ${base.name}.`,
      },
    );
  }
}

/**
 * A DTO with every field of `base` optional (`T | undefined`), e.g. for updates: rules, pipes
 * and `@Pii` come along; validators that also check empty values (`runOnEmpty`, such as a
 * required rule) are dropped. Neither field initializers nor default pipes (`PipeSpec.isDefault`:
 * the `default` of a format, `Integer<{ default: 10 }>`) fill a missing field, so it stays
 * missing.
 */
export function PartialType<T>(base: DtoClass<T>): DtoClass<Partial<T>> {
  return mapped(
    `Partial${base.name}`,
    () =>
      fieldsOf(base).map((f) =>
        withType(
          f,
          () => (isOptional(f.node) ? f.node : unionType(f.node, refType('undefined'))),
          f.validators.filter((v) => v.spec.runOnEmpty !== true),
          () => withoutDefaults(f.pipes),
        ),
      ),
    // The base gives its type parameters; its defaults are not used.
    [base],
    false,
    'partial',
    derivedOf('partial', 'Partial', base),
  );
}

/**
 * The type of a field of a merge patch: a nested DTO named by its FQN becomes `MergePatch<...>`
 * of it, in a union too; arrays, tuples and every other type stay as they are, since a merge patch
 * replaces them whole (RFC 7396).
 */
function mergePatchNode(node: TypeNode): TypeNode {
  if (node.kind === 'union') {
    return unionType(...node.items.map((i) => mergePatchNode(i)));
  }
  if (node.kind === 'ref' && node.args.length === 0) {
    const cls = classOfNode(node);
    return cls !== undefined && isDto(cls) ? refType('MergePatch', node) : node;
  }
  return node;
}

/**
 * A DTO for a JSON Merge Patch (RFC 7396) of `base`: every field optional and nullable
 * (`T | null | undefined`: `null` clears it), and a nested DTO a merge patch of its own, so a patch
 * of one member of a nested object (`{ address: { city } }`) passes though the nested class
 * requires others. Arrays and other values keep their type, as a merge patch replaces them whole.
 * Like `PartialType`, validators that also check empty values (`runOnEmpty`), field initializers
 * and default pipes are dropped, so a missing field stays missing; whether a `null` may clear a
 * field is for the code that merges it (`Repo.merge` of `@leyyo/entity`). In a type expression:
 * `MergePatch<velo.OrderDto>`.
 * @see RFC 7396
 */
export function MergePatchType<T>(base: DtoClass<T>): DtoClass<Partial<T>> {
  return mapped(
    `MergePatch${base.name}`,
    () =>
      fieldsOf(base).map((f) =>
        withType(
          f,
          () =>
            unionType(
              mergePatchNode(withoutNothing(f.node)),
              literalType(null),
              refType('undefined'),
            ),
          f.validators.filter((v) => v.spec.runOnEmpty !== true),
          () => withoutDefaults(f.pipes),
        ),
      ),
    [base],
    false,
    'partial',
    derivedOf('merge-patch', 'MergePatch', base),
  );
}

/**
 * A DTO with every field of `base` required: `undefined` taken out of the type of an optional
 * field. Rules and pipes come along, and so do the defaults `base` has: its field initializers.
 * A `PartialType` has none (it drops them, so a missing field stays missing), so
 * `RequiredType(PartialType(X))` has no defaults either: a field it requires must be sent.
 */
export function RequiredType<T>(base: DtoClass<T>): DtoClass<Required<T>> {
  return mapped(
    `Required${base.name}`,
    () =>
      fieldsOf(base).map((f) =>
        withType(f, () => withoutNothing(f.node, ['undefined']), f.validators),
      ),
    [base],
    true,
    'required',
    derivedOf('required', 'Required', base),
  );
}

/**
 * The type without `undefined` (and without `null` when `names` has it); a union of one member
 * becomes that member.
 */
export function withoutNothing(
  node: TypeNode,
  names: readonly ('undefined' | 'null')[] = ['undefined', 'null'],
): TypeNode {
  if (node.kind !== 'union') {
    return node;
  }
  const kept = node.items.filter(
    (i) =>
      !(i.kind === 'ref' && i.name === 'undefined' && names.includes('undefined')) &&
      !(i.kind === 'literal' && i.value === null && names.includes('null')),
  );
  const [only] = kept;
  return kept.length === 1 && only !== undefined ? only : unionType(...kept);
}

/**
 * A DTO with only the given fields of `base`, with their rules and the defaults `base` has (none
 * for a `PartialType`).
 */
export function PickType<T, K extends keyof T & string>(
  base: DtoClass<T>,
  keys: readonly K[],
): DtoClass<Pick<T, K>> {
  checkNames(base, keys, 'PickType');
  return mapped(
    `Pick${base.name}`,
    () => fieldsOf(base).filter((f) => (keys as readonly string[]).includes(f.name)),
    [base],
    true,
    'pick',
    derivedOf('pick', 'Pick', base, keys),
    (field) => (keys as readonly string[]).includes(field),
  );
}

/**
 * A DTO with every field of `base` but the given ones, with their rules and the defaults `base`
 * has (none for a `PartialType`).
 */
export function OmitType<T, K extends keyof T & string>(
  base: DtoClass<T>,
  keys: readonly K[],
): DtoClass<Omit<T, K>> {
  checkNames(base, keys, 'OmitType');
  return mapped(
    `Omit${base.name}`,
    () => fieldsOf(base).filter((f) => !(keys as readonly string[]).includes(f.name)),
    [base],
    true,
    'omit',
    derivedOf('omit', 'Omit', base, keys),
    (field) => !(keys as readonly string[]).includes(field),
  );
}

/**
 * A DTO with the fields of both classes, with their rules and the defaults they have (none for a
 * `PartialType`).
 * @throws {DeveloperError} `leyyo.core.dto.field-conflict` when both have a field of the same name.
 */
export function IntersectionType<A, B>(first: DtoClass<A>, second: DtoClass<B>): DtoClass<A & B> {
  const firstNames = new Set(fieldsOf(first).map((f) => f.name));
  const shared = fieldsOf(second)
    .map((f) => f.name)
    .filter((n) => firstNames.has(n));
  if (shared.length > 0) {
    throw new DeveloperError(
      'leyyo.core.dto.field-conflict',
      `IntersectionType(${first.name}, ${second.name}): both have ${shared.join(', ')}`,
      {
        dtos: [first.name, second.name],
        fields: shared,
        hint: 'IntersectionType merges the fields of two DTOs; one field name with two definitions would be ambiguous.',
        fix: `Drop the shared fields from one side: IntersectionType(${first.name}, OmitType(${second.name}, [${shared.map((n) => `'${n}'`).join(', ')}])).`,
      },
    );
  }
  return mapped(
    `${first.name}And${second.name}`,
    () => [...fieldsOf(first), ...fieldsOf(second)],
    [first, second],
    true,
    'intersection',
    {
      name: (ctx) => {
        const other = ctx.nameOf(second);
        return prefixed(ctx, first, '', `And${other.slice(other.lastIndexOf('.') + 1)}`);
      },
      key: (ctx) => `intersection(${ctx.keyOf(first)}, ${ctx.keyOf(second)})`,
      origin: (ctx) => `IntersectionType(${ctx.nameOf(first)}, ${ctx.nameOf(second)})`,
    },
  );
}

/** The members of a union, or the node itself, as printed type expressions. */
function membersOf(node: TypeNode): readonly string[] {
  return (node.kind === 'union' ? node.items : [node]).map((i) => formatType(i));
}

/**
 * A DTO with the fields of `base`, where each field whose type lies inside `from` (every member
 * of its union, `undefined` of an optional field included, is a member of `from`) has the type
 * `to`; an optional field stays optional. It is the type expression of a TypeScript mapped type
 * `{ [K in keyof T]: T[K] extends From ? To : T[K] }` (`ReplaceFields<velo.JobPause,
 * date | undefined, string>`: the fields of a value as JSON gives it back, its times as texts),
 * which `leyyo extract` writes for each use of such a type alias. A field it replaces takes none of
 * the validators and pipes of the old type (they were written for it), except those of the log mode:
 * a field that is `@Secret` or `@Pii` stays so. The others keep theirs.
 * Field initializers are not used as defaults.
 */
export function ReplaceFieldsType<T>(base: DtoClass<T>, from: TypeNode, to: TypeNode): DtoClass {
  const inside = new Set(membersOf(from));
  const replaced = (node: TypeNode): boolean => membersOf(node).every((m) => inside.has(m));
  const fromText = formatType(from);
  const toText = formatType(to);
  return mapped(
    `ReplaceFields${base.name}`,
    () =>
      fieldsOf(base).map((f) =>
        replaced(f.node)
          ? {
              ...f,
              node: isOptional(f.node) ? unionType(to, refType('undefined')) : to,
              validators: [],
              // What hides it stays: `@Secret` and `@Pii` are pipes of the log mode.
              pipes: new Map([...f.pipes].filter(([mode]) => mode === 'log')),
            }
          : f,
      ),
    [base],
    false,
    'replace',
    {
      name: (ctx) => prefixed(ctx, base, 'ReplaceFields'),
      key: (ctx) => `replace(${ctx.keyOf(base)}, ${fromText}, ${toText})`,
      origin: (ctx) => `ReplaceFields<${ctx.nameOf(base)}, ${fromText}, ${toText}>`,
    },
  );
}

import { DeveloperError, LateSetupError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import {
  registry,
  type AnyClass,
  type DecoratorEntry,
  type Registry,
} from '../registry/registry.ts';
import { formatType, type TypeNode, type UnionNode } from '../types/node.ts';
import { classNode, classOfNode } from '../types/type-registry.ts';
import { setUnionPicker, type Visited, type WalkContext } from '../types/walk.ts';
import { Field, fieldsOf, Infer, setFieldNodeWrapper, type FieldSpec } from './rules.ts';
import type { TypeRecordField } from './type-records.ts';

/** A member of a union in a declaration: its class, or its FQN (an interface, a shape). */
export type VariantMember = AnyClass | string;

/** The value of a field that names a member (`'car'`). */
export type VariantValue = string | number;

/** The values a field may hold, to check a mapping is complete: a list or an enum object. */
export type VariantValues = readonly VariantValue[] | Readonly<Record<string, VariantValue>>;

/** A rule of a type: the value of a field that names it, or a key only it has. */
export type VariantRule =
  { readonly field: string; readonly value: VariantValue } | { readonly key: string };

/**
 * The rules that tell the members of a union of object types apart (`docs/type-reflection.md`,
 * "Unions"). A rule belongs to its type, not to one union: wherever `Car` is in a union, its rule
 * picks it. Registrations come while the modules load, before the lifecycle locks.
 */
export interface Variants {
  /**
   * The value of `field` that names each type: `variants.define('type', VehicleKind,
   * { car: Car, truck: 'com.other.Truck' })`. With `values` (a list or an enum), the map must have
   * a type for each value and no other key.
   * @throws {DeveloperError} `leyyo.core.variants.incomplete`, `leyyo.core.variants.conflict`.
   * @throws {LateSetupError} after the lifecycle locked.
   */
  define(
    field: string,
    values: VariantValues | undefined,
    map: Readonly<Record<string, VariantMember>>,
  ): void;
  /**
   * The key only each type has: `variants.defineKeys({ type: Car, passengers: Bus })`; a value
   * with `passengers` is a `Bus` in every union `Bus` is in. Types may be registered one at a time.
   * @throws {DeveloperError} `leyyo.core.variants.conflict` for a key of two types.
   * @throws {LateSetupError} after the lifecycle locked.
   */
  defineKeys(map: Readonly<Record<string, VariantMember>>): void;
  /** The rules registered for a type. */
  of(type: VariantMember): readonly VariantRule[];
  /**
   * How a union picks its member (the union of a field's `node`, so a field's own discriminator
   * counts); `undefined` for a node that is no union of object types.
   * @throws {DeveloperError} the problems of `docs/type-reflection.md`, "Unions".
   */
  discriminatorOf(node: TypeNode): VariantDiscriminator | undefined;
  /**
   * Checks every union of object types in the fields of the DTOs `source` knows (the global
   * registry by default); the lifecycle calls it with its registry before `running`, so a broken
   * declaration fails the start, not the first call.
   * @throws {DeveloperError} the problems of `docs/type-reflection.md`, "Unions".
   */
  check(source?: Registry): void;
  /** Only for tests: forgets the rules of `type`, or every rule without it. */
  $testReset(type?: VariantMember): void;
}

/** How a union of object types picks its member, for documents and samples. */
export type VariantDiscriminator =
  | {
      readonly by: 'field';
      readonly field: string;
      /** The member each value names. */
      readonly members: ReadonlyMap<VariantValue, TypeNode>;
    }
  | {
      readonly by: 'key';
      /** The member each key names. */
      readonly keys: ReadonlyMap<string, TypeNode>;
    };

/** A field's own discriminator: `@Discriminator('type', { cr: Car })`. */
export interface FieldDeclaration {
  readonly field: string;
  readonly map: Readonly<Record<string, VariantMember>> | undefined;
}

/** A field's own keys: `@DiscriminatorKeys({ type: Car, passengers: Bus })`. */
export interface KeysDeclaration {
  readonly keys: Readonly<Record<string, VariantMember>>;
}

const discriminatorDef = builtin('leyyo.core.Discriminator', () =>
  registry.define<FieldDeclaration>({ fqn: 'leyyo.core.Discriminator', targets: ['field'] }),
);
const discriminatorKeysDef = builtin('leyyo.core.DiscriminatorKeys', () =>
  registry.define<KeysDeclaration>({ fqn: 'leyyo.core.DiscriminatorKeys', targets: ['field'] }),
);

/**
 * The field that tells the members of the field's union apart, at this field only:
 * `@Field('Car | Truck') @Discriminator('type', { cr: Car, tr: 'com.acme.Truck' })`. Without the
 * map, the values come from the members' rules and literal fields; the field is named only to
 * choose among several common ones. Values that differ from the members' own rules are a
 * developer error.
 */
export const Discriminator = discriminatorDef.factory(
  (field: string, map?: Readonly<Record<string, VariantMember>>) =>
    discriminatorDef.decorate({ field, map }),
);

/**
 * The key only each member of the field's union has, at this field only:
 * `@Field('Car | Bus') @DiscriminatorKeys({ type: Car, passengers: Bus })`: a value with
 * `passengers` is a `Bus`.
 */
export const DiscriminatorKeys = discriminatorKeysDef.factory(
  (keys: Readonly<Record<string, VariantMember>>) => discriminatorKeysDef.decorate({ keys }),
);

registry.get(Discriminator).conflicts(DiscriminatorKeys);

/** The name a member has in type nodes: the FQN of its class, or the FQN given. */
function nameOf(member: VariantMember): string {
  return typeof member === 'string' ? member : classNode(member).name;
}

/** How one union picks its member. */
type Resolution = VariantDiscriminator;

/** A field of a member, as far as telling members apart needs it. */
export interface VariantField {
  /** Whether it may be missing (`T | undefined`). */
  readonly isOptional: boolean;
  /** Its literal values (`'car'`, `'sedan' | 'cabriolet'`), `undefined` for any other type. */
  readonly literals: readonly VariantValue[] | undefined;
}

/** A member of a union with its fields. */
export interface VariantMemberInfo {
  readonly node: TypeNode;
  readonly fields: ReadonlyMap<string, VariantField>;
}

/** The rules of the types, by their FQN: the values of fields and the keys. */
export interface VariantRules {
  readonly values: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<VariantValue>>>;
  readonly keys: ReadonlyMap<string, ReadonlySet<string>>;
}

/** A declaration at one use: a field (with its map), or the keys. */
export type VariantDeclaration = FieldDeclaration | KeysDeclaration;

/**
 * How a union picks its member, from its members' fields and the rules alone: the core resolves
 * classes with it, `leyyo gen` the records at build time, so both apply the same rules.
 */
export interface VariantResolver {
  /**
   * @throws {DeveloperError} the problems of `docs/type-reflection.md`, "Unions".
   */
  resolve(
    union: TypeNode,
    members: readonly VariantMemberInfo[],
    rules: VariantRules,
    declaration?: VariantDeclaration,
  ): VariantDiscriminator;
}

interface MemberInfo extends VariantMemberInfo {
  readonly name: string;
}

/** Whether a field may be missing (`T | undefined`). */
function isOptional(spec: FieldSpec): boolean {
  return (
    spec.node.kind === 'union' &&
    spec.node.items.some((i) => i.kind === 'ref' && i.name === 'undefined')
  );
}

/** The literal values a field holds (`'car'`, `'sedan' | 'cabriolet'`), or `undefined`. */
function literalsOf(spec: FieldSpec): readonly VariantValue[] | undefined {
  const items = spec.node.kind === 'union' ? spec.node.items : [spec.node];
  const values: VariantValue[] = [];
  for (const item of items) {
    if (
      item.kind !== 'literal' ||
      (typeof item.value !== 'string' && typeof item.value !== 'number')
    ) {
      return undefined;
    }
    values.push(item.value);
  }
  return values;
}

class VariantResolverImpl implements VariantResolver {
  resolve(
    node: TypeNode,
    given: readonly VariantMemberInfo[],
    rules: VariantRules,
    declaration?: VariantDeclaration,
  ): VariantDiscriminator {
    const union = formatType(node);
    const infos: readonly MemberInfo[] = given.map((m) => ({
      ...m,
      name: m.node.kind === 'ref' ? m.node.name : formatType(m.node),
    }));
    if (declaration !== undefined && 'keys' in declaration) {
      return this._byKeys(union, infos, rules, declaration.keys);
    }
    const fieldNames = new Set<string>();
    for (const info of infos) {
      for (const field of rules.values.get(info.name)?.keys() ?? []) {
        fieldNames.add(field);
      }
      for (const [name, spec] of info.fields) {
        if (spec.literals !== undefined) {
          fieldNames.add(name);
        }
      }
    }
    if (declaration !== undefined) {
      fieldNames.add(declaration.field);
    }
    const valuesByField = new Map<string, ReadonlyMap<string, ReadonlySet<VariantValue>>>();
    for (const field of fieldNames) {
      const local = declaration?.field === field ? declaration.map : undefined;
      const byMember = new Map<string, ReadonlySet<VariantValue>>();
      for (const info of infos) {
        const values = this._valuesOf(union, info, rules, field, local);
        if (values !== undefined) {
          byMember.set(info.name, values);
        }
      }
      if (byMember.size === infos.length) {
        valuesByField.set(field, byMember);
      }
    }
    let field: string | undefined;
    if (declaration !== undefined) {
      field = declaration.field;
      if (!valuesByField.has(field)) {
        const without = infos
          .filter(
            (i) =>
              this._valuesOf(union, i, rules, declaration.field, declaration.map) === undefined,
          )
          .map((i) => i.name);
        throw new DeveloperError(
          'leyyo.core.variants.no-value',
          `${without.join(', ')} of ${union} has no value of ${field}`,
          {
            union,
            field,
            types: without,
            hint: 'Each member of a union names its value of the field: its own literal field, variants.define or the map of @Discriminator.',
            fix: `Give ${without.join(', ')} a value of ${field}: a literal field, variants.define('${field}', ...), or the map of @Discriminator.`,
          },
        );
      }
    } else if (valuesByField.size > 1) {
      const candidates = [...valuesByField.keys()];
      throw new DeveloperError(
        'leyyo.core.variants.ambiguous',
        `${union} can be told apart by ${candidates.join(' and ')}`,
        {
          union,
          fields: candidates,
          hint: 'A union picks its member by one field; with several, which one is the code’s choice, never a guess.',
          fix: `Name the field: @Discriminator('${candidates[0] ?? ''}') next to @Field, or Discriminated<'${candidates[0] ?? ''}', ...> in TypeScript.`,
        },
      );
    } else {
      [field] = valuesByField.keys();
    }
    if (field === undefined) {
      return this._byKeys(union, infos, rules, undefined);
    }
    const members = new Map<VariantValue, TypeNode>();
    for (const info of infos) {
      for (const value of valuesByField.get(field)?.get(info.name) ?? []) {
        const other = members.get(value);
        if (other !== undefined && other !== info.node) {
          throw new DeveloperError(
            'leyyo.core.variants.same-value',
            `${formatType(other)} and ${info.name} of ${union} both have ${field} ${JSON.stringify(value)}`,
            {
              union,
              field,
              value,
              types: [formatType(other), info.name],
              hint: 'A value of the field names one member; two members with one value cannot be told apart.',
              fix: `Give ${info.name} another value of ${field}.`,
            },
          );
        }
        members.set(value, info.node);
      }
    }
    return { by: 'field', field, members };
  }

  /**
   * The values of `field` that name a member: from its rules (the map of the field's declaration,
   * `variants.define`) checked against its own field, or from its literal field; `undefined` when
   * it has none.
   */
  private _valuesOf(
    union: string,
    info: MemberInfo,
    rules: VariantRules,
    field: string,
    local: Readonly<Record<string, VariantMember>> | undefined,
  ): ReadonlySet<VariantValue> | undefined {
    const fromLocal =
      local === undefined
        ? undefined
        : Object.entries(local)
            .filter(([, member]) => nameOf(member) === info.name)
            .map(([value]) => value);
    const fromRegistry = rules.values.get(info.name)?.get(field);
    const spec = info.fields.get(field);
    const literals = spec?.literals;
    const declared = [...(fromLocal ?? []), ...(fromRegistry ?? [])];
    if (spec !== undefined && declared.length > 0) {
      if (spec.isOptional) {
        throw this._structureError(union, info.name, field, `${field} of ${info.name} is optional`);
      }
      const allowed = literals?.map(String);
      const off = declared.filter((v) => allowed !== undefined && !allowed.includes(String(v)));
      if (off.length > 0) {
        throw this._structureError(
          union,
          info.name,
          field,
          `${info.name}.${field} does not allow ${off.map((v) => JSON.stringify(v)).join(', ')}`,
        );
      }
    }
    if (fromLocal !== undefined && fromLocal.length > 0 && fromRegistry !== undefined) {
      const registered = [...fromRegistry].map(String);
      const differs = fromLocal.filter((v) => !registered.includes(v));
      if (differs.length > 0) {
        throw new DeveloperError(
          'leyyo.core.variants.conflict',
          `The discriminator of ${union} gives ${info.name} ${field} ${differs.map((v) => JSON.stringify(v)).join(', ')}, its rule ${registered.map((v) => JSON.stringify(v)).join(', ')}`,
          {
            union,
            type: info.name,
            field,
            hint: 'A rule belongs to its type; a declaration at one field may repeat it, never change it.',
            fix: `Use the value of the rule of ${info.name} in the map, or drop it from the map.`,
          },
        );
      }
    }
    if (literals !== undefined && spec !== undefined && !spec.isOptional) {
      // The member's own literal field holds every value it may have.
      return new Set(literals);
    }
    if (declared.length === 0) {
      return undefined;
    }
    const exact = new Set<VariantValue>(fromRegistry ?? []);
    for (const value of fromLocal ?? []) {
      if (![...exact].some((v) => String(v) === value)) {
        exact.add(value);
      }
    }
    return exact;
  }

  /** How a union picks by keys: declared ones, registered ones, or the required fields only a member has. */
  private _byKeys(
    union: string,
    infos: readonly MemberInfo[],
    rules: VariantRules,
    declared: Readonly<Record<string, VariantMember>> | undefined,
  ): VariantDiscriminator {
    const keys = new Map<string, TypeNode>();
    const names = new Set(infos.map((i) => i.name));
    if (declared !== undefined) {
      for (const [key, member] of Object.entries(declared)) {
        const name = nameOf(member);
        const info = infos.find((i) => i.name === name);
        if (info === undefined) {
          throw new DeveloperError(
            'leyyo.core.variants.not-member',
            `${name} of the keys is not a member of ${union}`,
            {
              union,
              type: name,
              members: [...names],
              hint: 'The keys of @DiscriminatorKeys name members of the field’s union.',
              fix: `Add ${name} to the union of @Field, or remove ${key} from the keys.`,
            },
          );
        }
        keys.set(key, info.node);
      }
    }
    for (const info of infos) {
      if (declared !== undefined) {
        continue;
      }
      const registered = [...(rules.keys.get(info.name) ?? [])];
      const own =
        registered.length > 0
          ? registered
          : [...info.fields]
              .filter(
                ([name, f]) =>
                  !f.isOptional && infos.every((o) => o === info || !o.fields.has(name)),
              )
              .map(([name]) => name);
      for (const key of own) {
        keys.set(key, info.node);
      }
    }
    for (const [key, member] of keys) {
      const info = infos.find((i) => i.node === member);
      const spec = info?.fields.get(key);
      if (info === undefined || spec === undefined || spec.isOptional) {
        throw this._structureError(
          union,
          info?.name ?? formatType(member),
          key,
          `${key} is not a required field of ${info?.name ?? formatType(member)}`,
        );
      }
      const others = infos.filter((o) => o !== info && o.fields.has(key)).map((o) => o.name);
      if (others.length > 0) {
        throw this._structureError(
          union,
          info.name,
          key,
          `${key} of ${info.name} is a field of ${others.join(', ')} too`,
        );
      }
    }
    const without = infos.filter((i) => ![...keys.values()].includes(i.node)).map((i) => i.name);
    if (without.length > 0) {
      throw new DeveloperError(
        'leyyo.core.variants.indistinct',
        `${without.join(', ')} of ${union} cannot be told apart`,
        {
          union,
          types: without,
          hint: 'With no field common to the members, each member needs a required field no other member has.',
          fix: `Give ${without.join(', ')} a field of its own, or a common field: variants.define('kind', ...) or @Discriminator.`,
        },
      );
    }
    return { by: 'key', keys };
  }

  private _structureError(
    union: string,
    type: string,
    field: string,
    message: string,
  ): DeveloperError {
    return new DeveloperError('leyyo.core.variants.structure', message, {
      union,
      type,
      field,
      hint: 'A rule of a union must fit the member’s own fields: the field there and required, the value one it allows, the key on no other member.',
      fix: `Change the rule or the type ${type} so they agree on ${field}.`,
    });
  }
}

/** Resolves how a union picks its member from its members' fields and the rules. */
export const variantResolver: VariantResolver = new VariantResolverImpl();

class VariantsImpl implements Variants {
  /** By member name: the values of each field that name it. */
  private readonly _values = new Map<string, Map<string, Set<VariantValue>>>();
  /** By member name: the keys only it has. */
  private readonly _keys = new Map<string, Set<string>>();
  /** The members' names of the keys, to refuse a key of two types. */
  private readonly _keyOwners = new Map<string, string>();
  /** How each union picks; `null` for a union that is not one of object types. */
  private _resolutions = new WeakMap<TypeNode, Resolution | null>();
  /** The declarations of fields, by the union node made for the field. */
  private readonly _declarations = new WeakMap<TypeNode, FieldDeclaration | KeysDeclaration>();

  constructor() {
    setUnionPicker((value, node, members, ctx) => this._pick(value, node, members, ctx));
    setFieldNodeWrapper((node, entries, where, recorded) =>
      this._wrap(node, entries, where, recorded),
    );
  }

  define(
    field: string,
    values: VariantValues | undefined,
    map: Readonly<Record<string, VariantMember>>,
  ): void {
    this._checkOpen('define');
    const list =
      values === undefined ? undefined : Array.isArray(values) ? values : Object.values(values);
    const byText = new Map<string, VariantValue>((list ?? []).map((v) => [String(v), v]));
    if (list !== undefined) {
      const missing = [...byText.keys()].filter((v) => !(v in map));
      const extra = Object.keys(map).filter((k) => !byText.has(k));
      if (missing.length > 0 || extra.length > 0) {
        throw new DeveloperError(
          'leyyo.core.variants.incomplete',
          `The variants of ${field} do not match their values`,
          {
            field,
            missing,
            extra,
            hint: 'With a list or an enum, every value names one type and every key of the map is a value.',
            fix: `Give ${missing.join(', ') || 'no value'} a type and remove ${extra.join(', ') || 'no key'} from the map.`,
          },
        );
      }
    }
    for (const [text, member] of Object.entries(map)) {
      const value = byText.get(text) ?? text;
      const name = nameOf(member);
      const fields = this._values.get(name) ?? new Map<string, Set<VariantValue>>();
      const known = fields.get(field) ?? new Set<VariantValue>();
      if (known.size > 0 && !known.has(value)) {
        throw new DeveloperError(
          'leyyo.core.variants.conflict',
          `${name} has two values of ${field}: ${[...known, value].map((v) => JSON.stringify(v)).join(', ')}`,
          {
            type: name,
            field,
            values: [...known, value],
            hint: 'A rule belongs to its type, so a type has one value of a field wherever it is used.',
            fix: `Keep one value of ${field} for ${name}; remove the other variants.define.`,
          },
        );
      }
      known.add(value);
      fields.set(field, known);
      this._values.set(name, fields);
    }
    this._resolutions = new WeakMap();
  }

  defineKeys(map: Readonly<Record<string, VariantMember>>): void {
    this._checkOpen('defineKeys');
    for (const [key, member] of Object.entries(map)) {
      const name = nameOf(member);
      const owner = this._keyOwners.get(key);
      if (owner !== undefined && owner !== name) {
        throw new DeveloperError(
          'leyyo.core.variants.conflict',
          `The key ${key} is given to ${owner} and ${name}`,
          {
            key,
            types: [owner, name],
            hint: 'A key tells its type apart only when no other type has it.',
            fix: `Keep ${key} for one of ${owner} and ${name}; give the other a key of its own.`,
          },
        );
      }
      this._keyOwners.set(key, name);
      const keys = this._keys.get(name) ?? new Set<string>();
      keys.add(key);
      this._keys.set(name, keys);
    }
    this._resolutions = new WeakMap();
  }

  of(type: VariantMember): readonly VariantRule[] {
    const name = nameOf(type);
    return [
      ...[...(this._values.get(name) ?? new Map<string, Set<VariantValue>>())].flatMap(
        ([field, values]) => [...values].map((value) => ({ field, value })),
      ),
      ...[...(this._keys.get(name) ?? [])].map((key) => ({ key })),
    ];
  }

  discriminatorOf(node: TypeNode): VariantDiscriminator | undefined {
    return node.kind === 'union' ? this._resolve(node, this._present(node.items)) : undefined;
  }

  check(source: Registry = registry): void {
    const classes = new Set([
      ...source.classesBy(registry.get(Field)),
      ...source.classesBy(registry.get(Infer)),
    ]);
    for (const cls of classes) {
      for (const field of fieldsOf(cls)) {
        this._checkNode(field.node, new Set());
      }
    }
  }

  $testReset(type?: VariantMember): void {
    if (type === undefined) {
      this._values.clear();
      this._keys.clear();
      this._keyOwners.clear();
    } else {
      const name = nameOf(type);
      this._values.delete(name);
      for (const key of this._keys.get(name) ?? []) {
        this._keyOwners.delete(key);
      }
      this._keys.delete(name);
    }
    this._resolutions = new WeakMap();
  }

  /** Refuses a registration after the lifecycle locked. */
  private _checkOpen(method: string): void {
    if (registry.isLocked) {
      throw new LateSetupError(
        'leyyo.core.variants.late',
        `variants.${method} was called after the start`,
        {
          hint: 'Unions read their rules while the application starts; a rule added later would change how values are read while running.',
          fix: `Call variants.${method} while the modules load, before lifecycle.start().`,
        },
      );
    }
  }

  /** Walks a type node and resolves every union of object types in it. */
  private _checkNode(node: TypeNode, seen: Set<TypeNode>): void {
    if (seen.has(node)) {
      return;
    }
    seen.add(node);
    switch (node.kind) {
      case 'union':
        this._resolve(node, this._present(node.items));
        for (const item of node.items) {
          this._checkNode(item, seen);
        }
        return;
      case 'intersection':
      case 'tuple':
        for (const item of node.items) {
          this._checkNode(item, seen);
        }
        return;
      case 'array':
        this._checkNode(node.item, seen);
        return;
      case 'ref':
        for (const arg of node.args) {
          this._checkNode(arg, seen);
        }
        return;
      case 'literal':
        return;
    }
  }

  /** The members that are there: no `undefined`, no `null`. */
  private _present(items: readonly TypeNode[]): readonly TypeNode[] {
    return items.filter(
      (i) =>
        !(i.kind === 'ref' && i.name === 'undefined') &&
        !(i.kind === 'literal' && i.value === null),
    );
  }

  /** Gives a field with its own discriminator a union node of its own. */
  private _wrap(
    node: TypeNode,
    entries: readonly DecoratorEntry[],
    where: string,
    recorded: Pick<TypeRecordField, 'discriminator' | 'discriminatorKeys'>,
  ): TypeNode {
    const entry = entries.find(
      (e) => e.def.isA(discriminatorDef) || e.def.isA(discriminatorKeysDef),
    );
    // A decorator, or what `leyyo gen` read from `Discriminated<>` / `DiscriminatedKeys<>`.
    const declaration: FieldDeclaration | KeysDeclaration | undefined =
      (entry?.options as FieldDeclaration | KeysDeclaration | undefined) ??
      (recorded.discriminator === undefined
        ? recorded.discriminatorKeys === undefined
          ? undefined
          : { keys: recorded.discriminatorKeys }
        : { field: recorded.discriminator.field, map: recorded.discriminator.map });
    if (declaration === undefined) {
      return node;
    }
    // An object, so the check after the walk sees what the closure set.
    const state = { isPlaced: false };
    const place = (current: TypeNode): TypeNode => {
      if (state.isPlaced) {
        return current;
      }
      switch (current.kind) {
        case 'union': {
          const objects = this._present(current.items).filter(
            (i) => i.kind === 'ref' && classOfNode(i) !== undefined,
          );
          if (objects.length >= 2) {
            state.isPlaced = true;
            const own: UnionNode = Object.freeze({ kind: 'union', items: current.items });
            this._declarations.set(own, declaration);
            return own;
          }
          const items = current.items.map(place);
          return Object.freeze({ kind: 'union', items: Object.freeze(items) });
        }
        case 'array':
          return Object.freeze({ kind: 'array', item: place(current.item) });
        case 'ref':
          return current.args.length === 0
            ? current
            : Object.freeze({ ...current, args: Object.freeze(current.args.map(place)) });
        case 'intersection':
        case 'tuple':
        case 'literal':
          return current;
      }
    };
    const placed = place(node);
    if (!state.isPlaced) {
      throw new DeveloperError(
        'leyyo.core.variants.no-union',
        `${where} has a discriminator but no union of object types`,
        {
          where,
          type: formatType(node),
          hint: '@Discriminator and @DiscriminatorKeys tell apart the members of a union of DTOs, interfaces or shapes.',
          fix: `Remove the discriminator from ${where}, or give it a union such as 'com.acme.Car | com.acme.Truck'.`,
        },
      );
    }
    return placed;
  }

  /** Picks the member of an object value, or `undefined` for a union of no object types. */
  private _pick(
    value: object,
    node: TypeNode,
    members: readonly TypeNode[],
    ctx: WalkContext,
  ):
    | {
        readonly member: TypeNode;
        readonly keep?: { readonly field: string; readonly value: unknown };
      }
    | { readonly failed: Visited }
    | undefined {
    const resolution = this._resolve(node, members);
    if (resolution === undefined) {
      return undefined;
    }
    const record = value as Record<string, unknown>;
    if (resolution.by === 'field') {
      const given = record[resolution.field];
      const member =
        typeof given === 'string' || typeof given === 'number'
          ? resolution.members.get(given)
          : undefined;
      if (member !== undefined) {
        const cls = member.kind === 'ref' ? classOfNode(member) : undefined;
        const declares =
          cls === undefined || fieldsOf(cls).some((f) => f.name === resolution.field);
        return declares ? { member } : { member, keep: { field: resolution.field, value: given } };
      }
      const known = [...resolution.members.keys()].map((v) => JSON.stringify(v)).join(', ');
      return {
        failed: ctx.at(resolution.field, () =>
          ctx.fail(node, given, `${resolution.field} must be one of ${known}`),
        ),
      };
    }
    const matched = [...resolution.keys].filter(([key]) => key in record);
    const found = new Set(matched.map(([, member]) => member));
    const [only] = found;
    if (found.size === 1 && only !== undefined) {
      return { member: only };
    }
    const keys = [...resolution.keys.keys()].join(', ');
    return {
      failed: ctx.fail(
        node,
        value,
        found.size === 0
          ? `has none of the keys that tell its type: ${keys}`
          : `has the keys of ${[...found].map((m) => formatType(m)).join(' and ')}: ${matched.map(([k]) => k).join(', ')}`,
      ),
    };
  }

  /** How a union picks its member, made once per union node. */
  private _resolve(node: TypeNode, members: readonly TypeNode[]): Resolution | undefined {
    const cached = this._resolutions.get(node);
    if (cached !== undefined) {
      return cached ?? undefined;
    }
    const infos: VariantMemberInfo[] = [];
    for (const member of members) {
      const cls = member.kind === 'ref' ? classOfNode(member) : undefined;
      if (cls !== undefined) {
        infos.push({
          node: member,
          fields: new Map(
            fieldsOf(cls).map((f) => [
              f.name,
              { isOptional: isOptional(f), literals: literalsOf(f) },
            ]),
          ),
        });
      }
    }
    const declaration = this._declarations.get(node);
    const resolution =
      infos.length < 2
        ? undefined
        : variantResolver.resolve(
            node,
            infos,
            { values: this._values, keys: this._keys },
            declaration,
          );
    this._resolutions.set(node, resolution ?? null);
    return resolution;
  }
}

/** The rules that tell the members of unions apart: `variants.define('type', ...)`. */
export const variants: Variants = new VariantsImpl();

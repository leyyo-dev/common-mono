import { DeveloperError } from '../errors/base.error.ts';
import type { AnyClass } from '../registry/registry.ts';
import { contractNames } from '../types/contract-names.ts';
import { formatType, refType, type TypeNode } from '../types/node.ts';
import { classNode } from '../types/type-registry.ts';

/** A member of a union in a declaration: its class, or its FQN (an interface, a shape). */
export type VariantMember = AnyClass | string;

/** The value of a field that names a member (`'car'`, `2`, `true` of `{ ok: true; body }`). */
export type VariantValue = string | number | boolean;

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

/** The name a member has in type nodes: the FQN of its class, or the FQN given. */
export function nameOf(member: VariantMember): string {
  return typeof member === 'string' ? member : classNode(member).name;
}

/** A field of a member, as far as telling members apart needs it. */
export interface VariantField {
  /** Whether it may be missing (`T | undefined`). */
  readonly isOptional: boolean;
  /**
   * Its literal values (`'car'`, `'sedan' | 'cabriolet'`, `true`), `undefined` for any other type.
   */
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
 * classes with it, `leyyo extract` the records at build time, so both apply the same rules.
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
  /** Its name in type nodes, the key of the rules. */
  readonly name: string;
  /** How an error names it (`contractNames.labelOf`). */
  readonly label: string;
}

class VariantResolverImpl implements VariantResolver {
  resolve(
    node: TypeNode,
    given: readonly VariantMemberInfo[],
    rules: VariantRules,
    declaration?: VariantDeclaration,
  ): VariantDiscriminator {
    // Errors name the types by `labelOf`, never by the registry's key of a class (`Car$3`).
    const union = contractNames.labelOf(node);
    const infos: readonly MemberInfo[] = given.map((m) => ({
      ...m,
      name: m.node.kind === 'ref' ? m.node.name : formatType(m.node),
      label: contractNames.labelOf(m.node),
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
          .map((i) => i.label);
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
            `${contractNames.labelOf(other)} and ${info.label} of ${union} both have ${field} ${JSON.stringify(value)}`,
            {
              union,
              field,
              value,
              types: [contractNames.labelOf(other), info.label],
              hint: 'A value of the field names one member; two members with one value cannot be told apart.',
              fix: `Give ${info.label} another value of ${field}.`,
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
        throw this._structureError(union, info.label, field, 'it is optional');
      }
      const allowed = literals?.map(String);
      const off = declared.filter((v) => allowed !== undefined && !allowed.includes(String(v)));
      if (off.length > 0) {
        throw this._structureError(
          union,
          info.label,
          field,
          `it does not allow ${off.map((v) => JSON.stringify(v)).join(', ')}`,
        );
      }
    }
    if (fromLocal !== undefined && fromLocal.length > 0 && fromRegistry !== undefined) {
      const registered = [...fromRegistry].map(String);
      const differs = fromLocal.filter((v) => !registered.includes(v));
      if (differs.length > 0) {
        throw new DeveloperError(
          'leyyo.core.variants.conflict',
          `The discriminator of ${union} gives ${info.label} ${field} ${differs.map((v) => JSON.stringify(v)).join(', ')}, its rule ${registered.map((v) => JSON.stringify(v)).join(', ')}`,
          {
            union,
            type: info.label,
            field,
            hint: 'A rule belongs to its type; a declaration at one field may repeat it, never change it.',
            fix: `Use the value of the rule of ${info.label} in the map, or drop it from the map.`,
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
    if (declared !== undefined) {
      for (const [key, member] of Object.entries(declared)) {
        const name = nameOf(member);
        const info = infos.find((i) => i.name === name);
        if (info === undefined) {
          const label = contractNames.labelOf(refType(name));
          throw new DeveloperError(
            'leyyo.core.variants.not-member',
            `${label} of the keys is not a member of ${union}`,
            {
              union,
              type: label,
              members: infos.map((i) => i.label),
              hint: 'The keys of @DiscriminatorKeys name members of the field’s union.',
              fix: `Add ${label} to the union of @Field, or remove ${key} from the keys.`,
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
          info?.label ?? contractNames.labelOf(member),
          key,
          'it is not a required field',
        );
      }
      const others = infos.filter((o) => o !== info && o.fields.has(key)).map((o) => o.label);
      if (others.length > 0) {
        throw this._structureError(
          union,
          info.label,
          key,
          `it is a field of ${others.join(', ')} too`,
        );
      }
    }
    const without = infos.filter((i) => ![...keys.values()].includes(i.node)).map((i) => i.label);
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

  /**
   * The error of a rule of `union` that does not fit the field of a member; `problem` says how,
   * e.g. `it is optional`.
   */
  private _structureError(
    union: string,
    type: string,
    field: string,
    problem: string,
  ): DeveloperError {
    return new DeveloperError(
      'leyyo.core.variants.structure',
      `The rule of ${union} does not fit ${type}.${field}: ${problem}`,
      {
        union,
        type,
        field,
        problem,
        hint: 'A rule of a union must fit the member’s own fields: the field there and required, the value one it allows, the key on no other member.',
        fix: `Change the rule or the type ${type} so they agree on ${field}: make ${field} a required field of ${type} whose type allows the value of the rule, or give the rule another field or value.`,
      },
    );
  }
}

/** Resolves how a union picks its member from its members' fields and the rules. */
export const variantResolver: VariantResolver = new VariantResolverImpl();

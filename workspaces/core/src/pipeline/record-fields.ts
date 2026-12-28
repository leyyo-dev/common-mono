import { DeveloperError } from '../errors/base.error.ts';
import { formatType, refType, substituteType, unionType, type TypeNode } from '../types/node.ts';
import { parseType } from '../types/parser.ts';
import { typeRecords, type TypeRecord, type TypeRecordField } from './type-records.ts';

/** The fields of a record, by name, in their order. */
export type RecordFieldMap = Readonly<Record<string, TypeRecordField>>;

/** What a rule of a record does, known where the rules are defined. */
export interface RecordRuleKinds {
  /** It also checks an empty value (a required rule), so a partial type drops it. */
  isRunOnEmpty(fqn: string): boolean;
  /** It hides the value in logs (`@Pii`), so a field keeps it with a new type too. */
  isLogPipe(fqn: string): boolean;
}

/**
 * The fields of type records with those they inherit: from records, from type aliases and from the
 * utility types of TypeScript in `extends` (`Omit<velo.Order, 'id'>`, `Partial<...>`), with their
 * rules and marks, as the mapped types of `mapped.ts` give the fields of classes.
 */
export interface RecordFields {
  /**
   * The fields of a record: those of its parents first, a field of its own wins.
   * @throws {DeveloperError} `leyyo.core.types.parent-without-fields` for a parent whose fields
   * cannot be told, `leyyo.core.dto.field-conflict` for two types of one field in an intersection.
   */
  of(record: TypeRecord): RecordFieldMap;
  /** The fields a type expression names; empty for a type without fields. */
  ofType(node: TypeNode): RecordFieldMap;
  /**
   * The fields a type expression names; `undefined` when it names no one list of fields: a type
   * without a record or with a record without fields, a union, a list, a merge patch.
   * @throws {DeveloperError} the errors of `of`, for a type that has fields.
   */
  findOfType(node: TypeNode): RecordFieldMap | undefined;
  /** Sets how the rules of a record are told apart. */
  useRuleKinds(kinds: RecordRuleKinds): void;
}

/** How deep records may name each other; a record that extends itself ends here. */
const MAX_DEPTH = 16;

const NOTHING = refType('undefined');

class RecordFieldsImpl implements RecordFields {
  private _kinds: RecordRuleKinds | undefined;

  useRuleKinds(kinds: RecordRuleKinds): void {
    this._kinds = kinds;
  }

  of(record: TypeRecord): RecordFieldMap {
    return this._ofRecord(record, 0);
  }

  ofType(node: TypeNode): RecordFieldMap {
    return this._ofType(node, 0);
  }

  findOfType(node: TypeNode): RecordFieldMap | undefined {
    return this._hasFields(node, 0) ? this._ofType(node, 0) : undefined;
  }

  private _hasFields(node: TypeNode, depth: number): boolean {
    if (depth > MAX_DEPTH) {
      return false;
    }
    if (node.kind === 'intersection') {
      return node.items.every((item) => this._hasFields(item, depth + 1));
    }
    if (node.kind !== 'ref') {
      return false;
    }
    const [base] = node.args;
    if (base !== undefined && UTILITIES.has(node.name)) {
      return node.name !== 'MergePatch' && this._hasFields(base, depth + 1);
    }
    const record = typeRecords.find(node.name);
    if (record?.alias !== undefined) {
      const alias = substituteType(parseType(record.alias), bindingsOf(record, node.args));
      return this._hasFields(alias, depth + 1);
    }
    return record?.fields !== undefined || record?.extends !== undefined;
  }

  private _ofRecord(record: TypeRecord, depth: number): RecordFieldMap {
    const inherited = (record.extends ?? []).map((entry) =>
      this._ofType(parseType(entry), depth + 1),
    );
    return Object.assign({}, ...inherited, record.fields ?? {}) as RecordFieldMap;
  }

  private _ofType(node: TypeNode, depth: number): RecordFieldMap {
    if (depth > MAX_DEPTH) {
      return {};
    }
    if (node.kind === 'intersection') {
      return node.items
        .map((item) => this._ofType(item, depth + 1))
        .reduce((a, b) => this._merge(a, b, node));
    }
    if (node.kind !== 'ref') {
      return {};
    }
    const [base, second, third] = node.args;
    if (base === undefined || !UTILITIES.has(node.name)) {
      return this._ofNamed(node.name, node.args, depth);
    }
    const fields = (): RecordFieldMap => this._ofType(base, depth + 1);
    switch (node.name) {
      case 'Readonly':
        return fields();
      case 'Partial':
        return mapFields(fields(), (f) => this._optional(f));
      case 'Required':
        return mapFields(fields(), (f) => withType(f, withoutUndefined(parseType(f.type))));
      case 'Pick':
      case 'Omit': {
        const keys = new Set(keysOf(second, node));
        const isPick = node.name === 'Pick';
        return Object.fromEntries(
          Object.entries(fields()).filter(([name]) => keys.has(name) === isPick),
        );
      }
      case 'ReplaceFields':
        return mapFields(fields(), (f) => this._replaced(f, second, third));
      default:
        throw withoutFields(node);
    }
  }

  /** The fields of the record of an FQN, its type parameters bound to `args`. */
  private _ofNamed(fqn: string, args: readonly TypeNode[], depth: number): RecordFieldMap {
    const record = typeRecords.find(fqn);
    if (record === undefined) {
      return {};
    }
    const bindings = bindingsOf(record, args);
    if (record.alias !== undefined) {
      return this._ofType(substituteType(parseType(record.alias), bindings), depth + 1);
    }
    const fields = this._ofRecord(record, depth);
    return bindings.size === 0
      ? fields
      : mapFields(fields, (f) => {
          const own = parseType(f.type);
          const bound = substituteType(own, bindings);
          return bound === own ? f : withType(f, bound);
        });
  }

  /** The fields of two members of an intersection; one name with two types would be ambiguous. */
  private _merge(a: RecordFieldMap, b: RecordFieldMap, node: TypeNode): RecordFieldMap {
    const shared = Object.keys(b).filter(
      (name) => Object.hasOwn(a, name) && JSON.stringify(a[name]) !== JSON.stringify(b[name]),
    );
    if (shared.length > 0) {
      const type = formatType(node);
      throw new DeveloperError(
        'leyyo.core.dto.field-conflict',
        `The members of ${type} differ in ${shared.join(', ')}`,
        {
          type,
          fields: shared,
          hint: 'An intersection merges the fields of its members; one field name with two definitions would be ambiguous.',
          fix: `Drop the shared fields from one member: A & Omit<B, ${shared.map((n) => `'${n}'`).join(' | ')}>, then run leyyo extract again.`,
        },
      );
    }
    return { ...a, ...b };
  }

  /** As in `PartialType`: optional, without the default of its format and without required rules. */
  private _optional(field: TypeRecordField): TypeRecordField {
    const node = parseType(field.type);
    const { options, rules, ...rest } = field;
    const kept = withoutDefault(options);
    const run = rules?.filter((r) => this._kinds?.isRunOnEmpty(r.fqn) !== true);
    return {
      ...rest,
      type: formatType(unionType(...membersOf(withoutUndefined(node)), NOTHING)),
      ...(kept === undefined ? {} : { options: kept }),
      ...(run === undefined ? {} : { rules: run }),
    };
  }

  /** As in `ReplaceFieldsType`: a field inside `from` becomes `to` and keeps only what hides it. */
  private _replaced(
    field: TypeRecordField,
    from: TypeNode | undefined,
    to: TypeNode | undefined,
  ): TypeRecordField {
    const members = membersOf(parseType(field.type));
    const inside = new Set((from === undefined ? [] : membersOf(from)).map((m) => formatType(m)));
    if (to === undefined || !members.every((m) => inside.has(formatType(m)))) {
      return field;
    }
    const isOptional = members.some((m) => m.kind === 'ref' && m.name === 'undefined');
    return {
      type: formatType(isOptional ? unionType(...membersOf(to), NOTHING) : to),
      rules: (field.rules ?? []).filter((r) => this._kinds?.isLogPipe(r.fqn) === true),
      ...(field.serverSet === undefined ? {} : { serverSet: field.serverSet }),
      ...(field.secret === undefined ? {} : { secret: field.secret }),
      ...(field.source === undefined ? {} : { source: field.source }),
    };
  }
}

/** The type operators a parent may be written with. */
const UTILITIES: ReadonlySet<string> = new Set([
  'Readonly',
  'Partial',
  'Required',
  'Pick',
  'Omit',
  'ReplaceFields',
  'MergePatch',
]);

/** The type parameters of a record with the arguments given for them. */
function bindingsOf(record: TypeRecord, args: readonly TypeNode[]): Map<string, TypeNode> {
  const bindings = new Map<string, TypeNode>();
  (record.params ?? []).forEach((param, index) => {
    const arg = args[index];
    if (arg !== undefined) {
      bindings.set(param, arg);
    }
  });
  return bindings;
}

function mapFields(
  fields: RecordFieldMap,
  fn: (field: TypeRecordField) => TypeRecordField,
): RecordFieldMap {
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, fn(field)]));
}

function withType(field: TypeRecordField, node: TypeNode): TypeRecordField {
  return { ...field, type: formatType(node) };
}

function membersOf(node: TypeNode): readonly TypeNode[] {
  return node.kind === 'union' ? node.items : [node];
}

function withoutUndefined(node: TypeNode): TypeNode {
  const kept = membersOf(node).filter((m) => !(m.kind === 'ref' && m.name === 'undefined'));
  return kept.length === 0 ? node : unionType(...kept);
}

/** The options of a format without its `default`, which would fill a field left out. */
function withoutDefault(options: unknown): unknown {
  if (typeof options !== 'object' || options === null || !Object.hasOwn(options, 'default')) {
    return options;
  }
  return Object.fromEntries(Object.entries(options).filter(([name]) => name !== 'default'));
}

/** The names a `Pick` or an `Omit` gives: a string literal or a union of them. */
function keysOf(keys: TypeNode | undefined, node: TypeNode): string[] {
  return (keys === undefined ? [] : membersOf(keys)).map((key) => {
    if (key.kind !== 'literal' || typeof key.value !== 'string') {
      throw withoutFields(node);
    }
    return key.value;
  });
}

function withoutFields(node: TypeNode): DeveloperError {
  const type = formatType(node);
  return new DeveloperError(
    'leyyo.core.types.parent-without-fields',
    `The fields of the parent ${type} of a type record cannot be told`,
    {
      type,
      hint: 'A parent of a recorded type gives its fields: a type with fields, or Omit, Pick, Partial, Required, Readonly or ReplaceFields of one. Taking the type without them would drop the fields of the input.',
      fix: 'Write the fields in the type itself, or extend a type with fields (interface CreateOrder extends Omit<Order, "id"> { ... }), then run leyyo extract again.',
    },
  );
}

/** The fields of type records, with the inherited ones. */
export const recordFields: RecordFields = new RecordFieldsImpl();

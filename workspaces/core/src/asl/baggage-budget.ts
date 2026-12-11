import { catalog } from '../catalog/catalog.ts';
import { config } from '../config/engine.ts';
import { PropagationConfig } from '../config/propagation.config.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { lifecycleExtensions } from '../lifecycle/extensions.ts';
import { fieldsOf, formatPrimitiveOf, isDto, type FieldSpec } from '../pipeline/rules.ts';
import { scopeNodeOf, type RuleScope } from '../pipeline/scope.ts';
import type { AnyClass } from '../registry/registry.ts';
import { toNode } from '../types/cast.ts';
import type { RefNode, TypeNode } from '../types/node.ts';
import { classOfNode, mergedIntersection, resolveType } from '../types/type-registry.ts';
import { aslPropagatedFields, type AslField } from './rules.ts';

/** The worst case of one propagated field in the `baggage` header. */
export interface BaggageFieldSize {
  /** The FQN of the field: the key of its entry. */
  readonly key: string;
  /**
   * The most bytes its entry takes: the key, `=`, the value as percent-encoded JSON and the `,`
   * before the next entry; `undefined` when a part of the value has no bound.
   */
  readonly bytes: number | undefined;
  /** The part without a bound (`$`, `$[]`, `$.street`) and why; only when `bytes` is missing. */
  readonly unbounded?: { readonly path: string; readonly reason: string };
}

/**
 * The size budget of the propagated context fields (common-1790): every field marked `propagate`
 * has a bounded worst case in the header, and their sum over every rule set of the process fits
 * `PROPAGATION_MAX_BYTES`. The start checks it, and again for every unit loaded later.
 */
export interface BaggageBudget {
  /**
   * The worst case of every propagated field of the process, in the order of their rule sets. It
   * is counted in header bytes, not characters: JSON first, then percent-encoding, so a UTF-16
   * unit of a text counts 9 bytes (a 3-byte UTF-8 character; a control character is 8).
   */
  sizes(): readonly BaggageFieldSize[];
  /**
   * Checks the propagated fields against the budget: `PROPAGATION_MAX_BYTES` (4096) by default.
   * @throws {DeveloperError} `leyyo.core.propagation.unbounded` naming every field without a bound,
   * `leyyo.core.propagation.over-budget` naming every field and its bytes when the sum is past the
   * budget.
   */
  check(maxBytes?: number): void;
}

/** The budget when the config is not loaded. */
const DEFAULT_MAX_BYTES = 4096;
/** `%22` twice: the quotes of a JSON text. */
const QUOTES = 6;
/** The most bytes a UTF-16 unit of a text takes, percent-encoded (`%E2%80%A8`). */
const UNIT = 9;
/** `%5B%5D` or `%7B%7D`: the brackets of a JSON array or object. */
const BRACKETS = 6;
/** `%2C` between the items of a JSON array or object. */
const COMMA = 3;
/** `%3A` between a key and its value. */
const COLON = 3;
/** `false`. */
const BOOLEAN = 5;
/** `null`. */
const NULL = 4;
/** `-9007199254740991`, the longest safe integer. */
const INTEGER = 17;
/** `-1.7976931348623157e%2B308`, the longest finite number. */
const NUMBER = 26;
/** `"8f3c...-..."`: 36 characters and the quotes. */
const UUID = 42;

/** The bytes of a value as the header writes it. */
function encodedBytes(value: unknown): number {
  // `undefined` for a value JSON leaves out; in a list it is written as `null`.
  const json = JSON.stringify(value) as string | undefined;
  return encodeURIComponent(json ?? 'null').length;
}

/** The longest date as JSON, percent-encoded (`"%2B275760-09-13T00%3A00%3A00.000Z"`). */
const DATE = Math.max(encodedBytes(new Date(8.64e15)), encodedBytes(new Date(-8.64e15)));

/**
 * The bounds a position of a value has: of the rule of the field (`deep`: at every level outside a
 * DTO), or of the rules of a DTO's field (by scope: the value, its items, keys and values).
 */
interface Bounds {
  readonly maxLength?: number | undefined;
  readonly maxItems?: number | undefined;
  /** The most bytes of a value among a fixed list (`enum` or `const` of its JSON Schema). */
  readonly choiceBytes?: number | undefined;
  readonly items?: Bounds | undefined;
  readonly keys?: Bounds | undefined;
  readonly values?: Bounds | undefined;
  readonly isDeep?: boolean;
}

/** The first part found without a bound, kept while a field is counted. */
interface Walk {
  unbounded: { path: string; reason: string } | undefined;
  /** The DTOs on the way down, so a DTO that holds itself is no endless count. */
  readonly seen: Set<string>;
}

/** The bounds a JSON Schema states; `choice` is the most bytes of one of its fixed values. */
interface SchemaBounds {
  readonly maxLength?: number;
  readonly maxItems?: number;
  readonly choice?: number;
}

const NONE: Bounds = {};
const TEXTS = new Set(['string', 'leyyo.core.PlainText']);

class BaggageBudgetImpl implements BaggageBudget {
  sizes(): readonly BaggageFieldSize[] {
    return aslPropagatedFields().map(({ field }) => this._sizeOf(field));
  }

  check(maxBytes: number = this._budget()): void {
    const sizes = this.sizes();
    const unbounded = sizes.filter((s) => s.bytes === undefined);
    if (unbounded.length > 0) {
      const fields = unbounded.map(
        (s) => `${s.key} at ${s.unbounded?.path ?? '$'}: ${s.unbounded?.reason ?? 'no bound'}`,
      );
      throw new DeveloperError(
        'leyyo.core.propagation.unbounded',
        `Propagated context fields without a bound: ${fields.join('; ')}`,
        {
          fields,
          hint: 'A field marked propagate travels in the baggage header of every outgoing call and event; the header has a limit (8192 bytes in W3C Baggage, often less in proxies), so the worst case of every propagated field must be known at start.',
          fix: "Bound each one in its rule: maxLength for its texts, maxItems for its lists and maps (defineAslRules(fqn, { tenant: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 36 } })); a nested DTO bounds its fields with their own rules (PlainText<{ max: 64 }>, @MaxLength, @MaxItems). Or stop propagating the field.",
        },
      );
    }
    const total = sizes.reduce((sum, s) => sum + (s.bytes ?? 0), 0);
    if (total > maxBytes) {
      const fields = sizes.map((s) => `${s.key}: ${String(s.bytes ?? 0)}`);
      throw new DeveloperError(
        'leyyo.core.propagation.over-budget',
        `The propagated context fields take up to ${String(total)} bytes of the baggage header, past the budget of ${String(maxBytes)}: ${fields.join(', ')}`,
        {
          fields,
          total,
          budget: maxBytes,
          hint: 'The worst case is counted in header bytes: JSON, then percent-encoding, so a character of a text counts 9 bytes, plus each key, = and ,. The header also carries the entries of OpenTelemetry and of the services before this one.',
          fix: 'Lower maxLength or maxItems of the largest fields, stop propagating fields the next services do not read, or raise PROPAGATION_MAX_BYTES (at most 8192).',
        },
      );
    }
  }

  /** `PROPAGATION_MAX_BYTES`, or its default before the config is loaded. */
  private _budget(): number {
    return config.isLoaded ? config.get(PropagationConfig).maxBytes : DEFAULT_MAX_BYTES;
  }

  private _sizeOf(field: AslField): BaggageFieldSize {
    const key = field.token.fqn;
    const walk: Walk = { unbounded: undefined, seen: new Set() };
    let node: TypeNode | undefined;
    try {
      node = toNode(field.rule.type);
    } catch {
      walk.unbounded = { path: '$', reason: 'its type cannot be read' };
    }
    const bounds: Bounds = {
      maxLength: field.rule.maxLength,
      maxItems: field.rule.maxItems,
      isDeep: true,
    };
    const value = node === undefined ? undefined : this._size(node, bounds, '$', walk);
    if (value === undefined || walk.unbounded !== undefined) {
      return {
        key,
        bytes: undefined,
        unbounded: walk.unbounded ?? { path: '$', reason: 'no bound' },
      };
    }
    // The key, `=`, the value and the `,` before the next entry.
    return { key, bytes: key.length + 1 + value + 1 };
  }

  private _fail(walk: Walk, path: string, reason: string): undefined {
    walk.unbounded ??= { path, reason };
    return undefined;
  }

  private _child(bounds: Bounds, part: 'items' | 'keys' | 'values'): Bounds {
    return bounds[part] ?? (bounds.isDeep === true ? bounds : NONE);
  }

  /** The most bytes a value of `node` takes as percent-encoded JSON; `undefined`: no bound. */
  private _size(node: TypeNode, bounds: Bounds, path: string, walk: Walk): number | undefined {
    if (bounds.choiceBytes !== undefined) {
      return bounds.choiceBytes;
    }
    switch (node.kind) {
      case 'literal':
        return encodedBytes(node.value);
      case 'union':
        return this._max(
          node.items.map((item) => this._size(item, bounds, path, walk)),
          walk,
          path,
        );
      case 'intersection': {
        const merged = mergedIntersection(node);
        if (merged === undefined) {
          this._fail(walk, path, 'an intersection of no known shape');
          return undefined;
        }
        return this._size(merged, bounds, path, walk);
      }
      case 'tuple': {
        const items = node.items.map((item, index) =>
          this._size(item, this._child(bounds, 'items'), `${path}[${String(index)}]`, walk),
        );
        if (items.some((i) => i === undefined)) {
          return undefined;
        }
        const sum = items.reduce<number>((total, i) => total + (i ?? 0), 0);
        return BRACKETS + sum + COMMA * Math.max(items.length - 1, 0);
      }
      case 'array':
        return this._list(node.item, bounds, path, walk);
      case 'ref':
        return this._ref(node, bounds, path, walk);
    }
  }

  private _max(
    sizes: readonly (number | undefined)[],
    walk: Walk,
    path: string,
  ): number | undefined {
    if (sizes.some((s) => s === undefined)) {
      if (walk.unbounded === undefined) {
        this._fail(walk, path, 'no bound');
      }
      return;
    }
    return Math.max(0, ...sizes.map((s) => s ?? 0));
  }

  private _ref(node: RefNode, bounds: Bounds, path: string, walk: Walk): number | undefined {
    switch (node.name) {
      case 'undefined':
      case 'null':
        return NULL;
      case 'boolean':
        return BOOLEAN;
      case 'leyyo.core.Integer':
        return INTEGER;
      case 'number':
        return NUMBER;
      case 'date':
        return DATE;
      case 'bigint': {
        this._fail(walk, path, 'a bigint, which JSON cannot write');
        return undefined;
      }
      case 'Array':
      case 'List':
      case 'Set':
        return this._list(node.args[0], bounds, path, walk);
      case 'Map':
      case 'Record':
        return this._keyed(node.args[0], node.args[1], bounds, path, walk);
      case 'unknown':
      case 'any':
      case 'object':
      case 'symbol': {
        this._fail(walk, path, `${node.name}, whose size is not known`);
        return undefined;
      }
    }
    if (TEXTS.has(node.name)) {
      return this._text(bounds.maxLength, path, walk);
    }
    const cls = this._dtoOf(node);
    if (cls !== undefined) {
      return this._dto(node.name, cls, path, walk);
    }
    return this._named(node, bounds, path, walk);
  }

  /** A text of `maxLength` UTF-16 units at most. */
  private _text(maxLength: number | undefined, path: string, walk: Walk): number | undefined {
    if (maxLength === undefined) {
      this._fail(walk, path, 'a text without maxLength');
      return undefined;
    }
    return QUOTES + UNIT * maxLength;
  }

  private _list(
    item: TypeNode | undefined,
    bounds: Bounds,
    path: string,
    walk: Walk,
  ): number | undefined {
    const count = bounds.maxItems;
    if (count === undefined) {
      this._fail(walk, path, 'a list without maxItems');
      return undefined;
    }
    if (count === 0) {
      return BRACKETS;
    }
    if (item === undefined) {
      this._fail(walk, `${path}[]`, 'items of no type');
      return undefined;
    }
    const each = this._size(item, this._child(bounds, 'items'), `${path}[]`, walk);
    return each === undefined ? undefined : BRACKETS + count * each + COMMA * (count - 1);
  }

  private _keyed(
    key: TypeNode | undefined,
    value: TypeNode | undefined,
    bounds: Bounds,
    path: string,
    walk: Walk,
  ): number | undefined {
    const count = bounds.maxItems;
    if (count === undefined) {
      this._fail(walk, path, 'a map without maxItems');
      return undefined;
    }
    if (count === 0) {
      return BRACKETS;
    }
    if (key === undefined || value === undefined) {
      this._fail(walk, path, 'a map of no key or value type');
      return undefined;
    }
    const keyBounds = this._child(bounds, 'keys');
    const keySize = this._size(key, keyBounds, `${path}{key}`, walk);
    const valueSize = this._size(value, this._child(bounds, 'values'), `${path}{}`, walk);
    if (keySize === undefined || valueSize === undefined) {
      return undefined;
    }
    // A key that is no text is written as one: in quotes.
    const isText = key.kind === 'ref' && this._isText(key.name);
    const keyBytes = isText || keyBounds.choiceBytes !== undefined ? keySize : keySize + QUOTES;
    return BRACKETS + count * (keyBytes + COLON + valueSize) + COMMA * (count - 1);
  }

  private _isText(name: string): boolean {
    return TEXTS.has(name) || this._primitiveOf(name) === 'string';
  }

  private _primitiveOf(name: string): string | undefined {
    try {
      return formatPrimitiveOf(name);
    } catch {
      return undefined;
    }
  }

  /** The DTO class a node names (a class with fields, or a shape), if any. */
  private _dtoOf(node: RefNode): AnyClass | undefined {
    try {
      // A class with fields, or the class made for a shape.
      const cls = classOfNode(node);
      return cls !== undefined && isDto(cls) ? cls : undefined;
    } catch {
      return undefined;
    }
  }

  /** A DTO: its fields, each bounded by its own rules; the rule of the context field stops here. */
  private _dto(name: string, cls: AnyClass, path: string, walk: Walk): number | undefined {
    if (walk.seen.has(name)) {
      this._fail(walk, path, `${name}, which holds itself`);
      return undefined;
    }
    walk.seen.add(name);
    try {
      const fields = fieldsOf(cls);
      let total = BRACKETS;
      for (const [index, field] of fields.entries()) {
        const size = this._size(
          field.node,
          this._boundsOf(cls, field),
          `${path}.${field.name}`,
          walk,
        );
        if (size === undefined) {
          return undefined;
        }
        total += (index === 0 ? 0 : COMMA) + encodedBytes(field.name) + COLON + size;
      }
      return total;
    } finally {
      walk.seen.delete(name);
    }
  }

  /** The bounds of a DTO's field, from the JSON Schema of its rules, by scope. */
  private _boundsOf(cls: AnyClass, field: FieldSpec): Bounds {
    const byScope = new Map<RuleScope, SchemaBounds>();
    for (const validator of field.validators) {
      const property = validator.spec.properties?.['json-schema'];
      if (property === undefined) {
        continue;
      }
      let schema: Readonly<Record<string, unknown>> | undefined;
      try {
        schema = property(validator.options, {
          direction: 'output',
          owner: cls,
          field: field.name,
          scope: validator.scope,
          node: scopeNodeOf(field.node, validator.scope) ?? field.node,
        });
      } catch {
        continue;
      }
      if (schema === undefined) {
        continue;
      }
      const found = byScope.get(validator.scope) ?? {};
      const read = this._fromSchema(schema);
      byScope.set(validator.scope, {
        ...this._lower('maxLength', found.maxLength, read.maxLength),
        ...this._lower('maxItems', found.maxItems, read.maxItems),
        ...this._lower('choice', found.choice, read.choice),
      });
    }
    const of = (scope: RuleScope): Bounds | undefined => {
      const found = byScope.get(scope);
      return found === undefined
        ? undefined
        : { maxLength: found.maxLength, maxItems: found.maxItems, choiceBytes: found.choice };
    };
    return {
      ...of('self'),
      items: of('items'),
      keys: of('keys'),
      values: of('values'),
    };
  }

  /** `{ [name]: the lower of the two }`, or nothing when neither is set. */
  private _lower<K extends string>(
    name: K,
    a: number | undefined,
    b: number | undefined,
  ): Partial<Record<K, number>> {
    const lower = a === undefined ? b : b === undefined ? a : Math.min(a, b);
    return lower === undefined ? {} : ({ [name]: lower } as Partial<Record<K, number>>);
  }

  /** The bounds a JSON Schema states: `maxLength`, `maxItems` / `maxProperties`, `enum`, `const`. */
  private _fromSchema(schema: Readonly<Record<string, unknown>>): SchemaBounds {
    const count = (key: string): number | undefined => {
      const value = schema[key];
      return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
        ? value
        : undefined;
    };
    const items = this._lowerOf(count('maxItems'), count('maxProperties'));
    const length = count('maxLength');
    const values = schema['enum'];
    const choice = Array.isArray(values)
      ? Math.max(0, ...(values as unknown[]).map((v) => encodedBytes(v)))
      : 'const' in schema
        ? encodedBytes(schema['const'])
        : schema['format'] === 'uuid'
          ? UUID
          : schema['format'] === 'date-time' || schema['format'] === 'date'
            ? DATE
            : undefined;
    return {
      ...(length === undefined ? {} : { maxLength: length }),
      ...(items === undefined ? {} : { maxItems: items }),
      ...(choice === undefined ? {} : { choice }),
    };
  }

  private _lowerOf(a: number | undefined, b: number | undefined): number | undefined {
    return a === undefined ? b : b === undefined ? a : Math.min(a, b);
  }

  /** Any other named type: an enum, a literal, a format; bounded by its JSON Schema or primitive. */
  private _named(node: RefNode, bounds: Bounds, path: string, walk: Walk): number | undefined {
    let schema: Readonly<Record<string, unknown>> | undefined;
    try {
      schema = resolveType(node.name).properties?.['json-schema']?.(node.args, {
        direction: 'output',
      });
    } catch {
      this._fail(walk, path, `${node.name}, a type that is not known`);
      return undefined;
    }
    const read = schema === undefined ? {} : this._fromSchema(schema);
    if (read.choice !== undefined) {
      return read.choice;
    }
    const primitive = this._primitiveOf(node.name);
    switch (primitive) {
      case 'boolean':
        return BOOLEAN;
      case 'number':
        return schema?.['type'] === 'integer' ? INTEGER : NUMBER;
      case 'date':
        return DATE;
      case 'bigint': {
        this._fail(walk, path, 'a bigint, which JSON cannot write');
        return undefined;
      }
      case undefined:
      default:
        break;
    }
    if (primitive === 'string' || schema?.['type'] === 'string') {
      return this._text(this._lowerOf(bounds.maxLength, read.maxLength), path, walk);
    }
    this._fail(walk, path, `${node.name}, whose size is not known`);
    return undefined;
  }
}

/** The size budget of the propagated context fields of the process. */
export const baggageBudget: BaggageBudget = new BaggageBudgetImpl();

// At start, and for every unit loaded later: its modules may define rule sets of their own.
lifecycleExtensions.add({
  name: 'leyyo.core.PropagationBudget',
  attach: () => {
    baggageBudget.check();
    return catalog.onLoaded(() => {
      baggageBudget.check();
    });
  },
});

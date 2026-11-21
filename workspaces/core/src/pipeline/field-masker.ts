import { List } from '../types/list.ts';
import type { TypeNode } from '../types/node.ts';
import { resolveType } from '../types/type-registry.ts';
import { piiMasker } from './pii-masker.ts';
import type { FieldSpec } from './rules.ts';
import type { RuleScope } from './scope.ts';

/**
 * How the value of a DTO field is masked as personal data: by the `mask` of a validator on the
 * field (`@IsCardNumber()`) or of its type (`leyyo.rule.IsIban`), walking collections, records
 * and unions. `@Pii` masks by it, and a field whose validator or type has a mask is masked by it
 * in logs on its own, without `@Pii`.
 * @see GDPR
 */
export class FieldMasker {
  /** Applies `fn` to every item of a collection, keeping its kind; other values directly. */
  each(value: unknown, fn: (item: unknown) => unknown): unknown {
    if (value instanceof List) {
      return List.from(value.map(fn));
    }
    if (Array.isArray(value)) {
      return value.map(fn);
    }
    if (value instanceof Set) {
      return new Set([...value].map(fn));
    }
    if (value instanceof Map) {
      return new Map([...value].map(([key, item]) => [key, fn(item)]));
    }
    return fn(value);
  }

  /** Every item, or the value, as `***`. */
  full(value: unknown): unknown {
    return this.each(value, () => piiMasker.full());
  }

  /** Every item, or the value, with only its last four characters. */
  partial(value: unknown): unknown {
    return this.each(value, (item) => piiMasker.last(item));
  }

  /**
   * The mask of a validator on the field for a value of this scope (`@Email()` on a text field):
   * one of the same scope, or of the items of the value as a whole; `undefined` without one.
   */
  byRule(value: unknown, field: FieldSpec | undefined, scope: RuleScope): unknown {
    for (const validator of field?.validators ?? []) {
      const mask = validator.spec.mask;
      if (mask === undefined) {
        continue;
      }
      if (validator.scope === scope) {
        return mask(value);
      }
      if (scope === 'self' && validator.scope === 'items') {
        return this.each(value, mask);
      }
    }
    return undefined;
  }

  /** Masks a value by the `mask` of its declared type, walking collections and unions; else `***`. */
  byType(value: unknown, node: TypeNode): unknown {
    switch (node.kind) {
      case 'ref': {
        const def = resolveType(node.name);
        if (def.mask !== undefined) {
          return def.mask(value);
        }
        const itemNode = this._itemNode(node);
        if (itemNode !== undefined && typeof value === 'object' && value !== null) {
          if (node.name === 'Record') {
            return Object.fromEntries(
              Object.entries(value).map(([key, item]) => [key, this.byType(item, itemNode)]),
            );
          }
          return this.each(value, (item) => this.byType(item, itemNode));
        }
        return this.full(value);
      }
      case 'array':
        return this.each(value, (item) => this.byType(item, node.item));
      case 'union': {
        const member = this._member(node.items);
        return member === undefined ? this.full(value) : this.byType(value, member);
      }
      case 'literal':
      case 'tuple':
      case 'intersection':
        return this.full(value);
    }
  }

  /**
   * The mask a field has on its own, without `@Pii`: of a validator on it, else of its type (or of
   * its items' type); `undefined` when neither has one, or the value is empty.
   */
  own(value: unknown, field: FieldSpec): unknown {
    if (value === undefined || value === null) {
      return undefined;
    }
    const byRule = this.byRule(value, field, 'self');
    if (byRule !== undefined) {
      return byRule;
    }
    return this._hasTypeMask(field.node) ? this.byType(value, field.node) : undefined;
  }

  /** Whether a type, or the type of its items or of its non-empty member, has a mask. */
  private _hasTypeMask(node: TypeNode): boolean {
    switch (node.kind) {
      case 'ref': {
        let def;
        try {
          def = resolveType(node.name);
        } catch {
          return false;
        }
        if (def.mask !== undefined) {
          return true;
        }
        const itemNode = this._itemNode(node);
        return itemNode !== undefined && this._hasTypeMask(itemNode);
      }
      case 'array':
        return this._hasTypeMask(node.item);
      case 'union': {
        const member = this._member(node.items);
        return member !== undefined && this._hasTypeMask(member);
      }
      case 'literal':
      case 'tuple':
      case 'intersection':
        return false;
    }
  }

  /** The item type of a collection or the value type of a map or a record. */
  private _itemNode(node: TypeNode & { kind: 'ref' }): TypeNode | undefined {
    if (['Array', 'List', 'Set'].includes(node.name)) {
      return node.args[0];
    }
    return ['Map', 'Record'].includes(node.name) ? node.args[1] : undefined;
  }

  /** `Email | undefined`: the member that is not empty decides. */
  private _member(items: readonly TypeNode[]): TypeNode | undefined {
    return items.find(
      (item) =>
        !(item.kind === 'literal' && item.value === null) &&
        !(item.kind === 'ref' && ['undefined', 'null'].includes(item.name)),
    );
  }
}

/** How DTO fields are masked as personal data. */
export const fieldMasker: FieldMasker = new FieldMasker();

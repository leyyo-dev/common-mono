import type { Token } from '../di/token.ts';
import { callScope } from '../handler/scope.ts';
import type { TypeInput } from '../types/cast.ts';
import { aslAttributeFields } from './rules.ts';

/** A value of an attribute: scalars and lists of text. */
export type CallAttributeValue = string | number | boolean | readonly string[];

/** A context field that names an attribute, for the mapping of a log index. */
export interface CallAttributeField {
  /** The attribute, e.g. `http.route`. */
  readonly attribute: string;
  /** The type of the field's values. */
  readonly type: TypeInput;
}

/**
 * The call fields under their OpenTelemetry names, the one place both the logs and the traces
 * take them from: a field whose rule names an `attribute` (`route: { type: 'leyyo.core.PlainText', attribute:
 * 'http.route' }`) is written under that name to every log line and to the span of the call,
 * never under another; personal data never is.
 * @see OpenTelemetry Semantic Conventions
 */
export interface CallAttributes {
  /** The attributes of the active context; empty outside one. */
  read(): Readonly<Record<string, CallAttributeValue>>;
  /** Every field that names an attribute, e.g. for the mapping of a log index. */
  fields(): readonly CallAttributeField[];
  /** The attribute of the field of `key`, if it names one. */
  attributeOf(key: Token<unknown>): string | undefined;
  /**
   * Takes the entries named like an attribute out of the fields of a log line: a line written
   * outside the context of its call (the access log) says `'http.response.status_code': 201`
   * itself, and it is written like the attributes of the context (log-109).
   * @internal
   */
  take(fields: Readonly<Record<string, unknown>>): {
    readonly fields: Readonly<Record<string, unknown>>;
    readonly attributes: Readonly<Record<string, CallAttributeValue>> | undefined;
  };
}

class CallAttributesImpl implements CallAttributes {
  read(): Readonly<Record<string, CallAttributeValue>> {
    const scope = callScope();
    const out: Record<string, CallAttributeValue> = {};
    if (scope?.isActive !== true) {
      return out;
    }
    for (const field of aslAttributeFields()) {
      const kinds = field.rule.attributeKinds;
      if (kinds !== undefined && !kinds.includes(scope.kind ?? '')) {
        continue;
      }
      const value = this._valueOf(scope.find(field.token));
      if (value !== undefined && field.rule.attribute !== undefined) {
        out[field.rule.attribute] = value;
      }
    }
    return out;
  }

  fields(): readonly CallAttributeField[] {
    return aslAttributeFields().flatMap((f) =>
      f.rule.attribute === undefined ? [] : [{ attribute: f.rule.attribute, type: f.rule.type }],
    );
  }

  attributeOf(key: Token<unknown>): string | undefined {
    return aslAttributeFields().find((f) => f.token === key)?.rule.attribute;
  }

  take(fields: Readonly<Record<string, unknown>>): {
    readonly fields: Readonly<Record<string, unknown>>;
    readonly attributes: Readonly<Record<string, CallAttributeValue>> | undefined;
  } {
    // Every attribute has a dot in its name; the fields of most lines have none.
    const names = Object.keys(fields).filter(
      (key) => key.includes('.') && aslAttributeFields().some((f) => f.rule.attribute === key),
    );
    const attributes: Record<string, CallAttributeValue> = {};
    for (const name of names) {
      const value = this._valueOf(fields[name]);
      if (value !== undefined) {
        attributes[name] = value;
      }
    }
    if (Object.keys(attributes).length === 0) {
      return { fields, attributes: undefined };
    }
    return {
      fields: Object.fromEntries(
        Object.entries(fields).filter(([key]) => !Object.hasOwn(attributes, key)),
      ),
      attributes,
    };
  }

  /** A context value as an attribute; anything else is left out. */
  private _valueOf(value: unknown): CallAttributeValue | undefined {
    if (typeof value === 'string' || typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (Array.isArray(value) && value.every((i) => typeof i === 'string')) {
      return value;
    }
    return undefined;
  }
}

/**
 * The call fields under their OpenTelemetry names: `callAttributes.read()`.
 * @see OpenTelemetry Semantic Conventions
 */
export const callAttributes: CallAttributes = new CallAttributesImpl();

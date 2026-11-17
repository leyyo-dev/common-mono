import { defineType, resolveType } from '../types/type-registry.ts';
import { definePipe, defineValidator } from './rules.ts';

/** Options of `@Url`. */
export interface UrlOptions {
  /** Allowed protocols without the colon, e.g. `['https']`; any by default. */
  readonly protocols?: readonly string[];
}

/** An integer between 1 and 65535. */
export const Port = defineValidator({
  fqn: 'leyyo.core.Port',
  primitive: 'number',
  message: 'Must be a port number (1-65535)',
  check: (value) =>
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 65535
      ? undefined
      : {},
  properties: { 'json-schema': () => ({ minimum: 1, maximum: 65535 }) },
});

/** An absolute URL, optionally with one of the given protocols. */
export const Url = defineValidator<UrlOptions | undefined>({
  fqn: 'leyyo.core.Url',
  message: 'Must be a URL',
  check: (value, options) => {
    if (typeof value !== 'string' || !URL.canParse(value)) {
      return {};
    }
    const protocol = new URL(value).protocol.slice(0, -1);
    const allowed = options?.protocols;
    return allowed === undefined || allowed.includes(protocol) ? undefined : { allowed };
  },
  properties: {
    'json-schema': (options) => {
      const allowed = options?.protocols;
      if (allowed === undefined || allowed.length === 0) {
        return { format: 'uri' };
      }
      // Only syntax characters are escaped, so the pattern is valid with the `u` flag too.
      const names = allowed.map((p) => p.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'));
      return { format: 'uri', pattern: `^(${names.join('|')}):` };
    },
  },
});

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/**
 * An email address in its canonical form: no surrounding spaces, the domain in lower case. The
 * local part keeps its case, which RFC 5321 lets a server tell apart.
 * @see RFC 5321
 */
export const ToEmail = definePipe({
  fqn: 'leyyo.core.ToEmail',
  mode: 'beforeValidate',
  transform: (value) => {
    if (typeof value !== 'string') {
      return value;
    }
    const text = value.trim();
    const at = text.lastIndexOf('@');
    return at === -1 ? text : text.slice(0, at + 1) + text.slice(at + 1).toLowerCase();
  },
});

/**
 * An email address (a plain form check; it does not prove the address exists). Its canonical
 * form comes from `ToEmail`.
 */
export const Email = defineValidator({
  fqn: 'leyyo.core.Email',
  canonical: 'leyyo.core.ToEmail',
  message: 'Must be an email address',
  check: (value) => (typeof value === 'string' && EMAIL.test(value) ? undefined : {}),
  properties: { 'json-schema': () => ({ format: 'email' }) },
});

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i;

function isIpv6(value: string): boolean {
  if (!value.includes(':')) {
    return false;
  }
  try {
    return new URL(`http://[${value}]`).hostname !== '';
  } catch {
    return false;
  }
}

/**
 * A host: an IPv4 address, an IPv6 address without brackets, or a host name (RFC 1123). A name
 * whose last label is all digits is refused, so a broken IPv4 address such as `256.1.1.1` does
 * not pass as a name. Its JSON Schema is any of the `hostname` (RFC 1123), `ipv4` and `ipv6`
 * formats.
 * @see RFC 1123
 */
export const Host = defineValidator({
  fqn: 'leyyo.core.Host',
  message: 'Must be a host name or an IP address',
  check: (value) => {
    if (typeof value !== 'string' || value === '' || value.length > 253) {
      return {};
    }
    if (IPV4.test(value) || isIpv6(value)) {
      return undefined;
    }
    const labels = value.split('.');
    const last = labels.at(-1) ?? '';
    return labels.every((l) => LABEL.test(l)) && !/^\d+$/.test(last) ? undefined : {};
  },
  properties: {
    'json-schema': () => ({
      anyOf: [{ format: 'hostname' }, { format: 'ipv4' }, { format: 'ipv6' }],
    }),
  },
});

/** Options of `PlainText`: its length and whether it is one line. */
export interface PlainTextOptions {
  /** At least this many characters. */
  readonly min?: number;
  /** At most this many characters. */
  readonly max?: number;
  /** Whether a line break is refused; `false` by default. */
  readonly singleLine?: boolean;
  /** Filled in when the value is missing (the format's default, read by the pipeline). */
  readonly default?: string;
}

/** Options of `Integer`: its range. */
export interface IntegerOptions {
  /** The smallest value allowed. */
  readonly min?: number;
  /** The largest value allowed. */
  readonly max?: number;
  /** Filled in when the value is missing (the format's default, read by the pipeline). */
  readonly default?: number;
}

// The formats `leyyo.core.PlainText` and `leyyo.core.Integer` of `@leyyo/rule-types`: as types they
// cast as the built-ins `text` and `integer` do (trimmed, not empty; a safe integer), as validators
// they check their options. The built-ins go once every repository writes the formats
// (leyyo/common-mono [105]).
for (const [name, builtin] of [
  ['leyyo.core.PlainText', 'text'],
  ['leyyo.core.Integer', 'integer'],
] as const) {
  const base = resolveType(builtin);
  defineType({
    name,
    apply: (value, args, ctx) => base.apply(value, args, ctx),
    ...(base.properties === undefined ? {} : { properties: base.properties }),
  });
}

/**
 * A text with no surrounding spaces and at least one character, of the given length and one line
 * when asked: `PlainText<{ max: 200 }>` of `@leyyo/rule-types`.
 */
export const PlainText = defineValidator<PlainTextOptions | undefined>({
  fqn: 'leyyo.core.PlainText',
  message: 'Must be a text of {{min}} to {{max}} characters on {{lines}}',
  properties: {
    'json-schema': (options) => ({
      ...(options?.min === undefined ? {} : { minLength: options.min }),
      ...(options?.max === undefined ? {} : { maxLength: options.max }),
      ...(options?.singleLine === true ? { pattern: '^[^\\r\\n]*$' } : {}),
    }),
  },
  check: (value, options) => {
    if (typeof value !== 'string') {
      return undefined;
    }
    const isShort = options?.min !== undefined && value.length < options.min;
    const isLong = options?.max !== undefined && value.length > options.max;
    const hasBreak = options?.singleLine === true && /[\r\n]/.test(value);
    return isShort || isLong || hasBreak
      ? {
          min: options?.min ?? 1,
          max: options?.max ?? 'any',
          lines: options?.singleLine === true ? 'one line' : 'any lines',
        }
      : undefined;
  },
});

/**
 * A safe integer (`Number.isSafeInteger`, up to ±2⁵³ − 1) in the given range:
 * `Integer<{ min: 18 }>` of `@leyyo/rule-types`. Larger values are `bigint`.
 */
export const Integer = defineValidator<IntegerOptions | undefined>({
  fqn: 'leyyo.core.Integer',
  primitive: 'number',
  message: 'Must be an integer from {{min}} to {{max}}',
  properties: {
    'json-schema': (options) => ({
      type: 'integer',
      ...(options?.min === undefined ? {} : { minimum: options.min }),
      ...(options?.max === undefined ? {} : { maximum: options.max }),
    }),
  },
  check: (value, options) => {
    if (typeof value !== 'number') {
      return undefined;
    }
    const isLow = options?.min !== undefined && value < options.min;
    const isHigh = options?.max !== undefined && value > options.max;
    return isLow || isHigh ? { min: options?.min ?? 'any', max: options?.max ?? 'any' } : undefined;
  },
});

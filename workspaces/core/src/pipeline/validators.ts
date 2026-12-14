import { DeveloperError } from '../errors/base.error.ts';
import { piiMasker } from './pii-masker.ts';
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
  properties: { 'json-schema': () => ({ type: 'integer', minimum: 1, maximum: 65535 }) },
});

/** An absolute URL, optionally with one of the given protocols. */
export const Url = defineValidator<UrlOptions | undefined>({
  fqn: 'leyyo.core.Url',
  primitive: 'string',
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
 * form comes from `ToEmail`. In GraphQL it is the scalar `Email`, specified by the mailbox of
 * RFC 5321.
 * @see RFC 5321 4.1.2
 * @see GraphQL (October 2021) 3.13.4
 */
export const Email = defineValidator({
  fqn: 'leyyo.core.Email',
  primitive: 'string',
  scalar: {
    name: 'Email',
    specifiedBy: 'https://www.rfc-editor.org/rfc/rfc5321#section-4.1.2',
    description: 'An email address: a local part, @ and a domain in lower case',
  },
  canonical: 'leyyo.core.ToEmail',
  mask: (value) => piiMasker.email(value),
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
  primitive: 'string',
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

// The formats `leyyo.core.PlainText` and `leyyo.core.Integer` of `@leyyo/rule-types` are built-in
// types (a trimmed text that is not empty, a safe integer); as validators they check their options.

/**
 * A text with no surrounding spaces and at least one character, of the given length and one line
 * when asked: `PlainText<{ max: 200 }>` of `@leyyo/rule-types`. An empty text is refused on purpose
 * (`leyyo.rule.NotEmpty`); a field that may be empty says so: `PlainText | ''`
 * (`'leyyo.core.PlainText | \'\''` as an expression) takes `''` and trims the rest, or
 * `PlainText | undefined` leaves the field out.
 */
export const PlainText = defineValidator<PlainTextOptions | undefined>({
  fqn: 'leyyo.core.PlainText',
  primitive: 'string',
  // The cast trims and refuses an empty text; the options are the limits of the rule-mono rules.
  covers: {
    rules: ['leyyo.rule.Trim', 'leyyo.rule.NotEmpty'],
    options: {
      min: 'leyyo.rule.MinLength',
      max: 'leyyo.rule.MaxLength',
      singleLine: 'leyyo.rule.SingleLine',
    },
  },
  message: 'Must be a text of {{min}} to {{max}} characters',
  variants: {
    'at-least': 'Must be a text of at least {{min}} characters',
    'one-line': 'Must be one line of {{min}} to {{max}} characters',
    'one-line-at-least': 'Must be one line of at least {{min}} characters',
  },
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
    const { min, max, singleLine } = options ?? {};
    const isShort = min !== undefined && value.length < min;
    const isLong = max !== undefined && value.length > max;
    const hasBreak = singleLine === true && /[\r\n]/.test(value);
    if (!isShort && !isLong && !hasBreak) {
      return undefined;
    }
    // Without a maximum the range reads "at least"; without a minimum it starts at 1. Only a
    // single-line text says so; any lines is no rule worth a word (common-1337).
    const line = singleLine === true ? 'one-line' : undefined;
    if (max === undefined) {
      return { min: min ?? 1, $variant: line === undefined ? 'at-least' : `${line}-at-least` };
    }
    return { min: min ?? 1, max, ...(line === undefined ? {} : { $variant: line }) };
  },
});

/**
 * A safe integer (`Number.isSafeInteger`, up to ±2⁵³ − 1) in the given range:
 * `Integer<{ min: 18 }>` of `@leyyo/rule-types`. Larger values are `bigint`.
 */
export const Integer = defineValidator<IntegerOptions | undefined>({
  fqn: 'leyyo.core.Integer',
  covers: { options: { min: 'leyyo.rule.Min', max: 'leyyo.rule.Max' } },
  primitive: 'number',
  message: 'Must be an integer from {{min}} to {{max}}',
  variants: {
    'at-least': 'Must be an integer of at least {{min}}',
    'at-most': 'Must be an integer of at most {{max}}',
  },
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
    const { min, max } = options ?? {};
    const isLow = min !== undefined && value < min;
    const isHigh = max !== undefined && value > max;
    if (!isLow && !isHigh) {
      return undefined;
    }
    if (max === undefined) {
      return { min, $variant: 'at-least' };
    }
    return min === undefined ? { max, $variant: 'at-most' } : { min, max };
  },
});

/**
 * The states of a field and the states each one may move to, as data only (no conditions, no
 * functions), so a front end builds the same machine from the descriptor: `{ draft: ['submitted'],
 * submitted: ['approved', 'rejected'], approved: [], rejected: ['draft'] }`. Every state is a key;
 * a final state has no targets.
 */
export type TransitionMap = Readonly<Record<string, readonly string[]>>;

/**
 * A field that moves only along the given transitions (doc-203). The value must be one of the
 * states; whoever changes a stored value (leyyo/entity-mono's update) refuses a move the map does
 * not have, from the stored state to the new one. Written as `x-leyyo.transitions` in the schema,
 * so the UI descriptor carries it.
 */
export const Transitions = defineValidator<TransitionMap>({
  fqn: 'leyyo.core.Transitions',
  primitive: 'string',
  message: 'Must be one of the states {{states}}',
  validate: (map) => {
    // A JavaScript caller may pass anything.
    const given: unknown = map;
    const states =
      typeof given === 'object' && given !== null && !Array.isArray(given)
        ? Object.keys(given)
        : [];
    const wrong =
      states.length === 0
        ? ['(no states)']
        : states.flatMap((state) => {
            const targets: unknown = map[state];
            if (!Array.isArray(targets)) {
              return [state];
            }
            return (targets as unknown[])
              .filter((t) => typeof t !== 'string' || !states.includes(t))
              .map((t) => `${state} -> ${String(t)}`);
          });
    if (wrong.length > 0) {
      throw new DeveloperError(
        'leyyo.core.transitions.invalid',
        `The transitions name states that are not keys of the map: ${wrong.join(', ')}`,
        {
          wrong,
          hint: 'Every state is a key of the map, with the list of the states it may move to; a final state has an empty list.',
          fix: "Write each state as a key: @Transitions({ draft: ['submitted'], submitted: ['approved'], approved: [] }).",
        },
      );
    }
  },
  check: (value, map) =>
    typeof value !== 'string' || Object.hasOwn(map, value)
      ? undefined
      : { states: Object.keys(map).join(', ') },
  properties: {
    'json-schema': (map) => ({ 'x-leyyo': { transitions: map } }),
  },
});

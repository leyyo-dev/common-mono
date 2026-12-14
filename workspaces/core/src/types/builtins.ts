import { List } from './list.ts';
import type { TypeNode } from './node.ts';
import { defineBuiltinType } from './type-registry.ts';
import { FAILED, type TypeDef, type WalkContext } from './walk.ts';
import { isPlainObject } from '../constants.ts';

/** Strings cast to `true` (trimmed, case-insensitive). */
export const TRUE_WORDS: readonly string[] = Object.freeze(['1', 'true', 't', 'yes', 'y', 'on']);
/** Strings cast to `false` (trimmed, case-insensitive). */
export const FALSE_WORDS: readonly string[] = Object.freeze([
  '0',
  '-1',
  'false',
  'f',
  'no',
  'n',
  'off',
]);

/**
 * Reads a boolean the way cast does: `true`/`false`; the numbers 1, 0 and -1 (also as bigint); the
 * strings in `TRUE_WORDS`/`FALSE_WORDS`, trimmed and case-insensitive (`'TRUE'`, `' yes '`,
 * `'Off'`). Anything else, including `''`, `'2'` and `'null'`, gives `undefined`, never a guess.
 */
export function parseBoolean(value: unknown): boolean | undefined {
  switch (typeof value) {
    case 'boolean':
      return value;
    case 'number':
    case 'bigint':
      return value === 1 || value === 1n
        ? true
        : value === 0 || value === 0n || value === -1 || value === -1n
          ? false
          : undefined;
    case 'string': {
      const word = value.trim().toLowerCase();
      return TRUE_WORDS.includes(word) ? true : FALSE_WORDS.includes(word) ? false : undefined;
    }
    case 'function':
    case 'object':
    case 'symbol':
    case 'undefined':
      return undefined;
  }
}

/** Reads a finite number from a number, numeric string, bigint or boolean; `undefined` otherwise. */
export function parseNumber(value: unknown): number | undefined {
  switch (typeof value) {
    case 'number':
      return Number.isFinite(value) ? value : undefined;
    case 'bigint': {
      const number = Number(value);
      return Number.isSafeInteger(number) ? number : undefined;
    }
    case 'boolean':
      return value ? 1 : 0;
    case 'string': {
      const text = value.trim();
      // `Number('')` is 0 and `Number('0x10')` is 16; only plain decimal notation is accepted. The
      // pattern is linear (no two quantifiers over the same digits, common-1450) and a text longer
      // than any number needs is refused before it is tested.
      if (text.length > MAX_NUMBER_TEXT || !DECIMAL_NUMBER.test(text)) {
        return undefined;
      }
      const number = Number(text);
      return Number.isFinite(number) ? number : undefined;
    }
    case 'function':
    case 'object':
    case 'symbol':
    case 'undefined':
      return undefined;
  }
}

/** The longest text read as a number: a double needs at most 17 significant digits. */
const MAX_NUMBER_TEXT = 400;

/** Plain decimal notation, matched in linear time: `12`, `-1.5`, `.5`, `1.`, `2e-3`. */
const DECIMAL_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/** The longest text read as a bigint: 400 digits are about 1,330 bits. */
const MAX_BIGINT_TEXT = 400;

/**
 * A day or a date-time of ISO 8601: `2026-02-28`, `2026-02-28T10:00`,
 * `2026-02-28 10:00:00.5+03:00`. Fixed widths only, so it is matched in linear time.
 */
const ISO_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/i;

/** Days of each month of a year that is not a leap year. */
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/**
 * Reads an ISO 8601 day or date-time strictly (common-1457): every part must be on the calendar and
 * the clock (`2020-02-30` and `2021-02-29` are refused, never rolled over into March), and a
 * date-time without an offset is read in UTC, like a day alone, never in the server's time zone:
 * times travel in UTC between the services of the org, and the same text must give the same
 * instant on every server. `Date.parse('12')` would happily return a date in 2001, so nothing
 * else is read.
 * @see ISO 8601
 */
function parseIsoDate(text: string): Date | undefined {
  const match = ISO_DATE.exec(text);
  if (match === null) {
    return undefined;
  }
  const [, y, mo, d, h = '0', mi = '0', s = '0', fraction = '', zone = 'Z'] = match;
  const [year, month, day, hour, minute, second] = [y, mo, d, h, mi, s].map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const isLeap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = month === 2 && isLeap ? 29 : MONTH_DAYS[month - 1];
  if (days === undefined || day < 1 || day > days || hour > 23 || minute > 59 || second > 59) {
    return undefined;
  }
  let offsetMinutes = 0;
  if (zone.toUpperCase() !== 'Z') {
    const digits = zone.slice(1).replace(':', '');
    const [offsetHours, offsetRest] = [Number(digits.slice(0, 2)), Number(digits.slice(2))];
    if (offsetHours > 23 || offsetRest > 59) {
      return undefined;
    }
    offsetMinutes = (zone.startsWith('-') ? -1 : 1) * (offsetHours * 60 + offsetRest);
  }
  const date = new Date(0);
  // `setUTCFullYear` keeps the years 0 to 99, which `Date.UTC` would move into the 1900s.
  date.setUTCFullYear(year, month - 1, day);
  const ms = Number(fraction.padEnd(3, '0').slice(0, 3));
  date.setUTCHours(hour, minute - offsetMinutes, second, ms);
  return date;
}

/** In lenient mode a one-item array stands for its item (`?id=1` parsed as `['1']`). */
function unwrapSingle(value: unknown, ctx: WalkContext): unknown {
  return ctx.isLenient && !ctx.isJson && Array.isArray(value) && value.length === 1
    ? (value[0] as unknown)
    : value;
}

/** A scalar type: `is` for exact values, `convert` for lenient ones (returns `undefined` if not possible). */
/** Scalars JSON carries itself: a JSON value of another type is never converted into them. */
const JSON_SCALARS: ReadonlySet<string> = new Set([
  'string',
  'leyyo.core.PlainText',
  'number',
  'leyyo.core.Integer',
  'boolean',
]);

/** The JSON scalars carried as a JSON string: a string value is normalized into them. */
const JSON_TEXTS: ReadonlySet<string> = new Set(['string', 'leyyo.core.PlainText']);

/**
 * `object`: a plain object kept as it came, inside the limits of the input like `unknown`
 * (`ctx.opaque`, common-1459).
 */
function opaqueObject(): TypeDef {
  const def = scalar(
    'object',
    (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
    () => undefined,
  );
  return {
    ...def,
    apply(value, args, ctx) {
      const result = def.apply(value, args, ctx);
      return result === value ? ctx.opaque(value, 'object') : result;
    },
  };
}

function scalar(
  name: string,
  is: (value: unknown) => boolean,
  convert: (value: unknown) => unknown,
  reason?: (value: unknown) => string | undefined,
  isOutput: (value: unknown) => boolean = is,
): TypeDef {
  const isJsonScalar = JSON_SCALARS.has(name);
  const isJsonText = JSON_TEXTS.has(name);
  return {
    name,
    isExact: isOutput,
    isValue: is,
    apply(value, _args, ctx) {
      if (is(value)) {
        return value;
      }
      // A format checks what a caller sends; an answer only needs its primitive, as a format of
      // `defineFormat` does on output: a stored value that breaks the rule now (an empty text, a
      // fraction) does not fail the whole answer (01b-02).
      if (ctx.side === 'output' && isOutput(value)) {
        return value;
      }
      // A JSON value of another type is never converted (`"22"` is no integer there), but a JSON
      // string is still normalized into a text format: `PlainText` trims it (nvl-t197).
      const isSameJsonType = isJsonText && typeof value === 'string';
      if (ctx.isLenient && (!(isJsonScalar && ctx.isJson) || isSameJsonType)) {
        const converted = convert(unwrapSingle(value, ctx));
        if (converted !== undefined && is(converted)) {
          return converted;
        }
      }
      return ctx.fail(name, value, reason?.(value));
    },
  };
}

function toStringValue(value: unknown): string | undefined {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
      return Number.isFinite(value) ? String(value) : undefined;
    case 'bigint':
    case 'boolean':
      return String(value);
    case 'function':
    case 'object':
    case 'symbol':
    case 'undefined':
      // An entity reference such as `{ id: 5 }` stands for its id, one level only: a nested
      // `{ id: { id: … } }` is no reference, and unwrapping it would recurse as deep as the input.
      return isPlainObject(value) && Object.hasOwn(value, 'id') ? idText(value['id']) : undefined;
  }
}

/** The text of an entity reference's id: a string, a finite number or a bigint; else `undefined`. */
function idText(id: unknown): string | undefined {
  return typeof id === 'string' || typeof id === 'number' || typeof id === 'bigint'
    ? toStringValue(id)
    : undefined;
}

const isText = (value: unknown): boolean =>
  typeof value === 'string' && value !== '' && value === value.trim();

/** Items of a value that can stand for a collection; `undefined` if it cannot. */
function itemsOf(
  value: unknown,
  ctx: WalkContext,
  exact: (value: unknown) => boolean,
): unknown[] | undefined {
  if (exact(value)) {
    return [...(value as Iterable<unknown>)];
  }
  if (!ctx.isLenient) {
    return undefined;
  }
  if (Array.isArray(value) || value instanceof Set) {
    return [...(value as Iterable<unknown>)];
  }
  if (ctx.isJson) {
    // JSON has arrays: a single value stands for a list only in a text source.
    return undefined;
  }
  // A single value stands for a one-item collection (`?tag=a` instead of `?tag=a&tag=b`).
  return value === undefined || value === null || typeof value === 'function' ? undefined : [value];
}

/** An `Array`, `List` or `Set` of `T`. */
function collection(
  name: string,
  exact: (value: unknown) => boolean,
  create: (items: unknown[]) => object,
): TypeDef {
  return {
    name,
    params: 1,
    apply(value, args, ctx) {
      const items = itemsOf(value, ctx, exact);
      const [itemType] = args as [TypeNode];
      if (items === undefined) {
        return ctx.fail(`${name}<…>`, value);
      }
      if (items.length > ctx.maxItems) {
        return ctx.fail(`${name}<…>`, value, `more than ${String(ctx.maxItems)} items`);
      }
      const results: unknown[] = [];
      let hasFailed = false;
      for (const [index, item] of items.entries()) {
        const result = ctx.visit(item, itemType, index);
        if (ctx.isStopped) {
          // Too many problems: the rest of the items is not walked.
          return FAILED;
        }
        hasFailed ||= result === FAILED;
        results.push(result);
      }
      if (hasFailed) {
        return FAILED;
      }
      if (ctx.mode === 'check') {
        return value;
      }
      const output = create(results);
      ctx.tag(output, { kind: 'ref', name, args });
      return output;
    },
  };
}

/** Entries of a value that can stand for a map or record; `undefined` if it cannot. */
function entriesOf(
  value: unknown,
  ctx: WalkContext,
  exact: (value: unknown) => boolean,
): [unknown, unknown][] | undefined {
  if (exact(value)) {
    return value instanceof Map
      ? [...(value as Map<unknown, unknown>)]
      : Object.entries(value as object);
  }
  if (!ctx.isLenient) {
    return undefined;
  }
  if (value instanceof Map) {
    return [...(value as Map<unknown, unknown>)];
  }
  return isPlainObject(value) ? Object.entries(value) : undefined;
}

/** A `Map` or `Record` with keys `K` and values `V`. */
function keyed(
  name: string,
  exact: (value: unknown) => boolean,
  create: (entries: [unknown, unknown][]) => object,
): TypeDef {
  return {
    name,
    params: 2,
    apply(value, args, ctx) {
      const entries = entriesOf(value, ctx, exact);
      const [keyType, valueType] = args as [TypeNode, TypeNode];
      if (entries === undefined) {
        return ctx.fail(`${name}<…>`, value);
      }
      if (entries.length > ctx.maxItems) {
        return ctx.fail(`${name}<…>`, value, `more than ${String(ctx.maxItems)} items`);
      }
      const results: [unknown, unknown][] = [];
      let hasFailed = false;
      for (const [index, [key, item]] of entries.entries()) {
        // Record keys are always strings in JS; they are read leniently (`"1"` for `number`).
        const keyResult =
          name === 'Record'
            ? ctx.withMode('cast', (keyCtx) => keyCtx.visit(key, keyType, { key: index }))
            : ctx.visit(key, keyType, { key: index });
        const itemResult = ctx.visit(
          item,
          valueType,
          typeof key === 'string' || typeof key === 'number' ? key : index,
        );
        if (ctx.isStopped) {
          // Too many problems: the rest of the entries is not walked.
          return FAILED;
        }
        hasFailed ||= keyResult === FAILED || itemResult === FAILED;
        results.push([keyResult, itemResult]);
      }
      if (hasFailed) {
        return FAILED;
      }
      if (ctx.mode === 'check') {
        return value;
      }
      const output = create(results);
      ctx.tag(output, { kind: 'ref', name, args });
      return output;
    },
  };
}

/**
 * The built-in types; a `date` is read from a number or from an ISO 8601 text.
 * @see ISO 8601
 */
const BUILTINS: readonly TypeDef[] = [
  { name: 'unknown', apply: (value, _args, ctx) => ctx.opaque(value, 'unknown') },
  { name: 'any', apply: (value, _args, ctx) => ctx.opaque(value, 'any') },
  {
    name: 'undefined',
    apply(value, _args, ctx) {
      // An empty query parameter or form field, or null, means "not given".
      const isEmpty =
        value === null || (typeof value === 'string' && value.trim() === '') || value === undefined;
      return value === undefined || (ctx.isLenient && isEmpty)
        ? undefined
        : ctx.fail('undefined', value);
    },
  },
  scalar('string', (value) => typeof value === 'string', toStringValue),
  // The formats of `@leyyo/rule-types` `PlainText` and `Integer` (the built-ins `text` and
  // `integer` until 2026-11-17): a trimmed text that is not empty, a safe integer.
  scalar(
    'leyyo.core.PlainText',
    isText,
    (value) => toStringValue(value)?.trim(),
    (value) => (typeof value === 'string' && value.trim() === '' ? 'empty' : undefined),
    (value) => typeof value === 'string',
  ),
  scalar('number', (value) => typeof value === 'number' && Number.isFinite(value), parseNumber),
  scalar(
    'leyyo.core.Integer',
    (value) => Number.isSafeInteger(value),
    parseNumber,
    (value) => (typeof value === 'number' && Number.isFinite(value) ? 'not an integer' : undefined),
    (value) => typeof value === 'number' && Number.isFinite(value),
  ),
  scalar('boolean', (value) => typeof value === 'boolean', parseBoolean),
  scalar(
    'bigint',
    (value) => typeof value === 'bigint',
    (value) => {
      if (typeof value === 'number' && Number.isSafeInteger(value)) {
        return BigInt(value);
      }
      if (typeof value !== 'string') {
        return undefined;
      }
      // The pattern is linear, `BigInt` of a long text is not (a million digits take about 50 ms,
      // common-1658): a text longer than `MAX_BIGINT_TEXT` is refused before either runs.
      const text = value.trim();
      return text.length <= MAX_BIGINT_TEXT && /^[+-]?\d+$/.test(text) ? BigInt(text) : undefined;
    },
    (value) =>
      typeof value === 'string' && value.trim().length > MAX_BIGINT_TEXT
        ? `longer than ${String(MAX_BIGINT_TEXT)} characters`
        : undefined,
  ),
  scalar(
    'date',
    (value) => value instanceof Date && !Number.isNaN(value.getTime()),
    (value) => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        return new Date(value);
      }
      return typeof value === 'string' ? parseIsoDate(value.trim()) : undefined;
    },
    (value) =>
      typeof value === 'string' &&
      ISO_DATE.test(value.trim()) &&
      parseIsoDate(value.trim()) === undefined
        ? 'not on the calendar'
        : undefined,
  ),
  scalar(
    'symbol',
    (value) => typeof value === 'symbol',
    () => undefined,
  ),
  opaqueObject(),
  collection(
    'Array',
    (value) => Array.isArray(value),
    (items) => items,
  ),
  collection(
    'List',
    (value) => value instanceof List,
    (items) => List.from(items),
  ),
  collection(
    'Set',
    (value) => value instanceof Set,
    (items) => new Set(items),
  ),
  keyed(
    'Map',
    (value) => value instanceof Map,
    (entries) => new Map(entries),
  ),
  // `Object.fromEntries` defines own properties; assigning `record[key]` would turn a `__proto__`
  // key of untrusted input into the record's prototype.
  keyed('Record', isPlainObject, (entries) =>
    Object.fromEntries(entries.map(([key, item]) => [String(key), item])),
  ),
];

/** The JSON Schema of each built-in type, without the schemas of its arguments. */
const JSON_SCHEMAS: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  unknown: {},
  any: {},
  string: { type: 'string' },
  // `leyyo.core.PlainText` is trimmed and refuses an empty value.
  'leyyo.core.PlainText': { type: 'string', minLength: 1 },
  number: { type: 'number' },
  'leyyo.core.Integer': { type: 'integer' },
  boolean: { type: 'boolean' },
  // JSON has no bigint: it travels as a decimal text (`serialize` writes it so).
  bigint: { type: 'string', pattern: '^-?[0-9]+$' },
  date: { type: 'string', format: 'date-time' },
  object: { type: 'object' },
  Array: { type: 'array' },
  List: { type: 'array' },
  Set: { type: 'array', uniqueItems: true },
  Map: { type: 'object' },
  Record: { type: 'object' },
};

for (const def of BUILTINS) {
  const schema = JSON_SCHEMAS[def.name];
  defineBuiltinType(
    schema === undefined ? def : { ...def, properties: { 'json-schema': () => schema } },
  );
}

/** Names of the built-in types. */
export const BUILTIN_TYPES: readonly string[] = Object.freeze(BUILTINS.map((def) => def.name));

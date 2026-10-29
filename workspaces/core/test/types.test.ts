import { describe, expect, it } from 'vitest';
import type { DeveloperError } from '@leyyo/core';
import {
  asType,
  assertType,
  cast,
  cloneTagged,
  defineEnum,
  defineLiteral,
  defineType,
  Fqn,
  formatType,
  getTypeTag,
  isType,
  List,
  parseBoolean,
  parseNumber,
  parseType,
  refType,
  tagType,
  tryCast,
  TYPE_TAG,
  TypeCheckError,
  TypeMismatchError,
  TypeSyntaxError,
} from '@leyyo/core';

/** Error of `fn`, or a failure when it does not throw. */
function errorOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected an error');
}

/** Paths and expected types of a failed cast. */
function issuesOf(fn: () => unknown): string[] {
  const error = errorOf(fn);
  expect(error).toBeInstanceOf(TypeCheckError);
  return (error as TypeCheckError).items.map(
    (item) => `${item.path} ${String(item.params['expected'])}`,
  );
}

enum Language {
  English = 'en',
  Turkish = 'tr',
}
enum Level {
  Low = 1,
  High = 2,
}
const COLORS = ['red', 'green'] as const;
defineEnum(Language, 'com.test.types.Language', { alt: { english: Language.English } });
defineEnum(Level, 'com.test.types.Level');
defineLiteral(COLORS, 'com.test.types.Color');

describe('[5.1] parser', () => {
  it('[5.1.1] parses names, generics, arrays, tuples, unions and literals', () => {
    expect(parseType('Map<Language, Record<string, number>>')).toEqual(
      refType('Map', refType('Language'), refType('Record', refType('string'), refType('number'))),
    );
    expect(parseType("string[] | [number, 'a'] | null").kind).toBe('union');
    expect(parseType('com.yelmer.Language').kind).toBe('ref');
    expect(parseType('-1.5')).toEqual({ kind: 'literal', value: -1.5 });
  });

  it('[5.1.2] uses TypeScript precedence: [] over & over |', () => {
    const node = parseType('a | b & c[]');
    expect(formatType(node)).toBe('a | b & c[]');
    expect(node).toMatchObject({
      kind: 'union',
      items: [{ name: 'a' }, { kind: 'intersection', items: [{ name: 'b' }, { kind: 'array' }] }],
    });
    expect(formatType(parseType('(a | b)[]'))).toBe('(a | b)[]');
    expect(formatType(parseType('| "x" | "y"'))).toBe("'x' | 'y'");
  });

  it('[5.1.3] round-trips through formatType', () => {
    for (const text of [
      'Map<string, List<integer>>',
      "[string, 'it''s', 1, true, null]".replace("''", "\\'"),
      '(a & b) | c[][]',
      'Set<a | b>',
    ]) {
      const node = parseType(text);
      expect(parseType(formatType(node))).toEqual(node);
    }
  });

  it('[5.1.4] reports the column of syntax errors', () => {
    const cases: [string, number][] = [
      ['', 1],
      ['Map<string', 11],
      ['string]', 7],
      ["'open", 1],
      ['a | ', 5],
      ['a # b', 3],
      ['-x', 1],
    ];
    for (const [text, column] of cases) {
      const error = errorOf(() => parseType(text));
      expect(error, text).toBeInstanceOf(TypeSyntaxError);
      expect((error as TypeSyntaxError).params['column'], text).toBe(column);
      expect((error as TypeSyntaxError).code).toBe('leyyo.core.type.syntax');
    }
  });

  it('[5.1.5] caches parsed trees and freezes them', () => {
    expect(parseType('Set<string>')).toBe(parseType('Set<string>'));
    expect(Object.isFrozen(parseType('Set<string>'))).toBe(true);
  });
});

describe('[5.2] booleans', () => {
  it('[5.2.1] reads words and numbers, trimmed and case-insensitive', () => {
    for (const value of [true, 1, 1n, '1', 'true', 'TRUE', ' yes ', 'Y', 'on', 't']) {
      expect(parseBoolean(value), String(value)).toBe(true);
    }
    for (const value of [false, 0, -1, 0n, '0', '-1', 'false', 'False', 'no', 'N', 'off', 'f']) {
      expect(parseBoolean(value), String(value)).toBe(false);
    }
  });

  it('[5.2.2] never guesses', () => {
    for (const value of [
      '',
      ' ',
      '2',
      'null',
      'undefined',
      'truee',
      2,
      NaN,
      null,
      undefined,
      {},
      [],
    ]) {
      expect(parseBoolean(value), JSON.stringify(value)).toBeUndefined();
    }
  });

  it('[5.2.3] cast fixes the classic Boolean("false") mistake', () => {
    expect(cast('false', 'boolean')).toBe(false);
    expect(cast(['true'], 'boolean')).toBe(true);
    expect(cast({ active: 'off', admin: '1' }, 'Record<string, boolean>')).toEqual({
      active: false,
      admin: true,
    });
    expect(issuesOf(() => cast('maybe', 'boolean'))).toEqual(['$ boolean']);
    expect(issuesOf(() => cast('true', 'boolean', { strict: true }))).toEqual(['$ boolean']);
  });
});

describe('[5.3] scalars', () => {
  it('[5.3.1] numbers accept only plain decimal notation', () => {
    expect(parseNumber(' 12.5 ')).toBe(12.5);
    expect(parseNumber('1e3')).toBe(1000);
    for (const value of ['', '0x10', '12abc', 'Infinity', NaN, Infinity]) {
      expect(parseNumber(value), String(value)).toBeUndefined();
    }
    expect(cast('12', 'number')).toBe(12);
    expect(cast('12', 'integer')).toBe(12);
    expect(issuesOf(() => cast('12.5', 'integer'))).toEqual(['$ integer']);
    expect((errorOf(() => cast(1.5, 'integer')) as TypeCheckError).items[0]?.params['reason']).toBe(
      'not an integer',
    );
  });

  it('[5.3.2] string accepts scalars and an entity reference by id', () => {
    expect(cast(12, 'string')).toBe('12');
    expect(cast(false, 'string')).toBe('false');
    expect(cast({ id: 7 }, 'string')).toBe('7');
    expect(issuesOf(() => cast({}, 'string'))).toEqual(['$ string']);
  });

  it('[5.3.3] text is trimmed and an empty text is not a text', () => {
    expect(cast('  hello ', 'text')).toBe('hello');
    expect(isType('hello', 'text')).toBe(true);
    expect(isType(' hello', 'text')).toBe(false);
    const error = errorOf(() => cast('   ', 'text')) as TypeCheckError;
    expect(error.items[0]?.params['reason']).toBe('empty');
    expect(cast('   ', 'text | undefined')).toBeUndefined();
  });

  it('[5.3.4] an empty or null input means undefined for optional values', () => {
    expect(cast('', 'number | undefined')).toBeUndefined();
    expect(cast(null, 'integer | undefined')).toBeUndefined();
    expect(cast(null, 'integer | null')).toBeNull();
    expect(issuesOf(() => cast('', 'number'))).toEqual(['$ number']);
  });

  it('[5.3.5] dates, bigints, unknown', () => {
    expect(cast('2026-10-25T10:00:00Z', 'date')).toEqual(new Date('2026-10-25T10:00:00Z'));
    expect(cast(0, 'date')).toEqual(new Date(0));
    expect(issuesOf(() => cast('12', 'date'))).toEqual(['$ date']);
    expect(cast('9007199254740993', 'bigint')).toBe(9007199254740993n);
    const value = { any: 1 };
    expect(cast(value, 'unknown')).toBe(value);
  });
});

describe('[5.4] collections', () => {
  it('[5.4.1] arrays, lists and sets convert their items', () => {
    expect(cast(['1', '2'], 'integer[]')).toEqual([1, 2]);
    const list = cast<List<number>>(['1'], 'List<number>');
    expect(list).toBeInstanceOf(List);
    expect([...list]).toEqual([1]);
    expect(cast(['a', 'a', 'b'], 'Set<string>')).toEqual(new Set(['a', 'b']));
  });

  it('[5.4.2] a single value stands for a one-item collection', () => {
    expect(cast('5', 'integer[]')).toEqual([5]);
    expect(cast('a', 'Set<string>')).toEqual(new Set(['a']));
    expect(issuesOf(() => cast('5', 'integer[]', { strict: true }))).toEqual(['$ Array<…>']);
  });

  it('[5.4.3] maps and records convert keys and values', () => {
    const map = cast<Map<string, number>>({ a: '1', b: '2' }, 'Map<string, integer>');
    expect([...map]).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect(cast(new Map([['x', 'yes']]), 'Record<string, boolean>')).toEqual({ x: true });
    expect(cast({ 1: 'a' }, 'Record<integer, string>')).toEqual({ 1: 'a' });
  });

  it('[5.4.4] tuples check their length and items', () => {
    expect(cast(['1', 'x'], '[integer, string]')).toEqual([1, 'x']);
    expect(issuesOf(() => cast(['1'], '[integer, string]'))).toEqual(['$ [integer, string]']);
  });

  it('[5.4.5] inputs are never modified', () => {
    const input = ['1', '2'];
    const output = cast(input, 'integer[]');
    expect(input).toEqual(['1', '2']);
    expect(output).not.toBe(input);
  });

  it('[5.4.6] List keeps its helpers and Array methods return plain arrays', () => {
    const list = List.of(1, 2, 3, 2);
    expect(list.delete(2)).toBe(true);
    expect([...list]).toEqual([1, 3, 2]);
    expect(list.deleteByLambda((item) => item > 2)).toBe(true);
    expect(list.delete(9)).toBe(false);
    expect(list.deleteByLambda(() => false)).toBe(false);
    expect(list.map((item) => item * 2)).not.toBeInstanceOf(List);
    expect(List.from(new Set([5])).clear()).toBe(1);
    expect(List.of(3).length).toBe(1);
  });
});

describe('[5.5] enums, literals and classes', () => {
  it('[5.5.1] enums accept values, keys and alternatives, case-insensitive', () => {
    expect(cast('tr', 'Language')).toBe(Language.Turkish);
    expect(cast('TURKISH', 'Language')).toBe(Language.Turkish);
    expect(cast('English', 'com.test.types.Language')).toBe(Language.English);
    expect(cast('english', 'Language')).toBe(Language.English);
    expect(cast('2', 'Level')).toBe(Level.High);
    expect(cast('high', 'Level')).toBe(Level.High);
    expect(isType('High', 'Level')).toBe(false);
    expect(issuesOf(() => cast('de', 'Language'))).toEqual(['$ com.test.types.Language']);
  });

  it('[5.5.2] literal lists and literal types', () => {
    expect(cast('RED', 'Color')).toBe('red');
    expect(cast('1', "1 | 'a'")).toBe(1);
    expect(cast('12', 'number | string')).toBe('12');
    expect(cast(12, 'string | boolean')).toBe('12');
    expect(cast(['a'], "'a' | 'b'")).toBe('a');
    expect(issuesOf(() => cast('c', "'a' | 'b'"))).toEqual(["$ 'a' | 'b'"]);
  });

  it('[5.5.3] Map<Language, Record<string, number>> as in the roadmap', () => {
    const value = cast({ en: { a: '1' }, tr: { b: 2 } }, 'Map<Language, Record<string, number>>');
    expect(value).toEqual(
      new Map([
        [Language.English, { a: 1 }],
        [Language.Turkish, { b: 2 }],
      ]),
    );
  });

  it('[5.5.4] classes with an FQN are checked with instanceof', () => {
    @Fqn('com.test.types.Point')
    class Point {
      x = 0;
    }
    expect(isType(new Point(), 'com.test.types.Point[]'.replace('[]', ''))).toBe(true);
    expect(isType({ x: 0 }, 'com.test.types.Point')).toBe(false);
  });

  it('[5.5.5] custom types need an FQN and unique names', () => {
    defineType({
      name: 'com.test.types.Even',
      apply: (value, _args, ctx) =>
        typeof value === 'number' && value % 2 === 0 ? value : ctx.fail('Even', value),
    });
    expect(cast(4, 'Even')).toBe(4);
    expect(isType(3, 'com.test.types.Even')).toBe(false);
    const codeOf = (fn: () => unknown): string => (errorOf(fn) as DeveloperError).code;
    expect(
      codeOf(() => {
        defineType({ name: 'Even', apply: (value) => value });
      }),
    ).toBe('leyyo.core.type.invalid-name');
    expect(
      codeOf(() => {
        defineType({ name: 'com.test.types.Even', apply: (value) => value });
      }),
    ).toBe('leyyo.core.type.duplicate');
    defineType({ name: 'com.other.Even', apply: (value) => value });
    expect(codeOf(() => cast(1, 'Even'))).toBe('leyyo.core.type.ambiguous');
    expect(codeOf(() => cast(1, 'Nope'))).toBe('leyyo.core.type.unknown');
    expect(codeOf(() => cast([], 'Map<string>'))).toBe('leyyo.core.type.arity');
  });
});

describe('[5.6] errors and paths', () => {
  it('[5.6.1] collects every wrong field with its path', () => {
    const value = { a: ['1', 'x', '3'], 'b c': { d: 'nope' } };
    expect(
      issuesOf(() => cast(value, 'Record<string, integer[] | Record<string, boolean>>')),
    ).toEqual([
      '$.a integer[] | Record<string, boolean>',
      '$["b c"] integer[] | Record<string, boolean>',
    ]);
    expect(issuesOf(() => cast({ a: ['1', 'x', 'y'] }, 'Record<string, integer[]>'))).toEqual([
      '$.a[1] integer',
      '$.a[2] integer',
    ]);
    expect(
      issuesOf(() => cast(new Map([[5, 1]]), 'Map<string, integer>', { strict: true })),
    ).toEqual(['$(k:0) string']);
  });

  it('[5.6.2] the error is a 400 with codes, and values stay out of params', () => {
    const result = tryCast({ password: 'secret' }, 'Record<string, integer>');
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error.code).toBe('leyyo.core.type.invalid');
    expect(result.error.params['$status']).toBe(422);
    expect(result.error.message).toBe('Value does not match Record<string, integer>');
    const item = result.error.items[0];
    expect(item).toBeInstanceOf(TypeMismatchError);
    expect(item?.message).toBe('Expected integer at $.password, got string');
    expect(JSON.stringify(result.error.toPublicJSON())).not.toContain('secret');
    expect(item?.sensitive).toEqual({ value: 'secret' });
  });

  it('[5.6.3] assertType and isType never convert', () => {
    expect(isType([1, 2], 'integer[]')).toBe(true);
    expect(isType(['1'], 'integer[]')).toBe(false);
    expect(isType(new Map([['a', 1]]), 'Map<string, number>')).toBe(true);
    expect(isType(List.of(1), 'number[]')).toBe(true);
    const value: unknown = ['a'];
    assertType<string[]>(value, 'string[]');
    expect(value[0]).toBe('a');
    expect(() => {
      assertType('1', 'number');
    }).toThrow(TypeCheckError);
  });

  it('[5.6.4] the depth limit stops deep values', () => {
    expect(issuesOf(() => cast([[['1']]], 'integer[][][]', { maxDepth: 2 }))).toEqual([
      '$[0][0][0] integer',
    ]);
  });

  it('[5.6.5] visitors see every matched value', () => {
    const seen: string[] = [];
    cast({ a: '1' }, 'Record<string, integer>', {
      visitors: [
        (value, node, ctx) => seen.push(`${ctx.path}=${formatType(node)}:${String(value)}`),
      ],
    });
    expect(seen).toEqual([
      '$(k:0)=string:a',
      '$.a=integer:1',
      '$=Record<string, integer>:[object Object]',
    ]);
  });
});

describe('[5.7] logical type tag', () => {
  it('[5.7.1] cast tags the containers it produces, invisibly', () => {
    const output = cast<Record<string, number>>({ a: '1' }, 'Record<string, integer>');
    expect(formatType(getTypeTag(output) ?? parseType('never'))).toBe('Record<string, integer>');
    expect(Object.keys(output)).toEqual(['a']);
    expect(JSON.stringify(output)).toBe('{"a":1}');
    expect(getTypeTag(cast(['1'], 'integer[]'))).toBeDefined();
  });

  it('[5.7.2] tags survive cloning and work on frozen objects', () => {
    const node = parseType('Set<string>');
    const array = asType(['a'], node);
    expect(getTypeTag(cloneTagged(array))).toBe(node);
    expect(getTypeTag(cloneTagged({}))).toBeUndefined();
    const frozen = Object.freeze({ a: 1 });
    tagType(frozen, node);
    expect(getTypeTag(frozen)).toBe(node);
    expect(Object.getOwnPropertySymbols(frozen)).not.toContain(TYPE_TAG);
    expect(getTypeTag(5)).toBeUndefined();
  });
});

describe('[5.8] untrusted and large input', () => {
  it('[5.8.1] a __proto__ key stays a field of a cast Record', () => {
    const input = JSON.parse('{"__proto__":{"polluted":1},"a":1}') as unknown;
    const record = cast<Record<string, unknown>>(input, 'Record<string, unknown>');
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
    expect(Object.hasOwn(record, '__proto__')).toBe(true);
    expect((record as { polluted?: unknown }).polluted).toBeUndefined();
    expect(record['a']).toBe(1);
  });

  it('[5.8.2] List.from and cast to List handle large arrays', () => {
    const items = new Array<number>(200_000).fill(1);
    expect(List.from(items)).toHaveLength(200_000);
    expect(cast<List<number>>(items, 'List<number>')).toHaveLength(200_000);
    expect(List.of(1, 2)).toEqual([1, 2]);
  });
});

import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import type { ValidationError } from '@leyyo/core';
import {
  asType,
  assertType,
  cast,
  DeveloperError,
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
  parseInput,
  parseNumber,
  parseType,
  refType,
  tagType,
  tryCast,
  TYPE_TAG,
  TypeCheckError,
  ChoiceMismatchError,
  TypeMismatchError,
  TypeSyntaxError,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** Paths and expected types of a failed cast. */
function issuesOf(fn: () => unknown): string[] {
  const error = testTool.errorOf(fn);
  assert.ok(error instanceof TypeCheckError);
  return error.items.map((item) => `${item.path} ${String(item.params['expected'])}`);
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

describe('parser', () => {
  test('[common-t1091] parses names, generics, arrays, tuples, unions and literals', () => {
    testMatch.same(
      parseType('Map<Language, Record<string, number>>'),
      refType('Map', refType('Language'), refType('Record', refType('string'), refType('number'))),
    );
    assert.equal(parseType("string[] | [number, 'a'] | null").kind, 'union');
    assert.equal(parseType('com.yelmer.Language').kind, 'ref');
    testMatch.same(parseType('-1.5'), { kind: 'literal', value: -1.5 });
  });

  test('[common-t1092] uses TypeScript precedence: [] over & over |', () => {
    const node = parseType('a | b & c[]');
    assert.equal(formatType(node), 'a | b & c[]');
    testMatch.like(node, {
      kind: 'union',
      items: [{ name: 'a' }, { kind: 'intersection', items: [{ name: 'b' }, { kind: 'array' }] }],
    });
    assert.equal(formatType(parseType('(a | b)[]')), '(a | b)[]');
    assert.equal(formatType(parseType('| "x" | "y"')), "'x' | 'y'");
  });

  test('[common-t1093] round-trips through formatType', () => {
    for (const text of [
      'Map<string, List<leyyo.core.Integer>>',
      "[string, 'it''s', 1, true, null]".replace("''", "\\'"),
      '(a & b) | c[][]',
      'Set<a | b>',
    ]) {
      const node = parseType(text);
      testMatch.same(parseType(formatType(node)), node);
    }
  });

  test('[common-t2263] reads a name with dashes, as an FQN may have; a negative number stays one', () => {
    const text = 'velo.pay.cash-accounts.CashAccountRef[] | undefined';
    const node = parseType(text);
    assert.equal(formatType(node), text);
    assert.deepEqual(parseType('velo.pay.cash-accounts.CashAccountRef'), {
      kind: 'ref',
      name: 'velo.pay.cash-accounts.CashAccountRef',
      args: [],
    });
    assert.deepEqual(parseType('-5 | string'), parseType('-5|string'));
    assert.equal(formatType(parseType('-5 | string')), '-5 | string');
  });

  test('[common-t1094] reports the column of syntax errors', () => {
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
      const error = testTool.errorOf(() => parseType(text));
      assert.ok(error instanceof TypeSyntaxError, text);
      assert.equal(error.params['column'], column, text);
      assert.equal(error.params['$code'], undefined);
    }
  });

  test('[common-t1095] caches parsed trees and freezes them', () => {
    assert.equal(parseType('Set<string>'), parseType('Set<string>'));
    assert.equal(Object.isFrozen(parseType('Set<string>')), true);
  });
});

describe('booleans', () => {
  test('[common-t1096] reads words and numbers, trimmed and case-insensitive', () => {
    for (const value of [true, 1, 1n, '1', 'true', 'TRUE', ' yes ', 'Y', 'on', 't']) {
      assert.equal(parseBoolean(value), true, String(value));
    }
    for (const value of [false, 0, -1, 0n, '0', '-1', 'false', 'False', 'no', 'N', 'off', 'f']) {
      assert.equal(parseBoolean(value), false, String(value));
    }
  });

  test('[common-t1097] never guesses', () => {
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
      assert.equal(parseBoolean(value), undefined, JSON.stringify(value));
    }
  });

  test('[common-t1453] a long text is refused as a number at once, never by a slow match', () => {
    assert.equal(cast('12', 'number'), 12);
    assert.equal(cast('-1.5e3', 'number'), -1500);
    assert.equal(cast('.5', 'number'), 0.5);
    assert.equal(cast('1.', 'number'), 1);
    assert.ok(issuesOf(() => cast('0x10', 'number')).length > 0);
    // Digits then a character the pattern refuses: the old pattern backtracked on them.
    const started = performance.now();
    assert.ok(issuesOf(() => cast(`${'1'.repeat(40_000)}x`, 'number')).length > 0);
    assert.ok(issuesOf(() => cast(`${'1'.repeat(300)}.${'1'.repeat(300)}x`, 'number')).length > 0);
    assert.ok(performance.now() - started < 50);
  });

  test('[common-t1098] cast fixes the classic Boolean("false") mistake', () => {
    assert.equal(cast('false', 'boolean'), false);
    assert.equal(cast(['true'], 'boolean'), true);
    testMatch.same(cast({ active: 'off', admin: '1' }, 'Record<string, boolean>'), {
      active: false,
      admin: true,
    });
    testMatch.same(
      issuesOf(() => cast('maybe', 'boolean')),
      ['$ boolean'],
    );
    testMatch.same(
      issuesOf(() => cast('true', 'boolean', { strict: true })),
      ['$ boolean'],
    );
  });
});

describe('scalars', () => {
  test('[common-t1099] numbers accept only plain decimal notation', () => {
    assert.equal(parseNumber(' 12.5 '), 12.5);
    assert.equal(parseNumber('1e3'), 1000);
    for (const value of ['', '0x10', '12abc', 'Infinity', NaN, Infinity]) {
      assert.equal(parseNumber(value), undefined, String(value));
    }
    assert.equal(cast('12', 'number'), 12);
    assert.equal(cast('12', 'leyyo.core.Integer'), 12);
    testMatch.same(
      issuesOf(() => cast('12.5', 'leyyo.core.Integer')),
      ['$ leyyo.core.Integer'],
    );
    assert.equal(
      (testTool.errorOf(() => cast(1.5, 'leyyo.core.Integer')) as TypeCheckError).items[0]?.params[
        'reason'
      ],
      'not an integer',
    );
  });

  test('[common-t1100] string accepts scalars and an entity reference by id', () => {
    assert.equal(cast(12, 'string'), '12');
    assert.equal(cast(false, 'string'), 'false');
    assert.equal(cast({ id: 7 }, 'string'), '7');
    testMatch.same(
      issuesOf(() => cast({}, 'string')),
      ['$ string'],
    );
  });

  test('[common-t1101] text is trimmed and an empty text is not a text', () => {
    assert.equal(cast('  hello ', 'leyyo.core.PlainText'), 'hello');
    assert.equal(isType('hello', 'leyyo.core.PlainText'), true);
    assert.equal(isType(' hello', 'leyyo.core.PlainText'), false);
    const error = testTool.errorOf(() => cast('   ', 'leyyo.core.PlainText')) as TypeCheckError;
    assert.equal(error.items[0]?.params['reason'], 'empty');
    assert.equal(cast('   ', 'leyyo.core.PlainText | undefined'), undefined);
  });

  test('[common-t1102] an empty or null input means undefined for optional values', () => {
    assert.equal(cast('', 'number | undefined'), undefined);
    assert.equal(cast(null, 'leyyo.core.Integer | undefined'), undefined);
    assert.equal(cast(null, 'leyyo.core.Integer | null'), null);
    testMatch.same(
      issuesOf(() => cast('', 'number')),
      ['$ number'],
    );
  });

  test('[common-t1103] dates, bigints, unknown', () => {
    testMatch.same(cast('2026-10-25T10:00:00Z', 'date'), new Date('2026-10-25T10:00:00Z'));
    testMatch.same(cast(0, 'date'), new Date(0));
    testMatch.same(
      issuesOf(() => cast('12', 'date')),
      ['$ date'],
    );
    assert.equal(cast('9007199254740993', 'bigint'), 9007199254740993n);
    const value = { any: 1 };
    assert.equal(cast(value, 'unknown'), value);
  });
});

describe('collections', () => {
  test('[common-t1104] arrays, lists and sets convert their items', () => {
    testMatch.same(cast(['1', '2'], 'leyyo.core.Integer[]'), [1, 2]);
    const list = cast<List<number>>(['1'], 'List<number>');
    assert.ok(list instanceof List);
    testMatch.same([...list], [1]);
    testMatch.same(cast(['a', 'a', 'b'], 'Set<string>'), new Set(['a', 'b']));
  });

  test('[common-t1105] a single value stands for a one-item collection', () => {
    testMatch.same(cast('5', 'leyyo.core.Integer[]'), [5]);
    testMatch.same(cast('a', 'Set<string>'), new Set(['a']));
    testMatch.same(
      issuesOf(() => cast('5', 'leyyo.core.Integer[]', { strict: true })),
      ['$ Array<…>'],
    );
  });

  test('[common-t1106] maps and records convert keys and values', () => {
    const map = cast<Map<string, number>>({ a: '1', b: '2' }, 'Map<string, leyyo.core.Integer>');
    testMatch.same(
      [...map],
      [
        ['a', 1],
        ['b', 2],
      ],
    );
    testMatch.same(cast(new Map([['x', 'yes']]), 'Record<string, boolean>'), { x: true });
    testMatch.same(cast({ 1: 'a' }, 'Record<leyyo.core.Integer, string>'), { 1: 'a' });
  });

  test('[common-t1107] tuples check their length and items', () => {
    testMatch.same(cast(['1', 'x'], '[leyyo.core.Integer, string]'), [1, 'x']);
    testMatch.same(
      issuesOf(() => cast(['1'], '[leyyo.core.Integer, string]')),
      ['$ [leyyo.core.Integer, string]'],
    );
  });

  test('[common-t1108] inputs are never modified', () => {
    const input = ['1', '2'];
    const output = cast(input, 'leyyo.core.Integer[]');
    testMatch.same(input, ['1', '2']);
    assert.notEqual(output, input);
  });

  test('[common-t1109] List keeps its helpers and Array methods return plain arrays', () => {
    const list = List.of(1, 2, 3, 2);
    assert.equal(list.delete(2), true);
    testMatch.same([...list], [1, 3, 2]);
    assert.equal(
      list.deleteByLambda((item) => item > 2),
      true,
    );
    assert.equal(list.delete(9), false);
    assert.equal(
      list.deleteByLambda(() => false),
      false,
    );
    assert.ok(!(list.map((item) => item * 2) instanceof List));
    assert.equal(List.from(new Set([5])).clear(), 1);
    assert.equal(List.of(3).length, 1);
  });
});

describe('enums, literals and classes', () => {
  test('[common-t1110] enums accept values, keys and alternatives, case-insensitive', () => {
    assert.equal(cast('tr', 'Language'), Language.Turkish);
    assert.equal(cast('TURKISH', 'Language'), Language.Turkish);
    assert.equal(cast('English', 'com.test.types.Language'), Language.English);
    assert.equal(cast('english', 'Language'), Language.English);
    assert.equal(cast('2', 'Level'), Level.High);
    assert.equal(cast('high', 'Level'), Level.High);
    assert.equal(isType('High', 'Level'), false);
    testMatch.same(
      issuesOf(() => cast('de', 'Language')),
      ['$ com.test.types.Language'],
    );
  });

  test('[common-t1111] literal lists and literal types', () => {
    assert.equal(cast('RED', 'Color'), 'red');
    assert.equal(cast('1', "1 | 'a'"), 1);
    assert.equal(cast('12', 'number | string'), '12');
    assert.equal(cast(12, 'string | boolean'), '12');
    assert.equal(cast(['a'], "'a' | 'b'"), 'a');
    testMatch.same(
      issuesOf(() => cast('c', "'a' | 'b'")),
      ["$ 'a' | 'b'"],
    );
  });

  test('[common-t1112] Map<Language, Record<string, number>> as in the roadmap', () => {
    const value = cast({ en: { a: '1' }, tr: { b: 2 } }, 'Map<Language, Record<string, number>>');
    testMatch.same(
      value,
      new Map([
        [Language.English, { a: 1 }],
        [Language.Turkish, { b: 2 }],
      ]),
    );
  });

  test('[common-t1704] JSON never picks the Set or the Map of a union; values made in code do', () => {
    const fromJson = JSON.parse('{"tags":["a","b"],"counts":{"x":1}}') as {
      tags: unknown;
      counts: unknown;
    };
    const tags = cast(fromJson.tags, 'string[] | Set<string>');
    assert.ok(Array.isArray(tags));
    testMatch.same(tags, ['a', 'b']);
    const counts = cast(fromJson.counts, 'Record<string, number> | Map<string, number>');
    assert.ok(!(counts instanceof Map));
    testMatch.same(counts, { x: 1 });
    assert.ok(cast(new Set(['a']), 'string[] | Set<string>') instanceof Set);
    assert.ok(
      cast(new Map([['x', 1]]), 'Record<string, number> | Map<string, number>') instanceof Map,
    );
  });

  test('[common-t1113] classes with an FQN are checked with instanceof', () => {
    @Fqn('com.test.types.Point')
    class Point {
      x = 0;
    }
    assert.equal(isType(new Point(), 'com.test.types.Point[]'.replace('[]', '')), true);
    assert.equal(isType({ x: 0 }, 'com.test.types.Point'), false);
  });

  test('[common-t1114] custom types need an FQN and unique names', () => {
    defineType({
      name: 'com.test.types.Even',
      apply: (value, _args, ctx) =>
        typeof value === 'number' && value % 2 === 0 ? value : ctx.fail('Even', value),
    });
    assert.equal(cast(4, 'Even'), 4);
    assert.equal(isType(3, 'com.test.types.Even'), false);
    assert.equal(
      testTool.codeOf(() => {
        defineType({ name: 'Even', apply: (value) => value });
      }),
      'leyyo.core.type.invalid-name',
    );
    assert.equal(
      testTool.codeOf(() => {
        defineType({ name: 'com.test.types.Even', apply: (value) => value });
      }),
      'leyyo.core.type.duplicate',
    );
    defineType({ name: 'com.other.Even', apply: (value) => value });
    assert.equal(
      testTool.codeOf(() => cast(1, 'Even')),
      'leyyo.core.type.ambiguous',
    );
    assert.equal(
      testTool.codeOf(() => cast(1, 'Nope')),
      'leyyo.core.type.unknown',
    );
    assert.equal(
      testTool.codeOf(() => cast([], 'Map<string>')),
      'leyyo.core.type.arity',
    );
  });

  test('[common-t1876] a misspelled built-in type names the built-in near it', () => {
    let thrown: unknown;
    try {
      cast(1, 'leyyo.core.Intger');
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof DeveloperError);
    assert.equal(thrown.code, 'leyyo.core.type.unknown');
    assert.ok((thrown.params['near'] as string[]).includes('leyyo.core.Integer'));
    assert.match(String(thrown.params['fix']), /near: .*leyyo\.core\.Integer/);
  });
});

describe('errors and paths', () => {
  test('[common-t1115] collects every wrong field with its path', () => {
    const value = { a: ['1', 'x', '3'], 'b c': { d: 'nope' } };
    testMatch.same(
      issuesOf(() => cast(value, 'Record<string, leyyo.core.Integer[] | Record<string, boolean>>')),
      [
        '$.a leyyo.core.Integer[] | Record<string, boolean>',
        '$["b c"] leyyo.core.Integer[] | Record<string, boolean>',
      ],
    );
    testMatch.same(
      issuesOf(() => cast({ a: ['1', 'x', 'y'] }, 'Record<string, leyyo.core.Integer[]>')),
      ['$.a[1] leyyo.core.Integer', '$.a[2] leyyo.core.Integer'],
    );
    testMatch.same(
      issuesOf(() => cast(new Map([[5, 1]]), 'Map<string, leyyo.core.Integer>', { strict: true })),
      ['$(k:0) string'],
    );
  });

  test('[common-t1116] the error is a 400 with codes, and values stay out of params', () => {
    const result = tryCast({ password: 'secret' }, 'Record<string, leyyo.core.Integer>');
    assert.equal(result.ok, false);
    assert.equal(result.error.name, 'TypeCheckError');
    assert.equal(result.error.params['$status'], 422);
    assert.equal(result.error.message, 'Value does not match Record<string, leyyo.core.Integer>');
    const item = result.error.items[0];
    assert.ok(item instanceof TypeMismatchError);
    assert.equal(item.message, 'Expected leyyo.core.Integer at $.password, got string');
    assert.ok(!JSON.stringify(result.error.toPublicJSON()).includes('secret'));
    testMatch.same(item.sensitive, { value: 'secret' });
  });

  test('[common-t1117] assertType and isType never convert', () => {
    assert.equal(isType([1, 2], 'leyyo.core.Integer[]'), true);
    assert.equal(isType(['1'], 'leyyo.core.Integer[]'), false);
    assert.equal(isType(new Map([['a', 1]]), 'Map<string, number>'), true);
    assert.equal(isType(List.of(1), 'number[]'), true);
    const value: unknown = ['a'];
    assertType<string[]>(value, 'string[]');
    assert.equal(value[0], 'a');
    assert.throws(() => {
      assertType('1', 'number');
    }, TypeCheckError);
  });

  test('[common-t1118] the depth limit stops deep values: an object or array past it, not a leaf', () => {
    testMatch.same(
      issuesOf(() => cast([[[['1']]]], 'leyyo.core.Integer[][][][]', { maxDepth: 2 })),
      ['$[0][0][0] leyyo.core.Integer[]'],
    );
    // A leaf at the next level adds no level, as in a free object (common-t1724).
    testMatch.same(cast([[['1']]], 'leyyo.core.Integer[][][]', { maxDepth: 2 }), [[[1]]]);
  });

  test('[common-t1724] the depth limit reaches into unknown values of an input, not of an output', () => {
    let deep: unknown = 'end';
    for (let level = 0; level < 10_000; level++) {
      deep = { next: deep };
    }
    testMatch.same(
      issuesOf(() => cast({ extra: deep }, 'Record<string, unknown>', { maxDepth: 8 })),
      ['$.extra.next.next.next.next.next.next.next.next unknown'],
    );
    const shallow = { a: { b: 1 } };
    assert.equal(
      cast<{ extra: unknown }>({ extra: shallow }, 'Record<string, unknown>', { maxDepth: 8 })
        .extra,
      shallow,
    );
    assert.equal(
      cast<{ extra: unknown }>({ extra: deep }, 'Record<string, unknown>', {
        maxDepth: 8,
        side: 'output',
      }).extra,
      deep,
    );
  });

  test('[common-t1119] visitors see every matched value', () => {
    const seen: string[] = [];
    cast({ a: '1' }, 'Record<string, leyyo.core.Integer>', {
      visitors: [
        (value, node, ctx) => seen.push(`${ctx.path}=${formatType(node)}:${String(value)}`),
      ],
    });
    testMatch.same(seen, [
      '$(k:0)=string:a',
      '$.a=leyyo.core.Integer:1',
      '$=Record<string, leyyo.core.Integer>:[object Object]',
    ]);
  });

  test('[common-t1120] a value of no literal or enum value names the allowed ones, ten at most', () => {
    const result = tryCast({ color: 'blue' }, 'Record<string, com.test.types.Color>');
    assert.equal(result.ok, false);
    const item = result.error.items[0];
    assert.ok(item instanceof ChoiceMismatchError);
    assert.ok(item instanceof TypeMismatchError);
    assert.equal(item.message, 'Expected one of red, green at $.color (com.test.types.Color)');
    const many = Array.from({ length: 12 }, (_, index) => `v${String(index)}`);
    defineLiteral(many, 'com.test.types.Many');
    const long = tryCast('x', 'com.test.types.Many');
    assert.equal(long.ok, false);
    assert.equal(
      long.error.items[0]?.message,
      'Expected one of v0, v1, v2, v3, v4, v5, v6, v7, v8, v9, … at $ (com.test.types.Many)',
    );
  });
});

describe('logical type tag', () => {
  test('[common-t1121] cast tags the containers it produces, invisibly', () => {
    const output = cast<Record<string, number>>({ a: '1' }, 'Record<string, leyyo.core.Integer>');
    assert.equal(
      formatType(getTypeTag(output) ?? parseType('never')),
      'Record<string, leyyo.core.Integer>',
    );
    testMatch.same(Object.keys(output), ['a']);
    assert.equal(JSON.stringify(output), '{"a":1}');
    assert.notEqual(getTypeTag(cast(['1'], 'leyyo.core.Integer[]')), undefined);
  });

  test('[common-t1122] tags survive cloning and work on frozen objects', () => {
    const node = parseType('Set<string>');
    const array = asType(['a'], node);
    assert.equal(getTypeTag(cloneTagged(array)), node);
    assert.equal(getTypeTag(cloneTagged({})), undefined);
    const frozen = Object.freeze({ a: 1 });
    tagType(frozen, node);
    assert.equal(getTypeTag(frozen), node);
    assert.ok(!Object.getOwnPropertySymbols(frozen).includes(TYPE_TAG));
    assert.equal(getTypeTag(5), undefined);
  });
});

describe('untrusted and large input', () => {
  test('[common-t1123] a __proto__ key stays a field of a cast Record', () => {
    const input = JSON.parse('{"__proto__":{"polluted":1},"a":1}') as unknown;
    const record = cast<Record<string, unknown>>(input, 'Record<string, unknown>');
    assert.equal(Object.getPrototypeOf(record), Object.prototype);
    assert.equal(Object.hasOwn(record, '__proto__'), true);
    assert.equal((record as { polluted?: unknown }).polluted, undefined);
    assert.equal(record['a'], 1);
  });

  test('[common-t2157] a long key of a record is cut in the path of its problems', () => {
    const key = 'k'.repeat(100_000);
    const error = testTool.errorOf(() =>
      parseInput({ [key]: ['a', 'b'] }, 'Record<string, leyyo.core.Integer[]>'),
    ) as ValidationError;
    assert.equal(error.items.length, 2);
    assert.equal((error.items[1] as TypeMismatchError).path, `$["${'k'.repeat(64)}…(100000)"][1]`);
  });

  test('[common-t1124] List.from and cast to List handle large arrays', () => {
    const items = new Array<number>(200_000).fill(1);
    assert.equal(List.from(items).length, 200_000);
    assert.equal(cast<List<number>>(items, 'List<number>').length, 200_000);
    testMatch.same(List.of(1, 2), [1, 2]);
  });
});

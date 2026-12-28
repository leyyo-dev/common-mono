import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  type AnyClass,
  cast,
  checkRule,
  config,
  definePipe,
  defineValidator,
  Field,
  Fqn,
  knownPii,
  localizeError,
  logger,
  type ErrorI18nSource,
  MultipleError,
  parseInput,
  Pii,
  PlainText,
  TooManyIssuesError,
  transform,
  tryCast,
  TypeMismatchError,
  ValidationError,
  defineLiteral,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

// Internal modules of the sources: the bundled dist/ (`npm run test:dist`) does not export them, and
// a copy of them loaded beside the bundle defines the core's decorators a second time. So they are
// loaded only in the tests of the sources, never by a static import.
const IS_DIST = process.env['LEYYO_TEST_MODE'] === 'dist';

afterEach(() => {
  logger.$testReset();
  config.$testReset();
  knownPii.$testReset();
});

/** `{ id: { id: … } }` or `[[[…]]]` nested `levels` deep, built without recursion. */
function nested(levels: number, wrap: (inner: unknown) => unknown, leaf: unknown): unknown {
  let value = leaf;
  for (let level = 0; level < levels; level++) {
    value = wrap(value);
  }
  return value;
}

class Patient {
  @Field('number')
  @Pii({ mask: 'full' })
  salary!: number;
  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'full' })
  diagnosis!: string;
  @Field('unknown')
  meta: unknown;
}

describe('the log copy of hostile input', () => {
  test('[common-t1464] a body nested thousands of levels in an unknown field is refused, and its log copy keeps personal data masked', () => {
    const lines = logger.$testCapture();
    const body = {
      salary: 98_000,
      diagnosis: 'hiv',
      meta: nested(4_000, (inner) => [inner], 'leaf'),
    };
    // A caller's input that deep is refused (INPUT_MAX_DEPTH reaches unknown fields, nvl-t219);
    // a value this service made itself is not measured, so its log copy still has to hold.
    assert.throws(() => parseInput<Patient>(body, Patient), ValidationError);
    const patient = Object.assign(new Patient(), body);
    logger.info('patient read', { patient });
    const line = lines.find((l) => l.message === 'patient read');
    const text = JSON.stringify(line?.fields);
    assert.equal(text.includes('98000'), false);
    assert.equal(text.includes('hiv'), false);
    const fields = line?.fields as { patient: Record<string, unknown> };
    assert.equal(fields.patient['salary'], fields.patient['diagnosis']);
    assert.notEqual(fields.patient['diagnosis'], 'hiv');
  });

  test('[common-t1789] bytes and streams in an unknown field are leaves: not walked, kept as they are', () => {
    // 32 MiB: walked as an object it took about 300 ms and 260 MiB (`Object.values`).
    const bytes = new Uint8Array(32 * 1024 * 1024);
    const startedAt = performance.now();
    const read = parseInput<Patient>({ salary: 1, diagnosis: 'x', meta: bytes }, Patient);
    const tookMs = performance.now() - startedAt;
    assert.equal(read.meta, bytes);
    assert.ok(tookMs < 100, String(tookMs));
    // A stream's own fields are its state, not the caller's data: its depth is not measured.
    const stream = { pipe: () => undefined, state: nested(4_000, (inner) => [inner], 'leaf') };
    assert.equal(
      parseInput<Patient>({ salary: 1, diagnosis: 'x', meta: stream }, Patient).meta,
      stream,
    );
  });

  test('[common-t1465] a pipe that throws while the copy is made logs a placeholder, never the value', () => {
    const lines = logger.$testCapture();
    let isBroken = false;
    const Explode = definePipe({
      fqn: 'test.hostile.Explode',
      mode: 'log',
      transform(value) {
        if (isBroken) {
          throw new TypeError('the pipe broke');
        }
        return value;
      },
    });
    class Card {
      @Field('leyyo.core.PlainText')
      @Pii({ mask: 'full' })
      holder!: string;
      @Field('leyyo.core.PlainText')
      @Explode()
      note!: string;
    }
    const card = parseInput<Card>({ holder: 'Ada Corvelli', note: 'n' }, Card);
    isBroken = true;
    logger.info('card read', { card });
    const text = JSON.stringify(lines[0]?.fields);
    assert.equal(text.includes('Ada Corvelli'), false);
    assert.equal((lines[0]?.fields as { card: unknown }).card, '[Unreadable]');
  });
});

describe('entity references in the string cast', () => {
  class Named {
    @Field('leyyo.core.PlainText')
    name!: string;
  }

  test('[common-t1466] a reference nested thousands of levels is a 422, not a stack overflow', () => {
    const body = { name: nested(12_000, (inner) => ({ id: inner }), 'x') };
    const error = testTool.errorOf(() => parseInput(body, Named));
    assert.ok(error instanceof ValidationError);
    assert.equal(error.params['$status'], 422);
    const [item] = error.items;
    assert.ok(item instanceof TypeMismatchError);
    assert.equal(item.path, '$.name');
  });

  test('[common-t1467] only a reference whose id is a string, a number or a bigint stands for its id', () => {
    assert.equal(parseInput<Named>({ name: { id: 5 } }, Named).name, '5');
    assert.equal(parseInput<Named>({ name: { id: 'ord-7' } }, Named).name, 'ord-7');
    assert.equal(parseInput<Named>({ name: { id: 9n } }, Named).name, '9');
    for (const id of [{ id: 5 }, true, null, Number.NaN, ['5']]) {
      assert.ok(
        testTool.errorOf(() => parseInput({ name: { id } }, Named)) instanceof ValidationError,
      );
    }
  });
});

describe('the problems of one input', () => {
  test('[common-t1855] an absent value of a union that allows it is that member, the others untried', () => {
    class Note {
      @Field('leyyo.core.PlainText | undefined')
      text?: string;
      @Field('leyyo.core.Integer | null')
      count!: number | null;
      @Field('leyyo.core.Integer | leyyo.core.PlainText')
      either!: number | string;
    }
    const note = parseInput<Note>({ count: null, either: 'twelve' }, Note);
    assert.equal(note.text, undefined);
    assert.equal(note.count, null);
    assert.equal(note.either, 'twelve');
  });

  test('[common-t1918] a present scalar of an optional union is taken as it is, and converted only when it must be', () => {
    defineLiteral(['active', 'closed'] as const, 'test.hostile.Status', {
      alt: { open: 'active' },
    });
    class Note {
      @Field('number | undefined')
      count?: number;
      @Field('string | null')
      label!: string | null;
      @Field('boolean | undefined')
      flag?: boolean;
      @Field('test.hostile.Status | undefined')
      status?: string;
    }
    testMatch.same(
      parseInput<Note>({ count: 5, label: 'x', flag: false, status: 'closed' }, Note),
      { count: 5, label: 'x', flag: false, status: 'closed' },
    );
    // A value that is not the member as it is still takes the conversions of the trials.
    testMatch.same(
      parseInput<Note>({ count: '7', label: 'y', flag: 'true', status: 'open' }, Note),
      { count: 7, label: 'y', flag: true, status: 'active' },
    );
    const error = testTool.errorOf(() => parseInput({ count: 'many', label: 'z' }, Note));
    assert.ok(error instanceof ValidationError);
    testMatch.like(error.items, [{ path: '$.count' }]);
    // A union's trial checks the member as it is: a value the member must convert fails it.
    class Wrapper {
      @Field('Array<number | undefined> | leyyo.core.PlainText')
      item!: (number | undefined)[] | string;
    }
    const wrapped = testTool.errorOf(() => parseInput({ item: ['many', 'more'] }, Wrapper));
    assert.ok(wrapped instanceof ValidationError);
    testMatch.like(wrapped.items, [{ path: '$.item' }]);
    assert.equal(wrapped.items.length, 1);
  });

  test('[common-t1856] a union no member of which fits reports its own path, not a failed trial', () => {
    class Note {
      @Field('leyyo.core.Integer | undefined')
      count?: number;
    }
    const error = testTool.errorOf(() => parseInput({ count: { many: true } }, Note));
    assert.ok(error instanceof ValidationError);
    assert.equal(error.items.length, 1);
    const [first] = error.items;
    assert.ok(first instanceof TypeMismatchError);
    assert.equal(first.path, '$.count');
  });

  test('[common-t1468] a body with hundreds of thousands of wrong values stops at maxIssues', () => {
    class Grid {
      @Field('Array<Array<number>>')
      rows!: number[][];
    }
    const rows = Array.from({ length: 25 }, () => Array.from({ length: 10_000 }, () => 'x'));
    const started = performance.now();
    const error = testTool.errorOf(() => parseInput({ rows }, Grid));
    const elapsedMs = performance.now() - started;
    assert.ok(error instanceof ValidationError);
    assert.equal(error.items.length, 101);
    const last = error.items.at(-1);
    assert.ok(last instanceof TooManyIssuesError);
    assert.equal(last.limit, 100);
    assert.equal(last.path, '$');
    assert.ok(elapsedMs < 1_000, `took ${String(elapsedMs)} ms`);
    assert.ok(error.stack !== undefined && error.stack.length < 100_000);
    assert.doesNotThrow(() => JSON.stringify(error.toJSON()));
  });

  test('[common-t1469] maxIssues counts type problems and broken rules together, also per call', () => {
    class Tags {
      @Field('string[]')
      tags!: string[];
    }
    const error = testTool.errorOf(() =>
      parseInput({ tags: [1, 2, 3, 4, 5] }, Tags, { strict: true, maxIssues: 3 }),
    );
    assert.ok(error instanceof ValidationError);
    assert.deepEqual(
      error.items.map((item) => item.name),
      ['TypeMismatchError', 'TypeMismatchError', 'TypeMismatchError', 'TooManyIssuesError'],
    );
    const fewer = testTool.errorOf(() =>
      parseInput({ tags: [1, 2] }, Tags, { strict: true, maxIssues: 3 }),
    );
    assert.ok(fewer instanceof ValidationError);
    assert.equal(fewer.items.length, 2);
  });

  test('[common-t1470] a union still finds its member after a member with many problems', () => {
    class Either {
      @Field('number[] | string[]')
      values!: number[] | string[];
    }
    const values = Array.from({ length: 500 }, (_, index) => `v${String(index)}`);
    const read = parseInput<Either>({ values }, Either, { maxIssues: 3 });
    assert.equal(read.values.length, 500);
    assert.equal(read.values[499], 'v499');
  });

  test('[common-t1471] a MultipleError joins the stacks of its first five items and counts the rest', () => {
    const items = Array.from({ length: 40 }, (_, index) => new TypeError(`item ${String(index)}`));
    const stack = MultipleError.of(items).stack ?? '';
    assert.equal(stack.match(/Suppressed: /g)?.length, 5);
    assert.ok(stack.includes('    ... 35 more suppressed'));
    assert.equal(stack.includes('item 5'), false);
  });
});

describe('casts and 422 messages', () => {
  /** The messages of the items of the `ValidationError` that `run` throws. */
  function messagesOf(run: () => unknown): string[] {
    const error = testTool.errorOf(run);
    assert.ok(error instanceof ValidationError);
    return error.items.map((item) => item.message);
  }

  test('[common-t1859] a date is read strictly: no rollover, and a date-time without an offset is UTC', () => {
    const offCalendar = [
      '2020-02-30',
      '2021-02-29',
      '2020-13-01',
      '2020-00-10',
      '2020-01-01T24:00',
    ];
    for (const text of offCalendar) {
      const result = tryCast(text, 'date');
      assert.equal(result.ok, false, text);
      testMatch.like(result.error.items[0]?.params, { reason: 'not on the calendar' });
    }
    assert.equal(tryCast('2020-01-01T10:00+24:00', 'date').ok, false);
    testMatch.same(cast('2020-02-29', 'date'), new Date(Date.UTC(2020, 1, 29)));
    testMatch.same(cast('2020-01-01T10:00', 'date'), new Date('2020-01-01T10:00:00Z'));
    testMatch.same(cast('2020-01-01 10:00:30.25', 'date'), new Date('2020-01-01T10:00:30.250Z'));
    testMatch.same(cast('2020-01-01T10:00:00+0300', 'date'), new Date('2020-01-01T07:00:00Z'));
    testMatch.same(cast('2020-01-01t10:00:00-01:30', 'date'), new Date('2020-01-01T11:30:00Z'));
    testMatch.same(cast('2020-01-01t10:00z', 'date'), new Date('2020-01-01T10:00:00Z'));
    assert.equal(cast<Date>('0050-06-01', 'date').getUTCFullYear(), 50);
  });

  test('[common-t1860] a bigint text longer than 400 characters is refused before BigInt reads it', () => {
    assert.equal(cast(`-${'9'.repeat(399)}`, 'bigint'), -(10n ** 399n - 1n));
    const result = tryCast('9'.repeat(1_000_000), 'bigint');
    assert.equal(result.ok, false);
    testMatch.like(result.error.items[0]?.params, { reason: 'longer than 400 characters' });
  });

  test('[common-t1861] the top message of a type problem says why: an empty text, a list too long', () => {
    class Extras {
      @Field('leyyo.core.PlainText[]')
      extras!: string[];
    }
    assert.deepEqual(
      messagesOf(() => parseInput({ extras: ['a', '  '] }, Extras)),
      ['Expected leyyo.core.PlainText at $.extras[1], got string (empty)'],
    );
    assert.deepEqual(
      messagesOf(() => parseInput({ extras: ['a', 'b'] }, Extras, { maxItems: 1 })),
      ['Expected Array<…> at $.extras, got array (more than 1 items)'],
    );
    // Without a reason the sentence stays as it was; a translation has a text for each.
    const error = testTool.errorOf(() => parseInput({ extras: 5 }, Extras, { strict: true }));
    assert.ok(error instanceof ValidationError);
    const [item] = error.items;
    assert.ok(item instanceof TypeMismatchError);
    assert.equal(item.message, 'Expected Array<…> at $.extras, got number');
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: {
        'leyyo.core.TypeMismatchError': '{{path}} alanında {{expected}} bekleniyordu',
        'leyyo.core.TypeMismatchError#reason': '{{path}}: {{reason}}',
      },
    };
    const texts: ErrorI18nSource = { text: (key, locale) => translations[locale]?.[key] };
    const empty = testTool.errorOf(() => parseInput({ extras: [''] }, Extras));
    assert.ok(empty instanceof ValidationError);
    assert.equal(
      localizeError(empty.items[0] as TypeMismatchError, 'tr', texts),
      '$.extras[0]: empty',
    );
    assert.equal(localizeError(item, 'tr', texts), '$.extras alanında Array<…> bekleniyordu');
  });

  test('[common-t1862] the depth problem of a free object names the level where the limit was passed', () => {
    class Options {
      @Field('Record<string, unknown>')
      options!: Record<string, unknown>;
    }
    const body = { options: { a: nested(20, (inner) => ({ b: [inner] }), 'leaf') } };
    const [message] = messagesOf(() => parseInput(body, Options, { maxDepth: 6 }));
    assert.equal(
      message,
      'Expected unknown at $.options.a.b[0].b[0].b, got array (deeper than 6 levels)',
    );
  });

  test('[common-t1889] a free object keeps the limits of keys and items and refuses a key that sets a prototype', () => {
    class Payload {
      @Field('Record<string, unknown>')
      meta!: Record<string, unknown>;
      @Field('object | undefined')
      extra?: object;
    }
    const keys = Object.fromEntries(
      Array.from({ length: 5 }, (_, index) => [`k${String(index)}`, 1]),
    );
    testMatch.same(
      messagesOf(() => parseInput({ meta: { inner: keys } }, Payload, { maxKeys: 4 })),
      ['Expected unknown at $.meta.inner, got object (more than 4 keys)'],
    );
    testMatch.same(
      messagesOf(() => parseInput({ meta: { list: [1, 2, 3] } }, Payload, { maxItems: 2 })),
      ['Expected unknown at $.meta.list, got array (more than 2 items)'],
    );
    const polluting = JSON.parse(
      '{ "meta": { "a": { "__proto__": { "isAdmin": true } } }, "extra": { "constructor": { "prototype": {} } } }',
    ) as object;
    testMatch.same(
      messagesOf(() => parseInput(polluting, Payload)),
      [
        'Expected unknown at $.meta.a.__proto__, got object (a key that sets a prototype)',
        'Expected object at $.extra.constructor, got object (a key that sets a prototype)',
      ],
    );
    // A `constructor` that holds a text is plain data (a car's maker).
    const kept = parseInput<Payload>({ meta: { constructor: 'Ferrari' } }, Payload);
    assert.equal(kept.meta.constructor, 'Ferrari');
  });

  test('[common-t1866] a typed field takes as many levels as a free object; an absent optional one adds none', () => {
    @Fqn('test.hostile.Part')
    class Part {
      @Field('test.hostile.Part | undefined')
      part?: Part;
    }
    @Fqn('test.hostile.Order')
    class Order {
      @Field('test.hostile.Part')
      part!: Part;
    }
    @Fqn('test.hostile.Free')
    class Free {
      @Field('Record<string, unknown>')
      part!: Record<string, unknown>;
    }
    const parts = (levels: number): unknown => nested(levels, (inner) => ({ part: inner }), {});
    /** The messages of the parse, none when it passes. */
    const problems = (body: unknown, cls: AnyClass): string[] => {
      const error = testTool.errorOf(() => parseInput(body, cls, { maxDepth: 6 }));
      return error instanceof ValidationError ? error.items.map((i) => i.message) : [];
    };
    // `parts(n)`: n + 1 objects below the body, the innermost at a path of n + 1 segments.
    for (const levels of [3, 4, 5, 6]) {
      const typed = problems({ part: parts(levels) }, Order);
      const free = problems({ part: parts(levels) }, Free);
      assert.equal(typed.length, free.length, `levels ${String(levels)}`);
    }
    // 6 levels pass, the innermost `part` absent below them; a 7th object is too deep.
    assert.deepEqual(problems({ part: parts(5) }, Order), []);
    assert.equal(problems({ part: parts(6) }, Order).length, 1);
  });

  test('[common-t1863] PlainText says one line only when the rule asks for it', () => {
    class Named {
      @Field('leyyo.core.PlainText<{ min: 3, max: 20 }>')
      name!: string;
      @Field('leyyo.core.PlainText<{ min: 3, max: 20, singleLine: true }>')
      title!: string;
      @Field('leyyo.core.PlainText<{ min: 3, singleLine: true }>')
      note!: string;
    }
    assert.deepEqual(
      messagesOf(() => parseInput({ name: 'ab', title: 'a\nb', note: 'x' }, Named)),
      [
        'Must be a text of 3 to 20 characters',
        'Must be one line of 3 to 20 characters',
        'Must be one line of at least 3 characters',
      ],
    );
    assert.equal(
      checkRule(PlainText({ min: 3 }), 'ab')[0]?.message,
      'Must be a text of at least 3 characters',
    );
  });

  test('[common-t1842] the strings of a @Pii list or record are learnt as personal data', () => {
    class Contacts {
      @Field('leyyo.core.PlainText[]')
      @Pii()
      emails!: string[];
      @Field('Record<string, leyyo.core.PlainText>')
      @Pii({ mask: 'partial' })
      phones!: Record<string, string>;
      @Field('Set<leyyo.core.PlainText>')
      @Pii({ mask: 'full' })
      names!: Set<string>;
    }
    parseInput(
      {
        emails: ['ada@example.org', 'bo@example.org'],
        phones: { home: 'Home line A-1' },
        names: ['Ada Corvelli'],
      },
      Contacts,
    );
    for (const value of ['ada@example.org', 'bo@example.org', 'Home line A-1', 'Ada Corvelli']) {
      assert.equal(knownPii.has(value), true, value);
    }
  });

  test('[common-t1843] the response copy stops at 256 levels instead of overflowing the stack', async () => {
    class Echo {
      @Field('unknown')
      meta: unknown;
    }
    const echo = Object.assign(new Echo(), { meta: nested(4_000, (inner) => [inner], 'leaf') });
    const copies = [transform(echo, 'response')];
    if (!IS_DIST) {
      const { transformShared } = await import('../src/pipeline/output.ts');
      copies.push(transformShared(echo));
    }
    for (const copy of copies) {
      let level: unknown = (copy as Echo).meta;
      let depth = 1;
      while (Array.isArray(level)) {
        level = (level as unknown[])[0];
        depth++;
      }
      assert.equal(level, '[Deep]');
      assert.equal(depth, 256);
    }
    const shallow = Object.assign(new Echo(), { meta: nested(200, (inner) => [inner], 'leaf') });
    assert.equal(JSON.stringify(transform(shallow, 'response')).includes('[Deep]'), false);
  });

  test('[common-t1844] checkRule collects at most maxIssues violations', () => {
    const Short = defineValidator<number>({
      fqn: 'hostile-test.Short',
      message: 'At most {{max}}',
      check: (value, max) =>
        typeof value === 'string' && value.length > max ? { max } : undefined,
    });
    const items = Array.from({ length: 10_000 }, () => 'too long');
    assert.equal(checkRule(Short.items(1), items).length, 100);
    assert.equal(checkRule(Short.items(1), items, { maxIssues: 3 }).length, 3);
  });
});

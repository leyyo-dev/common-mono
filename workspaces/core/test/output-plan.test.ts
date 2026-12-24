import { beforeAll, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  cast,
  definePipe,
  REMOVE,
  defineView,
  defineValidator,
  defineEnum,
  defineLiteral,
  Dto,
  Expose,
  Field,
  Fqn,
  Secret,
  serialize,
  toNode,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import type * as PlanModule from '../src/pipeline/output-plan.ts';
import type * as OutputModule from '../src/pipeline/output.ts';

type ViewOptions = OutputModule.ViewOptions;

// Internal modules of the sources: the bundled dist/ (`npm run test:dist`) does not export them, and
// a copy of them loaded beside the bundle defines the core's decorators a second time. So they are
// loaded only in the tests of the sources, never by a static import.
const IS_DIST = process.env['LEYYO_TEST_MODE'] === 'dist';
let plan: typeof PlanModule;
let output: typeof OutputModule;

@Fqn('test.plan.Price')
@Dto()
class PlanPrice {
  @Field('leyyo.core.Integer')
  cents!: number;
  @Field('string | null')
  note!: string | null;
}

@Fqn('test.plan.Part')
@Dto()
class PlanPart {
  @Field('leyyo.core.PlainText')
  sku!: string;
  @Field('test.plan.Price | undefined')
  price?: PlanPrice;
  @Field('boolean[]')
  flags!: boolean[];
  @Field('number | undefined')
  weight?: number;
}

@Fqn('test.plan.Defaulted')
@Dto()
class PlanDefaulted {
  @Field('string')
  name!: string;
  @Field('number')
  count = 1;
}

@Fqn('test.plan.OptionalDefault')
@Dto()
class PlanOptionalDefault {
  @Field('string')
  name!: string;
  @Field('string | undefined')
  note?: string = 'none';
}

@Fqn('test.plan.Account')
@Dto()
class PlanAccount {
  @Field('string')
  name!: string;
  @Secret()
  @Field('string')
  password!: string;
}

const PlanView = defineView(true, 'test.plan.PlanView', 'short', 'full');

@Fqn('test.plan.Viewed')
@Dto()
class PlanViewed {
  @Field('string')
  name!: string;
  @Expose(true, 'full')
  @Field('string')
  detail!: string;
}

const Short = defineValidator({
  fqn: 'test.plan.Short',
  message: 'Too long',
  check: (value) => (String(value).length <= 3 ? undefined : {}),
});

@Fqn('test.plan.Checked')
@Dto()
class PlanChecked {
  @Field('string')
  @Short()
  code!: string;
}

const Upper = definePipe({
  fqn: 'test.plan.Upper',
  mode: 'response',
  transform: (value) => (typeof value === 'string' ? value.toUpperCase() : value),
});

const Hide = definePipe({
  fqn: 'test.plan.Hide',
  mode: 'response',
  transform: () => REMOVE,
});

const Boxed = definePipe({
  fqn: 'test.plan.Boxed',
  mode: 'response',
  transform: (value) => ({ value }),
});

@Fqn('test.plan.Piped')
@Dto()
class PlanPiped {
  @Field('string')
  @Upper()
  code!: string;
  @Field('string | undefined')
  @Hide()
  internal?: string;
  @Field('test.plan.Price | undefined')
  price?: PlanPrice;
}

@Fqn('test.plan.Boxing')
@Dto()
class PlanBoxing {
  @Field('string')
  @Boxed()
  code!: string;
}

@Fqn('test.plan.PipedNested')
@Dto()
class PlanPipedNested {
  @Field('test.plan.Price')
  @Upper()
  price!: PlanPrice;
}

@Fqn('test.plan.Page')
@Dto({ params: ['T'] })
class PlanPage<T> {
  @Field('T[]')
  items: T[] = [];
  @Field('number | undefined')
  total?: number;
  @Field('List<leyyo.core.PlainText> | undefined')
  actions?: string[];
}

const PlanStatusItems = ['active', 'paused', 'closed'] as const;
defineLiteral(PlanStatusItems, 'test.plan.Status', { alt: { open: 'active' } });

enum PlanLevel {
  Low = 1,
  High = 2,
}
defineEnum(PlanLevel, 'test.plan.Level');

@Fqn('test.plan.Typed')
@Dto()
class PlanTyped {
  @Field('test.plan.Status')
  status!: string;
  @Field('test.plan.Level | undefined')
  level?: PlanLevel;
  @Field("'a' | 'b' | 7")
  mark!: 'a' | 'b' | 7;
  @Field("'x' | null")
  only!: 'x' | null;
  @Field('date')
  at!: Date;
  @Field('date | undefined')
  until?: Date;
}

const DayOf = definePipe({
  fqn: 'test.plan.DayOf',
  mode: 'response',
  transform: (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : 'no date'),
});

@Fqn('test.plan.PipedDate')
@Dto()
class PlanPipedDate {
  @Field('date')
  @DayOf()
  at!: Date;
  @Field('test.plan.Status')
  @Upper()
  status!: string;
}

/** The body as the generic pipeline makes it. */
function generic(value: unknown, type: string, options: ViewOptions = {}): unknown {
  return serialize(output.transformShared(cast(value, type, { side: 'output' }), options));
}

/** The body as the plan makes it. */
function planned(value: unknown, type: string, options: ViewOptions = {}): unknown {
  return plan.outputPlan.body(value, toNode(type), options);
}

describe.skipIf(IS_DIST)('compiled output plans', () => {
  beforeAll(async () => {
    plan = await import('../src/pipeline/output-plan.ts');
    output = await import('../src/pipeline/output.ts');
  });

  test('[common-t1801] a value the plan answers gives the body of the pipeline, key order included', () => {
    const parts = [
      { sku: 'a', price: { cents: 5, note: null }, flags: [true], weight: 2 },
      { sku: 'b', flags: [] },
      { sku: 'c', price: { cents: 7, note: 'x' }, flags: [false, true], weight: undefined },
    ];
    for (const [value, type] of [
      [parts, 'test.plan.Part[]'],
      [parts[0], 'test.plan.Part'],
      [{ name: 'n', count: 3 }, 'test.plan.Defaulted'],
      ['text', 'string'],
    ] as const) {
      const plain = planned(value, type);
      assert.notEqual(plain, plan.NO_PLAN, type);
      assert.equal(JSON.stringify(plain), JSON.stringify(generic(value, type)), type);
    }
    assert.equal(PlanPrice.name + PlanPart.name, 'PlanPricePlanPart');
  });

  test('[common-t1919] a value that is its own plain form is answered as it is; the copy starts where it differs', () => {
    const same = [
      { sku: 'a', price: { cents: 5, note: null }, flags: [true], weight: 2 },
      { sku: 'b', flags: [] },
    ];
    assert.equal(planned(same, 'test.plan.Part[]'), same);
    const at = new Date('2026-12-14T08:00:00.000Z');
    for (const [label, other] of [
      // Keys in another order than the fields: the body keeps the order of the pipeline.
      ['order', { flags: [], sku: 'c' }],
      // A class instance: `JSON.stringify` might read more of it than its own keys.
      ['instance', Object.assign(Object.create({ kept: true }) as object, { sku: 'c', flags: [] })],
      // A nested value that differs: the copy reaches up to the list.
      ['nested', { sku: 'c', flags: [], price: { note: 'x', cents: 5 } }],
    ] as const) {
      const parts: unknown[] = [same[0], other, same[1]];
      const body = planned(parts, 'test.plan.Part[]') as unknown[];
      assert.notEqual(body, plan.NO_PLAN, label);
      assert.notEqual(body, parts, label);
      // The items before and after the one that differs are still not copied.
      assert.equal(body[0], same[0], label);
      assert.notEqual(body[1], other, label);
      assert.equal(body[2], same[1], label);
      assert.equal(JSON.stringify(body), JSON.stringify(generic(parts, 'test.plan.Part[]')), label);
    }
    // A field this answer leaves out, a date written as text, a list of another class.
    const account = { name: 'a', password: 'p' };
    const hidden = planned(account, 'test.plan.Account');
    assert.notEqual(hidden, account);
    testMatch.same(hidden, generic(account, 'test.plan.Account'));
    const dates = [at];
    assert.notEqual(planned(dates, 'date[]'), dates);
    class Listed extends Array<number> {}
    const listed = Listed.from([1, 2]);
    const answered = planned(listed, 'number[]');
    assert.notEqual(answered, listed);
    assert.equal(Object.getPrototypeOf(answered), Array.prototype);
  });

  test('[common-t1911] a list whose items alternate classes answers each with its own fields and secrets', () => {
    @Fqn('test.plan.Holder')
    @Dto()
    class PlanHolder {
      @Field('string')
      label!: string;
      @Field('test.plan.Account')
      account!: PlanAccount;
      @Field('test.plan.Price')
      price!: PlanPrice;
    }
    const items = [1, 2, 3].map((i) =>
      Object.assign(new PlanHolder(), {
        label: `h${String(i)}`,
        account: Object.assign(new PlanAccount(), { name: `a${String(i)}`, password: 'secret' }),
        price: Object.assign(new PlanPrice(), { cents: i, note: null }),
      }),
    );
    const body = planned(items, 'test.plan.Holder[]');
    testMatch.same(body, generic(items, 'test.plan.Holder[]'));
    testMatch.same(
      body,
      [1, 2, 3].map((i) => ({
        label: `h${String(i)}`,
        account: { name: `a${String(i)}` },
        price: { cents: i, note: null },
      })),
    );
  });

  test('[common-t1896] a generic DTO and a List are answered by the plan, as the pipeline answers them', () => {
    const parts = [
      { sku: 'a', flags: [true] },
      { sku: 'b', price: { cents: 5, note: null }, flags: [] },
    ];
    for (const [value, type] of [
      [{ items: parts, total: 2, actions: ['add'] }, 'test.plan.Page<test.plan.Part>'],
      [{ items: [], total: undefined }, 'test.plan.Page<test.plan.Part>'],
      [{ items: ['x', 'y'] }, 'test.plan.Page<string>'],
      [['a', 'b'], 'List<string>'],
    ] as const) {
      const plain = planned(value, type);
      assert.notEqual(plain, plan.NO_PLAN, type);
      assert.equal(JSON.stringify(plain), JSON.stringify(generic(value, type)), type);
    }
    // An item of the bound type that the plan does not answer leaves the whole body to the pipeline.
    assert.equal(
      planned({ items: [{ sku: 'a', flags: [], extra: 1 }] }, 'test.plan.Page<test.plan.Part>'),
      plan.NO_PLAN,
    );
    assert.equal(planned({ items: [] }, 'test.plan.Page'), plan.NO_PLAN);
    assert.equal(PlanPage.name, 'PlanPage');
  });

  test('[common-t1802] the plan leaves to the pipeline what it does not answer as the pipeline would', () => {
    for (const [value, type, options] of [
      // A conversion: a numeric text for an integer.
      [{ cents: '5', note: null }, 'test.plan.Price', {}],
      // A key that is no field, a field missing, a missing field with a default.
      [{ sku: 'a', flags: [], extra: 1 }, 'test.plan.Part', {}],
      [{ flags: [] }, 'test.plan.Part', {}],
      [{ name: 'n' }, 'test.plan.Defaulted', {}],
      // An empty text for an optional number: the lenient undefined takes it.
      [{ sku: 'a', flags: [], weight: '' }, 'test.plan.Part', {}],
      // null for an optional field whose class gives it a value.
      [{ name: 'n', note: null }, 'test.plan.OptionalDefault', {}],
      // A pipe that answers an object, a pipe on an object field.
      [{ code: 'a' }, 'test.plan.Boxing', {}],
      [{ price: { cents: 1, note: null } }, 'test.plan.PipedNested', {}],
      // A secret or hidden field of a wrong type: the pipeline refuses it before dropping it.
      [{ name: 'n', password: 5 }, 'test.plan.Account', {}],
      // A field read from the prototype (a polluted one), beside a key that is no field.
      [
        Object.assign(Object.create({ sku: 'a' }) as object, { extra: 1, flags: [] }),
        'test.plan.Part',
        {},
      ],
      // Not an object, not a list.
      ['a', 'test.plan.Part', {}],
      [{}, 'boolean[]', {}],
    ] as readonly (readonly [unknown, string, ViewOptions])[]) {
      assert.equal(planned(value, type, options), plan.NO_PLAN, JSON.stringify(value));
    }
    // A type it does not compile.
    assert.equal(planned(new Map([['a', 1]]), 'Map<string, number>'), plan.NO_PLAN);
    assert.equal(
      PlanDefaulted.name +
        PlanOptionalDefault.name +
        PlanAccount.name +
        PlanViewed.name +
        PlanChecked.name +
        PlanBoxing.name +
        PlanPipedNested.name,
      'PlanDefaultedPlanOptionalDefaultPlanAccountPlanViewedPlanCheckedPlanBoxingPlanPipedNested',
    );
  });

  test('[common-t1803] validators, response pipes, secrets, views and removed fields are answered by the plan as by the pipeline', () => {
    // An answer is cast without validators: a value that breaks one goes out as it is.
    for (const [value, type, options] of [
      [{ code: 'abcdef' }, 'test.plan.Checked', {}],
      [{ code: 'abc', internal: 'x', price: { cents: 2, note: 'n' } }, 'test.plan.Piped', {}],
      [{ name: 'n', password: 'p' }, 'test.plan.Account', {}],
      [{ name: 'n', detail: 'd' }, 'test.plan.Viewed', { view: 'full', viewSet: PlanView }],
      [{ name: 'n', detail: 'd' }, 'test.plan.Viewed', {}],
    ] as readonly (readonly [unknown, string, ViewOptions])[]) {
      const plain = planned(value, type, options);
      assert.notEqual(plain, plan.NO_PLAN, type);
      assert.equal(JSON.stringify(plain), JSON.stringify(generic(value, type, options)), type);
    }
    testMatch.same(planned({ code: 'abc', internal: 'x' }, 'test.plan.Piped'), { code: 'ABC' });
    testMatch.same(planned({ name: 'n', password: 'p' }, 'test.plan.Account'), { name: 'n' });
    assert.equal(PlanPiped.name, 'PlanPiped');
  });

  test('[common-t2120] null and an empty text of an optional value are answered by the plan, as the pipeline answers them', () => {
    const members = [
      'string',
      'leyyo.core.PlainText',
      'leyyo.core.Integer',
      'number',
      'boolean',
      'date',
      "'a' | 'b'",
      "'' | 'a'",
      'unknown',
      'string[]',
      'test.plan.Price',
      'test.plan.Status',
      'test.plan.Level',
    ];
    const answered: string[] = [];
    for (const member of members) {
      for (const type of [
        `${member} | undefined`,
        `${member} | null`,
        `${member} | null | undefined`,
      ]) {
        for (const value of [null, '', '  ']) {
          // As a value and as an item of a list, where an absent one is written as null.
          for (const [whole, wholeType] of [
            [value, type],
            [[value], `List<${type}>`],
          ] as const) {
            const plain = planned(whole, wholeType);
            if (plain === plan.NO_PLAN) {
              continue;
            }
            const label = `${JSON.stringify(whole)} as ${wholeType}`;
            assert.equal(JSON.stringify(plain), JSON.stringify(generic(whole, wholeType)), label);
            answered.push(label);
          }
        }
      }
    }
    for (const label of [
      'null as date | undefined',
      'null as leyyo.core.Integer | null | undefined',
      'null as test.plan.Price | undefined',
      '"" as string | undefined',
      '["  "] as List<leyyo.core.PlainText | undefined>',
    ]) {
      assert.ok(answered.includes(label), label);
    }
    // The row of a database: an empty column is left out, the objects beside it go out as they are.
    const rows = [
      { sku: 'a', price: null, flags: [], weight: null },
      { sku: 'b', flags: [true], weight: 2 },
    ];
    const body = planned(rows, 'test.plan.Part[]') as unknown[];
    testMatch.same(body, [{ sku: 'a', flags: [] }, rows[1]]);
    assert.equal(body[1], rows[1]);
    assert.equal(JSON.stringify(body), JSON.stringify(generic(rows, 'test.plan.Part[]')));
    // The `response` pipes run on the cast value, `undefined`, not on `null`.
    const piped = { code: 'a', internal: null, price: null };
    testMatch.same(planned(piped, 'test.plan.Piped'), generic(piped, 'test.plan.Piped'));
  });

  test('[common-t2013] the steps kept per view answer each view with its own fields, also for a list of two classes', () => {
    const viewed = { name: 'n', detail: 'd' };
    const full: ViewOptions = { view: 'full', viewSet: PlanView };
    // Alternated, so each answer reads what the one before it kept.
    for (let round = 0; round < 3; round++) {
      testMatch.same(planned(viewed, 'test.plan.Viewed', full), { name: 'n', detail: 'd' });
      testMatch.same(planned(viewed, 'test.plan.Viewed'), { name: 'n' });
      testMatch.same(planned(viewed, 'test.plan.Viewed', { view: 'short', viewSet: PlanView }), {
        name: 'n',
      });
    }
    const parts = [
      { sku: 'a', price: { cents: 5, note: null }, flags: [] },
      { sku: 'b', flags: [true] },
      { sku: 'c', price: { cents: 7, note: 'x' }, flags: [] },
    ];
    for (let round = 0; round < 2; round++) {
      assert.equal(
        JSON.stringify(planned(parts, 'test.plan.Part[]')),
        JSON.stringify(generic(parts, 'test.plan.Part[]')),
      );
    }
  });

  test('[common-t1804] an answer takes a text or a number that breaks PlainText or Integer, as it is', () => {
    const value = { sku: ' ', price: { cents: 2.5, note: null }, flags: [] };
    // The input refuses both; the answer keeps them (01b-02), through the plan and the pipeline.
    assert.throws(() => cast(value, 'test.plan.Part'));
    testMatch.same(generic(value, 'test.plan.Part'), value);
    testMatch.same(planned(value, 'test.plan.Part'), value);
    testMatch.same(generic({ sku: ' a ', flags: [] }, 'test.plan.Part'), { sku: ' a ', flags: [] });
  });

  test('[common-t1916] literals, enums, literal unions and dates are answered by the plan, as the pipeline answers them', () => {
    const at = new Date('2026-12-14T08:00:00.000Z');
    const items = [
      { status: 'active', level: PlanLevel.High, mark: 'a', only: 'x', at, until: at },
      { status: 'closed', mark: 7, only: null, at },
    ];
    for (const [value, type] of [
      [items, 'test.plan.Typed[]'],
      [items[1], 'test.plan.Typed'],
      ['paused', 'test.plan.Status'],
      [2, 'test.plan.Level'],
      [at, 'date'],
      // A response pipe sees the date as a `Date`, as `transform` gives it.
      [{ at, status: 'paused' }, 'test.plan.PipedDate'],
    ] as const) {
      const plain = planned(value, type);
      assert.notEqual(plain, plan.NO_PLAN, type);
      assert.equal(JSON.stringify(plain), JSON.stringify(generic(value, type)), type);
    }
    assert.equal(PlanTyped.name + PlanPipedDate.name, 'PlanTypedPlanPipedDate');
  });

  test('[common-t1917] a value of a literal, an enum or a date the pipeline would convert or refuse is left to it', () => {
    const at = new Date('2026-12-14T08:00:00.000Z');
    const base = { status: 'active', mark: 'a', only: 'x', at };
    for (const value of [
      // An alternative spelling, another case, a text of a numeric enum value.
      { ...base, status: 'open' },
      { ...base, status: 'ACTIVE' },
      { ...base, level: '2' },
      // Not a member of the literal union, a member of another type.
      { ...base, mark: 'c' },
      { ...base, mark: '7' },
      // A date as text or as a number, an invalid date.
      { ...base, at: '2026-12-14T08:00:00.000Z' },
      { ...base, at: at.getTime() },
      { ...base, at: new Date(Number.NaN) },
    ]) {
      assert.equal(planned(value, 'test.plan.Typed'), plan.NO_PLAN, JSON.stringify(value));
    }
  });
});

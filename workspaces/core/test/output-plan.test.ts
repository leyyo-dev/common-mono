import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  cast,
  defineValidator,
  Dto,
  Expose,
  Field,
  Fqn,
  Secret,
  serialize,
  toNode,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import { NO_PLAN, outputPlan } from '../src/pipeline/output-plan.ts';
import { transformShared, type ViewOptions } from '../src/pipeline/output.ts';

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

@Fqn('test.plan.Account')
@Dto()
class PlanAccount {
  @Field('string')
  name!: string;
  @Secret()
  @Field('string')
  password!: string;
}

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

/** The body as the generic pipeline makes it. */
function generic(value: unknown, type: string, options: ViewOptions = {}): unknown {
  return serialize(transformShared(cast(value, type, { side: 'output' }), options));
}

/** The body as the plan makes it. */
function planned(value: unknown, type: string, options: ViewOptions = {}): unknown {
  return outputPlan.body(value, toNode(type), options);
}

describe('compiled output plans', () => {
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
      assert.notEqual(plain, NO_PLAN, type);
      assert.equal(JSON.stringify(plain), JSON.stringify(generic(value, type)), type);
    }
    // The plan copies: the handler's objects are never the body.
    const body = planned(parts, 'test.plan.Part[]') as unknown[];
    assert.notEqual(body[0], parts[0]);
    testMatch.same(body[1], { sku: 'b', flags: [] });
    assert.equal(PlanPrice.name + PlanPart.name, 'PlanPricePlanPart');
  });

  test('[common-t1802] the plan leaves to the pipeline what it does not answer as the pipeline would', () => {
    for (const [value, type, options] of [
      // A conversion: a numeric text for an integer, an untrimmed text.
      [{ cents: '5', note: null }, 'test.plan.Price', {}],
      [{ sku: ' a ', flags: [] }, 'test.plan.Part', {}],
      // A key that is no field, a field missing, a missing field with a default.
      [{ sku: 'a', flags: [], extra: 1 }, 'test.plan.Part', {}],
      [{ flags: [] }, 'test.plan.Part', {}],
      [{ name: 'n' }, 'test.plan.Defaulted', {}],
      // null where undefined is allowed (a lenient undefined takes it), an empty text there.
      [{ sku: 'a', flags: [], weight: null }, 'test.plan.Part', {}],
      // A secret, a field of a view.
      [{ name: 'n', password: 'p' }, 'test.plan.Account', {}],
      [{ name: 'n', detail: 'd' }, 'test.plan.Viewed', { view: 'full', viewSet: true }],
      [{ name: 'n', detail: 'd' }, 'test.plan.Viewed', {}],
      // A field with a validator: the pipeline runs it, also on a value that passes.
      [{ code: 'abc' }, 'test.plan.Checked', {}],
      // Not an object, not a list.
      ['a', 'test.plan.Part', {}],
      [{}, 'boolean[]', {}],
    ] as readonly (readonly [unknown, string, ViewOptions])[]) {
      assert.equal(planned(value, type, options), NO_PLAN, JSON.stringify(value));
    }
    // A type it does not compile.
    assert.equal(planned(new Map([['a', 1]]), 'Map<string, number>'), NO_PLAN);
    assert.equal(
      PlanDefaulted.name + PlanAccount.name + PlanViewed.name + PlanChecked.name,
      'PlanDefaultedPlanAccountPlanViewedPlanChecked',
    );
  });
});

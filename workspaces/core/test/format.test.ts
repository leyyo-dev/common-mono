import { describe, expectTypeOf, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  DeveloperError,
  Email,
  ToEmail,
  ValidationError,
  defineFormat,
  ruleOf,
  type ValidatorSpec,
} from '@leyyo/core';

type EmailValue = string & { readonly brand: 'email' };
const email = defineFormat<EmailValue>({ validator: Email, pipe: ToEmail });

describe('[52.1] ToEmail', () => {
  test('[52.1.1] trims and lower-cases the domain, never the local part', () => {
    const spec = ruleOf(ToEmail())?.spec;
    assert.ok(spec !== undefined && 'transform' in spec);
    testMatch.same(email.parse('  Ali.Veli@Example.COM '), 'Ali.Veli@example.com');
  });

  test('[52.1.2] the email validator names it as its canonical pipe', () => {
    const spec = ruleOf(Email())?.spec as ValidatorSpec<unknown> | undefined;
    testMatch.same(spec?.canonical, 'leyyo.core.ToEmail');
  });
});

describe('[52.2] defineFormat', () => {
  test('[52.2.1] parse throws a ValidationError for a value that does not pass, or none', () => {
    assert.throws(() => email.parse('no-at-sign'), ValidationError);
    assert.throws(() => email.parse(undefined), ValidationError);
  });

  test('[52.2.2] of throws a developer error for a wrong value written in code', () => {
    assert.throws(
      () => email.of('no-at-sign'),
      testMatch.error({ code: 'leyyo.core.format.invalid-value' }),
    );
    assert.throws(() => email.of('no-at-sign'), DeveloperError);
    testMatch.same(email.of('a@b.co'), 'a@b.co');
  });

  test('[52.2.3] is answers whether a value is already in the canonical form', () => {
    assert.equal(email.is('a@b.co'), true);
    assert.equal(email.is('a@B.CO'), false);
    assert.equal(email.is(' a@b.co'), false);
    assert.equal(email.is(42), false);
  });

  test('[52.2.4] a format without a pipe checks the value as it is', () => {
    const plain = defineFormat<string>({ validator: Email });
    testMatch.same(plain.parse('a@B.CO'), 'a@B.CO');
  });
});

describe('[52.3] options of a rule without options', () => {
  test('[52.3.1] a validator defined without <O> takes no options', () => {
    expectTypeOf<Parameters<typeof Email>>().toEqualTypeOf<[options?: undefined]>();
    expectTypeOf<Parameters<typeof ToEmail>>().toEqualTypeOf<[options?: undefined]>();
  });
});

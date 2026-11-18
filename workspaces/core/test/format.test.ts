import { describe, expectTypeOf, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  DeveloperError,
  Dto,
  Email,
  Field,
  ToEmail,
  ValidationError,
  defineFormat,
  defineValidator,
  formatOf,
  formatPrimitiveOf,
  listFormats,
  parseInput,
  resolveType,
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

// Velo (`@leyyo/test-velo`): a rental's return time, a frame number and a branch's ledger number.
defineValidator({
  fqn: 'velo.rental.IsReturnTime',
  primitive: 'date',
  message: 'Must be a return time',
  check: (value) => (value instanceof Date ? undefined : {}),
});
const IsFrameNumber = defineValidator({
  fqn: 'velo.catalog.IsFrameNumber',
  message: 'Must be a frame number',
  check: (value) => (typeof value === 'string' && /^VF[0-9]{8}$/.test(value) ? undefined : {}),
});
defineValidator({
  fqn: 'velo.branches.IsLedgerNumber',
  primitive: 'bigint',
  message: 'Must be a ledger number',
  check: (value) => (typeof value === 'bigint' && value > 0n ? undefined : {}),
});

@Dto()
class RentalReturnDto {
  @Field('velo.rental.IsReturnTime') returnedAt!: Date;
  @Field('velo.branches.IsLedgerNumber') ledger!: bigint;
}

describe('[52.4] the primitive of a format', () => {
  test('[52.4.1] a format casts its wire form to its primitive: a date from ISO 8601, a bigint from text', () => {
    const input = parseInput<RentalReturnDto>(
      { returnedAt: '2026-11-19T08:30:00.000Z', ledger: '9007199254740993' },
      RentalReturnDto,
    );
    assert.ok(input.returnedAt instanceof Date);
    assert.equal(input.returnedAt.toISOString(), '2026-11-19T08:30:00.000Z');
    assert.equal(input.ledger, 9007199254740993n);
  });

  test('[52.4.2] a validator without a primitive named as a type is a developer error', () => {
    const noPrimitive = testMatch.error({ code: 'leyyo.core.format.no-primitive' });
    assert.throws(() => resolveType('velo.catalog.IsFrameNumber'), noPrimitive);
    assert.throws(() => formatPrimitiveOf('velo.catalog.IsFrameNumber'), noPrimitive);
    assert.throws(() => defineFormat<string>({ validator: IsFrameNumber }), noPrimitive);
  });

  test('[52.4.3] formatOf gives the primitive and the own GraphQL scalar; listFormats the formats', () => {
    testMatch.same(formatOf('leyyo.core.Email'), {
      fqn: 'leyyo.core.Email',
      primitive: 'string',
      scalar: {
        name: 'Email',
        specifiedBy: 'https://www.rfc-editor.org/rfc/rfc5321#section-4.1.2',
        description: 'An email address: a local part, @ and a domain in lower case',
      },
    });
    testMatch.same(formatOf('velo.rental.IsReturnTime'), {
      fqn: 'velo.rental.IsReturnTime',
      primitive: 'date',
    });
    assert.equal(formatOf('velo.catalog.Unknown'), undefined);
    const fqns = listFormats().map((f) => f.fqn);
    assert.ok(fqns.includes('velo.branches.IsLedgerNumber'));
    assert.ok(!fqns.includes('velo.catalog.IsFrameNumber'));
  });

  test('[52.4.4] an own scalar needs a primitive and a GraphQL name', () => {
    const invalid = testMatch.error({ code: 'leyyo.core.format.invalid-scalar' });
    assert.throws(
      () =>
        defineValidator({
          fqn: 'velo.catalog.IsSerial',
          message: 'Must be a serial',
          scalar: { name: 'Serial' },
          check: () => undefined,
        }),
      invalid,
    );
    assert.throws(
      () =>
        defineValidator({
          fqn: 'velo.catalog.IsSerial2',
          primitive: 'string',
          message: 'Must be a serial',
          scalar: { name: 'serial-number' },
          check: () => undefined,
        }),
      invalid,
    );
  });

  test('[52.4.5] a bigint is a decimal text in JSON Schema, as it is sent', () => {
    testMatch.same(
      resolveType('bigint').properties?.['json-schema']?.([], { direction: 'output' }),
      {
        type: 'string',
        pattern: '^-?[0-9]+$',
      },
    );
  });
});

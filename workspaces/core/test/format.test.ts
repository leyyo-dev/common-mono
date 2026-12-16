import { describe, expectTypeOf, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  arrayType,
  cast,
  DeveloperError,
  Dto,
  Email,
  Field,
  ToEmail,
  TypeCheckError,
  ValidationError,
  defineFormat,
  defineValidator,
  formatOf,
  formatPrimitiveOf,
  listFormats,
  parseInput,
  resolveType,
  toNode,
  ruleOf,
  type PipeUse,
  type ValidatorSpec,
} from '@leyyo/core';

type EmailValue = string & { readonly brand: 'email' };
const email = defineFormat<EmailValue>({ validator: Email, pipe: ToEmail });

describe('ToEmail', () => {
  test('[common-t613] trims and lower-cases the domain, never the local part', () => {
    const spec = ruleOf(ToEmail())?.spec;
    assert.ok(spec !== undefined && 'transform' in spec);
    testMatch.same(email.parse('  Ali.Veli@Example.COM '), 'Ali.Veli@example.com');
  });

  test('[common-t614] the email validator names it as its canonical pipe', () => {
    const spec = ruleOf(Email())?.spec as ValidatorSpec<unknown> | undefined;
    testMatch.same(spec?.canonical, 'leyyo.core.ToEmail');
  });
});

describe('defineFormat', () => {
  test('[common-t615] parse throws a ValidationError for a value that does not pass, or none', () => {
    assert.throws(() => email.parse('no-at-sign'), ValidationError);
    assert.throws(() => email.parse(undefined), ValidationError);
  });

  test('[common-t616] of throws a developer error for a wrong value written in code', () => {
    assert.throws(
      () => email.of('no-at-sign'),
      testMatch.error({ code: 'leyyo.core.format.invalid-value' }),
    );
    assert.throws(() => email.of('no-at-sign'), DeveloperError);
    testMatch.same(email.of('a@b.co'), 'a@b.co');
  });

  test('[common-t617] is answers whether a value is already in the canonical form', () => {
    assert.equal(email.is('a@b.co'), true);
    assert.equal(email.is('a@B.CO'), false);
    assert.equal(email.is(' a@b.co'), false);
    assert.equal(email.is(42), false);
  });

  test('[common-t618] a format without a pipe checks the value as it is', () => {
    const plain = defineFormat<string>({ validator: Email });
    testMatch.same(plain.parse('a@B.CO'), 'a@B.CO');
  });
});

describe('options of a rule without options', () => {
  test('[common-t619] a validator defined without <O> takes no options', () => {
    expectTypeOf<Parameters<typeof Email>>().toEqualTypeOf<[options?: undefined]>();
    // A pipe takes how its use differs (its mode) after its options.
    expectTypeOf<Parameters<typeof ToEmail>>().toEqualTypeOf<
      [options?: undefined, use?: PipeUse]
    >();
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
  @Field('velo.rental.IsReturnTime')
  returnedAt!: Date;
  @Field('velo.branches.IsLedgerNumber')
  ledger!: bigint;
}

describe('the primitive of a format', () => {
  test('[common-t620] a format casts its wire form to its primitive: a date from ISO 8601, a bigint from text', () => {
    const input = parseInput<RentalReturnDto>(
      { returnedAt: '2026-11-19T08:30:00.000Z', ledger: '9007199254740993' },
      RentalReturnDto,
    );
    assert.ok(input.returnedAt instanceof Date);
    assert.equal(input.returnedAt.toISOString(), '2026-11-19T08:30:00.000Z');
    assert.equal(input.ledger, 9007199254740993n);
  });

  test('[common-t621] a validator without a primitive named as a type is a developer error', () => {
    const noPrimitive = testMatch.error({ code: 'leyyo.core.format.no-primitive' });
    assert.throws(() => resolveType('velo.catalog.IsFrameNumber'), noPrimitive);
    assert.throws(() => formatPrimitiveOf('velo.catalog.IsFrameNumber'), noPrimitive);
    assert.throws(() => defineFormat<string>({ validator: IsFrameNumber }), noPrimitive);
  });

  test('[common-t622] formatOf gives the primitive and the own GraphQL scalar; listFormats the formats', () => {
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

  test('[common-t623] an own scalar needs a primitive and a GraphQL name', () => {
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

  test('[common-t624] a bigint is a decimal text in JSON Schema, as it is sent', () => {
    testMatch.same(
      resolveType('bigint').properties?.['json-schema']?.([], { direction: 'output' }),
      {
        type: 'string',
        pattern: '^-?[0-9]+$',
      },
    );
  });
});

@Dto()
class ContactInput {
  @Field('leyyo.core.Email')
  email!: string;
  @Field('leyyo.core.Email[]')
  copies: string[] = [];
}

describe('format types outside a DTO field', () => {
  test('[common-t1566] the whole input and the items of a list run the canonical pipe and the validator; a field is checked once', () => {
    const violationsOf = (work: () => unknown): unknown[][] => {
      try {
        work();
      } catch (e) {
        assert.ok(e instanceof ValidationError);
        return e.items.map((i) => [i.params['rule'], i.params['path']]);
      }
      return [];
    };
    testMatch.same(
      violationsOf(() => parseInput('not an address', 'leyyo.core.Email')),
      [['leyyo.core.Email', '$']],
    );
    testMatch.same(parseInput('  Ali@Example.COM ', 'leyyo.core.Email'), 'Ali@example.com');
    testMatch.same(
      violationsOf(() => parseInput(['a@b.co', 'bad'], 'leyyo.core.Email[]')),
      [['leyyo.core.Email', '$[1]']],
    );
    testMatch.same(parseInput([' A@B.CO'], 'leyyo.core.Email[]'), ['A@b.co']);
    testMatch.same(
      violationsOf(() => parseInput({ email: 'bad', copies: ['c@d.co', 'worse'] }, ContactInput)),
      [
        ['leyyo.core.Email', '$.email'],
        ['leyyo.core.Email', '$.copies[1]'],
      ],
    );
    testMatch.like(parseInput({ email: ' X@Y.CO', copies: [] }, ContactInput), {
      email: 'X@y.co',
    });
  });

  test('[common-t1604] an answer is not reshaped or failed by the formats in it', () => {
    // A stored row that breaks the format now (an address saved before the rule) must not turn
    // the whole list into a 500, and no answer is rewritten by the canonical pipe.
    const rows = [
      { email: 'X@Y.CO', copies: ['old address', ' A@B.CO'] },
      { email: 'ok@b.co', copies: [] },
    ];
    testMatch.same(cast(rows, arrayType(toNode(ContactInput)), { side: 'output' }), rows);
    testMatch.same(cast(['not an address'], 'leyyo.core.Email[]', { side: 'output' }), [
      'not an address',
    ]);
    // The input side still checks and reshapes them.
    assert.throws(() => parseInput(rows, arrayType(toNode(ContactInput))), ValidationError);
  });

  test('[common-t1605] a cast that breaks a format lists the broken rule with its path', () => {
    let error: unknown;
    try {
      cast(['a@b.co', 'bad'], 'leyyo.core.Email[]');
    } catch (e) {
      error = e;
    }
    // The abuse: a broken rule must never become an error without items (a bare 500).
    assert.ok(error instanceof TypeCheckError);
    testMatch.same(
      error.items.map((i) => [i.params['rule'], i.params['path']]),
      [['leyyo.core.Email', '$[1]']],
    );
  });
});

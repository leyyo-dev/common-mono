import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  DeveloperError,
  Field,
  fieldsOf,
  formatPrimitiveOf,
  parseType,
  unionMembers,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** The code of the developer error reading the type of a class's only field throws. */
function codeOf(cls: abstract new (...args: never[]) => unknown): string | undefined {
  const error = testTool.errorOf(() => fieldsOf(cls)[0]?.node);
  return error instanceof DeveloperError ? error.code : undefined;
}

describe('[55.1] members that hold each other', () => {
  test('[55.1.1] a format with its own primitive is a developer error', () => {
    class Contact {
      @Field('string | leyyo.core.Email') to!: string;
    }
    class Count {
      @Field('number | leyyo.core.Integer | undefined') n?: number;
    }
    assert.equal(codeOf(Contact), 'leyyo.core.type.held-member');
    assert.equal(codeOf(Count), 'leyyo.core.type.held-member');
    const error = testTool.errorOf(() => fieldsOf(Contact)[0]?.node);
    assert.ok(error instanceof DeveloperError);
    assert.ok(error.message.includes('leyyo.core.Email is part of string'));
  });

  test('[55.1.2] two spellings of one type are a developer error, also inside a list', () => {
    class Tags {
      @Field('Map<string, List<string> | string[]>') tags!: Map<string, string[]>;
    }
    assert.equal(codeOf(Tags), 'leyyo.core.type.held-member');
  });

  test('[55.1.3] different formats and different runtime types stay', () => {
    class Fine {
      @Field('leyyo.core.Email | leyyo.core.Url | string[] | Set<string>') value!: unknown;
    }
    assert.equal(codeOf(Fine), undefined);
  });

  test('[55.1.4] heldOf works on a type alone, with the primitives given', () => {
    const found = unionMembers.heldOf(parseType('string | com.acme.Iban | com.acme.Bic'), (name) =>
      name.startsWith('com.acme.') ? 'string' : undefined,
    );
    testMatch.same(found, {
      member: 'com.acme.Iban',
      holder: 'string',
      union: 'string | com.acme.Iban | com.acme.Bic',
      reason: 'format',
      rest: 'com.acme.Iban | com.acme.Bic',
    });
  });
});

describe('[55.2] primitives of formats', () => {
  test('[55.2.1] formatPrimitiveOf reads the validator of a format', () => {
    testMatch.same(
      ['leyyo.core.Integer', 'leyyo.core.PlainText', 'leyyo.core.Email', 'string'].map((n) =>
        formatPrimitiveOf(n),
      ),
      ['number', 'string', 'string', undefined],
    );
  });
});

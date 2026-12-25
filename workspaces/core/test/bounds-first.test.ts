import { describe, test } from 'vitest';
import {
  defineValidator,
  Field,
  parseInput,
  PlainText,
  ValidationError,
  type AnyClass,
  type RuleViolationError,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

/** The texts and lists the pattern rule ran on. */
const seen: unknown[] = [];

const sizeOf = (value: unknown): number =>
  typeof value === 'string' || Array.isArray(value) ? value.length : 0;

// The rules of @leyyo/rule-validator as the core meets them: known by their FQNs.
const MaxLength = defineValidator<number>({
  fqn: 'leyyo.rule.MaxLength',
  message: 'At most {{max}}',
  check: (value, max) => (sizeOf(value) <= max ? undefined : { max }),
});
const MaxItems = defineValidator<number>({
  fqn: 'leyyo.rule.MaxItems',
  message: 'At most {{max}} items',
  check: (value, max) => (sizeOf(value) <= max ? undefined : { max }),
});
const Matches = defineValidator<RegExp>({
  fqn: 'leyyo.rule.Matches',
  message: 'Must match',
  check: (value, pattern) => {
    seen.push(value);
    return typeof value === 'string' && pattern.test(value) ? undefined : {};
  },
});
/** A rule of a project that runs a pattern, and one that says its bound in its schema. */
const Slug = defineValidator({
  fqn: 'bounds-first.Slug',
  runsPattern: true,
  message: 'Must be a slug',
  check: (value) => {
    seen.push(value);
    return typeof value === 'string' && /^[a-z-]+$/.test(value) ? undefined : {};
  },
});
const Short = defineValidator({
  fqn: 'bounds-first.Short',
  message: 'Must be short and calm',
  properties: { 'json-schema': () => ({ maxLength: 5 }) },
  check: (value) =>
    typeof value === 'string' && value.length <= 5 && !value.includes('!') ? undefined : {},
});
const NoDigits = defineValidator({
  fqn: 'bounds-first.NoDigits',
  message: 'No digits',
  check: (value) => (typeof value === 'string' && !/\d/.test(value) ? undefined : {}),
});

/** The rules an input breaks, in the order they are told; what the patterns ran on. */
function run(cls: AnyClass, input: object): { readonly rules: string[]; readonly on: unknown[] } {
  seen.length = 0;
  let rules: string[] = [];
  try {
    parseInput(input, cls);
  } catch (e) {
    if (!(e instanceof ValidationError)) {
      throw e;
    }
    rules = e.items.map((v) => {
      const { path, rule } = (v as RuleViolationError).params;
      return `${String(path)} ${String(rule)}`;
    });
  }
  return { rules, on: [...seen] };
}

describe('the length and size rules of a field before its pattern rules', () => {
  test('[common-t2185] a text too long never reaches the pattern, whatever the order of the rules', () => {
    class BoundFirst {
      @Field('string')
      @MaxLength(5)
      @NoDigits()
      @Matches(/^[a-z]+$/)
      code!: string;
    }
    class PatternFirst {
      @Field('string')
      @Matches(/^[a-z]+$/)
      @NoDigits()
      @MaxLength(5)
      code!: string;
    }
    testMatch.same(run(BoundFirst, { code: 'ABC-123' }), {
      rules: ['$.code leyyo.rule.MaxLength', '$.code bounds-first.NoDigits'],
      on: [],
    });
    testMatch.same(run(PatternFirst, { code: 'ABC-123' }), {
      rules: ['$.code bounds-first.NoDigits', '$.code leyyo.rule.MaxLength'],
      on: [],
    });
    for (const cls of [BoundFirst, PatternFirst]) {
      testMatch.same(run(cls, { code: 'abc' }), { rules: [], on: ['abc'] });
    }
    testMatch.same(run(PatternFirst, { code: 'A1' }), {
      rules: ['$.code leyyo.rule.Matches', '$.code bounds-first.NoDigits'],
      on: ['A1'],
    });
  });

  test('[common-t2186] item by item: a long item stops its own pattern only, a list too big stops them all', () => {
    class Tags {
      @Field('string[]')
      @Matches.items(/^[a-z]+$/)
      @MaxLength.items(5)
      @MaxItems(3)
      tags!: string[];
    }
    testMatch.same(run(Tags, { tags: ['ABCDEF', 'B', 'c'] }), {
      rules: ['$.tags[1] leyyo.rule.Matches', '$.tags[0] leyyo.rule.MaxLength'],
      on: ['B', 'c'],
    });
    testMatch.same(run(Tags, { tags: ['a', 'B', 'c', 'd'] }), {
      rules: ['$.tags leyyo.rule.MaxItems'],
      on: [],
    });
  });

  test('[common-t2187] a bound a rule states in its schema counts, and only when it is the bound that broke', () => {
    class Post {
      @Field('string')
      @Slug()
      @Short()
      slug!: string;
      @Field('string | undefined')
      @Slug()
      @PlainText({ max: 5, singleLine: true })
      title?: string;
    }
    testMatch.same(run(Post, { slug: 'TOO-LONG' }), {
      rules: ['$.slug bounds-first.Short'],
      on: [],
    });
    // Short breaks on the `!`, not on its length: the pattern is told as before.
    testMatch.same(run(Post, { slug: 'A!' }), {
      rules: ['$.slug bounds-first.Slug', '$.slug bounds-first.Short'],
      on: ['A!'],
    });
    testMatch.same(run(Post, { slug: 'a', title: 'TOO-LONG' }), {
      rules: ['$.title leyyo.core.PlainText'],
      on: ['a'],
    });
  });
});

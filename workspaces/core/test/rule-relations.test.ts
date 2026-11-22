import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { DeveloperError, defineValidator, ruleRelations } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

describe('rule relations', () => {
  test('[common-t993] the core formats say what they cover', () => {
    const plain = ruleRelations.coverOf('leyyo.core.PlainText');
    testMatch.same([...plain.rules].sort(), ['leyyo.rule.NotEmpty', 'leyyo.rule.Trim']);
    assert.equal(plain.options.get('max'), 'leyyo.rule.MaxLength');
    assert.equal(ruleRelations.coverOf('leyyo.core.Integer').options.get('min'), 'leyyo.rule.Min');
  });

  test('[common-t994] a rule says what covers it and what it is the same as, in its spec', () => {
    defineValidator({
      fqn: 'com.test.rel.IsTrimmed',
      message: 'Must be trimmed',
      check: () => undefined,
      coveredBy: ['com.test.rel.Name'],
      sameAs: ['com.test.rel.NoSpaces'],
    });
    assert.ok(ruleRelations.coverOf('com.test.rel.Name').rules.has('com.test.rel.IsTrimmed'));
    // What covers one covers its equals too.
    assert.ok(ruleRelations.coverOf('com.test.rel.Name').rules.has('com.test.rel.NoSpaces'));
    assert.ok(ruleRelations.isSame('com.test.rel.NoSpaces', 'com.test.rel.IsTrimmed'));
  });

  test('[common-t995] relations of other packages are declared from outside; equality is transitive', () => {
    ruleRelations.equate('com.test.rel.A', 'com.test.rel.B');
    ruleRelations.equate('com.test.rel.B', 'com.test.rel.C');
    assert.ok(ruleRelations.isSame('com.test.rel.A', 'com.test.rel.C'));
    ruleRelations.cover('com.test.rel.Fmt', { rules: ['com.test.rel.C'] });
    assert.ok(ruleRelations.coverOf('com.test.rel.Fmt').rules.has('com.test.rel.A'));
    // The format's equals cover the same.
    ruleRelations.equate('com.test.rel.Fmt2', 'com.test.rel.Fmt');
    assert.ok(ruleRelations.coverOf('com.test.rel.Fmt2').rules.has('com.test.rel.B'));
  });

  test('[common-t996] an option that stands for two rules is a developer error', () => {
    ruleRelations.cover('com.test.rel.Opt', { options: { max: 'com.test.rel.Max' } });
    const error = testTool.errorOf(() => {
      ruleRelations.cover('com.test.rel.Opt', { options: { max: 'com.test.rel.Other' } });
    });
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.rule-relations.conflict');
  });
});

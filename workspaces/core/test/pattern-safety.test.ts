import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { patternSafety } from '@leyyo/core';

describe('patternSafety', () => {
  test('[common-t1975] passes the patterns of everyday code', () => {
    for (const pattern of [
      '^[a-z]+(-[a-z]+)*$',
      '^\\d{1,3}(\\.\\d{1,3}){3}$',
      '^[^@\\s]+@[^@\\s]+$',
      '^\\d+\\.?\\d*$',
      '^[A-Z]{2}\\d{2}[A-Z0-9]{1,30}$',
      /^(?:[a-z0-9]+\.)*[a-z]{2,}$/i,
      '^(\\+|-)?\\d+$',
      '(?<year>\\d{4})-(?<month>\\d{2})',
      'abc',
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, String(pattern));
    }
  });

  test('[common-t1976] refuses the shapes of catastrophic backtracking', () => {
    for (const pattern of [
      '^(a+)+$',
      '^(\\w+\\s?)*$',
      '((ab)+)+x',
      '(a*)*b',
      '^(a|ab)*c$',
      '^(\\d|\\w)+$',
      '(x+x+)+y',
      /^(A+)+$/i,
      '^([a-z]{1,20}){1,20}$',
      /(\p{L}+-?)*/u,
      '^(a+)\\1$',
      '(?=(a+)+)b',
    ]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, String(pattern));
    }
  });

  test('[common-t1977] leaves a text that is no expression to whoever compiles it', () => {
    assert.equal(patternSafety.problemOf('(a'), undefined);
    assert.match(patternSafety.problemOf('(a+)+') ?? '', /nested repeats/);
  });
});

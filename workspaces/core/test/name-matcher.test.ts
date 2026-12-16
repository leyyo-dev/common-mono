import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { nameMatcher } from '../src/index.ts';

describe('nameMatcher', () => {
  test('[common-t1965] a name matches itself, a prefix.* itself and what is below it over whole parts, * everything', () => {
    assert.equal(nameMatcher.matches('velo.shop.Order', 'velo.shop.Order'), true);
    assert.equal(nameMatcher.matches('velo.shop.Order', 'velo.shop.OrderLine'), false);
    assert.equal(nameMatcher.matches('velo.shop.*', 'velo.shop'), true);
    assert.equal(nameMatcher.matches('velo.shop.*', 'velo.shop.Order'), true);
    assert.equal(nameMatcher.matches('velo.shop.*', 'velo.shopping.Cart'), false);
    assert.equal(nameMatcher.matches('*', 'anything'), true);
    // A bare `.*` has no prefix and matches nothing.
    assert.equal(nameMatcher.matches('.*', '.x'), false);
    assert.equal(nameMatcher.matchesAny(['a.*', 'b.C'], 'b.C'), true);
    assert.equal(nameMatcher.matchesAny(['a.*', 'b.C'], 'c.D'), false);
    assert.equal(nameMatcher.matchesAny([], 'c.D'), false);
  });

  test('[common-t1966] the most specific pattern wins: the name, then the longest prefix, then *; the first wins a tie', () => {
    const rules = [
      { key: '*', level: 'info' },
      { key: 'velo.*', level: 'warn' },
      { key: 'velo.shop.*', level: 'debug' },
      { key: 'velo.shop.Order', level: 'trace' },
    ];
    const keyOf = (r: { key: string }): string => r.key;
    assert.equal(nameMatcher.best(rules, 'velo.shop.Order', keyOf)?.level, 'trace');
    assert.equal(nameMatcher.best(rules, 'velo.shop.Cart', keyOf)?.level, 'debug');
    assert.equal(nameMatcher.best(rules, 'velo.billing.Invoice', keyOf)?.level, 'warn');
    assert.equal(nameMatcher.best(rules, 'other.X', keyOf)?.level, 'info');
    assert.equal(nameMatcher.best(rules.slice(1), 'other.X', keyOf), undefined);
    const tied = [
      { key: 'a.*', level: 'first' },
      { key: 'a.*', level: 'second' },
    ];
    assert.equal(nameMatcher.best(tied, 'a.B', keyOf)?.level, 'first');
    assert.ok(nameMatcher.rank('a.B', 'a.B') > nameMatcher.rank('a.*', 'a.B'));
    assert.equal(nameMatcher.rank('*', 'a.B'), 0);
    assert.equal(nameMatcher.rank('b.*', 'a.B'), -1);
  });

  test('[common-t1967] an include and an exclude list: the most specific decides, an exclusion wins a tie, no match is not chosen', () => {
    assert.equal(nameMatcher.isChosen('velo.shop.Order', ['velo.*'], ['velo.shop.*']), false);
    assert.equal(
      nameMatcher.isChosen('velo.shop.Order', ['velo.shop.Order'], ['velo.shop.*']),
      true,
    );
    assert.equal(nameMatcher.isChosen('velo.shop.Order', ['velo.*'], ['velo.*']), false);
    assert.equal(nameMatcher.isChosen('velo.shop.Order', ['*'], []), true);
    assert.equal(nameMatcher.isChosen('velo.shop.Order', [], ['*']), false);
    assert.equal(nameMatcher.isChosen('velo.shop.Order', ['other.*'], []), false);
  });
});

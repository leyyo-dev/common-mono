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
      '^(a|aa)*c$',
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

  test('[common-t2192] refuses a repeat that reads a text in two ways, wherever its characters stand', () => {
    for (const pattern of [
      '^(.*,)*$',
      '^(\\w+\\d)+$',
      '^(a+){20}$',
      '^(?:[^\\n]+;\\s*)*$',
      '^(a{1,3}){20}$',
      '^((a|b)c|[ab]c)*$',
      '^(\\s*\\w+\\s*)*$',
      '^(\\d{2}|\\d{3})*$',
      '(?=(.*,)*x)y',
      '^(x(y+){20})$',
      '^(a?){40}$',
    ]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, pattern);
    }
  });

  test('[common-t2193] passes repeats that read every text in one way', () => {
    for (const pattern of [
      '^([^,]*,)*$',
      '^(\\w+ \\d)+$',
      '^(?:[0-9a-f]{2}){16}$',
      '^([a-f0-9]{20}){2,}$',
      '^(?:[A-Z0-9]{4} ?){3,8}[A-Z0-9]{1,4}$',
      '^(?:\\d{4}-){3,}\\d{4}$',
      '^(?:"[^"]*"|[^",]*)(?:,(?:"[^"]*"|[^",]*))*$',
      '^(?:[^"\\\\]|\\\\.)*$',
      '^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$',
      '^(?:%[0-9a-f]{2}|[\\w.~-])+$',
      '^(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)(?:\\.(?!$)|$)){4}$',
      '^(\\d+){1,3}$',
      '^(?:.{1,200}\\n)*$',
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, pattern);
    }
  });

  test('[common-t2194] answers fast on hostile patterns too, and refuses what it cannot tell', () => {
    const words = Array.from({ length: 300 }, (_, index) => `w${String(index).padStart(4, '0')}`);
    // A long list of words is ordinary; the others are made to make the check itself slow.
    assert.equal(
      patternSafety.problemOf(`^(?:${words.join('|')})(?:,(?:${words.join('|')}))*$`),
      undefined,
    );
    const hostile = [
      `${'('.repeat(1_000)}a${')+'.repeat(1_000)}`,
      `(${'a?'.repeat(3_000)}b)*`,
      `(${'(a|b)'.repeat(2_000)}c)*`,
      `(${'(?:a{1,50}b{1,50}){1,50}'.repeat(5)}c)*`,
      `(${Array.from({ length: 3_000 }, () => 'a').join('|')})*`,
      `(${'x*y*'.repeat(1_500)}z)*`,
      `${'(?:'.repeat(90)}a*b${')*c'.repeat(90)}`,
    ];
    for (const pattern of hostile) {
      const startedAt = performance.now();
      patternSafety.problemOf(pattern);
      const took = performance.now() - startedAt;
      assert.ok(took < 1_000, `${pattern.slice(0, 40)} took ${String(took)} ms`);
    }
  });

  test('[common-t2201] reads classes, cases and inline flags as JavaScript does', () => {
    for (const pattern of [
      '^([^]*,)*$',
      '^(?:[^]|a)*$',
      /^(é|É)+$/i,
      /^(ß|ẞ)+$/iu,
      /^(k|\u212a)+$/iu,
      /^(ς|Σ)+$/i,
      '^(?i:a|A)+$',
      '^(?i:(a|b)|A)+$',
      '^(?:(?s:.)|\\n)+$',
      /^(?:[^\p{L}]|,)+$/u,
      /^(?:[^\p{L}]|[é])+$/u,
    ]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, String(pattern));
    }
    for (const pattern of [
      '^(?:[]a|a)+$',
      '^(é|É)+$',
      /^(k|\u212a)+$/i,
      '^(?i:a)(?:a|A)+$',
      '^(?-i:a|A)+$',
      '^(?i:a|b)+(?:c|C)+$',
      /^(?:[^\n]|\n)+$/i,
      /^(?:é|e)+$/iu,
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, String(pattern));
    }
  });

  test('[common-t2202] counts inside counts multiply', () => {
    for (const pattern of [
      '^((a+){5}){5}$',
      '^(((a+){3}){3}){3}$',
      '^((a|a){10}){10}$',
      '^((a+){3}){3}$',
      '^(a{0,10}){10}$',
    ]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, pattern);
    }
    for (const pattern of [
      '^(?:x(?:(a|a){4}y){4})$',
      '^\\d{1,4}(?:[ -]?\\d{1,4}){1,4}$',
      '^(?:(?:[0-9a-f]{2}){2}:){7}[0-9a-f]{4}$',
      '^(?:(?:[a-z]{1,5} ){1,5}\\n){1,5}$',
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, pattern);
    }
  });

  test('[common-t2203] an end of the text ends the repeat, and a guard before a character counts', () => {
    for (const pattern of [
      /^(?:[a-z0-9]{1,8}(?:-|$)){1,16}$/i,
      /^(?:[a-z0-9]+(?:-|$))+$/,
      /^(?:(?:^|,)\w+)*$/,
      /^(?:--(?:(?!-->)[\s\S])*-->)+$/,
      /^(?:<!--(?:(?!-->)(?:.|\n))*-->)*$/,
      /^(?:"(?:(?!")[^\\])*")+$/,
      /^(?:\s|--[^\n]*\n|\/\*(?:[^*]|\*(?!\/))*\*\/)*x/,
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, String(pattern));
    }
    for (const pattern of [
      // With `m` the end of a line is inside the text.
      /^(?:[a-z\n]+(?:-|$))+$/m,
      // The guard forbids another text than the one that ends the repeat.
      /^(?:--(?:(?!==>)[\s\S])*-->)+$/,
      /^(?:--(?:(?!-->x)[\s\S])*-->)+$/,
      /^(?:--(?:(?=-->)?[\s\S])*-->)+$/,
      /^(?:(?!b)a|a)+$/,
      /^(?:\s|\/\*(?:[^*]|\*(?!x))*\*\/)*x/,
      // Of a property only ASCII is known, so such a guard proves nothing.
      /^(?:(?!\p{L})[^]|–)+$/u,
    ]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, String(pattern));
    }
  });

  test('[common-t2204] a property class and the punctuation outside it are apart', () => {
    for (const pattern of [
      /^\p{L}+(?:[ '-]\p{L}+)*$/u,
      /^\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)*$/u,
      /^(?:[\p{L}\d]+[.,])*$/u,
      /^(?:[^\p{L}]+a)*$/u,
      /^\p{L}+(?:-\p{L}+)*$/iu,
      /^[\p{L}--[a-z]]+(?:-[\p{L}--[a-z]]+)*$/v,
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, String(pattern));
    }
    for (const pattern of [/^(\p{Ll}|a)+$/u, /^(\p{L}|é)+$/u, /^(?:\p{L}+\p{Lu})+$/u]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, String(pattern));
    }
  });

  test('[common-t2205] the comparison of many alternatives stays within the budget', () => {
    const far = Array.from(
      { length: 10_000 },
      (_, index) => `\\u${(0x1000 + index).toString(16)}x`,
    ).join('|');
    for (const pattern of [
      `^(?:${far})*$`,
      `^(?:${'a*b*'.repeat(10_000)})*$`,
      `^(?:${'\\p{L}[^é]'.repeat(10_000)})*$`,
      `^${'[^é]'.repeat(10_000)}$`,
      Array.from({ length: 10_000 }, (_, index) => `[^\\u${(0x1000 + index).toString(16)}]`).join(
        '',
      ),
    ]) {
      const startedAt = performance.now();
      patternSafety.problemOf(
        pattern.includes('p{') ? new RegExp(pattern, 'iu') : new RegExp(pattern, 'i'),
      );
      const took = performance.now() - startedAt;
      assert.ok(took < 1_000, `${pattern.slice(0, 40)} took ${String(took)} ms`);
    }
  });

  test('[common-t2208] a repeat with a count is refused when one text takes long, not by its count', () => {
    for (const pattern of [
      '^\\+?(?:\\d{1,4}[ -]?){2,8}$',
      '^(?:[A-Z0-9]{1,4} ?){1,9}$',
      '^(?:[a-z]{1,30} ?){1,4}$',
      "^(?:[A-Za-z'-]{1,40} ?){1,4}$",
      '^(\\d+,?){3}$',
      '^(?:x(?:a+y){20})$',
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, pattern);
    }
    for (const pattern of [
      '^(\\d+,?){10}$',
      '^(\\d+,?){8}$',
      '^((a+){3}){3}$',
      '^(?:[A-Z0-9]{1,4} ?){1,20}$',
      '^(a?){30}$',
      // The text that takes long is not one character again and again, and not a first of a range.
      '^(?:(?:(?!ab)[^])*(?=a)[ab]a[bc]){1,12}!$',
      '^foo(?:\\d{1,5}){1,20}bar$',
      '^(?:(?:\\w|\\d){1,20},){2,8}$',
      // Fails only at two characters that no part takes in a row.
      '^(?:(?:c|[bc]+)[^a][bc]*){1,4}$',
    ]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, pattern);
    }
  });

  test('[common-t2209] repeats side by side count together', () => {
    assert.ok(patternSafety.problemOf(`^${'(?:a?){10}'.repeat(3)}a{10}$`) !== undefined);
    assert.ok(patternSafety.problemOf(`^${'(a|a)'.repeat(30)}$`) !== undefined);
    assert.equal(patternSafety.problemOf('^\\d+\\.?\\d*$'), undefined);
    assert.equal(patternSafety.problemOf(`^${'(a|b)'.repeat(30)}$`), undefined);
  });

  test('[common-t2210] a guard and the end of the text count in what a repeat reads', () => {
    for (const pattern of [
      '^(?:(?!b)[^c]|[bc])*$',
      '^(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)(?:\\.(?!$)|$)){4}$',
      '^(?:a[ab]|[ab]bc)*$',
    ]) {
      assert.equal(patternSafety.problemOf(pattern), undefined, pattern);
    }
    assert.ok(patternSafety.problemOf('^(?:(?!b)[^c]|[abc])*$') !== undefined);
  });

  test('[common-t2216] a pattern that may match nothing is weighed by the places before its match', () => {
    for (const pattern of [
      '(?:\\d+,?){0,5}$',
      '(?:\\d*){0,5}$',
      '(?:\\w+ ?){0,4}$',
      '(?:\\s*,?\\s*){0,3}$',
    ]) {
      assert.ok(patternSafety.problemOf(pattern) !== undefined, pattern);
    }
    for (const pattern of ['(?:\\d+,?){0,2}$', '(?:\\d?){0,20}$', '\\s*$', '(?:=.+)?(?:\\s*)$']) {
      assert.equal(patternSafety.problemOf(pattern), undefined, pattern);
    }
  });

  test('[common-t2217] an expression too large to weigh is refused, and soon', () => {
    for (const pattern of [
      '(a|a){2}'.repeat(2_000),
      '(a|a){2}'.repeat(20_000),
      `(?:(?!${'a'.repeat(18_000)}).)*x`,
      'a'.repeat(20_001),
    ]) {
      const startedAt = performance.now();
      const problem = patternSafety.problemOf(pattern);
      const took = performance.now() - startedAt;
      assert.match(problem ?? '', /too large/, pattern.slice(0, 40));
      assert.ok(took < 2_000, `${pattern.slice(0, 40)} took ${String(took)} ms`);
    }
    // As long as the longest patterns in use.
    assert.equal(patternSafety.problemOf(`^(?:${'[a-z]{2}x|'.repeat(700)}-)$`), undefined);
  });
});

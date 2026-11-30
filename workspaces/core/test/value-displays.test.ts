import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { cast, defineEnum, defineLiteral, getFqn, valueDisplays } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

// leyyo-define:literal
const ITEMS = ['TR', 'DE', 'FR'] as const;
/** A country shown with a flag. */
type Country = (typeof ITEMS)[number];
const CountryItems: readonly [Country, ...Country[]] = ITEMS;

defineLiteral(CountryItems, 'value.displays.Country', {
  display: {
    TR: { icon: 'flag-tr', color: '#ffffff', bgColor: '#e30a17' },
    DE: { url: 'https://example.com/de' },
  },
});

enum Priority {
  Low = 1,
  High = 2,
}
defineEnum(Priority, 'value.displays.Priority', { display: { 2: { color: '#d32f2f' } } });

describe('display fields of literal and enum values', () => {
  test('[common-t1584] keeps the display fields of a literal, read by the list or by its FQN', () => {
    assert.equal(getFqn(CountryItems), 'value.displays.Country');
    const byList = valueDisplays.of(CountryItems);
    assert.ok(byList !== undefined);
    assert.equal(valueDisplays.of('value.displays.Country'), byList);
    testMatch.same([...byList.keys()], ['TR', 'DE']);
    testMatch.same(valueDisplays.find(CountryItems, 'TR'), {
      icon: 'flag-tr',
      color: '#ffffff',
      bgColor: '#e30a17',
    });
    assert.equal(valueDisplays.find(CountryItems, 'FR'), undefined);
    assert.ok(Object.isFrozen(valueDisplays.find(CountryItems, 'DE')));
    // The display fields change nothing of the type.
    testMatch.same(cast(['TR'], 'value.displays.Country[]'), ['TR']);
  });

  test('[common-t1585] keeps the display fields of an enum by the text of a numeric value', () => {
    testMatch.same(valueDisplays.find(Priority, Priority.High), { color: '#d32f2f' });
    testMatch.same(valueDisplays.find('value.displays.Priority', '2'), { color: '#d32f2f' });
    assert.equal(valueDisplays.find(Priority, Priority.Low), undefined);
  });

  test('[common-t1586] has none for a definition without display, with an empty one, or for an unknown FQN', () => {
    const plain = ['a', 'b'] as const;
    defineLiteral(plain, 'value.displays.Plain');
    const empty = ['a', 'b'] as const;
    defineLiteral(empty, 'value.displays.Empty', { display: {} });
    assert.equal(valueDisplays.of(plain), undefined);
    assert.equal(valueDisplays.of(empty), undefined);
    assert.equal(valueDisplays.of('value.displays.Missing'), undefined);
    assert.equal(valueDisplays.find('value.displays.Missing', 'a'), undefined);
  });

  test('[common-t1587] refuses a display key that is not a value, an unknown field and a field that is not a text, before defining anything', () => {
    assert.equal(
      testTool.codeOf(() => {
        defineLiteral(['a', 'b'], 'value.displays.Typo', {
          display: { c: { icon: 'x' } } as never,
        });
      }),
      'leyyo.core.display.unknown-value',
    );
    assert.equal(
      testTool.codeOf(() => {
        defineEnum({ A: 'a' }, 'value.displays.Field', {
          display: { a: { colour: 'red' } as never },
        });
      }),
      'leyyo.core.display.unknown-field',
    );
    assert.equal(
      testTool.codeOf(() => {
        defineLiteral(['a'], 'value.displays.Blank', { display: { a: { icon: ' ' } } });
      }),
      'leyyo.core.display.invalid-field',
    );
    assert.equal(
      testTool.codeOf(() => {
        defineLiteral(['a'], 'value.displays.NotObject', { display: { a: 'flag' as never } });
      }),
      'leyyo.core.display.invalid-field',
    );
    // A refused definition registers nothing, so the FQN can still be defined.
    const typo = ['a', 'b'] as const;
    defineLiteral(typo, 'value.displays.Typo', { display: { a: { icon: 'x' } } });
    testMatch.same(valueDisplays.find(typo, 'a'), { icon: 'x' });
  });
});

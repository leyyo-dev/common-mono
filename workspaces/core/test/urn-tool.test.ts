import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { DeveloperError, setFqn, urnTool } from '../src/index.ts';
import { testMatch } from '../src/testing/index.ts';

describe('urnTool', () => {
  test('[common-t1814] a URN is the FQN joined with colons and its parts, a colon inside a part is encoded, and it reads back', () => {
    setFqn({ kind: 'order' }, 'velo.shop.Order');
    assert.equal(urnTool.of('velo.shop.Order', 42), 'velo:shop:Order:42');
    assert.equal(urnTool.of('velo.shop.Flag', false), 'velo:shop:Flag:0');
    const at = new Date('2026-12-11T10:00:00.000Z');
    const urn = urnTool.of('velo.shop.Order', 'a:b', 7n, true, at, 'x?y#z%');
    // No raw colon inside a part: a colon is always a break between segments.
    assert.equal(urn, `velo:shop:Order:a%3Ab:7:1:${String(at.getTime())}:x%3Fy%23z%25`);
    testMatch.same(urnTool.partsOf(urn, 'velo.shop.Order'), [
      'a:b',
      '7',
      '1',
      String(at.getTime()),
      'x?y#z%',
    ]);
    assert.equal(urnTool.partsOf(urn, 'velo.shop.Product'), undefined);
    assert.equal(urnTool.partsOf('velo:shop:Order:%E0', 'velo.shop.Order'), undefined);
    testMatch.same(urnTool.parse('velo:shop:Order:42'), { fqn: 'velo.shop.Order', parts: ['42'] });
    assert.equal(urnTool.parse('velo:shop:Unknown:42'), undefined);
    assert.throws(() => urnTool.of('velo..Order', 1), DeveloperError);
  });
});

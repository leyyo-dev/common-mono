import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { asl } from '@leyyo/core';
import { httpPrefer } from '@leyyo/common-http';

describe('Prefer', () => {
  test('[common-t1744] a package reads a preference and says it applied it, without the server', () => {
    asl.run('http', () => {
      httpPrefer.fromInbound({ Prefer: 'view=card, respond-async' });
      assert.equal(httpPrefer.valueOf('view'), 'card');
      assert.equal(httpPrefer.has('respond-async'), true);
      assert.equal(httpPrefer.applied, undefined);
      httpPrefer.apply('view');
      httpPrefer.apply('return');
      assert.equal(httpPrefer.applied, 'view=card');
    });
    assert.equal(httpPrefer.valueOf('view'), undefined);
  });
});

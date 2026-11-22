import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import { getFqn, stereotypes } from '@leyyo/core';
import en from '../src/assets/i18n/en.json' with { type: 'json' };

// Every literal and every error class of leyyo/core has its en text (the leyyo `txt` rule).
const texts = en as Record<string, Record<string, string> | undefined>;
const PREFIX = 'leyyo.core.';

describe('en texts', () => {
  test('[common-t1077] every value of every literal of the core has a text, and nothing else', () => {
    const literals = stereotypes.list('literal').filter((e) => e.name.startsWith(PREFIX));
    assert.ok(literals.length > 0);
    for (const { name, target } of literals) {
      const values = (target as readonly string[]).map(String);
      testMatch.same(Object.keys(texts[name] ?? {}).sort(), [...values].sort(), name);
    }
  });

  test('[common-t1078] the literal lists that are exported carry their FQN', async () => {
    const core = await import('@leyyo/core');
    const lists = Object.entries(core).filter(([key]) => key.endsWith('Items'));
    assert.ok(lists.length > 0);
    for (const [key, list] of lists) {
      assert.equal(getFqn(list as object), `${PREFIX}${key.slice(0, -'Items'.length)}`, key);
    }
  });

  test('[common-t1079] every error class of the core has a text', () => {
    const errors = texts['leyyo.core.error'] ?? {};
    const classes = stereotypes
      .list('error')
      .filter((e) => e.name.startsWith(PREFIX))
      .map((e) => (e.target as { name: string }).name);
    assert.ok(classes.length > 0);
    for (const name of classes) {
      assert.equal(typeof errors[name], 'string', name);
    }
  });
});

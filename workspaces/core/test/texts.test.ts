import { describe, expect, it } from 'vitest';
import { getFqn, stereotypes } from '@leyyo/core';
import en from '../src/assets/i18n/en.json' with { type: 'json' };

// Every literal and every error class of leyyo/core has its en text (the leyyo `txt` rule).
const texts = en as Record<string, Record<string, string> | undefined>;
const PREFIX = 'leyyo.core.';

describe('[49.1] en texts', () => {
  it('[49.1.1] every value of every literal of the core has a text, and nothing else', () => {
    const literals = stereotypes.list('literal').filter((e) => e.name.startsWith(PREFIX));
    expect(literals.length).toBeGreaterThan(0);
    for (const { name, target } of literals) {
      const values = (target as readonly string[]).map(String);
      expect(Object.keys(texts[name] ?? {}).sort(), name).toEqual([...values].sort());
    }
  });

  it('[49.1.2] the literal lists that are exported carry their FQN', async () => {
    const core = await import('@leyyo/core');
    const lists = Object.entries(core).filter(([key]) => key.endsWith('Items'));
    expect(lists.length).toBeGreaterThan(0);
    for (const [key, list] of lists) {
      expect(getFqn(list as object), key).toBe(`${PREFIX}${key.slice(0, -'Items'.length)}`);
    }
  });

  it('[49.1.3] every error class of the core has a text', () => {
    const errors = texts['leyyo.core.error'] ?? {};
    const classes = stereotypes
      .list('error')
      .filter((e) => e.name.startsWith(PREFIX))
      .map((e) => (e.target as { name: string }).name);
    expect(classes.length).toBeGreaterThan(0);
    for (const name of classes) {
      expect(errors[name], name).toBeTypeOf('string');
    }
  });
});

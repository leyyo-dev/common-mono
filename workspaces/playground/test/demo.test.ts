import { describe, expect, it } from 'vitest';
import { testTool } from '@leyyo/core/testing';
import { runDemo } from '../src/demo.ts';
import { parseEnv } from '../src/env.ts';

describe('[1.1] playground', () => {
  it('[1.1.1] runs the DI and lifecycle demo', async () => {
    expect(await runDemo('Hi', 42)).toEqual([
      'bootstrap: speaker',
      'Hi (volume 10)',
      'state: running',
      'shutdown: speaker',
      'state: shutdown',
    ]);
  });

  it('[1.1.2] applies env defaults and rejects invalid values', () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: 'development',
      GREETING: 'Hello from Leyyo',
      VOLUME: 5,
    });
    expect(() => parseEnv({ VOLUME: '99' })).toThrow('Invalid environment');
    expect(testTool.codeOf(() => parseEnv({ VOLUME: '99' }))).toBe('playground.env.invalid');
  });
});

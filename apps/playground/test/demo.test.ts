import { describe, expect, it } from 'vitest';
import { runDemo } from '../src/demo.ts';
import { parseEnv } from '../src/env.ts';

describe('[1.1] playground', () => {
  it('[1.1.1] runs the decorator demo', () => {
    const lines = runDemo('Hi', 42);
    expect(lines[0]).toBe('Hi (volume 10)');
    expect(lines[1]).toBe('component: playground.speaker');
    expect(lines[2]).toBe('traced members: say');
  });

  it('[1.1.2] applies env defaults and rejects invalid values', () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: 'development',
      GREETING: 'Hello from Leyyo',
      VOLUME: 5,
    });
    expect(() => parseEnv({ VOLUME: '99' })).toThrow('Invalid environment');
  });
});

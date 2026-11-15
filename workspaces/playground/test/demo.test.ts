import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch, testTool } from '@leyyo/core/testing';
import { runDemo } from '../src/demo.ts';
import { parseEnv } from '../src/env.ts';

describe('[1.1] playground', () => {
  test('[1.1.1] runs the DI and lifecycle demo', async () => {
    testMatch.same(await runDemo('Hi', 42), [
      'bootstrap: speaker',
      'Hi (volume 10)',
      'state: running',
      'shutdown: speaker',
      'state: shutdown',
    ]);
  });

  test('[1.1.2] applies env defaults and rejects invalid values', () => {
    testMatch.same(parseEnv({}), {
      NODE_ENV: 'development',
      GREETING: 'Hello from Leyyo',
      VOLUME: 5,
    });
    assert.throws(() => parseEnv({ VOLUME: '99' }), { message: /Invalid environment/ });
    assert.equal(
      testTool.codeOf(() => parseEnv({ VOLUME: '99' })),
      'playground.env.invalid',
    );
  });
});

import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { config, ConfigLoadError } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { runDemo } from '../src/demo.ts';
import { PlaygroundConfig } from '../src/playground.config.ts';

afterEach(() => {
  config.$testReset();
});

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

  test('[1.1.2] reads PLAYGROUND_* with defaults and refuses a volume out of range', () => {
    config.load({ sources: [testTool.source({}, 'env')] });
    testMatch.like(config.get(PlaygroundConfig), { greeting: 'Hello from Leyyo', volume: 5 });
    config.$testReset();
    assert.throws(() => {
      config.load({ sources: [testTool.source({ PLAYGROUND_VOLUME: '99' }, 'env')] });
    }, ConfigLoadError);
  });
});

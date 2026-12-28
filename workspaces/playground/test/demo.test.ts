import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { config, ConfigLoadError } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { runDemo } from '../src/demo.ts';
import { PlaygroundConfig } from '../src/config/playground.config.ts';

afterEach(() => {
  config.$testReset();
});

describe('playground', () => {
  test('[common-t1194] runs the DI and lifecycle demo', async () => {
    testMatch.same(await runDemo('Hi', 42), [
      'bootstrap: speaker',
      'Hi (volume 10)',
      'state: running',
      'shutdown: speaker',
      'state: shutdown',
    ]);
  });

  test('[common-t1195] reads PLAYGROUND_* with defaults and refuses a volume out of range', () => {
    config.load({ sources: [testTool.source({}, 'env')] });
    testMatch.like(config.get(PlaygroundConfig), { greeting: 'Hello from Leyyo', volume: 5 });
    config.$testReset();
    assert.throws(() => {
      config.load({ sources: [testTool.source({ PLAYGROUND_VOLUME: '99' }, 'env')] });
    }, ConfigLoadError);
  });
  test('[common-t1708] is a private package, so npm and the publish of the monorepo never publish it', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { private?: unknown };
    assert.equal(manifest.private, true);
  });
});

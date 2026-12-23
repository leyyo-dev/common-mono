import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { Deprecated, deprecations, Fqn, logger, testResets } from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

// A file of its own: the first test needs a process without a deprecated object.

afterEach(async () => {
  await testResets.$testRun();
});

describe('the deprecated objects, when the application asks', () => {
  test('[common-t2086] deprecations.log() writes nothing when nothing is deprecated', () => {
    assert.deepEqual(deprecations.list(), []);
    const lines = logger.$testCapture();
    deprecations.log();
    assert.equal(lines.length, 0);
  });

  test('[common-t2087] deprecations.log() writes the objects of list() as one info line, with count and items', () => {
    @Fqn('deprecations-log.test.PriceService')
    class PriceService {
      @Deprecated({
        since: '2.4',
        removeIn: '3.0',
        use: 'deprecations-log.test.PriceService.quote',
      })
      price(): number {
        return this.quote();
      }

      quote(): number {
        return 2;
      }
    }
    @Fqn('deprecations-log.test.OldService')
    @Deprecated({ since: '2.5', removeIn: '3.0' })
    class OldService {}
    assert.equal([PriceService, OldService].length, 2);
    const lines = logger.$testCapture();
    deprecations.log();
    assert.equal(lines.length, 1);
    testMatch.like(lines[0], {
      level: 'info',
      logger: 'leyyo.core.Deprecations',
      message: 'deprecated objects',
      fields: { count: 2 },
    });
    const items = (lines[0]?.fields as { items: readonly object[] }).items;
    assert.deepEqual(
      [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      [
        {
          fqn: 'deprecations-log.test.OldService',
          kind: 'class',
          since: '2.5',
          removeIn: '3.0',
        },
        {
          fqn: 'deprecations-log.test.PriceService.price',
          kind: 'method',
          since: '2.4',
          removeIn: '3.0',
          use: 'deprecations-log.test.PriceService.quote',
        },
      ],
    );
  });
});

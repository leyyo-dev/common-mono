import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { securityDocs, type SecurityDocSource } from '@leyyo/core';

describe('the security of the API documents', () => {
  test('[common-t1947] the source a security package gives is read until reset; a second one replaces it', () => {
    assert.equal(securityDocs.source, undefined);
    const first: SecurityDocSource = { schemes: () => ({}), schemesOf: () => undefined };
    const second: SecurityDocSource = {
      schemes: () => ({ jwt: { type: 'http', scheme: 'bearer' } }),
      schemesOf: () => ['jwt'],
    };
    securityDocs.use(first);
    assert.equal(securityDocs.source, first);
    securityDocs.use(second);
    assert.equal(securityDocs.source, second);
    securityDocs.$testReset();
    assert.equal(securityDocs.source, undefined);
  });
});

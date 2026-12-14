import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { correlation, headerAliases, testResets } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

describe('header aliases', () => {
  test('[common-t1920] find reads the lower-case name at once, other cases and the X- form by a scan, never a prototype key', () => {
    assert.equal(
      headerAliases.find({ 'x-correlation-id': 'x', 'correlation-id': 'plain' }, 'Correlation-Id'),
      'plain',
    );
    assert.equal(
      headerAliases.find({ 'Correlation-ID': ['first', 'second'] }, 'correlation-id'),
      'first',
    );
    assert.equal(headerAliases.find({ 'X-Correlation-Id': 'x' }, 'correlation-id'), 'x');
    assert.equal(
      headerAliases.find(
        { 'correlation-id': undefined, 'Correlation-Id': 'mixed' },
        'correlation-id',
      ),
      'mixed',
    );
    assert.equal(headerAliases.find({}, 'constructor'), undefined);
    assert.equal(
      headerAliases.find(Object.create({ inherited: 'no' }) as Record<string, string>, 'inherited'),
      undefined,
    );
  });

  test('[common-t1639] reads the X- form of an own header as its plain name; the plain name wins', () => {
    assert.equal(headerAliases.nameOf('X-Idempotency-Key'), 'idempotency-key');
    assert.equal(headerAliases.nameOf('x-correlation-id'), 'correlation-id');
    assert.equal(headerAliases.nameOf('X-Forwarded-For'), undefined);
    assert.equal(headerAliases.nameOf('Idempotency-Key'), undefined);
    // Only the gateway writes Caller: its X- form would pass a gateway that strips the plain name.
    assert.equal(headerAliases.nameOf('X-Caller'), undefined);
    assert.equal(correlation.fromHeaders({ 'X-Correlation-Id': 'abc-1' }), 'abc-1');
    assert.equal(
      correlation.fromHeaders({ 'x-correlation-id': 'old', 'correlation-id': 'plain' }),
      'plain',
    );
    assert.equal(headerAliases.find({ 'X-Request-Timeout': '2' }, 'Request-Timeout'), '2');
    const given = { 'x-idempotency-key': 'k1', 'x-forwarded-for': '1.2.3.4', accept: 'a' };
    testMatch.same(headerAliases.normalize(given), {
      'x-forwarded-for': '1.2.3.4',
      accept: 'a',
      'idempotency-key': 'k1',
    });
    testMatch.same(headerAliases.normalize({ 'x-api-key': 'old', 'api-key': 'new' }), {
      'api-key': 'new',
    });
    const plain = { accept: 'a' };
    assert.equal(headerAliases.normalize(plain), plain);
  });

  test('[common-t1640] a provider renames a header, and a package adds its own names', () => {
    headerAliases.rename('X-Acme-Tenant-Id', 'Tenant-Id');
    headerAliases.own('Order-Token');
    testMatch.same(headerAliases.normalize({ 'x-acme-tenant-id': 't1', 'x-order-token': 'o1' }), {
      'tenant-id': 't1',
      'order-token': 'o1',
    });
    assert.equal(headerAliases.find({ 'X-Acme-Tenant-Id': 't2' }, 'Tenant-Id'), 't2');
    // The correlation header renamed in config is read in its X- form too.
    correlation.configure({ header: 'Request-Id' });
    assert.equal(correlation.fromHeaders({ 'X-Request-Id': 'r1' }), 'r1');
    assert.ok(headerAliases.names.includes('order-token'));
  });

  test('[common-t1641] refuses names that are no header names, an X- own name and a self alias', () => {
    const codeOf = (fn: () => void): string | undefined => testTool.codeOf(fn);
    assert.equal(
      codeOf(() => {
        headerAliases.own('X-Tenant-Id');
      }),
      'leyyo.core.header-alias.invalid-name',
    );
    assert.equal(
      codeOf(() => {
        headerAliases.rename('bad name', 'Tenant-Id');
      }),
      'leyyo.core.header-alias.invalid-name',
    );
    assert.equal(
      codeOf(() => {
        headerAliases.rename('Tenant-Id', 'tenant-id');
      }),
      'leyyo.core.header-alias.invalid-name',
    );
  });
});

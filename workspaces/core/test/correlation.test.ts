import { afterEach, describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  backgroundWork,
  config,
  ConfigLoadError,
  correlation,
  DeveloperError,
  logger,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  // A refused id is logged by deferred work: it ends with its test, or its line lands in the next.
  await backgroundWork.settle();
  correlation.$testReset();
  config.$testReset();
});

describe('correlation header', () => {
  test('[common-t382] reads and writes Correlation-Id by default, in any case', () => {
    assert.equal(correlation.header, 'Correlation-Id');
    assert.equal(correlation.fromHeaders({ 'correlation-id': 'abc-1' }), 'abc-1');
    assert.equal(correlation.fromHeaders({ 'CORRELATION-ID': ['x:2', 'y'] }), 'x:2');
    assert.equal(correlation.fromHeaders({ other: 'z' }), undefined);
    const headers: Record<string, string> = {};
    asl.$test({ correlationId: 'run-7' }, () => {
      correlation.toHeaders(headers);
    });
    testMatch.same(headers, { 'Correlation-Id': 'run-7' });
    const outside: Record<string, string> = {};
    correlation.toHeaders(outside);
    testMatch.same(outside, {});
  });

  test('[common-t383] a malformed incoming id is refused', () => {
    assert.equal(correlation.fromHeaders({ 'correlation-id': 'has space' }), undefined);
    assert.equal(correlation.fromHeaders({ 'correlation-id': 'a'.repeat(129) }), undefined);
    assert.equal(correlation.fromHeaders({ 'correlation-id': undefined }), undefined);
  });

  test('[common-t1837] a refused incoming id is said at debug once, cut, its control characters escaped', async () => {
    onTestFinished(() => {
      logger.$testReset();
    });
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
    const lines = logger.$testCapture();
    const long = `<b>\n${'x'.repeat(2000)}`;
    assert.equal(correlation.fromHeaders({ 'correlation-id': long }), undefined);
    assert.equal(correlation.fromEvent({ 'Correlation-Id': 'nvl "722" <b>' }), undefined);
    await testTool.until(() => lines.length >= 2);
    const refused = lines.filter((l) => l.logger === 'leyyo.core.Correlation');
    assert.equal(refused.length, 2);
    testMatch.like(refused[0], {
      level: 'debug',
      message: 'a malformed correlation id was replaced',
      fields: { header: 'Correlation-Id', length: 2004 },
    });
    const start = refused[0]?.fields?.['start'];
    assert.equal(typeof start, 'string');
    assert.ok((start as string).startsWith('<b>\\u000a'));
    assert.ok((start as string).endsWith('…'));
    assert.ok(!(start as string).includes('\n'));
    // Quotes stay as sent: the line escapes them itself, once.
    testMatch.like(refused[1], { fields: { header: 'correlation-id', start: 'nvl "722" <b>' } });
  });

  test('[common-t384] the environment renames it or turns it off', () => {
    config.load({ sources: [testTool.source({ CORRELATION_HEADER: 'X-Request-Id' })] });
    assert.equal(correlation.header, 'X-Request-Id');
    assert.equal(correlation.fromHeaders({ 'x-request-id': 'r1', 'correlation-id': 'c1' }), 'r1');
    config.$testReset();
    config.load({ sources: [testTool.source({ CORRELATION: 'off' })] });
    assert.equal(correlation.header, undefined);
    assert.equal(correlation.fromHeaders({ 'correlation-id': 'c1' }), undefined);
    const headers: Record<string, string> = {};
    asl.$test({ correlationId: 'run-8' }, () => {
      assert.equal(asl.correlationId, 'run-8');
      correlation.toHeaders(headers);
    });
    testMatch.same(headers, {});
    config.$testReset();
    assert.throws(
      () => config.load({ sources: [testTool.source({ CORRELATION_HEADER: 'bad name' })] }),
      ConfigLoadError,
    );
  });

  test('[common-t385] code wins over the environment', () => {
    config.load({ sources: [testTool.source({ CORRELATION_HEADER: 'X-Request-Id' })] });
    correlation.configure({ header: 'Trace-Id' });
    assert.equal(correlation.header, 'Trace-Id');
    correlation.configure({ isEnabled: false });
    assert.equal(correlation.header, undefined);
    assert.throws(() => {
      correlation.configure({ header: 'a b' });
    }, DeveloperError);
  });

  test('[common-t386] writing replaces a spelling of the header in another case', () => {
    const headers: Record<string, string> = { 'correlation-id': 'stale', Other: 'kept' };
    asl.$test({ correlationId: 'run-8' }, () => {
      correlation.toHeaders(headers);
    });
    testMatch.same(headers, { 'Correlation-Id': 'run-8', Other: 'kept' });
  });
});

describe('correlation of events', () => {
  test('[common-t387] reads and writes correlation-id, whatever the HTTP header is', () => {
    correlation.configure({ header: 'X-Request-Id', isEnabled: false });
    assert.equal(correlation.eventHeader, 'correlation-id');
    assert.equal(correlation.fromEvent({ 'Correlation-Id': 'evt-1' }), 'evt-1');
    assert.equal(correlation.fromEvent({ 'correlation-id': 'bad id!' }), undefined);
    const headers: Record<string, string> = {};
    asl.$test({ correlationId: 'evt-2' }, () => {
      correlation.toEvent(headers);
    });
    testMatch.same(headers, { 'correlation-id': 'evt-2' });
  });
});

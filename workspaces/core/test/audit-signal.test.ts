import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { auditSignal, BaseError, logger, testResets, type AuditSignalEvent } from '@leyyo/core';

afterEach(async () => {
  await testResets.$testRun();
});

const EVENT: AuditSignalEvent = { action: 'user.sign-in', kind: 'sign-in', user: 'u-1' };

describe('auditSignal', () => {
  test('[common-t2308] every listener gets an event until it is taken off; without one nothing happens', () => {
    const taken: string[] = [];
    auditSignal.report(EVENT);
    assert.equal(auditSignal.isOn, false);
    const listener = { name: 'a', report: (e: AuditSignalEvent) => taken.push(e.action) };
    auditSignal.listen(listener);
    const off = auditSignal.listen(listener);
    assert.equal(auditSignal.isOn, true);
    auditSignal.report(EVENT);
    off();
    auditSignal.report(EVENT);
    assert.deepEqual(taken, ['user.sign-in']);
  });

  test('[common-t2309] a listener that throws is logged and never fails what was told', () => {
    const lines = logger.$testCapture();
    const taken: string[] = [];
    auditSignal.listen({
      name: 'broken',
      report: () => {
        throw new BaseError('no');
      },
    });
    auditSignal.listen({ name: 'b', report: (e) => taken.push(e.action) });
    auditSignal.report(EVENT);
    assert.deepEqual(taken, ['user.sign-in']);
    assert.equal(lines.filter((l) => l.message === 'an audit event was not taken').length, 1);
  });
});

import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { revocationSignal, type RevokedCredential } from '../src/index.ts';

describe('revocationSignal', () => {
  test('[common-t2323] every listener hears a revoked credential, also after one that throws; one taken off hears none', () => {
    const heard: RevokedCredential[] = [];
    const offs = [
      revocationSignal.listen({
        name: 'broken',
        revoked: () => {
          throw new Error('socket is gone');
        },
      }),
      revocationSignal.listen({ name: 'test', revoked: (c) => heard.push(c) }),
    ];
    revocationSignal.report({ kind: 'session', id: 's1' });
    offs.forEach((off) => {
      off();
    });
    revocationSignal.report({ kind: 'token', id: 't1' });
    assert.deepEqual(heard, [{ kind: 'session', id: 's1' }]);
  });
});

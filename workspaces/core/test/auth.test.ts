import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  asl,
  AUTH_SCHEME,
  Field,
  fieldGuard,
  ForbiddenError,
  PERMISSIONS,
  permissionCheck,
  ROLES,
  type FieldGuardHook,
} from '@leyyo/core';

class Payslip {
  @Field('string') name!: string;
  @Field('number') salary!: number;
}

afterEach(() => {
  permissionCheck.$testReset();
  fieldGuard.$testReset();
});

describe('[43.1] permissionCheck', () => {
  test('[43.1.1] without a hook it answers true, silently', () => {
    assert.equal(permissionCheck.hasHook, false);
    assert.equal(permissionCheck.has('set-immutable', 'billing.Invoice'), true);
  });

  test('[43.1.2] without a hook it answers the fallback given', () => {
    assert.equal(
      permissionCheck.has('set-immutable', 'billing.Invoice', { fallback: false }),
      false,
    );
  });

  test('[43.1.3] a hook decides; undefined leaves it to the fallback', () => {
    permissionCheck.use((action, resource) =>
      action === 'confirm' ? resource === 'billing.Invoice' : undefined,
    );
    assert.equal(permissionCheck.hasHook, true);
    assert.equal(permissionCheck.has('confirm', 'billing.Invoice'), true);
    assert.equal(permissionCheck.has('confirm', 'billing.Order', { fallback: true }), false);
    assert.equal(permissionCheck.has('archive', 'billing.Invoice', { fallback: false }), false);
  });

  test('[43.1.4] a second hook is a developer error', () => {
    permissionCheck.use(() => true);
    assert.throws(
      () => {
        permissionCheck.use(() => false);
      },
      testMatch.error({ code: 'leyyo.core.permission-check.hook-set' }),
    );
  });
});

describe('[43.2] fieldGuard', () => {
  test('[43.2.1] without a hook every field is sent and none may be hidden', () => {
    assert.equal(fieldGuard.hasHook, false);
    assert.equal(fieldGuard.mayHide(Payslip, 'salary'), false);
    asl.run('http', () => {
      asl.set(PERMISSIONS, []);
      assert.equal(fieldGuard.viewerOf(Payslip)('salary'), true);
    });
  });

  test('[43.2.2] a hook decides which fields a caller sees', () => {
    const hook: FieldGuardHook = {
      viewerOf: () => (field) => field !== 'name',
      mayHide: (_cls, field) => field === 'name',
    };
    fieldGuard.use(hook);
    assert.equal(fieldGuard.viewerOf(Payslip, {})('salary'), true);
    assert.equal(fieldGuard.viewerOf(Payslip, {})('name'), false);
    assert.equal(fieldGuard.mayHide(Payslip, 'salary'), false);
  });

  test('[43.2.3] a second hook is a developer error', () => {
    fieldGuard.use({ viewerOf: () => () => true, mayHide: () => false });
    assert.throws(
      () => {
        fieldGuard.use({ viewerOf: () => () => true, mayHide: () => false });
      },
      testMatch.error({ code: 'leyyo.core.field-guard.hook-set' }),
    );
  });
});

describe('[43.3] fieldGuard.authorizeWrite', () => {
  const asked: string[] = [];
  const writeHook: FieldGuardHook = {
    viewerOf: () => () => true,
    mayHide: () => false,
    authorize: (_cls, previous, input, caller) => {
      asked.push(JSON.stringify({ previous, input, roles: caller.roles }));
    },
  };
  const write = (): void => {
    fieldGuard.authorizeWrite(Payslip, { salary: 1 }, { salary: 2 });
  };

  afterEach(() => {
    asked.length = 0;
  });

  test('[43.3.1] without a hook, or a hook that only hides fields, every write passes', () => {
    assert.doesNotThrow(() => {
      asl.run('http', write);
    });
    fieldGuard.use({ viewerOf: () => () => true, mayHide: () => false });
    assert.doesNotThrow(() => {
      asl.run('http', write);
    });
  });

  test('[43.3.2] checks the calls of a caller from outside, with the caller of the call', () => {
    fieldGuard.use(writeHook);
    for (const kind of ['http', 'graphql', 'ws', 'grpc']) {
      asl.run(kind, () => {
        asl.set(ROLES, ['hr']);
        write();
      });
    }
    assert.equal(asked.length, 4);
    assert.equal(asked[0], '{"previous":{"salary":1},"input":{"salary":2},"roles":["hr"]}');
  });

  test('[43.3.3] an event is checked only when it authenticated; system work never', () => {
    fieldGuard.use(writeHook);
    write();
    asl.run('event', write);
    asl.run('cron', write);
    asl.run('app', write);
    testMatch.same(asked, []);
    asl.run('event', () => {
      asl.set(AUTH_SCHEME, 'jwt');
      write();
    });
    assert.equal(asked.length, 1);
  });

  test("[43.3.4] the hook's refusal reaches the writer", () => {
    fieldGuard.use({
      ...writeHook,
      authorize: () => {
        throw new ForbiddenError();
      },
    });
    assert.throws(() => {
      asl.run('http', write);
    }, ForbiddenError);
  });

  test('[43.3.5] an MQTT message is a caller from outside; work started in another kind is system', () => {
    fieldGuard.use(writeHook);
    asl.run('mqtt', write);
    assert.equal(asked.length, 1);
    // A context of another kind opened inside a caller's call starts again, as the system.
    asl.run('http', () => {
      asl.run('cron', write);
    });
    assert.equal(asked.length, 1);
  });
});

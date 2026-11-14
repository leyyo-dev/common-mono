import { afterEach, describe, expect, it } from 'vitest';
import type { DeveloperError } from '@leyyo/core';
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
  it('[43.1.1] without a hook it answers true, silently', () => {
    expect(permissionCheck.hasHook).toBe(false);
    expect(permissionCheck.has('set-immutable', 'billing.Invoice')).toBe(true);
  });

  it('[43.1.2] without a hook it answers the fallback given', () => {
    expect(permissionCheck.has('set-immutable', 'billing.Invoice', { fallback: false })).toBe(
      false,
    );
  });

  it('[43.1.3] a hook decides; undefined leaves it to the fallback', () => {
    permissionCheck.use((action, resource) =>
      action === 'confirm' ? resource === 'billing.Invoice' : undefined,
    );
    expect(permissionCheck.hasHook).toBe(true);
    expect(permissionCheck.has('confirm', 'billing.Invoice')).toBe(true);
    expect(permissionCheck.has('confirm', 'billing.Order', { fallback: true })).toBe(false);
    expect(permissionCheck.has('archive', 'billing.Invoice', { fallback: false })).toBe(false);
  });

  it('[43.1.4] a second hook is a developer error', () => {
    permissionCheck.use(() => true);
    expect(() => {
      permissionCheck.use(() => false);
    }).toThrow(
      expect.objectContaining({ code: 'leyyo.core.permission-check.hook-set' }) as DeveloperError,
    );
  });
});

describe('[43.2] fieldGuard', () => {
  it('[43.2.1] without a hook every field is sent and none may be hidden', () => {
    expect(fieldGuard.hasHook).toBe(false);
    expect(fieldGuard.mayHide(Payslip, 'salary')).toBe(false);
    asl.run('http', () => {
      asl.set(PERMISSIONS, []);
      expect(fieldGuard.viewerOf(Payslip)('salary')).toBe(true);
    });
  });

  it('[43.2.2] a hook decides which fields a caller sees', () => {
    const hook: FieldGuardHook = {
      viewerOf: () => (field) => field !== 'name',
      mayHide: (_cls, field) => field === 'name',
    };
    fieldGuard.use(hook);
    expect(fieldGuard.viewerOf(Payslip, {})('salary')).toBe(true);
    expect(fieldGuard.viewerOf(Payslip, {})('name')).toBe(false);
    expect(fieldGuard.mayHide(Payslip, 'salary')).toBe(false);
  });

  it('[43.2.3] a second hook is a developer error', () => {
    fieldGuard.use({ viewerOf: () => () => true, mayHide: () => false });
    expect(() => {
      fieldGuard.use({ viewerOf: () => () => true, mayHide: () => false });
    }).toThrow(
      expect.objectContaining({ code: 'leyyo.core.field-guard.hook-set' }) as DeveloperError,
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

  it('[43.3.1] without a hook, or a hook that only hides fields, every write passes', () => {
    expect(() => {
      asl.run('http', write);
    }).not.toThrow();
    fieldGuard.use({ viewerOf: () => () => true, mayHide: () => false });
    expect(() => {
      asl.run('http', write);
    }).not.toThrow();
  });

  it('[43.3.2] checks the calls of a caller from outside, with the caller of the call', () => {
    fieldGuard.use(writeHook);
    for (const kind of ['http', 'graphql', 'ws', 'grpc']) {
      asl.run(kind, () => {
        asl.set(ROLES, ['hr']);
        write();
      });
    }
    expect(asked).toHaveLength(4);
    expect(asked[0]).toBe('{"previous":{"salary":1},"input":{"salary":2},"roles":["hr"]}');
  });

  it('[43.3.3] an event is checked only when it authenticated; system work never', () => {
    fieldGuard.use(writeHook);
    write();
    asl.run('event', write);
    asl.run('cron', write);
    asl.run('app', write);
    expect(asked).toEqual([]);
    asl.run('event', () => {
      asl.set(AUTH_SCHEME, 'jwt');
      write();
    });
    expect(asked).toHaveLength(1);
  });

  it("[43.3.4] the hook's refusal reaches the writer", () => {
    fieldGuard.use({
      ...writeHook,
      authorize: () => {
        throw new ForbiddenError();
      },
    });
    expect(() => {
      asl.run('http', write);
    }).toThrow(ForbiddenError);
  });
});

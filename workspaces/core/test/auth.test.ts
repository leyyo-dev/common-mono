import { afterEach, describe, expect, it } from 'vitest';
import type { DeveloperError } from '@leyyo/core';
import {
  asl,
  CanView,
  Field,
  fieldGuard,
  PERMISSIONS,
  permissionCheck,
  type FieldGuardHook,
} from '@leyyo/core';

class Payslip {
  @Field('string') name!: string;
  @Field('number') @CanView({ permission: ['salary.read'] }) salary!: number;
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
  it('[43.2.1] the core field rules answer by default, with the caller of the call', () => {
    expect(fieldGuard.hasHook).toBe(true);
    expect(fieldGuard.mayHide(Payslip, 'salary')).toBe(true);
    expect(fieldGuard.mayHide(Payslip, 'name')).toBe(false);
    asl.run('http', () => {
      asl.set(PERMISSIONS, ['salary.read']);
      expect(fieldGuard.viewerOf(Payslip)('salary')).toBe(true);
    });
    asl.run('http', () => {
      expect(fieldGuard.viewerOf(Payslip)('salary')).toBe(false);
      expect(fieldGuard.viewerOf(Payslip)('name')).toBe(true);
    });
  });

  it('[43.2.2] a hook replaces the core field rules', () => {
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

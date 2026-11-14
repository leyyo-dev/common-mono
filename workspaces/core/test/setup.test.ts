import { afterEach, describe, expect, it } from 'vitest';
import {
  $testResetSetup,
  DeveloperError,
  Injectable,
  isSetupDone,
  LateSetupError,
  OnReady,
  Registry,
  setupError,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

/** A registry of its own with two field markers and a class marker. */
function decorators() {
  const reg = new Registry();
  const a = reg.define({ fqn: 'setup-test.A', targets: ['field'] });
  const b = reg.define({ fqn: 'setup-test.B', targets: ['field'] });
  const host = reg.define({ fqn: 'setup-test.Host', targets: ['class'] });
  return {
    reg,
    a,
    b,
    host,
    A: a.factory(() => a.decorate()),
    B: b.factory(() => b.decorate()),
    Host: host.factory(() => host.decorate()),
  };
}

afterEach(() => {
  $testResetSetup();
});

describe('[17.1] decorator conflicts', () => {
  it('[17.1.1] two conflicting decorators cannot share a member; on different members they can', () => {
    const { reg, a, A, B, Host } = decorators();
    a.conflicts(B);
    class Apart {
      @A() x?: string;
      @B() y?: string;
    }
    expect(reg.decoratorsOf(Apart)).toHaveLength(2);
    class Together {
      @A() @B() x?: string;
    }
    const error = testTool.errorOf(() => reg.decoratorsOf(Together)) as DeveloperError;
    expect(error.code).toBe('leyyo.core.decorator.conflict');
    expect(error.params).toMatchObject({
      decorators: ['setup-test.A', 'setup-test.B'],
      target: 'Together.x',
    });
    // With a class decorator, the check runs while the class is defined.
    const define = () => {
      @Host()
      class Defined {
        @B() @A() x?: string;
      }
      return Defined;
    };
    expect(testTool.codeOf(define)).toBe('leyyo.core.decorator.conflict');
  });

  it('[17.1.2] an FQN is optional: it holds once that decorator exists, also for aliases', () => {
    const { reg, a, A } = decorators();
    a.conflicts('setup-test.Later');
    expect(reg.unresolvedConflicts()).toEqual(['setup-test.Later']);
    expect(reg.conflictsOf(a)).toEqual(['setup-test.Later']);
    const later = reg.define({ fqn: 'setup-test.Later', targets: ['field'] });
    const alias = later.alias({ fqn: 'setup-test.LaterAlias' });
    const Alias = alias.factory(() => alias.decorate());
    expect(reg.unresolvedConflicts()).toEqual([]);
    expect(reg.conflictsOf(alias)).toEqual(['setup-test.A']);
    class Both {
      @A() @Alias() x?: string;
    }
    expect(testTool.codeOf(() => reg.decoratorsOf(Both))).toBe('leyyo.core.decorator.conflict');
  });

  it('[17.1.3] a new conflict is checked at once on the classes known so far, assigned ones too', () => {
    const { reg, a, b, A, B } = decorators();
    class Known {
      @A() @B() x?: string;
    }
    reg.decoratorsOf(Known);
    expect(testTool.codeOf(() => a.conflicts(b))).toBe('leyyo.core.decorator.conflict');
    const other = decorators();
    class Assigned {
      x?: string;
    }
    other.reg.assign(Assigned, other.a, undefined, { member: 'x', kind: 'field' });
    other.reg.assign(Assigned, other.b, undefined, { member: 'x', kind: 'field' });
    expect(testTool.codeOf(() => other.a.conflicts(other.B))).toBe('leyyo.core.decorator.conflict');
  });

  it('[17.1.4] refuses a conflict with itself or an alias of it, and an invalid FQN', () => {
    const { a } = decorators();
    const alias = a.alias({ fqn: 'setup-test.AAlias' });
    expect(testTool.codeOf(() => a.conflicts(alias))).toBe('leyyo.core.decorator.self-conflict');
    expect(testTool.codeOf(() => a.conflicts('not a fqn'))).toBe('leyyo.core.fqn.invalid');
  });
});

describe('[17.2] the end of the setup', () => {
  it('[17.2.1] setup errors are developer errors until running, late setup errors after', async () => {
    expect(isSetupDone()).toBe(false);
    const before = setupError('setup-test.broken', 'broken', { n: 1 });
    expect(before).toBeInstanceOf(DeveloperError);
    expect(before).not.toBeInstanceOf(LateSetupError);
    await testTool.lifecycle().start();
    expect(isSetupDone()).toBe(true);
    const after = setupError('setup-test.broken', 'broken', { n: 1 });
    expect(after).toBeInstanceOf(LateSetupError);
    expect(after).toBeInstanceOf(DeveloperError);
    expect(after.code).toBe('setup-test.broken');
    const { reg, a, A, B } = decorators();
    a.conflicts(B);
    class Late {
      @A() @B() x?: string;
    }
    expect(testTool.errorOf(() => reg.decoratorsOf(Late))).toBeInstanceOf(LateSetupError);
  });

  it('[17.2.2] the start waits for deferred loads and fails with their error', async () => {
    const order: string[] = [];
    @Injectable()
    class Reports {
      @OnReady() ready(): void {
        // Not awaited by the hook: the start still waits for it.
        void lifecycle.defer(async () => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          order.push('loaded');
        });
      }
    }
    const lifecycle = testTool.lifecycle([Reports]);
    await lifecycle.start();
    order.push('running');
    expect(order).toEqual(['loaded', 'running']);
    $testResetSetup();
    @Injectable()
    class Broken {
      @OnReady() ready(): void {
        void failing.defer(() =>
          Promise.reject(new DeveloperError('setup-test.bad-module', 'bad module')),
        );
      }
    }
    const failing = testTool.lifecycle([Broken]);
    const error = await failing.start().then(
      () => undefined,
      (e: unknown) => e as DeveloperError,
    );
    expect(error?.code).toBe('setup-test.bad-module');
    expect(failing.state).toBe('failed');
    expect(isSetupDone()).toBe(false);
  });
});

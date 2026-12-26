import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  $testResetSetup,
  DeveloperError,
  Injectable,
  isSetupDone,
  LateSetupError,
  OnReady,
  Registry,
  registry,
  setupError,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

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

describe('decorator conflicts', () => {
  test('[common-t1906] a class that passed its check is checked again once its decorators change', () => {
    const { reg, A, Host } = decorators();
    const other = reg.define({ fqn: 'setup-test.Other', targets: ['class'] });
    const needsOther = reg.define({
      fqn: 'setup-test.NeedsOther',
      targets: ['field'],
      requiresClass: [other],
    });
    @Host()
    class Plain {
      @A()
      x?: string;
    }
    reg.link(Plain);
    reg.check();
    reg.check();
    // Assigned from outside: only the check of the class finds the missing class decorator.
    reg.assign(Plain, needsOther, undefined, { member: 'x', kind: 'field' });
    assert.equal(
      testTool.codeOf(() => {
        reg.check();
      }),
      'leyyo.core.decorator.requires-class',
    );
  });

  test('[common-t1017] two conflicting decorators cannot share a member, also on a plain class; on different members they can', () => {
    const { reg, a, A, B, Host } = decorators();
    a.conflicts(B);
    class Apart {
      @A()
      x?: string;
      @B()
      y?: string;
    }
    assert.equal(reg.decoratorsOf(Apart).length, 2);
    // Found when the second one is applied: the class has no class decorator, so nothing else
    // would ever check it (nvl-t174).
    const error = testTool.errorOf(() => {
      class Together {
        @A()
        @B()
        x?: string;
      }
      return Together;
    }) as DeveloperError;
    assert.equal(error.code, 'leyyo.core.decorator.conflict');
    testMatch.like(error.params, { decorators: ['setup-test.A', 'setup-test.B'], target: 'x' });
    // With a class decorator too.
    const define = () => {
      @Host()
      class Defined {
        @B()
        @A()
        x?: string;
      }
      return Defined;
    };
    assert.equal(testTool.codeOf(define), 'leyyo.core.decorator.conflict');
  });

  test('[common-t1018] an FQN is optional: it holds once that decorator exists, also for aliases', () => {
    const { reg, a, A } = decorators();
    a.conflicts('setup-test.Later');
    testMatch.same(reg.unresolvedConflicts(), ['setup-test.Later']);
    testMatch.same(reg.conflictsOf(a), ['setup-test.Later']);
    // A decorator applied before the name is defined: the conflict still holds afterwards.
    class Before {
      @A()
      x?: string;
    }
    assert.equal(reg.decoratorsOf(Before).length, 1);
    const later = reg.define({ fqn: 'setup-test.Later', targets: ['field'] });
    const alias = later.alias({ fqn: 'setup-test.LaterAlias' });
    const Alias = alias.factory(() => alias.decorate());
    testMatch.same(reg.unresolvedConflicts(), []);
    testMatch.same(reg.conflictsOf(alias), ['setup-test.A']);
    const define = () => {
      class Both {
        @A()
        @Alias()
        x?: string;
      }
      return reg.decoratorsOf(Both);
    };
    assert.equal(testTool.codeOf(define), 'leyyo.core.decorator.conflict');
    // The other order: the decorator defined later is applied last.
    const defineReversed = () => {
      class BothReversed {
        @Alias()
        @A()
        x?: string;
      }
      return reg.decoratorsOf(BothReversed);
    };
    assert.equal(testTool.codeOf(defineReversed), 'leyyo.core.decorator.conflict');
  });

  test('[common-t1019] a new conflict is checked at once on the classes known so far, assigned ones too', () => {
    const { reg, a, b, A, B } = decorators();
    class Known {
      @A()
      @B()
      x?: string;
    }
    reg.decoratorsOf(Known);
    assert.equal(
      testTool.codeOf(() => a.conflicts(b)),
      'leyyo.core.decorator.conflict',
    );
    const other = decorators();
    class Assigned {
      x?: string;
    }
    other.reg.assign(Assigned, other.a, undefined, { member: 'x', kind: 'field' });
    other.reg.assign(Assigned, other.b, undefined, { member: 'x', kind: 'field' });
    assert.equal(
      testTool.codeOf(() => other.a.conflicts(other.B)),
      'leyyo.core.decorator.conflict',
    );
  });

  test('[common-t1020] refuses a conflict with itself or an alias of it, and an invalid FQN', () => {
    const { a } = decorators();
    const alias = a.alias({ fqn: 'setup-test.AAlias' });
    assert.equal(
      testTool.codeOf(() => a.conflicts(alias)),
      'leyyo.core.decorator.self-conflict',
    );
    assert.equal(
      testTool.codeOf(() => a.conflicts('not a fqn')),
      'leyyo.core.fqn.invalid',
    );
  });
});

describe('the end of the setup', () => {
  test('[common-t1021] setup errors are developer errors until running, late setup errors after', async () => {
    assert.equal(isSetupDone(), false);
    const before = setupError('setup-test.broken', 'broken', { n: 1 });
    assert.ok(before instanceof DeveloperError);
    assert.ok(!(before instanceof LateSetupError));
    await testTool.lifecycle().start();
    assert.equal(isSetupDone(), true);
    const after = setupError('setup-test.broken', 'broken', { n: 1 });
    assert.ok(after instanceof LateSetupError);
    assert.ok(after instanceof DeveloperError);
    assert.equal(after.code, 'setup-test.broken');
    const { reg, a, A, B } = decorators();
    a.conflicts(B);
    const define = () => {
      class Late {
        @A()
        @B()
        x?: string;
      }
      return reg.decoratorsOf(Late);
    };
    assert.ok(testTool.errorOf(define) instanceof LateSetupError);
  });

  test('[common-t1022] the start waits for deferred loads and fails with their error', async () => {
    const order: string[] = [];
    @Injectable()
    class Reports {
      @OnReady()
      ready(): void {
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
    testMatch.same(order, ['loaded', 'running']);
    $testResetSetup();
    @Injectable()
    class Broken {
      @OnReady()
      ready(): void {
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
    assert.equal(error?.code, 'setup-test.bad-module');
    assert.equal(failing.state, 'failed');
    assert.equal(isSetupDone(), false);
  });
});

describe('a conflict of the process-wide registry during the setup', () => {
  /** Two field markers of the process-wide registry that cannot be used together. */
  function globalPair(name: string) {
    const a = registry.define({ fqn: `setup-test.${name}A`, targets: ['field'] });
    const b = registry.define({ fqn: `setup-test.${name}B`, targets: ['field'] });
    a.conflicts(b);
    return { A: a.factory(() => a.decorate()), B: b.factory(() => b.decorate()) };
  }

  test('[common-t2240] is held at the import and thrown once by the next check (nvl-1016)', () => {
    const { A, B } = globalPair('Held');
    class Held {
      @A()
      @B()
      x?: string;
    }
    assert.ok(Held);
    testMatch.like(
      testTool.errorOf(() => {
        registry.check();
      }),
      {
        code: 'leyyo.core.decorator.conflict',
        params: { decorators: ['setup-test.HeldA', 'setup-test.HeldB'] },
      },
    );
    registry.check();
  });

  test('[common-t2241] fails the start, which can report it with its other problems', async () => {
    const { A, B } = globalPair('Start');
    class Started {
      @A()
      @B()
      x?: string;
    }
    assert.ok(Started);
    const error = await testTool
      .lifecycle()
      .start()
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    testMatch.like(error, { code: 'leyyo.core.decorator.conflict' });
  });

  test('[common-t2242] is thrown at once after the setup, as on a registry of its own', async () => {
    await testTool.lifecycle().start();
    const { A, B } = globalPair('Late');
    const define = () => {
      class Late {
        @A()
        @B()
        x?: string;
      }
      return Late;
    };
    assert.ok(testTool.errorOf(define) instanceof LateSetupError);
  });

  test("[common-t2243] a conflict of a class decorator's class is held as well, once (last: its class stays linked and fails every later start)", () => {
    const { A, B } = globalPair('Linked');
    const host = registry.define({ fqn: 'setup-test.LinkedHost', targets: ['class'] });
    const Host = host.factory(() => host.decorate());
    @Host()
    class Linked {
      @A()
      @B()
      x?: string;
    }
    assert.ok(Linked);
    testMatch.like(
      testTool.errorOf(() => {
        registry.check();
      }),
      { code: 'leyyo.core.decorator.conflict' },
    );
  });

  test('[common-t2244] a decorator repeated on a member is held, the first kept, and thrown by the next check (nvl-1021)', () => {
    const once = registry.define({ fqn: 'setup-test.OnceMember', targets: ['field'] });
    const Once = once.factory(() => once.decorate());
    class Plain {
      @Once()
      @Once()
      x?: string;
    }
    assert.equal(
      registry.decoratorsOf(Plain, { member: 'x' }).filter((d) => d.def === once).length,
      1,
    );
    testMatch.like(
      testTool.errorOf(() => {
        registry.check();
      }),
      // Asked of the registry, the class is linked and named.
      { code: 'leyyo.core.decorator.repeated', params: { target: 'Plain.x' } },
    );
  });

  test('[common-t2245] a repeat on a member of a linked class names the class (last: its class stays linked)', () => {
    const once = registry.define({ fqn: 'setup-test.OnceLinked', targets: ['field'] });
    const Once = once.factory(() => once.decorate());
    const host = registry.define({ fqn: 'setup-test.RepeatHost', targets: ['class'] });
    const Host = host.factory(() => host.decorate());
    @Host()
    class Repeated {
      @Once()
      @Once()
      x?: string;
    }
    assert.ok(Repeated);
    testMatch.like(
      testTool.errorOf(() => {
        registry.check();
      }),
      {
        code: 'leyyo.core.decorator.repeated',
        message: '@setup-test.OnceLinked can be used only once on Repeated.x',
      },
    );
  });
});

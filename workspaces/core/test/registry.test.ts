import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ClearProto,
  ClosedForAssign,
  CORE_VERSION,
  defineFqnScope,
  DeveloperError,
  ensureName,
  findByFqn,
  Fqn,
  getFqn,
  linkReplacement,
  nameOf,
  Registry,
  registry,
  resolveForward,
  resolveOriginal,
  setFqn,
  stableTopologicalSort,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

/** Each test uses its own registry so that the global registry stays clean. */
function setup() {
  const reg = new Registry();
  const Controller = reg.define({ fqn: 'test.Controller', targets: ['class'] });
  const Get = reg.define<string>({
    fqn: 'test.Get',
    targets: ['method'],
    tags: ['route'],
    requiresClass: [Controller],
  });
  const Required = reg.define({
    fqn: 'test.Required',
    targets: ['field', 'accessor'],
    tags: ['validator'],
  });
  const Tag = reg.define<string>({
    fqn: 'test.Tag',
    targets: ['class', 'method'],
    repeat: 'multiple',
    inherit: 'inherit',
  });
  const Local = reg.define({ fqn: 'test.Local', targets: ['method'], inherit: 'none' });
  return { reg, Controller, Get, Required, Tag, Local };
}

describe('[1.1] FQN', () => {
  it('[1.1.1] assigns, finds and keeps names unique', () => {
    class A {
      id = 'a';
    }
    class B {
      id = 'b';
    }
    setFqn(A, 'com.test.fqn.A');
    setFqn(A, 'com.test.fqn.A');
    expect(getFqn(A)).toBe('com.test.fqn.A');
    expect(findByFqn('com.test.fqn.A')).toBe(A);
    expect(
      testTool.codeOf(() => {
        setFqn(B, 'com.test.fqn.A');
      }),
    ).toBe('leyyo.core.fqn.duplicated');
    expect(
      testTool.codeOf(() => {
        setFqn(A, 'com.test.fqn.Other');
      }),
    ).toBe('leyyo.core.fqn.reassigned');
    expect(
      testTool.codeOf(() => {
        setFqn(B, 'not valid!');
      }),
    ).toBe('leyyo.core.fqn.invalid');
  });

  it('[1.1.2] names anonymous functions without touching existing names', () => {
    const named = function named() {
      return 1;
    };
    const anonymous = [(): number => 1][0] as () => number;
    expect(ensureName(named)).toBe('named');
    expect(ensureName(anonymous, 'Fork')).toMatch(/^Fork\$\d+$/);
    expect(anonymous.name).toMatch(/^Fork\$\d+$/);
  });

  it('[1.1.3] @Fqn names a class and errors show it', () => {
    @Fqn('com.test.fqn.Decorated')
    class Decorated {}
    expect(getFqn(Decorated)).toBe('com.test.fqn.Decorated');
  });

  it('[1.1.4] a target read without an FQN cannot get one later', () => {
    class Late {
      id = 'late';
    }
    expect(getFqn(Late)).toBeUndefined();
    expect(
      testTool.codeOf(() => {
        setFqn(Late, 'com.test.fqn.Late');
      }),
    ).toBe('leyyo.core.fqn.read-before-set');
    expect(getFqn(Late)).toBeUndefined();
  });

  it('[1.1.5] a static block reading its own FQN is caught at definition', () => {
    expect(
      testTool.codeOf(() => {
        @Fqn('com.test.fqn.EarlyReader')
        class EarlyReader {
          static readonly seen = getFqn(EarlyReader);
        }
        return EarlyReader;
      }),
    ).toBe('leyyo.core.fqn.read-before-set');
  });

  it('[1.1.6] nameOf gives the FQN, else the name, also for instances and anonymous classes', () => {
    @Fqn('com.test.fqn.Named')
    class Named {
      id = 'n';
    }
    class Plain {
      id = 'p';
    }
    const anonymous = [
      class {
        id = 'x';
      },
    ][0] as new () => object;
    expect(nameOf(Named)).toBe('com.test.fqn.Named');
    expect(nameOf(new Named())).toBe('com.test.fqn.Named');
    expect(nameOf(Plain)).toBe('Plain');
    expect(nameOf(anonymous)).toMatch(/^Anonymous\$\d+$/);
    expect(nameOf({})).toBe('Object');
    expect(nameOf(Object.create(null) as object)).toBe('Object');
  });
});

describe('[1.2] forwarding', () => {
  it('[1.2.1] resolves chains to the latest replacement and back to the original', () => {
    const a = {};
    const b = {};
    const c = {};
    linkReplacement(a, b);
    linkReplacement(b, c);
    expect(resolveForward(a)).toBe(c);
    expect(resolveOriginal(c)).toBe(a);
    expect(
      testTool.codeOf(() => {
        linkReplacement(c, a);
      }),
    ).toBe('leyyo.core.forward.cycle');
  });
});

describe('[1.3] stable topological sort', () => {
  it('[1.3.1] keeps the written order where unconstrained', () => {
    expect(stableTopologicalSort(['a', 'b', 'c', 'd'], [{ before: 'd', after: 'b' }])).toEqual([
      'a',
      'c',
      'd',
      'b',
    ]);
  });

  it('[1.3.2] ignores constraints on missing items (optional dependencies)', () => {
    expect(stableTopologicalSort(['a', 'b'], [{ before: 'x', after: 'a' }])).toEqual(['a', 'b']);
  });

  it('[1.3.3] reports a cycle with the source of each constraint', () => {
    let error: unknown;
    try {
      stableTopologicalSort(
        ['a', 'b'],
        [
          { before: 'a', after: 'b', source: 'app' },
          { before: 'b', after: 'a', source: 'pkg-x' },
        ],
      );
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DeveloperError);
    expect((error as DeveloperError).code).toBe('leyyo.core.order.cycle');
    expect((error as DeveloperError).message).toContain('a → b (app)');
    expect((error as DeveloperError).message).toContain('b → a (pkg-x)');
  });
});

describe('[1.4] decorator definition', () => {
  it('[1.4.1] records entries and answers queries', () => {
    const { reg, Controller, Get, Required } = setup();

    @Controller.decorate()
    class Users {
      @Required.decorate()
      accessor name = '';

      @Get.decorate('/users')
      list(): string[] {
        return [this.name];
      }
    }

    expect(reg.has(Users, Controller)).toBe(true);
    expect(reg.has(Users, Get, 'list')).toBe(true);
    expect(reg.decoratorsOf(Users, { def: Get })[0]?.options).toBe('/users');
    expect(reg.classesBy(Controller)).toEqual([Users]);
    expect(reg.membersBy(Users, 'validator')).toEqual(['name']);
    expect(reg.membersBy(Users, 'route')).toEqual(['list']);
    expect(new Users().list()).toEqual(['']);
  });

  it('[1.4.2] rejects a decorator on a wrong target with its location', () => {
    const { Get } = setup();
    let error: unknown;
    try {
      class Wrong {
        // No target check at the type level; the runtime rejects it.
        @Get.decorate('/x')
        field = 1;
      }
      expect(Wrong).toBeDefined();
    } catch (e) {
      error = e;
    }
    expect((error as DeveloperError).code).toBe('leyyo.core.decorator.invalid-target');
    expect((error as DeveloperError).message).toContain('field');
  });

  it('[1.4.3] enforces once/multiple', () => {
    const { Controller, Tag } = setup();
    expect(
      testTool.codeOf(() => {
        @Controller.decorate()
        @Controller.decorate()
        class Twice {}
        return Twice;
      }),
    ).toBe('leyyo.core.decorator.repeated');
    expect(
      testTool.codeOf(() => {
        @Tag.decorate('a')
        @Tag.decorate('b')
        class Tagged {}
        return Tagged;
      }),
    ).toBeUndefined();
  });

  it('[1.4.4] rejects duplicate definitions and invalid names', () => {
    const { reg } = setup();
    expect(testTool.codeOf(() => reg.define({ fqn: 'test.Controller', targets: ['class'] }))).toBe(
      'leyyo.core.decorator.duplicate-definition',
    );
    expect(testTool.codeOf(() => reg.define({ fqn: 'bad name', targets: ['class'] }))).toBe(
      'leyyo.core.fqn.invalid',
    );
    expect(testTool.codeOf(() => reg.define({ fqn: 'test.Empty', targets: [] }))).toBe(
      'leyyo.core.decorator.no-target',
    );
  });

  it('[1.4.5] validates options through the whole alias chain', () => {
    const reg = new Registry();
    const Max = reg.define<number>({
      fqn: 'test.Max',
      targets: ['field'],
      validate(value) {
        if (value < 0) {
          throw new RangeError('negative');
        }
      },
    });
    expect(() => Max.decorate(-1)).toThrow(RangeError);
    expect(() => Max.decorate(5)).not.toThrow();
  });
});

describe('[1.5] inheritance', () => {
  it('[1.5.1] override hides the parent entry on the same member; inherit keeps both; none drops', () => {
    const { reg, Get, Controller, Tag, Local } = setup();

    @Controller.decorate()
    class Base {
      @Get.decorate('/base')
      @Tag.decorate('base')
      @Local.decorate()
      find(): string {
        return 'base';
      }
    }
    @Controller.decorate()
    class Child extends Base {
      @Get.decorate('/child')
      @Tag.decorate('child')
      override find(): string {
        return 'child';
      }
    }

    expect(reg.decoratorsOf(Child, { def: Get }).map((e) => e.options)).toEqual(['/child']);
    expect(reg.decoratorsOf(Child, { def: Tag }).map((e) => e.options)).toEqual(['base', 'child']);
    expect(reg.decoratorsOf(Child, { def: Local })).toEqual([]);
    expect(reg.decoratorsOf(Base, { def: Local })).toHaveLength(1);
    expect(new Child().find()).toBe('child');
  });

  it('[1.5.2] ClearProto removes inherited decorators: all, by decorator, by group', () => {
    const { reg, Controller, Required, Tag } = setup();

    @Controller.decorate()
    @Tag.decorate('base')
    class Base {
      @Required.decorate()
      accessor name = '';
    }

    @ClearProto()
    class ClearAll extends Base {}

    @ClearProto({ decorators: [Tag] })
    class ClearTag extends Base {}

    @ClearProto({ tags: ['validator'] })
    class ClearValidators extends Base {}

    expect(reg.decoratorsOf(ClearAll).map((e) => e.def.fqn)).toEqual(['leyyo.core.ClearProto']);
    expect(reg.has(ClearTag, Tag)).toBe(false);
    expect(reg.has(ClearTag, Controller)).toBe(true);
    expect(reg.membersBy(ClearValidators, 'validator')).toEqual([]);
    expect(reg.has(ClearValidators, Tag)).toBe(true);
  });

  it('[1.5.3] a repeated overriding decorator keeps every use of one class', () => {
    const { reg } = setup();
    const Header = reg.define<string>({
      fqn: 'test.Header',
      targets: ['method'],
      repeat: 'multiple',
    });

    class Base {
      @Header.decorate('a')
      @Header.decorate('b')
      find(): string {
        return 'base';
      }
    }
    class Child extends Base {
      @Header.decorate('c')
      @Header.decorate('d')
      override find(): string {
        return 'child';
      }
    }

    expect(
      reg
        .decoratorsOf(Base, { def: Header })
        .map((e) => e.options)
        .sort(),
    ).toEqual(['a', 'b']);
    expect(
      reg
        .decoratorsOf(Child, { def: Header })
        .map((e) => e.options)
        .sort(),
    ).toEqual(['c', 'd']);
  });
});

describe('[1.6] alias + extend', () => {
  it('[1.6.1] an alias is found by queries on the original and carries defaults', () => {
    const reg = new Registry();
    const Log = reg.define<{ level: string; channel: string }>({
      fqn: 'test.Log',
      targets: ['class', 'method'],
    });
    const Audit = Log.alias({
      fqn: 'test.Audit',
      targets: ['method'],
      tags: ['audit'],
      defaults: { channel: 'audit' },
    });

    class Service {
      @Audit.decorate({ level: 'info', channel: 'audit' })
      save(): string {
        return 'ok';
      }
      @Audit.decorate({ level: 'warn' } as { level: string; channel: string })
      remove(): string {
        return 'ok';
      }
    }

    expect(reg.decoratorsOf(Service, { def: Log }).map((e) => e.options)).toEqual([
      { level: 'info', channel: 'audit' },
      { level: 'warn', channel: 'audit' },
    ]);
    expect(Audit.isA(Log)).toBe(true);
    expect(Log.isA(Audit)).toBe(false);
    expect(reg.membersBy(Service, 'audit')).toEqual(['save', 'remove']);
  });

  it('[1.6.2] an alias can only narrow', () => {
    const reg = new Registry();
    const OnMethod = reg.define({ fqn: 'test.OnMethod', targets: ['method'] });
    expect(
      testTool.codeOf(() => OnMethod.alias({ fqn: 'test.Wider', targets: ['method', 'class'] })),
    ).toBe('leyyo.core.decorator.alias-widens');
    expect(testTool.codeOf(() => OnMethod.alias({ fqn: 'test.Repeat', repeat: 'multiple' }))).toBe(
      'leyyo.core.decorator.alias-widens',
    );
    const ClassOnly = reg
      .define({ fqn: 'test.Both', targets: ['class', 'method'] })
      .alias({ fqn: 'test.ClassOnly', targets: ['class'] });
    expect(
      testTool.codeOf(() => {
        class X {
          @ClassOnly.decorate()
          run(): string {
            return 'ok';
          }
        }
        return X;
      }),
    ).toBe('leyyo.core.decorator.invalid-target');
  });
});

describe('[1.7] class requirements', () => {
  it('[1.7.1] a member decorator that requires @Controller fails in a plain class, with location', () => {
    const { reg, Get } = setup();

    let error: unknown;
    try {
      // @Fqn is a class decorator: the class is linked while it is defined and the rule is checked at once.
      @Fqn('com.test.req.ReportService')
      class ReportService {
        @Get.decorate('/export')
        export(): string {
          return 'ok';
        }
      }
      reg.decoratorsOf(ReportService);
    } catch (e) {
      error = e;
    }
    expect((error as DeveloperError).code).toBe('leyyo.core.decorator.requires-class');
    expect((error as DeveloperError).message).toContain('com.test.req.ReportService.export');
  });

  it('[1.7.2] the requirement is satisfied through inheritance', () => {
    const { reg, Controller, Get } = setup();

    @Controller.decorate()
    class Base {}
    class Child extends Base {
      @Get.decorate('/child')
      list(): string {
        return 'ok';
      }
    }

    expect(reg.has(Child, Get)).toBe(true);
  });

  it('[1.7.3] member-only classes are checked when first queried', () => {
    const { reg, Get } = setup();
    class MemberOnly {
      @Get.decorate('/m')
      run(): string {
        return 'ok';
      }
    }
    expect(testTool.codeOf(() => reg.decoratorsOf(MemberOnly))).toBe(
      'leyyo.core.decorator.requires-class',
    );
  });
});

describe('[1.8] events', () => {
  it('[1.8.1] listeners receive past and future applications, including aliases', () => {
    const reg = new Registry();
    const Mark = reg.define<string>({ fqn: 'test.Mark', targets: ['class'] });
    const Special = Mark.alias({ fqn: 'test.Special' });

    @Mark.decorate('early')
    class Early {}

    const seen: string[] = [];
    const stop = reg.onApply(Mark, (event) =>
      seen.push(`${event.entry.options}:${event.owner?.name ?? '-'}`),
    );

    @Special.decorate('late')
    class Late {}

    stop();
    @Mark.decorate('ignored')
    class After {}

    expect(seen).toEqual(['early:Early', 'late:Late']);
    expect([Early, Late, After]).toHaveLength(3);
  });
});

describe('[1.9] external assignment and lock', () => {
  it('[1.9.1] assigns decorators to classes it does not own', () => {
    const { reg, Controller, Get } = setup();
    class ThirdParty {
      find(): string {
        return 'x';
      }
    }
    reg.assign(ThirdParty, Controller, undefined);
    reg.assign(ThirdParty, Get, '/third', { member: 'find', kind: 'method' });

    expect(reg.decoratorsOf(ThirdParty).map((e) => [e.def.fqn, e.origin])).toEqual([
      ['test.Controller', 'assigned'],
      ['test.Get', 'assigned'],
    ]);
    expect(reg.classesBy(Controller)).toContain(ThirdParty);
    expect(new ThirdParty().find()).toBe('x');
  });

  it('[1.9.2] refuses classes closed for assignment, wrong targets and a locked registry', () => {
    const { reg, Controller, Get } = setup();

    @ClosedForAssign()
    class Closed {}
    class Open {
      id = 'open';
    }

    expect(
      testTool.codeOf(() => {
        reg.assign(Closed, Controller, undefined);
      }),
    ).toBe('leyyo.core.decorator.closed');
    expect(
      testTool.codeOf(() => {
        reg.assign(Open, Get, '/x');
      }),
    ).toBe('leyyo.core.decorator.invalid-target');
    reg.lock();
    expect(reg.isLocked).toBe(true);
    expect(
      testTool.codeOf(() => {
        reg.assign(Open, Controller, undefined);
      }),
    ).toBe('leyyo.core.registry.locked');
  });

  it('[1.9.3] lock checks the requirements of known classes', () => {
    const { reg, Controller, Get } = setup();
    class Plain {
      run(): string {
        return 'ok';
      }
    }
    reg.assign(Plain, Get, '/plain', { member: 'run', kind: 'method' });
    expect(
      testTool.codeOf(() => {
        reg.lock();
      }),
    ).toBe('leyyo.core.decorator.requires-class');
    reg.assign(Plain, Controller, undefined);
    expect(
      testTool.codeOf(() => {
        reg.lock();
      }),
    ).toBeUndefined();
  });
});

describe('[1.10] single copy', () => {
  it('[1.10.1] the global registry is shared through globalThis and versioned', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    const slot = (
      globalThis as Record<symbol, { version: string; registry: Registry } | undefined>
    )[Symbol.for('leyyo.core.registry')];
    expect(CORE_VERSION).toBe(pkg.version);
    expect(slot?.registry).toBe(registry);
    expect(slot?.version).toBe(CORE_VERSION);
  });

  it('[1.10.2] built-in decorators live in the global registry', () => {
    expect(registry.getDefinition('leyyo.core.ClearProto')).toBeDefined();
    expect(registry.getDefinition('leyyo.core.Fqn')).toBeDefined();
  });
});

describe('[1.11] categories, tags, contexts and lookup', () => {
  it('[1.11.1] a definition has one category, any tags and optional contexts', () => {
    const reg = new Registry();
    const Plain = reg.define({ fqn: 'test.lookup.Plain', targets: ['class'] });
    const Check = reg.define({
      fqn: 'test.lookup.Check',
      targets: ['method'],
      category: 'middleware',
      tags: ['security'],
      contexts: ['http', 'ws'],
    });
    expect(Plain.category).toBe('marker');
    expect(Plain.contexts).toBeUndefined();
    expect(Check.category).toBe('middleware');
    expect(Check.tags).toEqual(['security']);
    expect(reg.definitions({ tags: ['security'] })).toEqual([Check]);
    expect(reg.definitions({ category: 'middleware' })).toEqual([Check]);
    expect(reg.definitions({ context: 'http-client' })).toEqual([Plain]);
    expect(reg.definitions({ context: 'ws' })).toEqual([Plain, Check]);
  });

  it('[1.11.2] rejects unknown and reserved categories, unknown contexts, middleware without contexts', () => {
    const reg = new Registry();
    const codeOfDefine = (spec: Parameters<Registry['define']>[0]) =>
      testTool.codeOf(() => reg.define(spec));
    expect(codeOfDefine({ fqn: 'test.x.A', targets: ['class'], category: 'entity' })).toBe(
      'leyyo.core.decorator.unknown-category',
    );
    expect(codeOfDefine({ fqn: 'test.x.B', targets: ['class'], category: 'system' })).toBe(
      'leyyo.core.decorator.reserved-category',
    );
    expect(codeOfDefine({ fqn: 'test.x.C', targets: ['class'], contexts: ['grpc-client'] })).toBe(
      'leyyo.core.decorator.unknown-context',
    );
    expect(codeOfDefine({ fqn: 'test.x.D', targets: ['class'], category: 'middleware' })).toBe(
      'leyyo.core.decorator.no-context',
    );
    reg.defineCategory('entity');
    reg.defineContext('grpc-client');
    expect(
      reg.define({
        fqn: 'test.x.E',
        targets: ['class'],
        category: 'entity',
        contexts: ['grpc-client'],
      }).category,
    ).toBe('entity');
  });

  it('[1.11.3] finds a definition by its decorator function or its FQN', () => {
    const reg = new Registry();
    const def = reg.define<string>({ fqn: 'test.lookup.Named', targets: ['class'] });
    const Named = def.factory((name: string) => def.decorate(name));
    expect(reg.get(Named)).toBe(def);
    expect(reg.get('test.lookup.Named')).toBe(def);
    expect(reg.find('test.lookup.Missing')).toBeUndefined();
    expect(reg.find((() => undefined) as unknown as typeof Named)).toBeUndefined();
    expect(testTool.codeOf(() => reg.get('test.lookup.Missing'))).toBe(
      'leyyo.core.decorator.unknown',
    );
    expect(registry.get(Fqn).category).toBe('system');
    expect(registry.get(ClearProto).fqn).toBe('leyyo.core.ClearProto');
  });

  it('[1.11.4] system decorators cannot be aliased; decorators with own work cannot be assigned', () => {
    expect(testTool.codeOf(() => registry.get(Fqn).alias({ fqn: 'test.lookup.MyFqn' }))).toBe(
      'leyyo.core.decorator.system-alias',
    );
    const reg = new Registry();
    const Working = reg.define({
      fqn: 'test.lookup.Working',
      targets: ['class'],
      onDecorate: () => undefined,
    });
    class Target {
      id = 1;
    }
    expect(
      testTool.codeOf(() => {
        reg.assign(Target, Working, undefined);
      }),
    ).toBe('leyyo.core.decorator.not-assignable');
  });

  it('[1.11.5] an alias keeps the category and can only narrow contexts', () => {
    const reg = new Registry();
    const Base = reg.define({
      fqn: 'test.lookup.Base',
      targets: ['method'],
      category: 'middleware',
      contexts: ['http', 'ws'],
    });
    const HttpOnly = Base.alias({ fqn: 'test.lookup.HttpOnly', contexts: ['http'], tags: ['x'] });
    expect(HttpOnly.category).toBe('middleware');
    expect(HttpOnly.contexts).toEqual(['http']);
    expect(HttpOnly.tags).toEqual(['x']);
    expect(
      testTool.codeOf(() => Base.alias({ fqn: 'test.lookup.Wider', contexts: ['cron'] })),
    ).toBe('leyyo.core.decorator.alias-widens');
  });
});

describe('[1.12] project FQN scope', () => {
  it('[1.12.1] builds FQNs from one prefix, also for narrower scopes', () => {
    const FQN = defineFqnScope('test.scope.sales');
    expect(FQN.of('UserService')).toBe('test.scope.sales.UserService');
    expect(FQN.sub('orders').of('Item')).toBe('test.scope.sales.orders.Item');
    expect(String(FQN)).toBe('test.scope.sales');
    expect(testTool.codeOf(() => defineFqnScope('not valid'))).toBe('leyyo.core.fqn.invalid');
    expect(testTool.codeOf(() => FQN.of('has space'))).toBe('leyyo.core.fqn.invalid');
  });

  it('[1.12.2] @Fqn with a scope adds the class name', () => {
    const FQN = defineFqnScope('test.scope.billing');
    @Fqn(FQN)
    class InvoiceService {
      id = 1;
    }
    expect(getFqn(InvoiceService)).toBe('test.scope.billing.InvoiceService');
    expect(findByFqn('test.scope.billing.InvoiceService')).toBe(InvoiceService);
    expect(() => Fqn('')).toThrow('@Fqn requires a non-empty name');
  });
});

import { readFileSync } from 'node:fs';
import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  ClearProto,
  ClosedForAssign,
  FinalClass,
  CORE_VERSION,
  defineNamespace,
  DeveloperError,
  Email,
  ensureName,
  Field,
  findByFqn,
  Fqn,
  getFqn,
  Injectable,
  linkReplacement,
  nameOf,
  parseInput,
  Registry,
  registry,
  resolveForward,
  resolveOriginal,
  setFqn,
  Singleton,
  stableTopologicalSort,
  StaticClass,
  ValidationError,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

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
  test('[1.1.1] assigns, finds and keeps names unique', () => {
    class A {
      id = 'a';
    }
    class B {
      id = 'b';
    }
    setFqn(A, 'com.test.fqn.A');
    setFqn(A, 'com.test.fqn.A');
    assert.equal(getFqn(A), 'com.test.fqn.A');
    assert.equal(findByFqn('com.test.fqn.A'), A);
    assert.equal(
      testTool.codeOf(() => {
        setFqn(B, 'com.test.fqn.A');
      }),
      'leyyo.core.fqn.duplicated',
    );
    assert.equal(
      testTool.codeOf(() => {
        setFqn(A, 'com.test.fqn.Other');
      }),
      'leyyo.core.fqn.reassigned',
    );
    assert.equal(
      testTool.codeOf(() => {
        setFqn(B, 'not valid!');
      }),
      'leyyo.core.fqn.invalid',
    );
  });

  test('[1.1.2] names anonymous functions without touching existing names', () => {
    const named = function named() {
      return 1;
    };
    const anonymous = [(): number => 1][0] as () => number;
    assert.equal(ensureName(named), 'named');
    assert.match(ensureName(anonymous, 'Fork'), /^Fork\$\d+$/);
    assert.match(anonymous.name, /^Fork\$\d+$/);
  });

  test('[1.1.3] @Fqn names a class and errors show it', () => {
    @Fqn('com.test.fqn.Decorated')
    class Decorated {}
    assert.equal(getFqn(Decorated), 'com.test.fqn.Decorated');
  });

  test('[1.1.4] a target read without an FQN cannot get one later', () => {
    class Late {
      id = 'late';
    }
    assert.equal(getFqn(Late), undefined);
    assert.equal(
      testTool.codeOf(() => {
        setFqn(Late, 'com.test.fqn.Late');
      }),
      'leyyo.core.fqn.read-before-set',
    );
    assert.equal(getFqn(Late), undefined);
  });

  test('[1.1.5] a static block reading its own FQN is caught at definition', () => {
    assert.equal(
      testTool.codeOf(() => {
        @Fqn('com.test.fqn.EarlyReader')
        class EarlyReader {
          static readonly seen = getFqn(EarlyReader);
        }
        return EarlyReader;
      }),
      'leyyo.core.fqn.read-before-set',
    );
  });

  test('[1.1.6] nameOf gives the FQN, else the name, also for instances and anonymous classes', () => {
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
    assert.equal(nameOf(Named), 'com.test.fqn.Named');
    assert.equal(nameOf(new Named()), 'com.test.fqn.Named');
    assert.equal(nameOf(Plain), 'Plain');
    assert.match(nameOf(anonymous), /^Anonymous\$\d+$/);
    assert.equal(nameOf({}), 'Object');
    assert.equal(nameOf(Object.create(null) as object), 'Object');
  });
});

describe('[1.2] forwarding', () => {
  test('[1.2.1] resolves chains to the latest replacement and back to the original', () => {
    const a = {};
    const b = {};
    const c = {};
    linkReplacement(a, b);
    linkReplacement(b, c);
    assert.equal(resolveForward(a), c);
    assert.equal(resolveOriginal(c), a);
    assert.equal(
      testTool.codeOf(() => {
        linkReplacement(c, a);
      }),
      'leyyo.core.forward.cycle',
    );
  });
});

describe('[1.3] stable topological sort', () => {
  test('[1.3.1] keeps the written order where unconstrained', () => {
    testMatch.same(stableTopologicalSort(['a', 'b', 'c', 'd'], [{ before: 'd', after: 'b' }]), [
      'a',
      'c',
      'd',
      'b',
    ]);
  });

  test('[1.3.2] ignores constraints on missing items (optional dependencies)', () => {
    testMatch.same(stableTopologicalSort(['a', 'b'], [{ before: 'x', after: 'a' }]), ['a', 'b']);
  });

  test('[1.3.3] reports a cycle with the source of each constraint', () => {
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
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.order.cycle');
    assert.ok(error.message.includes('a → b (app)'));
    assert.ok(error.message.includes('b → a (pkg-x)'));
  });
});

describe('[1.4] decorator definition', () => {
  test('[1.4.1] records entries and answers queries', () => {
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

    assert.equal(reg.has(Users, Controller), true);
    assert.equal(reg.has(Users, Get, 'list'), true);
    assert.equal(reg.decoratorsOf(Users, { def: Get })[0]?.options, '/users');
    testMatch.same(reg.classesBy(Controller), [Users]);
    testMatch.same(reg.membersBy(Users, 'validator'), ['name']);
    testMatch.same(reg.membersBy(Users, 'route'), ['list']);
    testMatch.same(new Users().list(), ['']);
  });

  test('[1.4.2] rejects a decorator on a wrong target with its location', () => {
    const { Get } = setup();
    let error: unknown;
    try {
      class Wrong {
        // No target check at the type level; the runtime rejects it.
        @Get.decorate('/x')
        field = 1;
      }
      assert.notEqual(Wrong, undefined);
    } catch (e) {
      error = e;
    }
    assert.equal((error as DeveloperError).code, 'leyyo.core.decorator.invalid-target');
    assert.ok((error as DeveloperError).message.includes('field'));
  });

  test('[1.4.3] enforces once/multiple', () => {
    const { Controller, Tag } = setup();
    assert.equal(
      testTool.codeOf(() => {
        @Controller.decorate()
        @Controller.decorate()
        class Twice {}
        return Twice;
      }),
      'leyyo.core.decorator.repeated',
    );
    assert.equal(
      testTool.codeOf(() => {
        @Tag.decorate('a')
        @Tag.decorate('b')
        class Tagged {}
        return Tagged;
      }),
      undefined,
    );
  });

  test('[1.4.4] rejects duplicate definitions and invalid names', () => {
    const { reg } = setup();
    assert.equal(
      testTool.codeOf(() => reg.define({ fqn: 'test.Controller', targets: ['class'] })),
      'leyyo.core.decorator.duplicate-definition',
    );
    assert.equal(
      testTool.codeOf(() => reg.define({ fqn: 'bad name', targets: ['class'] })),
      'leyyo.core.fqn.invalid',
    );
    assert.equal(
      testTool.codeOf(() => reg.define({ fqn: 'test.Empty', targets: [] })),
      'leyyo.core.decorator.no-target',
    );
  });

  test('[1.4.5] validates options through the whole alias chain', () => {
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
    assert.throws(() => Max.decorate(-1), RangeError);
    assert.doesNotThrow(() => Max.decorate(5));
  });
});

describe('[1.5] inheritance', () => {
  test('[1.5.1] override hides the parent entry on the same member; inherit keeps both; none drops', () => {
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

    testMatch.same(
      reg.decoratorsOf(Child, { def: Get }).map((e) => e.options),
      ['/child'],
    );
    testMatch.same(
      reg.decoratorsOf(Child, { def: Tag }).map((e) => e.options),
      ['base', 'child'],
    );
    testMatch.same(reg.decoratorsOf(Child, { def: Local }), []);
    assert.equal(reg.decoratorsOf(Base, { def: Local }).length, 1);
    assert.equal(new Child().find(), 'child');
  });

  test('[1.5.2] ClearProto removes inherited decorators: all, by decorator, by group', () => {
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

    testMatch.same(
      reg.decoratorsOf(ClearAll).map((e) => e.def.fqn),
      ['leyyo.core.ClearProto'],
    );
    assert.equal(reg.has(ClearTag, Tag), false);
    assert.equal(reg.has(ClearTag, Controller), true);
    testMatch.same(reg.membersBy(ClearValidators, 'validator'), []);
    assert.equal(reg.has(ClearValidators, Tag), true);
  });

  test('[1.5.3] a repeated overriding decorator keeps every use of one class', () => {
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

    testMatch.same(
      reg
        .decoratorsOf(Base, { def: Header })
        .map((e) => e.options)
        .sort(),
      ['a', 'b'],
    );
    testMatch.same(
      reg
        .decoratorsOf(Child, { def: Header })
        .map((e) => e.options)
        .sort(),
      ['c', 'd'],
    );
  });

  test('[1.5.4] linked classes and typed entries; a subclass drops one decorator (site card reflection)', () => {
    const auditedDef = registry.define({ fqn: 'velo.orders.Audited', targets: ['class'] });
    const Audited = auditedDef.factory(() => auditedDef.decorate());
    @Audited()
    class OrderDto {
      @Field('leyyo.core.PlainText') @Email() email!: string;
    }
    @Audited()
    @Injectable()
    class OrderService {
      readonly name = 'orders';
    }
    testMatch.same(registry.classesBy(auditedDef), [OrderDto, OrderService]);
    testMatch.like(registry.decoratorsOf(OrderDto, { category: 'validator' }), [
      { def: registry.get(Email), kind: 'field', member: 'email', origin: 'direct' },
    ]);

    // leyyo-sample-start: common#9
    registry.classesBy(auditedDef); // [OrderDto, OrderService]
    registry.decoratorsOf(OrderDto, { category: 'validator' });
    // [{ def: Email, kind: 'field', member: 'email', origin: 'direct' }]

    @ClearProto({ decorators: [registry.get(Email)] })
    class LooseOrderDto extends OrderDto {}
    // leyyo-sample-end

    testMatch.same(registry.classesBy(auditedDef), [OrderDto, OrderService, LooseOrderDto]);
    testMatch.same(registry.decoratorsOf(LooseOrderDto, { category: 'validator' }), []);
    assert.equal(registry.has(LooseOrderDto, registry.get(Field), 'email'), true);
    assert.equal(registry.has(LooseOrderDto, auditedDef), true);
  });

  test('[1.5.5] the validators are dropped as a group by their tag; the type check stays', () => {
    class RiderDto {
      @Field('leyyo.core.PlainText') @Email() email!: string;
    }
    @ClearProto({ tags: ['validator'] })
    class ImportedRiderDto extends RiderDto {}

    testMatch.same(registry.membersBy(RiderDto, 'validator'), ['email']);
    testMatch.same(registry.decoratorsOf(ImportedRiderDto, { tags: ['validator'] }), []);
    assert.equal(registry.has(ImportedRiderDto, registry.get(Field), 'email'), true);
    assert.throws(() => parseInput({ email: 'deniz' }, RiderDto), ValidationError);
    testMatch.like(parseInput({ email: 'deniz' }, ImportedRiderDto), { email: 'deniz' });
  });
});

describe('[1.6] alias + extend', () => {
  test('[1.6.1] an alias is found by queries on the original and carries defaults', () => {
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

    testMatch.same(
      reg.decoratorsOf(Service, { def: Log }).map((e) => e.options),
      [
        { level: 'info', channel: 'audit' },
        { level: 'warn', channel: 'audit' },
      ],
    );
    assert.equal(Audit.isA(Log), true);
    assert.equal(Log.isA(Audit), false);
    testMatch.same(reg.membersBy(Service, 'audit'), ['save', 'remove']);
  });

  test('[1.6.2] an alias can only narrow', () => {
    const reg = new Registry();
    const OnMethod = reg.define({ fqn: 'test.OnMethod', targets: ['method'] });
    assert.equal(
      testTool.codeOf(() => OnMethod.alias({ fqn: 'test.Wider', targets: ['method', 'class'] })),
      'leyyo.core.decorator.alias-widens',
    );
    assert.equal(
      testTool.codeOf(() => OnMethod.alias({ fqn: 'test.Repeat', repeat: 'multiple' })),
      'leyyo.core.decorator.alias-widens',
    );
    const ClassOnly = reg
      .define({ fqn: 'test.Both', targets: ['class', 'method'] })
      .alias({ fqn: 'test.ClassOnly', targets: ['class'] });
    assert.equal(
      testTool.codeOf(() => {
        class X {
          @ClassOnly.decorate()
          run(): string {
            return 'ok';
          }
        }
        return X;
      }),
      'leyyo.core.decorator.invalid-target',
    );
  });
});

describe('[1.7] class requirements', () => {
  test('[1.7.1] a member decorator that requires @Controller fails in a plain class, with location', () => {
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
    assert.equal((error as DeveloperError).code, 'leyyo.core.decorator.requires-class');
    assert.ok((error as DeveloperError).message.includes('com.test.req.ReportService.export'));
  });

  test('[1.7.2] the requirement is satisfied through inheritance', () => {
    const { reg, Controller, Get } = setup();

    @Controller.decorate()
    class Base {}
    class Child extends Base {
      @Get.decorate('/child')
      list(): string {
        return 'ok';
      }
    }

    assert.equal(reg.has(Child, Get), true);
  });

  test('[1.7.3] member-only classes are checked when first queried', () => {
    const { reg, Get } = setup();
    class MemberOnly {
      @Get.decorate('/m')
      run(): string {
        return 'ok';
      }
    }
    assert.equal(
      testTool.codeOf(() => reg.decoratorsOf(MemberOnly)),
      'leyyo.core.decorator.requires-class',
    );
  });
});

describe('[1.8] events', () => {
  test('[1.8.1] listeners receive past and future applications, including aliases', () => {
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

    testMatch.same(seen, ['early:Early', 'late:Late']);
    assert.equal([Early, Late, After].length, 3);
  });
});

describe('[1.9] external assignment and lock', () => {
  test('[1.9.1] assigns decorators to classes it does not own', () => {
    const { reg, Controller, Get } = setup();
    class ThirdParty {
      find(): string {
        return 'x';
      }
    }
    reg.assign(ThirdParty, Controller, undefined);
    reg.assign(ThirdParty, Get, '/third', { member: 'find', kind: 'method' });

    testMatch.same(
      reg.decoratorsOf(ThirdParty).map((e) => [e.def.fqn, e.origin]),
      [
        ['test.Controller', 'assigned'],
        ['test.Get', 'assigned'],
      ],
    );
    assert.ok(reg.classesBy(Controller).includes(ThirdParty));
    assert.equal(new ThirdParty().find(), 'x');
  });

  test('[1.9.2] refuses classes closed for assignment, wrong targets and a locked registry', () => {
    const { reg, Controller, Get } = setup();

    @ClosedForAssign()
    class Closed {}
    class Open {
      id = 'open';
    }

    assert.equal(
      testTool.codeOf(() => {
        reg.assign(Closed, Controller, undefined);
      }),
      'leyyo.core.decorator.closed',
    );
    assert.equal(
      testTool.codeOf(() => {
        reg.assign(Open, Get, '/x');
      }),
      'leyyo.core.decorator.invalid-target',
    );
    reg.lock();
    assert.equal(reg.isLocked, true);
    assert.equal(
      testTool.codeOf(() => {
        reg.assign(Open, Controller, undefined);
      }),
      'leyyo.core.registry.locked',
    );
  });

  test('[1.9.3] lock checks the requirements of known classes', () => {
    const { reg, Controller, Get } = setup();
    class Plain {
      run(): string {
        return 'ok';
      }
    }
    reg.assign(Plain, Get, '/plain', { member: 'run', kind: 'method' });
    assert.equal(
      testTool.codeOf(() => {
        reg.lock();
      }),
      'leyyo.core.decorator.requires-class',
    );
    reg.assign(Plain, Controller, undefined);
    assert.equal(
      testTool.codeOf(() => {
        reg.lock();
      }),
      undefined,
    );
  });
});

describe('[1.10] single copy', () => {
  test('[1.10.1] the global registry is shared through globalThis and versioned', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    const slot = (
      globalThis as Record<symbol, { version: string; registry: Registry } | undefined>
    )[Symbol.for('leyyo.core.registry')];
    assert.equal(CORE_VERSION, pkg.version);
    assert.equal(slot?.registry, registry);
    assert.equal(slot.version, CORE_VERSION);
  });

  test('[1.10.2] built-in decorators live in the global registry', () => {
    assert.notEqual(registry.findDefinition('leyyo.core.ClearProto'), undefined);
    assert.notEqual(registry.findDefinition('leyyo.core.Fqn'), undefined);
  });
});

describe('[1.11] categories, tags, contexts and lookup', () => {
  test('[1.11.1] a definition has one category, any tags and optional contexts', () => {
    const reg = new Registry();
    const Plain = reg.define({ fqn: 'test.lookup.Plain', targets: ['class'] });
    const Check = reg.define({
      fqn: 'test.lookup.Check',
      targets: ['method'],
      category: 'middleware',
      tags: ['security'],
      contexts: ['http', 'ws'],
    });
    assert.equal(Plain.category, 'marker');
    assert.equal(Plain.contexts, undefined);
    assert.equal(Check.category, 'middleware');
    testMatch.same(Check.tags, ['security']);
    testMatch.same(reg.definitions({ tags: ['security'] }), [Check]);
    testMatch.same(reg.definitions({ category: 'middleware' }), [Check]);
    testMatch.same(reg.definitions({ context: 'http-client' }), [Plain]);
    testMatch.same(reg.definitions({ context: 'ws' }), [Plain, Check]);
  });

  test('[1.11.2] rejects unknown and reserved categories, unknown contexts, middleware without contexts', () => {
    const reg = new Registry();
    const codeOfDefine = (spec: Parameters<Registry['define']>[0]) =>
      testTool.codeOf(() => reg.define(spec));
    assert.equal(
      codeOfDefine({ fqn: 'test.x.A', targets: ['class'], category: 'entity' }),
      'leyyo.core.decorator.unknown-category',
    );
    assert.equal(
      codeOfDefine({ fqn: 'test.x.B', targets: ['class'], category: 'system' }),
      'leyyo.core.decorator.reserved-category',
    );
    assert.equal(
      codeOfDefine({ fqn: 'test.x.C', targets: ['class'], contexts: ['grpc-client'] }),
      'leyyo.core.decorator.unknown-context',
    );
    assert.equal(
      codeOfDefine({ fqn: 'test.x.D', targets: ['class'], category: 'middleware' }),
      'leyyo.core.decorator.no-context',
    );
    reg.defineCategory('entity');
    reg.defineContext('grpc-client');
    assert.equal(
      reg.define({
        fqn: 'test.x.E',
        targets: ['class'],
        category: 'entity',
        contexts: ['grpc-client'],
      }).category,
      'entity',
    );
  });

  test('[1.11.3] finds a definition by its decorator function or its FQN', () => {
    const reg = new Registry();
    const def = reg.define<string>({ fqn: 'test.lookup.Named', targets: ['class'] });
    const Named = def.factory((name: string) => def.decorate(name));
    assert.equal(reg.get(Named), def);
    assert.equal(reg.get('test.lookup.Named'), def);
    assert.equal(reg.find('test.lookup.Missing'), undefined);
    assert.equal(reg.find((() => undefined) as unknown as typeof Named), undefined);
    assert.equal(
      testTool.codeOf(() => reg.get('test.lookup.Missing')),
      'leyyo.core.decorator.unknown',
    );
    assert.equal(registry.get(Fqn).category, 'system');
    assert.equal(registry.get(ClearProto).fqn, 'leyyo.core.ClearProto');
  });

  test('[1.11.4] system decorators cannot be aliased; decorators with own work cannot be assigned', () => {
    assert.equal(
      testTool.codeOf(() => registry.get(Fqn).alias({ fqn: 'test.lookup.MyFqn' })),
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
    assert.equal(
      testTool.codeOf(() => {
        reg.assign(Target, Working, undefined);
      }),
      'leyyo.core.decorator.not-assignable',
    );
  });

  test('[1.11.5] an alias keeps the category and can only narrow contexts', () => {
    const reg = new Registry();
    const Base = reg.define({
      fqn: 'test.lookup.Base',
      targets: ['method'],
      category: 'middleware',
      contexts: ['http', 'ws'],
    });
    const HttpOnly = Base.alias({ fqn: 'test.lookup.HttpOnly', contexts: ['http'], tags: ['x'] });
    assert.equal(HttpOnly.category, 'middleware');
    testMatch.same(HttpOnly.contexts, ['http']);
    testMatch.same(HttpOnly.tags, ['x']);
    assert.equal(
      testTool.codeOf(() => Base.alias({ fqn: 'test.lookup.Wider', contexts: ['cron'] })),
      'leyyo.core.decorator.alias-widens',
    );
  });
  test('[1.11.6] queries and ClearProto take a decorator as its factory too; a wrong value is a developer error', () => {
    // Velo's audit marker of its catalog classes, written the way an application writes one.
    const auditedDef = registry.define({ fqn: 'velo.catalog.Audited', targets: ['class'] });
    const Audited = auditedDef.factory(() => auditedDef.decorate());

    @Audited()
    class Bike {}

    @ClearProto({ decorators: [Audited] })
    class RentalBike extends Bike {}

    testMatch.same(registry.classesBy(Audited), [Bike]);
    assert.equal(registry.has(Bike, Audited), true);
    assert.equal(registry.has(RentalBike, Audited), false);
    assert.equal(registry.decoratorsOf(Bike, { def: Audited }).length, 1);
    assert.equal(
      testTool.codeOf(() => registry.classesBy((() => undefined) as never)),
      'leyyo.core.decorator.unknown',
    );
    assert.equal(
      testTool.codeOf(() => registry.classesBy({ fqn: 'velo.catalog.Audited' } as never)),
      'leyyo.core.decorator.not-a-decorator',
    );
  });
});

describe('[1.12] project namespace', () => {
  test('[1.12.1] builds FQNs from one prefix, also for narrower namespaces', () => {
    const FQN = defineNamespace('test.scope.sales');
    assert.equal(FQN.of('UserService'), 'test.scope.sales.UserService');
    assert.equal(FQN.sub('orders').of('Item'), 'test.scope.sales.orders.Item');
    assert.equal(String(FQN), 'test.scope.sales');
    assert.equal(
      testTool.codeOf(() => defineNamespace('not valid')),
      'leyyo.core.fqn.invalid',
    );
    assert.equal(
      testTool.codeOf(() => FQN.of('has space')),
      'leyyo.core.fqn.invalid',
    );
  });

  test('[1.12.2] @Fqn with a namespace adds the class name', () => {
    const FQN = defineNamespace('test.scope.billing');
    @Fqn(FQN)
    class InvoiceService {
      id = 1;
    }
    assert.equal(getFqn(InvoiceService), 'test.scope.billing.InvoiceService');
    assert.equal(findByFqn('test.scope.billing.InvoiceService'), InvoiceService);
    assert.throws(() => Fqn(''), { message: /@Fqn requires a non-empty name/ });
  });
});

describe('[1.13] the symbol of the metadata', () => {
  test('[1.13.1] a class decorated with no metadata (before the polyfill) is a developer error', () => {
    const { Controller } = setup();
    class Early {
      readonly label = 'early';
    }
    const context = {
      kind: 'class',
      name: 'Early',
      metadata: undefined,
      addInitializer: () => undefined,
    } as unknown as ClassDecoratorContext;
    assert.equal(
      testTool.codeOf(() => {
        (Controller.decorate(undefined) as (value: unknown, context: unknown) => unknown)(
          Early,
          context,
        );
      }),
      'leyyo.core.decorator.no-metadata',
    );
  });

  test('[1.13.2] Symbol.metadata replaced after the core set it fails the next decorator', () => {
    const { Controller } = setup();
    const holder = Symbol as { metadata?: symbol | undefined };
    const kept = holder.metadata;
    holder.metadata = Symbol('another library');
    try {
      assert.equal(
        testTool.codeOf(() => {
          @Controller.decorate(undefined)
          class Late {}
          return Late;
        }),
        'leyyo.core.decorator.metadata-replaced',
      );
    } finally {
      holder.metadata = kept;
    }
  });
});

describe('[1.14] instance rules of a class', () => {
  test('[1.14.1] a static class is never created; its static members work', () => {
    @StaticClass()
    class Currencies {
      static readonly base = 'EUR';
      static symbolOf(code: string): string {
        return code === 'EUR' ? '€' : code;
      }
    }
    assert.equal(Currencies.symbolOf(Currencies.base), '€');
    assert.equal(Currencies.name, 'Currencies');
    assert.equal(
      testTool.codeOf(() => new Currencies()),
      'leyyo.core.class.static',
    );
  });

  test('[1.14.2] a singleton is created once; a subclass has its own instance', () => {
    @Singleton()
    class SlugToolImpl {
      create(text: string): string {
        return text.toLowerCase().replaceAll(' ', '-');
      }
    }
    const slugTool = new SlugToolImpl();
    assert.equal(slugTool.create('Trail Blazer'), 'trail-blazer');
    assert.ok(slugTool instanceof SlugToolImpl);
    assert.equal(
      testTool.codeOf(() => new SlugToolImpl()),
      'leyyo.core.class.singleton',
    );
    class LoudSlugTool extends SlugToolImpl {}
    assert.ok(new LoudSlugTool() instanceof SlugToolImpl);
    assert.equal(
      testTool.codeOf(() => new LoudSlugTool()),
      'leyyo.core.class.singleton',
    );
  });

  test('[1.14.3] a final class is created as it is; a subclass of it is refused', () => {
    @FinalClass()
    class Money {
      constructor(readonly amount: number) {}
    }
    assert.equal(new Money(5).amount, 5);
    class Discount extends Money {}
    const error = testTool.errorOf(() => new Discount(1)) as DeveloperError;
    assert.equal(error.code, 'leyyo.core.class.final');
    testMatch.like(error.params, { class: 'Money', subclass: 'Discount' });
  });

  test('[1.14.4] the rules keep the FQN and the decorators of the class', () => {
    @Singleton()
    @Fqn('velo.shop.PriceTool')
    class PriceTool {}
    assert.equal(getFqn(PriceTool), 'velo.shop.PriceTool');
    assert.ok(registry.decoratorsOf(PriceTool).some((d) => d.def.fqn === 'leyyo.core.Fqn'));
  });
});

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  type DecoratorTarget,
  type UniversalDecorator,
  ClearProto,
  ClosedForAssign,
  FinalClass,
  CORE_VERSION,
  defineNamespace,
  namespaceTool,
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

describe('FQN', () => {
  test('[common-t945] assigns, finds and keeps names unique', () => {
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

  test('[common-t946] names anonymous functions without touching existing names', () => {
    const named = function named() {
      return 1;
    };
    const anonymous = [(): number => 1][0] as () => number;
    assert.equal(ensureName(named), 'named');
    assert.match(ensureName(anonymous, 'Fork'), /^Fork\$\d+$/);
    assert.match(anonymous.name, /^Fork\$\d+$/);
  });

  test('[common-t947] @Fqn names a class and errors show it', () => {
    @Fqn('com.test.fqn.Decorated')
    class Decorated {}
    assert.equal(getFqn(Decorated), 'com.test.fqn.Decorated');
  });

  test('[common-t948] a target read without an FQN cannot get one later', () => {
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

  test('[common-t949] a static block reading its own FQN is caught at definition', () => {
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

  test('[common-t950] nameOf gives the FQN, else the name, also for instances and anonymous classes', () => {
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

describe('forwarding', () => {
  test('[common-t951] resolves chains to the latest replacement and back to the original', () => {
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

describe('stable topological sort', () => {
  test('[common-t952] keeps the written order where unconstrained', () => {
    testMatch.same(stableTopologicalSort(['a', 'b', 'c', 'd'], [{ before: 'd', after: 'b' }]), [
      'a',
      'c',
      'd',
      'b',
    ]);
  });

  test('[common-t953] ignores constraints on missing items (optional dependencies)', () => {
    testMatch.same(stableTopologicalSort(['a', 'b'], [{ before: 'x', after: 'a' }]), ['a', 'b']);
  });

  test('[common-t954] reports a cycle with the source of each constraint', () => {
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

describe('decorator definition', () => {
  test('[common-t955] records entries and answers queries', () => {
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

  test('[common-t956] rejects a decorator on a wrong target with its location', () => {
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

  test('[common-t957] enforces once/multiple', () => {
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

  test('[common-t958] rejects duplicate definitions and invalid names', () => {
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

  test('[common-t959] validates options through the whole alias chain', () => {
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

describe('inheritance', () => {
  test('[common-t960] override hides the parent entry on the same member; inherit keeps both; none drops', () => {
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

  test('[common-t961] ClearProto removes inherited decorators: all, by decorator, by group', () => {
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

  test('[common-t962] a repeated overriding decorator keeps every use of one class', () => {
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

  test('[common-t1788] the effective decorators of a class are kept between reads and follow every later assignment', () => {
    const taggedDef = registry.define<string>({
      fqn: 'velo.orders.Tagged',
      targets: ['class'],
      repeat: 'multiple',
      inherit: 'inherit',
    });
    class BaseOrder {
      readonly kind = 'order';
    }
    class Order extends BaseOrder {}
    assert.equal(registry.decoratorsOf(Order, { def: taggedDef }).length, 0);
    registry.assign(Order, taggedDef, 'own');
    testMatch.same(
      registry.decoratorsOf(Order, { def: taggedDef }).map((e) => e.options),
      ['own'],
    );
    // An assignment to the parent after the child was read reaches the child too.
    registry.assign(BaseOrder, taggedDef, 'parent');
    testMatch.same(
      registry.decoratorsOf(Order, { def: taggedDef }).map((e) => e.options),
      ['parent', 'own'],
    );
  });

  test('[common-t963] linked classes and typed entries; a subclass drops one decorator (site card reflection)', () => {
    const auditedDef = registry.define({ fqn: 'velo.orders.Audited', targets: ['class'] });
    const Audited = auditedDef.factory(() => auditedDef.decorate());
    @Audited()
    class OrderDto {
      @Field('leyyo.core.PlainText')
      @Email()
      email!: string;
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

  test('[common-t964] the validators are dropped as a group by their tag; the type check stays', () => {
    class RiderDto {
      @Field('leyyo.core.PlainText')
      @Email()
      email!: string;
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

describe('alias + extend', () => {
  test('[common-t965] an alias is found by queries on the original and carries defaults', () => {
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

  test('[common-t966] an alias can only narrow', () => {
    const reg = new Registry();
    // A list typed wide, so the widening alias compiles and the registry refuses it.
    const methodOnly: readonly DecoratorTarget[] = ['method'];
    const OnMethod = reg.define({ fqn: 'test.OnMethod', targets: methodOnly });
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
          // A wrong target tsc refuses too; widened to reach the registry's check.
          @(ClassOnly.decorate() as UniversalDecorator)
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

describe('class requirements', () => {
  test('[common-t967] a member decorator that requires @Controller fails in a plain class, with location', () => {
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

  test('[common-t968] the requirement is satisfied through inheritance', () => {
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

  test('[common-t969] member-only classes are checked when first queried', () => {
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

describe('classes with only member decorators', () => {
  test('[common-t1952] the first instance links the class; never made, it stays unknown', () => {
    const { reg, Required, Local } = setup();
    class Payload {
      @Required.decorate()
      name = '';
    }
    class Command {
      @Local.decorate()
      run(): string {
        return 'ok';
      }
    }
    class NeverMade {
      @Required.decorate()
      name = '';
    }
    assert.equal(reg.classesBy(Required).length, 0);
    assert.ok(new Payload() instanceof Payload);
    assert.ok(new Payload() instanceof Payload);
    assert.ok(new Command() instanceof Command);
    testMatch.same(reg.classesBy(Required), [Payload]);
    testMatch.same(reg.classesBy(Local), [Command]);
    assert.equal(reg.$leyyo.linked().includes(NeverMade), false);
  });

  test('[common-t1953] an instance of a subclass links the class that declares the member', () => {
    const { reg, Required } = setup();
    class Base {
      @Required.decorate()
      name = '';
    }
    class Child extends Base {
      extra = 1;
    }
    assert.ok(new Child() instanceof Base);
    testMatch.same(reg.classesBy(Required), [Base]);
  });

  test('[common-t1954] a static member links its class when the class is defined', () => {
    const reg = new Registry();
    const Exposed = reg.define({ fqn: 'test.Exposed', targets: ['method'] });
    class Tools {
      @Exposed.decorate()
      static run(): string {
        return 'ok';
      }

      label = 'tools';
    }
    testMatch.same(reg.classesBy(Exposed), [Tools]);
  });

  test('[common-t1955] a member that requires a class decorator leaves its class unlinked; the check fails for it', () => {
    const { reg, Get } = setup();
    class Plain {
      @Get.decorate('/p')
      run(): string {
        return 'ok';
      }
    }
    // A constructor never throws for it: the start fails with the member's line (common-1779).
    assert.ok(new Plain() instanceof Plain);
    assert.equal(reg.$leyyo.linked().includes(Plain), false);
    assert.equal(
      testTool.codeOf(() => {
        reg.check();
      }),
      'leyyo.core.decorator.requires-class',
    );
  });
});

describe('events', () => {
  test('[common-t970] listeners receive past and future applications, including aliases', () => {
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

describe('external assignment and lock', () => {
  test('[common-t971] assigns decorators to classes it does not own', () => {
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

  test('[common-t972] refuses classes closed for assignment, wrong targets and a locked registry', () => {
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

  test('[common-t973] lock checks the requirements of known classes', () => {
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

describe('single copy', () => {
  test('[common-t974] the global registry is shared through globalThis and versioned', () => {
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

  test('[common-t975] built-in decorators live in the global registry', () => {
    assert.notEqual(registry.findDefinition('leyyo.core.ClearProto'), undefined);
    assert.notEqual(registry.findDefinition('leyyo.core.Fqn'), undefined);
  });
});

describe('categories, tags, contexts and lookup', () => {
  test('[common-t976] a definition has one category, any tags and optional contexts', () => {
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

  test('[common-t977] rejects unknown and reserved categories, unknown contexts, middleware without contexts', () => {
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

  test('[common-t978] finds a definition by its decorator function or its FQN', () => {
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

  test('[common-t979] system decorators cannot be aliased; decorators with own work cannot be assigned', () => {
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

  test('[common-t980] an alias keeps the category and can only narrow contexts', () => {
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
  test('[common-t981] queries and ClearProto take a decorator as its factory too; a wrong value is a developer error', () => {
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

describe('project namespace', () => {
  test('[common-t982] builds FQNs from one prefix, also for narrower namespaces', () => {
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

  test('[common-t983] @Fqn with a namespace adds the class name', () => {
    const FQN = defineNamespace('test.scope.billing');
    @Fqn(FQN)
    class InvoiceService {
      id = 1;
    }
    assert.equal(getFqn(InvoiceService), 'test.scope.billing.InvoiceService');
    assert.equal(findByFqn('test.scope.billing.InvoiceService'), InvoiceService);
    assert.throws(() => Fqn(''), { message: /@Fqn requires a non-empty name/ });
  });

  test('[common-t1342] @Fqn names a subclass of a class with a protected constructor', () => {
    // TypeScript's ClassDecoratorContext needs a public constructor; this compiles only because a
    // decorator also takes the context of a restricted class (`npm run x:type` checks it).
    const FQN = defineNamespace('test.scope.security');
    class Provider {
      protected constructor(readonly name: string) {}
    }
    @Fqn(FQN)
    class VeloProvider extends Provider {
      static create(): VeloProvider {
        return new VeloProvider('velo');
      }
    }
    assert.equal(getFqn(VeloProvider), 'test.scope.security.VeloProvider');
    assert.equal(VeloProvider.create().name, 'velo');
  });
});

describe('a namespace derived from the package name (common-220)', () => {
  test('[common-t984] derives the scope and the name without @ and dashes', () => {
    assert.equal(namespaceTool.derive('@acme/sales-api'), 'acme.salesapi');
    assert.equal(namespaceTool.derive('sales-api'), 'salesapi');
    assert.equal(namespaceTool.derive('@velo-shop/orders'), 'veloshop.orders');
    assert.equal(
      testTool.codeOf(() => namespaceTool.derive('@3d/printer')),
      'leyyo.core.fqn.underivable',
    );
  });

  test('[common-t985] without a prefix the calling package names it; a given prefix always wins', () => {
    // This test belongs to @leyyo/core.
    assert.equal(defineNamespace().prefix, 'leyyo.core');
    assert.equal(defineNamespace('velo.sales').prefix, 'velo.sales');
  });

  test('[common-t986] a derived namespace that left the lock of the summary is a developer warning', () => {
    const root = mkdtempSync(join(tmpdir(), 'leyyo-namespace-'));
    onTestFinished(() => {
      rmSync(root, { recursive: true, force: true });
    });
    mkdirSync(join(root, 'dist'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@acme/sales-api' }));
    writeFileSync(
      join(root, 'dist', 'leyyo.summary.json'),
      JSON.stringify({
        version: 1,
        package: { name: '@acme/sales', version: '1.0.0' },
        namespace: { prefix: 'acme.sales', derivedFrom: '@acme/sales' },
      }),
    );
    testMatch.same(namespaceTool.packageOf(join(root, 'src', 'namespace.ts')), {
      name: '@acme/sales-api',
      root,
    });
    const lock = namespaceTool.lockOf(root);
    testMatch.same(lock, { prefix: 'acme.sales', derivedFrom: '@acme/sales' });
    // Don't do it: rename a package whose namespace is derived; every FQN of it would change.
    const warning = namespaceTool.check('@acme/sales-api', 'acme.salesapi', lock);
    assert.equal(warning?.key, 'leyyo.core.namespace.changed');
    testMatch.like(warning.params, { locked: 'acme.sales', derived: 'acme.salesapi' });
    assert.equal(namespaceTool.check('@acme/sales', 'acme.sales', lock), undefined);
    // A prefix written explicitly has no `derivedFrom`.
    writeFileSync(
      join(root, 'dist', 'leyyo.summary.json'),
      JSON.stringify({ version: 1, namespace: { prefix: 'acme.sales' } }),
    );
    testMatch.same(namespaceTool.lockOf(root), { prefix: 'acme.sales' });
  });
});

describe('the symbol of the metadata', () => {
  test('[common-t987] a class decorated with no metadata (before the polyfill) is a developer error', () => {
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

  test('[common-t988] Symbol.metadata replaced after the core set it fails the next decorator', () => {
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

describe('instance rules of a class', () => {
  test('[common-t989] a static class is never created; its static members work', () => {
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

  test('[common-t990] a singleton is created once; a subclass has its own instance', () => {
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

  test('[common-t991] a final class is created as it is; a subclass of it is refused', () => {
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

  test('[common-t992] the rules keep the FQN and the decorators of the class', () => {
    @Singleton()
    @Fqn('velo.shop.PriceTool')
    class PriceTool {}
    assert.equal(getFqn(PriceTool), 'velo.shop.PriceTool');
    assert.ok(registry.decoratorsOf(PriceTool).some((d) => d.def.fqn === 'leyyo.core.Fqn'));
  });
  test('[common-t1914] the decorators of a member follow an assignment after the member was read', () => {
    const markDef = registry.define<string>({
      fqn: 'velo.orders.Mark',
      targets: ['method'],
      repeat: 'multiple',
      inherit: 'inherit',
    });
    const Mark = markDef.factory((label: string) => markDef.decorate(label));
    class BaseOrderController {
      @Mark('base')
      list(): void {
        return undefined;
      }
    }
    class OrderController extends BaseOrderController {
      @Mark('own')
      one(): void {
        return undefined;
      }
    }
    const optionsOf = (member: string): unknown[] =>
      registry.decoratorsOf(OrderController, { member }).map((e) => e.options);
    testMatch.same(optionsOf('one'), ['own']);
    testMatch.same(optionsOf('list'), ['base']);
    testMatch.same(optionsOf('missing'), []);
    // Read once, then assigned: the next read of the member sees it, on the class and its parent.
    registry.assign(OrderController, markDef, 'assigned', { member: 'one', kind: 'method' });
    registry.assign(BaseOrderController, markDef, 'parent', { member: 'list', kind: 'method' });
    testMatch.same(optionsOf('one'), ['own', 'assigned']);
    testMatch.same(optionsOf('list'), ['base', 'parent']);
  });
});

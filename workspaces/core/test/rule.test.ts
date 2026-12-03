import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  ClearProto,
  defineRule,
  defineValidator,
  DeveloperError,
  Field,
  fieldsOf,
  IgnoreRules,
  inject,
  Inject,
  Container,
  Injectable,
  parseInput,
  Preset,
  registry,
  ServerSet,
  rules,
  rulesOf,
  ValidationError,
} from '@leyyo/core';

const Route = registry.define<string>({
  fqn: 'rule-test.Route',
  targets: ['method'],
});
const Tag = registry.define<string>({
  fqn: 'rule-test.Tag',
  targets: ['method', 'class'],
  repeat: 'multiple',
});
const Route$ = Route.factory((path: string) => Route.decorate(path));
const Tag$ = Tag.factory((name: string) => Tag.decorate(name));

const MaxLen = defineValidator<number>({
  fqn: 'rule-test.MaxLen',
  message: 'At most {{max}}',
  check: (value, max) => (typeof value === 'string' && value.length > max ? { max } : undefined),
});

interface CrudOptions {
  readonly path: string;
}

const Crud = defineRule('rule-test.Crud', (o: CrudOptions, Base) => {
  class CrudApi extends Base {
    @Route$(o.path)
    list(): string[] {
      return ['a'];
    }

    @Route$(`${o.path}/:id`)
    @Tag$('read')
    get(): string {
      return 'one';
    }
  }
  return CrudApi;
});

const Audit = defineRule('rule-test.Audit', (_o: undefined, Base) => {
  class AuditApi extends Base {
    @Tag$('audit')
    history(): string {
      return 'h';
    }
  }
  return AuditApi;
});

const routesOf = (cls: abstract new () => unknown): (string | undefined)[] =>
  registry
    .decoratorsOf(cls as never, { def: Route })
    .map((e) => `${e.member ?? ''} ${String(e.options)}`);

describe('class rules', () => {
  test('[common-t997] a class that extends a rule inherits its members and decorators', () => {
    class OrderController extends Crud({ path: '/orders' }) {}
    testMatch.same(new OrderController().list(), ['a']);
    testMatch.same(routesOf(OrderController), ['list /orders', 'get /orders/:id']);
    testMatch.same(rulesOf(OrderController), [
      { fqn: 'rule-test.Crud', params: { path: '/orders' } },
    ]);
    assert.equal(Crud.fqn, 'rule-test.Crud');
  });

  test('[common-t998] every use builds its own class with its own params', () => {
    class A extends Crud({ path: '/a' }) {}
    class B extends Crud({ path: '/b' }) {}
    assert.notEqual(Object.getPrototypeOf(A), Object.getPrototypeOf(B));
    testMatch.same(routesOf(B), ['list /b', 'get /b/:id']);
  });

  test('[common-t999] rules() combines rules, each on the ones before it', () => {
    class NoteController extends rules(Crud({ path: '/notes' }), Audit()) {}
    const note = new NoteController();
    assert.equal(note.get(), 'one');
    assert.equal(note.history(), 'h');
    testMatch.same(
      rulesOf(NoteController).map((r) => r.fqn),
      ['rule-test.Crud', 'rule-test.Audit'],
    );
    testMatch.same(
      registry.decoratorsOf(NoteController, { def: Tag }).map((e) => e.options),
      ['read', 'audit'],
    );
  });

  test('[common-t1000] wrong rules and parts are refused', () => {
    const Broken = defineRule(
      'rule-test.Broken',
      () =>
        class Other {
          readonly x = 1;
        },
    );
    assert.throws(() => Broken(), DeveloperError);
    class Plain {
      readonly y = 2;
    }
    assert.throws(() => rules(Plain), DeveloperError);
    assert.throws(() => defineRule('not valid fqn', (_o, Base) => Base), DeveloperError);
  });

  test('[common-t1001] a rule may hold fields and injections', () => {
    @Injectable()
    class Clock {
      now(): number {
        return 1;
      }
    }
    const Timed = defineRule('rule-test.Timed', (_o: undefined, Base) => {
      class TimedBase extends Base {
        @Inject(Clock)
        accessor clock!: Clock;
        readonly early = inject(Clock);
      }
      return TimedBase;
    });
    @Injectable()
    class Job extends Timed() {}
    const container = new Container({ classes: [Clock, Job] });
    assert.equal(container.get(Job).clock.now(), 1);
    assert.equal(container.get(Job).early.now(), 1);
  });

  test('[common-t1002] named rules in reading order, a sent id is dropped, rulesOf lists them (site card rules)', () => {
    /** A stand-in for the validator of @leyyo/rule. */
    const StartsWith = defineValidator<string>({
      fqn: 'velo.rule-test.StartsWith',
      message: 'Must start with {{prefix}}',
      check: (value, prefix) =>
        typeof value === 'string' && !value.startsWith(prefix) ? { prefix } : undefined,
    });
    const Timestamped = defineRule('velo.Timestamped', (_o: undefined, Base) => {
      class TimestampedDto extends Base {
        @Field('leyyo.core.PlainText | undefined')
        @ServerSet()
        createdAt?: string;
      }
      return TimestampedDto;
    });

    // leyyo-sample-start: common#6
    const Identified = defineRule('velo.Identified', (o: { prefix: string }, Base) => {
      class IdentifiedDto extends Base {
        @Field('leyyo.core.PlainText | undefined')
        @ServerSet()
        @StartsWith(o.prefix)
        id?: string;
      }
      return IdentifiedDto;
    });

    class OrderDto extends rules(Identified({ prefix: 'ord_' }), Timestamped()) {
      @Field('leyyo.core.Integer')
      total!: number;
    }

    rulesOf(OrderDto);
    // [{ fqn: 'velo.Identified', params: { prefix: 'ord_' } },
    //  { fqn: 'velo.Timestamped', params: undefined }]
    // leyyo-sample-end

    testMatch.same(rulesOf(OrderDto), [
      { fqn: 'velo.Identified', params: { prefix: 'ord_' } },
      { fqn: 'velo.Timestamped', params: undefined },
    ]);
    const order = parseInput<OrderDto>({ id: 'ord_forged', createdAt: 'x', total: 3 }, OrderDto);
    testMatch.same([order.id, order.createdAt, order.total], [undefined, undefined, 3]);
    testMatch.same(
      fieldsOf(OrderDto).map((f) => f.name),
      ['id', 'createdAt', 'total'],
    );
  });
});

describe('presets', () => {
  test('[common-t1003] a preset applies its decorators as written', () => {
    const Title = Preset(Field('leyyo.core.PlainText'), MaxLen(3));
    const Name = (max: number) => Preset(Field('leyyo.core.PlainText'), MaxLen(max));
    class Dto {
      @Title
      title!: string;
      @Name(5)
      owner!: string;
    }
    const [title, owner] = fieldsOf(Dto);
    testMatch.same(
      title?.validators.map((v) => v.options),
      [3],
    );
    testMatch.same(
      owner?.validators.map((v) => v.options),
      [5],
    );
    assert.equal(parseInput<Dto>({ title: 'abc', owner: 'x' }, Dto).title, 'abc');
    assert.throws(() => parseInput({ title: 'abcd', owner: 'x' }, Dto), ValidationError);
  });

  test('[common-t1004] replaced methods, accessors and field initializers are chained', () => {
    const calls: string[] = [];
    const wrap =
      (name: string) =>
      (value: (this: unknown) => string): (() => string) =>
        function (this: unknown): string {
          calls.push(name);
          return value.call(this);
        };
    const plus = (n: number) => (): ((v: number) => number) => (v) => v + n;
    const double = (): ClassAccessorDecoratorResult<unknown, number> => ({
      init: (v) => v * 2,
    });
    class Target {
      @Preset(wrap('a'), wrap('b'))
      run(): string {
        return 'ran';
      }

      @Preset(plus(1), plus(10))
      count = 1;

      @Preset(double, plus(0))
      accessor size = 3;

      @Preset()
      plain = 'p';
    }
    const target = new Target();
    assert.equal(target.run(), 'ran');
    testMatch.same(calls, ['a', 'b']);
    assert.equal(target.count, 12);
    assert.equal(target.size, 6);
    assert.equal(target.plain, 'p');
  });
});

describe('IgnoreRules', () => {
  test('[common-t1005] drops the given inherited decorators of one member, or all of them', () => {
    class Reader extends Crud({ path: '/r' }) {
      @IgnoreRules(Route$)
      override list(): string[] {
        return super.list();
      }

      @IgnoreRules()
      override get(): string {
        return super.get();
      }
    }
    testMatch.same(routesOf(Reader), []);
    testMatch.same(registry.decoratorsOf(Reader, { def: Tag }), []);
    class Half extends Crud({ path: '/h' }) {
      @IgnoreRules(Tag)
      override get(): string {
        return super.get();
      }
    }
    testMatch.same(routesOf(Half), ['list /h', 'get /h/:id']);
    testMatch.same(registry.decoratorsOf(Half, { def: Tag }), []);
  });

  test('[common-t1006] other members and own decorators stay; ClearProto still works', () => {
    class Own extends Crud({ path: '/o' }) {
      @IgnoreRules()
      @Route$('/own')
      override list(): string[] {
        return [];
      }
    }
    testMatch.same(routesOf(Own), ['get /o/:id', 'list /own']);
    @ClearProto()
    class Bare extends Crud({ path: '/b' }) {}
    testMatch.same(routesOf(Bare), []);
  });
});

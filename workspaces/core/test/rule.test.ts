import { describe, expect, it } from 'vitest';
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
  preset,
  registry,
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
    @Route$(o.path) list(): string[] {
      return ['a'];
    }

    @Route$(`${o.path}/:id`) @Tag$('read') get(): string {
      return 'one';
    }
  }
  return CrudApi;
});

const Audit = defineRule('rule-test.Audit', (_o: undefined, Base) => {
  class AuditApi extends Base {
    @Tag$('audit') history(): string {
      return 'h';
    }
  }
  return AuditApi;
});

const routesOf = (cls: abstract new () => unknown): (string | undefined)[] =>
  registry
    .decoratorsOf(cls as never, { def: Route })
    .map((e) => `${e.member ?? ''} ${String(e.options)}`);

describe('[25.1] class rules', () => {
  it('[25.1.1] a class that extends a rule inherits its members and decorators', () => {
    class OrderController extends Crud({ path: '/orders' }) {}
    expect(new OrderController().list()).toEqual(['a']);
    expect(routesOf(OrderController)).toEqual(['list /orders', 'get /orders/:id']);
    expect(rulesOf(OrderController)).toEqual([
      { fqn: 'rule-test.Crud', params: { path: '/orders' } },
    ]);
    expect(Crud.fqn).toBe('rule-test.Crud');
  });

  it('[25.1.2] every use builds its own class with its own params', () => {
    class A extends Crud({ path: '/a' }) {}
    class B extends Crud({ path: '/b' }) {}
    expect(Object.getPrototypeOf(A)).not.toBe(Object.getPrototypeOf(B));
    expect(routesOf(B)).toEqual(['list /b', 'get /b/:id']);
  });

  it('[25.1.3] rules() combines rules, each on the ones before it', () => {
    class NoteController extends rules(Crud({ path: '/notes' }), Audit()) {}
    const note = new NoteController();
    expect(note.get()).toBe('one');
    expect(note.history()).toBe('h');
    expect(rulesOf(NoteController).map((r) => r.fqn)).toEqual([
      'rule-test.Crud',
      'rule-test.Audit',
    ]);
    expect(registry.decoratorsOf(NoteController, { def: Tag }).map((e) => e.options)).toEqual([
      'read',
      'audit',
    ]);
  });

  it('[25.1.4] wrong rules and parts are refused', () => {
    const Broken = defineRule(
      'rule-test.Broken',
      () =>
        class Other {
          readonly x = 1;
        },
    );
    expect(() => Broken()).toThrow(DeveloperError);
    class Plain {
      readonly y = 2;
    }
    expect(() => rules(Plain)).toThrow(DeveloperError);
    expect(() => defineRule('not valid fqn', (_o, Base) => Base)).toThrow(DeveloperError);
  });

  it('[25.1.5] a rule may hold fields and injections', () => {
    @Injectable()
    class Clock {
      now(): number {
        return 1;
      }
    }
    const Timed = defineRule('rule-test.Timed', (_o: undefined, Base) => {
      class TimedBase extends Base {
        @Inject(Clock) accessor clock!: Clock;
        readonly early = inject(Clock);
      }
      return TimedBase;
    });
    @Injectable()
    class Job extends Timed() {}
    const container = new Container({ classes: [Clock, Job] });
    expect(container.get(Job).clock.now()).toBe(1);
    expect(container.get(Job).early.now()).toBe(1);
  });
});

describe('[25.2] presets', () => {
  it('[25.2.1] a preset applies its decorators as written', () => {
    const Title = preset(Field('text'), MaxLen(3));
    const Name = (max: number) => preset(Field('text'), MaxLen(max));
    class Dto {
      @Title title!: string;
      @Name(5) owner!: string;
    }
    const [title, owner] = fieldsOf(Dto);
    expect(title?.validators.map((v) => v.options)).toEqual([3]);
    expect(owner?.validators.map((v) => v.options)).toEqual([5]);
    expect(parseInput<Dto>({ title: 'abc', owner: 'x' }, Dto).title).toBe('abc');
    expect(() => parseInput({ title: 'abcd', owner: 'x' }, Dto)).toThrow(ValidationError);
  });

  it('[25.2.2] replaced methods, accessors and field initializers are chained', () => {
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
      @preset(wrap('a'), wrap('b')) run(): string {
        return 'ran';
      }

      @preset(plus(1), plus(10)) count = 1;

      @preset(double, plus(0)) accessor size = 3;

      @preset() plain = 'p';
    }
    const target = new Target();
    expect(target.run()).toBe('ran');
    expect(calls).toEqual(['a', 'b']);
    expect(target.count).toBe(12);
    expect(target.size).toBe(6);
    expect(target.plain).toBe('p');
  });
});

describe('[25.3] IgnoreRules', () => {
  it('[25.3.1] drops the given inherited decorators of one member, or all of them', () => {
    class Reader extends Crud({ path: '/r' }) {
      @IgnoreRules(Route$) override list(): string[] {
        return super.list();
      }

      @IgnoreRules() override get(): string {
        return super.get();
      }
    }
    expect(routesOf(Reader)).toEqual([]);
    expect(registry.decoratorsOf(Reader, { def: Tag })).toEqual([]);
    class Half extends Crud({ path: '/h' }) {
      @IgnoreRules(Tag) override get(): string {
        return super.get();
      }
    }
    expect(routesOf(Half)).toEqual(['list /h', 'get /h/:id']);
    expect(registry.decoratorsOf(Half, { def: Tag })).toEqual([]);
  });

  it('[25.3.2] other members and own decorators stay; ClearProto still works', () => {
    class Own extends Crud({ path: '/o' }) {
      @IgnoreRules() @Route$('/own') override list(): string[] {
        return [];
      }
    }
    expect(routesOf(Own)).toEqual(['get /o/:id', 'list /own']);
    @ClearProto()
    class Bare extends Crud({ path: '/b' }) {}
    expect(routesOf(Bare)).toEqual([]);
  });
});

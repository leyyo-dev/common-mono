import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseError,
  Config,
  defineAslRules,
  defineCheck,
  defineEnricher,
  defineEnum,
  defineHost,
  defineInterceptor,
  defineLiteral,
  definePipe,
  defineRule,
  defineType,
  defineUnit,
  defineValidator,
  Dto,
  ErrorDef,
  Field,
  fieldsOf,
  ForbiddenError,
  Injectable,
  IntersectionType,
  OmitType,
  Overrider,
  PartialType,
  PickType,
  provider,
  Provider,
  ProviderSetup,
  registry,
  Settings,
  Stereotypes,
  stereotypes,
  defineNamespace,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** The FQN prefix of the errors of this test file. */
const FQN = defineNamespace('com.test.stereo');

declare module '@leyyo/core' {
  interface StereotypeMap {
    'test-cache': true;
    'test-listener': true;
  }
}

describe('the stereotype registry', () => {
  test('[common-t1023] knows the built-in stereotypes and their info', () => {
    const own = new Stereotypes();
    testMatch.same(
      own.kinds(),
      testMatch.someOf(['service', 'dto', 'config', 'error', 'enricher', 'check']),
    );
    assert.ok(!(own.kinds() as readonly string[]).includes('middleware'));
    assert.equal(own.info('error').suffix, 'error');
    assert.equal(own.info('error').hasTexts, true);
    assert.equal(own.info('config').folder, 'config');
  });

  test('[common-t1024] define adds a stereotype; a second one, a bad name or an unknown override fails', () => {
    const own = new Stereotypes();
    own.define('test-cache', { description: 'A cache connection', overrides: ['service'] });
    assert.equal(own.has('test-cache'), true);
    assert.equal(
      testTool.codeOf(() => {
        own.define('test-cache', { description: 'x' });
      }),
      'leyyo.core.stereotype.duplicate',
    );
    assert.equal(
      testTool.codeOf(() => {
        own.define('TestCache' as never, { description: 'x' });
      }),
      'leyyo.core.stereotype.invalid-kind',
    );
    assert.equal(
      testTool.codeOf(() => {
        own.define('test-listener', { description: 'x', overrides: ['nothing' as never] });
      }),
      'leyyo.core.stereotype.unknown',
    );
    assert.equal(
      testTool.codeOf(() => own.info('nothing' as never)),
      'leyyo.core.stereotype.unknown',
    );
  });

  test('[common-t1025] mark gives a role; of, is, list and report read it', () => {
    const own = new Stereotypes();
    class A {
      readonly id = 1;
    }
    class B {
      readonly id = 1;
    }
    const def = { fqn: 'com.test.stereo.Def' };
    own.$leyyo.mark(A, 'service');
    own.$leyyo.mark(B, 'service');
    own.$leyyo.mark(def, 'provider', { sub: 'test-area' });
    testMatch.same(own.of(A), { kind: 'service', sub: undefined, target: A, name: 'A' });
    assert.equal(own.is(B, 'service'), true);
    assert.equal(own.is(B, 'dto'), false);
    assert.equal(
      own.of(
        class C {
          readonly id = 1;
        },
      ),
      undefined,
    );
    testMatch.same(
      own.list('service').map((e) => e.target),
      [A, B],
    );
    assert.equal(own.list().length, 3);
    assert.equal(own.of(def)?.name, 'com.test.stereo.Def');
    testMatch.same(own.report(), { service: 2, 'provider:test-area': 1 });
  });

  test('[common-t1026] the same role is a no-op; an overriding role wins in any order; others conflict', () => {
    const own = new Stereotypes();
    class A {
      readonly id = 1;
    }
    class B {
      readonly id = 1;
    }
    class C {
      readonly id = 1;
    }
    own.$leyyo.mark(A, 'dto');
    own.$leyyo.mark(A, 'dto');
    own.$leyyo.mark(A, 'config');
    assert.equal(own.of(A)?.kind, 'config');
    own.$leyyo.mark(B, 'config');
    own.$leyyo.mark(B, 'dto');
    assert.equal(own.of(B)?.kind, 'config');
    own.$leyyo.mark(C, 'service');
    assert.equal(
      testTool.codeOf(() => {
        own.$leyyo.mark(C, 'error');
      }),
      'leyyo.core.stereotype.conflict',
    );
    assert.equal(own.list().length, 3);
    assert.equal(
      testTool.codeOf(() => {
        own.$leyyo.mark(
          class D {
            readonly id = 1;
          },
          'nothing' as never,
        );
      }),
      'leyyo.core.stereotype.unknown',
    );
  });

  test('[common-t1027] a subclass of a marked class has no role of its own', () => {
    const own = new Stereotypes();
    class A {
      readonly id = 1;
    }
    class B extends A {}
    own.$leyyo.mark(A, 'service');
    assert.equal(own.of(B), undefined);
  });

  test('[common-t1028] sub-kinds: listed ones are checked, others are added with defineSub', () => {
    const own = new Stereotypes();
    testMatch.same(own.subsOf('dto'), [
      'partial',
      'required',
      'pick',
      'omit',
      'intersection',
      'replace',
      'shape',
    ]);
    assert.equal(own.subsOf('provider'), undefined);
    class A {
      readonly id = 1;
    }
    assert.equal(
      testTool.codeOf(() => {
        own.$leyyo.mark(A, 'dto', { sub: 'entity' });
      }),
      'leyyo.core.stereotype.unknown-sub',
    );
    own.defineSub('dto', 'entity');
    own.$leyyo.mark(A, 'dto', { sub: 'entity' });
    assert.equal(own.of(A)?.sub, 'entity');
    assert.equal(
      testTool.codeOf(() => {
        own.defineSub('dto', 'entity');
      }),
      'leyyo.core.stereotype.duplicate',
    );
    assert.equal(
      testTool.codeOf(() => {
        own.defineSub('provider', 'x');
      }),
      'leyyo.core.stereotype.open-subs',
    );
    assert.equal(
      testTool.codeOf(() => {
        own.defineSub('dto', 'Bad');
      }),
      'leyyo.core.stereotype.invalid-kind',
    );
    own.define('test-cache', { description: 'A cache', subs: ['redis'] });
    testMatch.same(own.subsOf('test-cache'), ['redis']);
  });

  test('[common-t1029] a sub-kind refines a role; another sub-kind of the same role conflicts', () => {
    const own = new Stereotypes();
    own.defineSub('dto', 'entity');
    class A {
      readonly id = 1;
    }
    own.$leyyo.mark(A, 'dto');
    own.$leyyo.mark(A, 'dto', { sub: 'entity' });
    own.$leyyo.mark(A, 'dto');
    assert.equal(own.of(A)?.sub, 'entity');
    assert.equal(
      testTool.codeOf(() => {
        own.$leyyo.mark(A, 'dto', { sub: 'partial' });
      }),
      'leyyo.core.stereotype.conflict',
    );
    testMatch.same(own.report(), { 'dto:entity': 1 });
  });
});

describe('roles given by the decorators', () => {
  test('[common-t1030] @Injectable makes a service, @Overrider an overrider, @Config a config', () => {
    @Injectable()
    class OrderService {}
    @Overrider(OrderService)
    class OtherOrderService extends OrderService {}
    @Config('com.test.stereo.ShopConfig', { prefix: 'STEREO_SHOP' })
    class ShopConfig {
      @Field('leyyo.core.PlainText')
      host!: string;
    }
    assert.equal(stereotypes.of(OrderService)?.kind, 'service');
    assert.equal(stereotypes.of(OtherOrderService)?.kind, 'overrider');
    assert.equal(stereotypes.of(ShopConfig)?.kind, 'config');
    fieldsOf(ShopConfig);
    assert.equal(stereotypes.of(ShopConfig)?.kind, 'config');
  });

  test('[common-t1031] @Dto makes a dto; a class with fields becomes one when its fields are read', () => {
    @Dto()
    class OrderDto {}
    class LineDto {
      @Field('leyyo.core.Integer')
      count!: number;
    }
    assert.equal(stereotypes.of(OrderDto)?.kind, 'dto');
    assert.equal(stereotypes.of(LineDto), undefined);
    fieldsOf(LineDto);
    assert.equal(stereotypes.of(LineDto)?.kind, 'dto');
  });

  test('[common-t1032] error classes with an FQN are errors', () => {
    @ErrorDef(FQN)
    class OrderLockedError extends BaseError {}
    testMatch.like(stereotypes.of(OrderLockedError), {
      kind: 'error',
      name: 'com.test.stereo.OrderLockedError',
    });
    assert.equal(stereotypes.of(ForbiddenError)?.kind, 'error');
  });

  test('[common-t1033] every decorator definition is a decorator; a stereotype needs a class target', () => {
    const def = registry.define({ fqn: 'com.test.stereo.Marker', targets: ['method'] });
    assert.equal(stereotypes.of(def)?.kind, 'decorator');
    assert.equal(
      testTool.codeOf(() =>
        registry.define({
          fqn: 'com.test.stereo.BadRole',
          targets: ['method'],
          stereotype: 'service',
        }),
      ),
      'leyyo.core.decorator.stereotype-not-class',
    );
    assert.equal(
      testTool.codeOf(() =>
        registry.define({
          fqn: 'com.test.stereo.UnknownRole',
          targets: ['class'],
          stereotype: 'nothing' as never,
        }),
      ),
      'leyyo.core.stereotype.unknown',
    );
  });

  test('[common-t1034] a class decorator with a stereotype marks its classes; aliases keep it', () => {
    const def = registry.define({
      fqn: 'com.test.stereo.Repo',
      targets: ['class'],
      stereotype: 'service',
    });
    const alias = def.alias({ fqn: 'com.test.stereo.RepoAlias' });
    @def.decorate()
    class OrderRepo {}
    @alias.decorate()
    class LineRepo {}
    class ItemRepo {
      readonly id = 1;
    }
    registry.assign(ItemRepo, def, undefined);
    assert.equal(alias.stereotype, 'service');
    assert.equal(stereotypes.of(OrderRepo)?.kind, 'service');
    assert.equal(stereotypes.of(LineRepo)?.kind, 'service');
    assert.equal(stereotypes.of(ItemRepo)?.kind, 'service');
  });

  test('[common-t1035] a host gives its stereotype, host by default', () => {
    stereotypes.define('test-listener', { description: 'A class of event handlers' });
    const plain = defineHost({ fqn: 'com.test.stereo.PlainHost', context: 'cron' });
    const listener = defineHost({
      fqn: 'com.test.stereo.Listener',
      context: 'event',
      stereotype: 'test-listener',
    });
    @plain.decorate()
    class Jobs {}
    @listener.decorate()
    class OrderEvents {}
    assert.equal(stereotypes.of(Jobs)?.kind, 'host');
    assert.equal(stereotypes.of(OrderEvents)?.kind, 'test-listener');
    testMatch.same(
      stereotypes.list('test-listener').map((e) => e.target),
      [OrderEvents],
    );
  });

  test('[common-t1036] @Settings makes settings, also once its fields are read', () => {
    @Settings('com.test.stereo.WorkerSettings')
    class WorkerSettings {
      @Field('leyyo.core.Integer')
      batchSize = 10;
    }
    fieldsOf(WorkerSettings);
    assert.equal(stereotypes.of(WorkerSettings)?.kind, 'settings');
  });
});

describe('roles given by the definers', () => {
  test('[common-t1037] enums, literals and types', () => {
    enum Color {
      Red = 'red',
    }
    const Sizes = ['s', 'm'] as const;
    defineEnum(Color, 'com.test.stereo.Color');
    defineLiteral(Sizes, 'com.test.stereo.Size');
    const type = {
      name: 'com.test.stereo.Iban',
      cast: (value: unknown) => value,
    };
    defineType(type as never);
    testMatch.like(stereotypes.of(Color), { kind: 'enum', name: 'com.test.stereo.Color' });
    testMatch.like(stereotypes.of(Sizes), { kind: 'literal', name: 'com.test.stereo.Size' });
    assert.equal(stereotypes.of(type)?.kind, 'type');
    assert.ok(
      !stereotypes
        .list('type')
        .map((e) => e.name)
        .includes('com.test.stereo.Color'),
    );
  });

  test('[common-t1038] validators and pipes; their item scopes stay decorators', () => {
    const Even = defineValidator({
      fqn: 'com.test.stereo.Even',
      message: 'must be even',
      check: (value) => (typeof value === 'number' && value % 2 === 0 ? undefined : {}),
    });
    const Half = definePipe({
      fqn: 'com.test.stereo.Half',
      mode: 'beforeValidate',
      transform: (value) => value,
    });
    assert.equal(stereotypes.of(registry.get(Even))?.kind, 'validator');
    assert.equal(stereotypes.of(registry.get(Half))?.kind, 'pipe');
    assert.equal(stereotypes.of(registry.get(Even.items))?.kind, 'decorator');
  });

  test('[common-t1039] the three kinds of middleware', () => {
    const enricher = defineEnricher({ fqn: 'com.test.stereo.Lang', contexts: ['http'] });
    const check = defineCheck({
      fqn: 'com.test.stereo.Quota',
      contexts: ['http'],
      failure: ForbiddenError,
    });
    const interceptor = defineInterceptor({ fqn: 'com.test.stereo.Cache', contexts: ['http'] });
    assert.equal(stereotypes.of(enricher)?.kind, 'enricher');
    assert.equal(stereotypes.of(check)?.kind, 'check');
    assert.equal(stereotypes.of(interceptor)?.kind, 'interceptor');
  });

  test('[common-t1040] class rules, call context fields and units', () => {
    const Audited = defineRule('com.test.stereo.Audited', (_params: undefined, Base) => {
      class AuditedBase extends Base {}
      return AuditedBase;
    });
    const ctx = defineAslRules<{ shopId: string }>('com.test.stereo.Ctx', {
      shopId: 'leyyo.core.PlainText',
    });
    const unit = defineUnit('com.test.stereo.Reports', { entries: {} });
    testMatch.like(stereotypes.of(Audited), {
      kind: 'rule',
      name: 'com.test.stereo.Audited',
    });
    testMatch.like(stereotypes.of(ctx), { kind: 'asl', name: 'com.test.stereo.Ctx' });
    testMatch.like(stereotypes.of(unit), { kind: 'unit', name: 'com.test.stereo.Reports' });
  });

  test('[common-t1041] an attached provider is a provider with its area as the sub-kind', () => {
    abstract class StereoProvider extends Provider<undefined> {
      readonly area = 'stereo-test';
    }
    class FakeStereoProvider extends StereoProvider {
      readonly native = undefined;
      static create(): ProviderSetup<FakeStereoProvider> {
        return new ProviderSetup(undefined, (_o, n) => new FakeStereoProvider(n));
      }
      protected constructor(name: string | undefined) {
        super('fake', name);
      }
    }
    provider.defineArea<StereoProvider>({ area: 'stereo-test', base: StereoProvider });
    try {
      const attached = FakeStereoProvider.create().attach();
      testMatch.like(stereotypes.of(attached), { kind: 'provider', sub: 'stereo-test' });
      assert.equal(stereotypes.report()['provider:stereo-test'], 1);
    } finally {
      provider.$testClear('stereo-test');
    }
  });

  test('[common-t1042] mapped types are DTOs with their helper as the sub-kind', () => {
    class OrderDto {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field('leyyo.core.Integer')
      count!: number;
    }
    class NoteDto {
      @Field('leyyo.core.PlainText')
      note!: string;
    }
    testMatch.like(stereotypes.of(PartialType(OrderDto)), { kind: 'dto', sub: 'partial' });
    assert.equal(stereotypes.of(PickType(OrderDto, ['name']))?.sub, 'pick');
    assert.equal(stereotypes.of(OmitType(OrderDto, ['name']))?.sub, 'omit');
    assert.equal(stereotypes.of(IntersectionType(OrderDto, NoteDto))?.sub, 'intersection');
  });

  test('[common-t1043] a DTO with inherited fields only is a DTO, with the sub-kind of its mapped base', () => {
    class OrderDto {
      @Field('leyyo.core.PlainText')
      name!: string;
    }
    class PatchOrderDto extends PartialType(OrderDto) {}
    class LegacyOrderDto extends OrderDto {}
    fieldsOf(PatchOrderDto);
    fieldsOf(LegacyOrderDto);
    testMatch.like(stereotypes.of(PatchOrderDto), { kind: 'dto', sub: 'partial' });
    testMatch.like(stereotypes.of(LegacyOrderDto), { kind: 'dto', sub: undefined });
  });
});

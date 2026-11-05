import { describe, expect, it } from 'vitest';
import type { DeveloperError } from '@leyyo/core';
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
} from '@leyyo/core';

const errorOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
};

const keyOf = (fn: () => unknown): string | undefined =>
  (errorOf(fn) as DeveloperError | undefined)?.code;

declare module '@leyyo/core' {
  interface StereotypeMap {
    'test-cache': true;
    'test-listener': true;
  }
}

describe('[32.1] the stereotype registry', () => {
  it('[32.1.1] knows the built-in stereotypes and their info', () => {
    const own = new Stereotypes();
    expect(own.kinds()).toEqual(
      expect.arrayContaining(['service', 'dto', 'config', 'error', 'enricher', 'check']),
    );
    expect(own.kinds()).not.toContain('middleware');
    expect(own.info('error').suffix).toBe('error');
    expect(own.info('error').hasTexts).toBe(true);
    expect(own.info('config').folder).toBe('config');
  });

  it('[32.1.2] define adds a stereotype; a second one, a bad name or an unknown override fails', () => {
    const own = new Stereotypes();
    own.define('test-cache', { description: 'A cache connection', overrides: ['service'] });
    expect(own.has('test-cache')).toBe(true);
    expect(
      keyOf(() => {
        own.define('test-cache', { description: 'x' });
      }),
    ).toBe('leyyo.core.stereotype.duplicate');
    expect(
      keyOf(() => {
        own.define('TestCache' as never, { description: 'x' });
      }),
    ).toBe('leyyo.core.stereotype.invalid-kind');
    expect(
      keyOf(() => {
        own.define('test-listener', { description: 'x', overrides: ['nothing' as never] });
      }),
    ).toBe('leyyo.core.stereotype.unknown');
    expect(keyOf(() => own.info('nothing' as never))).toBe('leyyo.core.stereotype.unknown');
  });

  it('[32.1.3] mark gives a role; of, is, list and report read it', () => {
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
    expect(own.of(A)).toEqual({ kind: 'service', sub: undefined, target: A, name: 'A' });
    expect(own.is(B, 'service')).toBe(true);
    expect(own.is(B, 'dto')).toBe(false);
    expect(
      own.of(
        class C {
          readonly id = 1;
        },
      ),
    ).toBeUndefined();
    expect(own.list('service').map((e) => e.target)).toEqual([A, B]);
    expect(own.list().length).toBe(3);
    expect(own.of(def)?.name).toBe('com.test.stereo.Def');
    expect(own.report()).toEqual({ service: 2, 'provider:test-area': 1 });
  });

  it('[32.1.4] the same role is a no-op; an overriding role wins in any order; others conflict', () => {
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
    expect(own.of(A)?.kind).toBe('config');
    own.$leyyo.mark(B, 'config');
    own.$leyyo.mark(B, 'dto');
    expect(own.of(B)?.kind).toBe('config');
    own.$leyyo.mark(C, 'service');
    expect(
      keyOf(() => {
        own.$leyyo.mark(C, 'error');
      }),
    ).toBe('leyyo.core.stereotype.conflict');
    expect(own.list().length).toBe(3);
    expect(
      keyOf(() => {
        own.$leyyo.mark(
          class D {
            readonly id = 1;
          },
          'nothing' as never,
        );
      }),
    ).toBe('leyyo.core.stereotype.unknown');
  });

  it('[32.1.5] a subclass of a marked class has no role of its own', () => {
    const own = new Stereotypes();
    class A {
      readonly id = 1;
    }
    class B extends A {}
    own.$leyyo.mark(A, 'service');
    expect(own.of(B)).toBeUndefined();
  });

  it('[32.1.6] sub-kinds: listed ones are checked, others are added with defineSub', () => {
    const own = new Stereotypes();
    expect(own.subsOf('dto')).toEqual(['partial', 'pick', 'omit', 'intersection']);
    expect(own.subsOf('provider')).toBeUndefined();
    class A {
      readonly id = 1;
    }
    expect(
      keyOf(() => {
        own.$leyyo.mark(A, 'dto', { sub: 'entity' });
      }),
    ).toBe('leyyo.core.stereotype.unknown-sub');
    own.defineSub('dto', 'entity');
    own.$leyyo.mark(A, 'dto', { sub: 'entity' });
    expect(own.of(A)?.sub).toBe('entity');
    expect(
      keyOf(() => {
        own.defineSub('dto', 'entity');
      }),
    ).toBe('leyyo.core.stereotype.duplicate');
    expect(
      keyOf(() => {
        own.defineSub('provider', 'x');
      }),
    ).toBe('leyyo.core.stereotype.open-subs');
    expect(
      keyOf(() => {
        own.defineSub('dto', 'Bad');
      }),
    ).toBe('leyyo.core.stereotype.invalid-kind');
    own.define('test-cache', { description: 'A cache', subs: ['redis'] });
    expect(own.subsOf('test-cache')).toEqual(['redis']);
  });

  it('[32.1.7] a sub-kind refines a role; another sub-kind of the same role conflicts', () => {
    const own = new Stereotypes();
    own.defineSub('dto', 'entity');
    class A {
      readonly id = 1;
    }
    own.$leyyo.mark(A, 'dto');
    own.$leyyo.mark(A, 'dto', { sub: 'entity' });
    own.$leyyo.mark(A, 'dto');
    expect(own.of(A)?.sub).toBe('entity');
    expect(
      keyOf(() => {
        own.$leyyo.mark(A, 'dto', { sub: 'partial' });
      }),
    ).toBe('leyyo.core.stereotype.conflict');
    expect(own.report()).toEqual({ 'dto:entity': 1 });
  });
});

describe('[32.2] roles given by the decorators', () => {
  it('[32.2.1] @Injectable makes a service, @Overrider an overrider, @Config a config', () => {
    @Injectable()
    class OrderService {}
    @Overrider(OrderService)
    class OtherOrderService extends OrderService {}
    @Config('com.test.stereo.ShopConfig', { prefix: 'STEREO_SHOP' })
    class ShopConfig {
      @Field('text') host!: string;
    }
    expect(stereotypes.of(OrderService)?.kind).toBe('service');
    expect(stereotypes.of(OtherOrderService)?.kind).toBe('overrider');
    expect(stereotypes.of(ShopConfig)?.kind).toBe('config');
    fieldsOf(ShopConfig);
    expect(stereotypes.of(ShopConfig)?.kind).toBe('config');
  });

  it('[32.2.2] @Dto makes a dto; a class with fields becomes one when its fields are read', () => {
    @Dto()
    class OrderDto {}
    class LineDto {
      @Field('integer') count!: number;
    }
    expect(stereotypes.of(OrderDto)?.kind).toBe('dto');
    expect(stereotypes.of(LineDto)).toBeUndefined();
    fieldsOf(LineDto);
    expect(stereotypes.of(LineDto)?.kind).toBe('dto');
  });

  it('[32.2.3] error classes with an FQN are errors', () => {
    @ErrorDef({ fqn: 'com.test.stereo.OrderLockedError' })
    class OrderLockedError extends BaseError {}
    expect(stereotypes.of(OrderLockedError)).toMatchObject({
      kind: 'error',
      name: 'com.test.stereo.OrderLockedError',
    });
    expect(stereotypes.of(ForbiddenError)?.kind).toBe('error');
  });

  it('[32.2.4] every decorator definition is a decorator; a stereotype needs a class target', () => {
    const def = registry.define({ fqn: 'com.test.stereo.Marker', targets: ['method'] });
    expect(stereotypes.of(def)?.kind).toBe('decorator');
    expect(
      keyOf(() =>
        registry.define({
          fqn: 'com.test.stereo.BadRole',
          targets: ['method'],
          stereotype: 'service',
        }),
      ),
    ).toBe('leyyo.core.decorator.stereotype-not-class');
    expect(
      keyOf(() =>
        registry.define({
          fqn: 'com.test.stereo.UnknownRole',
          targets: ['class'],
          stereotype: 'nothing' as never,
        }),
      ),
    ).toBe('leyyo.core.stereotype.unknown');
  });

  it('[32.2.5] a class decorator with a stereotype marks its classes; aliases keep it', () => {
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
    expect(alias.stereotype).toBe('service');
    expect(stereotypes.of(OrderRepo)?.kind).toBe('service');
    expect(stereotypes.of(LineRepo)?.kind).toBe('service');
    expect(stereotypes.of(ItemRepo)?.kind).toBe('service');
  });

  it('[32.2.6] a host gives its stereotype, host by default', () => {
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
    expect(stereotypes.of(Jobs)?.kind).toBe('host');
    expect(stereotypes.of(OrderEvents)?.kind).toBe('test-listener');
    expect(stereotypes.list('test-listener').map((e) => e.target)).toEqual([OrderEvents]);
  });

  it('[32.2.7] @Settings makes settings, also once its fields are read', () => {
    @Settings('com.test.stereo.WorkerSettings')
    class WorkerSettings {
      @Field('integer') batchSize = 10;
    }
    fieldsOf(WorkerSettings);
    expect(stereotypes.of(WorkerSettings)?.kind).toBe('settings');
  });
});

describe('[32.3] roles given by the definers', () => {
  it('[32.3.1] enums, literals and types', () => {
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
    expect(stereotypes.of(Color)).toMatchObject({ kind: 'enum', name: 'com.test.stereo.Color' });
    expect(stereotypes.of(Sizes)).toMatchObject({ kind: 'literal', name: 'com.test.stereo.Size' });
    expect(stereotypes.of(type)?.kind).toBe('type');
    expect(stereotypes.list('type').map((e) => e.name)).not.toContain('com.test.stereo.Color');
  });

  it('[32.3.2] validators and pipes; their item scopes stay decorators', () => {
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
    expect(stereotypes.of(registry.get(Even))?.kind).toBe('validator');
    expect(stereotypes.of(registry.get(Half))?.kind).toBe('pipe');
    expect(stereotypes.of(registry.get(Even.items))?.kind).toBe('decorator');
  });

  it('[32.3.3] the three kinds of middleware', () => {
    const enricher = defineEnricher({ fqn: 'com.test.stereo.Lang', contexts: ['http'] });
    const check = defineCheck({
      fqn: 'com.test.stereo.Quota',
      contexts: ['http'],
      failure: ForbiddenError,
    });
    const interceptor = defineInterceptor({ fqn: 'com.test.stereo.Cache', contexts: ['http'] });
    expect(stereotypes.of(enricher)?.kind).toBe('enricher');
    expect(stereotypes.of(check)?.kind).toBe('check');
    expect(stereotypes.of(interceptor)?.kind).toBe('interceptor');
  });

  it('[32.3.4] class rules, call context fields and units', () => {
    const Audited = defineRule('com.test.stereo.Audited', (_params: undefined, Base) => {
      class AuditedBase extends Base {}
      return AuditedBase;
    });
    const ctx = defineAslRules<{ shopId: string }>('com.test.stereo.Ctx', { shopId: 'text' });
    const unit = defineUnit('com.test.stereo.Reports', { entries: {} });
    expect(stereotypes.of(Audited)).toMatchObject({
      kind: 'rule',
      name: 'com.test.stereo.Audited',
    });
    expect(stereotypes.of(ctx)).toMatchObject({ kind: 'asl', name: 'com.test.stereo.Ctx' });
    expect(stereotypes.of(unit)).toMatchObject({ kind: 'unit', name: 'com.test.stereo.Reports' });
  });

  it('[32.3.5] an attached provider is a provider with its area as the sub-kind', () => {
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
      expect(stereotypes.of(attached)).toMatchObject({ kind: 'provider', sub: 'stereo-test' });
      expect(stereotypes.report()['provider:stereo-test']).toBe(1);
    } finally {
      provider.$testClear('stereo-test');
    }
  });

  it('[32.3.6] mapped types are DTOs with their helper as the sub-kind', () => {
    class OrderDto {
      @Field('text') name!: string;
      @Field('integer') count!: number;
    }
    class NoteDto {
      @Field('text') note!: string;
    }
    expect(stereotypes.of(PartialType(OrderDto))).toMatchObject({ kind: 'dto', sub: 'partial' });
    expect(stereotypes.of(PickType(OrderDto, ['name']))?.sub).toBe('pick');
    expect(stereotypes.of(OmitType(OrderDto, ['name']))?.sub).toBe('omit');
    expect(stereotypes.of(IntersectionType(OrderDto, NoteDto))?.sub).toBe('intersection');
  });
});

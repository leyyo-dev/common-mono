import { afterEach, describe, expect, it } from 'vitest';
import {
  checkRevivable,
  config,
  defineErrorGroup,
  errorServices,
  isErrorGroup,
  createError,
  DeveloperError,
  ErrorDef,
  errorPool,
  findByFqn,
  formatErrorText,
  InvalidValueError,
  BaseError,
  localizeError,
  MapErrorTextSource,
  MultipleError,
  reviveError,
  RuleViolationError,
  ServiceUnavailableError,
  systemInfo,
  toErrorResult,
  type ErrorParams,
  type ErrorResponse,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

@ErrorDef({ fqn: 'test.ConflictError', status: 409 })
class ConflictError extends BaseError {}

@ErrorDef({
  message: 'Order {{orderId}} is locked by {{lockedBy}}',
  fqn: 'com.yelmer.sales.OrderLockedError',
})
class OrderLockedError extends ConflictError {
  constructor(orderId: number, lockedBy: string) {
    super({ orderId, lockedBy });
  }

  get orderId(): number {
    return this.params['orderId'] as number;
  }
}

/** Breaks the rule: keeps state in a field, which hydration and revive lose. */
class FieldError extends BaseError {
  readonly extra: string;

  constructor(extra: string) {
    super('field error');
    this.extra = extra;
  }
}

describe('[3.1] custom constructors', () => {
  it('[3.1.1] a subclass constructor builds message and params', () => {
    const err = new OrderLockedError(42, 'ali');
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.name).toBe('OrderLockedError');
    expect(err.message).toBe('Order 42 is locked by ali');
    expect(err.params).toEqual({
      orderId: 42,
      lockedBy: 'ali',
      $status: 409,
    });
    expect(err.orderId).toBe(42);
    expect(err.code).toBe('OrderLockedError');
  });

  it('[3.1.2] from/cast hydrate the class without running its constructor', () => {
    const err = OrderLockedError.from(new Error('db said no'), { orderId: 7, lockedBy: 'veli' });
    expect(err).toBeInstanceOf(OrderLockedError);
    expect(err.orderId).toBe(7);
    expect(err.message).toBe('Order 7 is locked by veli');
    expect(err.$causes).toHaveLength(1);
  });

  it('[3.1.3] createError gives the same shape as the constructor', () => {
    const viaCtor = new OrderLockedError(1, 'a');
    const viaHydration = createError(OrderLockedError, undefined, { orderId: 1, lockedBy: 'a' });
    expect(viaHydration.toPublicJSON()).toEqual(viaCtor.toPublicJSON());
    expect(Object.keys(viaHydration)).toEqual(Object.keys(viaCtor));
  });

  it('[3.1.4] DeveloperError takes a code, a message and params', () => {
    const err = new DeveloperError('leyyo.test.wrong', 'Wrong usage', { option: 'x' });
    expect(err.code).toBe('leyyo.test.wrong');
    expect(err.params).toEqual({ option: 'x', $code: 'leyyo.test.wrong' });
    const wrapped = DeveloperError.from(new Error('inner'), 'Bad config', {
      $code: 'leyyo.test.cfg',
    });
    expect(wrapped).toBeInstanceOf(DeveloperError);
    expect(wrapped.code).toBe('leyyo.test.cfg');
  });

  it('[3.1.5] code falls back to the name', () => {
    expect(new InvalidValueError().code).toBe('InvalidValueError');
    expect(new InvalidValueError().message).toBe('Invalid value');
  });

  it('[3.1.6] a hydrated MultipleError always has items', () => {
    const err = MultipleError.from(new Error('x'));
    expect(err.items).toEqual([]);
    expect(err.toJSON().items).toEqual([]);
  });
});

describe('[3.2] @ErrorDef', () => {
  it('[3.2.1] sets status and message as class defaults, inherited ones kept; no code', () => {
    expect(ConflictError.defParams).toEqual({ $status: 409 });
    expect(OrderLockedError.defParams).toEqual({ $status: 409 });
    expect(OrderLockedError.defMessage).toBe('Order {{orderId}} is locked by {{lockedBy}}');
  });

  it('[3.2.2] registers the class by name and FQN', () => {
    expect(errorPool.find('sales.order.locked')).toBeUndefined();
    expect(errorPool.find('OrderLockedError')).toBe(OrderLockedError);
    expect(errorPool.find('com.yelmer.sales.OrderLockedError')).toBe(OrderLockedError);
    expect(findByFqn('com.yelmer.sales.OrderLockedError')).toBe(OrderLockedError);
    expect(errorPool.classes).toContain(ConflictError);
  });

  it('[3.2.3] merges an own static defParams with the decorator params', () => {
    @ErrorDef({ status: 400, params: { field: 'email' } })
    class EmailError extends BaseError {
      static override readonly defParams: ErrorParams = { $code: 'test.email', field: 'x' };
    }
    expect(new EmailError().params).toEqual({ $code: 'test.email', field: 'email', $status: 400 });
  });

  it('[3.2.5] rejects classes that are not BaseErrors and invalid status', () => {
    expect(() => {
      @ErrorDef({ fqn: 'test.Plain' })
      class Plain {
        readonly value = 1;
      }
      return Plain;
    }).toThrow(/BaseError subclasses/);
    expect(() => ErrorDef({ status: 4.5 })).toThrow(
      expect.objectContaining({ code: 'leyyo.core.error-def.invalid-status' }),
    );
  });
});

describe('[3.3] reviveError', () => {
  it('[3.3.1] revives a registered class from its public JSON', () => {
    const json = JSON.parse(
      JSON.stringify(new OrderLockedError(5, 'can').toPublicJSON()),
    ) as ReturnType<BaseError['toPublicJSON']>;
    const err = reviveError(json);
    expect(err).toBeInstanceOf(OrderLockedError);
    expect((err as OrderLockedError).orderId).toBe(5);
    expect(err.message).toBe('Order 5 is locked by can');
    expect(err.stack).toMatch(/^OrderLockedError: Order 5/);
  });

  it('[3.3.2] an unknown error becomes a BaseError keeping its name and code', () => {
    const err = reviveError({
      name: 'RemoteOnlyError',
      message: 'remote',
      params: { $code: 'remote.only', $status: 418 },
    });
    expect(err.constructor).toBe(BaseError);
    expect(err.name).toBe('RemoteOnlyError');
    expect(err.code).toBe('remote.only');
    expect(err.params['$status']).toBe(418);
  });

  it('[3.3.3] never accepts sensitive values and keeps received params as they are', () => {
    const err = reviveError({
      name: 'ConflictError',
      message: 'm',
      params: { $code: 'test.conflict', $status: 499, $sensitive: { token: 'x' } },
    });
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.params).toEqual({ $code: 'test.conflict', $status: 499 });
    expect(err.sensitive).toEqual({});
  });

  it('[3.3.4] revives MultipleError items', () => {
    const multiple = MultipleError.of([new ConflictError(), new OrderLockedError(1, 'a')]);
    const err = reviveError(multiple.toPublicJSON());
    expect(err).toBeInstanceOf(MultipleError);
    const items = (err as MultipleError).items;
    expect(items[0]).toBeInstanceOf(ConflictError);
    expect(items[1]).toBeInstanceOf(OrderLockedError);
    expect(err.params['$status']).toBe(409);
  });

  it('[3.3.5] checkRevivable passes for well-formed errors and reports field state', () => {
    expect(checkRevivable(new OrderLockedError(3, 'x'))).toEqual([]);
    expect(checkRevivable(MultipleError.of([new ConflictError()]))).toEqual([]);
    const problems = checkRevivable(new FieldError('kept'));
    expect(problems.join('\n')).toMatch(/own fields outside params .*extra/);
    expect(problems.join('\n')).toMatch(/revived as BaseError instead of FieldError/);
  });

  it('[3.3.6] two classes of one name in two packages revive into their own class', () => {
    const first = (() => {
      @ErrorDef({ fqn: 'com.first.SameNameError' })
      class SameNameError extends BaseError {}
      return SameNameError;
    })();
    const second = (() => {
      @ErrorDef({ fqn: 'com.second.SameNameError' })
      class SameNameError extends BaseError {}
      return SameNameError;
    })();
    expect(reviveError(new first('one').toPublicJSON())).toBeInstanceOf(first);
    expect(reviveError(new second('two').toPublicJSON())).toBeInstanceOf(second);
    expect(errorPool.find('com.first.SameNameError')).toBe(first);
  });
});

describe('[3.4] i18n', () => {
  const texts = new MapErrorTextSource({
    tr: {
      'com.yelmer.sales.OrderLockedError':
        '{{orderId}} numaralı sipariş {{lockedBy}} tarafından kilitli',
      ConflictError: 'Çakışma',
    },
  });

  it('[3.4.1] formatErrorText fills placeholders and leaves unknown ones', () => {
    expect(formatErrorText('{{a}} / {{ b }} / {{c}}', { a: 1, b: [2, 3] })).toBe(
      '1 / 2, 3 / {{c}}',
    );
    expect(formatErrorText('{{o}}', { o: { x: 1 } })).toBe('{"x":1}');
  });

  it('[3.4.2] looks up by FQN, then name, then falls back to the message', () => {
    expect(localizeError(new OrderLockedError(9, 'ayşe'), 'tr-TR', texts)).toBe(
      '9 numaralı sipariş ayşe tarafından kilitli',
    );
    class ConflictError extends BaseError {}
    expect(localizeError(new ConflictError('Conflict'), 'tr', texts)).toBe('Çakışma');
    expect(localizeError(new BaseError('Conflict', { $code: 'ConflictError' }), 'tr', texts)).toBe(
      'Conflict',
    );
    expect(localizeError(new InvalidValueError(), 'tr', texts)).toBe('Invalid value');
  });

  it('[3.4.3] texts can be replaced at runtime', () => {
    const source = new MapErrorTextSource();
    source.set('de', { 'test.ConflictError': 'Konflikt' });
    expect(localizeError(new ConflictError(), 'de', source)).toBe('Konflikt');
    source.clear('de');
    expect(localizeError(new ConflictError(), 'de', source)).toBe('');
  });

  it('[3.4.4] a developer error by its key, a rule violation by its validator', () => {
    const source = new MapErrorTextSource({
      tr: {
        'test.key': 'Anahtar {{name}}',
        'test.MinLength': 'En az {{min}} karakter',
      },
    });
    expect(localizeError(new DeveloperError('test.key', { name: 'x' }), 'tr', source)).toBe(
      'Anahtar x',
    );
    const violation = new RuleViolationError('Too short', { rule: 'test.MinLength', min: 3 });
    expect(localizeError(violation, 'tr', source)).toBe('En az 3 karakter');
  });
});

describe('[3.5] error groups', () => {
  it('[3.5.1] a group is inherited and a subclass overrides it', () => {
    @ErrorDef({ group: 'connection' })
    class ParentError extends BaseError {}
    class ChildError extends ParentError {}
    class OtherError extends ParentError {
      static override readonly defGroup: string = 'security';
    }
    expect(new ParentError().group).toBe('connection');
    expect(new ChildError().group).toBe('connection');
    expect(new OtherError().group).toBe('security');
    expect(new BaseError('plain').group).toBeUndefined();
    expect(new DeveloperError('test.dev', 'mistake').group).toBe('developer');
    expect(new InvalidValueError().group).toBe('validation');
    expect(new ChildError().toJSON().group).toBe('connection');
  });

  it('[3.5.2] `$group` of an error overrides its class; unknown groups are refused', () => {
    expect(new BaseError('denied', { $group: 'security' }).group).toBe('security');
    expect(() => {
      @ErrorDef({ group: 'nope' })
      class NopeError extends BaseError {}
      return NopeError;
    }).toThrow('Error group "nope" is not defined');
    defineErrorGroup('billing');
    expect(isErrorGroup('billing')).toBe(true);
    expect(() => {
      defineErrorGroup('Billing');
    }).toThrow('kebab-case');
  });
});

describe('[3.6] error answers', () => {
  const own = systemInfo.serviceName ?? 'unknown';
  const bodyOf = (thrown: unknown, correlationId?: string): ErrorResponse => {
    const result = toErrorResult(thrown, correlationId);
    if (result.ok) {
      throw new BaseError('expected a failed result');
    }
    return result.body;
  };

  afterEach(() => {
    config.$testReset();
  });

  it('[3.6.1] the body carries the FQN, the time, the correlation id and this service', () => {
    const before = Date.now();
    const body = bodyOf(new OrderLockedError(7, 'ann'), 'corr-1');
    expect(body).toMatchObject({
      name: 'com.yelmer.sales.OrderLockedError',
      message: 'Order 7 is locked by ann',
      params: { orderId: 7, lockedBy: 'ann' },
      correlation: 'corr-1',
      services: [own],
    });
    expect(body.time).toBeGreaterThanOrEqual(before);
    expect(body).not.toHaveProperty('correlationId');
  });

  it('[3.6.2] an error passed on as it is adds this service; one thrown as another starts again', () => {
    const revived = reviveError({
      name: 'com.yelmer.sales.OrderLockedError',
      message: 'Order 7 is locked by ann',
      params: { orderId: 7, lockedBy: 'ann' },
      time: 1,
      services: ['stock-service', 'order-service'],
    });
    expect(errorServices.find(revived)).toEqual(['stock-service', 'order-service']);
    expect(bodyOf(revived).services).toEqual(['stock-service', 'order-service', own]);
    expect(bodyOf(InvalidValueError.from(revived)).services).toEqual([own]);
  });

  it('[3.6.3] ERRORS_SERVICES_MAX keeps the last services, 0 leaves the list out', () => {
    const revived = reviveError({
      name: 'test.ConflictError',
      message: 'conflict',
      params: {},
      services: ['a', 'b'],
    });
    config.load({ sources: [testTool.source({ ERRORS_SERVICES_MAX: '2' }, 'env')] });
    expect(bodyOf(revived).services).toEqual(['b', own]);
    config.$testReset();
    config.load({ sources: [testTool.source({ ERRORS_SERVICES_MAX: '0' }, 'env')] });
    expect(bodyOf(revived)).not.toHaveProperty('services');
  });

  it('[3.6.4] items go one level: a nested multiple error gives its own items', () => {
    const inner = MultipleError.of([new ConflictError('b'), new ConflictError('c')]);
    const outer = MultipleError.of([new ConflictError('a'), inner]);
    const body = bodyOf(outer);
    expect(body.items?.map((i) => i.message)).toEqual(['a', 'b', 'c']);
    expect(body.items?.every((i) => !('items' in i))).toBe(true);
  });

  it('[3.6.5] a 5xx hides the error but keeps the time and the services', () => {
    const body = bodyOf(new BaseError('secret'));
    expect(body).toMatchObject({ name: 'InternalError', message: 'Internal error', params: {} });
    expect(body.services).toEqual([own]);
    expect(typeof body.time).toBe('number');
  });

  it('[3.6.6] an unknown name keeps its name on the way back out', () => {
    const revived = reviveError({ name: 'com.other.GoneError', message: 'gone', params: {} });
    expect(revived.toPublicJSON().name).toBe('com.other.GoneError');
  });

  it('[3.6.7] a shown 5xx answers as it is; its subclasses too, unless they hide it again', () => {
    @ErrorDef({ message: 'Off until {{until}}', isShown: true, fqn: 'test.errors.OffError' })
    class OffError extends ServiceUnavailableError {}
    class LongOffError extends OffError {}
    @ErrorDef({ isShown: false })
    class HiddenOffError extends OffError {}
    expect(bodyOf(new OffError({ until: 'noon' }))).toMatchObject({
      name: 'test.errors.OffError',
      message: 'Off until noon',
      params: { until: 'noon', $status: 503 },
    });
    expect(bodyOf(new LongOffError({ until: 'noon' })).message).toBe('Off until noon');
    expect(bodyOf(new HiddenOffError()).name).toBe('InternalError');
    expect(bodyOf(new ServiceUnavailableError()).name).toBe('InternalError');
  });
});

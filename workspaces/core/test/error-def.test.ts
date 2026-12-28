import { afterEach, describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  HIDDEN_ERROR_NAME,
  HIDDEN_ERROR_NAMES,
  asl,
  checkRevivable,
  GatewayTimeoutError,
  propagation,
  config,
  defineErrorGroup,
  errorServices,
  isErrorGroup,
  createError,
  DeveloperError,
  ErrorDef,
  errorPool,
  errorI18n,
  findByFqn,
  formatErrorText,
  InvalidValueError,
  BaseError,
  localizeError,
  logger,
  type ErrorI18nSource,
  MultipleError,
  PaymentRequiredError,
  reviveError,
  RuleViolationError,
  ServiceUnavailableError,
  systemInfo,
  toErrorResult,
  type ErrorParams,
  type ErrorResponse,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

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

describe('custom constructors', () => {
  test('[common-t488] a subclass constructor builds message and params', () => {
    const err = new OrderLockedError(42, 'ali');
    assert.ok(err instanceof ConflictError);
    assert.equal(err.name, 'OrderLockedError');
    assert.equal(err.message, 'Order 42 is locked by ali');
    testMatch.same(err.params, {
      orderId: 42,
      lockedBy: 'ali',
      $status: 409,
    });
    assert.equal(err.orderId, 42);
    // Only a developer error has a code; the others are told apart by their class.
    assert.equal('code' in err, false);
  });

  test('[common-t489] from/cast hydrate the class without running its constructor', () => {
    const err = OrderLockedError.from(new Error('db said no'), { orderId: 7, lockedBy: 'veli' });
    assert.ok(err instanceof OrderLockedError);
    assert.equal(err.orderId, 7);
    assert.equal(err.message, 'Order 7 is locked by veli');
    assert.equal(err.$causes.length, 1);
  });

  test('[common-t490] createError gives the same shape as the constructor', () => {
    const viaCtor = new OrderLockedError(1, 'a');
    const viaHydration = createError(OrderLockedError, undefined, { orderId: 1, lockedBy: 'a' });
    testMatch.same(viaHydration.toPublicJSON(), viaCtor.toPublicJSON());
    testMatch.same(Object.keys(viaHydration), Object.keys(viaCtor));
  });

  test('[common-t491] DeveloperError takes a code, a message and params', () => {
    const err = new DeveloperError('leyyo.test.wrong', 'Wrong usage', { option: 'x' });
    assert.equal(err.code, 'leyyo.test.wrong');
    testMatch.same(err.params, { option: 'x', $code: 'leyyo.test.wrong' });
    const wrapped = DeveloperError.from(new Error('inner'), 'Bad config', {
      $code: 'leyyo.test.cfg',
    });
    assert.ok(wrapped instanceof DeveloperError);
    assert.equal(wrapped.code, 'leyyo.test.cfg');
  });

  test('[common-t492] an error that is not a developer error has no code', () => {
    assert.equal('code' in new InvalidValueError(), false);
    assert.equal(new InvalidValueError().message, 'Invalid value');
  });

  test('[common-t493] a hydrated MultipleError always has items', () => {
    const err = MultipleError.from(new Error('x'));
    testMatch.same(err.items, []);
    testMatch.same(err.toJSON().items, []);
  });
});

describe('@ErrorDef', () => {
  test('[common-t494] sets status and message as class defaults, inherited ones kept; no code', () => {
    testMatch.same(ConflictError.defParams, { $status: 409 });
    testMatch.same(OrderLockedError.defParams, { $status: 409 });
    assert.equal(OrderLockedError.defMessage, 'Order {{orderId}} is locked by {{lockedBy}}');
  });

  test('[common-t495] registers the class by name and FQN', () => {
    assert.equal(errorPool.find('sales.order.locked'), undefined);
    assert.equal(errorPool.find('OrderLockedError'), OrderLockedError);
    assert.equal(errorPool.find('com.yelmer.sales.OrderLockedError'), OrderLockedError);
    assert.equal(findByFqn('com.yelmer.sales.OrderLockedError'), OrderLockedError);
    assert.ok(errorPool.classes.includes(ConflictError));
  });

  test('[common-t496] merges an own static defParams with the decorator params', () => {
    @ErrorDef({ status: 400, params: { field: 'email' } })
    class EmailError extends BaseError {
      static override readonly defParams: ErrorParams = { $code: 'test.email', field: 'x' };
    }
    testMatch.same(new EmailError().params, { $code: 'test.email', field: 'email', $status: 400 });
  });

  test('[common-t497] rejects classes that are not BaseErrors and invalid status', () => {
    assert.throws(
      () => {
        @ErrorDef({ fqn: 'test.Plain' })
        class Plain {
          readonly value = 1;
        }
        return Plain;
      },
      { message: /BaseError subclasses/ },
    );
    assert.throws(
      () => ErrorDef({ status: 4.5 }),
      testMatch.error({ code: 'leyyo.core.error-def.invalid-status' }),
    );
  });
});

describe('reviveError', () => {
  test('[common-t498] revives a registered class from its public JSON', () => {
    const json = JSON.parse(
      JSON.stringify(new OrderLockedError(5, 'can').toPublicJSON()),
    ) as ReturnType<BaseError['toPublicJSON']>;
    const err = reviveError(json);
    assert.ok(err instanceof OrderLockedError);
    assert.equal(err.orderId, 5);
    assert.equal(err.message, 'Order 5 is locked by can');
    assert.match(err.stack ?? '', /^OrderLockedError: Order 5/);
  });

  test('[common-t499] an unknown error becomes a BaseError keeping its name and a 4xx status, never its code', () => {
    const err = reviveError({
      name: 'RemoteOnlyError',
      message: 'remote',
      params: { $code: 'remote.only', $status: 418 },
    });
    assert.equal(err.constructor, BaseError);
    assert.equal(err.name, 'RemoteOnlyError');
    assert.equal(err.params['$code'], undefined);
    assert.equal('code' in err, false);
    assert.equal(err.params['$status'], 418);
  });

  test('[common-t500] never accepts sensitive values or reserved params; the class decides its status', () => {
    const err = reviveError({
      name: 'ConflictError',
      message: 'm',
      params: { $code: 'test.conflict', $status: 499, $sensitive: { token: 'x' }, id: 3 },
    });
    assert.ok(err instanceof ConflictError);
    testMatch.same(err.params, { id: 3, $status: 409 });
    testMatch.same(err.sensitive, {});
  });

  test('[common-t501] revives MultipleError items', () => {
    const multiple = MultipleError.of([new ConflictError(), new OrderLockedError(1, 'a')]);
    const err = reviveError(multiple.toPublicJSON());
    assert.ok(err instanceof MultipleError);
    const items = err.items;
    assert.ok(items[0] instanceof ConflictError);
    assert.ok(items[1] instanceof OrderLockedError);
    assert.equal(err.params['$status'], 409);
  });

  test('[common-t502] checkRevivable passes for well-formed errors and reports field state', () => {
    testMatch.same(checkRevivable(new OrderLockedError(3, 'x')), []);
    testMatch.same(checkRevivable(MultipleError.of([new ConflictError()])), []);
    const problems = checkRevivable(new FieldError('kept'));
    assert.match(problems.join('\n'), /own fields outside params .*extra/);
    assert.match(problems.join('\n'), /revived as BaseError instead of FieldError/);
  });

  test('[common-t503] two classes of one name in two packages revive into their own class', () => {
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
    assert.ok(reviveError(new first('one').toPublicJSON()) instanceof first);
    assert.ok(reviveError(new second('two').toPublicJSON()) instanceof second);
    assert.equal(errorPool.find('com.first.SameNameError'), first);
  });

  test('[common-t504] an unknown error of a client status becomes the class of that status, keeping its name', () => {
    const err = reviveError({
      name: 'velo.billing.CardExpiredError',
      message: 'The card expired',
      params: { last4: '4242', $status: 402 },
    });
    assert.ok(err instanceof PaymentRequiredError);
    assert.equal(err.name, 'velo.billing.CardExpiredError');
    testMatch.like(err.params, { last4: '4242', $status: 402 });
    const hidden = reviveError({
      name: 'velo.billing.LedgerDownError',
      message: 'x',
      params: { $status: 503 },
    });
    assert.equal(hidden.constructor, BaseError);
  });

  test('[common-t1409] an unknown error keeps the client status its transport received', () => {
    const json = { name: 'velo.billing.CardExpiredError', message: 'The card expired', params: {} };
    const err = reviveError(json, 402);
    assert.ok(err instanceof PaymentRequiredError);
    assert.equal(err.params['$status'], 402);
    // The transport's status wins over a `$status` of a peer on an older core; 5xx stays hidden.
    assert.equal(reviveError({ ...json, params: { $status: 409 } }, 402).params['$status'], 402);
    assert.equal(reviveError(json, 503).constructor, BaseError);
    // A known class keeps its own status whatever the transport says.
    assert.equal(
      reviveError({ name: 'test.ConflictError', message: 'x', params: {} }, 400).params['$status'],
      409,
    );
  });

  test('[common-t1411] an answer carries its status; a revived MultipleError of unknown items keeps it', () => {
    const result = toErrorResult(MultipleError.of([new ConflictError({ job: 'a' })]));
    assert.ok(!result.ok);
    assert.equal(result.body.status, 409);
    const revived = reviveError({
      ...result.body,
      items: [{ name: 'other.SlotTakenError', message: 'taken', params: { slot: 3 } }],
    });
    assert.ok(revived instanceof MultipleError);
    assert.equal(revived.params['$status'], 409);
  });
});

describe('i18n', () => {
  const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    tr: {
      'com.yelmer.sales.OrderLockedError':
        '{{orderId}} numaralı sipariş {{lockedBy}} tarafından kilitli',
      ConflictError: 'Çakışma',
    },
  };
  const texts: ErrorI18nSource = { text: (key, locale) => translations[locale]?.[key] };

  test('[common-t505] formatErrorText fills placeholders and leaves unknown ones', () => {
    assert.equal(
      formatErrorText('{{a}} / {{ b }} / {{c}}', { a: 1, b: [2, 3] }),
      '1 / 2, 3 / {{c}}',
    );
    assert.equal(formatErrorText('{{o}}', { o: { x: 1 } }), '{"x":1}');
  });

  test('[common-t506] looks up by FQN, then name, then falls back to the message', () => {
    assert.equal(
      localizeError(new OrderLockedError(9, 'ayşe'), 'tr', texts),
      '9 numaralı sipariş ayşe tarafından kilitli',
    );
    class ConflictError extends BaseError {}
    assert.equal(localizeError(new ConflictError('Conflict'), 'tr', texts), 'Çakışma');
    assert.equal(
      localizeError(new BaseError('Conflict', { $code: 'ConflictError' }), 'tr', texts),
      'Conflict',
    );
    assert.equal(localizeError(new InvalidValueError(), 'tr', texts), 'Invalid value');
  });

  test('[common-t508] a developer error by its key, a rule violation by its validator', () => {
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: {
        'test.key': 'Anahtar {{name}}',
        'test.MinLength': 'En az {{min}} karakter',
      },
    };
    const source: ErrorI18nSource = { text: (key, locale) => translations[locale]?.[key] };
    assert.equal(
      localizeError(new DeveloperError('test.key', { name: 'x' }), 'tr', source),
      'Anahtar x',
    );
    const violation = new RuleViolationError('Too short', { rule: 'test.MinLength', min: 3 });
    assert.equal(localizeError(violation, 'tr', source), 'En az 3 karakter');
  });

  test('[common-t509] formatErrorText never throws: bigints as digits, a cycle or a bare object as its tag', () => {
    const cycle: Record<string, unknown> = {};
    cycle['self'] = cycle;
    const bare = Object.create(null) as object;
    assert.equal(formatErrorText('{{n}}', { n: { id: 10n } }), '{"id":"10"}');
    assert.equal(formatErrorText('{{c}}', { c: cycle }), '[object Object]');
    assert.equal(
      formatErrorText('{{b}} {{l}}', { b: bare, l: [cycle, 2n] }),
      '{} [object Object], 2',
    );
    assert.equal(new BaseError('Order {{o}}', { o: cycle }).message, 'Order [object Object]');
  });

  test('[common-t2114] a placeholder of a param under $internal is filled in the own message and the log, and dropped with one space in every text a caller gets', () => {
    class CallTimeoutError extends BaseError {
      static override readonly defMessage: string =
        '{{method}} {{url}} did not answer within {{timeoutMs}} ms';
    }
    class LookupError extends BaseError {}
    const params = {
      method: 'GET',
      timeoutMs: 400,
      $internal: { url: 'https://orders.internal/7' },
    };
    const own = 'GET https://orders.internal/7 did not answer within 400 ms';
    const told = 'GET did not answer within 400 ms';
    const error = new CallTimeoutError(params);
    assert.equal(error.message, own);
    assert.equal(error.toPublicJSON().message, told);
    assert.equal(errorI18n.localize(error), told);
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: { CallTimeoutError: '{{url}} {{timeoutMs}} ms içinde yanıt vermedi ({{url}}) {{other}}' },
    };
    const texts: ErrorI18nSource = { text: (key, locale) => translations[locale]?.[key] };
    assert.equal(localizeError(error, 'tr', texts), '400 ms içinde yanıt vermedi () {{other}}');
    // An error that took the message over tells no more than the one it wraps.
    const wrapper = LookupError.from(error);
    assert.equal(wrapper.message, own);
    assert.equal(wrapper.toPublicJSON().message, told);
    assert.equal(localizeError(wrapper, 'tr', { text: () => undefined }), told);
    // The whole object is no text for a caller either, and a value outside `$internal` wins.
    const both = { url: '/orders', $internal: { url: 'https://orders.internal' } };
    assert.equal(new BaseError('{{url}} {{$internal}}', both).toPublicJSON().message, '/orders');
    assert.ok(new BaseError('at {{url}}', both).message === 'at /orders');
    // Without `$internal` an unknown placeholder stays, as before.
    assert.equal(new BaseError('Order {{id}}', { a: 1 }).toPublicJSON().message, 'Order {{id}}');
    const lines = logger.$testCapture();
    onTestFinished(() => {
      logger.$testReset();
    });
    logger.error('lookup failed', error);
    logger.error('lookup failed', wrapper);
    assert.equal(lines[0]?.error?.message, own);
    assert.ok(lines[0].error.stack?.includes(own));
    assert.equal(lines[1]?.error?.message, own);
  });

  test('[common-t2124] the internal params of a class are read in params and the log, and never reach a caller', () => {
    @ErrorDef({
      fqn: 'test.KeyTakenError',
      status: 409,
      message: 'Store {{connection}} refused the write: the key is taken ({{op}})',
      internalParams: ['connection', 'constraint', 'table'],
    })
    class KeyTakenError extends BaseError {}
    const error = new KeyTakenError({
      connection: 'main',
      op: 'insert',
      constraint: 'users_email_key',
      table: 'users',
      fields: ['email'],
    });
    assert.equal(error.params['constraint'], 'users_email_key');
    assert.equal(error.message, 'Store main refused the write: the key is taken (insert)');
    const json = error.toPublicJSON();
    assert.deepEqual(json.params, { op: 'insert', fields: ['email'] });
    assert.equal(json.message, 'Store refused the write: the key is taken (insert)');
    assert.equal(errorI18n.localize(error), json.message);
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: { KeyTakenError: '{{table}} tablosu: {{connection}}' },
    };
    const texts: ErrorI18nSource = { text: (key, locale) => translations[locale]?.[key] };
    assert.equal(localizeError(error, 'tr', texts), 'tablosu:');
    const lines = logger.$testCapture();
    onTestFinished(() => {
      logger.$testReset();
    });
    logger.error('write failed', error);
    assert.equal(lines[0]?.error?.message, error.message);
    const logged = lines[0].error.params as Record<string, unknown>;
    assert.equal(logged['table'], 'users');
  });

  test('[common-t2125] a subclass adds its internal params to those of its base, and $internal given by hand stays beside them', () => {
    @ErrorDef({ fqn: 'test.StoreError', internalParams: ['connection'] })
    class StoreError extends BaseError {}
    @ErrorDef({ fqn: 'test.StoreKeyError', internalParams: ['table', 'connection'] })
    class StoreKeyError extends StoreError {}
    assert.deepEqual(StoreKeyError.internalParams, ['connection', 'table']);
    assert.deepEqual(StoreError.internalParams, ['connection']);
    const error = new StoreKeyError('{{connection}} {{table}} {{url}} {{id}}', {
      connection: 'main',
      table: 'users',
      id: 7,
      $internal: { url: 'https://a.internal' },
    });
    assert.equal(error.message, 'main users https://a.internal 7');
    assert.equal(error.toPublicJSON().message, '7');
    assert.deepEqual(error.toPublicJSON().params, { id: 7 });
    // An error without any of them answers as before.
    assert.deepEqual(new StoreKeyError({ id: 8 }).toPublicJSON().params, { id: 8 });
    // The error revived from its answer has none of them.
    const revived = reviveError(error.toPublicJSON());
    assert.equal(revived.params['connection'], undefined);
  });

  test('[common-t2115] an error revived from another service never shows the placeholder of a param it came without', () => {
    @ErrorDef({ fqn: 'test.RemoteTimeoutError', message: '{{method}} {{url}} was too slow' })
    class RemoteTimeoutError extends BaseError {}
    const sent = new RemoteTimeoutError({
      method: 'GET',
      $internal: { url: 'https://a.internal' },
    });
    const revived = reviveError(sent.toPublicJSON());
    assert.ok(revived instanceof RemoteTimeoutError);
    assert.equal(revived.message, 'GET was too slow');
    assert.equal(revived.toPublicJSON().message, 'GET was too slow');
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: { 'test.RemoteTimeoutError': '{{method}} {{url}} çok yavaştı' },
    };
    const texts: ErrorI18nSource = { text: (key, locale) => translations[locale]?.[key] };
    assert.equal(localizeError(sent, 'tr', texts), 'GET çok yavaştı');
    assert.equal(localizeError(revived, 'tr', texts), 'GET çok yavaştı');
    assert.equal(localizeError(revived, 'de', texts), 'GET was too slow');
    // The message of a peer is its own text: what reads like a placeholder in it stays.
    const text = reviveError({ name: 'x.TemplateError', message: 'Unknown {{name}}', params: {} });
    assert.equal(text.toPublicJSON().message, 'Unknown {{name}}');
  });
});

describe('error groups', () => {
  test('[common-t510] a group is inherited and a subclass overrides it', () => {
    @ErrorDef({ group: 'connection' })
    class ParentError extends BaseError {}
    class ChildError extends ParentError {}
    class OtherError extends ParentError {
      static override readonly defGroup: string = 'security';
    }
    assert.equal(new ParentError().group, 'connection');
    assert.equal(new ChildError().group, 'connection');
    assert.equal(new OtherError().group, 'security');
    assert.equal(new BaseError('plain').group, undefined);
    assert.equal(new DeveloperError('test.dev', 'mistake').group, 'developer');
    assert.equal(new InvalidValueError().group, 'validation');
    assert.equal(new ChildError().toJSON().group, 'connection');
  });

  test('[common-t511] `$group` of an error overrides its class; unknown groups are refused', () => {
    assert.equal(new BaseError('denied', { $group: 'security' }).group, 'security');
    assert.throws(
      () => {
        @ErrorDef({ group: 'nope' })
        class NopeError extends BaseError {}
        return NopeError;
      },
      { message: /Error group "nope" is not defined/ },
    );
    defineErrorGroup('billing');
    assert.equal(isErrorGroup('billing'), true);
    assert.throws(
      () => {
        defineErrorGroup('Billing');
      },
      { message: /kebab-case/ },
    );
  });
});

describe('error answers', () => {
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

  test('[common-t512] the body carries the FQN, the time, the correlation id and this service', () => {
    const before = Date.now();
    const body = bodyOf(new OrderLockedError(7, 'ann'), 'corr-1');
    testMatch.like(body, {
      name: 'com.yelmer.sales.OrderLockedError',
      message: 'Order 7 is locked by ann',
      params: { orderId: 7, lockedBy: 'ann' },
      correlation: 'corr-1',
      services: [own],
    });
    assert.ok(body.time >= before);
    assert.ok(!('correlationId' in body));
  });

  test('[common-t513] an error passed on as it is adds this service; one thrown as another starts again', () => {
    const revived = reviveError({
      name: 'com.yelmer.sales.OrderLockedError',
      message: 'Order 7 is locked by ann',
      params: { orderId: 7, lockedBy: 'ann' },
      time: 1,
      services: ['stock-service', 'order-service'],
    });
    testMatch.same(errorServices.find(revived), ['stock-service', 'order-service']);
    testMatch.same(bodyOf(revived).services, ['stock-service', 'order-service', own]);
    testMatch.same(bodyOf(InvalidValueError.from(revived)).services, [own]);
  });

  test('[common-t1764] an outside caller gets no services; the correlation id finds them in the logs', () => {
    const revived = reviveError({
      name: 'test.ConflictError',
      message: 'conflict',
      params: {},
      services: ['stock-service'],
    });
    const body = asl.run('http', () => {
      propagation.fromInbound({}, { trusted: false });
      return bodyOf(revived, 'corr-9');
    });
    assert.ok(!('services' in body));
    assert.equal(body.correlation, 'corr-9');
    // Without a word of the transport, the call's kind decides: http is not trusted by default.
    assert.ok(!('services' in asl.run('http', () => bodyOf(revived))));
  });

  test('[common-t1765] a caller inside the platform gets the services, as a trusted transport or kind says', () => {
    const revived = reviveError({
      name: 'test.ConflictError',
      message: 'conflict',
      params: {},
      services: ['stock-service'],
    });
    const byTransport = asl.run('http', () => {
      propagation.fromInbound({}, { trusted: true });
      return bodyOf(revived);
    });
    testMatch.same(byTransport.services, ['stock-service', own]);
    config.load({ sources: [testTool.source({ PROPAGATION_TRUSTED_KINDS: 'grpc' }, 'env')] });
    testMatch.same(asl.run('grpc', () => bodyOf(revived)).services, ['stock-service', own]);
  });

  test('[common-t514] ERRORS_SERVICES_MAX keeps the last services, 0 leaves the list out', () => {
    const revived = reviveError({
      name: 'test.ConflictError',
      message: 'conflict',
      params: {},
      services: ['a', 'b'],
    });
    config.load({ sources: [testTool.source({ ERRORS_SERVICES_MAX: '2' }, 'env')] });
    testMatch.same(bodyOf(revived).services, ['b', own]);
    config.$testReset();
    config.load({ sources: [testTool.source({ ERRORS_SERVICES_MAX: '0' }, 'env')] });
    assert.ok(!('services' in bodyOf(revived)));
  });

  test('[common-t515] items go one level: a nested multiple error gives its own items', () => {
    const inner = MultipleError.of([new ConflictError('b'), new ConflictError('c')]);
    const outer = MultipleError.of([new ConflictError('a'), inner]);
    const body = bodyOf(outer);
    testMatch.same(
      body.items?.map((i) => i.message),
      ['a', 'b', 'c'],
    );
    assert.equal(
      body.items?.every((i) => !('items' in i)),
      true,
    );
  });

  test('[common-t516] a 5xx hides the error but keeps the time and the services', () => {
    const body = bodyOf(new BaseError('secret'));
    testMatch.like(body, {
      name: 'leyyo.core.InternalError',
      message: 'Internal error',
      params: {},
    });
    testMatch.same(body.services, [own]);
    assert.equal(typeof body.time, 'number');
  });

  test('[common-t517] an unknown name keeps its name on the way back out', () => {
    const revived = reviveError({ name: 'com.other.GoneError', message: 'gone', params: {} });
    assert.equal(revived.toPublicJSON().name, 'com.other.GoneError');
  });

  test('[common-t518] a shown 5xx answers as it is; its subclasses too, unless they hide it again', () => {
    @ErrorDef({ message: 'Off until {{until}}', isShown: true, fqn: 'test.errors.OffError' })
    class OffError extends ServiceUnavailableError {}
    class LongOffError extends OffError {}
    @ErrorDef({ isShown: false })
    class HiddenOffError extends OffError {}
    testMatch.like(bodyOf(new OffError({ until: 'noon' })), {
      name: 'test.errors.OffError',
      message: 'Off until noon',
      params: { until: 'noon' },
    });
    assert.equal(bodyOf(new OffError({ until: 'noon' })).params['$status'], undefined);
    assert.equal(bodyOf(new LongOffError({ until: 'noon' })).message, 'Off until noon');
    assert.equal(bodyOf(new HiddenOffError()).name, 'leyyo.core.ServiceUnavailableError');
    assert.equal(bodyOf(new ServiceUnavailableError()).name, 'leyyo.core.ServiceUnavailableError');
  });

  test('[common-t1763] a hidden 503 and 504 keep a general name of their own; other 5xx answer InternalError', () => {
    @ErrorDef({ fqn: 'test.errors.PoolDrainedError', message: 'pool {{pool}} drained' })
    class PoolDrainedError extends ServiceUnavailableError {}
    testMatch.like(bodyOf(new PoolDrainedError({ pool: 'orders-db' })), {
      name: 'leyyo.core.ServiceUnavailableError',
      message: 'Service unavailable',
      params: {},
    });
    testMatch.like(bodyOf(new GatewayTimeoutError({ host: 'stock.internal' })), {
      name: 'leyyo.core.GatewayTimeoutError',
      message: 'Gateway timeout',
      params: {},
    });
    assert.deepEqual(bodyOf(new PoolDrainedError({ pool: 'orders-db' })).params, {});
    assert.deepEqual(bodyOf(new GatewayTimeoutError({ host: 'stock.internal' })).params, {});
    assert.equal(bodyOf(new BaseError({ $status: 502 })).name, HIDDEN_ERROR_NAME);
    assert.equal(bodyOf(new BaseError('boom')).name, HIDDEN_ERROR_NAME);
    for (const name of [
      HIDDEN_ERROR_NAME,
      'leyyo.core.ServiceUnavailableError',
      'leyyo.core.GatewayTimeoutError',
    ]) {
      assert.ok(HIDDEN_ERROR_NAMES.has(name));
    }
  });

  test("[common-t519] a text source that throws answers with the error's own message", () => {
    errorI18n.use({
      text: () => {
        throw new BaseError('broken texts');
      },
    });
    onTestFinished(() => {
      errorI18n.$testReset();
    });
    assert.equal(bodyOf(new OrderLockedError(7, 'ann')).message, 'Order 7 is locked by ann');
  });
});

describe('errors from other services', () => {
  const resultOf = (thrown: unknown): { status: number; name: string } => {
    const result = toErrorResult(thrown);
    if (result.ok) {
      throw new BaseError('expected a failed result');
    }
    return { status: result.status, name: result.body.name };
  };

  test('[common-t520] a peer never picks the status, the group or the code of a known class', () => {
    const err = reviveError({
      name: 'test.ConflictError',
      message: 'm',
      params: { $status: 200, $group: 'security', $code: 'leyyo.core.x' },
    });
    assert.equal(err.params['$status'], 409);
    assert.equal(err.group, undefined);
    assert.equal(err.params['$code'], undefined);
    assert.equal(resultOf(err).status, 409);
  });

  test('[common-t521] an unknown class keeps only a 4xx status; a 5xx or another value is hidden as 500', () => {
    for (const status of [200, 302, 503, 1e9, -1, 404.5, '401']) {
      const err = reviveError({ name: 'com.other.X', message: 'x', params: { $status: status } });
      testMatch.same(resultOf(err), { status: 500, name: HIDDEN_ERROR_NAME });
    }
    assert.equal(
      resultOf(reviveError({ name: 'com.other.X', message: 'x', params: { $status: 404 } })).status,
      404,
    );
  });

  test('[common-t522] the answer clamps a status outside 400-599 to 500', () => {
    testMatch.same(resultOf(new BaseError({ $status: 200 })), {
      status: 500,
      name: HIDDEN_ERROR_NAME,
    });
    testMatch.same(resultOf(new BaseError({ $status: 1e9 })), {
      status: 500,
      name: HIDDEN_ERROR_NAME,
    });
    assert.equal(resultOf(new BaseError({ $status: 404 })).status, 404);
  });

  test('[common-t523] deep or wide items are cut with a marker, never thrown on or walked whole', () => {
    interface Json {
      name: string;
      message: string;
      params: ErrorParams;
      items?: Json[];
    }
    let deep: Json = { name: 'test.ConflictError', message: 'leaf', params: {} };
    for (let i = 0; i < 20_000; i++) {
      deep = { name: 'MultipleError', message: 'm', params: {}, items: [deep] };
    }
    let depth = 0;
    let at: BaseError = reviveError(deep);
    while (at instanceof MultipleError && at.items.length > 0) {
      depth += 1;
      at = at.items[0] ?? at;
    }
    assert.ok(depth <= 8);
    const wide: Json = {
      name: 'MultipleError',
      message: 'm',
      params: {},
      items: Array.from({ length: 200_000 }, () => ({
        name: 'test.ConflictError',
        message: 'c',
        params: {},
      })),
    };
    const started = Date.now();
    const revived = reviveError(wide) as MultipleError;
    assert.ok(Date.now() - started < 500);
    assert.equal(revived.items.length, 100);
    assert.equal(revived.params['droppedItems'], 199_900);
  });

  test('[common-t524] the services of an answer are capped', () => {
    const err = reviveError({
      name: 'test.ConflictError',
      message: 'm',
      params: {},
      time: 1,
      services: Array.from({ length: 10_000 }, (_v, i) => `s${String(i)}`),
    });
    assert.ok((errorServices.find(err)?.length ?? 0) <= 100);
  });
});

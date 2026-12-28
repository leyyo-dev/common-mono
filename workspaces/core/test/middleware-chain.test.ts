import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  defineCheck,
  defineEnricher,
  defineInterceptor,
  ForbiddenError,
  HandlerContext,
  middlewareChains,
  PipelineSettings,
  registry,
  Timeout,
  token,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const steps: string[] = [];
const TENANT = token<string>('middleware-chain-test.tenant');

const tenantDef = defineEnricher({
  fqn: 'middleware-chain-test.Tenant',
  contexts: ['http-client'],
});
tenantDef.setCallback((ctx) => {
  steps.push('tenant');
  ctx.set(TENANT, 'acme');
});

const allowDef = defineCheck<boolean>({
  fqn: 'middleware-chain-test.Allow',
  contexts: ['http-client'],
  failure: ForbiddenError,
});
const Allow = allowDef.factory((isAllowed: boolean) => allowDef.decorate(isAllowed));
allowDef.setCallback((_ctx, isAllowed) => {
  steps.push(`allow ${String(isAllowed)}`);
  return isAllowed;
});

const traceDef = defineInterceptor<string>({
  fqn: 'middleware-chain-test.Trace',
  contexts: ['http-client'],
  repeat: 'multiple',
});
const Trace = traceDef.factory((label: string) => traceDef.decorate(label));
traceDef.setCallback(async (_ctx, label, call) => {
  steps.push(`> ${label}`);
  try {
    return await call();
  } finally {
    steps.push(`< ${label}`);
  }
});

const httpOnlyDef = defineInterceptor({
  fqn: 'middleware-chain-test.HttpOnly',
  contexts: ['http'],
});
const HttpOnly = httpOnlyDef.factory(() => httpOnlyDef.decorate());
httpOnlyDef.setCallback((_ctx, _options, call) => call());

@Trace('class')
class OrderRemote {
  @Trace('method')
  @Allow(true)
  get(): Promise<string> {
    return Promise.resolve('');
  }

  @Allow(false)
  remove(): Promise<void> {
    return Promise.resolve();
  }
}

class PlainRemote {
  get(): Promise<void> {
    return Promise.resolve();
  }
}

class WrongRemote {
  @HttpOnly()
  get(): Promise<void> {
    return Promise.resolve();
  }
}

describe('the middleware of an outgoing call', () => {
  test("[common-t1945] runs the app, class and method middleware of the context around the call, in a handler's order", async () => {
    const settings = new PipelineSettings().use(tenantDef);
    const get = middlewareChains.compile(OrderRemote, 'get', 'http-client', settings);
    steps.length = 0;
    const answer = await get.run({ orderId: '7' }, (ctx) => {
      steps.push(`call ${String(ctx?.get(TENANT))} ${JSON.stringify(ctx?.input)}`);
      return Promise.resolve('sent');
    });
    assert.equal(answer, 'sent');
    testMatch.same(steps, [
      'tenant',
      'allow true',
      '> class',
      '> method',
      'call acme {"orderId":"7"}',
      '< method',
      '< class',
    ]);
    steps.length = 0;
    const remove = middlewareChains.compile(OrderRemote, 'remove', 'http-client', settings);
    let isCalled = false;
    const refused = await testTool.rejectionOf(
      remove.run(undefined, () => {
        isCalled = true;
        return Promise.resolve();
      }),
    );
    assert.ok(refused instanceof ForbiddenError);
    assert.equal(isCalled, false);
  });

  test('[common-t1946] a call without middleware runs at once without a context; one of another context is refused', async () => {
    const plain = middlewareChains.compile(
      PlainRemote,
      'get',
      'http-client',
      new PipelineSettings(),
    );
    assert.equal(plain.middleware.length, 0);
    assert.equal(await plain.run(1, (ctx) => Promise.resolve(ctx)), undefined);
    assert.equal(
      testTool.codeOf(() => middlewareChains.compile(WrongRemote, 'get', 'http-client')),
      'leyyo.core.middleware.wrong-context',
    );
  });
});

@Timeout(1)
class SlowRemote {
  @Timeout(1)
  get(): Promise<string> {
    return Promise.resolve('');
  }
}

describe('@Timeout on an outgoing call', () => {
  test('[common-t2290] the interceptor of @Timeout never runs around an outgoing call, on the application, the class or the method', async () => {
    const settings = new PipelineSettings().use(registry.get(Timeout), 1).use(tenantDef);
    const get = middlewareChains.compile(SlowRemote, 'get', 'http-client', settings);
    testMatch.same(
      get.middleware.map((m) => m.def.fqn),
      ['middleware-chain-test.Tenant'],
    );
    const answer = await get.run(undefined, async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return 'sent';
    });
    assert.equal(answer, 'sent');
  });
});

describe('enforcing a check', () => {
  test('[common-t2012] a check that answers at once is enforced without a promise; an async one through its promise', async () => {
    const atOnceDef = defineCheck<boolean>({
      fqn: 'middleware-chain-test.AtOnce',
      contexts: ['http'],
      failure: ForbiddenError,
    });
    atOnceDef.setCallback((_ctx, isAllowed) => isAllowed);
    const laterDef = defineCheck<boolean>({
      fqn: 'middleware-chain-test.Later',
      contexts: ['http'],
      failure: ForbiddenError,
    });
    laterDef.setCallback((_ctx, isAllowed) => Promise.resolve(isAllowed));
    const ctx = new HandlerContext({ context: 'http', host: OrderRemote, member: 'x', raw: 1 });
    assert.equal(atOnceDef.$leyyo.enforce(ctx, true), undefined);
    assert.ok(
      testTool.errorOf(() => atOnceDef.$leyyo.enforce(ctx, false)) instanceof ForbiddenError,
    );
    const passing = laterDef.$leyyo.enforce(ctx, true);
    assert.ok(passing instanceof Promise);
    await passing;
    await assert.rejects(Promise.resolve(laterDef.$leyyo.enforce(ctx, false)), ForbiddenError);
  });
});

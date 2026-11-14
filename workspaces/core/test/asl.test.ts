import { afterEach, describe, expect, it } from 'vitest';
import {
  appCall,
  asl,
  $leyyoAslFieldsWhere,
  callHandler,
  cliCall,
  messaging,
  BaseError,
  compileHandler,
  Container,
  defineAslRules,
  defineEndpoint,
  defineHost,
  Injectable,
  Lifecycle,
  OnBootstrap,
  PipelineSettings,
  Registry,
  token,
  type HandlerContext,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

const TENANT = token<string>('node-test.Tenant');
const COUNTER = token<Promise<number>>('node-test.Counter');

afterEach(() => {
  asl.$testReset();
});

describe('[20.1] contexts', () => {
  it('[20.1.1] runs work in a context and reads it anywhere below, also after awaits', async () => {
    expect(asl.isActive).toBe(false);
    expect(asl.find(TENANT)).toBeUndefined();
    const deep = async (): Promise<string | undefined> => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return asl.find(TENANT);
    };
    const result = await asl.run('http', async () => {
      asl.set(TENANT, 't1');
      expect(asl.kind).toBe('http');
      expect(asl.is('http')).toBe(true);
      return deep();
    });
    expect(result).toBe('t1');
    expect(asl.isActive).toBe(false);
  });

  it('[20.1.2] gives each context an id and forks the path of parents', () => {
    asl.run('http', () => {
      expect(asl.contextId).toBe(1);
      expect(asl.parentIds).toBeUndefined();
      expect(asl.contextPath).toEqual([1]);
      asl.set(TENANT, 't1');
      asl.fork('ws', () => {
        expect(asl.contextId).toBe(2);
        expect(asl.parentIds).toEqual([1]);
        asl.fork('event', () => {
          expect(asl.contextPath).toEqual([1, 2, 3]);
          expect(asl.find(TENANT)).toBe('t1');
          asl.set(TENANT, 'inner');
        });
        expect(asl.find(TENANT)).toBe('t1');
      });
    });
    asl.fork('cli', () => {
      expect(asl.parentIds).toBeUndefined();
    });
  });

  it('[20.1.3] makes correlation and context ids, and lets both be replaced', () => {
    asl.run('http', () => {
      expect(asl.correlationId).toMatch(/^[0-9a-f-]{36}$/);
      asl.setCorrelationId('from-header');
      asl.setContextId('thread-7');
      expect(asl.correlationId).toBe('from-header');
      asl.fork('event', () => {
        expect(asl.correlationId).toBe('from-header');
        expect(asl.parentIds).toEqual(['thread-7']);
      });
    });
    asl.setCorrelationIdGenerator(() => 'fixed');
    asl.setContextIdGenerator(() => 'ctx-1');
    asl.run('cron', () => {
      expect(asl.correlationId).toBe('fixed');
      expect(asl.contextId).toBe('ctx-1');
    });
    expect(asl.run('event', () => asl.correlationId, { correlationId: 'given' })).toBe('given');
  });

  it('[20.1.4] needs a context to write, binds callbacks, memoizes per context', async () => {
    expect(
      testTool.codeOf(() => {
        asl.set(TENANT, 'x');
      }),
    ).toBe('leyyo.core.asl.no-context');
    expect(testTool.codeOf(() => asl.get(TENANT))).toBe('leyyo.core.asl.no-context');
    const bound = asl.run('http', () => {
      asl.set(TENANT, 'bound');
      return asl.bind(() => asl.find(TENANT));
    });
    expect(bound()).toBe('bound');
    let calls = 0;
    const counted = (): Promise<number> => {
      calls += 1;
      return Promise.resolve(calls);
    };
    await asl.run('http', async () => {
      const [a, b] = await Promise.all([asl.memo(COUNTER, counted), asl.memo(COUNTER, counted)]);
      expect([a, b]).toEqual([1, 1]);
      expect(testTool.codeOf(() => asl.get(token('node-test.Missing')))).toBe(
        'leyyo.core.asl.missing-value',
      );
      expect(asl.snapshot()).toMatchObject({ kind: 'http', contextPath: [2] });
    });
    expect(calls).toBe(1);
    expect(asl.snapshot()).toEqual({});
  });

  it('[20.1.5] memo forgets a promise that rejected, so the next call computes again', async () => {
    const KEY = token<Promise<number>>('node-test.MemoRetry');
    let calls = 0;
    const flaky = (): Promise<number> => {
      calls += 1;
      return calls === 1 ? Promise.reject(new BaseError('down')) : Promise.resolve(calls);
    };
    await asl.run('http', async () => {
      await expect(asl.memo(KEY, flaky)).rejects.toThrow('down');
      expect(await asl.memo(KEY, flaky)).toBe(2);
      expect(await asl.memo(KEY, flaky)).toBe(2);
    });
  });
});

interface SalesCtx {
  tenantId: string;
  userId: string;
  quota: number;
  locale: string;
  topic: string;
}

const ctx = defineAslRules<SalesCtx>('node-test.Ctx', {
  tenantId: { type: 'text', setOnce: true },
  userId: { type: 'text', setOnce: true, pii: true },
  quota: 'integer',
  locale: { type: 'text', default: 'tr', propagate: true },
  topic: { type: 'text', kinds: ['event'] },
});

describe('[20.2] rule sets', () => {
  it('[20.2.1] reads typed fields with defaults and casts what is set', () => {
    asl.run('http', () => {
      expect(ctx.locale).toBe('tr');
      expect(ctx.tenantId).toBeUndefined();
      ctx.set('quota', '5' as unknown as number);
      expect(ctx.quota).toBe(5);
      expect(asl.find(ctx.tokens.quota)).toBe(5);
      expect(ctx.tokens.tenantId.fqn).toBe('node-test.Ctx.tenantId');
      expect(
        testTool.codeOf(() => {
          ctx.set('quota', 'many' as unknown as number);
        }),
      ).toBe('leyyo.core.asl.invalid-value');
    });
  });

  it('[20.2.2] keeps setOnce fields and kinds', () => {
    asl.run('http', () => {
      ctx.set('tenantId', 't1');
      expect(
        testTool.codeOf(() => {
          ctx.set('tenantId', 't2');
        }),
      ).toBe('leyyo.core.asl.set-once');
      asl.fork('ws', () => {
        expect(
          testTool.codeOf(() => {
            ctx.set('tenantId', 't3');
          }),
        ).toBe('leyyo.core.asl.set-once');
      });
      expect(
        testTool.codeOf(() => {
          ctx.set('topic', 'orders.created');
        }),
      ).toBe('leyyo.core.asl.wrong-kind');
    });
    asl.run('event', () => {
      ctx.set('topic', 'orders.created');
      expect(ctx.topic).toBe('orders.created');
    });
  });

  it('[20.2.3] lists pii and propagated fields', () => {
    expect($leyyoAslFieldsWhere('pii').map((f) => f.token.fqn)).toContain('node-test.Ctx.userId');
    expect($leyyoAslFieldsWhere('propagate').map((f) => f.token.fqn)).toContain(
      'node-test.Ctx.locale',
    );
  });
});

describe('[20.3] with handlers and the lifecycle', () => {
  const hostDef = defineHost({ fqn: 'node-test.Api', context: 'http' });
  const Api = hostDef.factory(() => hostDef.decorate());
  const postDef = defineEndpoint({ fqn: 'node-test.Post', context: 'http' });
  const Post = postDef.factory(() => postDef.decorate());

  @Injectable()
  class TenantService {
    current(): string | undefined {
      return asl.find(TENANT);
    }
  }

  @Api()
  class TenantApi {
    @Post() read(_input: unknown, handler: HandlerContext): unknown {
      handler.set(TENANT, 'from-handler');
      return { tenant: new TenantService().current(), kind: asl.kind };
    }
    @Post() fail(): never {
      throw new BaseError('Locked', { $status: 409 });
    }
  }

  function plan(member: string) {
    return compileHandler(TenantApi, member, {
      container: new Container({ classes: [TenantApi] }),
      pipeline: new PipelineSettings(),
    });
  }

  it('[20.3.1] runs every handler call in its own context', async () => {
    expect(await plan('read').invoke(undefined)).toMatchObject({
      ok: true,
      body: { tenant: 'from-handler', kind: 'http' },
    });
  });

  it('[20.3.2] puts the correlation id into error bodies', async () => {
    asl.setCorrelationIdGenerator(() => 'corr-1');
    expect(await plan('fail').invoke(undefined)).toMatchObject({
      status: 409,
      body: { correlation: 'corr-1' },
    });
  });

  it('[20.3.3] runs lifecycle hooks in an app context', async () => {
    const seen: (string | undefined)[] = [];
    @Injectable()
    class Warmup {
      @OnBootstrap() start(): void {
        seen.push(asl.kind);
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Warmup] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    expect(seen).toEqual(['app']);
  });

  it('[20.3.4] tests run handlers in a test context with given values', () => {
    const result = asl.$test({ values: [[TENANT, 'given']], correlationId: 't-1' }, () => {
      expect(asl.kind).toBe('test');
      expect(asl.correlationId).toBe('t-1');
      return new TenantService().current();
    });
    expect(result).toBe('given');
  });

  it('[20.3.5] joins the open context of its kind with joinScope', async () => {
    const joined = compileHandler(TenantApi, 'read', {
      container: new Container({ classes: [TenantApi] }),
      pipeline: new PipelineSettings(),
      joinScope: true,
    });
    const seen = await asl.run(
      'http',
      async () => {
        const outer = asl.contextId;
        const result = await joined.invoke(undefined);
        // The handler's value stays in the shared context.
        return { result, outer, inner: asl.contextId, tenant: asl.find(TENANT) };
      },
      { correlationId: 'op-1' },
    );
    expect(seen.result).toMatchObject({ ok: true, body: { tenant: 'from-handler', kind: 'http' } });
    expect(seen.inner).toBe(seen.outer);
    expect(seen.tenant).toBe('from-handler');
  });

  it('[20.3.6] opens its own context with joinScope when none of its kind is open', async () => {
    const joined = compileHandler(TenantApi, 'read', {
      container: new Container({ classes: [TenantApi] }),
      pipeline: new PipelineSettings(),
      joinScope: true,
    });
    const tenant = await asl.run('event', async () => {
      await joined.invoke(undefined);
      return asl.find(TENANT);
    });
    expect(tenant).toBeUndefined();
    expect(await joined.invoke(undefined)).toMatchObject({ ok: true, body: { kind: 'http' } });
  });
});

describe('[20.4] call fields', () => {
  it('[20.4.1] setAll checks every value first and writes none when one fails', () => {
    const shop = defineAslRules<{ shopId: string; count: number; locked: string }>(
      'node-test.Shop',
      { shopId: 'text', count: 'integer', locked: { type: 'text', setOnce: true } },
    );
    asl.run('http', () => {
      shop.setAll({ shopId: 's1', count: 2 });
      expect([shop.shopId, shop.count]).toEqual(['s1', 2]);
      expect(
        testTool.codeOf(() => {
          shop.setAll({ shopId: 's2', count: 'x' as never });
        }),
      ).toBe('leyyo.core.asl.invalid-value');
      expect(shop.shopId).toBe('s1');
      shop.set('locked', 'a');
      expect(
        testTool.codeOf(() => {
          shop.setAll({ shopId: 's3', locked: 'b' });
        }),
      ).toBe('leyyo.core.asl.set-once');
      expect(shop.shopId).toBe('s1');
    });
    expect(
      testTool.codeOf(() => {
        shop.setAll({ shopId: 's4' });
      }),
    ).toBe('leyyo.core.asl.no-context');
  });

  it('[20.4.2] a handler call writes its name; the lifecycle writes its stage', async () => {
    const hostDef = defineHost({ fqn: 'node-test.NameApi', context: 'http' });
    const postDef = defineEndpoint({ fqn: 'node-test.NamePost', context: 'http' });
    @hostDef.decorate()
    class NameApi {
      @postDef.decorate() read(): unknown {
        return { name: callHandler.name };
      }
    }
    const plan = compileHandler(NameApi, 'read', {
      container: new Container({ classes: [NameApi] }),
      pipeline: new PipelineSettings(),
    });
    expect(await plan.invoke(undefined)).toMatchObject({ body: { name: 'NameApi.read' } });
    const stages: (string | undefined)[] = [];
    @Injectable()
    class Watcher {
      @OnBootstrap() start(): void {
        stages.push(appCall.stage);
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Watcher] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    expect(stages).toEqual(['bootstrap']);
  });

  it('[20.4.3] messaging and cli fields belong to their kinds and are never propagated', () => {
    asl.run('event', () => {
      messaging.setAll({ system: 'kafka', destination: 'orders.order-created', attempt: 1 });
      expect(messaging.destination).toBe('orders.order-created');
    });
    asl.run('cli', () => {
      cliCall.setAll({ command: 'db migrate', options: ['dry-run'], isInteractive: false });
      expect(cliCall.options).toEqual(['dry-run']);
    });
    asl.run('http', () => {
      expect(
        testTool.codeOf(() => {
          messaging.set('destination', 'x');
        }),
      ).toBe('leyyo.core.asl.wrong-kind');
      expect(
        testTool.codeOf(() => {
          cliCall.set('command', 'x');
        }),
      ).toBe('leyyo.core.asl.wrong-kind');
    });
    const propagated = $leyyoAslFieldsWhere('propagate').map((f) => f.token.fqn);
    expect(
      propagated.filter((fqn) => /^leyyo\.core\.(CallHandler|Messaging|Cli|App)\./.test(fqn)),
    ).toEqual([]);
  });

  it('[20.4.4] setLocal keeps a value in the handler context, out of the call scope', async () => {
    const REQUEST = token<{ readonly path: string }>('node-test.Request');
    const hostDef = defineHost({ fqn: 'node-test.LocalApi', context: 'http' });
    const postDef = defineEndpoint({ fqn: 'node-test.LocalPost', context: 'http' });
    @hostDef.decorate()
    class LocalApi {
      @postDef.decorate() read(_input: unknown, handler: HandlerContext): unknown {
        return { path: handler.get(REQUEST).path, inScope: asl.find(REQUEST) };
      }
    }
    const plan = compileHandler(LocalApi, 'read', {
      container: new Container({ classes: [LocalApi] }),
      pipeline: new PipelineSettings(),
    });
    const result = await plan.invoke(undefined, (ctx) => {
      ctx.setLocal(REQUEST, { path: '/orders' });
    });
    expect(result).toMatchObject({ body: { path: '/orders' } });
    expect((result as { body: { inScope?: unknown } }).body.inScope).toBeUndefined();
  });
});

describe('[20.5] call outcome', () => {
  it('[20.5.1] a handler call writes its outcome when it ends, inside its context', async () => {
    const hostDef = defineHost({ fqn: 'node-test.OutcomeApi', context: 'http' });
    const postDef = defineEndpoint({ fqn: 'node-test.OutcomePost', context: 'http' });
    @hostDef.decorate()
    class OutcomeApi {
      @postDef.decorate() good(): unknown {
        return {};
      }
      @postDef.decorate() bad(): never {
        throw new BaseError('Locked', { $status: 409 });
      }
    }
    const container = new Container({ classes: [OutcomeApi] });
    const seen: unknown[] = [];
    for (const member of ['good', 'bad']) {
      const joined = compileHandler(OutcomeApi, member, {
        container,
        pipeline: new PipelineSettings(),
        joinScope: true,
      });
      await asl.run('http', async () => {
        await joined.invoke(undefined);
        seen.push([callHandler.isOk, callHandler.errorType, callHandler.errorStatus]);
      });
    }
    expect(seen).toEqual([
      [true, undefined, undefined],
      [false, 'BaseError', 409],
    ]);
  });
});

describe('[20.6] render', () => {
  it('[20.6.1] fields marked render are listed for templates; never with pii', () => {
    const shop = defineAslRules<{ tenantName: string; email: string }>('test.render.Ctx', {
      tenantName: { type: 'text', render: true },
      email: { type: 'text', pii: true },
    });
    expect(shop.fields).toHaveLength(2);
    expect(
      $leyyoAslFieldsWhere('render')
        .filter((f) => f.token.fqn.startsWith('test.render.'))
        .map((f) => f.token.fqn),
    ).toEqual(['test.render.Ctx.tenantName']);
    expect(
      testTool.codeOf(() =>
        defineAslRules<{ email: string }>('test.render.Bad', {
          email: { type: 'text', pii: true, render: true },
        }),
      ),
    ).toBe('leyyo.core.asl.render-pii');
  });
});

describe('[20.7] personal data', () => {
  it('[20.7.1] a pii field is never propagated nor a span attribute', () => {
    expect(
      testTool.codeOf(() =>
        defineAslRules<{ email: string }>('test.pii.Propagated', {
          email: { type: 'text', pii: true, propagate: true },
        }),
      ),
    ).toBe('leyyo.core.asl.propagate-pii');
    expect(
      testTool.codeOf(() =>
        defineAslRules<{ email: string }>('test.pii.Attribute', {
          email: { type: 'text', pii: true, attribute: 'user.email' },
        }),
      ),
    ).toBe('leyyo.core.asl.attribute-pii');
  });
});

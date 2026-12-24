import { afterEach, describe, onTestFinished, test } from 'vitest';
import { AsyncLocalStorage } from 'node:async_hooks';
import { strict as assert } from 'node:assert';
import {
  DeveloperError,
  appCall,
  asl,
  AUTH_TOKEN,
  BUILTIN_CONTEXTS,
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
  RawInput,
  RawOutput,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const TENANT = token<string>('node-test.Tenant');
const COUNTER = token<Promise<number>>('node-test.Counter');

afterEach(() => {
  asl.$testReset();
});

describe('contexts', () => {
  test('[common-t233] runs work in a context and reads it anywhere below, also after awaits', async () => {
    assert.equal(asl.isActive, false);
    assert.equal(asl.find(TENANT), undefined);
    const deep = async (): Promise<string | undefined> => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return asl.find(TENANT);
    };
    const result = await asl.run('http', async () => {
      asl.set(TENANT, 't1');
      assert.equal(asl.kind, 'http');
      assert.equal(asl.is('http'), true);
      return deep();
    });
    assert.equal(result, 't1');
    assert.equal(asl.isActive, false);
  });

  test('[common-t2118] keeps any number of values: in their order, one set again in its place, a fork with a copy of its own', () => {
    const keys = Array.from({ length: 40 }, (_, index) =>
      token<number>(`node-test.Many${String(index)}`),
    );
    const names = keys.map((k) => k.fqn);
    // Around the 16 values up to which they are kept in lists.
    for (const count of [1, 15, 16, 17, 18, 40]) {
      asl.run('http', () => {
        const used = keys.slice(0, count);
        const [first] = used;
        assert.ok(first !== undefined);
        used.forEach((key, index) => {
          assert.equal(asl.has(key), false);
          asl.set(key, index);
          asl.set(first, 100 + index);
        });
        const expected = used.map((_, index) => (index === 0 ? 99 + count : index));
        const read = (): (number | undefined)[] => used.map((k) => asl.find(k));
        testMatch.same(read(), expected);
        const values = asl.snapshot()['values'] as Record<string, unknown>;
        testMatch.same(Object.keys(values), names.slice(0, count));
        asl.fork('event', () => {
          testMatch.same(read(), expected);
          asl.set(first, -1);
          asl.set(TENANT, 't1');
          assert.equal(asl.find(first), -1);
        });
        testMatch.same(read(), expected);
        assert.equal(asl.has(TENANT), false);
      });
    }
  });

  test('[common-t2119] a value set to undefined is set, also beside many others', () => {
    for (const count of [0, 20]) {
      const values = Array.from(
        { length: count },
        (_, index) => [token<number>(`node-test.Other${String(index)}`), index] as const,
      );
      asl.$test({ values }, () => {
        assert.equal(asl.has(TENANT), false);
        asl.set(TENANT, undefined as unknown as string);
        assert.equal(asl.has(TENANT), true);
        assert.equal(asl.get(TENANT), undefined);
      });
    }
  });

  test('[common-t234] gives each context an id and forks the path of parents', () => {
    asl.run('http', () => {
      assert.equal(asl.contextId, 1);
      assert.equal(asl.parentIds, undefined);
      testMatch.same(asl.contextPath, [1]);
      asl.set(TENANT, 't1');
      asl.fork('ws', () => {
        assert.equal(asl.contextId, 2);
        testMatch.same(asl.parentIds, [1]);
        asl.fork('event', () => {
          testMatch.same(asl.contextPath, [1, 2, 3]);
          assert.equal(asl.find(TENANT), 't1');
          asl.set(TENANT, 'inner');
        });
        assert.equal(asl.find(TENANT), 't1');
      });
    });
    asl.fork('cli', () => {
      assert.equal(asl.parentIds, undefined);
    });
  });

  test("[common-t1922] a fork starts with the values the caller suggested and the frozen keys, and never changes the parent's", () => {
    const region = token<string>('unit-test.asl.Region');
    asl.run('http', () => {
      asl.$leyyo.suggest(TENANT, 'from-caller');
      asl.set(region, 'eu');
      asl.$leyyo.freeze(region);
      asl.fork('event', () => {
        assert.equal(asl.find(TENANT), 'from-caller');
        assert.equal(asl.$leyyo.isFrozen(region), true);
        asl.$leyyo.suggest(TENANT, 'inner');
        asl.set(TENANT, 'local');
        asl.$leyyo.freeze(TENANT);
        assert.equal(asl.$leyyo.isFrozen(TENANT), true);
        asl.fork('event', () => {
          assert.equal(asl.$leyyo.isFrozen(TENANT), true);
        });
      });
      assert.equal(asl.find(TENANT), 'from-caller');
      assert.equal(asl.$leyyo.isFrozen(TENANT), false);
      testMatch.like(asl.snapshot(), { values: { [TENANT.fqn]: 'from-caller' } });
    });
  });

  test('[common-t235] makes correlation and context ids, and lets both be replaced', () => {
    asl.run('http', () => {
      assert.match(asl.correlationId ?? '', /^[0-9a-f-]{36}$/);
      asl.setCorrelationId('from-header');
      asl.setContextId('thread-7');
      assert.equal(asl.correlationId, 'from-header');
      asl.fork('event', () => {
        assert.equal(asl.correlationId, 'from-header');
        testMatch.same(asl.parentIds, ['thread-7']);
      });
    });
    asl.setCorrelationIdGenerator(() => 'fixed');
    asl.setContextIdGenerator(() => 'ctx-1');
    asl.run('cron', () => {
      assert.equal(asl.correlationId, 'fixed');
      assert.equal(asl.contextId, 'ctx-1');
    });
    assert.equal(
      asl.run('event', () => asl.correlationId, { correlationId: 'given' }),
      'given',
    );
  });

  test('[common-t1923] capture keeps the context of a library that carries it, and only while it does', () => {
    const own = new AsyncLocalStorage<string>();
    const remove = asl.carry({
      capture: () => own.getStore(),
      run: (value, work) => (value === undefined ? own.exit(work) : own.run(value, work)),
    });
    onTestFinished(remove);
    const taken = own.run('span-1', () => asl.run('http', () => asl.capture()));
    assert.equal(
      own.run('span-2', () => taken(() => own.getStore())),
      'span-1',
    );
    const outside = own.run('span-3', () => asl.capture());
    assert.deepEqual(
      asl.run('http', () => outside(() => [own.getStore(), asl.isActive])),
      ['span-3', false],
    );
    remove();
    const plain = own.run('span-4', () => asl.run('http', () => asl.capture()));
    assert.equal(
      own.run('span-5', () => plain(() => own.getStore())),
      'span-5',
    );
  });

  test('[common-t1796] capture runs work in the context it was taken in, later and elsewhere', async () => {
    const inCall = asl.run('http', () => {
      asl.set(TENANT, 'captured');
      return asl.capture();
    });
    assert.equal(
      inCall(() => asl.find(TENANT)),
      'captured',
    );
    await asl.run('http', async () => {
      asl.set(TENANT, 'other');
      await Promise.resolve();
      assert.equal(
        inCall(() => asl.find(TENANT)),
        'captured',
      );
      assert.equal(asl.find(TENANT), 'other');
    });
    assert.equal(
      testTool.codeOf(() => {
        inCall(() => {
          throw new DeveloperError('test.thrown', 'thrown');
        });
      }),
      'test.thrown',
    );
  });

  test('[common-t2011] outside a context a read or a write still names its key; a run without values runs its work as it is', () => {
    for (const run of [
      () => {
        asl.set(TENANT, 'x');
      },
      () => asl.get(TENANT),
      () => asl.memo(TENANT, () => 'x'),
    ]) {
      const error = testTool.errorOf(run);
      assert.ok(error instanceof DeveloperError);
      assert.equal(error.params['$code'], 'leyyo.core.asl.no-context');
      assert.ok(error.message.includes(` ${TENANT.fqn} needs an active context`), error.message);
    }
    const answer = asl.run('http', () => {
      asl.set(TENANT, 'inside');
      return `${String(asl.kind)}:${String(asl.find(TENANT))}`;
    });
    assert.equal(answer, 'http:inside');
    assert.equal(asl.find(TENANT), undefined);
  });

  test('[common-t236] needs a context to write, binds callbacks, memoizes per context', async () => {
    assert.equal(
      testTool.codeOf(() => {
        asl.set(TENANT, 'x');
      }),
      'leyyo.core.asl.no-context',
    );
    assert.equal(
      testTool.codeOf(() => asl.get(TENANT)),
      'leyyo.core.asl.no-context',
    );
    const bound = asl.run('http', () => {
      asl.set(TENANT, 'bound');
      return asl.bind(() => asl.find(TENANT));
    });
    assert.equal(bound(), 'bound');
    let calls = 0;
    const counted = (): Promise<number> => {
      calls += 1;
      return Promise.resolve(calls);
    };
    await asl.run('http', async () => {
      const [a, b] = await Promise.all([asl.memo(COUNTER, counted), asl.memo(COUNTER, counted)]);
      testMatch.same([a, b], [1, 1]);
      assert.equal(
        testTool.codeOf(() => asl.get(token('node-test.Missing'))),
        'leyyo.core.asl.missing-value',
      );
      testMatch.like(asl.snapshot(), { kind: 'http', contextPath: [2] });
    });
    assert.equal(calls, 1);
    testMatch.same(asl.snapshot(), {});
  });

  test('[common-t237] memo forgets a promise that rejected, so the next call computes again', async () => {
    const KEY = token<Promise<number>>('node-test.MemoRetry');
    let calls = 0;
    const flaky = (): Promise<number> => {
      calls += 1;
      return calls === 1 ? Promise.reject(new BaseError('down')) : Promise.resolve(calls);
    };
    await asl.run('http', async () => {
      await assert.rejects(asl.memo(KEY, flaky), { message: /down/ });
      assert.equal(await asl.memo(KEY, flaky), 2);
      assert.equal(await asl.memo(KEY, flaky), 2);
    });
  });

  test('[common-t238] a value loaded the first time a call asks is shared within it (site card memo-per-call)', async () => {
    interface Permissions {
      readonly userId: string | undefined;
      readonly actions: readonly string[];
    }
    const loads: (string | undefined)[] = [];
    const permissionStore = {
      load: (userId: string | undefined): Promise<Permissions> => {
        loads.push(userId);
        return Promise.resolve({ userId, actions: ['orders.read'] });
      },
    };
    const caller = defineAslRules<{ userId: string }>('velo.orders.Viewer', {
      userId: { type: 'leyyo.core.PlainText', setOnce: true },
    });

    // leyyo-sample-start: common#12
    const PERMISSIONS = token<Promise<Permissions>>('velo.orders.Permissions');
    const permissions = () => asl.memo(PERMISSIONS, () => permissionStore.load(caller.userId));
    // leyyo-sample-end

    for (const userId of ['u-1', 'u-2']) {
      await asl.run('http', async () => {
        caller.set('userId', userId);
        const [inService, inRepo] = await Promise.all([permissions(), permissions()]);
        assert.equal(inService, inRepo);
        assert.equal((await permissions()).userId, userId);
      });
    }
    testMatch.same(loads, ['u-1', 'u-2']);
  });

  test('[common-t239] a snapshot leaves out internal values and masks the credential of the caller', () => {
    const SECRET = token<string>('node-test.SnapshotSecret', { snapshot: 'mask' });
    const INTERNAL = token<object>('node-test.SnapshotInternal', { snapshot: 'omit' });
    const PLAIN = token<string>('node-test.SnapshotPlain');
    asl.run('http', () => {
      asl.set(SECRET, 'eyJhbGciOi');
      asl.set(INTERNAL, { _items: [] });
      asl.set(PLAIN, 'defne');
      asl.set(AUTH_TOKEN, 'raw-jwt');
      testMatch.same((asl.snapshot() as { values: unknown }).values, {
        'node-test.SnapshotSecret': '***',
        'node-test.SnapshotPlain': 'defne',
        'leyyo.core.AuthToken': '***',
      });
    });
    assert.equal(PLAIN.snapshot, 'show');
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
  tenantId: { type: 'leyyo.core.PlainText', setOnce: true },
  userId: { type: 'leyyo.core.PlainText', setOnce: true, pii: true },
  quota: 'leyyo.core.Integer',
  locale: { type: 'leyyo.core.PlainText', default: 'tr', propagate: true, maxLength: 64 },
  topic: { type: 'leyyo.core.PlainText', kinds: ['event'] },
});

describe('rule sets', () => {
  test('[common-t240] reads typed fields with defaults and casts what is set', () => {
    asl.run('http', () => {
      assert.equal(ctx.locale, 'tr');
      assert.equal(ctx.tenantId, undefined);
      ctx.set('quota', '5' as unknown as number);
      assert.equal(ctx.quota, 5);
      assert.equal(asl.find(ctx.tokens.quota), 5);
      assert.equal(ctx.tokens.tenantId.fqn, 'node-test.Ctx.tenantId');
      assert.equal(
        testTool.codeOf(() => {
          ctx.set('quota', 'many' as unknown as number);
        }),
        'leyyo.core.asl.invalid-value',
      );
    });
  });

  test('[common-t1895] a value written again in another call is cast alike; a wrong one after a right one still fails', () => {
    for (const given of ['5', 5, '5', '7']) {
      asl.run('http', () => {
        ctx.set('quota', given as unknown as number);
        assert.equal(ctx.quota, Number(given));
      });
    }
    asl.run('http', () => {
      ctx.set('quota', 7);
      assert.equal(
        testTool.codeOf(() => {
          ctx.set('quota', 'many' as unknown as number);
        }),
        'leyyo.core.asl.invalid-value',
      );
      assert.equal(ctx.quota, 7);
    });
  });

  test('[common-t241] keeps setOnce fields and kinds', () => {
    asl.run('http', () => {
      ctx.set('tenantId', 't1');
      assert.equal(
        testTool.codeOf(() => {
          ctx.set('tenantId', 't2');
        }),
        'leyyo.core.asl.set-once',
      );
      asl.fork('ws', () => {
        assert.equal(
          testTool.codeOf(() => {
            ctx.set('tenantId', 't3');
          }),
          'leyyo.core.asl.set-once',
        );
      });
      assert.equal(
        testTool.codeOf(() => {
          ctx.set('topic', 'orders.created');
        }),
        'leyyo.core.asl.wrong-kind',
      );
    });
    asl.run('event', () => {
      ctx.set('topic', 'orders.created');
      assert.equal(ctx.topic, 'orders.created');
    });
  });

  test('[common-t242] lists pii and propagated fields', () => {
    assert.ok(
      $leyyoAslFieldsWhere('pii')
        .map((f) => f.token.fqn)
        .includes('node-test.Ctx.userId'),
    );
    assert.ok(
      $leyyoAslFieldsWhere('propagate')
        .map((f) => f.token.fqn)
        .includes('node-test.Ctx.locale'),
    );
  });

  test('[common-t243] every call runs in its own context; a field set in one is not seen in another (site card context-every-call)', () => {
    interface CallerFields {
      branchId: string;
    }
    const rules = asl.run('http', () => {
      // leyyo-sample-start: common#4
      const caller = defineAslRules<CallerFields>('velo.orders.Caller', {
        branchId: { type: 'leyyo.core.PlainText', setOnce: true },
      });

      // in the authentication, on any transport
      caller.set('branchId', 'velo-istanbul');
      // leyyo-sample-end

      assert.equal(caller.branchId, 'velo-istanbul');
      return caller;
    });
    /** What a repository reads, wherever the call came from. */
    const find = (): string | undefined => rules.branchId;
    const seen: (string | undefined)[] = [];
    for (const kind of ['http', 'grpc', 'event', 'cron', 'cli']) {
      asl.run(kind, () => {
        seen.push(find());
        rules.set('branchId', `velo-${kind}`);
        seen.push(find());
      });
    }
    testMatch.same(seen, [
      undefined,
      'velo-http',
      undefined,
      'velo-grpc',
      undefined,
      'velo-event',
      undefined,
      'velo-cron',
      undefined,
      'velo-cli',
    ]);
  });
});

describe('with handlers and the lifecycle', () => {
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
    @Post()
    @RawInput()
    @RawOutput()
    read(_input: unknown, handler: HandlerContext): unknown {
      handler.set(TENANT, 'from-handler');
      return { tenant: new TenantService().current(), kind: asl.kind };
    }
    @Post()
    fail(): never {
      throw new BaseError('Locked', { $status: 409 });
    }
  }

  function plan(member: string) {
    return compileHandler(TenantApi, member, {
      container: new Container({ classes: [TenantApi] }),
      pipeline: new PipelineSettings(),
    });
  }

  test('[common-t244] runs every handler call in its own context', async () => {
    testMatch.like(await plan('read').invoke(undefined), {
      ok: true,
      body: { tenant: 'from-handler', kind: 'http' },
    });
  });

  test('[common-t245] puts the correlation id into error bodies', async () => {
    asl.setCorrelationIdGenerator(() => 'corr-1');
    testMatch.like(await plan('fail').invoke(undefined), {
      status: 409,
      body: { correlation: 'corr-1' },
    });
  });

  test('[common-t246] runs lifecycle hooks in an app context', async () => {
    const seen: (string | undefined)[] = [];
    @Injectable()
    class Warmup {
      @OnBootstrap()
      start(): void {
        seen.push(asl.kind);
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Warmup] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    testMatch.same(seen, ['app']);
  });

  test('[common-t247] tests run handlers in a test context with given values', () => {
    const result = asl.$test({ values: [[TENANT, 'given']], correlationId: 't-1' }, () => {
      assert.equal(asl.kind, 'test');
      assert.equal(asl.correlationId, 't-1');
      return new TenantService().current();
    });
    assert.equal(result, 'given');
  });

  test('[common-t248] joins the open context of its kind with joinScope', async () => {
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
    testMatch.like(seen.result, { ok: true, body: { tenant: 'from-handler', kind: 'http' } });
    assert.equal(seen.inner, seen.outer);
    assert.equal(seen.tenant, 'from-handler');
  });

  test('[common-t249] opens its own context with joinScope when none of its kind is open', async () => {
    const joined = compileHandler(TenantApi, 'read', {
      container: new Container({ classes: [TenantApi] }),
      pipeline: new PipelineSettings(),
      joinScope: true,
    });
    const tenant = await asl.run('event', async () => {
      await joined.invoke(undefined);
      return asl.find(TENANT);
    });
    assert.equal(tenant, undefined);
    testMatch.like(await joined.invoke(undefined), { ok: true, body: { kind: 'http' } });
  });
});

describe('call fields', () => {
  test('[common-t250] setAll checks every value first and writes none when one fails', () => {
    const shop = defineAslRules<{ shopId: string; count: number; locked: string }>(
      'node-test.Shop',
      {
        shopId: 'leyyo.core.PlainText',
        count: 'leyyo.core.Integer',
        locked: { type: 'leyyo.core.PlainText', setOnce: true },
      },
    );
    asl.run('http', () => {
      shop.setAll({ shopId: 's1', count: 2 });
      testMatch.same([shop.shopId, shop.count], ['s1', 2]);
      assert.equal(
        testTool.codeOf(() => {
          shop.setAll({ shopId: 's2', count: 'x' as never });
        }),
        'leyyo.core.asl.invalid-value',
      );
      assert.equal(shop.shopId, 's1');
      shop.set('locked', 'a');
      assert.equal(
        testTool.codeOf(() => {
          shop.setAll({ shopId: 's3', locked: 'b' });
        }),
        'leyyo.core.asl.set-once',
      );
      assert.equal(shop.shopId, 's1');
    });
    assert.equal(
      testTool.codeOf(() => {
        shop.setAll({ shopId: 's4' });
      }),
      'leyyo.core.asl.no-context',
    );
  });

  test('[common-t251] a handler call writes its name; the lifecycle writes its stage', async () => {
    const hostDef = defineHost({ fqn: 'node-test.NameApi', context: 'http' });
    const postDef = defineEndpoint({ fqn: 'node-test.NamePost', context: 'http' });
    @hostDef.decorate()
    class NameApi {
      @postDef.decorate()
      @RawOutput()
      read(): unknown {
        return { name: callHandler.name };
      }
    }
    const plan = compileHandler(NameApi, 'read', {
      container: new Container({ classes: [NameApi] }),
      pipeline: new PipelineSettings(),
    });
    testMatch.like(await plan.invoke(undefined), { body: { name: 'NameApi.read' } });
    const stages: (string | undefined)[] = [];
    @Injectable()
    class Watcher {
      @OnBootstrap()
      start(): void {
        stages.push(appCall.stage, callHandler.source);
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Watcher] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    testMatch.same(stages, ['bootstrap', 'bootstrap']);
  });

  test('[common-t252] messaging and cli fields belong to their kinds and are never propagated', () => {
    asl.run('event', () => {
      messaging.setAll({ system: 'kafka', destination: 'orders.order-created', attempt: 1 });
      assert.equal(messaging.destination, 'orders.order-created');
    });
    asl.run('cli', () => {
      cliCall.setAll({ command: 'db migrate', options: ['dry-run'], isInteractive: false });
      testMatch.same(cliCall.options, ['dry-run']);
    });
    asl.run('http', () => {
      assert.equal(
        testTool.codeOf(() => {
          messaging.set('destination', 'x');
        }),
        'leyyo.core.asl.wrong-kind',
      );
      assert.equal(
        testTool.codeOf(() => {
          cliCall.set('command', 'x');
        }),
        'leyyo.core.asl.wrong-kind',
      );
    });
    const propagated = $leyyoAslFieldsWhere('propagate').map((f) => f.token.fqn);
    testMatch.same(
      propagated.filter((fqn) => /^leyyo\.core\.(CallHandler|Messaging|Cli|App)\./.test(fqn)),
      [],
    );
  });

  test('[common-t253] setLocal keeps a value in the handler context, out of the call scope', async () => {
    const REQUEST = token<{ readonly path: string }>('node-test.Request');
    const hostDef = defineHost({ fqn: 'node-test.LocalApi', context: 'http' });
    const postDef = defineEndpoint({ fqn: 'node-test.LocalPost', context: 'http' });
    @hostDef.decorate()
    class LocalApi {
      @postDef.decorate()
      @RawInput()
      @RawOutput()
      read(_input: unknown, handler: HandlerContext): unknown {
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
    testMatch.like(result, { body: { path: '/orders' } });
    assert.equal((result as { body: { inScope?: unknown } }).body.inScope, undefined);
  });
});

describe('call outcome', () => {
  test('[common-t254] a handler call writes its outcome when it ends, inside its context', async () => {
    const hostDef = defineHost({ fqn: 'node-test.OutcomeApi', context: 'http' });
    const postDef = defineEndpoint({ fqn: 'node-test.OutcomePost', context: 'http' });
    @hostDef.decorate()
    class OutcomeApi {
      @postDef.decorate()
      @RawOutput()
      good(): unknown {
        return {};
      }
      @postDef.decorate()
      bad(): never {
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
    testMatch.same(seen, [
      [true, undefined, undefined],
      [false, 'leyyo.core.BaseError', 409],
    ]);
  });
});

describe('render', () => {
  test('[common-t255] fields marked render are listed for templates; never with pii', () => {
    const shop = defineAslRules<{ tenantName: string; email: string }>('test.render.Ctx', {
      tenantName: { type: 'leyyo.core.PlainText', render: true },
      email: { type: 'leyyo.core.PlainText', pii: true },
    });
    assert.equal(shop.fields.length, 2);
    testMatch.same(
      $leyyoAslFieldsWhere('render')
        .filter((f) => f.token.fqn.startsWith('test.render.'))
        .map((f) => f.token.fqn),
      ['test.render.Ctx.tenantName'],
    );
    assert.equal(
      testTool.codeOf(() =>
        defineAslRules<{ email: string }>('test.render.Bad', {
          email: { type: 'leyyo.core.PlainText', pii: true, render: true },
        }),
      ),
      'leyyo.core.asl.render-pii',
    );
  });
});

describe('personal data', () => {
  test('[common-t256] a pii field is never propagated nor a span attribute', () => {
    assert.equal(
      testTool.codeOf(() =>
        defineAslRules<{ email: string }>('test.pii.Propagated', {
          email: { type: 'leyyo.core.PlainText', pii: true, propagate: true },
        }),
      ),
      'leyyo.core.asl.propagate-pii',
    );
    assert.equal(
      testTool.codeOf(() =>
        defineAslRules<{ email: string }>('test.pii.Attribute', {
          email: { type: 'leyyo.core.PlainText', pii: true, attribute: 'user.email' },
        }),
      ),
      'leyyo.core.asl.attribute-pii',
    );
  });
});

describe('secrets', () => {
  test('[common-t1851] a secret field is masked like pii and never leaves by propagate, render or attribute', () => {
    for (const [extra, flags] of [
      [{ propagate: true, maxLength: 8 }, ['propagate']],
      [{ render: true }, ['render']],
      [{ attribute: 'app.key', render: true }, ['render', 'attribute']],
    ] as const) {
      const define = (): unknown =>
        defineAslRules<{ apiKey: string }>(`test.secret.Leaves${String(flags.length)}${flags[0]}`, {
          apiKey: { type: 'leyyo.core.PlainText', secret: true, ...extra },
        });
      assert.equal(testTool.codeOf(define), 'leyyo.core.asl.secret-leaves');
      const e = testTool.errorOf(define);
      assert.ok(e instanceof DeveloperError);
      testMatch.same(e.params['flags'], flags);
    }
    const ctx = defineAslRules<{ apiKey: string }>('test.secret.Kept', {
      apiKey: { type: 'leyyo.core.PlainText', secret: true },
    });
    assert.equal(asl.isSecret(ctx.tokens.apiKey), true);
    assert.equal(asl.isPii(ctx.tokens.apiKey), true);
    testMatch.same(
      $leyyoAslFieldsWhere('secret').map((f) => f.token.fqn),
      ['test.secret.Kept.apiKey'],
    );
  });
});

describe('mqtt calls', () => {
  test('[common-t257] mqtt is a context of its own that carries the message fields', () => {
    assert.ok(BUILTIN_CONTEXTS.includes('mqtt'));
    asl.run('mqtt', () => {
      messaging.setAll({ system: 'mqtt', destination: 'devices/42/state', attempt: 1 });
      assert.equal(messaging.destination, 'devices/42/state');
    });
  });
});

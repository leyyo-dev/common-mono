import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import { CallInstances } from '../src/di/call-instances.ts';
import {
  asl,
  BaseError,
  callRunner,
  compileHandler,
  Container,
  DeveloperError,
  defineEndpoint,
  defineHost,
  inject,
  Inject,
  Injectable,
  type CallScoped,
  RawOutput,
  token,
} from '@leyyo/core';

const hostDef = defineHost({ fqn: 'call-scope-test.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const runDef = defineEndpoint<string>({ fqn: 'call-scope-test.Run', context: 'http' });
const Run = runDef.factory((path: string) => runDef.decorate(path));

/** What every call-scoped instance did, in order, across a test. */
const events: string[] = [];
let created = 0;

@Injectable({ scope: 'call' })
class UnitOfWork implements CallScoped {
  readonly id = ++created;
  failsOnComplete = false;

  use(): number {
    events.push(`use ${String(this.id)}`);
    return this.id;
  }

  complete(): void {
    if (this.failsOnComplete) {
      throw new Error('commit failed');
    }
    events.push(`complete ${String(this.id)}`);
  }

  fail(error: BaseError): void {
    events.push(`fail ${String(this.id)} ${error.message}`);
  }

  async release(): Promise<void> {
    await Promise.resolve();
    events.push(`release ${String(this.id)}`);
  }
}

@Injectable()
class OrderService {
  // A singleton: every read answers the instance of the current call.
  @Inject(UnitOfWork)
  accessor work!: UnitOfWork;
}

@Host()
class OrderHost {
  @Inject(OrderService)
  accessor service!: OrderService;

  @Run('/twice')
  @RawOutput()
  twice(): number[] {
    return [this.service.work.use(), this.service.work.use()];
  }

  @Run('/broken')
  broken(): never {
    this.service.work.use();
    throw new Error('handler broke');
  }

  @Run('/untouched')
  @RawOutput()
  untouched(): string {
    return 'none';
  }

  @Run('/commit-fails')
  @RawOutput()
  commitFails(): number {
    this.service.work.failsOnComplete = true;
    return this.service.work.use();
  }

  @Run('/stream')
  @RawOutput()
  async *stream(): AsyncIterable<number> {
    await Promise.resolve();
    yield this.service.work.use();
    yield this.service.work.use();
  }
}

const scope = (): Container => new Container({ classes: [OrderHost, OrderService, UnitOfWork] });

afterEach(() => {
  events.length = 0;
});

describe('the call scope', () => {
  test('[common-t278] one instance per call, shared inside it; complete then release after a success', async () => {
    const plan = compileHandler(OrderHost, 'twice', { container: scope() });
    const first = await plan.invoke(undefined);
    const second = await plan.invoke(undefined);
    testMatch.like(first, { ok: true });
    const [a, b] = (first.ok ? first.body : []) as number[];
    assert.equal(a, b);
    assert.notEqual(second.ok && (second.body as number[])[0], a);
    testMatch.same(events.slice(0, 4), [
      `use ${String(a)}`,
      `use ${String(a)}`,
      `complete ${String(a)}`,
      `release ${String(a)}`,
    ]);
  });

  test('[common-t279] a failed call runs fail with its error, then release', async () => {
    const result = await compileHandler(OrderHost, 'broken', { container: scope() }).invoke(
      undefined,
    );
    assert.equal(result.ok, false);
    testMatch.same(events, [
      testMatch.text(/^use \d+$/),
      testMatch.text(/^fail \d+ /),
      testMatch.text(/^release \d+$/),
    ]);
  });

  test('[common-t280] a call that never reads it creates nothing and runs no method', async () => {
    const before = created;
    await compileHandler(OrderHost, 'untouched', { container: scope() }).invoke(undefined);
    assert.equal(created, before);
    testMatch.same(events, []);
  });

  test('[common-t281] a failing complete fails the call, runs fail on it, and still releases', async () => {
    const result = await compileHandler(OrderHost, 'commitFails', { container: scope() }).invoke(
      undefined,
    );
    assert.equal(result.ok, false);
    testMatch.same(events, [
      testMatch.text(/^use \d+$/),
      testMatch.text(/^fail \d+ commit failed$/),
      testMatch.text(/^release \d+$/),
    ]);
  });

  test('[common-t282] with deferRelease the transport releases, after the answer', async () => {
    const result = await compileHandler(OrderHost, 'twice', {
      container: scope(),
      deferRelease: true,
    }).invoke(undefined);
    assert.equal(
      events.some((e) => e.startsWith('release')),
      false,
    );
    await result.release?.();
    assert.match(events.at(-1) ?? '', /^release \d+$/);
  });

  test('[common-t283] a stream completes and releases when it ends', async () => {
    const result = await compileHandler(OrderHost, 'stream', { container: scope() }).invoke(
      undefined,
    );
    testMatch.same(events, []);
    const items: unknown[] = [];
    for await (const item of result.ok ? (result.stream ?? []) : []) {
      items.push(item);
    }
    assert.equal(items.length, 2);
    testMatch.same(events.slice(-2), [
      testMatch.text(/^complete \d+$/),
      testMatch.text(/^release \d+$/),
    ]);
  });

  test('[common-t284] a reader that stops early runs fail, not complete, then release; the source stops', async () => {
    const result = await compileHandler(OrderHost, 'stream', { container: scope() }).invoke(
      undefined,
    );
    for await (const item of result.ok ? (result.stream ?? []) : []) {
      assert.equal(typeof item, 'number');
      break;
    }
    testMatch.same(events, [
      testMatch.text(/^use \d+$/),
      testMatch.text(/^fail \d+ The reader stopped the stream before its end$/),
      testMatch.text(/^release \d+$/),
    ]);
  });

  test('[common-t2169] a call that joins the scope of an ended one gets instances of its own', async () => {
    const container = scope();
    const twice = compileHandler(OrderHost, 'twice', { container, joinScope: true });
    // As a WebSocket connection: its connect handler and then its messages run in one scope.
    await asl.run('http', async () => {
      const first = await twice.invoke(undefined);
      const second = await twice.invoke(undefined);
      assert.ok(first.ok);
      assert.ok(second.ok);
      const [a, b] = [first.body, second.body] as number[][];
      assert.equal(a?.[0], a?.[1]);
      assert.equal(b?.[0], (a?.[0] ?? 0) + 1);
    });
    assert.equal(events.filter((e) => e.startsWith('release')).length, 2);
  });

  test('[common-t285] a tenant connection commits on success, rolls back on failure, releases after (site card call-scope)', async () => {
    /** A stand-in for the pool of a database driver. */
    const pool = {
      connect: () => {
        events.push('connect');
        return {
          begin: () => ({
            commit: () => {
              events.push('commit');
              return Promise.resolve();
            },
            rollback: () => {
              events.push('rollback');
              return Promise.resolve();
            },
          }),
          release: () => {
            events.push('release');
          },
        };
      },
    };

    // leyyo-sample-start: common#11
    @Injectable({ scope: 'call' })
    class TenantConnection implements CallScoped {
      private readonly _conn = pool.connect();
      private readonly _tx = this._conn.begin();
      async complete() {
        await this._tx.commit();
      }
      async fail() {
        await this._tx.rollback();
      }
      release() {
        this._conn.release();
      }
    }
    // leyyo-sample-end

    @Injectable()
    // a singleton
    class OrderRepository {
      @Inject(TenantConnection)
      accessor db!: TenantConnection;
    }
    @Host()
    class TenantHost {
      @Inject(OrderRepository)
      accessor orders!: OrderRepository;

      @Run('/save')
      @RawOutput()
      save(): string {
        return typeof this.orders.db;
      }

      @Run('/fail')
      fail(): never {
        assert.ok(this.orders.db instanceof TenantConnection);
        throw new BaseError('save failed');
      }
    }
    const container = new Container({
      classes: [TenantHost, OrderRepository, TenantConnection],
    });
    testMatch.like(await compileHandler(TenantHost, 'save', { container }).invoke(undefined), {
      ok: true,
    });
    testMatch.like(await compileHandler(TenantHost, 'fail', { container }).invoke(undefined), {
      ok: false,
    });
    testMatch.same(events, ['connect', 'commit', 'release', 'connect', 'rollback', 'release']);
  });
});

describe('misuse', () => {
  test('[common-t286] read outside a handler call is a developer error', () => {
    assert.throws(
      () => scope().get(UnitOfWork),
      testMatch.error({ code: 'leyyo.core.di.call-scope-outside-call' }),
    );
  });

  test('[common-t287] a singleton taking it with inject() is a developer error', async () => {
    @Injectable()
    class Keeper {
      readonly work = inject(UnitOfWork);
    }
    @Host()
    class KeeperHost {
      @Inject(Keeper)
      accessor keeper!: Keeper;

      @Run('/keep')
      @RawOutput()
      keep(): number {
        return this.keeper.work.id;
      }
    }
    const result = await compileHandler(KeeperHost, 'keep', {
      container: new Container({ classes: [KeeperHost, Keeper, UnitOfWork] }),
    }).invoke(undefined);
    assert.equal(result.ok, false);
    assert.ok(result.error instanceof DeveloperError);
    assert.equal(result.error.code, 'leyyo.core.di.call-scope-captured');
  });

  test('[common-t1904] a class without the ending methods takes the call scope; a member of their names that is no method is refused', async () => {
    @Injectable({ scope: 'call' })
    class Basket {
      readonly items: string[] = [];
    }
    @Injectable({ scope: 'call' })
    class Broken {
      readonly release = 'soon';
    }
    const container = new Container({ classes: [Basket, Broken] });
    // One instance in a call, another in the next; nothing to end.
    const first = await callRunner.run('cron', () => {
      const basket = container.get(Basket);
      basket.items.push('a');
      assert.equal(container.get(Basket), basket);
      return basket;
    });
    const second = await callRunner.run('cron', () => container.get(Basket));
    assert.notEqual(first, second);
    testMatch.same(second.items, []);
    // Ending such an instance calls nothing and fails nothing.
    const instances = new CallInstances();
    instances.add(Basket, new Basket());
    await instances.complete();
    testMatch.same(await instances.fail(new BaseError('broke')), []);
    testMatch.same(await instances.release(), []);
    const error: unknown = await callRunner
      .run('cron', () => container.get(Broken))
      .catch((e: unknown) => e);
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.di.not-call-scoped');
    testMatch.same(error.params['broken'], ['release']);
  });
});

describe('callRunner', () => {
  test('[common-t289] runs work as a call: complete then release after a success', async () => {
    const container = scope();
    const id = await callRunner.run('cron', () => container.get(OrderService).work.use());
    testMatch.same(events, [
      `use ${String(id)}`,
      `complete ${String(id)}`,
      `release ${String(id)}`,
    ]);
  });

  test('[common-t290] a failure runs fail and release, and is thrown as a BaseError', async () => {
    const container = scope();
    const error: unknown = await callRunner
      .run('cron', () => {
        container.get(OrderService).work.use();
        throw new Error('job broke');
      })
      .catch((e: unknown) => e);
    assert.ok(error instanceof BaseError);
    testMatch.same(events, [
      testMatch.text(/^use \d+$/),
      testMatch.text(/^fail \d+ job broke$/),
      testMatch.text(/^release \d+$/),
    ]);
  });
});

describe('a forked call', () => {
  test('[common-t1636] isForked keeps the values of the active context and owns its instances', async () => {
    const container = scope();
    const tenant = token<string>('call-scope-test.Tenant');
    const parts = await callRunner.run('graphql', async () => {
      asl.set(tenant, 'acme');
      const part = (): Promise<[string | undefined, number]> =>
        callRunner.run(
          'graphql',
          () => [asl.find(tenant), container.get(OrderService).work.use()],
          {
            isForked: true,
          },
        );
      const first = await part();
      const second = await part();
      // Each part ended on its own, before the outer call.
      assert.equal(events.filter((e) => e.startsWith('release')).length, 2);
      // Without a fork the work starts a context of its own, without the caller's values.
      assert.equal(await callRunner.run('graphql', () => asl.find(tenant)), undefined);
      return [first, second];
    });
    testMatch.same(
      parts.map(([value]) => value),
      ['acme', 'acme'],
    );
    assert.notEqual(parts[0]?.[1], parts[1]?.[1]);
  });
});

describe('transports that open the context themselves', () => {
  test('[common-t291] a joined call owns the instances when its context has none (a message)', async () => {
    const plan = compileHandler(OrderHost, 'twice', { container: scope(), joinScope: true });
    const result = await asl.run('http', () => plan.invoke(undefined));
    assert.equal(result.ok, true);
    testMatch.same(events.slice(-2), [
      testMatch.text(/^complete \d+$/),
      testMatch.text(/^release \d+$/),
    ]);
  });

  test('[common-t292] joined calls share the instances of a context that has them (an operation)', async () => {
    const plan = compileHandler(OrderHost, 'twice', { container: scope(), joinScope: true });
    const ids = await callRunner.run('http', async () => {
      const first = await plan.invoke(undefined);
      const second = await plan.invoke(undefined);
      assert.equal(
        events.some((e) => e.startsWith('complete')),
        false,
      );
      return [first, second].map((r) => (r.ok ? (r.body as number[])[0] : 0));
    });
    assert.equal(ids[0], ids[1]);
    assert.equal(events.filter((e) => e.startsWith('release')).length, 1);
  });
});

describe('a result that carries its failure', () => {
  test('[common-t293] failureOf turns complete into fail and still answers the result', async () => {
    const container = scope();
    const result = await callRunner.run(
      'graphql',
      () => ({ id: container.get(OrderService).work.use(), errors: ['field broke'] }),
      {
        failureOf: (r) => (r.errors.length > 0 ? new BaseError('operation had errors') : undefined),
      },
    );
    testMatch.same(result.errors, ['field broke']);
    testMatch.same(events, [
      testMatch.text(/^use \d+$/),
      testMatch.text(/^fail \d+ operation had errors$/),
      testMatch.text(/^release \d+$/),
    ]);
  });
});

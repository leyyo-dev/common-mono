import { afterEach, describe, expect, it } from 'vitest';
import {
  asl,
  BaseError,
  callRunner,
  compileHandler,
  Container,
  defineEndpoint,
  defineHost,
  inject,
  Inject,
  Injectable,
  type CallScoped,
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
  @Inject(UnitOfWork) accessor work!: UnitOfWork;
}

@Host()
class OrderHost {
  @Inject(OrderService) accessor service!: OrderService;

  @Run('/twice')
  twice(): number[] {
    return [this.service.work.use(), this.service.work.use()];
  }

  @Run('/broken')
  broken(): never {
    this.service.work.use();
    throw new Error('handler broke');
  }

  @Run('/untouched')
  untouched(): string {
    return 'none';
  }

  @Run('/commit-fails')
  commitFails(): number {
    this.service.work.failsOnComplete = true;
    return this.service.work.use();
  }

  @Run('/stream')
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

describe('[38.1] the call scope', () => {
  it('[38.1.1] one instance per call, shared inside it; complete then release after a success', async () => {
    const plan = compileHandler(OrderHost, 'twice', { container: scope() });
    const first = await plan.invoke(undefined);
    const second = await plan.invoke(undefined);
    expect(first).toMatchObject({ ok: true });
    const [a, b] = (first.ok ? first.body : []) as number[];
    expect(a).toBe(b);
    expect(second.ok && (second.body as number[])[0]).not.toBe(a);
    expect(events.slice(0, 4)).toEqual([
      `use ${String(a)}`,
      `use ${String(a)}`,
      `complete ${String(a)}`,
      `release ${String(a)}`,
    ]);
  });

  it('[38.1.2] a failed call runs fail with its error, then release', async () => {
    const result = await compileHandler(OrderHost, 'broken', { container: scope() }).invoke(
      undefined,
    );
    expect(result.ok).toBe(false);
    expect(events).toEqual([
      expect.stringMatching(/^use \d+$/),
      expect.stringMatching(/^fail \d+ /),
      expect.stringMatching(/^release \d+$/),
    ]);
  });

  it('[38.1.3] a call that never reads it creates nothing and runs no method', async () => {
    const before = created;
    await compileHandler(OrderHost, 'untouched', { container: scope() }).invoke(undefined);
    expect(created).toBe(before);
    expect(events).toEqual([]);
  });

  it('[38.1.4] a failing complete fails the call, runs fail on it, and still releases', async () => {
    const result = await compileHandler(OrderHost, 'commitFails', { container: scope() }).invoke(
      undefined,
    );
    expect(result.ok).toBe(false);
    expect(events).toEqual([
      expect.stringMatching(/^use \d+$/),
      expect.stringMatching(/^fail \d+ commit failed$/),
      expect.stringMatching(/^release \d+$/),
    ]);
  });

  it('[38.1.5] with deferRelease the transport releases, after the answer', async () => {
    const result = await compileHandler(OrderHost, 'twice', {
      container: scope(),
      deferRelease: true,
    }).invoke(undefined);
    expect(events.some((e) => e.startsWith('release'))).toBe(false);
    await result.release?.();
    expect(events.at(-1)).toMatch(/^release \d+$/);
  });

  it('[38.1.6] a stream completes and releases when it ends', async () => {
    const result = await compileHandler(OrderHost, 'stream', { container: scope() }).invoke(
      undefined,
    );
    expect(events).toEqual([]);
    const items: unknown[] = [];
    for await (const item of result.ok ? (result.stream ?? []) : []) {
      items.push(item);
    }
    expect(items).toHaveLength(2);
    expect(events.slice(-2)).toEqual([
      expect.stringMatching(/^complete \d+$/),
      expect.stringMatching(/^release \d+$/),
    ]);
  });

  it('[38.1.7] a reader that stops early runs fail, not complete, then release; the source stops', async () => {
    const result = await compileHandler(OrderHost, 'stream', { container: scope() }).invoke(
      undefined,
    );
    for await (const item of result.ok ? (result.stream ?? []) : []) {
      expect(typeof item).toBe('number');
      break;
    }
    expect(events).toEqual([
      expect.stringMatching(/^use \d+$/),
      expect.stringMatching(/^fail \d+ The reader stopped the stream before its end$/),
      expect.stringMatching(/^release \d+$/),
    ]);
  });
});

describe('[38.2] misuse', () => {
  it('[38.2.1] read outside a handler call is a developer error', () => {
    expect(() => scope().get(UnitOfWork)).toThrow(
      expect.objectContaining({ code: 'leyyo.core.di.call-scope-outside-call' }),
    );
  });

  it('[38.2.2] a singleton taking it with inject() is a developer error', async () => {
    @Injectable()
    class Keeper {
      readonly work = inject(UnitOfWork);
    }
    @Host()
    class KeeperHost {
      @Inject(Keeper) accessor keeper!: Keeper;

      @Run('/keep')
      keep(): number {
        return this.keeper.work.id;
      }
    }
    const result = await compileHandler(KeeperHost, 'keep', {
      container: new Container({ classes: [KeeperHost, Keeper, UnitOfWork] }),
    }).invoke(undefined);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.code).toBe('leyyo.core.di.call-scope-captured');
  });

  it('[38.2.3] only a class implementing CallScoped takes the call scope', () => {
    // @ts-expect-error -- a call-scoped class needs complete(), fail() and release()
    @Injectable({ scope: 'call' })
    class Plain {}
    expect(typeof Plain).toBe('function');
  });
});

describe('[38.3] callRunner', () => {
  it('[38.3.1] runs work as a call: complete then release after a success', async () => {
    const container = scope();
    const id = await callRunner.run('cron', () => container.get(OrderService).work.use());
    expect(events).toEqual([
      `use ${String(id)}`,
      `complete ${String(id)}`,
      `release ${String(id)}`,
    ]);
  });

  it('[38.3.2] a failure runs fail and release, and is thrown as a BaseError', async () => {
    const container = scope();
    const error: unknown = await callRunner
      .run('cron', () => {
        container.get(OrderService).work.use();
        throw new Error('job broke');
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BaseError);
    expect(events).toEqual([
      expect.stringMatching(/^use \d+$/),
      expect.stringMatching(/^fail \d+ job broke$/),
      expect.stringMatching(/^release \d+$/),
    ]);
  });
});

describe('[38.4] transports that open the context themselves', () => {
  it('[38.4.1] a joined call owns the instances when its context has none (a message)', async () => {
    const plan = compileHandler(OrderHost, 'twice', { container: scope(), joinScope: true });
    const result = await asl.run('http', () => plan.invoke(undefined));
    expect(result.ok).toBe(true);
    expect(events.slice(-2)).toEqual([
      expect.stringMatching(/^complete \d+$/),
      expect.stringMatching(/^release \d+$/),
    ]);
  });

  it('[38.4.2] joined calls share the instances of a context that has them (an operation)', async () => {
    const plan = compileHandler(OrderHost, 'twice', { container: scope(), joinScope: true });
    const ids = await callRunner.run('http', async () => {
      const first = await plan.invoke(undefined);
      const second = await plan.invoke(undefined);
      expect(events.some((e) => e.startsWith('complete'))).toBe(false);
      return [first, second].map((r) => (r.ok ? (r.body as number[])[0] : 0));
    });
    expect(ids[0]).toBe(ids[1]);
    expect(events.filter((e) => e.startsWith('release'))).toHaveLength(1);
  });
});

describe('[38.5] a result that carries its failure', () => {
  it('[38.5.1] failureOf turns complete into fail and still answers the result', async () => {
    const container = scope();
    const result = await callRunner.run(
      'graphql',
      () => ({ id: container.get(OrderService).work.use(), errors: ['field broke'] }),
      {
        failureOf: (r) => (r.errors.length > 0 ? new BaseError('operation had errors') : undefined),
      },
    );
    expect(result.errors).toEqual(['field broke']);
    expect(events).toEqual([
      expect.stringMatching(/^use \d+$/),
      expect.stringMatching(/^fail \d+ operation had errors$/),
      expect.stringMatching(/^release \d+$/),
    ]);
  });
});

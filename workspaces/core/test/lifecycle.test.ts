import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import type { DeveloperError } from '@leyyo/core';
import {
  config,
  Container,
  hub,
  Inject,
  Injectable,
  Lifecycle,
  LifecycleHookError,
  LifecycleTimeoutError,
  lifecycleExtensions,
  lazyRef,
  logger,
  OnBootstrap,
  OnDrain,
  OnReady,
  OnShutdown,
  ProviderTimeoutError,
  Registry,
  registry,
  token,
  type AnyClass,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** A lifecycle over a container that sees only `classes`, with a registry of its own. */
function setup(classes: readonly AnyClass[], hookTimeoutMs?: number) {
  const container = new Container({ classes });
  const registry = new Registry();
  const lifecycle = new Lifecycle({
    container,
    registry,
    ...(hookTimeoutMs === undefined ? {} : { hookTimeoutMs }),
  });
  return { container, registry, lifecycle };
}

afterEach(() => {
  vi.restoreAllMocks();
  hub.$testReset();
  logger.$testReset();
});

describe('[7.1] start and stop', () => {
  test('[7.1.1] runs hooks in dependency order at start and in reverse order at stop', async () => {
    const log: string[] = [];
    @Injectable()
    class Db {
      @OnBootstrap() open(): void {
        log.push('bootstrap db');
      }
      @OnReady() ready(): void {
        log.push('ready db');
      }
      @OnShutdown() close(): void {
        log.push('shutdown db');
      }
    }
    @Injectable()
    class Api {
      @Inject(Db) accessor db!: Db;
      @OnBootstrap() open(): void {
        log.push('bootstrap api');
      }
      @OnDrain() drain(): void {
        log.push('drain api');
      }
      @OnShutdown() close(): void {
        log.push('shutdown api');
      }
    }
    const { lifecycle, registry, container } = setup([Api, Db]);
    assert.equal(lifecycle.state, 'define');
    await lifecycle.start();
    assert.equal(lifecycle.state, 'running');
    assert.equal(registry.isLocked, true);
    assert.equal(container.isLocked, true);
    const reports = await lifecycle.stop();
    assert.equal(lifecycle.state, 'shutdown');
    testMatch.same(log, [
      'bootstrap db',
      'bootstrap api',
      'ready db',
      'drain api',
      'shutdown api',
      'shutdown db',
    ]);
    testMatch.same(
      reports.map((r) => `${r.stage} ${r.target}.${r.member}`),
      ['drain Api.drain', 'shutdown Api.close', 'shutdown Db.close'],
    );
    assert.equal(lifecycle.reports.length, 6);
  });

  test('[7.1.2] `after` overrides the dependency order within a stage', async () => {
    const log: string[] = [];
    @Injectable()
    class First {
      @OnBootstrap({ after: [lazyRef(() => Second)] }) start(): void {
        log.push('first');
      }
    }
    @Injectable()
    class Second {
      @OnBootstrap() start(): void {
        log.push('second');
      }
    }
    const { lifecycle } = setup([First, Second]);
    await lifecycle.start();
    testMatch.same(log, ['second', 'first']);
  });

  test('[7.1.3] stop() returns the same result when called again', async () => {
    const { lifecycle } = setup([]);
    await lifecycle.start();
    const first = lifecycle.stop();
    assert.equal(lifecycle.stop(), first);
    await first;
  });

  test('[7.1.4] rejects invalid transitions', async () => {
    const { lifecycle } = setup([]);
    const early = await testTool.rejectionOf(lifecycle.stop());
    assert.equal((early as DeveloperError).code, 'leyyo.core.lifecycle.invalid-transition');
    await lifecycle.start();
    const again = await testTool.rejectionOf(lifecycle.start());
    assert.equal((again as DeveloperError).code, 'leyyo.core.lifecycle.invalid-transition');
    lifecycle.$testReset();
    assert.equal(lifecycle.state, 'define');
  });

  test('[7.1.5] `before` puts a hook ahead of another class, which need not know it', async () => {
    const log: string[] = [];
    @Injectable()
    class Server {
      @OnReady() listen(): void {
        log.push('listen');
      }
    }
    @Injectable()
    class Routes {
      @OnReady({ before: [Server] }) add(): void {
        log.push('routes');
      }
    }
    @Injectable()
    class Missing {}
    @Injectable()
    class Lonely {
      @OnReady({ before: [Missing] }) run(): void {
        log.push('lonely');
      }
    }
    const { lifecycle } = setup([Server, Routes, Lonely]);
    await lifecycle.start();
    testMatch.same(log, ['routes', 'listen', 'lonely']);
  });

  test('[7.1.6] drain hooks run in `draining`, shutdown hooks in `shutdown`', async () => {
    const seen: string[] = [];
    @Injectable()
    class Shop {
      @OnDrain() finish(): void {
        seen.push(`drain ${lifecycle.state}`);
      }
      @OnShutdown() close(): void {
        seen.push(`shutdown ${lifecycle.state}`);
      }
    }
    const { lifecycle } = setup([Shop]);
    await lifecycle.start();
    await lifecycle.stop();
    testMatch.same(seen, ['drain draining', 'shutdown shutdown']);
    assert.equal(lifecycle.state, 'shutdown');
  });
});

describe('[7.2] failures', () => {
  test('[7.2.1] a failing bootstrap hook ends in `failed` after shutting down what was created', async () => {
    const log: string[] = [];
    @Injectable()
    class Pool {
      @OnShutdown() close(): void {
        log.push('pool closed');
      }
    }
    @Injectable()
    class Broken {
      @Inject(Pool) accessor pool!: Pool;
      @OnBootstrap() open(): void {
        throw new Error('cannot open');
      }
    }
    const { lifecycle } = setup([Pool, Broken]);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof LifecycleHookError);
    assert.equal(error.message, 'bootstrap hook Broken.open failed');
    assert.equal(lifecycle.state, 'failed');
    testMatch.same(log, ['pool closed']);
  });

  test('[7.2.2] a hook that runs out of time fails with a timeout error', async () => {
    @Injectable()
    class Slow {
      @OnBootstrap({ timeoutMs: 20 }) wait(): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, 1000).unref());
      }
    }
    const { lifecycle } = setup([Slow]);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof LifecycleTimeoutError);
    assert.equal(error.params['timeoutMs'], 20);
  });

  test('[7.2.3] shutdown keeps going after a failed hook and reports it', async () => {
    const log: string[] = [];
    @Injectable()
    class Store {
      @OnShutdown() close(): void {
        log.push('store closed');
      }
    }
    @Injectable()
    class Worker {
      @Inject(Store) accessor store!: Store;
      @OnShutdown() close(): void {
        throw new Error('stuck');
      }
    }
    const { lifecycle } = setup([Store, Worker]);
    await lifecycle.start();
    const reports = await lifecycle.stop();
    testMatch.same(log, ['store closed']);
    assert.ok(reports[0]?.error instanceof LifecycleHookError);
    assert.equal(reports[1]?.error, undefined);
    assert.equal(lifecycle.state, 'shutdown');
  });

  test('[7.2.4] provider failures stop the start', async () => {
    const DB = token<string>('lifecycle-test.Db');
    const { lifecycle, container } = setup([]);
    container.provide(DB, { useFactory: () => Promise.reject(new Error('db down')) });
    await assert.rejects(lifecycle.start(), { message: /Providers could not be resolved/ });
    assert.equal(lifecycle.state, 'failed');
  });

  test('[7.2.5] a second start fails without leaving the logger holding lines', async () => {
    const { lifecycle } = setup([]);
    await lifecycle.start();
    const records = logger.$testCapture();
    testMatch.like(await testTool.rejectionOf(lifecycle.start()), {
      code: 'leyyo.core.lifecycle.invalid-transition',
    });
    logger.named('test.lifecycle').info('after the second start');
    assert.ok(records.map((r) => r.message).includes('after the second start'));
    await lifecycle.stop();
  });

  test('[7.2.6] a hub that never stops and a flush that never ends cannot hold the stop', async () => {
    hub.useTopics({
      subscribe: () => Promise.resolve(() => new Promise<void>(() => undefined)),
    });
    hub.need('test-lifecycle', 'velo.brand.pair-changed', () => undefined);
    const flush = vi.spyOn(logger, 'flush').mockReturnValue(new Promise<void>(() => undefined));
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [] }),
      registry: new Registry(),
      hookTimeoutMs: 50,
      stopTimeoutMs: 200,
    });
    await lifecycle.start();
    const records = logger.$testCapture();
    const started = performance.now();
    await lifecycle.stop();
    assert.ok(performance.now() - started < 1000);
    assert.ok(flush.mock.calls.length > 0);
    assert.equal(lifecycle.state, 'shutdown');
    testMatch.same(
      records.map((r) => r.message),
      testMatch.someOf(['hub stop timed out', 'log flush timed out']),
    );
  });

  test('[7.2.7] an async provider that never settles fails the start at the hook time limit', async () => {
    const STUCK = token<string>('lifecycle-test.Stuck');
    const { lifecycle, container } = setup([], 30);
    container.provide(STUCK, { useFactory: () => new Promise<string>(() => undefined) });
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.equal(lifecycle.state, 'failed');
    assert.ok(String((error as Error).stack).includes('lifecycle-test.Stuck'));
    assert.equal(
      (error as { items: unknown[] }).items.some((i) => i instanceof ProviderTimeoutError),
      true,
    );
  });

  test('[7.2.8] a hub that never starts cannot hold the start: it is logged and goes on in the background', async () => {
    hub.useTopics({ subscribe: () => new Promise<never>(() => undefined) });
    hub.need('test-lifecycle', 'velo.brand.pair-changed', () => undefined);
    const records = logger.$testCapture();
    const { lifecycle } = setup([], 50);
    const started = performance.now();
    await lifecycle.start();
    assert.ok(performance.now() - started < 1000);
    assert.equal(lifecycle.state, 'running');
    testMatch.like(
      records.find((r) => r.message === 'hub start timed out; it goes on in the background'),
      { level: 'warn', fields: { timeoutMs: 50 } },
    );
    await lifecycle.stop();
  });

  test('[7.2.9] LIFECYCLE_STOP_TIMEOUT_MS of the loaded config limits the stop, also a drain hook with a longer limit', async () => {
    config.load({ sources: [testTool.source({ LIFECYCLE_STOP_TIMEOUT_MS: '100' }, 'env')] });
    onTestFinished(() => {
      config.$testReset();
    });
    @Injectable()
    class SlowDrain {
      @OnDrain({ timeoutMs: 600_000 }) drain(): Promise<void> {
        return new Promise<void>(() => undefined);
      }
    }
    const { lifecycle } = setup([SlowDrain]);
    await lifecycle.start();
    const started = performance.now();
    await lifecycle.stop();
    assert.ok(performance.now() - started < 2000);
    assert.equal(lifecycle.state, 'shutdown');
  });

  test('[7.2.10] at a failed start a class whose bootstrap hook never started is not closed', async () => {
    const log: string[] = [];
    @Injectable()
    class Broken {
      @OnBootstrap() open(): void {
        throw new Error('cannot open');
      }
    }
    @Injectable()
    class Cache {
      @Inject(Broken) accessor broken!: Broken;
      @OnBootstrap() open(): void {
        log.push('cache opened');
      }
      @OnShutdown() close(): void {
        log.push('cache closed');
      }
    }
    @Injectable()
    class Pool {
      @OnShutdown() close(): void {
        log.push('pool closed');
      }
    }
    const { lifecycle } = setup([Broken, Cache, Pool]);
    await testTool.rejectionOf(lifecycle.start());
    assert.equal(lifecycle.state, 'failed');
    testMatch.same(log, ['pool closed']);
  });
});

describe('[7.3] hook definitions', () => {
  test('[7.3.1] hooks are only allowed in @Injectable classes', () => {
    class Plain {
      @OnBootstrap() start(): void {
        // never called
      }
    }
    assert.throws(() => registry.decoratorsOf(Plain), {
      message:
        /@leyyo\.core\.OnBootstrap can be used only in classes marked with @leyyo\.core\.Injectable: Plain\.start/,
    });
  });

  test('[7.3.2] rejects a non-positive timeout and a static hook', () => {
    assert.throws(() => OnReady({ timeoutMs: 0 }), {
      message: /@OnReady timeoutMs must be a positive number/,
    });
    assert.throws(
      () => {
        @Injectable()
        class Statics {
          @OnShutdown() static close(): void {
            // never called
          }
        }
        return Statics;
      },
      { message: /@OnShutdown must be on a public instance method: close/ },
    );
  });
});

describe('[7.4] limits of the start', () => {
  test('[7.4.1] a hook time above the longest timer of Node is a developer error', () => {
    assert.equal(
      testTool.codeOf(() => new Lifecycle({ hookTimeoutMs: 3e9 })),
      'leyyo.core.lifecycle.invalid-timeout',
    );
    assert.equal(
      testTool.codeOf(() => new Lifecycle({ hookTimeoutMs: 0 })),
      'leyyo.core.lifecycle.invalid-timeout',
    );
    assert.equal(
      testTool.codeOf(() => {
        class Rides {
          @OnReady({ timeoutMs: 3e9 }) warm(): void {
            // never reached
          }
        }
        return Rides;
      }),
      'leyyo.core.lifecycle.invalid-timeout',
    );
  });

  test('[7.4.2] an extension whose bootstrap never settles fails the start in the time of a hook', async () => {
    lifecycleExtensions.add({
      name: 'lifecycle-test.Hanging',
      bootstrap: () => new Promise<void>(() => undefined),
      attach: () => () => undefined,
    });
    onTestFinished(() => {
      lifecycleExtensions.add({ name: 'lifecycle-test.Hanging', attach: () => () => undefined });
    });
    const { lifecycle } = setup([], 20);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof LifecycleTimeoutError);
    testMatch.like(error.params, { target: 'lifecycle-test.Hanging', member: 'bootstrap' });
  });

  test('[7.4.3] a deferred load that never settles fails the start in the time of a hook', async () => {
    const holder: { lifecycle?: Lifecycle } = {};
    @Injectable()
    class Reports {
      @OnBootstrap() load(): void {
        void holder.lifecycle?.defer(() => new Promise(() => undefined));
      }
    }
    const { lifecycle } = setup([Reports], 20);
    holder.lifecycle = lifecycle;
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof LifecycleTimeoutError);
    testMatch.like(error.params, { target: 'lifecycle', member: 'defer' });
  });
});

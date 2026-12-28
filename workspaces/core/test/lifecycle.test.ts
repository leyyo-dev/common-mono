import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import type { DeveloperError } from '@leyyo/core';
import {
  defineHost,
  backgroundWork,
  CommonConfig,
  config,
  developerWarnings,
  deployment,
  Container,
  hub,
  Inject,
  inject,
  Injectable,
  Lifecycle,
  LifecycleHookError,
  LifecycleTimeoutError,
  StartAbortedError,
  lifecycleExtensions,
  lazyRef,
  logger,
  OnBootstrap,
  Fqn,
  processHost,
  typeRecords,
  OnDrain,
  OnReady,
  OnServe,
  OnShutdown,
  OnVerify,
  ProviderTimeoutError,
  Registry,
  registry,
  testResets,
  token,
  type AnyClass,
  type HookCall,
  packageAssets,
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

describe('start and stop', () => {
  test('[common-t1887] each step of a stop is one debug line: the hub, every drain and shutdown hook, the workers, the deferred work', async () => {
    onTestFinished(() => {
      logger.$testReset();
    });
    const calls: string[] = [];
    @Injectable()
    class Consumer {
      @OnDrain()
      leave(): void {
        calls.push('leave');
      }
      @OnShutdown()
      close(): void {
        calls.push('close');
      }
    }
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
    const lifecycle = testTool.lifecycle([Consumer]);
    await lifecycle.start();
    const lines = logger.$testCapture();
    await lifecycle.stop();
    const steps = lines
      .filter((l) => l.message === 'stop step done')
      .map((l) => {
        const step = l.fields?.['step'];
        return typeof step === 'string'
          ? step
          : `${String(l.fields?.['stage'])} ${String(l.fields?.['member'])}`;
      });
    testMatch.same(steps, [
      'hub',
      'drain leave',
      'isolated-workers',
      'background-work',
      'shutdown close',
    ]);
    assert.ok(lines.every((l) => l.message !== 'stop step done' || l.level === 'debug'));
    testMatch.same(calls, ['leave', 'close']);
  });

  test('[common-t807] runs hooks in dependency order at start and in reverse order at stop', async () => {
    const log: string[] = [];
    @Injectable()
    class Db {
      @OnBootstrap()
      open(): void {
        log.push('bootstrap db');
      }
      @OnReady()
      ready(): void {
        log.push('ready db');
      }
      @OnShutdown()
      close(): void {
        log.push('shutdown db');
      }
    }
    @Injectable()
    class Api {
      @Inject(Db)
      accessor db!: Db;
      @OnBootstrap()
      open(): void {
        log.push('bootstrap api');
      }
      @OnDrain()
      drain(): void {
        log.push('drain api');
      }
      @OnShutdown()
      close(): void {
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

  test('[common-t808] `after` overrides the dependency order within a stage', async () => {
    const log: string[] = [];
    @Injectable()
    class First {
      @OnBootstrap({ after: [lazyRef(() => Second)] })
      start(): void {
        log.push('first');
      }
    }
    @Injectable()
    class Second {
      @OnBootstrap()
      start(): void {
        log.push('second');
      }
    }
    const { lifecycle } = setup([First, Second]);
    await lifecycle.start();
    testMatch.same(log, ['second', 'first']);
  });

  test('[common-t809] stop() returns the same result when called again', async () => {
    const { lifecycle } = setup([]);
    await lifecycle.start();
    const first = lifecycle.stop();
    assert.equal(lifecycle.stop(), first);
    await first;
  });

  test('[common-t810] rejects invalid transitions', async () => {
    const { lifecycle } = setup([]);
    const early = await testTool.rejectionOf(lifecycle.stop());
    assert.equal((early as DeveloperError).code, 'leyyo.core.lifecycle.invalid-transition');
    await lifecycle.start();
    const again = await testTool.rejectionOf(lifecycle.start());
    assert.equal((again as DeveloperError).code, 'leyyo.core.lifecycle.invalid-transition');
    lifecycle.$testReset();
    assert.equal(lifecycle.state, 'define');
  });

  test('[common-t1710] startOnce starts once for concurrent and later calls', async () => {
    let count = 0;
    @Injectable()
    class Counter {
      @OnBootstrap()
      boot(): void {
        count += 1;
      }
    }
    const { lifecycle } = setup([Counter]);
    await Promise.all([lifecycle.startOnce(), lifecycle.startOnce(), lifecycle.startOnce()]);
    await lifecycle.startOnce();
    assert.equal(count, 1);
    assert.equal(lifecycle.state, 'running');
    await lifecycle.stop();
    const stopped = await testTool.rejectionOf(lifecycle.startOnce());
    assert.equal((stopped as DeveloperError).code, 'leyyo.core.lifecycle.invalid-transition');
  });

  test('[common-t1711] startOnce answers a failed start with its error, also to the calls that wait for it', async () => {
    @Injectable()
    class Broken {
      @OnBootstrap()
      boot(): void {
        throw new TypeError('boot failed');
      }
    }
    const exit = vi.spyOn(processHost, 'exit').mockReturnValue();
    const { lifecycle } = setup([Broken]);
    const [first, second] = await Promise.all([
      testTool.rejectionOf(lifecycle.startOnce()),
      testTool.rejectionOf(lifecycle.startOnce()),
    ]);
    assert.equal(second, first);
    assert.equal(lifecycle.state, 'failed');
    assert.equal(exit.mock.calls.length, 0);
  });

  test('[common-t2152] a call after a failed start ends the process, so the platform starts a new environment', async () => {
    @Injectable()
    class Broken {
      @OnBootstrap()
      boot(): void {
        throw new TypeError('boot failed');
      }
    }
    const exit = vi.spyOn(processHost, 'exit').mockReturnValue();
    const { lifecycle } = setup([Broken]);
    const first = await testTool.rejectionOf(lifecycle.startOnce());
    // The exit does nothing here, as on an isolate: the call still gets the error.
    assert.equal(await testTool.rejectionOf(lifecycle.startOnce()), first);
    assert.deepEqual(exit.mock.calls, [[1]]);
  });

  test('[common-t2158] shutdown hooks that wait for each other stop the start, which still runs them', async () => {
    const closed: string[] = [];
    @Injectable()
    class First {
      @OnShutdown({ after: [lazyRef(() => Second)] })
      close(): void {
        closed.push('first');
      }
    }
    @Injectable()
    class Second {
      @OnShutdown({ after: [First] })
      close(): void {
        closed.push('second');
      }
    }
    const { lifecycle } = setup([First, Second]);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.equal((error as DeveloperError).code, 'leyyo.core.order.cycle');
    assert.deepEqual(closed.sort(), ['first', 'second']);
  });

  test('[common-t811] `before` puts a hook ahead of another class, which need not know it', async () => {
    const log: string[] = [];
    @Injectable()
    class Server {
      @OnReady()
      listen(): void {
        log.push('listen');
      }
    }
    @Injectable()
    class Routes {
      @OnReady({ before: [Server] })
      add(): void {
        log.push('routes');
      }
    }
    @Injectable()
    class Missing {}
    @Injectable()
    class Lonely {
      @OnReady({ before: [Missing] })
      run(): void {
        log.push('lonely');
      }
    }
    const { lifecycle } = setup([Server, Routes, Lonely]);
    await lifecycle.start();
    testMatch.same(log, ['routes', 'listen', 'lonely']);
  });

  test('[common-t812] drain hooks run in `draining`, shutdown hooks in `shutdown`', async () => {
    const seen: string[] = [];
    @Injectable()
    class Shop {
      @OnDrain()
      finish(): void {
        seen.push(`drain ${lifecycle.state}`);
      }
      @OnShutdown()
      close(): void {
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

describe('failures', () => {
  test('[common-t813] a failing bootstrap hook ends in `failed` after shutting down what was created', async () => {
    const log: string[] = [];
    @Injectable()
    class Pool {
      @OnShutdown()
      close(): void {
        log.push('pool closed');
      }
    }
    @Injectable()
    class Broken {
      @Inject(Pool)
      accessor pool!: Pool;
      @OnBootstrap()
      open(): void {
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

  test('[common-t814] a hook that runs out of time fails with a timeout error', async () => {
    @Injectable()
    class Slow {
      @OnBootstrap({ timeoutMs: 20 })
      wait(): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, 1000).unref());
      }
    }
    const { lifecycle } = setup([Slow]);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof LifecycleTimeoutError);
    assert.equal(error.params['timeoutMs'], 20);
  });

  test('[common-t815] shutdown keeps going after a failed hook and reports it', async () => {
    const log: string[] = [];
    @Injectable()
    class Store {
      @OnShutdown()
      close(): void {
        log.push('store closed');
      }
    }
    @Injectable()
    class Worker {
      @Inject(Store)
      accessor store!: Store;
      @OnShutdown()
      close(): void {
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

  test('[common-t816] provider failures stop the start', async () => {
    const DB = token<string>('lifecycle-test.Db');
    const { lifecycle, container } = setup([]);
    container.provide(DB, { useFactory: () => Promise.reject(new Error('db down')) });
    await assert.rejects(lifecycle.start(), { message: /Providers could not be resolved/ });
    assert.equal(lifecycle.state, 'failed');
  });

  test('[common-t817] a second start fails without leaving the logger holding lines', async () => {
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

  test('[common-t818] a hub that never stops and a flush that never ends cannot hold the stop', async () => {
    hub.useTopics({
      subscribe: () => Promise.resolve(() => new Promise<void>(() => undefined)),
    });
    hub.need('test-lifecycle', 'velo.brand.lookup-changed', () => undefined);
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

  test('[common-t819] an async provider that never settles fails the start at the hook time limit', async () => {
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

  test('[common-t820] a hub that never starts cannot hold the start: it is logged and goes on in the background', async () => {
    hub.useTopics({ subscribe: () => new Promise<never>(() => undefined) });
    hub.need('test-lifecycle', 'velo.brand.lookup-changed', () => undefined);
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

  test('[common-t1344] a pod without DEPLOY_ENV or NODE_ENV fails its start; with one, or outside Kubernetes, it starts', async () => {
    onTestFinished(() => {
      config.$testReset();
    });
    config.load({ sources: [testTool.source({ KUBERNETES_SERVICE_HOST: '10.0.0.1' }, 'env')] });
    const error = (await testTool.rejectionOf(setup([]).lifecycle.start())) as DeveloperError;
    assert.equal(error.message, 'A pod needs DEPLOY_ENV (or NODE_ENV); neither is set');
    config.$testReset();
    config.load({
      sources: [
        testTool.source({ KUBERNETES_SERVICE_HOST: '10.0.0.1', NODE_ENV: 'production' }, 'env'),
      ],
    });
    const inPod = setup([]).lifecycle;
    await inPod.start();
    await inPod.stop();
    config.$testReset();
    config.load({ sources: [testTool.source({}, 'env')] });
    const local = setup([]).lifecycle;
    await local.start();
    await local.stop();
  });

  test('[common-t1355] deployment.environment is production until DEPLOY_ENV or NODE_ENV states it', () => {
    const saved = { DEPLOY_ENV: process.env['DEPLOY_ENV'], NODE_ENV: process.env['NODE_ENV'] };
    onTestFinished(() => {
      config.$testReset();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) {
          Reflect.deleteProperty(process.env, key);
        } else {
          process.env[key] = value;
        }
      }
    });
    // Vitest sets NODE_ENV=test: the process states an environment too.
    Reflect.deleteProperty(process.env, 'DEPLOY_ENV');
    Reflect.deleteProperty(process.env, 'NODE_ENV');
    config.$testReset();
    assert.equal(deployment.environment, 'production');
    config.load({ sources: [testTool.source({}, 'env')] });
    assert.equal(config.get(CommonConfig).deployEnv, 'development');
    assert.equal(deployment.isStated, false);
    assert.equal(deployment.environment, 'production');
    config.$testReset();
    config.load({ sources: [testTool.source({ NODE_ENV: 'test' }, 'env')] });
    assert.equal(deployment.isStated, true);
    assert.equal(deployment.environment, 'test');
    // A config loaded from other sources: the process's own variable states it.
    config.$testReset();
    config.load({ sources: [testTool.source({})] });
    process.env['NODE_ENV'] = 'development';
    assert.equal(deployment.environment, 'development');
  });

  test('[common-t1356] a start outside Kubernetes without DEPLOY_ENV warns that the security checks act as in production', async () => {
    const saved = { DEPLOY_ENV: process.env['DEPLOY_ENV'], NODE_ENV: process.env['NODE_ENV'] };
    onTestFinished(() => {
      config.$testReset();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) {
          Reflect.deleteProperty(process.env, key);
        } else {
          process.env[key] = value;
        }
      }
    });
    // An application built with leyyo extract: the missing records are another test (common-t2134).
    vi.spyOn(typeRecords, 'hasAppFile').mockReturnValue(true);
    Reflect.deleteProperty(process.env, 'DEPLOY_ENV');
    Reflect.deleteProperty(process.env, 'NODE_ENV');
    config.$testReset();
    config.load({ sources: [testTool.source({}, 'env')] });
    const records = logger.$testCapture();
    const { lifecycle } = setup([]);
    await lifecycle.start();
    await lifecycle.stop();
    testMatch.like(
      records.find((r) => r.message.startsWith('DEPLOY_ENV is not set')),
      { level: 'warn' },
    );
  });

  test('[common-t821] LIFECYCLE_STOP_TIMEOUT_MS of the loaded config limits the stop, also a drain hook with a longer limit', async () => {
    config.load({ sources: [testTool.source({ LIFECYCLE_STOP_TIMEOUT_MS: '100' }, 'env')] });
    onTestFinished(() => {
      config.$testReset();
    });
    @Injectable()
    class SlowDrain {
      @OnDrain({ timeoutMs: 600_000 })
      drain(): Promise<void> {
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

  test('[common-t822] at a failed start a class whose bootstrap hook never started is not closed', async () => {
    const log: string[] = [];
    @Injectable()
    class Broken {
      @OnBootstrap()
      open(): void {
        throw new Error('cannot open');
      }
    }
    @Injectable()
    class Cache {
      @Inject(Broken)
      accessor broken!: Broken;
      @OnBootstrap()
      open(): void {
        log.push('cache opened');
      }
      @OnShutdown()
      close(): void {
        log.push('cache closed');
      }
    }
    @Injectable()
    class Pool {
      @OnShutdown()
      close(): void {
        log.push('pool closed');
      }
    }
    const { lifecycle } = setup([Broken, Cache, Pool]);
    await testTool.rejectionOf(lifecycle.start());
    assert.equal(lifecycle.state, 'failed');
    testMatch.same(log, ['pool closed']);
  });
});

describe('hook definitions', () => {
  test('[common-t823] hooks are only allowed in @Injectable classes', () => {
    class Plain {
      @OnBootstrap()
      start(): void {
        // never called
      }
    }
    assert.throws(() => registry.decoratorsOf(Plain), {
      message:
        /@leyyo\.core\.OnBootstrap can be used only in classes marked with @leyyo\.core\.Injectable: Plain\.start/,
    });
  });

  test('[common-t824] rejects a non-positive timeout and a static hook', () => {
    assert.throws(() => OnReady({ timeoutMs: 0 }), {
      message: /@OnReady timeoutMs must be a positive number/,
    });
    assert.throws(
      () => {
        @Injectable()
        class Statics {
          @OnShutdown()
          static close(): void {
            // never called
          }
        }
        return Statics;
      },
      { message: /@OnShutdown must be on a public instance method: close/ },
    );
  });
});

describe('limits of the start', () => {
  test('[common-t825] a hook time above the longest timer of Node is a developer error', () => {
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
          @OnReady({ timeoutMs: 3e9 })
          warm(): void {
            // never reached
          }
        }
        return Rides;
      }),
      'leyyo.core.lifecycle.invalid-timeout',
    );
  });

  test('[common-t826] an extension whose bootstrap never settles fails the start in the time of a hook', async () => {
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

  test('[common-t827] a deferred load that never settles fails the start in the time of a hook', async () => {
    const holder: { lifecycle?: Lifecycle } = {};
    @Injectable()
    class Reports {
      @OnBootstrap()
      load(): void {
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

describe('hooks that run out of time (common-146)', () => {
  test('[common-t828] a hook past its limit gets an aborted signal with the timeout as its reason', async () => {
    let seen: AbortSignal | undefined;
    @Injectable()
    class Warmup {
      @OnBootstrap({ timeoutMs: 20 })
      warm(call: HookCall): Promise<void> {
        seen = call.signal;
        return new Promise((resolve) => {
          call.signal.addEventListener('abort', () => {
            resolve();
          });
        });
      }
    }
    const { lifecycle } = setup([Warmup]);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof LifecycleTimeoutError);
    assert.equal(seen?.aborted, true);
    assert.equal(seen.reason, error);
  });

  test('[common-t829] a hook reached after the stop deadline is not called', async () => {
    config.load({ sources: [testTool.source({ LIFECYCLE_STOP_TIMEOUT_MS: '30' }, 'env')] });
    onTestFinished(() => {
      config.$testReset();
    });
    const calls: string[] = [];
    @Injectable()
    class Late {
      @OnShutdown()
      close(): void {
        calls.push('late closed');
      }
    }
    @Injectable()
    class Slow {
      @Inject(Late)
      accessor late!: Late;
      // Its own time holds within the stop's: it takes all of it (common-1592 shares only the
      // time of steps without their own).
      @OnDrain({ timeoutMs: 1000 })
      drain(): Promise<void> {
        return new Promise<void>((resolve) => setTimeout(resolve, 80).unref());
      }
    }
    const { lifecycle } = setup([Slow, Late]);
    await lifecycle.start();
    await lifecycle.stop();
    testMatch.same(calls, []);
    const skipped = lifecycle.reports.find((r) => r.target === 'Late');
    assert.ok(skipped?.error instanceof LifecycleTimeoutError);
    assert.equal(skipped.error.params['isSkipped'], true);
  });
});

describe('the time of a stop shared by its steps (common-1592)', () => {
  test('[common-t1610] one hung hook ends with its share; the hooks after it still run', async () => {
    config.load({ sources: [testTool.source({ LIFECYCLE_STOP_TIMEOUT_MS: '400' }, 'env')] });
    onTestFinished(() => {
      config.$testReset();
    });
    const calls: string[] = [];
    @Injectable()
    class Store {
      @OnShutdown()
      close(): void {
        calls.push('store closed');
      }
    }
    @Injectable()
    class Cache {
      @OnShutdown()
      close(): void {
        calls.push('cache closed');
      }
    }
    @Injectable()
    class Consumer {
      @Inject(Store)
      accessor store!: Store;
      @Inject(Cache)
      accessor cache!: Cache;
      // The abuse: a drain that never ends (a slow request it waits for, a lost broker).
      @OnDrain()
      drain(): Promise<void> {
        return new Promise<void>(() => undefined);
      }
    }
    const { lifecycle } = setup([Consumer, Store, Cache]);
    await lifecycle.start();
    const started = performance.now();
    await lifecycle.stop();
    testMatch.same([...calls].sort(), ['cache closed', 'store closed']);
    const hung = lifecycle.reports.find((r) => r.target === 'Consumer');
    assert.ok(hung?.error instanceof LifecycleTimeoutError);
    // At most half of the stop's time while other steps follow.
    assert.ok((hung.error.params['timeoutMs'] as number) <= 200);
    assert.ok(performance.now() - started < 1000);
  });

  test('[common-t1611] the deadline of the caller bounds the stop, and a wrong one is refused', async () => {
    const calls: string[] = [];
    @Injectable()
    class Late {
      @OnShutdown()
      close(): void {
        calls.push('late closed');
      }
    }
    @Injectable()
    class Hung {
      @Inject(Late)
      accessor late!: Late;
      @OnDrain()
      drain(): Promise<void> {
        return new Promise<void>(() => undefined);
      }
    }
    const { lifecycle } = setup([Hung, Late]);
    await lifecycle.start();
    assert.equal(
      await testTool.rejectionCodeOf(() => lifecycle.stop({ deadlineMs: Number.NaN })),
      'leyyo.core.lifecycle.invalid-timeout',
    );
    const started = performance.now();
    // app-infra's force exit, less a margin: well under LIFECYCLE_STOP_TIMEOUT_MS (30 s).
    await lifecycle.stop({ deadlineMs: 300 });
    assert.ok(performance.now() - started < 1000);
    testMatch.same(calls, ['late closed']);
  });
});

describe('verify hooks and deferred work (common-1549, common-230)', () => {
  test('[common-t1554] stop waits for the deferred work still pending before the shutdown hooks, at most a hook time, then logs what is pending in one line; nothing waits without pending work', async () => {
    onTestFinished(() => {
      backgroundWork.$testReset();
    });
    const log: string[] = [];
    @Injectable()
    class Store {
      @OnShutdown()
      close(): void {
        log.push(`close, pending ${String(backgroundWork.pending)}`);
      }
    }
    const first = setup([Store], 100);
    await first.lifecycle.start();
    let release: (() => void) | undefined;
    backgroundWork.defer(
      new Promise<void>((resolve) => {
        release = resolve;
      }).then(() => {
        log.push('audit written');
      }),
    );
    setTimeout(() => release?.(), 20);
    const records = logger.$testCapture();
    await first.lifecycle.stop();
    testMatch.same(log, ['audit written', 'close, pending 0']);
    assert.equal(
      records.some((r) => r.message === 'deferred work still pending at stop'),
      false,
    );

    log.length = 0;
    const second = setup([Store], 50);
    await second.lifecycle.start();
    backgroundWork.defer(new Promise<void>(() => undefined));
    const started = performance.now();
    await second.lifecycle.stop();
    assert.ok(performance.now() - started < 1000);
    testMatch.same(log, ['close, pending 1']);
    testMatch.like(
      records.filter((r) => r.message === 'deferred work still pending at stop'),
      [{ level: 'warn', fields: { pending: 1, timeoutMs: 50 } }],
    );
  });

  test('[common-t1695] stop never waits for a loop or a retry that is not deferred, though its run is still going', async () => {
    const stops: (() => void)[] = [];
    onTestFinished(() => {
      for (const stop of stops) {
        stop();
      }
      backgroundWork.$testReset();
    });
    const log: string[] = [];
    @Injectable()
    class Poller {
      @OnShutdown()
      close(): void {
        log.push(`close, pending ${String(backgroundWork.pending)}`);
      }
    }
    const app = setup([Poller], 50);
    await app.lifecycle.start();
    let runs = 0;
    const idle = (): Promise<void> => {
      runs += 1;
      return new Promise<void>(() => undefined);
    };
    stops.push(backgroundWork.every('test.poll', 5, idle));
    stops.push(backgroundWork.retryLater('test.reconnect', 5, idle));
    await testTool.until(() => runs >= 2);
    const records = logger.$testCapture();
    await app.lifecycle.stop();
    testMatch.same(log, ['close, pending 0']);
    assert.equal(
      records.some((r) => r.message === 'deferred work still pending at stop'),
      false,
    );
  });

  test('[common-t1555] verify hooks run after every ready hook and the loads they deferred, before running, in dependency order; a throw stops the start like a ready hook', async () => {
    const log: string[] = [];
    const holder: { lifecycle?: Lifecycle } = {};
    @Injectable()
    class Sources {
      readonly names: string[] = [];
      @OnVerify()
      check(call: HookCall): void {
        log.push(`verify sources ${call.stage} ${String(this.names.length)}`);
      }
    }
    @Injectable()
    class Orders {
      @Inject(Sources)
      accessor sources!: Sources;
      @OnReady()
      ready(): void {
        log.push('ready orders');
        void holder.lifecycle?.defer(async () => {
          await testTool.settle(20);
          this.sources.names.push('late');
          log.push('deferred load');
        });
      }
      @OnVerify()
      check(): void {
        log.push(`verify orders ${String(this.sources.names.length)}`);
      }
    }
    @Injectable()
    class Customers {
      @Inject(Orders)
      accessor orders!: Orders;
      @OnReady()
      ready(): void {
        log.push('ready customers');
      }
    }
    const { lifecycle } = setup([Sources, Orders, Customers]);
    holder.lifecycle = lifecycle;
    await lifecycle.start();
    assert.equal(lifecycle.state, 'running');
    testMatch.same(log, [
      'ready orders',
      'ready customers',
      'deferred load',
      'verify sources verify 1',
      'verify orders 1',
    ]);
    await lifecycle.stop();

    const closed: string[] = [];
    @Injectable()
    class Relations {
      @OnReady()
      ready(): void {
        closed.push('ready');
      }
      @OnVerify()
      check(): void {
        throw new Error('relation source missing');
      }
      @OnShutdown()
      close(): void {
        closed.push('closed');
      }
    }
    const failing = setup([Relations]);
    const error = await testTool.rejectionOf(failing.lifecycle.start());
    assert.ok(error instanceof LifecycleHookError);
    testMatch.like(error, { params: { stage: 'verify', member: 'check' } });
    assert.equal(failing.lifecycle.state, 'failed');
    testMatch.same(closed, ['ready', 'closed']);
  });

  test('[common-t2134] outside development and test a start without types.json fails, unless DI_RECORDS_MISSING_REASON says why; a developer machine and a test runner start', async () => {
    // An earlier start of this file may have logged it already.
    await testResets.$testRun();
    @Injectable()
    class Clock {}
    vi.spyOn(typeRecords, 'hasAppFile').mockReturnValue(false);
    const startOf = async (values: Record<string, string>, starts = 1, nodeEnv = 'production') => {
      // A deployed process: the runner's NODE_ENV=test is left out.
      vi.stubEnv('NODE_ENV', nodeEnv);
      onTestFinished(() => {
        vi.unstubAllEnvs();
      });
      config.$testReset();
      config.load({ sources: [testTool.source(values)] });
      const lines = logger.$testCapture();
      let error: unknown;
      for (let i = 0; i < starts; i++) {
        const { lifecycle } = setup([Clock]);
        const failed = await lifecycle.start().then(
          () => undefined,
          (e: unknown) => e,
        );
        error ??= failed;
        if (failed === undefined) {
          await lifecycle.stop();
        }
      }
      const warned = lines.filter((l) => l.message.includes('without types.json'));
      return { error, warned };
    };
    testMatch.same(await startOf({ DEPLOY_ENV: 'test' }), { error: undefined, warned: [] });
    // The tests of a library that load production.
    testMatch.same(await startOf({ DEPLOY_ENV: 'production' }, 1, 'test'), {
      error: undefined,
      warned: [],
    });
    testMatch.same(await startOf({ DEPLOY_ENV: 'development', IS_LOCAL: 'true' }), {
      error: undefined,
      warned: [],
    });
    const refused = await startOf({ DEPLOY_ENV: 'production' });
    testMatch.like(refused.error, {
      code: 'leyyo.core.di.records.missing',
      params: {
        environment: 'production',
        file: 'assets/leyyo/types.json',
        lookedIn: packageAssets.appDir,
      },
    });
    assert.ok(
      (refused.error as DeveloperError).params['fix']
        ?.toString()
        .startsWith('DI_RECORDS_MISSING_REASON='),
    );
    const allowed = await startOf(
      { DEPLOY_ENV: 'staging', DI_RECORDS_MISSING_REASON: 'no inject() cycles' },
      2,
    );
    assert.equal(allowed.error, undefined);
    testMatch.same(
      allowed.warned.map((l) => l.fields),
      [
        {
          file: 'assets/leyyo/types.json',
          lookedIn: packageAssets.appDir,
          environment: 'staging',
          reason: 'no inject() cycles',
        },
      ],
    );
    config.$testReset();
  });

  test('[common-t1768] a cycle of inject() reads recorded by leyyo extract fails the start before anything is created, also of lazy classes', async () => {
    const created: string[] = [];
    @Fqn('test.cycle.Orders')
    @Injectable()
    class Orders {
      constructor() {
        created.push('orders');
      }
    }
    @Fqn('test.cycle.Stock')
    @Injectable()
    class Stock {
      constructor() {
        created.push('stock');
      }
    }
    @Injectable()
    class Db {
      @OnBootstrap()
      open(): void {
        created.push('db opened');
      }
    }
    // As types.json of leyyo extract records `readonly stock = inject(Stock)` and the other way round.
    const injects: Record<string, string[]> = {
      'test.cycle.Orders': ['test.cycle.Stock'],
      'test.cycle.Stock': ['test.cycle.Orders'],
    };
    vi.spyOn(typeRecords, 'injectsOf').mockImplementation((cls) => {
      const fqn =
        (cls as { name?: string }).name === 'Orders' ? 'test.cycle.Orders' : 'test.cycle.Stock';
      return cls === Orders || cls === Stock ? (injects[fqn] ?? []) : [];
    });
    const { lifecycle } = setup([Orders, Stock, Db]);
    const error = await testTool.rejectionOf(lifecycle.start());
    testMatch.like(error, { code: 'leyyo.core.di.cycle' });
    assert.ok((error as DeveloperError).message.includes('Orders'));
    testMatch.same(created, []);
    assert.equal(lifecycle.state, 'failed');
  });

  test('[common-t1903] a cycle through a token a factory provides, recorded by leyyo extract as inject(TOKEN), fails the start', async () => {
    const created: string[] = [];
    const MAILER = token<{ send(): void }>('test.cycle.Mailer');
    @Fqn('test.cycle.Notifier')
    @Injectable()
    class Notifier {
      constructor() {
        created.push('notifier');
      }
    }
    // As types.json of leyyo extract records `readonly mailer = inject(MAILER)` in Notifier.
    vi.spyOn(typeRecords, 'injectsOf').mockImplementation((cls) =>
      cls === Notifier ? ['test.cycle.Mailer'] : [],
    );
    const { container, lifecycle } = setup([Notifier]);
    // The factory of the token takes Notifier: Notifier -> MAILER -> Notifier.
    container.provide(MAILER, {
      useFactory: (notifier: Notifier) => ({ send: () => notifier }),
      deps: [Notifier],
    });
    const error = await testTool.rejectionOf(lifecycle.start());
    testMatch.like(error, { code: 'leyyo.core.di.cycle' });
    assert.ok((error as DeveloperError).message.includes('test.cycle.Mailer'));
    testMatch.same(created, []);
  });

  test('[common-t1864] a cycle of @Injectable() classes without an FQN, recorded by their names, fails the start: named from the class a call reaches it through, the fix in class names, where from the records', async () => {
    @Injectable()
    class CycleNoFqnPayments {}
    @Injectable()
    class CycleNoFqnOrders {}
    @Injectable()
    class CycleNoFqnCheckout {
      @Inject(CycleNoFqnOrders)
      accessor orders!: CycleNoFqnOrders;
    }
    // As types.json of leyyo extract records the two `inject()` reads of classes without an FQN.
    const injects: Record<string, string[]> = {
      '#CycleNoFqnOrders': ['#CycleNoFqnPayments'],
      '#CycleNoFqnPayments': ['#CycleNoFqnOrders'],
    };
    vi.spyOn(typeRecords, 'injectsOf').mockImplementation(
      (cls) => injects[`#${(cls as { name: string }).name}`] ?? [],
    );
    vi.spyOn(typeRecords, 'injectSiteOf').mockImplementation((owner) =>
      owner === CycleNoFqnOrders ? 'src/orders.service.ts:5' : 'src/payments.service.ts:5',
    );
    // Payments first: the start still names the cycle from Orders, which Checkout needs.
    const { lifecycle } = setup([CycleNoFqnPayments, CycleNoFqnOrders, CycleNoFqnCheckout]);
    const error = (await testTool.rejectionOf(lifecycle.start())) as DeveloperError;
    testMatch.like(error, {
      code: 'leyyo.core.di.cycle',
      where: 'src/orders.service.ts:5',
      message:
        'Dependency cycle: CycleNoFqnOrders → CycleNoFqnPayments → CycleNoFqnOrders; break it with a lazy @Inject accessor',
    });
    assert.ok(
      String(error.params['fix']).includes(
        '(CycleNoFqnOrders), take the other as a lazy accessor instead of a constructor-time value:\n@Inject(CycleNoFqnPayments) accessor other!: CycleNoFqnPayments;',
      ),
    );
  });

  test('[common-t1881] a cycle is named from the class a controller takes, also when the controller is no provider', async () => {
    const shopHost = defineHost({ fqn: 'test.cycle.ShopHost', context: 'http' });
    const ShopHost = shopHost.factory(() => shopHost.decorate());
    @Injectable()
    class CycleHostPayments {}
    @Injectable()
    class CycleHostOrders {}
    @ShopHost()
    class CycleHostController {
      @Inject(CycleHostOrders)
      accessor orders!: CycleHostOrders;
    }
    const injects: Record<string, string[]> = {
      '#CycleHostOrders': ['#CycleHostPayments'],
      '#CycleHostPayments': ['#CycleHostOrders'],
    };
    vi.spyOn(typeRecords, 'injectsOf').mockImplementation(
      (cls) => injects[`#${(cls as { name: string }).name}`] ?? [],
    );
    // Payments first, as when the orders import them: the start still names the orders.
    const { lifecycle } = setup([CycleHostPayments, CycleHostOrders, CycleHostController]);
    const error = (await testTool.rejectionOf(lifecycle.start())) as DeveloperError;
    testMatch.like(error, {
      code: 'leyyo.core.di.cycle',
      message:
        'Dependency cycle: CycleHostOrders → CycleHostPayments → CycleHostOrders; break it with a lazy @Inject accessor',
    });
  });

  test('[common-t1878] on a developer machine the start says which @Injectable classes without an FQN share a name', async () => {
    const make = (): AnyClass => {
      @Injectable()
      class SharedNameLedger {}
      return SharedNameLedger;
    };
    const first = make();
    const second = make();
    config.load({ sources: [testTool.source({ IS_LOCAL: 'true' }, 'env')] });
    onTestFinished(() => {
      config.$testReset();
    });
    vi.spyOn(typeRecords, 'hasAppFile').mockReturnValue(true);
    const warned = vi.spyOn(developerWarnings, 'warn');
    const { lifecycle } = setup([first, second]);
    await lifecycle.start();
    await lifecycle.stop();
    const shared = warned.mock.calls.filter(
      (c) => c[0] === 'leyyo.core.di.records.shared' && c[2]?.['name'] === 'SharedNameLedger',
    );
    assert.equal(shared.length, 1);
    assert.match(
      String(shared[0]?.[1]),
      /2 @Injectable classes without an FQN are named SharedNameLedger/,
    );
    assert.match(String(shared[0]?.[2]?.['fix']), /@Fqn/);
  });

  test('[common-t1865] the fix of a cycle of classes with an FQN names the classes as the code imports them, not their FQNs', async () => {
    @Fqn('test.cyclenames.Orders')
    @Injectable()
    class Orders {}
    @Fqn('test.cyclenames.Stock')
    @Injectable()
    class Stock {}
    vi.spyOn(typeRecords, 'injectsOf').mockImplementation((cls) =>
      cls === Orders ? ['test.cyclenames.Stock'] : cls === Stock ? ['test.cyclenames.Orders'] : [],
    );
    const { lifecycle } = setup([Orders, Stock]);
    const error = (await testTool.rejectionOf(lifecycle.start())) as DeveloperError;
    assert.match(error.message, /test\.cyclenames\.Orders → test\.cyclenames\.Stock/);
    const fix = String(error.params['fix']);
    assert.ok(fix.includes('@Inject(Stock) accessor other!: Stock;'), fix);
    assert.ok(!fix.includes('@Inject(test.'), fix);
  });

  test('[common-t1782] startup is complete only after every serve hook succeeds', async () => {
    let outcome: Promise<boolean> | undefined;
    let isStarted: (() => boolean) | undefined;

    @Injectable()
    class Reporter {
      @OnReady()
      ready(call: HookCall): void {
        isStarted = call.isStartupComplete;
        assert.equal(isStarted?.(), false);
      }

      @OnServe()
      serve(call: HookCall): void {
        outcome = call.activationOutcome;
        assert.equal(call.isStartupComplete?.(), false);
      }
    }

    @Injectable()
    class Refused {
      @OnServe({ after: [Reporter] })
      serve(call: HookCall): void {
        assert.equal(call.isStartupComplete?.(), false);
        throw new Error('injected serve failure');
      }
    }

    const failed = setup([Reporter, Refused]).lifecycle;
    await assert.rejects(failed.start(), /serve hook Refused\.serve failed/);
    assert.equal(isStarted?.(), false);
    assert.equal(await outcome, false);

    const started = setup([Reporter]).lifecycle;
    await started.start();
    try {
      assert.equal(isStarted(), true);
      assert.equal(await outcome, true);
    } finally {
      await started.stop();
    }
  });

  test('[common-t1766] serve hooks run after every verify hook and the checks of the start; a failing check never reaches them', async () => {
    const log: string[] = [];
    @Injectable()
    class Server {
      @OnReady()
      mount(): void {
        log.push('mount');
      }
      @OnVerify()
      check(): void {
        log.push('verify');
      }
      @OnServe()
      listen(call: HookCall): void {
        log.push(`listen ${call.stage}`);
      }
    }
    const { lifecycle } = setup([Server]);
    await lifecycle.start();
    testMatch.same(log, ['mount', 'verify', 'listen serve']);
    assert.equal(lifecycle.state, 'running');
    await lifecycle.stop();

    const opened: string[] = [];
    @Injectable()
    class Refused {
      @OnVerify()
      check(): void {
        throw new Error('a relation names a missing source');
      }
      @OnServe()
      listen(): void {
        opened.push('port');
      }
    }
    const failing = setup([Refused]);
    assert.ok(
      (await testTool.rejectionOf(failing.lifecycle.start())) instanceof LifecycleHookError,
    );
    testMatch.same(opened, []);
  });
});

describe('concurrent hooks (common-227)', () => {
  test('[common-t1927] concurrent hooks next to each other run together; a plain hook, an injection and after keep them apart', async () => {
    const steps: string[] = [];
    const work = async (name: string): Promise<void> => {
      steps.push(`${name} start`);
      await testTool.settle(10);
      steps.push(`${name} end`);
    };
    @Injectable()
    class Alpha {
      @OnBootstrap({ concurrent: true })
      async boot(): Promise<void> {
        await work('alpha');
      }
    }
    @Injectable()
    class Beta {
      @OnBootstrap({ concurrent: true })
      async boot(): Promise<void> {
        await work('beta');
      }
    }
    @Injectable()
    class Plain {
      @OnBootstrap()
      boot(): void {
        steps.push('plain');
      }
    }
    @Injectable()
    class Gamma {
      @OnBootstrap({ concurrent: true })
      async boot(): Promise<void> {
        await work('gamma');
      }
    }
    @Injectable()
    class Delta {
      readonly gamma = inject(Gamma);
      @OnBootstrap({ concurrent: true })
      async boot(): Promise<void> {
        await work('delta');
      }
    }
    @Injectable()
    class Epsilon {
      @OnBootstrap({ concurrent: true, after: [Gamma] })
      async boot(): Promise<void> {
        await work('epsilon');
      }
    }
    @Injectable()
    class Zeta {
      @OnBootstrap({ concurrent: true })
      async boot(): Promise<void> {
        await work('zeta');
      }
    }
    const { lifecycle } = setup([Alpha, Beta, Plain, Gamma, Delta, Epsilon, Zeta]);
    await lifecycle.start();
    onTestFinished(async () => {
      await lifecycle.stop();
    });
    testMatch.same(steps, [
      'alpha start',
      'beta start',
      'alpha end',
      'beta end',
      'plain',
      'gamma start',
      'gamma end',
      // Delta injects Gamma and Epsilon runs after it: a new wave, with Zeta beside them.
      'delta start',
      'epsilon start',
      'zeta start',
      'delta end',
      'epsilon end',
      'zeta end',
    ]);
  });

  test('[common-t1928] a failed concurrent hook fails the start after its wave ended; a stop hook cannot be concurrent', async () => {
    const ended: string[] = [];
    @Injectable()
    class Failing {
      @OnBootstrap({ concurrent: true })
      async boot(): Promise<void> {
        await testTool.settle(1);
        throw new TypeError('the broker refused');
      }
    }
    @Injectable()
    class Slow {
      @OnBootstrap({ concurrent: true })
      async boot(): Promise<void> {
        await testTool.settle(10);
        ended.push('slow');
      }
    }
    @Injectable()
    class After {
      @OnBootstrap()
      boot(): void {
        ended.push('after');
      }
    }
    const { lifecycle } = setup([Failing, Slow, After]);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof LifecycleHookError);
    testMatch.same(ended, ['slow']);
    assert.throws(
      () => {
        @Injectable()
        class Closing {
          @OnShutdown({ concurrent: true })
          close(): void {
            return undefined;
          }
        }
        return Closing;
      },
      testMatch.error({ code: 'leyyo.core.lifecycle.concurrent-stop' }),
    );
  });
});

describe('a stop during the start', () => {
  test('[common-t2161] stop() ends a hook on its way, closes what opened and rejects the start', async () => {
    const steps: string[] = [];
    const reached = Promise.withResolvers<undefined>();
    @Injectable()
    class Opened {
      @OnBootstrap()
      boot(): void {
        steps.push('open');
      }
      @OnShutdown()
      close(): void {
        steps.push('close');
      }
    }
    @Injectable()
    class Waiting {
      private readonly opened = inject(Opened);
      @OnBootstrap()
      async boot(call: HookCall): Promise<void> {
        assert.ok(this.opened);
        call.signal.addEventListener('abort', () => {
          steps.push(`aborted by ${(call.signal.reason as Error).name}`);
        });
        reached.resolve(undefined);
        // A database that never answers.
        await new Promise<void>(() => undefined);
      }
      @OnReady()
      ready(): void {
        steps.push('ready');
      }
    }
    const { lifecycle } = setup([Opened, Waiting]);
    const records = logger.$testCapture();
    const starting = testTool.rejectionOf(lifecycle.start());
    await reached.promise;
    const reports = await lifecycle.stop();
    const error = await starting;
    assert.ok(error instanceof StartAbortedError);
    testMatch.like(error.params, { stage: 'bootstrap' });
    testMatch.same(steps, ['open', 'aborted by StartAbortedError', 'close']);
    testMatch.same(
      reports.map((r) => `${r.stage} ${r.member}`),
      ['shutdown close'],
    );
    assert.equal(lifecycle.state, 'failed');
    // Asked for, so no error line.
    testMatch.same(
      records.filter((r) => r.level === 'error').map((r) => r.message),
      [],
    );
    assert.ok(records.some((r) => r.message === 'application start stopped'));
  });

  test('[common-t2162] a provider that never settles is given up at a stop, not at its timeout', async () => {
    const { container, lifecycle } = setup([], 60_000);
    const called = Promise.withResolvers<undefined>();
    container.provide(token<string>('lifecycle-test.never'), {
      useFactory: () => {
        called.resolve(undefined);
        return new Promise<string>(() => undefined);
      },
    });
    const starting = testTool.rejectionOf(lifecycle.start());
    await called.promise;
    await lifecycle.stop();
    assert.ok((await starting) instanceof StartAbortedError);
  });

  test('[common-t2163] a hook may stop the start it runs in', async () => {
    @Injectable()
    class Stopper {
      @OnServe()
      async serve(): Promise<void> {
        await lifecycle.stop();
      }
    }
    const { lifecycle } = setup([Stopper]);
    assert.ok((await testTool.rejectionOf(lifecycle.start())) instanceof StartAbortedError);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import type { DeveloperError } from '@leyyo/core';
import {
  Container,
  Inject,
  Injectable,
  Lifecycle,
  LifecycleHookError,
  LifecycleTimeoutError,
  lazyRef,
  logger,
  OnBootstrap,
  OnDrain,
  OnReady,
  OnShutdown,
  Registry,
  registry,
  token,
  type AnyClass,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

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
  logger.$testReset();
});

describe('[7.1] start and stop', () => {
  it('[7.1.1] runs hooks in dependency order at start and in reverse order at stop', async () => {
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
    expect(lifecycle.state).toBe('define');
    await lifecycle.start();
    expect(lifecycle.state).toBe('running');
    expect(registry.isLocked).toBe(true);
    expect(container.isLocked).toBe(true);
    const reports = await lifecycle.stop();
    expect(lifecycle.state).toBe('shutdown');
    expect(log).toEqual([
      'bootstrap db',
      'bootstrap api',
      'ready db',
      'drain api',
      'shutdown api',
      'shutdown db',
    ]);
    expect(reports.map((r) => `${r.stage} ${r.target}.${r.member}`)).toEqual([
      'drain Api.drain',
      'shutdown Api.close',
      'shutdown Db.close',
    ]);
    expect(lifecycle.reports).toHaveLength(6);
  });

  it('[7.1.2] `after` overrides the dependency order within a stage', async () => {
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
    expect(log).toEqual(['second', 'first']);
  });

  it('[7.1.3] stop() returns the same result when called again', async () => {
    const { lifecycle } = setup([]);
    await lifecycle.start();
    const first = lifecycle.stop();
    expect(lifecycle.stop()).toBe(first);
    await first;
  });

  it('[7.1.4] rejects invalid transitions', async () => {
    const { lifecycle } = setup([]);
    const early = await testTool.rejectionOf(lifecycle.stop());
    expect((early as DeveloperError).code).toBe('leyyo.core.lifecycle.invalid-transition');
    await lifecycle.start();
    const again = await testTool.rejectionOf(lifecycle.start());
    expect((again as DeveloperError).code).toBe('leyyo.core.lifecycle.invalid-transition');
    lifecycle.$testReset();
    expect(lifecycle.state).toBe('define');
  });

  it('[7.1.5] `before` puts a hook ahead of another class, which need not know it', async () => {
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
    expect(log).toEqual(['routes', 'listen', 'lonely']);
  });
});

describe('[7.2] failures', () => {
  it('[7.2.1] a failing bootstrap hook ends in `failed` after shutting down what was created', async () => {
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
    expect(error).toBeInstanceOf(LifecycleHookError);
    expect((error as LifecycleHookError).message).toBe('bootstrap hook Broken.open failed');
    expect(lifecycle.state).toBe('failed');
    expect(log).toEqual(['pool closed']);
  });

  it('[7.2.2] a hook that runs out of time fails with a timeout error', async () => {
    @Injectable()
    class Slow {
      @OnBootstrap({ timeoutMs: 20 }) wait(): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, 1000).unref());
      }
    }
    const { lifecycle } = setup([Slow]);
    const error = await testTool.rejectionOf(lifecycle.start());
    expect(error).toBeInstanceOf(LifecycleTimeoutError);
    expect((error as LifecycleTimeoutError).params['timeoutMs']).toBe(20);
  });

  it('[7.2.3] shutdown keeps going after a failed hook and reports it', async () => {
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
    expect(log).toEqual(['store closed']);
    expect(reports[0]?.error).toBeInstanceOf(LifecycleHookError);
    expect(reports[1]?.error).toBeUndefined();
    expect(lifecycle.state).toBe('shutdown');
  });

  it('[7.2.4] provider failures stop the start', async () => {
    const DB = token<string>('lifecycle-test.Db');
    const { lifecycle, container } = setup([]);
    container.provide(DB, { useFactory: () => Promise.reject(new Error('db down')) });
    await expect(lifecycle.start()).rejects.toThrow('Providers could not be resolved');
    expect(lifecycle.state).toBe('failed');
  });

  it('[7.2.5] a second start fails without leaving the logger holding lines', async () => {
    const { lifecycle } = setup([]);
    await lifecycle.start();
    const records = logger.$testCapture();
    expect(await testTool.rejectionOf(lifecycle.start())).toMatchObject({
      code: 'leyyo.core.lifecycle.invalid-transition',
    });
    logger.named('test.lifecycle').info('after the second start');
    expect(records.map((r) => r.message)).toContain('after the second start');
    await lifecycle.stop();
  });
});

describe('[7.3] hook definitions', () => {
  it('[7.3.1] hooks are only allowed in @Injectable classes', () => {
    class Plain {
      @OnBootstrap() start(): void {
        // never called
      }
    }
    expect(() => registry.decoratorsOf(Plain)).toThrow(
      '@leyyo.core.OnBootstrap can be used only in classes marked with @leyyo.core.Injectable: Plain.start',
    );
  });

  it('[7.3.2] rejects a non-positive timeout and a static hook', () => {
    expect(() => OnReady({ timeoutMs: 0 })).toThrow('@OnReady timeoutMs must be a positive number');
    expect(() => {
      @Injectable()
      class Statics {
        @OnShutdown() static close(): void {
          // never called
        }
      }
      return Statics;
    }).toThrow('@OnShutdown must be on a public instance method: close');
  });
});

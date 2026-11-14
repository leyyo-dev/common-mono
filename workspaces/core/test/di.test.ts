import { describe, expect, it } from 'vitest';
import {
  Container,
  container as globalContainer,
  cycleIn,
  DeveloperError,
  fork,
  getFqn,
  inject,
  Inject,
  Injectable,
  lazyRef,
  MultipleError,
  ProviderError,
  stronglyConnected,
  token,
  Token,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

describe('[6.1] tokens and keys', () => {
  it('[6.1.1] a token carries its FQN and is unique', () => {
    const url = token<string>('di-test.tokens.Url');
    expect(url).toBeInstanceOf(Token);
    expect(url.fqn).toBe('di-test.tokens.Url');
    expect(getFqn(url)).toBe('di-test.tokens.Url');
    expect(String(url)).toBe('Token(di-test.tokens.Url)');
    expect(testTool.codeOf(() => token('di-test.tokens.Url'))).toBe('leyyo.core.fqn.duplicated');
  });

  it('[6.1.2] rejects a key that is neither a class nor a token', () => {
    const c = new Container();
    expect(testTool.codeOf(() => c.get(lazyRef(() => 'x' as unknown as Token<string>)))).toBe(
      'leyyo.core.di.invalid-key',
    );
  });
});

describe('[6.2] providers', () => {
  it('[6.2.1] provides values, classes and factories', () => {
    class Clock {
      now = 1;
    }
    const PORT = token<number>('di-test.providers.Port');
    const DOUBLE = token<number>('di-test.providers.Double');
    const c = new Container();
    c.provide(PORT, { useValue: 8040 });
    c.provide(Clock, { useClass: Clock });
    c.provide(DOUBLE, { useFactory: (port: number) => port * 2, deps: [PORT] });
    expect(c.get(PORT)).toBe(8040);
    expect(c.get(Clock)).toBeInstanceOf(Clock);
    expect(c.get(Clock)).toBe(c.get(Clock));
    expect(c.get(DOUBLE)).toBe(16080);
    expect(c.has(PORT)).toBe(true);
    expect(c.has(token('di-test.providers.Missing'))).toBe(false);
  });

  it('[6.2.2] transient providers create a new instance on every lookup', () => {
    class Job {
      readonly id = Symbol('job');
    }
    const c = new Container();
    c.provide(Job, { useClass: Job, scope: 'transient' });
    expect(c.get(Job)).not.toBe(c.get(Job));
    expect(c.isResolved(Job)).toBe(false);
  });

  it('[6.2.3] rejects a second provider for the same key', () => {
    const NAME = token<string>('di-test.providers.Name');
    const c = new Container();
    c.provide(NAME, { useValue: 'a' });
    expect(
      testTool.codeOf(() => {
        c.provide(NAME, { useValue: 'b' });
      }),
    ).toBe('leyyo.core.di.duplicate-provider');
  });

  it('[6.2.4] tells which key is missing and who required it', () => {
    const MISSING = token<string>('di-test.providers.Absent');
    @Injectable()
    class Needy {
      readonly value = inject(MISSING);
    }
    const c = new Container({ classes: [Needy] });
    expect(() => c.get(Needy)).toThrow(
      'No provider for Token(di-test.providers.Absent), required by Needy',
    );
  });

  it('[6.2.5] resolves lazy references when first needed', () => {
    const c = new Container();
    c.provide(Later, { useClass: lazyRef(() => Later) });
    expect(c.get(lazyRef(() => Later))).toBeInstanceOf(Later);
  });

  it('[6.2.6] closes provide() after the lock', () => {
    const c = new Container();
    c.lock();
    expect(c.isLocked).toBe(true);
    expect(
      testTool.codeOf(() => {
        c.provide(token('di-test.providers.Late'), { useValue: 1 });
      }),
    ).toBe('leyyo.core.di.locked');
  });
});

/** Declared after its first use, to test lazyRef. */
class Later {
  readonly kind = 'later';
}

describe('[6.3] @Injectable and injection', () => {
  it('[6.3.1] finds @Injectable classes and injects lazily through accessors', () => {
    let created = 0;
    @Injectable()
    class Repo {
      constructor() {
        created += 1;
      }
    }
    @Injectable()
    class Service {
      @Inject(Repo) accessor repo!: Repo;
    }
    const c = new Container({ classes: [Repo, Service] });
    const service = c.get(Service);
    expect(created).toBe(0);
    expect(service.repo).toBe(c.get(Repo));
    expect(created).toBe(1);
  });

  it('[6.3.2] allows cycles through lazy accessors', () => {
    @Injectable()
    class Left {
      @Inject(lazyRef(() => Right)) accessor right!: Right;
    }
    @Injectable()
    class Right {
      @Inject(Left) accessor left!: Left;
    }
    const c = new Container({ classes: [Left, Right] });
    expect(c.get(Left).right.left).toBe(c.get(Left));
  });

  it('[6.3.3] inject() resolves at construction and reports a cycle with its chain', () => {
    @Injectable()
    class A {
      readonly b: unknown = inject(lazyRef(() => B));
    }
    @Injectable()
    class B {
      readonly a: unknown = inject(A);
    }
    const c = new Container({ classes: [A, B] });
    expect(() => c.get(A)).toThrow('Dependency cycle: A → B → A');
  });

  it('[6.3.4] inject() works only while the container creates an instance', () => {
    expect(testTool.codeOf(() => inject(Later))).toBe('leyyo.core.di.no-context');
  });

  it('[6.3.5] rejects constructors that take parameters', () => {
    @Injectable()
    class WithArgs {
      constructor(readonly name: string) {}
    }
    const c = new Container({ classes: [WithArgs] });
    expect(testTool.codeOf(() => c.get(WithArgs))).toBe('leyyo.core.di.constructor-params');
  });

  it('[6.3.6] an abstract class is provided by the class that declares it', () => {
    abstract class Cache {
      abstract read(): string;
    }
    @Injectable({ provide: Cache })
    class MemoryCache extends Cache {
      read(): string {
        return 'memory';
      }
    }
    const c = new Container({ classes: [MemoryCache] });
    expect(c.get(Cache).read()).toBe('memory');
    expect(c.get(Cache)).toBe(c.get(MemoryCache));
    expect(
      testTool.codeOf(() => {
        c.provide(Cache, { useClass: MemoryCache });
      }),
    ).toBe('leyyo.core.di.duplicate-provider');
  });

  it('[6.3.7] rejects two classes declaring the same abstract key', () => {
    abstract class Store {
      readonly kind = 'store';
    }
    @Injectable({ provide: Store })
    class First extends Store {}
    @Injectable({ provide: Store })
    class Second extends Store {}
    const c = new Container({ classes: [First, Second] });
    expect(testTool.codeOf(() => c.get(Store))).toBe('leyyo.core.di.duplicate-provider');
  });

  it('[6.3.8] an assigned accessor wins over injection', () => {
    @Injectable()
    class Dep {}
    @Injectable()
    class User {
      @Inject(Dep) accessor dep!: Dep;
    }
    const c = new Container({ classes: [Dep, User] });
    const user = c.get(User);
    const fake = new Dep();
    user.dep = fake;
    expect(user.dep).toBe(fake);
  });

  it('[6.3.9] @Inject rejects a value that is not a key', () => {
    expect(testTool.codeOf(() => Inject('Repo' as unknown as Token<string>))).toBe(
      'leyyo.core.di.invalid-key',
    );
  });

  it('[6.3.10] instances created with new resolve from the global container', () => {
    const LABEL = token<string>('di-test.injection.Label');
    @Injectable()
    class Labeled {
      @Inject(LABEL) accessor label!: string;
    }
    globalContainer.$testOverride(LABEL, { useValue: 'global' });
    expect(new Labeled().label).toBe('global');
  });
});

describe('[6.4] async providers and bootstrap', () => {
  it('[6.4.1] resolves async factories at init, in parallel, after their dependencies', async () => {
    const order: string[] = [];
    const URL = token<string>('di-test.async.Url');
    const CONN = token<string>('di-test.async.Conn');
    const CACHE = token<string>('di-test.async.Cache');
    const c = new Container();
    c.provide(URL, { useValue: 'db://x' });
    c.provide(CONN, {
      useFactory: async (url: string) => {
        order.push('conn');
        return Promise.resolve(`conn(${url})`);
      },
      deps: [URL],
    });
    c.provide(CACHE, {
      useFactory: async (conn: string) => {
        order.push('cache');
        return Promise.resolve(`cache(${conn})`);
      },
      deps: [CONN],
    });
    expect(testTool.codeOf(() => c.get(CACHE))).toBe('leyyo.core.di.not-ready');
    await c.init();
    expect(c.get(CACHE)).toBe('cache(conn(db://x))');
    expect(order).toEqual(['conn', 'cache']);
  });

  it('[6.4.2] collects every failed provider into one error', async () => {
    const A = token<string>('di-test.async.FailA');
    const B = token<string>('di-test.async.FailB');
    const C = token<string>('di-test.async.DependsOnA');
    const c = new Container();
    c.provide(A, { useFactory: () => Promise.reject(new Error('a down')) });
    c.provide(B, { useFactory: () => Promise.reject(new Error('b down')) });
    c.provide(C, { useFactory: (a: string) => a, deps: [A] });
    const error = await testTool.rejectionOf(c.init());
    expect(error).toBeInstanceOf(MultipleError);
    const items = (error as MultipleError).items;
    expect(items).toHaveLength(2);
    expect(items.every((item) => item instanceof ProviderError)).toBe(true);
    expect(items.map((item) => item.message)).toEqual([
      'Provider Token(di-test.async.FailA) could not be resolved',
      'Provider Token(di-test.async.FailB) could not be resolved',
    ]);
  });

  it('[6.4.3] rejects factory dependency cycles before running any factory', async () => {
    const X = token<number>('di-test.async.CycleX');
    const Y = token<number>('di-test.async.CycleY');
    let calls = 0;
    const c = new Container();
    c.provide(X, { useFactory: (y: number) => (calls += y), deps: [Y] });
    c.provide(Y, { useFactory: (x: number) => (calls += x), deps: [X] });
    const error = await testTool.rejectionOf(c.init());
    expect(error).toBeInstanceOf(DeveloperError);
    expect((error as DeveloperError).code).toBe('leyyo.core.di.cycle');
    expect((error as DeveloperError).params['chain']).toEqual([
      'Token(di-test.async.CycleX)',
      'Token(di-test.async.CycleY)',
      'Token(di-test.async.CycleX)',
    ]);
    expect(calls).toBe(0);
  });

  it('[6.4.4] creates eager singletons at init', async () => {
    let created = 0;
    @Injectable({ eager: true })
    class Warm {
      constructor() {
        created += 1;
      }
    }
    const c = new Container({ classes: [Warm] });
    await c.init();
    expect(created).toBe(1);
    expect(c.isResolved(Warm)).toBe(true);
  });

  it('[6.4.5] an async factory cannot be transient', () => {
    const T = token<number>('di-test.async.Transient');
    const c = new Container();
    c.provide(T, { useFactory: () => Promise.resolve(1), scope: 'transient' });
    expect(testTool.codeOf(() => c.get(T))).toBe('leyyo.core.di.async-transient');
  });

  it('[6.4.6] a key provided by a transient class gives a new instance every time', () => {
    abstract class Clock {
      abstract now(): number;
    }
    @Injectable({ provide: Clock, scope: 'transient' })
    class FakeClock extends Clock {
      now(): number {
        return 1;
      }
    }
    const c = new Container({ classes: [FakeClock] });
    expect(c.get(Clock)).not.toBe(c.get(Clock));
  });

  it('[6.4.7] init keeps the scope of a factory dependency and refuses a captured call scope', async () => {
    const MADE = token<object>('di-test.async.Made');
    const USER = token<object>('di-test.async.User');
    const c = new Container();
    c.provide(MADE, { useFactory: () => ({}), scope: 'transient' });
    c.provide(USER, { useFactory: (made: object) => Promise.resolve({ made }), deps: [MADE] });
    await c.init();
    expect(c.get(MADE)).not.toBe(c.get(MADE));
    const noop = (): undefined => undefined;
    const CALL = token<object>('di-test.async.CallScoped');
    const HOLDER = token<object>('di-test.async.Holder');
    const d = new Container();
    d.provide(CALL, {
      useFactory: () => ({ complete: noop, fail: noop, release: noop }),
      scope: 'call',
    });
    d.provide(HOLDER, { useFactory: (call: object) => Promise.resolve({ call }), deps: [CALL] });
    const error = await testTool.rejectionOf(d.init());
    expect(error).toBeInstanceOf(MultipleError);
    expect((error as MultipleError).items.map((e) => (e as DeveloperError).code)).toEqual([
      'leyyo.core.di.call-scope-captured',
    ]);
  });

  it('[6.4.8] an instance a factory made reads its @Inject accessors from that container', () => {
    const NAME = token<string>('di-test.async.Name');
    class Greeter {
      @Inject(NAME) accessor name!: string;
    }
    const GREETER = token<Greeter>('di-test.async.Greeter');
    const c = new Container();
    c.provide(NAME, { useValue: 'own' });
    c.provide(GREETER, { useFactory: () => new Greeter() });
    expect(c.get(GREETER).name).toBe('own');
  });
});

describe('[6.5] fork, order and test helpers', () => {
  it('[6.5.1] fork creates a separate injectable class with its own FQN and instance', () => {
    @Injectable()
    class Client {
      readonly id = Symbol('client');
    }
    const Replica = fork(Client, 'di-test.fork.ReplicaClient');
    const c = new Container({ classes: [Client, Replica] });
    expect(Replica.name).toBe('ReplicaClient');
    expect(getFqn(Replica)).toBe('di-test.fork.ReplicaClient');
    expect(c.get(Replica)).toBeInstanceOf(Client);
    expect(c.get(Replica)).not.toBe(c.get(Client));
  });

  it('[6.5.2] orders keys after their dependencies, also through other keys', () => {
    @Injectable()
    class Db {}
    @Injectable()
    class Repo {
      @Inject(Db) accessor db!: Db;
    }
    @Injectable()
    class Api {
      @Inject(Repo) accessor repo!: Repo;
    }
    const c = new Container({ classes: [Db, Repo, Api] });
    expect(c.order([Api, Db])).toEqual([Db, Api]);
  });

  it('[6.5.3] $testOverride replaces a provider after the lock; $testReset forgets everything', () => {
    const MODE = token<string>('di-test.helpers.Mode');
    const c = new Container();
    c.provide(MODE, { useValue: 'real' });
    c.lock();
    c.$testOverride(MODE, { useValue: 'fake' });
    expect(c.get(MODE)).toBe('fake');
    c.$testReset();
    expect(c.isLocked).toBe(false);
    expect(c.has(MODE)).toBe(false);
  });
});

describe('[6.6] graph', () => {
  it('[6.6.1] emits components dependencies first and finds the cycle path', () => {
    const edges: Record<string, string[]> = { a: ['b'], b: ['c'], c: ['b'], d: [] };
    const edgesOf = (node: string): string[] => edges[node] ?? [];
    const components = stronglyConnected(['a', 'b', 'c', 'd'], edgesOf);
    expect(components).toEqual([['b', 'c'], ['a'], ['d']]);
    expect(cycleIn(['b', 'c'], edgesOf)).toEqual(['b', 'c', 'b']);
    expect(cycleIn(['a'], edgesOf)).toBeUndefined();
    expect(cycleIn(['x'], () => ['x'])).toEqual(['x', 'x']);
  });
});

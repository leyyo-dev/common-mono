import { describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  config,
  Config,
  Container,
  container as globalContainer,
  containerOf,
  cycleIn,
  defineHost,
  DeveloperError,
  fork,
  getFqn,
  Field,
  inject,
  Inject,
  Injectable,
  lazyRef,
  Lifecycle,
  MultipleError,
  OnShutdown,
  ProviderError,
  ProviderTimeoutError,
  Registry,
  stronglyConnected,
  token,
  Token,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

describe('tokens and keys', () => {
  test('[common-t417] a token carries its FQN and is unique', () => {
    const url = token<string>('di-test.tokens.Url');
    assert.ok(url instanceof Token);
    assert.equal(url.fqn, 'di-test.tokens.Url');
    assert.equal(getFqn(url), 'di-test.tokens.Url');
    assert.equal(String(url), 'Token(di-test.tokens.Url)');
    assert.equal(
      testTool.codeOf(() => token('di-test.tokens.Url')),
      'leyyo.core.fqn.duplicated',
    );
  });

  test('[common-t418] rejects a key that is neither a class nor a token', () => {
    const c = new Container();
    assert.equal(
      testTool.codeOf(() => c.get(lazyRef(() => 'x' as unknown as Token<string>))),
      'leyyo.core.di.invalid-key',
    );
  });
});

describe('providers', () => {
  test('[common-t419] provides values, classes and factories', () => {
    class Clock {
      now = 1;
    }
    const PORT = token<number>('di-test.providers.Port');
    const DOUBLE = token<number>('di-test.providers.Double');
    const c = new Container();
    c.provide(PORT, { useValue: 8040 });
    c.provide(Clock, { useClass: Clock });
    c.provide(DOUBLE, { useFactory: (port: number) => port * 2, deps: [PORT] });
    assert.equal(c.get(PORT), 8040);
    assert.ok(c.get(Clock) instanceof Clock);
    assert.equal(c.get(Clock), c.get(Clock));
    assert.equal(c.get(DOUBLE), 16080);
    assert.equal(c.has(PORT), true);
    assert.equal(c.has(token('di-test.providers.Missing')), false);
  });

  test('[common-t420] transient providers create a new instance on every lookup', () => {
    class Job {
      readonly id = Symbol('job');
    }
    const c = new Container();
    c.provide(Job, { useClass: Job, scope: 'transient' });
    assert.notEqual(c.get(Job), c.get(Job));
    assert.equal(c.isResolved(Job), false);
  });

  test('[common-t421] rejects a second provider for the same key', () => {
    const NAME = token<string>('di-test.providers.Name');
    const c = new Container();
    c.provide(NAME, { useValue: 'a' });
    assert.equal(
      testTool.codeOf(() => {
        c.provide(NAME, { useValue: 'b' });
      }),
      'leyyo.core.di.duplicate-provider',
    );
  });

  test('[common-t422] tells which key is missing and who required it', () => {
    const MISSING = token<string>('di-test.providers.Absent');
    @Injectable()
    class Needy {
      readonly value = inject(MISSING);
    }
    const c = new Container({ classes: [Needy] });
    assert.throws(() => c.get(Needy), {
      message: /No provider for Token\(di-test\.providers\.Absent\), required by Needy/,
    });
  });

  test('[common-t423] resolves lazy references when first needed', () => {
    const c = new Container();
    c.provide(Later, { useClass: lazyRef(() => Later) });
    assert.ok(c.get(lazyRef(() => Later)) instanceof Later);
  });

  test('[common-t424] closes provide() after the lock', () => {
    const c = new Container();
    c.lock();
    assert.equal(c.isLocked, true);
    assert.equal(
      testTool.codeOf(() => {
        c.provide(token('di-test.providers.Late'), { useValue: 1 });
      }),
      'leyyo.core.di.locked',
    );
  });

  test('[common-t425] an instance of a library is provided without a module, under a typed token (site card own-instance)', async () => {
    /** Stand-ins for the knex and AWS SDK packages. */
    interface Knex {
      readonly url: string;
      destroy(): Promise<void>;
    }
    const destroyed: string[] = [];
    const knex = (options: { client: string; connection: string }): Knex => ({
      url: options.connection,
      destroy: () => {
        destroyed.push(options.connection);
        return Promise.resolve();
      },
    });
    class S3Client {
      constructor(readonly options: { region: string }) {}
    }
    @Config('velo.orders.Db', { prefix: 'VELO_ORDERS_DB' })
    class DbConfig {
      @Field('leyyo.core.PlainText')
      url = 'postgres://localhost/orders';
    }
    config.load({
      sources: [testTool.source({ VELO_ORDERS_DB_URL: 'postgres://db.local/orders' }, 'env')],
    });
    onTestFinished(() => {
      config.$testReset();
    });
    const own = new Set(['KnexPool', 'OrderRepo']);
    const container = new Container({ classes: (cls) => own.has(cls.name) });

    // leyyo-sample-start: common#1
    const KNEX = token<Knex>('velo.orders.Knex');

    container.provide(KNEX, {
      useFactory: () => knex({ client: 'pg', connection: config.get(DbConfig).url }),
    });
    container.provide(S3Client, { useValue: new S3Client({ region: 'eu-central-1' }) });

    @Injectable()
    class KnexPool {
      @Inject(KNEX)
      accessor db!: Knex;
      @OnShutdown()
      close() {
        return this.db.destroy();
      }
    }
    // leyyo-sample-end

    @Injectable()
    class OrderRepo {
      @Inject(KNEX)
      accessor db!: Knex;
      @Inject(S3Client)
      accessor s3!: S3Client;
    }
    const lifecycle = new Lifecycle({ container, registry: new Registry() });
    await lifecycle.start();
    const repo = container.get(OrderRepo);
    assert.equal(repo.db.url, 'postgres://db.local/orders');
    assert.equal(repo.db, container.get(KnexPool).db);
    assert.equal(repo.s3.options.region, 'eu-central-1');
    // The token is typed: a value of another type does not compile (never run).
    const provideWrong = (): void => {
      // @ts-expect-error a string is not a Knex
      container.provide(KNEX, { useValue: 'postgres://db.local/orders' });
    };
    assert.equal(typeof provideWrong, 'function');
    await lifecycle.stop();
    testMatch.same(destroyed, ['postgres://db.local/orders']);
  });
});

/** Declared after its first use, to test lazyRef. */
class Later {
  readonly kind = 'later';
}

describe('@Injectable and injection', () => {
  test('[common-t426] finds @Injectable classes and injects lazily through accessors', () => {
    let created = 0;
    @Injectable()
    class Repo {
      constructor() {
        created += 1;
      }
    }
    @Injectable()
    class Service {
      @Inject(Repo)
      accessor repo!: Repo;
    }
    const c = new Container({ classes: [Repo, Service] });
    const service = c.get(Service);
    assert.equal(created, 0);
    assert.equal(service.repo, c.get(Repo));
    assert.equal(created, 1);
  });

  test('[common-t427] allows cycles through lazy accessors', () => {
    @Injectable()
    class Left {
      @Inject(lazyRef(() => Right))
      accessor right!: Right;
    }
    @Injectable()
    class Right {
      @Inject(Left)
      accessor left!: Left;
    }
    const c = new Container({ classes: [Left, Right] });
    assert.equal(c.get(Left).right.left, c.get(Left));
  });

  test('[common-t428] inject() resolves at construction and reports a cycle with its chain', () => {
    @Injectable()
    class A {
      readonly b: unknown = inject(lazyRef(() => B));
    }
    @Injectable()
    class B {
      readonly a: unknown = inject(A);
    }
    const c = new Container({ classes: [A, B] });
    assert.throws(() => c.get(A), { message: /Dependency cycle: A → B → A/ });
  });

  test('[common-t429] inject() works only while the container creates an instance', () => {
    assert.equal(
      testTool.codeOf(() => inject(Later)),
      'leyyo.core.di.no-context',
    );
  });

  test('[common-t430] rejects constructors that take parameters', () => {
    @Injectable()
    class WithArgs {
      constructor(readonly name: string) {}
    }
    const c = new Container({ classes: [WithArgs] });
    assert.equal(
      testTool.codeOf(() => c.get(WithArgs)),
      'leyyo.core.di.constructor-params',
    );
  });

  test('[common-t431] an abstract class is provided by the class that declares it', () => {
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
    assert.equal(c.get(Cache).read(), 'memory');
    assert.equal(c.get(Cache), c.get(MemoryCache));
    assert.equal(
      testTool.codeOf(() => {
        c.provide(Cache, { useClass: MemoryCache });
      }),
      'leyyo.core.di.duplicate-provider',
    );
  });

  test('[common-t432] rejects two classes declaring the same abstract key', () => {
    abstract class Store {
      readonly kind = 'store';
    }
    @Injectable({ provide: Store })
    class First extends Store {}
    @Injectable({ provide: Store })
    class Second extends Store {}
    const c = new Container({ classes: [First, Second] });
    assert.equal(
      testTool.codeOf(() => c.get(Store)),
      'leyyo.core.di.duplicate-provider',
    );
  });

  test('[common-t433] an assigned accessor wins over injection', () => {
    @Injectable()
    class Dep {}
    @Injectable()
    class User {
      @Inject(Dep)
      accessor dep!: Dep;
    }
    const c = new Container({ classes: [Dep, User] });
    const user = c.get(User);
    const fake = new Dep();
    user.dep = fake;
    assert.equal(user.dep, fake);
  });

  test('[common-t434] @Inject rejects a value that is not a key', () => {
    assert.equal(
      testTool.codeOf(() => Inject('Repo' as unknown as Token<string>)),
      'leyyo.core.di.invalid-key',
    );
  });

  test('[common-t435] instances created with new resolve from the global container', () => {
    const LABEL = token<string>('di-test.injection.Label');
    @Injectable()
    class Labeled {
      @Inject(LABEL)
      accessor label!: string;
    }
    globalContainer.$testOverride(LABEL, { useValue: 'global' });
    assert.equal(new Labeled().label, 'global');
  });

  test('[common-t436] two services that import each other, with no module; one lazyRef closes the cycle (site card no-modules)', async () => {
    // order.service.ts first: it loads payment.service.ts, whose lazyRef reads OrderService later.
    const { OrderService } = await import('./fixtures/no-modules/order.service.ts');
    const { PaymentService } = await import('./fixtures/no-modules/payment.service.ts');
    const c = new Container({ classes: [OrderService, PaymentService] });
    const orders = c.get(OrderService);
    assert.ok(orders.payments instanceof PaymentService);
    assert.equal(orders.payments.orders, orders);
    assert.equal(c.get(PaymentService).orders.payments, c.get(PaymentService));
  });

  test('[common-t437] inject() needs the class as a value: with import type it does not compile (site card standard-decorators)', async () => {
    const fixture = fileURLToPath(
      new URL('fixtures/standard-decorators/order.service.ts', import.meta.url),
    );
    const { OrderService } = await import('./fixtures/standard-decorators/order.service.ts');
    const { BranchService } = await import('./fixtures/standard-decorators/branch.service.ts');
    const c = new Container({ classes: [OrderService, BranchService] });
    assert.equal(c.get(OrderService).branches, c.get(BranchService));
    // The same file with `import type`: tsc refuses it with TS1361, no decorator flag involved.
    const typeOnly = join(dirname(fixture), 'order-type-only.service.ts');
    const text = readFileSync(fixture, 'utf8').replace(
      'import { BranchService }',
      'import type { BranchService }',
    );
    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      allowImportingTsExtensions: true,
      noEmit: true,
      strict: true,
      skipLibCheck: true,
    };
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, version, ...rest) =>
      name === typeOnly
        ? ts.createSourceFile(name, text, version)
        : getSourceFile(name, version, ...rest);
    const fileExists = host.fileExists.bind(host);
    host.fileExists = (name) => name === typeOnly || fileExists(name);
    const program = ts.createProgram([typeOnly], options, host);
    const codes = program
      .getSemanticDiagnostics(program.getSourceFile(typeOnly))
      .map((d) => d.code);
    testMatch.same(codes, [1361]);
  });
});

describe('async providers and bootstrap', () => {
  test('[common-t438] resolves async factories at init, in parallel, after their dependencies', async () => {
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
    assert.equal(
      testTool.codeOf(() => c.get(CACHE)),
      'leyyo.core.di.not-ready',
    );
    await c.init();
    assert.equal(c.get(CACHE), 'cache(conn(db://x))');
    testMatch.same(order, ['conn', 'cache']);
  });

  test('[common-t439] collects every failed provider into one error', async () => {
    const A = token<string>('di-test.async.FailA');
    const B = token<string>('di-test.async.FailB');
    const C = token<string>('di-test.async.DependsOnA');
    const c = new Container();
    c.provide(A, { useFactory: () => Promise.reject(new Error('a down')) });
    c.provide(B, { useFactory: () => Promise.reject(new Error('b down')) });
    c.provide(C, { useFactory: (a: string) => a, deps: [A] });
    const error = await testTool.rejectionOf(c.init());
    assert.ok(error instanceof MultipleError);
    const items = error.items;
    assert.equal(items.length, 2);
    assert.equal(
      items.every((item) => item instanceof ProviderError),
      true,
    );
    testMatch.same(
      items.map((item) => item.message),
      [
        'Provider Token(di-test.async.FailA) could not be resolved',
        'Provider Token(di-test.async.FailB) could not be resolved',
      ],
    );
  });

  test('[common-t440] rejects factory dependency cycles before running any factory', async () => {
    const X = token<number>('di-test.async.CycleX');
    const Y = token<number>('di-test.async.CycleY');
    let calls = 0;
    const c = new Container();
    c.provide(X, { useFactory: (y: number) => (calls += y), deps: [Y] });
    c.provide(Y, { useFactory: (x: number) => (calls += x), deps: [X] });
    const error = await testTool.rejectionOf(c.init());
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.di.cycle');
    testMatch.same(error.params['chain'], [
      'Token(di-test.async.CycleX)',
      'Token(di-test.async.CycleY)',
      'Token(di-test.async.CycleX)',
    ]);
    assert.equal(calls, 0);
  });

  test('[common-t1329] the fix of a factory cycle drops a dep instead of asking for an accessor', async () => {
    const X = token<number>('di-test.async.FixX');
    const Y = token<number>('di-test.async.FixY');
    const c = new Container();
    c.provide(X, { useFactory: (y: number) => y, deps: [Y] });
    c.provide(Y, { useFactory: (x: number) => x, deps: [X] });
    const error = await testTool.rejectionOf(c.init());
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.di.cycle');
    const fix = String(error.params['fix']);
    assert.ok(!fix.includes('accessor'));
    assert.ok(fix.includes('Remove Token(di-test.async.FixY) from the deps of the factory of'));
    assert.ok(fix.includes('container.get(Token(di-test.async.FixY))'));
    assert.match(error.message, /reading one dependency when it is used$/);
  });

  test('[common-t441] creates eager singletons at init', async () => {
    let created = 0;
    @Injectable({ eager: true })
    class Warm {
      constructor() {
        created += 1;
      }
    }
    const c = new Container({ classes: [Warm] });
    await c.init();
    assert.equal(created, 1);
    assert.equal(c.isResolved(Warm), true);
  });

  test('[common-t442] an async factory cannot be transient', () => {
    const T = token<number>('di-test.async.Transient');
    const c = new Container();
    c.provide(T, { useFactory: () => Promise.resolve(1), scope: 'transient' });
    assert.equal(
      testTool.codeOf(() => c.get(T)),
      'leyyo.core.di.async-transient',
    );
  });

  test('[common-t443] a key provided by a transient class gives a new instance every time', () => {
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
    assert.notEqual(c.get(Clock), c.get(Clock));
  });

  test('[common-t1360] a singleton that takes a call-scoped class by its abstract key is refused, like by the class', () => {
    abstract class UnitOfWork {
      abstract commit(): void;
    }
    @Injectable({ provide: UnitOfWork, scope: 'call' })
    class DbUnitOfWork extends UnitOfWork {
      commit(): void {
        return undefined;
      }

      complete(): void {
        return undefined;
      }

      fail(): void {
        return undefined;
      }

      release(): void {
        return undefined;
      }
    }
    @Injectable()
    class OrderService {
      readonly work = inject(UnitOfWork);
    }
    const c = new Container({ classes: [DbUnitOfWork, OrderService] });
    assert.equal(
      testTool.codeOf(() => c.get(OrderService)),
      'leyyo.core.di.call-scope-captured',
    );
  });

  test('[common-t1375] a key provided with useClass of a call-scoped class takes its scope', () => {
    const WORK = token<object>('di-test.useclass.Work');
    @Injectable({ scope: 'call' })
    class CallWork {
      complete(): void {
        return undefined;
      }

      fail(): void {
        return undefined;
      }

      release(): void {
        return undefined;
      }
    }
    @Injectable()
    class Holder {
      readonly work = inject(WORK);
    }
    const c = new Container({ classes: [Holder] });
    c.provide(WORK, { useClass: CallWork });
    assert.equal(
      testTool.codeOf(() => c.get(Holder)),
      'leyyo.core.di.call-scope-captured',
    );
  });

  test('[common-t444] init keeps the scope of a factory dependency and refuses a captured call scope', async () => {
    const MADE = token<object>('di-test.async.Made');
    const USER = token<object>('di-test.async.User');
    const c = new Container();
    c.provide(MADE, { useFactory: () => ({}), scope: 'transient' });
    c.provide(USER, { useFactory: (made: object) => Promise.resolve({ made }), deps: [MADE] });
    await c.init();
    assert.notEqual(c.get(MADE), c.get(MADE));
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
    assert.ok(error instanceof MultipleError);
    testMatch.same(
      error.items.map((e) => (e as DeveloperError).code),
      ['leyyo.core.di.call-scope-captured'],
    );
  });

  test('[common-t445] an instance a factory made reads its @Inject accessors from that container', () => {
    const NAME = token<string>('di-test.async.Name');
    class Greeter {
      @Inject(NAME)
      accessor name!: string;
    }
    const GREETER = token<Greeter>('di-test.async.Greeter');
    const c = new Container();
    c.provide(NAME, { useValue: 'own' });
    c.provide(GREETER, { useFactory: () => new Greeter() });
    assert.equal(c.get(GREETER).name, 'own');
  });

  test('[common-t446] an async factory that never settles fails init within its time, by its name', async () => {
    const STUCK = token<string>('di-test.async.Stuck');
    const FAST = token<string>('di-test.async.Fast');
    const c = new Container();
    c.provide(STUCK, { useFactory: () => new Promise<string>(() => undefined) });
    c.provide(FAST, { useFactory: () => Promise.resolve('fast') });
    const started = performance.now();
    const error = await testTool.rejectionOf(c.init(undefined, { factoryTimeoutMs: 30 }));
    assert.ok(performance.now() - started < 1000);
    assert.ok(error instanceof MultipleError);
    const [item] = error.items;
    assert.ok(item instanceof ProviderTimeoutError);
    assert.ok(item instanceof ProviderError);
    testMatch.like(item.params, {
      provider: 'Token(di-test.async.Stuck)',
      timeoutMs: 30,
    });
    assert.equal(c.get(FAST), 'fast');
  });

  test('[common-t447] an async value that settles after its time limit is disposed, never stored', async () => {
    const LATE = token<object>('di-test.async.Late');
    let isDisposed = false;
    const late = {
      [Symbol.asyncDispose]: (): Promise<void> => {
        isDisposed = true;
        return Promise.resolve();
      },
    };
    const c = new Container();
    c.provide(LATE, {
      useFactory: () =>
        new Promise<object>((resolve) =>
          setTimeout(() => {
            resolve(late);
          }, 60),
        ),
    });
    const error = await testTool.rejectionOf(c.init(undefined, { factoryTimeoutMs: 20 }));
    assert.ok(error instanceof MultipleError);
    await vi.waitFor(() => {
      assert.ok(isDisposed);
    });
    assert.ok(!c.isResolved(LATE));
  });

  test('[common-t448] an @Inject accessor without a provider fails the start, not its first read', async () => {
    const MAILER = token<string>('di-test.lock.Mailer');
    const ARCHIVE = token<string>('di-test.lock.Archive');
    @Injectable()
    class Templates {
      @Inject(MAILER)
      accessor mailer!: string;
    }
    @Injectable({ eager: true })
    class Notifier {
      @Inject(Templates)
      accessor templates!: Templates;
    }
    // Nothing created reaches it, so its key is not asked for: a later unit may bring it.
    @Injectable()
    class Archiver {
      @Inject(ARCHIVE)
      accessor archive!: string;
    }
    const lifecycle = testTool.lifecycle([Notifier, Templates, Archiver]);
    const error = await testTool.rejectionOf(lifecycle.start());
    testMatch.like(error, {
      code: 'leyyo.core.di.no-provider',
      message:
        'No provider for Token(di-test.lock.Mailer), required by the @Inject accessor Templates.mailer',
      params: {
        key: 'Token(di-test.lock.Mailer)',
        requiredBy: 'Templates',
        accessor: 'Templates.mailer',
      },
    });
    assert.ok(error instanceof DeveloperError);

    const c = new Container({ classes: [Notifier, Templates, Archiver] });
    c.provide(MAILER, { useValue: 'smtp' });
    await c.init();
    c.lock();
    assert.equal(c.get(Notifier).templates.mailer, 'smtp');
  });

  test('[common-t449] the accessors a controller reaches are checked at the start, before any call creates it', async () => {
    const AUDIT = token<string>('di-test.lock.Audit');
    const hostDef = defineHost({ fqn: 'di-test.lock.Controller', context: 'http' });
    const Host = hostDef.factory(() => hostDef.decorate());
    @Injectable()
    class OrderService {
      @Inject(AUDIT)
      accessor audit!: string;
    }
    @Host()
    class OrderController {
      @Inject(OrderService)
      accessor orders!: OrderService;
    }
    const error = await testTool.rejectionOf(
      testTool.lifecycle([OrderController, OrderService]).start(),
    );
    testMatch.like(error, {
      code: 'leyyo.core.di.no-provider',
      params: { requiredBy: 'OrderService', accessor: 'OrderService.audit' },
    });
  });
});

describe('fork, order and test helpers', () => {
  test('[common-t450] fork creates a separate injectable class with its own FQN and instance', () => {
    @Injectable()
    class Client {
      readonly id = Symbol('client');
    }
    const Replica = fork(Client, 'di-test.fork.ReplicaClient');
    const c = new Container({ classes: [Client, Replica] });
    assert.equal(Replica.name, 'ReplicaClient');
    assert.equal(getFqn(Replica), 'di-test.fork.ReplicaClient');
    assert.ok(c.get(Replica) instanceof Client);
    assert.notEqual(c.get(Replica), c.get(Client));
  });

  test('[common-t451] orders keys after their dependencies, also through other keys', () => {
    @Injectable()
    class Db {}
    @Injectable()
    class Repo {
      @Inject(Db)
      accessor db!: Db;
    }
    @Injectable()
    class Api {
      @Inject(Repo)
      accessor repo!: Repo;
    }
    const c = new Container({ classes: [Db, Repo, Api] });
    testMatch.same(c.order([Api, Db]), [Db, Api]);
  });

  test('[common-t452] $testOverride replaces a provider after the lock; $testReset forgets everything', () => {
    const MODE = token<string>('di-test.helpers.Mode');
    // No classes: the lock checks the accessors of every controller it sees (common-t449's).
    const c = new Container({ classes: [] });
    c.provide(MODE, { useValue: 'real' });
    c.lock();
    c.$testOverride(MODE, { useValue: 'fake' });
    assert.equal(c.get(MODE), 'fake');
    c.$testReset();
    assert.equal(c.isLocked, false);
    assert.equal(c.has(MODE), false);
  });

  test('[common-t453] containerOf gives the container that created the instance, the global one for new', () => {
    @Injectable()
    class Host {}
    const own = new Container({ classes: [Host] });
    const instance = own.get(Host);
    assert.equal(containerOf(instance), own);
    assert.equal(containerOf(new Host()), globalContainer);
  });
});

describe('graph', () => {
  test('[common-t454] emits components dependencies first and finds the cycle path', () => {
    const edges: Record<string, string[]> = { a: ['b'], b: ['c'], c: ['b'], d: [] };
    const edgesOf = (node: string): string[] => edges[node] ?? [];
    const components = stronglyConnected(['a', 'b', 'c', 'd'], edgesOf);
    testMatch.same(components, [['b', 'c'], ['a'], ['d']]);
    testMatch.same(cycleIn(['b', 'c'], edgesOf), ['b', 'c', 'b']);
    assert.equal(cycleIn(['a'], edgesOf), undefined);
    testMatch.same(
      cycleIn(['x'], () => ['x']),
      ['x', 'x'],
    );
  });
});

describe('async factories reached through classes (common-147)', () => {
  test('[common-t455] an async factory that needs a class calling inject() on another async factory waits for it', async () => {
    const DB = token<string>('di-test.reach.Db');
    const REPORTS = token<string>('di-test.reach.Reports');
    @Injectable()
    class Repo {
      readonly db = inject(DB);
    }
    const c = new Container({ classes: [Repo] });
    c.provide(DB, {
      useFactory: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return 'db';
      },
    });
    c.provide(REPORTS, {
      useFactory: (repo: Repo) => Promise.resolve(`reports(${repo.db})`),
      deps: [Repo],
    });
    await c.init();
    assert.equal(c.get(REPORTS), 'reports(db)');
  });

  test('[common-t456] a loop of async factories through inject() is a cycle, not not-ready', async () => {
    const A = token<string>('di-test.reach.LoopA');
    const B = token<string>('di-test.reach.LoopB');
    @Injectable()
    class NeedsB {
      readonly b = inject(B);
    }
    @Injectable()
    class NeedsA {
      readonly a = inject(A);
    }
    const c = new Container({ classes: [NeedsA, NeedsB] });
    c.provide(A, { useFactory: async (x: NeedsB) => Promise.resolve(x.b), deps: [NeedsB] });
    c.provide(B, { useFactory: async (x: NeedsA) => Promise.resolve(x.a), deps: [NeedsA] });
    const error = await testTool.rejectionOf(c.init());
    const items = error instanceof MultipleError ? error.items : [error];
    assert.ok(items.length > 0);
    assert.equal(
      items.every((i) => i instanceof DeveloperError && i.code === 'leyyo.core.di.cycle'),
      true,
    );
  });

  test('[common-t457] a failed async factory answers its own error on later reads', async () => {
    const DOWN = token<string>('di-test.reach.Down');
    const c = new Container();
    c.provide(DOWN, { useFactory: () => Promise.reject(new Error('db down')) });
    const error = await testTool.rejectionOf(c.init());
    assert.ok(error instanceof MultipleError);
    const read = testTool.errorOf(() => c.get(DOWN));
    assert.ok(read instanceof ProviderError);
    assert.equal(read, error.items[0]);
  });

  test('[common-t458] inject() in a factory run while a class is constructed is charged to the factory', () => {
    const CLOCK = token<string>('di-test.reach.Clock');
    const STAMP = token<string>('di-test.reach.Stamp');
    @Injectable()
    class Audit {
      readonly stamp = inject(STAMP);
    }
    const c = new Container({ classes: [Audit] });
    c.provide(CLOCK, { useValue: 'now' });
    c.provide(STAMP, { useFactory: () => `stamp(${inject(CLOCK)})` });
    assert.equal(c.get(Audit).stamp, 'stamp(now)');
    // The factory depends on the clock, so the clock comes first; charged to Audit, the factory
    // would have no dependency and keep the order it was given.
    testMatch.same(
      c.order([STAMP, CLOCK]).map((k) => k.fqn),
      ['di-test.reach.Clock', 'di-test.reach.Stamp'],
    );
  });
});

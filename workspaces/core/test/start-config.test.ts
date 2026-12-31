import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseError,
  catalog,
  Container,
  defineUnit,
  Lifecycle,
  registry,
  Config,
  config,
  ConfigLoadError,
  connections,
  DeveloperError,
  StartCheckError,
  variants,
  Field,
  Inject,
  Injectable,
  logger,
  OnBootstrap,
  processHost,
  sourceSettings,
  tasks,
  token,
  type ProcessFatalKind,
  type ProcessHost,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

@Config('start.test.KafkaConfig', { prefix: 'SC_KAFKA', onDemand: true })
class KafkaConfig {
  @Field('leyyo.core.PlainText')
  brokers!: string;
}

@Config('start.test.PostgresConfig', { prefix: 'SC_POSTGRES', onDemand: true })
class PostgresConfig {
  @Field('leyyo.core.PlainText')
  host!: string;
}

@Config('start.test.AppConfig', { prefix: 'SC_APP' })
class AppConfig {
  @Field('leyyo.core.PlainText')
  region!: string;
}

/** The keys a `ConfigLoadError` names, sorted. */
function keysOf(error: unknown): string[] {
  assert.ok(error instanceof ConfigLoadError);
  return error.items.map((i) => String(BaseError.cast(i).params['key'])).sort();
}

/** A driver's setup given a config reference: `.configure(X_CONFIG)` under `name`. */
function configure<C extends object>(own: new () => C, area: string, name = 'main') {
  return sourceSettings.of<C, C>(own, own, { area, name }, 'main');
}

/** A process host that records its exits and hands fatal errors to its listeners. */
function fakeHost() {
  const exits: number[] = [];
  const listeners = new Set<(kind: ProcessFatalKind, error: unknown) => void>();
  const host: ProcessHost = {
    name: 'fake',
    hasSignals: false,
    onSignal: () => () => undefined,
    hasSignalListener: () => false,
    exit: (code) => {
      exits.push(code);
    },
    onFatal: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    uptimeSeconds: () => 0,
  };
  const fire = (error: unknown): void => {
    for (const listener of [...listeners]) {
      listener('exception', error);
    }
  };
  return { host, exits, listeners, fire };
}

/** What the hooks of the classes of common-t1897 and common-t1898 ran on. */
const warmed: unknown[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  config.$testReset();
  connections.$testReset();
  logger.$testReset();
  processHost.$testReset();
  tasks.$testReset();
});

describe('the config of a start', () => {
  test('[common-t1497] the sections of two drivers missing keys are reported together, before a driver opens', async () => {
    const opened: string[] = [];
    const kafka = configure(KafkaConfig, 'broker');
    const postgres = configure(PostgresConfig, 'sql', 'fleet');
    @Injectable()
    class Drivers {
      @OnBootstrap()
      open(): void {
        sourceSettings.read(kafka, { area: 'broker', name: 'main' });
        opened.push('broker');
        sourceSettings.read(postgres, { area: 'sql', name: 'fleet' });
        opened.push('sql');
      }
    }
    config.useSources(testTool.source({ DEPLOY_ENV: 'production' }, 'env'));
    const lifecycle = testTool.lifecycle([Drivers]);
    const error = await testTool.rejectionOf(lifecycle.start());
    testMatch.same(keysOf(error), ['SC_APP_REGION', 'SC_KAFKA_BROKERS', 'SC_POSTGRES_FLEET_HOST']);
    testMatch.same(opened, []);
    assert.equal(lifecycle.state, 'failed');
    // `config.load()` alone never makes a driver's keys required.
    config.load({ sources: [testTool.source({ SC_APP_REGION: 'eu' }, 'env')] });
    assert.equal(config.get(AppConfig).region, 'eu');
  });

  test('[common-t1879] a start whose config fails writes the error to .TODO.md on a developer machine only', async () => {
    const { mkdtempSync, existsSync, readFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const cwd = process.cwd();
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-start-todo-'));
    process.chdir(dir);
    try {
      config.useSources(testTool.source({ IS_LOCAL: 'true' }, 'env'));
      await testTool.rejectionOf(testTool.lifecycle([]).start());
      const text = readFileSync(join(dir, '.TODO.md'), 'utf8');
      assert.match(text, /ConfigLoadError/);
      assert.match(text, /SC_APP_REGION/);
      rmSync(join(dir, '.TODO.md'));
      config.$testReset();
      config.useSources(testTool.source({ IS_LOCAL: 'false' }, 'env'));
      await testTool.rejectionOf(testTool.lifecycle([]).start());
      assert.equal(existsSync(join(dir, '.TODO.md')), false);
    } finally {
      process.chdir(cwd);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('[common-t1767] a start whose config fails names the problems of the class checks too, in one StartCheckError', async () => {
    config.useSources(testTool.source({ DEPLOY_ENV: 'production' }, 'env'));
    vi.spyOn(variants, 'check').mockImplementation(() => {
      throw new DeveloperError('test.start.union', 'a union of DTOs cannot be told apart');
    });
    const lifecycle = testTool.lifecycle([]);
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof StartCheckError);
    assert.equal(error.items.length, 2);
    testMatch.same(keysOf(error.items[0]), ['SC_APP_REGION']);
    assert.equal((error.items[1] as DeveloperError).code, 'test.start.union');
    assert.equal(error.message, 'The start found 2 problems');
    assert.equal(lifecycle.state, 'failed');
    // Without a problem of the classes the config's own error stays as it was.
    vi.restoreAllMocks();
    config.$testReset();
    config.useSources(testTool.source({ DEPLOY_ENV: 'production' }, 'env'));
    const alone = await testTool.rejectionOf(testTool.lifecycle([]).start());
    assert.ok(alone instanceof ConfigLoadError);
  });

  test('[common-t2132] a start whose config fails names every @Inject accessor without a provider too (nvl-1016)', async () => {
    config.useSources(testTool.source({ DEPLOY_ENV: 'production' }, 'env'));
    const MAILER = token<string>('start.test.FailedMailer');
    const CLOCK = token<number>('start.test.FailedClock');
    @Injectable({ eager: true })
    class Letters {
      @Inject(MAILER)
      accessor mailer!: string;
      @Inject(CLOCK)
      accessor clock!: number;
    }
    const error = await testTool.rejectionOf(testTool.lifecycle([Letters]).start());
    assert.ok(error instanceof StartCheckError);
    testMatch.same(keysOf(error.items[0]), ['SC_APP_REGION']);
    testMatch.same(
      error.items
        .slice(1)
        .map((i) => [(i as DeveloperError).code, (i as DeveloperError).params['key']]),
      [
        ['leyyo.core.di.no-provider', 'Token(start.test.FailedMailer)'],
        ['leyyo.core.di.no-provider', 'Token(start.test.FailedClock)'],
      ],
    );
  });

  test('[common-t1897] a hook in a class with no class decorator fails the start, naming the member and where it was written', async () => {
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    class Forgotten {
      @OnBootstrap()
      warmUp(): void {
        warmed.push(this);
      }
    }
    const error = await testTool.rejectionOf(testTool.lifecycle([]).start());
    assert.equal((error as DeveloperError).code, 'leyyo.core.decorator.requires-class');
    assert.match(
      (error as DeveloperError).message,
      /warmUp \((?:.*\/)?test\/start-config\.test\.ts:\d+\)/,
    );
    // A subclass of an injectable class inherits its class decorator: it starts.
    @Injectable()
    class Base {}
    class Child extends Base {
      @OnBootstrap()
      warmUp(): void {
        warmed.push(this);
      }
    }
    config.$testReset();
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    const lifecycle = testTool.lifecycle([]);
    await lifecycle.start();
    assert.equal(lifecycle.state, 'running');
    await lifecycle.stop();
    assert.equal(Forgotten.name + Child.name, 'ForgottenChild');
  });

  test('[common-t1898] a start whose config fails names a hook in a class with no class decorator too, with the hint of the report', async () => {
    config.useSources(testTool.source({ DEPLOY_ENV: 'production' }, 'env'));
    class Forgotten {
      @OnBootstrap()
      warmUp(): void {
        warmed.push(this);
      }
    }
    const error = await testTool.rejectionOf(testTool.lifecycle([]).start());
    assert.ok(error instanceof StartCheckError);
    assert.equal(error.items.length, 2);
    testMatch.same(keysOf(error.items[0]), ['SC_APP_REGION']);
    assert.equal((error.items[1] as DeveloperError).code, 'leyyo.core.decorator.requires-class');
    assert.match(String(error.params['hint']), /each item is a problem/);
    assert.equal(Forgotten.name, 'Forgotten');
  });

  test('[common-t1902] a broken decorator and a missing provider of one start come in one StartCheckError', async () => {
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    const MAILER = token<string>('start.test.Mailer');
    @Injectable({ eager: true })
    class Templates {
      @Inject(MAILER)
      accessor mailer!: string;
    }
    class Forgotten {
      @OnBootstrap()
      warmUp(): void {
        warmed.push(this);
      }
    }
    const error = await testTool.rejectionOf(testTool.lifecycle([Templates]).start());
    assert.ok(error instanceof StartCheckError);
    testMatch.same(
      error.items.map((i) => (i as DeveloperError).code),
      ['leyyo.core.decorator.requires-class', 'leyyo.core.di.no-provider'],
    );
    // One problem alone is thrown as it is.
    config.$testReset();
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    const alone = await testTool.rejectionOf(testTool.lifecycle([Templates]).start());
    assert.equal((alone as DeveloperError).code, 'leyyo.core.di.no-provider');
    assert.equal(Forgotten.name, 'Forgotten');
    // The checks before running are gathered too.
    config.$testReset();
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    // The symbol is replaced for real: the check is internal, and a spy on the sources' copy of it
    // is not the one the bundled dist/ runs.
    const holder = Symbol as { metadata?: symbol | undefined };
    const kept = holder.metadata;
    onTestFinished(() => {
      holder.metadata = kept;
    });
    holder.metadata = Symbol('another library');
    vi.spyOn(variants, 'check').mockImplementation(() => {
      throw new DeveloperError('test.start.union', 'a union of DTOs cannot be told apart');
    });
    const late = await testTool.rejectionOf(testTool.lifecycle([]).start());
    assert.ok(late instanceof StartCheckError);
    testMatch.same(
      late.items.map((i) => (i as DeveloperError).code),
      ['leyyo.core.decorator.metadata-replaced', 'test.start.union'],
    );
  });

  test('[common-t1905] a unit loaded after the start gets the checks of the start: a hook in a class with no class decorator fails its load', async () => {
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    const container = new Container({ classes: [] });
    const lifecycle = new Lifecycle({ container, registry });
    await lifecycle.start();
    defineUnit('starttest.unit.Late', {
      entries: { 'starttest.unit.LateEntry': () => import('./fixtures/unit-late-checks.ts') },
    });
    const error = await testTool.rejectionOf(
      catalog.resolve('starttest.unit.LateEntry', { container, lifecycle }),
    );
    assert.equal((error as DeveloperError).code, 'leyyo.core.decorator.requires-class');
    assert.match((error as DeveloperError).message, /warm \(/);
    await lifecycle.stop();
  });

  test('[common-t1498] a lazy connection joins the pass, also when the config was loaded before the start', async () => {
    const kafka = configure(KafkaConfig, 'broker');
    const postgres = configure(PostgresConfig, 'sql');
    const reads: string[] = [];
    @Injectable()
    class Drivers {
      @OnBootstrap()
      open(): void {
        // An outbound connection left for its first use: its config is still read at start.
        connections.register({
          area: 'broker',
          name: 'main',
          direction: 'outbound',
          open: () => Promise.resolve(),
          unavailable: () => new BaseError('down'),
        });
        reads.push(
          String(Object.keys(sourceSettings.read(kafka, { area: 'broker', name: 'main' }))),
        );
        reads.push(
          String(Object.keys(sourceSettings.read(postgres, { area: 'sql', name: 'main' }))),
        );
      }
    }
    config.load({ sources: [testTool.source({ SC_APP_REGION: 'eu' }, 'env')] });
    const error = await testTool.rejectionOf(testTool.lifecycle([Drivers]).start());
    testMatch.same(keysOf(error), ['SC_KAFKA_BROKERS', 'SC_POSTGRES_HOST']);
    assert.equal(connections.find('broker', 'main'), undefined);
    config.$testReset();
    const again = configure(KafkaConfig, 'broker');
    configure(PostgresConfig, 'sql');
    config.load({
      sources: [
        testTool.source(
          { SC_APP_REGION: 'eu', SC_KAFKA_BROKERS: 'k:9092', SC_POSTGRES_HOST: 'db' },
          'env',
        ),
      ],
    });
    const lifecycle = testTool.lifecycle([Drivers]);
    await lifecycle.start();
    testMatch.same(reads, ['config', 'config']);
    testMatch.like(sourceSettings.read(again, { area: 'broker', name: 'main' }), {
      config: { brokers: 'k:9092' },
    });
    assert.equal(connections.find('broker', 'main')?.isIdle, true);
    await lifecycle.stop();
  });

  test('[common-t1499] a start failing on config is logged and ends the process with code 1 when nothing catches it', async () => {
    const fake = fakeHost();
    processHost.use(fake.host);
    const lines = logger.$testCapture();
    configure(KafkaConfig, 'broker');
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    const error = await testTool.rejectionOf(testTool.lifecycle([]).start());
    testMatch.same(keysOf(error), ['SC_KAFKA_BROKERS']);
    const failed = lines.filter((l) => l.message === 'application start failed');
    assert.equal(failed.length, 1);
    testMatch.like(failed[0], { level: 'error' });
    // Nobody caught it: Node.js reports the rejection as a fatal error, and the process exits.
    assert.equal(fake.listeners.size, 1);
    fake.fire(error);
    testMatch.same(fake.exits, [1]);
    assert.equal(fake.listeners.size, 0);
    // A caller that catches it keeps the process: the watch ends on the next turn.
    config.$testReset();
    configure(KafkaConfig, 'broker');
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }, 'env'));
    await testTool.rejectionOf(testTool.lifecycle([]).start());
    await testTool.settle(5);
    assert.equal(fake.listeners.size, 0);
    testMatch.same(fake.exits, [1]);
  });

  test('[common-t1501] a start failing on config writes its line in text under LOG_FORMAT=text, and under IS_LOCAL', async () => {
    processHost.use(fakeHost().host);
    const written: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((text: unknown) => {
      written.push(String(text));
    });
    configure(KafkaConfig, 'broker');
    config.useSources(testTool.source({ SC_APP_REGION: 'eu', LOG_FORMAT: 'text' }, 'env'));
    await testTool.rejectionOf(testTool.lifecycle([]).start());
    const failed = written.filter((w) => w.includes('application start failed'));
    assert.equal(failed.length, 1);
    const block = failed[0] ?? '';
    // The text writer's block: the head, the error with its group, why and fix with every key.
    assert.match(
      block,
      /^\d{2}:\d{2}:\d{2}\.\d{3} {2}ERROR {2}leyyo\.core\.Lifecycle {2}application start failed/,
    );
    assert.match(
      block,
      /\n {2}leyyo\.core\.ConfigLoadError \[developer\]: Config could not be loaded\n/,
    );
    assert.match(block, /\n {4}hint: {2}The config is checked as a whole at start/);
    assert.match(block, /\n {11}SC_KAFKA_BROKERS: /);
    assert.equal(block.startsWith('{'), false);
    // Without LOG_FORMAT, a developer machine (IS_LOCAL) gets text as the logger would pick it.
    config.$testReset();
    written.length = 0;
    configure(KafkaConfig, 'broker');
    config.useSources(testTool.source({ SC_APP_REGION: 'eu', IS_LOCAL: 'true' }, 'env'));
    await testTool.rejectionOf(testTool.lifecycle([]).start());
    const local = written.find((w) => w.includes('application start failed')) ?? '';
    assert.match(local, /ERROR {2}leyyo\.core\.Lifecycle {2}application start failed/);
    assert.match(local, /\n {11}SC_KAFKA_BROKERS: /);
  });

  test('[common-t1502] a start failing on config writes its line in JSON under LOG_FORMAT=json', async () => {
    processHost.use(fakeHost().host);
    const written: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((text: unknown) => {
      written.push(String(text));
    });
    configure(KafkaConfig, 'broker');
    config.useSources(
      testTool.source({ SC_APP_REGION: 'eu', LOG_FORMAT: 'json', IS_LOCAL: 'true' }, 'env'),
    );
    await testTool.rejectionOf(testTool.lifecycle([]).start());
    const failed = written.filter((w) => w.includes('application start failed'));
    assert.equal(failed.length, 1);
    const line: unknown = JSON.parse(failed[0] ?? '');
    testMatch.like(line, {
      level: 'error',
      message: 'application start failed',
      error: { name: 'leyyo.core.ConfigLoadError', group: 'developer' },
    });
  });
  test('[common-t1536] a config failing inside a hook of a task names its keys in the text line, under the wrapping error', async () => {
    processHost.use(fakeHost().host);
    const written: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((text: unknown) => {
      written.push(String(text));
    });
    @Injectable()
    class Fleet {
      @OnBootstrap()
      open(): void {
        // A section read in a hook, not demanded before the start: its error is wrapped.
        config.get(PostgresConfig);
      }
    }
    tasks.define({ name: 'start-test.fleet', description: 'Fleet', run: () => Promise.resolve() });
    tasks.$testRequest('start-test.fleet', [], true);
    config.useSources(testTool.source({ SC_APP_REGION: 'eu', LOG_FORMAT: 'text' }, 'env'));
    await testTool.rejectionOf(testTool.lifecycle([Fleet]).start());
    const block = written.find((w) => w.includes('task failed')) ?? '';
    assert.match(
      block,
      /\n {2}leyyo\.core\.LifecycleHookError: bootstrap hook Fleet\.open failed\n/,
    );
    assert.match(
      block,
      /\n {2}caused by: leyyo\.core\.ConfigLoadError \[developer\]: Config could not be loaded\n {4}hint: /,
    );
    assert.match(block, /\n {11}SC_POSTGRES_HOST: /);
  });
});

describe('keys a remote source fills later', () => {
  test('[common-t2331] a section that misses only late keys waits; every other problem still fails the load', () => {
    onTestFinished(() => {
      config.$testReset();
    });
    configure(PostgresConfig, 'sql');
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }));
    config.$leyyo.expectLate(['SC_POSTGRES_HOST']);
    config.$leyyo.loadForStart();
    assert.equal(config.get(AppConfig).region, 'eu');
    // Read too early, the key is named and says where its value comes from.
    const early = testTool.errorOf(() => config.get(PostgresConfig));
    testMatch.same(keysOf(early), ['SC_POSTGRES_HOST']);
    assert.match(JSON.stringify((early as ConfigLoadError).items), /remote source is bound/);
    config.$leyyo
      .useChanges()
      .stage('store', { SC_POSTGRES_HOST: 'db' } as never)
      .commit();
    config.$leyyo.endLate();
    assert.equal(config.get(PostgresConfig).host, 'db');

    config.$testReset();
    configure(KafkaConfig, 'broker');
    configure(PostgresConfig, 'sql');
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }));
    config.$leyyo.expectLate(['SC_POSTGRES_HOST']);
    testMatch.same(
      keysOf(
        testTool.errorOf(() => {
          config.$leyyo.loadForStart();
        }),
      ),
      ['SC_KAFKA_BROKERS'],
    );
  });

  test('[common-t2332] endLate fails with every late key no source gave', () => {
    onTestFinished(() => {
      config.$testReset();
    });
    configure(KafkaConfig, 'broker');
    configure(PostgresConfig, 'sql');
    config.useSources(testTool.source({ SC_APP_REGION: 'eu' }));
    config.$leyyo.expectLate(['SC_POSTGRES_HOST', 'SC_KAFKA_BROKERS']);
    config.$leyyo.loadForStart();
    testMatch.same(
      keysOf(
        testTool.errorOf(() => {
          config.$leyyo.endLate();
        }),
      ),
      ['SC_KAFKA_BROKERS', 'SC_POSTGRES_HOST'],
    );
  });

  test('[common-t2333] keyOwner names the field of a key; an unknown key has none', () => {
    onTestFinished(() => {
      config.$testReset();
    });
    testMatch.like(config.$leyyo.keyOwner('SC_POSTGRES_HOST'), {
      cls: PostgresConfig,
      field: 'host',
      isSecret: false,
      isSealed: false,
    });
    assert.equal(config.$leyyo.keyOwner('SC_POSTGRES_HSOT'), undefined);
  });
});

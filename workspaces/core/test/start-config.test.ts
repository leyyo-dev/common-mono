import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseError,
  Config,
  config,
  ConfigLoadError,
  connections,
  Field,
  Injectable,
  logger,
  OnBootstrap,
  processHost,
  sourceSettings,
  type ProcessFatalKind,
  type ProcessHost,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

@Config('start.test.KafkaConfig', { prefix: 'SC_KAFKA', onDemand: true })
class KafkaConfig {
  @Field('leyyo.core.PlainText') brokers!: string;
}

@Config('start.test.PostgresConfig', { prefix: 'SC_POSTGRES', onDemand: true })
class PostgresConfig {
  @Field('leyyo.core.PlainText') host!: string;
}

@Config('start.test.AppConfig', { prefix: 'SC_APP' })
class AppConfig {
  @Field('leyyo.core.PlainText') region!: string;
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

afterEach(() => {
  vi.restoreAllMocks();
  config.$testReset();
  connections.$testReset();
  logger.$testReset();
  processHost.$testReset();
});

describe('the config of a start', () => {
  test('[common-t1497] the sections of two drivers missing keys are reported together, before a driver opens', async () => {
    const opened: string[] = [];
    const kafka = configure(KafkaConfig, 'broker');
    const postgres = configure(PostgresConfig, 'sql', 'fleet');
    @Injectable()
    class Drivers {
      @OnBootstrap() open(): void {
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

  test('[common-t1498] a lazy connection joins the pass, also when the config was loaded before the start', async () => {
    const kafka = configure(KafkaConfig, 'broker');
    const postgres = configure(PostgresConfig, 'sql');
    const reads: string[] = [];
    @Injectable()
    class Drivers {
      @OnBootstrap() open(): void {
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
});

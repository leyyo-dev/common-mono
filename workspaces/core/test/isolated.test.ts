import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  asl,
  AUTH_CLAIMS,
  AUTH_SCHEME,
  AUTH_TOKEN,
  config,
  Container,
  defineAslRules,
  DeveloperError,
  findByFqn,
  isolated,
  IsolatedAbortedError,
  IsolatedTimeoutError,
  IsolatedWorkerError,
  Lifecycle,
  logger,
  metricFactory,
  NotFoundError,
  PERMISSIONS,
  Registry,
  testResets,
  type IsolatedRunOptions,
  type MetricBackend,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import type { Invocation, Invoked } from './fixtures/isolated/invoked.ts';
import type { Plain, Report } from './fixtures/isolated/report.ts';
import { isolatedCtx, Ledger, Period, Stamp, Summary } from './fixtures/isolated/shared.ts';

afterEach(async () => {
  await testResets.$testRun();
});

/**
 * Workers of the tests load the core the test process does: its TypeScript sources, or its bundled
 * dist/ (`npm run test:dist`); the fixtures are TypeScript either way (tsx).
 */
const OPTIONS: IsolatedRunOptions = {
  execArgv:
    process.env['LEYYO_TEST_MODE'] === 'dist'
      ? ['--import', 'tsx']
      : ['--conditions=@leyyo/common-mono', '--import', 'tsx'],
};
const REPORT_URL = new URL('./fixtures/isolated/report.ts', import.meta.url);
const report = isolated.entry<Report>('isolated-test.Report', REPORT_URL);

/** A rule set of the test file only: no module of the worker defines it. */
const mainOnlyCtx = defineAslRules<{ note: string }>('isolated-test.MainOnly', {
  note: 'leyyo.core.PlainText',
});

const loadConfig = (): void => {
  config.load({
    sources: [testTool.source({ IW_REPORT_TITLE: 'Monthly', IW_REPORT_API_KEY: 'k-1' }, 'env')],
  });
};

describe('isolated workers', { timeout: 30_000 }, () => {
  test('[common-t1515] runs a call in a worker with the caller context, the config, DTOs, log lines and metrics', async () => {
    const records = logger.$testCapture();
    const counted: { name: string; labels: unknown }[] = [];
    const backend: MetricBackend = {
      createCounter: (spec) => ({
        inc: (labels) => {
          counted.push({ name: spec.name, labels });
        },
      }),
      createHistogram: () => ({ observe: () => undefined }),
      createGauge: () => ({ inc: () => undefined, dec: () => undefined }),
    };
    metricFactory.use(backend);
    loadConfig();
    const period = Object.assign(new Period(), { month: '2026-11' });
    const { summary, correlationId } = await asl.run('cron', async () => {
      isolatedCtx.set('tenantId', 't-1');
      asl.set(PERMISSIONS, ['reports.read']);
      return {
        summary: await report.run('summarize', [period], OPTIONS),
        correlationId: asl.correlationId,
      };
    });
    assert.ok(summary instanceof Summary);
    testMatch.same(summary, {
      month: '2026-11',
      isPeriod: true,
      isWorker: true,
      kind: 'cron',
      correlationId,
      tenantId: 't-1',
      permissions: ['reports.read'],
      title: 'Monthly',
      hasSecret: true,
      isSecretInEnv: false,
    });
    const line = records.find((r) => r.message === 'summarizing');
    assert.equal(line?.logger, 'isolated-test.Report');
    assert.equal(line.context?.correlationId, correlationId);
    assert.deepEqual(counted, [
      { name: 'isolated_test_runs_total', labels: { method: 'summarize' } },
    ]);
    assert.equal(isolated.isWorker, false);
  });

  test('[common-t1516] an error of the worker is revived as its class, with its params and the stack of the worker', async () => {
    loadConfig();
    const notFound = await report.run('fail', ['not-found'], OPTIONS).then(
      () => undefined,
      (e: unknown) => e,
    );
    assert.ok(notFound instanceof NotFoundError);
    assert.equal(notFound.params['entity'], 'report');
    assert.equal(notFound.params['$status'], 404);
    assert.match(notFound.stack ?? '', /report\.ts/);
    assert.match(notFound.stack ?? '', /<isolated worker> \(isolated-test\.Report\.fail\)/);
    const developer = await report.run('fail', ['developer'], OPTIONS).then(
      () => undefined,
      (e: unknown) => e,
    );
    assert.ok(developer instanceof DeveloperError);
    assert.equal(developer.code, 'isolated-test.report.broken');
    assert.equal(developer.params['part'], 'totals');
  });

  test('[common-t2170] an answer that does not fit its DTO rejects the call, never the process', async () => {
    loadConfig();
    const uncaught: unknown[] = [];
    const onUncaught = (e: unknown): void => {
      uncaught.push(e);
    };
    process.on('uncaughtException', onUncaught);
    try {
      const error = await testTool.rejectionOf(report.run('misfit', [], OPTIONS));
      assert.ok(error instanceof IsolatedWorkerError, String(error));
    } finally {
      process.off('uncaughtException', onUncaught);
    }
    testMatch.same(uncaught, []);
  });

  test('[common-t1517] an abort and a deadline reach the signal of the worker and end the call', async () => {
    const records = logger.$testCapture();
    loadConfig();
    const controller = new AbortController();
    const hanging = report.run('hang', [], { ...OPTIONS, signal: controller.signal });
    await testTool.until(() => isolated.running === 1);
    // The worker is up once it logs its start; an abort before it reaches the call is the same.
    controller.abort();
    await assert.rejects(hanging, IsolatedAbortedError);
    await testTool.until(() => records.find((r) => r.message === 'aborted'), {
      timeoutMs: 10_000,
    });
    await assert.rejects(
      report.run('hang', [], { ...OPTIONS, timeoutMs: 300 }),
      IsolatedTimeoutError,
    );
    await testTool.until(
      () =>
        records.find(
          (r) => r.message === 'aborted' && r.fields?.['reason'] === 'IsolatedTimeoutError',
        ),
      { timeoutMs: 10_000 },
    );
  });

  test('[common-t2228] stopSignal only tells the worker: the call goes on to its answer and the calls it makes are not cut', async () => {
    loadConfig();
    const stop = new AbortController();
    const answer = report.run('finishAfterStop', [], {
      ...OPTIONS,
      abortGraceMs: 20,
      stopSignal: stop.signal,
      onNotice: () => {
        stop.abort();
      },
    });
    testMatch.same(await answer, { isStopped: true, isCut: false });
    // One that stopped before the call began reaches it too.
    testMatch.same(
      await report.run('finishAfterStop', [], {
        ...OPTIONS,
        stopSignal: AbortSignal.abort(),
      }),
      { isStopped: true, isCut: false },
    );
  });

  test('[common-t2229] the deadline of the call cuts the calls the worker makes', async () => {
    const records = logger.$testCapture();
    loadConfig();
    await assert.rejects(
      report.run('waitForCut', [], { ...OPTIONS, timeoutMs: 1_500 }),
      IsolatedTimeoutError,
    );
    const line = await testTool.until(() => records.find((r) => r.message === 'cut'), {
      timeoutMs: 10_000,
    });
    assert.equal(line.fields?.['reason'], 'IsolatedTimeoutError');
  });

  test('[common-t1518] a change of the config on the main thread reaches the worker; the worker cannot change it', async () => {
    const records = logger.$testCapture();
    loadConfig();
    const waiting = report.run('waitForTitle', ['Weekly'], { ...OPTIONS, timeoutMs: 15_000 });
    await testTool.until(() => records.find((r) => r.message === 'waiting for the title'), {
      timeoutMs: 10_000,
    });
    config.$leyyo
      .useChanges()
      .stage('change', { 'isolated.report': { title: 'Weekly' } })
      .commit();
    assert.deepEqual(await waiting, { title: 'Weekly', heard: 'Weekly' });
    assert.equal(await report.run('useSources', [], OPTIONS), 'leyyo.core.config.read-only');
  });

  test('[common-t1697] the main thread never imports the module of an isolated class it runs', async () => {
    loadConfig();
    const period = Object.assign(new Period(), { month: '2026-12' });
    const summary = await asl.run('cron', () => report.run('summarize', [period], OPTIONS));
    assert.equal(summary.isWorker, true);
    // The shared module is imported here, so its classes are known; the isolated class is not.
    assert.equal(findByFqn('isolated-test.Summary'), Summary);
    assert.equal(findByFqn('isolated-test.Report'), undefined);
  });

  test('[common-t1519] refuses a class that is not @Isolated, a missing class and a relative URL', async () => {
    loadConfig();
    const plain = isolated.entry<Plain>('isolated-test.Plain', REPORT_URL);
    const refused = await plain.run('run', [], OPTIONS).then(
      () => undefined,
      (e: unknown) => e,
    );
    assert.ok(refused instanceof DeveloperError);
    assert.equal(refused.code, 'leyyo.core.isolated.not-isolated');
    const missing = await isolated
      .run({ fqn: 'isolated-test.Missing', url: REPORT_URL.href }, 'run', [], OPTIONS)
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    assert.ok(missing instanceof DeveloperError);
    assert.equal(missing.code, 'leyyo.core.isolated.unknown-target');
    assert.throws(
      () => isolated.entry('isolated-test.Report', './report.ts'),
      (e: unknown) => e instanceof DeveloperError && e.code === 'leyyo.core.isolated.invalid-url',
    );
  });

  test('[common-t1528] notices reach the caller, a module that does not export the class is refused, and the stop of the application terminates the workers', async () => {
    loadConfig();
    const notices: unknown[] = [];
    const steps = await report.run('count', [3], {
      ...OPTIONS,
      onNotice: (value) => {
        notices.push(value);
      },
    });
    assert.equal(steps, 3);
    testMatch.same(notices, [
      { current: 1, total: 3 },
      { current: 2, total: 3 },
      { current: 3, total: 3 },
    ]);
    // Outside a worker a notice goes nowhere.
    isolated.notify({ current: 1 });

    // The importer loads the class of the FQN without exporting it: a stale record, a moved class.
    const importer = new URL('./fixtures/isolated/importer.ts', import.meta.url);
    const wrong = await isolated
      .entry<Report>('isolated-test.Report', importer)
      .run('count', [1], OPTIONS)
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    assert.ok(wrong instanceof DeveloperError);
    assert.equal(wrong.code, 'leyyo.core.isolated.wrong-module');

    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    const hanging = report.run('hang', [], OPTIONS).then(
      () => undefined,
      (e: unknown) => e,
    );
    await testTool.until(() => isolated.running === 1);
    await lifecycle.stop();
    assert.equal(isolated.running, 0);
    assert.ok((await hanging) instanceof IsolatedWorkerError);
  });

  test('[common-t1698] an onNotice that throws is logged and never fails the call', async () => {
    loadConfig();
    const records = logger.$testCapture();
    const steps = await report.run('count', [2], {
      ...OPTIONS,
      onNotice: () => {
        throw new Error('progress bar broke');
      },
    });
    assert.equal(steps, 2);
    const failed = records.filter((r) => r.message === 'a notice of an isolated call failed');
    assert.equal(failed.length, 2);
    testMatch.like(failed[0], { level: 'error', error: { message: 'progress bar broke' } });
  });

  test('[common-t1699] a notice sent after the call settled is dropped; the caller never sees it', async () => {
    const records = logger.$testCapture();
    loadConfig();
    const notices: unknown[] = [];
    const controller = new AbortController();
    const hanging = report.run('hang', [], {
      ...OPTIONS,
      signal: controller.signal,
      onNotice: (value) => {
        notices.push(value);
      },
    });
    await testTool.until(() => isolated.running === 1);
    controller.abort();
    await assert.rejects(hanging, IsolatedAbortedError);
    // The worker logs after its notice, so the notice has arrived once the line has.
    await testTool.until(() => records.find((r) => r.message === 'aborted'), {
      timeoutMs: 10_000,
    });
    testMatch.same(notices, []);
  });

  test('[common-t1684] runs a call through the invoker of an area, its measurements batched to the main thread', async () => {
    let counted = 0;
    metricFactory.use({
      createCounter: () => ({
        inc: () => {
          counted++;
        },
      }),
      createHistogram: () => ({ observe: () => undefined }),
      createGauge: () => ({ inc: () => undefined, dec: () => undefined }),
    });
    loadConfig();
    const invoked = isolated.entry<Invoked>(
      'isolated-test.Invoked',
      new URL('./fixtures/isolated/invoked.ts', import.meta.url),
    );
    const { answer, correlationId } = await asl.run('cron', async () => ({
      answer: (await isolated.run({ fqn: invoked.fqn, url: invoked.url }, 'route-key', [21], {
        ...OPTIONS,
        invoker: 'isolated-test.invoke',
      })) as Invocation,
      correlationId: asl.correlationId,
    }));
    testMatch.same(answer, {
      cls: 'Invoked',
      method: 'route-key',
      args: [21],
      isWorker: true,
      correlationId,
      result: 42,
    });
    // The 50 measurements of the call arrived before its answer.
    assert.equal(counted, 50);
  });

  test('[common-t1685] refuses an invoker no module of the worker defines', async () => {
    loadConfig();
    const thrown = await isolated
      .run({ fqn: report.fqn, url: report.url }, 'summarize', [], {
        ...OPTIONS,
        invoker: 'isolated-test.none',
      })
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    assert.ok(thrown instanceof DeveloperError);
    assert.equal(thrown.code, 'leyyo.core.isolated.unknown-invoker');
    // The main thread defines invokers too; another function of a name is refused.
    const invoker = (): undefined => undefined;
    isolated.$leyyo.defineInvoker('isolated-test.main', invoker);
    isolated.$leyyo.defineInvoker('isolated-test.main', invoker);
    assert.equal(isolated.$leyyo.invokerOf('isolated-test.main'), invoker);
    assert.throws(
      () => {
        isolated.$leyyo.defineInvoker('isolated-test.main', () => undefined);
      },
      testMatch.error({ code: 'leyyo.core.isolated.invoker-taken' }),
    );
  });

  test('[common-t1649] a DTO keeps its server-set fields into the worker and back', async () => {
    loadConfig();
    const stamp = Object.assign(new Stamp(), { id: 's-1', createdAt: '2026-12-02', note: '' });
    const back = await report.run('stamp', [stamp], OPTIONS);
    assert.ok(back instanceof Stamp);
    testMatch.same(back, { id: 's-1', createdAt: '2026-12-02', note: 'true:s-1:2026-12-02' });
  });

  test('[common-t1650] the DTOs inside a DTO keep their server-set fields into the worker and back', async () => {
    loadConfig();
    const stampOf = (id: string): Stamp =>
      Object.assign(new Stamp(), { id, createdAt: '2026-12-02', note: id });
    const ledger = Object.assign(new Ledger(), {
      id: 'l-1',
      head: stampOf('s-1'),
      stamps: [stampOf('s-2'), stampOf('s-3')],
    });
    const back = await report.run('ledger', [ledger], OPTIONS);
    assert.ok(back instanceof Ledger);
    assert.ok(back.head instanceof Stamp);
    assert.ok(back.stamps[1] instanceof Stamp);
    assert.equal(back.id, 'l-1');
    // What the worker received, nested too.
    assert.equal(back.head.note, 'l-1,s-1,s-2,s-3');
    testMatch.same(
      back.stamps.map((s) => [s.id, s.createdAt]),
      [
        ['s-2', '2026-12-02'],
        ['s-3', '2026-12-02'],
      ],
    );
  });

  test('[common-t1688] the caller crosses into the worker without its credential, with the context fields that are not propagated', async () => {
    loadConfig();
    const seen = await asl.run('http', async () => {
      asl.set(AUTH_SCHEME, 'jwt');
      asl.set(AUTH_CLAIMS, { sub: 'u-1' });
      asl.set(AUTH_TOKEN, 'eyJ.secret.token');
      isolatedCtx.set('userId', 'u-1');
      return report.run('caller', [], OPTIONS);
    });
    testMatch.same(seen, {
      scheme: 'jwt',
      claims: { sub: 'u-1' },
      hasToken: false,
      userId: 'u-1',
      handover: undefined,
    });
  });

  test('[common-t1700] a context field whose rule set the worker never loads is left out there; the call runs', async () => {
    loadConfig();
    const seen = await asl.run('http', async () => {
      mainOnlyCtx.set('note', 'main thread only');
      isolatedCtx.set('userId', 'u-2');
      return report.run('caller', [], OPTIONS);
    });
    testMatch.like(seen, { userId: 'u-2', hasToken: false });
  });

  test('[common-t1701] the environment of a worker has no secret and no task request of the main thread', async () => {
    vi.stubEnv('LEYYO_TASK', 'reports.rebuild');
    vi.stubEnv('LEYYO_TASK_ARGS', '[]');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    loadConfig();
    const period = Object.assign(new Period(), { month: '2026-12' });
    const summary = await asl.run('cron', () => report.run('summarize', [period], OPTIONS));
    testMatch.like(summary, { hasSecret: true, isSecretInEnv: false });
    assert.equal(await report.run('hasTaskEnv', [], OPTIONS), false);
  });

  test('[common-t1702] the worker logs its start and stop at debug and never prints the config again', async () => {
    config.load({
      sources: [
        testTool.source(
          { IW_REPORT_TITLE: 'Monthly', IW_REPORT_API_KEY: 'k-1', LOG_LEVEL: 'debug' },
          'env',
        ),
      ],
    });
    const records = logger.$testCapture();
    assert.equal(await report.run('count', [1], OPTIONS), 1);
    await testTool.until(() => records.find((r) => r.message === 'isolated worker stopped'));
    testMatch.like(
      records.filter((r) => r.message.startsWith('isolated worker st')),
      [{ level: 'debug' }, { level: 'debug' }],
    );
    assert.equal(
      records.some((r) => r.message === 'config loaded'),
      false,
    );
  });

  test('[common-t1689] a handover of an area reaches the worker, one of another function under the name is refused', async () => {
    loadConfig();
    const make = (): unknown => ({ answers: ['hasPermission'] });
    isolated.$leyyo.defineHandover('isolated-test.area', make);
    // The same function again is the module loaded twice.
    isolated.$leyyo.defineHandover('isolated-test.area', make);
    assert.throws(
      () => {
        isolated.$leyyo.defineHandover('isolated-test.area', () => ({}));
      },
      testMatch.error({ code: 'leyyo.core.isolated.handover-taken' }),
    );
    const seen = await report.run('caller', [], OPTIONS);
    testMatch.like(seen, { handover: { answers: ['hasPermission'] } });
    // The main thread was handed nothing.
    assert.equal(isolated.$leyyo.handoverOf('isolated-test.area'), undefined);
  });
});

const OPTIONS_CALL = fileURLToPath(new URL('./fixtures/isolated/options-call.ts', import.meta.url));

/**
 * What `Report.options` answers in a worker of a process of its own, started with `flags`, whose
 * call gives no `execArgv` option.
 */
async function optionsOf(
  flags: readonly string[],
): Promise<{ execArgv: string[]; hasGc: boolean }> {
  const { stdout } = await promisify(execFile)(process.execPath, [...flags, OPTIONS_CALL], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, IW_REPORT_API_KEY: 'k-1' },
    encoding: 'utf8',
  });
  return JSON.parse(stdout) as { execArgv: string[]; hasGc: boolean };
}

describe('isolated workers without execArgv', { timeout: 30_000 }, () => {
  const loaders = OPTIONS.execArgv ?? [];

  test('[common-t1666] a worker inherits the loaders of its process (tsx, --conditions)', async () => {
    const answer = await optionsOf(loaders);
    assert.deepEqual(answer, { execArgv: [...loaders], hasGc: false });
  });

  test('[common-t1667] a call in a process started with --expose-gc succeeds and its worker has gc', async () => {
    const answer = await optionsOf(['--expose-gc', ...loaders]);
    assert.deepEqual(answer, { execArgv: ['--expose-gc', ...loaders], hasGc: true });
  });
});

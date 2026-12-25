import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  backgroundWork,
  DeveloperError,
  isolateBackgroundWorkHost,
  logger,
  nodeBackgroundWorkHost,
  scheduledRounds,
  testResets,
  type ScheduledTick,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  vi.useRealTimers();
  await testResets.$testRun();
});

describe('background work', () => {
  test('[common-t1884] a loop or a try with isPending counts its running run in pending; without it, not', async () => {
    vi.useFakeTimers();
    const ends: (() => void)[] = [];
    const run = (): Promise<void> =>
      new Promise<void>((resolve) => {
        ends.push(resolve);
      });
    const stopCounted = backgroundWork.every('test.counted', 1000, run, { isPending: true });
    const stopPlain = backgroundWork.every('test.plain', 1000, run);
    const cancel = backgroundWork.retryLater('test.try', 1000, run, { isPending: true });
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(ends.length, 3);
    // The counted loop and the counted try; the plain loop is not.
    assert.equal(backgroundWork.pending, 2);
    for (const end of ends) {
      end();
    }
    await backgroundWork.settle();
    assert.equal(backgroundWork.pending, 0);
    stopCounted();
    stopPlain();
    cancel();
  });

  test('[common-t1542] on Node.js a loop runs on its timer and skips a turn while its last run goes on, a retry can be cancelled, and failures are logged with their name', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    assert.equal(backgroundWork.host, nodeBackgroundWorkHost);
    let runs = 0;
    let release: (() => void) | undefined;
    const stop = backgroundWork.every('test.loop', 1000, () => {
      runs += 1;
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(runs, 1);
    // The first run has not ended: the next turn is skipped.
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(runs, 1);
    release?.();
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(runs, 2);
    stop();
    release?.();
    await vi.advanceTimersByTimeAsync(5000);
    assert.equal(runs, 2);

    let tried = 0;
    const cancel = backgroundWork.retryLater('test.cancelled', 500, () => {
      tried += 1;
    });
    cancel();
    backgroundWork.retryLater('test.retry', 500, () => {
      throw new Error('boom');
    });
    await vi.advanceTimersByTimeAsync(500);
    assert.equal(tried, 0);
    vi.useRealTimers();

    backgroundWork.defer(Promise.reject(new Error('late')));
    const failed = await testTool.until(() =>
      lines.length >= 2 ? lines.filter((l) => l.logger === 'leyyo.core.BackgroundWork') : undefined,
    );
    testMatch.same(
      failed.map((l) => [l.level, l.message, l.fields?.['name'], l.error?.message]),
      [
        ['error', 'planned retry failed', 'test.retry', 'boom'],
        ['error', 'deferred work failed', undefined, 'late'],
      ],
    );
  });

  test('[common-t1543] work deferred in a call goes to the waitUntil its context was opened with, also from a fork; outside such a call to the host', async () => {
    const kept: Promise<unknown>[] = [];
    const waitUntil = (work: Promise<unknown>): void => {
      kept.push(work);
    };
    const lines = logger.$testCapture();
    await asl.run(
      'http',
      async () => {
        assert.equal(asl.waitUntil, waitUntil);
        asl.defer(Promise.resolve(1));
        await asl.fork('event', async () => {
          backgroundWork.defer(Promise.reject(new Error('in fork')));
          await Promise.resolve();
        });
      },
      { waitUntil },
    );
    assert.equal(kept.length, 2);
    // The platform gets work that never rejects; its failure is logged.
    const settled = await Promise.allSettled(kept);
    testMatch.same(
      settled.map((s) => s.status),
      ['fulfilled', 'fulfilled'],
    );
    assert.equal(lines.filter((l) => l.message === 'deferred work failed').length, 1);

    asl.run('http', () => {
      assert.equal(asl.waitUntil, undefined);
      asl.defer(Promise.resolve());
    });
    assert.equal(kept.length, 2);

    // A platform that refuses (the call ended) leaves the work to the host.
    await asl.run(
      'http',
      async () => {
        backgroundWork.defer(Promise.resolve());
        await Promise.resolve();
      },
      {
        waitUntil: () => {
          throw new Error('the call has ended');
        },
      },
    );
    await testTool.until(() =>
      lines.some((l) => l.message === 'the waitUntil of the call refused deferred work'),
    );
  });

  test('[common-t1544] on an isolate the loops and retries wait for runDue: a retry runs once, a loop keeps its interval from the run, a stopped one never runs', async () => {
    backgroundWork.use(isolateBackgroundWorkHost);
    const now = Date.now();
    const seen: string[] = [];
    backgroundWork.every('test.loop', 1000, () => {
      seen.push('loop');
    });
    const stop = backgroundWork.every('test.stopped', 1000, () => {
      seen.push('stopped');
    });
    stop();
    backgroundWork.retryLater('test.retry', 3000, async () => {
      await Promise.resolve();
      seen.push('retry');
    });
    await backgroundWork.runDue(new Date(now + 500));
    testMatch.same(seen, []);
    await backgroundWork.runDue(new Date(now + 3500));
    testMatch.same(seen, ['loop', 'retry']);
    // The loop is due again a second after the run, the retry never again.
    await backgroundWork.runDue(new Date(now + 4000));
    testMatch.same(seen, ['loop', 'retry']);
    await backgroundWork.runDue(new Date(now + 4600));
    testMatch.same(seen, ['loop', 'retry', 'loop']);
    // The Node.js host runs nothing at runDue: its timers do.
    backgroundWork.use(nodeBackgroundWorkHost);
    await backgroundWork.runDue(new Date(now + 100_000));
    testMatch.same(seen, ['loop', 'retry', 'loop']);
  });
});

describe('scheduled rounds', () => {
  test('[common-t1545] a tick runs every round in a cron context of its own with the tick and the waitUntil, reports a failed round while the others go on, runs the due background work, and refuses a name twice', async () => {
    const lines = logger.$testCapture();
    backgroundWork.use(isolateBackgroundWorkHost);
    let looped = 0;
    backgroundWork.every('test.loop', 10, () => {
      looped += 1;
    });
    const ticks: ScheduledTick[] = [];
    const contexts: (string | undefined)[] = [];
    const kept: Promise<unknown>[] = [];
    scheduledRounds.add('test.scheduler', (tick) => {
      ticks.push(tick);
      contexts.push(asl.kind);
      asl.defer(Promise.resolve());
    });
    scheduledRounds.add('test.failing', () => {
      throw new Error('round down');
    });
    const remove = scheduledRounds.add('test.removed', () => {
      contexts.push('removed');
    });
    remove();
    testMatch.same(scheduledRounds.names, ['test.scheduler', 'test.failing']);
    assert.equal(
      testTool.codeOf(() => scheduledRounds.add('test.scheduler', () => undefined)),
      'leyyo.core.scheduled.repeated',
    );
    assert.ok(
      testTool.errorOf(() =>
        scheduledRounds.add('leyyo.core.background-work', () => undefined),
      ) instanceof DeveloperError,
    );

    const at = new Date(Date.now() + 60_000);
    const deadline = new Date(at.getTime() + 30_000);
    const report = await scheduledRounds.run({
      at,
      cron: '*/5 * * * *',
      deadline,
      waitUntil: (work) => {
        kept.push(work);
      },
    });
    testMatch.same(ticks, [{ at, cron: '*/5 * * * *', deadline }]);
    testMatch.same(contexts, ['cron']);
    assert.equal(kept.length, 1);
    assert.equal(looped, 1);
    assert.equal(report.isOk, false);
    testMatch.same(
      report.rounds.map((r) => [r.name, r.isOk]),
      [
        ['leyyo.core.background-work', true],
        ['test.scheduler', true],
        ['test.failing', false],
      ],
    );
    const failed = lines.find((l) => l.message === 'scheduled round failed');
    assert.equal(failed?.fields?.['name'], 'test.failing');
    assert.equal(failed.error?.message, 'round down');

    const plain = await scheduledRounds.run();
    assert.equal(plain.tick.cron, undefined);
    assert.equal(plain.rounds.length, 3);
  });
});

describe('pending deferred work', () => {
  test('[common-t1553] pending counts the deferred work until it settles, on the host and in a waitUntil alike, follows it with the background_work_pending gauge, and settle waits for the work deferred meanwhile', async () => {
    const infra = testTool.infra();
    assert.equal(backgroundWork.pending, 0);
    await backgroundWork.settle();
    let releaseFirst: (() => void) | undefined;
    backgroundWork.defer(
      new Promise<void>((resolve) => {
        releaseFirst = resolve;
      }),
    );
    let failSecond: ((e: unknown) => void) | undefined;
    const kept: Promise<unknown>[] = [];
    asl.run(
      'http',
      () => {
        asl.defer(
          new Promise<void>((_resolve, reject) => {
            failSecond = reject;
          }),
        );
      },
      {
        waitUntil: (work) => {
          kept.push(work);
        },
      },
    );
    assert.equal(kept.length, 1);
    assert.equal(backgroundWork.pending, 2);
    let isSettled = false;
    const settling = backgroundWork.settle().then(() => {
      isSettled = true;
    });
    releaseFirst?.();
    await testTool.until(() => backgroundWork.pending === 1);
    // Work deferred while settle waits is waited for too.
    let releaseThird: (() => void) | undefined;
    backgroundWork.defer(
      new Promise<void>((resolve) => {
        releaseThird = resolve;
      }),
    );
    failSecond?.(new Error('late'));
    await testTool.until(() => backgroundWork.pending === 1);
    assert.equal(isSettled, false);
    releaseThird?.();
    await settling;
    assert.equal(backgroundWork.pending, 0);
    const gauge = infra.metrics.get('background_work_pending');
    assert.ok(gauge !== undefined);
    assert.equal(gauge.kind, 'gauge');
    testMatch.same(
      gauge.calls.map((c) => `${c.op} ${String(c.value)}`),
      ['inc 1', 'inc 1', 'dec 1', 'inc 1', 'dec 1', 'dec 1'],
    );
  });
  test('[common-t1712] settleWithin waits for the deferred work at most its limit and says whether it settled', async () => {
    assert.equal(await backgroundWork.settleWithin(0), true);
    let finish!: () => void;
    backgroundWork.defer(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    assert.equal(await backgroundWork.settleWithin(0), false);
    assert.equal(await backgroundWork.settleWithin(20), false);
    assert.equal(backgroundWork.pending, 1);
    setTimeout(finish, 10);
    assert.equal(await backgroundWork.settleWithin(1000), true);
    assert.equal(backgroundWork.pending, 0);
  });
  test('[common-t1713] a context opened inside another keeps its waitUntil, unless it gives its own', async () => {
    const outer: Promise<unknown>[] = [];
    const own: Promise<unknown>[] = [];
    asl.run(
      'http',
      () => {
        asl.run('http', () => {
          asl.defer(Promise.resolve('inner'));
        });
        asl.run(
          'http',
          () => {
            asl.defer(Promise.resolve('own'));
          },
          { waitUntil: (work) => own.push(work) },
        );
      },
      { waitUntil: (work) => outer.push(work) },
    );
    assert.equal(outer.length, 1);
    assert.equal(own.length, 1);
    await backgroundWork.settle();
  });

  test('[common-t2159] a wait above the longest timer of Node.js does not run at once', async () => {
    let runs = 0;
    const run = (): void => {
      runs += 1;
    };
    const stops = [
      backgroundWork.every('test.Long.every', 2 ** 31, run),
      backgroundWork.retryLater('test.Long.retry', 2 ** 31, run),
    ];
    await new Promise((resolve) => setTimeout(resolve, 30));
    for (const stop of stops) {
      stop();
    }
    assert.equal(runs, 0);
  });
});

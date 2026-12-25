import {
  asl,
  AUTH_CLAIMS,
  AUTH_SCHEME,
  AUTH_TOKEN,
  callSignal,
  config,
  DeveloperError,
  Fqn,
  Injectable,
  Isolated,
  isolated,
  logger,
  metricFactory,
  NotFoundError,
  OnConfigChange,
  PERMISSIONS,
} from '@leyyo/core';
import { isolatedCtx, Ledger, Period, ReportConfig, Stamp, Summary } from './shared.ts';

const log = logger.named('isolated-test.Report');
const runs = metricFactory.createCounter({
  name: 'isolated_test_runs_total',
  help: 'Runs of the isolated report',
  labelNames: ['method'],
});

/** The class the tests run in workers. */
@Isolated()
@Injectable()
@Fqn('isolated-test.Report')
export class Report {
  private _heard: string | undefined;

  /** What the worker sees of the call, as a DTO. */
  summarize(period: Period): Summary {
    runs.inc({ method: 'summarize' });
    log.info('summarizing', { month: period.month });
    const report = config.get(ReportConfig);
    return Object.assign(new Summary(), {
      month: period.month,
      isPeriod: period instanceof Period,
      isWorker: isolated.isWorker,
      kind: asl.kind ?? '',
      correlationId: asl.correlationId,
      tenantId: isolatedCtx.tenantId ?? '',
      permissions: [...(asl.find(PERMISSIONS) ?? [])],
      title: report.title,
      hasSecret: report.apiKey === 'k-1',
      isSecretInEnv: process.env['IW_REPORT_API_KEY'] !== undefined,
    });
  }

  /** What the worker sees of the caller and what the main thread handed it. */
  caller(): {
    scheme: string | undefined;
    claims: unknown;
    hasToken: boolean;
    userId: string | undefined;
    handover: unknown;
  } {
    return {
      scheme: asl.find(AUTH_SCHEME),
      claims: asl.find(AUTH_CLAIMS),
      hasToken: asl.find(AUTH_TOKEN) !== undefined,
      userId: isolatedCtx.userId,
      handover: isolated.$leyyo.handoverOf('isolated-test.area'),
    };
  }

  /** A summary whose month is no text. */
  misfit(): Summary {
    return Object.assign(new Summary(), { month: { broken: true } });
  }

  /** The stamp back, with a note of the server-set fields the worker received. */
  stamp(stamp: Stamp): Stamp {
    return Object.assign(new Stamp(), stamp, {
      note: `${String(stamp instanceof Stamp)}:${stamp.id}:${stamp.createdAt}`,
    });
  }

  /** The ledger back, with a note of the server-set fields the worker received, nested too. */
  ledger(ledger: Ledger): Ledger {
    const ids = [ledger.id, ledger.head.id, ...ledger.stamps.map((s) => s.id)].join(',');
    return Object.assign(new Ledger(), ledger, {
      head: Object.assign(new Stamp(), ledger.head, { note: ids }),
    });
  }

  /** Throws an error of the kind asked for. */
  fail(kind: string): never {
    if (kind === 'developer') {
      throw new DeveloperError('isolated-test.report.broken', { part: 'totals' });
    }
    throw new NotFoundError({ entity: 'report', id: '7' });
  }

  /** Waits for the abort of its call, sends a notice after it and logs it. */
  async hang(): Promise<void> {
    const signal = isolated.signal;
    await new Promise<void>((resolve) => {
      signal?.addEventListener('abort', () => {
        const reason: unknown = signal.reason;
        // Too late: the call has settled, so the caller never gets it.
        isolated.notify({ isAfterAbort: true });
        log.info('aborted', { reason: reason instanceof Error ? reason.name : String(reason) });
        resolve();
      });
    });
  }

  /** Waits for its stop, then ends its work; tells whether the calls it makes were cut meanwhile. */
  async finishAfterStop(): Promise<{ isStopped: boolean; isCut: boolean | undefined }> {
    const signal = isolated.signal;
    isolated.notify('waiting');
    await new Promise<void>((resolve) => {
      if (signal?.aborted === true) {
        resolve();
        return;
      }
      signal?.addEventListener('abort', () => {
        resolve();
      });
    });
    // Longer than `abortGraceMs` of the test: a worker that was aborted is terminated by then.
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { isStopped: signal?.aborted === true, isCut: callSignal.signal?.aborted };
  }

  /** The reason the calls it makes are cut for, logged. */
  async waitForCut(): Promise<void> {
    const cut = callSignal.signal;
    await new Promise<void>((resolve) => {
      cut?.addEventListener('abort', () => {
        const reason: unknown = cut.reason;
        log.info('cut', { reason: reason instanceof Error ? reason.name : String(reason) });
        resolve();
      });
    });
  }

  /** Whether the environment of the worker carries the request of a `leyyo run` task. */
  hasTaskEnv(): boolean {
    return process.env['LEYYO_TASK'] !== undefined || process.env['LEYYO_TASK_ARGS'] !== undefined;
  }

  /** The Node.js options of the worker and whether `--expose-gc` reached it. */
  options(): { execArgv: string[]; hasGc: boolean } {
    return { execArgv: [...process.execArgv], hasGc: typeof globalThis.gc === 'function' };
  }

  /** Notifies the caller of each step, then answers how many it sent. */
  count(steps: number): number {
    for (let step = 1; step <= steps; step++) {
      isolated.notify({ current: step, total: steps });
    }
    return steps;
  }

  /** Waits until the title of the config is `expected`, as a change on the main thread sets it. */
  async waitForTitle(expected: string): Promise<{ title: string; heard: string | undefined }> {
    log.info('waiting for the title');
    while (config.get(ReportConfig).title !== expected && isolated.signal?.aborted !== true) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return { title: config.get(ReportConfig).title, heard: this._heard };
  }

  /** The key of the error of an own config source in the worker. */
  useSources(): string {
    try {
      config.useSources();
      return 'accepted';
    } catch (e) {
      return e instanceof DeveloperError ? e.code : 'other';
    }
  }

  @OnConfigChange(ReportConfig, 'title')
  titleChanged(next: unknown): void {
    this._heard = String(next);
  }
}

/** A class without `@Isolated`: no worker runs it. */
@Fqn('isolated-test.Plain')
export class Plain {
  run(): string {
    return 'ran';
  }
}

import { asl } from '../asl/asl.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { logger } from '../log/logger.ts';
import { backgroundWork } from './background-work.ts';

const log = logger.named('leyyo.core.ScheduledRounds');

/** The name of the round that runs the due loops and retries of `backgroundWork`. */
const BACKGROUND_ROUND = 'leyyo.core.background-work';

/** One tick of a platform cron, as every round gets it. */
export interface ScheduledTick {
  /** The time the platform planned the tick for (Workers: `controller.scheduledTime`). */
  readonly at: Date;
  /** The pattern of the trigger that fired (`*\/5 * * * *`), when the platform gives it. */
  readonly cron: string | undefined;
  /** When the platform ends the invocation, when known; a round stops starting work after it. */
  readonly deadline: Date | undefined;
}

/** What a platform cron gives `scheduledRounds.run`. */
export interface ScheduledInput {
  /** The time of the tick; now by default. */
  readonly at?: Date;
  /** The pattern of the trigger that fired, when the platform gives it. */
  readonly cron?: string;
  /** When the platform ends the invocation (its time limit), when known. */
  readonly deadline?: Date;
  /**
   * The platform's `waitUntil` of the invocation (Workers: `ctx.waitUntil.bind(ctx)`): the work
   * the rounds defer is handed to it.
   */
  readonly waitUntil?: (work: Promise<unknown>) => void;
}

/** A round: the work a package does at every tick (`scheduler.runTick`, `delayedJobs.tick`). */
export type ScheduledRound = (tick: ScheduledTick) => unknown;

/** How one round of a tick ended. */
export interface ScheduledRoundResult {
  /** The name the round was added with. */
  readonly name: string;
  readonly isOk: boolean;
  /** Its error, when it failed (logged too). */
  readonly error?: unknown;
  readonly durationMs: number;
}

/** What a tick did: the tick and every round's end. */
export interface ScheduledReport {
  readonly tick: ScheduledTick;
  /** Whether every round ended without an error. */
  readonly isOk: boolean;
  readonly rounds: readonly ScheduledRoundResult[];
}

/**
 * The "scheduled" entry point of the application: where a platform cron (a Cloudflare Workers
 * `scheduled` handler, a Kubernetes CronJob, Vercel Cron) hands its tick, so the work that runs on
 * timers on Node.js runs without one. Packages add their rounds at bootstrap
 * (`scheduledRounds.add('leyyo.scheduler', (tick) => scheduler.runTick(tick.at, tick.cron))`);
 * the platform calls `scheduledRounds.run({ at, cron })`. The due loops and retries of
 * `backgroundWork` always run too.
 */
export interface ScheduledRounds {
  /** The names of the rounds added, in the order they were added. */
  readonly names: readonly string[];
  /**
   * Adds a round, run at every tick. Returns a function that removes it.
   * @param name What it is, unique: `leyyo.scheduler`, `leyyo.delayed`, `com.acme.reports`.
   * @throws {DeveloperError} `leyyo.core.scheduled.repeated` for a name added already.
   */
  add(name: string, round: ScheduledRound): () => void;
  /**
   * Runs a tick: every round at once, each in a `cron` context of its own (with the `waitUntil`
   * given), and the due work of `backgroundWork`. A round that fails is logged and reported; the
   * others go on. Resolves when every round ended; never rejects.
   */
  run(input?: ScheduledInput): Promise<ScheduledReport>;
  /** Forgets every round. Only for tests. */
  $testReset(): void;
}

class ScheduledRoundsImpl implements ScheduledRounds {
  private readonly _rounds = new Map<string, ScheduledRound>();

  get names(): readonly string[] {
    return [...this._rounds.keys()];
  }

  add(name: string, round: ScheduledRound): () => void {
    if (this._rounds.has(name) || name === BACKGROUND_ROUND) {
      throw new DeveloperError(
        'leyyo.core.scheduled.repeated',
        `A scheduled round named ${name} is added already`,
        {
          name,
          hint: 'A tick runs every round once; two rounds of one name would be told apart neither in the report nor in the log.',
          fix: `Add the round once, at bootstrap, or give the second one a name of its own.`,
        },
      );
    }
    this._rounds.set(name, round);
    return () => {
      if (this._rounds.get(name) === round) {
        this._rounds.delete(name);
      }
    };
  }

  async run(input: ScheduledInput = {}): Promise<ScheduledReport> {
    const tick: ScheduledTick = Object.freeze({
      at: input.at ?? new Date(),
      cron: input.cron,
      deadline: input.deadline,
    });
    const rounds: [string, ScheduledRound][] = [
      [BACKGROUND_ROUND, (t) => backgroundWork.runDue(t.at)],
      ...this._rounds,
    ];
    const results = await Promise.all(
      rounds.map(([name, round]) => this._runRound(name, round, tick, input.waitUntil)),
    );
    return { tick, isOk: results.every((r) => r.isOk), rounds: results };
  }

  $testReset(): void {
    this._rounds.clear();
  }

  private _runRound(
    name: string,
    round: ScheduledRound,
    tick: ScheduledTick,
    waitUntil: ((work: Promise<unknown>) => void) | undefined,
  ): Promise<ScheduledRoundResult> {
    const started = performance.now();
    const options = waitUntil === undefined ? {} : { waitUntil };
    return asl.run(
      'cron',
      async (): Promise<ScheduledRoundResult> => {
        try {
          await round(tick);
          return { name, isOk: true, durationMs: performance.now() - started };
        } catch (e) {
          log.error('scheduled round failed', e, { name, at: tick.at.toISOString() });
          return { name, isOk: false, error: e, durationMs: performance.now() - started };
        }
      },
      options,
    );
  }
}

/**
 * The "scheduled" entry point a platform cron calls: `scheduledRounds.add(name, round)` at
 * bootstrap, `scheduledRounds.run({ at, cron, deadline, waitUntil })` at every tick.
 */
export const scheduledRounds: ScheduledRounds = new ScheduledRoundsImpl();

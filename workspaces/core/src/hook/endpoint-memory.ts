import { backgroundWork, type StopWork } from '../lifecycle/background-work.ts';
import { BaseError } from '../errors/base.error.ts';
import { logger } from '../log/logger.ts';
import { hubCallTimeoutMs } from './call-timeout.ts';
import { HubRetry } from './hub-retry.ts';
import { HubTimeoutError } from './hub-timeout.error.ts';

/** What an endpoint tool remembers of each endpoint it reported. */
export interface RememberedEndpoint {
  /** Declared in code; sent again at every refresh. */
  isDeclared: boolean;
  /** Seen in use once; sent again at a refresh only when it was used since the last one. */
  isObserved: boolean;
  /** Used since the last refresh. */
  isUsed: boolean;
}

/** What a report says of an endpoint. */
export type EndpointReportKind = 'declared' | 'observed';

/** A report the other side did not take, sent again with the next try. */
interface FailedReport<K> {
  readonly known: K;
  readonly kind: EndpointReportKind;
  /** How many tries refused it: with a 4xx, or while they took others. */
  refusals: number;
  /** Whether the last answer was a 4xx that another try does not change. */
  isRefused: boolean;
}

/** How a memory sends a remembered endpoint. */
export interface EndpointResend<K extends RememberedEndpoint> {
  /** Sends an endpoint as declared; it rejects when the other side did not take the report. */
  declared(known: K): Promise<void>;
  /** Sends an endpoint as observed; it rejects when the other side did not take the report. */
  observed(known: K): Promise<void>;
  /**
   * Whether something still takes the reports of the endpoint (a hub transport, a hook). A
   * refresh forgets the endpoints nothing takes any more; without it every endpoint is kept.
   */
  isConsumed?(known: K): boolean;
  /** The endpoint as the warning of failed reports names it: `http GET /orders-api/orders`. */
  nameOf(known: K): string;
}

/** The refresh of declared and used endpoints: once a week. */
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How many endpoints a memory keeps: generous for templates (routes, methods, topics); only filled-in
 * targets (a topic per tenant or device) pass it.
 */
const MAX_ENDPOINTS = 10_000;
/**
 * How many endpoints a refresh sends at once; the next ones follow after `REFRESH_PAUSE_MS`, so a
 * full memory never sends 10,000 events in one burst.
 */
const REFRESH_BATCH = 100;
/** The pause between two batches of a refresh. */
const REFRESH_PAUSE_MS = 1000;
/** How often endpoints left out of a full memory are logged at most. */
const DROP_LOG_INTERVAL_MS = 60_000;

/**
 * How many tries may refuse a report before it is left to the next refresh; at the longest wait
 * about eight minutes, so a side that is only being rolled out is not given up.
 */
const MAX_REFUSALS = 20;
/** The 4xx answers that another try may change: no valid token yet, too early, too many calls. */
const PASSING_STATUSES: ReadonlySet<number> = new Set([401, 403, 408, 425, 429]);
/** How many endpoints the warning of failed reports names. */
const SHOWN_FAILED = 5;

const log = logger.named('leyyo.core.EndpointMemory');

/**
 * The endpoints a hook tool reported (call endpoints, messaging endpoints), by key, with the
 * weekly refresh that sends them again, so a central registry that lost them learns them back.
 * Shared by `callEndpointTool` and `messagingHookTool`, which remember an endpoint only while
 * something takes its reports (the leyyo `prd.11` rule): a memory nobody fills keeps nothing and
 * has no timer.
 *
 * A report that fails (the central registry is down while the service starts) is kept and sent
 * again with a growing, jittered wait (`HubRetry`), not at the next refresh: the first batch goes
 * out as a probe, so a side that is still down gets one batch and no flood. A batch of which one
 * report is taken shows a side that is up: the others go on. A report refused `MAX_REFUSALS`
 * times, with a 4xx or while others are taken, is left to the next refresh. An outage is one
 * warning for all its reports and one line when they went out.
 */
export class EndpointMemory<K extends RememberedEndpoint> {
  private readonly _known = new Map<string, K>();
  private _stopRefresh: StopWork | undefined;
  private _isPaused = false;
  private _dropped = 0;
  private _droppedLoggedAt: number | undefined;
  /** The reports to send again, by endpoint and kind, each once however often it failed. */
  private readonly _failed = new Map<K, Map<EndpointReportKind, FailedReport<K>>>();
  private _lastError: unknown;
  /** Whether the outage was warned about; it ends when every report went out. */
  private _isWarned = false;
  private _isRetrying = false;
  /** Raised by `clear`, so a retry still running stops. */
  private _generation = 0;
  private readonly _retry = new HubRetry(() => {
    void this._sendFailed();
  });

  /** Takes the area of the log lines, how endpoints are sent, and how many it keeps (10,000 by default). */
  constructor(
    private readonly _what: string,
    private readonly _resend: EndpointResend<K>,
    private readonly _maxEndpoints = MAX_ENDPOINTS,
  ) {}

  /** Endpoints left out because the memory was full: reported once, never refreshed. */
  get dropped(): number {
    return this._dropped;
  }

  /** Every remembered endpoint. */
  get values(): readonly K[] {
    return [...this._known.values()];
  }

  /**
   * The endpoint of `key` (its parts are joined), made with `create` the first time; the first
   * one starts the refresh timer, which never holds the process open. A full memory keeps no new
   * endpoint: it is made for the caller only, counted in `dropped` and logged at most once a
   * minute, so targets filled in per call cannot grow it for the life of the process.
   */
  remember(key: readonly string[], create: () => K): K {
    const joined = key.join('\u0000');
    let known = this._known.get(joined);
    if (known === undefined) {
      known = create();
      if (this._known.size >= this._maxEndpoints) {
        this._drop(key);
        return known;
      }
      this._known.set(joined, known);
      this._startRefresh();
    }
    return known;
  }

  /** Reports an endpoint; never waits and never throws, a report that fails is sent again soon. */
  report(known: K, kind: EndpointReportKind): void {
    void this._send(known, kind).then((isSent) => {
      if (!isSent) {
        this._planRetry();
      }
    });
  }

  /** Ends the timers and keeps the endpoints and failed reports, until `resume` (the hub stopped). */
  pause(): void {
    this._isPaused = true;
    this._retry.clear();
    this._stopRefresh?.();
    this._stopRefresh = undefined;
  }

  /** Lets the timers run again, at once when the memory holds an endpoint. */
  resume(): void {
    this._isPaused = false;
    this._startRefresh();
    this._planRetry();
  }

  /**
   * Sends the declared endpoints again, and the observed ones used since the last refresh: the
   * first `REFRESH_BATCH` at once, the next ones a batch a second, so a central registry is never
   * flooded. Resolves when the last batch went out; a memory cleared meanwhile stops it. The
   * endpoints nothing takes any more are forgotten first, and a memory left empty ends its timer.
   */
  async refresh(): Promise<void> {
    this._forgetUnconsumed();
    const all = [...this._known.values()];
    for (let start = 0; start < all.length; start += REFRESH_BATCH) {
      if (start > 0) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, REFRESH_PAUSE_MS).unref();
        });
        if (this._known.size === 0) {
          return;
        }
      }
      for (const known of all.slice(start, start + REFRESH_BATCH)) {
        if (known.isDeclared) {
          this.report(known, 'declared');
        }
        if (known.isObserved && known.isUsed) {
          this.report(known, 'observed');
        }
        known.isUsed = false;
      }
    }
  }

  /** Forgets every endpoint and stops the refresh. */
  clear(): void {
    this._known.clear();
    this._generation += 1;
    this._retry.clear();
    this._failed.clear();
    this._lastError = undefined;
    this._isWarned = false;
    this._isRetrying = false;
    this._dropped = 0;
    this._droppedLoggedAt = undefined;
    this._stopRefresh?.();
    this._stopRefresh = undefined;
    this._isPaused = false;
  }

  /** Sends one report within `HUB_CALL_TIMEOUT_MS`; one that fails is kept for the next try. */
  private async _send(known: K, kind: EndpointReportKind): Promise<boolean> {
    const generation = this._generation;
    try {
      await this._inTime(this._resend[kind](known));
    } catch (e) {
      if (generation === this._generation) {
        this._keepFailed(known, kind, e);
      }
      return false;
    }
    if (generation === this._generation) {
      this._forgetFailed(known, kind);
    }
    return true;
  }

  private _keepFailed(known: K, kind: EndpointReportKind, error: unknown): void {
    this._lastError = error;
    const isRefused = isRefusal(error);
    const kinds = this._failed.get(known);
    if (kinds !== undefined) {
      const report = kinds.get(kind);
      if (report === undefined) {
        kinds.set(kind, { known, kind, refusals: 0, isRefused });
      } else {
        report.isRefused = isRefused;
      }
    } else if (this._failed.size < this._maxEndpoints) {
      this._failed.set(known, new Map([[kind, { known, kind, refusals: 0, isRefused }]]));
    }
  }

  private _forgetFailed(known: K, kind: EndpointReportKind): void {
    const kinds = this._failed.get(known);
    kinds?.delete(kind);
    if (kinds?.size === 0) {
      this._failed.delete(known);
    }
  }

  /** Puts the reports of a batch that failed behind the others, so none of them waits for these. */
  private _moveBack(batch: readonly FailedReport<K>[]): void {
    for (const { known } of batch) {
      const kinds = this._failed.get(known);
      if (kinds !== undefined) {
        this._failed.delete(known);
        this._failed.set(known, kinds);
      }
    }
  }

  /** Counts the refusals; a report refused too often waits for the next refresh. */
  private _countRefusals(refused: readonly FailedReport<K>[]): void {
    const left: string[] = [];
    for (const report of refused) {
      report.refusals += 1;
      if (report.refusals >= MAX_REFUSALS) {
        this._forgetFailed(report.known, report.kind);
        left.push(this._resend.nameOf(report.known));
      }
    }
    if (left.length > 0) {
      log.warn(
        'endpoints were refused again and again; they wait for the refresh',
        this._lastError,
        {
          area: this._what,
          reports: left.length,
          endpoints: left.slice(0, SHOWN_FAILED),
        },
      );
    }
  }

  private _planRetry(): void {
    if (!this._isPaused && !this._isRetrying && this._failed.size > 0) {
      this._retry.schedule();
    }
  }

  /** The failed reports something still takes. */
  private _pendingReports(): readonly FailedReport<K>[] {
    for (const known of [...this._failed.keys()]) {
      if (this._resend.isConsumed?.(known) === false) {
        this._failed.delete(known);
      }
    }
    return [...this._failed.values()].flatMap((kinds) => [...kinds.values()]);
  }

  /** Sends the failed reports again, batch by batch; a batch nobody took ends the try. */
  private async _sendFailed(): Promise<void> {
    const pending = this._pendingReports();
    if (pending.length === 0) {
      this._endOutage(0);
      return;
    }
    if (!this._isWarned) {
      this._isWarned = true;
      log.warn('endpoints could not be reported; they are sent again', this._lastError, {
        area: this._what,
        reports: pending.length,
        endpoints: pending.slice(0, SHOWN_FAILED).map((f) => this._resend.nameOf(f.known)),
      });
    }
    const generation = this._generation;
    this._isRetrying = true;
    let taken = 0;
    const refused: FailedReport<K>[] = [];
    for (let start = 0; start < pending.length; start += REFRESH_BATCH) {
      if (start > 0) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, REFRESH_PAUSE_MS).unref();
        });
      }
      if (generation !== this._generation) {
        return;
      }
      if (this._isPaused) {
        break;
      }
      const batch = pending.slice(start, start + REFRESH_BATCH);
      const sent = await Promise.all(batch.map((f) => this._send(f.known, f.kind)));
      if (generation !== this._generation) {
        return;
      }
      const failed = batch.filter((_report, index) => sent[index] === false);
      this._moveBack(failed);
      refused.push(...failed);
      taken += batch.length - failed.length;
      if (failed.length === batch.length) {
        break;
      }
    }
    this._countRefusals(taken > 0 ? refused : refused.filter((f) => f.isRefused));
    this._isRetrying = false;
    if (this._failed.size === 0) {
      this._endOutage(taken);
    }
    this._planRetry();
  }

  private _endOutage(reports: number): void {
    this._retry.clear();
    this._lastError = undefined;
    if (this._isWarned && reports > 0) {
      log.info('the endpoints that could not be reported went out', { area: this._what, reports });
    }
    this._isWarned = false;
  }

  /** A transport that never settles counts as failed, so it cannot hold the tries. */
  private async _inTime(work: Promise<void>): Promise<void> {
    const timeoutMs = hubCallTimeoutMs();
    if (timeoutMs === 0) {
      return work;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new HubTimeoutError({ step: 'report', area: this._what, timeoutMs }));
      }, timeoutMs);
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void }).unref?.();
    });
    try {
      await Promise.race([work, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** The timer exists only while the memory holds an endpoint and is not paused. */
  private _startRefresh(): void {
    if (this._isPaused || this._known.size === 0) {
      return;
    }
    this._stopRefresh ??= backgroundWork.every(
      'leyyo.core.EndpointMemory.refresh',
      REFRESH_MS,
      () => this.refresh(),
    );
  }

  private _forgetUnconsumed(): void {
    const isConsumed = this._resend.isConsumed?.bind(this._resend);
    if (isConsumed === undefined) {
      return;
    }
    for (const [key, known] of this._known) {
      if (!isConsumed(known)) {
        this._known.delete(key);
      }
    }
    if (this._known.size === 0) {
      this._stopRefresh?.();
      this._stopRefresh = undefined;
    }
  }

  private _drop(key: readonly string[]): void {
    this._dropped += 1;
    const now = Date.now();
    if (
      this._droppedLoggedAt === undefined ||
      now - this._droppedLoggedAt >= DROP_LOG_INTERVAL_MS
    ) {
      this._droppedLoggedAt = now;
      log.warn('endpoint memory is full; new endpoints are not remembered', {
        kept: this._maxEndpoints,
        dropped: this._dropped,
        area: key[0] ?? '',
      });
    }
  }
}

/** Whether the other side answered with a 4xx that another try does not change. */
function isRefusal(error: unknown): boolean {
  const { status, $status } = BaseError.cast(error).params;
  // The status the other side answered with, before the one this service would answer.
  const answered = typeof status === 'number' ? status : $status;
  return (
    typeof answered === 'number' &&
    answered >= 400 &&
    answered < 500 &&
    !PASSING_STATUSES.has(answered)
  );
}

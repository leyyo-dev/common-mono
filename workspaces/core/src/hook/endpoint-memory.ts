import { backgroundWork, type StopWork } from '../lifecycle/background-work.ts';
import { logger } from '../log/logger.ts';

/** What an endpoint tool remembers of each endpoint it reported. */
export interface RememberedEndpoint {
  /** Declared in code; sent again at every refresh. */
  isDeclared: boolean;
  /** Seen in use once; sent again at a refresh only when it was used since the last one. */
  isObserved: boolean;
  /** Used since the last refresh. */
  isUsed: boolean;
}

/** How a memory sends a remembered endpoint again. */
export interface EndpointResend<K extends RememberedEndpoint> {
  /** Sends a declared endpoint again. */
  declared(known: K): void;
  /** Sends an observed endpoint that was used since the last refresh. */
  observed(known: K): void;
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

const log = logger.named('leyyo.core.EndpointMemory');

/**
 * The endpoints a hook tool reported (call endpoints, messaging endpoints), by key, with the
 * weekly refresh that sends them again, so a central registry that lost them learns them back.
 * Shared by `callEndpointTool` and `messagingHookTool`.
 */
export class EndpointMemory<K extends RememberedEndpoint> {
  private readonly _known = new Map<string, K>();
  private _stopRefresh: StopWork | undefined;
  private _dropped = 0;
  private _droppedLoggedAt: number | undefined;

  /** Takes how endpoints are sent again, and how many it keeps (10,000 by default). */
  constructor(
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
      this._stopRefresh ??= backgroundWork.every(
        'leyyo.core.EndpointMemory.refresh',
        REFRESH_MS,
        () => this.refresh(),
      );
    }
    return known;
  }

  /**
   * The marker of a remembered endpoint, called with every use: the first use calls `first`
   * (which reports it as observed), the others only mark it used.
   */
  observer(known: K, first: () => void): () => void {
    return () => {
      known.isUsed = true;
      if (!known.isObserved) {
        known.isObserved = true;
        first();
      }
    };
  }

  /**
   * Sends the declared endpoints again, and the observed ones used since the last refresh: the
   * first `REFRESH_BATCH` at once, the next ones a batch a second, so a central registry is never
   * flooded. Resolves when the last batch went out; a memory cleared meanwhile stops it.
   */
  async refresh(): Promise<void> {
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
          this._resend.declared(known);
        }
        if (known.isObserved && known.isUsed) {
          this._resend.observed(known);
        }
        known.isUsed = false;
      }
    }
  }

  /** Forgets every endpoint and stops the refresh. */
  clear(): void {
    this._known.clear();
    this._dropped = 0;
    this._droppedLoggedAt = undefined;
    this._stopRefresh?.();
    this._stopRefresh = undefined;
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

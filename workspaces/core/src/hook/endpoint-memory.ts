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
 * The endpoints a hook tool reported (call endpoints, messaging endpoints), by key, with the
 * weekly refresh that sends them again, so a central registry that lost them learns them back.
 * Shared by `callEndpointTool` and `messagingHookTool`.
 */
export class EndpointMemory<K extends RememberedEndpoint> {
  private readonly _known = new Map<string, K>();
  private _timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly _resend: EndpointResend<K>) {}

  /** Every remembered endpoint. */
  get values(): readonly K[] {
    return [...this._known.values()];
  }

  /**
   * The endpoint of `key` (its parts are joined), made with `create` the first time; the first
   * one starts the refresh timer, which never holds the process open.
   */
  remember(key: readonly string[], create: () => K): K {
    const joined = key.join('\u0000');
    let known = this._known.get(joined);
    if (known === undefined) {
      known = create();
      this._known.set(joined, known);
      this._timer ??= setInterval(() => {
        this.refresh();
      }, REFRESH_MS);
      this._timer.unref();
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

  /** Sends the declared endpoints again, and the observed ones used since the last refresh. */
  refresh(): void {
    for (const known of this._known.values()) {
      if (known.isDeclared) {
        this._resend.declared(known);
      }
      if (known.isObserved && known.isUsed) {
        this._resend.observed(known);
      }
      known.isUsed = false;
    }
  }

  /** Forgets every endpoint and stops the refresh. */
  clear(): void {
    this._known.clear();
    if (this._timer !== undefined) {
      clearInterval(this._timer);
      this._timer = undefined;
    }
  }
}

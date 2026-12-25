import { hookTime } from '../lifecycle/hook-time.ts';
import { config } from '../config/engine.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { ServiceUnavailableError } from '../errors/http.errors.ts';
import { logger } from '../log/logger.ts';
import { backgroundWork, type StopWork } from '../lifecycle/background-work.ts';
import {
  ConnectionsConfig,
  DEFAULT_OPEN_TIMEOUT_MS,
  DEFAULT_PROBE_TIMEOUT_MS,
  DEFAULT_START_MAX_WAIT_MS,
  DEFAULT_START_TRIES,
} from '../config/connections.config.ts';
import { closing } from './closing.ts';
import { RetryBackoff } from './retry-backoff.ts';
import { MAX_TIMER_MS } from '../constants.ts';
import type { ConnectionDirection } from './connection-direction.ts';

const log = logger.named('leyyo.core.Connections');

/** The longest delay a timer of Node waits; a longer one fires after 1 ms. */

/** How a host opens one connection of its area. */
export interface ConnectionSpec {
  /** The area of the package, as in its metrics and health checks: `graphdb`, `cache`, `broker`. */
  readonly area: string;
  /** The name of the connection in its pool: `main`, `orders`. */
  readonly name: string;
  /** Opens it; the signal is aborted on the caller deadline or when its area stops. */
  readonly open: (signal?: AbortSignal) => Promise<void>;
  /** Releases a client that finished opening after its area stopped, if its host has not done so. */
  readonly closeLate?: () => Promise<void>;
  /** Tells whether a connection known to be down is back; `open` by default. */
  readonly probe?: () => Promise<void>;
  /**
   * Whether its client is open already: a connection shared with another driver (a search engine
   * or a vector store over `@leyyo/sql-postgres` or `@leyyo/cache-redis`) may be opened by that
   * driver's `connect()`, around `ensureOpen`. An idle connection whose client is open counts as
   * opened, so its health check pings it (common-1503). Read only while it is idle.
   */
  readonly isOpen?: () => boolean;
  /** The error its operations fail with at once while it is known to be down. */
  readonly unavailable: () => Error;
  /**
   * What the driver does with its server (`static direction` of its base, overridden by a
   * driver); `mixed` by default. Only `connections.start` reads it.
   */
  readonly direction?: ConnectionDirection;
  /**
   * Opens it at start whatever uses it (`eager: true` of its setup or its environment key);
   * `false` by default. Only `connections.start` reads it.
   */
  readonly isEager?: boolean;
  /**
   * Puts back what was mounted on it while it was down or could not take it (the waiting
   * listeners, workers, subscribers of its host). Run in the background each time the connection
   * comes back up after it was down (a probe, an operation or a late probe that succeeded), after
   * it is marked up. A failure is logged once and run again with backoff until it succeeds, the
   * area stops, or the connection goes down again: an unavailable error
   * (`ServiceUnavailableError`) marks it down, and its next return runs it again. Meanwhile
   * `Connection.isRestoring` is `true` and its health check is `DOWN`. Its host resolves only when
   * everything waiting is mounted, and throws otherwise, keeping what failed for the next run.
   */
  readonly restore?: () => Promise<void>;
}

/** How something uses a connection: takes calls or messages through it, or makes calls. */
export type ConnectionUse = Exclude<ConnectionDirection, 'mixed'>;

/** The state of one connection a host opened. */
export interface Connection {
  readonly area: string;
  readonly name: string;
  /**
   * Whether the application needs it to start: `true` unless its setup said `.optional()`. A
   * required one that cannot open stops the start; an optional one is tried again in the
   * background.
   */
  readonly isRequired: boolean;
  /** Whether it is up, as far as the last open, operation or probe knows. */
  readonly isUp: boolean;
  /** What uses it (`OrderRepo`, `OrderListener`), told by the packages that take it from the pool. */
  readonly users: readonly string[];
  /** What the driver does with its server; `mixed` when its spec did not say. */
  readonly direction: ConnectionDirection;
  /** Whether its setup or its environment key asked to open it at start (`eager: true`). */
  readonly isEager: boolean;
  /** Whether something inbound is mounted on it (a consumer, a worker, a subscriber). */
  readonly hasInbound: boolean;
  /**
   * Whether it opens at start: it is eager, inbound, or has something inbound mounted on it.
   * Otherwise it opens on its first outbound use (`ensureOpen`).
   */
  readonly shouldOpenAtStart: boolean;
  /**
   * Whether no open of it was begun yet: a connection left for its first use. Readiness counts it
   * healthy (idle, not connected yet).
   */
  readonly isIdle: boolean;
  /**
   * Whether its `restore` (`ConnectionSpec.restore`) or a listener of its return (`onRestore`) has
   * not succeeded since it came back: it runs or failed and waits for its next run. Its health
   * check is `DOWN` meanwhile.
   */
  readonly isRestoring: boolean;
  /**
   * Adds a listener of its return, beside its host's `restore` (`ConnectionSpec.restore`), for a
   * layer built on the connection (a SQL layer, an ORM search index, the migrations of an engine)
   * that could not do its work while it was down. Each listener is run like `restore`: in the
   * background each time the connection comes back up after it was down, once at a time; a failure
   * is logged once and run again with backoff until it succeeds, an unavailable error
   * (`ServiceUnavailableError`) marks the connection down, and `isRestoring` stays `true` meanwhile.
   * It does not run for a connection that is up when it is added: a listener added after a failed
   * open reads `isUp` and does its work at once when the connection came back meanwhile. Stopping
   * the area (`connections.stop`) removes every listener; a layer started again adds its own again.
   * @returns A function that removes the listener and stops its runs; calling it again does nothing.
   */
  onRestore(listener: () => Promise<void>): () => void;
  /**
   * Fails at once with the area's unavailable error while an optional connection is known to be
   * down, without waiting for a network timeout. Does nothing for a required one.
   */
  assertUp(): void;
  /**
   * Tells the result of an operation: an unavailable error (`ServiceUnavailableError` and its
   * subclasses) marks an optional connection down, logged once, and tries it again in the
   * background; anything else marks it up.
   */
  report(error?: unknown): void;
  /**
   * Adds a user of the connection (a class name), once; `inbound` for what takes calls or
   * messages through it (a listener, a worker), which makes it open at start.
   * @throws {DeveloperError} `leyyo.core.connections.inbound-on-outbound` for an inbound user of an
   * outbound connection.
   */
  use(user: string, kind?: ConnectionUse): void;
  /**
   * Checks that something inbound (a listener, a worker) may be mounted on it, without making it
   * open at start: for one held back until it is started by hand.
   * @throws {DeveloperError} `leyyo.core.connections.inbound-on-outbound` for an outbound
   * connection.
   */
  assertInbound(user: string): void;
  /**
   * Opens it on its first use: does nothing once it opened, and concurrent first uses wait on one
   * open. An optional connection known to be down fails at once (`assertUp`); one whose open fails
   * is marked down and tried again in the background, and the error comes out. So is a required
   * one, but its next use tries again at once. One whose area was stopped
   * (`connections.stop`, at shutdown) never opens again: it fails with its unavailable error.
   * @throws {Error} what its open throws, or its unavailable error.
   */
  ensureOpen(): Promise<void>;
}

/**
 * The connections of the data sources, required or optional (the `.optional()` of a setup). The
 * hosts of the packages open them through `connections.open(...)`; a required one that fails
 * stops the start, an optional one is logged as down, once, and tried again in the background,
 * and its operations fail at once until it is back, logged once too. `/infra/ready` of
 * `@leyyo/app-infra` shows `required` and the users of each.
 */
/** What `connections.probe` asks: a data source of an area (a pool's connection). */
export interface ProbeSource {
  /** Whether its client is open, as far as it knows. */
  readonly isConnected: boolean;
  /** Asks the server one cheap question; fails when it does not answer. */
  ping(): Promise<void>;
  /** Opens its client. */
  connect(): Promise<unknown>;
}

/**
 *
 */
export interface Connections {
  /**
   * Marks a connection optional; its setup's `.optional()` calls it. Every connection is
   * required otherwise, caches too.
   */
  markOptional(area: string, name: string): void;
  /** Whether the setup of the connection said `.optional()`. */
  isOptional(area: string, name: string): boolean;
  /**
   * Makes a connection known without opening it: it stays idle until `start`, `open` or its first
   * use (`ensureOpen`). Again for the same area and name: the same connection, with this spec.
   */
  register(spec: ConnectionSpec): Connection;
  /**
   * Opens a connection at start when it should (`Connection.shouldOpenAtStart`: eager, inbound,
   * or with an inbound user told before); otherwise leaves it idle for its first use, logged once
   * at `info` (`connection left for its first use`), and its first open is logged at `info` too
   * (`connection opened on its first use`). Its host
   * tells the inbound users first (`register`, then `use(user, 'inbound')`).
   * @throws {Error} what `open` throws when it opens.
   */
  start(spec: ConnectionSpec): Promise<Connection>;
  /**
   * Starts connections together (`start` of each), as a host does at bootstrap, and waits for every
   * one: a start that fails never leaves the others opening after the bootstrap failed (and its
   * shutdown closed the clients). Then the first error comes out.
   * @throws {Error} the error of the first start that failed, in the order of `specs`.
   */
  startAll(specs: readonly ConnectionSpec[]): Promise<void>;
  /**
   * Opens a connection now. A required one rethrows the error of its open; an optional one is logged
   * as down and tried again in the background, unless the error is a `DeveloperError` (a mistake
   * of the setup), which always comes out.
   * @returns Its state.
   */
  open(spec: ConnectionSpec): Promise<Connection>;
  /** The state of a connection, once its host opened it. */
  find(area: string, name: string): Connection | undefined;
  /** Every connection opened so far, in the order they were opened. */
  list(): readonly Connection[];
  /** Stops the tries of the down connections of the area; its host calls it at shutdown. */
  stop(area: string): void;
  /** Forgets the connections and stops their tries. Only for tests. */
  $testReset(): void;
  /**
   * The probe of a data source every host passes to `open`: a ping when it is connected (only an
   * answer tells a server is back, also for a client that reconnects on its own), a connect when
   * it is not.
   */
  probe(source: ProbeSource): Promise<void>;
}

class ConnectionImpl implements Connection {
  readonly area: string;
  readonly name: string;
  readonly isRequired: boolean;
  private _spec: ConnectionSpec;
  private readonly _users: string[] = [];
  /** The users that take calls or messages through it. */
  private readonly _inbound = new Set<string>();
  /** Whether an open was begun (at start, on a first use, or a failed one marked down). */
  private _isBegun = false;
  /** Whether it opened once (an open, an operation or a probe that succeeded). */
  private _isOpened = false;
  /** The open under way, shared by the callers meanwhile. */
  private _opening: Promise<void> | undefined;
  private _openAbort: AbortController | undefined;
  /**
   * When the open under way passed its deadline without settling. Its callers have their error; a
   * new open starts only `GIVEN_UP_WAITS` deadlines later, as with a try given up.
   */
  private _openGivenUpAt: number | undefined;
  /** Distinguishes work started before a stop from work of a restarted host. */
  private _generation = 0;
  private _isUp = true;
  private _cancelTry: StopWork | undefined;
  /** The jittered waits between its tries. */
  private readonly _backoff = new RetryBackoff();
  private _isStopped = false;
  /** Whether a try is running; no second one starts meanwhile. */
  private _isTrying = false;
  /**
   * A try given up at its deadline that has not settled yet, and when it was given up. No new try
   * starts while it runs, up to `GIVEN_UP_WAITS` deadlines: a second open on a driver without a
   * timeout of its own would make a second client and leak one.
   */
  private _givenUp: { readonly probe: Promise<'up' | 'down'>; readonly at: number } | undefined;
  /** Whether its start left it for its first use; its first open is logged then. */
  private _isLeftForUse = false;
  /** The run of its spec's `restore`, made when the connection first comes back. */
  private _restore: RestoreRun | undefined;
  /** The listeners of its return (`onRestore`), in the order they were added. */
  private readonly _listeners = new Set<RestoreRun>();

  constructor(spec: ConnectionSpec, isRequired: boolean) {
    this.area = spec.area;
    this.name = spec.name;
    this.isRequired = isRequired;
    this._spec = spec;
  }

  get isUp(): boolean {
    return this._isUp;
  }

  get users(): readonly string[] {
    return this._users;
  }

  get direction(): ConnectionDirection {
    return this._spec.direction ?? 'mixed';
  }

  get isEager(): boolean {
    return this._spec.isEager === true;
  }

  get hasInbound(): boolean {
    return this._inbound.size > 0;
  }

  get shouldOpenAtStart(): boolean {
    return this.isEager || this.direction === 'inbound' || this.hasInbound;
  }

  get isIdle(): boolean {
    this._adopt();
    return !this._isBegun;
  }

  get isRestoring(): boolean {
    if (this._restore?.isPending === true) {
      return true;
    }
    for (const listener of this._listeners) {
      if (listener.isPending) {
        return true;
      }
    }
    return false;
  }

  /** Whether its area was stopped (`connections.stop`): nothing runs for it until it is opened again. */
  get isHalted(): boolean {
    return this._isStopped;
  }

  onRestore(listener: () => Promise<void>): () => void {
    const run = new RestoreRun(this, listener);
    this._listeners.add(run);
    return () => {
      run.cancel();
      this._listeners.delete(run);
    };
  }

  /**
   * Leaves it for its first use at start, logged once at `info`: with no open at start, this line
   * and the open logged on its first use are what tell an operator when it connects.
   */
  leaveForUse(): void {
    this._isLeftForUse = true;
    log.info('connection left for its first use', {
      area: this.area,
      connection: this.name,
      direction: this.direction,
      required: this.isRequired,
    });
  }

  /** Takes the spec of its host again (a host started again gives new callbacks). */
  respec(spec: ConnectionSpec): void {
    this._spec = spec;
  }

  assertUp(): void {
    if (!this._isUp && !this.isRequired) {
      throw this._spec.unavailable();
    }
  }

  report(error?: unknown): void {
    if (this._isStopped) {
      return;
    }
    if (error === undefined) {
      this._markUp();
    } else if (error instanceof ServiceUnavailableError) {
      this.markDown(error);
    }
  }

  use(user: string, kind?: ConnectionUse): void {
    if (kind === 'inbound') {
      this.assertInbound(user);
      this._inbound.add(user);
    }
    if (!this._users.includes(user)) {
      this._users.push(user);
    }
  }

  assertInbound(user: string): void {
    if (this.direction === 'outbound') {
      throw new DeveloperError(
        'leyyo.core.connections.inbound-on-outbound',
        `${user} takes calls or messages through ${this.area} ${this.name}, whose driver only makes calls`,
        {
          area: this.area,
          connection: this.name,
          user,
          hint: 'An outbound driver only sends (a publish-only client, an HTTP remote); nothing can listen on it.',
          fix: `Mount ${user} on a connection whose driver takes calls or messages (inbound or mixed), or remove it.`,
        },
      );
    }
  }

  async ensureOpen(): Promise<void> {
    if (this._isStopped) {
      throw this._spec.unavailable();
    }
    this._adopt();
    if (this._isOpened) {
      return;
    }
    this.assertUp();
    try {
      await this._begin();
    } catch (e) {
      // A mistake in the setup is never a connection that is down.
      if (!(e instanceof DeveloperError)) {
        this.markDown(e);
      }
      throw e;
    }
  }

  /**
   * Opens it now, sharing an open under way. A required one rethrows the error of its open; an
   * optional one is marked down and tried again, unless the error is a `DeveloperError`. An
   * optional one holds the caller (a start, its migrations) no longer than a background try may
   * take (`CONNECTIONS_PROBE_TIMEOUT_MS`): a driver that waits 30 s for its server (MongoDB) would
   * hold it all that time for a source the application runs without; an open that ends later still
   * brings it up (common-t2116).
   */
  async openNow(): Promise<void> {
    const timeoutMs = this.isRequired
      ? openTimeoutMs()
      : Math.min(openTimeoutMs(), probeTimeoutMs());
    // The open ends before the hook that waits for it, so its error names the connection.
    hookTime.extend(timeoutMs + HOOK_MARGIN_MS);
    try {
      await this._begin(timeoutMs);
    } catch (e) {
      if (this.isRequired || e instanceof DeveloperError) {
        throw e;
      }
      this.markDown(e);
    }
  }

  /**
   * Opens it at start (`connections.start`): a required one is tried up to `tries` times, with the
   * waits of `RetryBackoff` between them, each failure logged; the last failure comes out. Only an
   * unavailable server (`ServiceUnavailableError` and its subclasses) is tried again: any other
   * error (refused credentials, a mistake of the setup) comes out at once.
   */
  async openAtStart(tries: number): Promise<void> {
    const backoff = new RetryBackoff(Math.random, startMaxWaitMs());
    for (let attempt = 1; ; attempt++) {
      try {
        await this.openNow();
        return;
      } catch (e) {
        if (!(e instanceof ServiceUnavailableError) || attempt >= tries || this._isStopped) {
          throw e;
        }
        const waitMs = backoff.next();
        log.warn('a required connection did not open at start; it is tried again', e, {
          area: this.area,
          connection: this.name,
          attempt,
          tries,
          waitMs,
        });
        // The wait and the next try (`openNow`) fit in the hook that starts it, whatever its own
        // limit: the tries the configuration asks for all happen, and the last failure is the cause.
        hookTime.extend(waitMs + HOOK_MARGIN_MS);
        await new Promise<void>((resolve) => {
          setTimeout(resolve, waitMs);
        });
        // A background try may have opened it meanwhile.
        if (this._isOpened && this._isUp) {
          return;
        }
      }
    }
  }

  /** Bounds the shared wait while keeping ownership of the underlying open until it settles. */
  private _begin(timeoutMs = openTimeoutMs()): Promise<void> {
    if (this._isStopped) {
      return Promise.reject(this._spec.unavailable());
    }
    this._leaveHungOpen();
    if (this._opening !== undefined) {
      return this._opening;
    }
    this._isBegun = true;
    const spec = this._spec;
    const generation = this._generation;
    const controller = new AbortController();
    const { signal } = controller;
    const about = { area: this.area, connection: this.name, timeoutMs };
    this._openAbort = controller;

    // The shared wait of this open; a late settle clears only its own, never a newer one.
    const own: { shared?: Promise<void> } = {};
    const isCurrent = (): boolean => own.shared !== undefined && this._opening === own.shared;
    const abandoned = new Promise<never>((_resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => {
          const reason: unknown = signal.reason;
          reject(reason instanceof Error ? reason : spec.unavailable());
        },
        { once: true },
      );
    });
    const timer = setTimeout(() => {
      this._openGivenUpAt = Date.now();
      const error = this._openTimeoutOf(spec, about);
      this.markDown(error);
      controller.abort(error);
    }, timeoutMs);

    // Keep using the captured spec and its receiver if a new host registers in the meantime.
    const opening = Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return spec.open(signal);
      })
      .then(async () => {
        if (generation === this._generation) {
          this.report();
        } else if (spec.closeLate !== undefined) {
          await closing.quietly(() => spec.closeLate?.(), about);
        }
      })
      .catch((e: unknown) => {
        // Its callers got the timeout: the driver's own reason is told here only.
        if (isCurrent() && this._openGivenUpAt !== undefined && e !== signal.reason) {
          log.warn('an open past its deadline failed', e, about);
        }
        throw e;
      })
      .finally(() => {
        if (!isCurrent()) {
          return;
        }
        this._opening = undefined;
        this._openAbort = undefined;
        this._openGivenUpAt = undefined;
        if (!this._isUp && this._isTriedAgain) {
          this._schedule();
        }
      });
    const shared = Promise.race([opening, abandoned]).finally(() => {
      clearTimeout(timer);
    });
    own.shared = shared;
    this._opening = shared;
    return shared;
  }

  /** The area's own error for an open past its deadline, with the deadline as its cause. */
  private _openTimeoutOf(
    spec: ConnectionSpec,
    about: { readonly area: string; readonly connection: string; readonly timeoutMs: number },
  ): Error {
    const timeout = new ServiceUnavailableError({ ...about, op: 'open-timeout' });
    const error = spec.unavailable();
    if (!(error instanceof BaseError)) {
      return timeout;
    }
    error.$causes.push(timeout);
    return error;
  }

  /**
   * Stops waiting for an open that passed its deadline long ago and never settles: every later
   * use would get its old error, and the connection would stay down after its server came back.
   */
  private _leaveHungOpen(): void {
    if (
      this._openGivenUpAt !== undefined &&
      Date.now() - this._openGivenUpAt >= GIVEN_UP_WAITS * probeTimeoutMs()
    ) {
      this._opening = undefined;
      this._openAbort = undefined;
      this._openGivenUpAt = undefined;
    }
  }

  /**
   * Marks it down after a failed open or operation: logged once, then tried again. A required
   * one that opened is only logged; its operations keep reaching the library, which reconnects.
   * A required one that never opened has no client to reconnect, so it is tried again too
   * (nvl-t688): otherwise a readiness that it fails keeps the pod out of the Service, and no call
   * ever reaches it to open it.
   */
  markDown(error: unknown): void {
    if (this._isStopped) {
      return;
    }
    this._isBegun = true;
    if (!this._isUp) {
      // Already down and logged; a connection opened again after `halt` is tried again.
      if (this._isTriedAgain) {
        this._schedule();
      }
      return;
    }
    this._isUp = false;
    log.warn('connection down', error, {
      area: this.area,
      connection: this.name,
      required: this.isRequired,
    });
    if (this._isTriedAgain) {
      this._schedule();
    }
  }

  /** Whether a down connection is tried again in the background: an optional one, or one never opened. */
  private get _isTriedAgain(): boolean {
    return !this.isRequired || !this._isOpened;
  }

  /**
   * Lets it be tried again after `halt`; its host opens it again. A host started again starts it
   * idle: its client was closed with the host, so its first use opens it again.
   */
  resume(): void {
    // An open of the host before `halt` that never settled is stale (`halt` raised the
    // generation): it is not waited for, and its client is closed if it opens late (`closeLate`).
    this._opening = undefined;
    this._openAbort = undefined;
    this._openGivenUpAt = undefined;
    this._isStopped = false;
    this._backoff.reset();
    this._isOpened = false;
    this._isBegun = false;
    this._isLeftForUse = false;
    this._isUp = true;
    this._restore?.reset();
  }

  /** Stops its tries and the runs of its `restore`, and removes the listeners of its return. */
  halt(): void {
    this._isStopped = true;
    this._isUp = false;
    this._generation++;
    this._openAbort?.abort(this._spec.unavailable());
    this._givenUp = undefined;
    this._isTrying = false;
    this._cancelTry?.();
    this._cancelTry = undefined;
    this._restore?.cancel();
    for (const listener of this._listeners) {
      listener.cancel();
    }
    this._listeners.clear();
  }

  /** Counts an idle connection whose client another driver opened as opened (`spec.isOpen`). */
  private _adopt(): void {
    if (!this._isBegun && !this._isStopped && this._spec.isOpen?.() === true) {
      this._markUp();
    }
  }

  private _markUp(): void {
    this._isBegun = true;
    if (!this._isOpened && this._isLeftForUse) {
      log.info('connection opened on its first use', { area: this.area, connection: this.name });
    }
    this._isOpened = true;
    if (this._isUp) {
      return;
    }
    this._isUp = true;
    this._backoff.reset();
    this._cancelTry?.();
    this._cancelTry = undefined;
    log.info('connection back', { area: this.area, connection: this.name });
    if (this._spec.restore !== undefined) {
      // Called on the spec, so a spec object whose methods use `this` keeps it; the spec of a host
      // started again is the one read when it runs.
      this._restore ??= new RestoreRun(this, () =>
        this._spec.restore === undefined ? Promise.resolve() : this._spec.restore(),
      );
      this._restore.begin();
    }
    for (const listener of this._listeners) {
      listener.begin();
    }
  }

  private _schedule(): void {
    if (
      this._isStopped ||
      // Planned when it settles; one past its deadline may never do so.
      (this._opening !== undefined && this._openGivenUpAt === undefined) ||
      this._isTrying ||
      this._cancelTry !== undefined
    ) {
      return;
    }
    // A try never keeps the process alive (`backgroundWork`).
    this._cancelTry = backgroundWork.retryLater(
      'leyyo.core.Connections.try',
      this._backoff.next(),
      () => {
        this._cancelTry = undefined;
        return this._try();
      },
    );
  }

  /**
   * Tries it once, within the probe deadline (`CONNECTIONS_PROBE_TIMEOUT_MS`), and plans the next
   * try unless it is back. A try that takes longer is logged and given up, so a driver without a
   * timeout of its own never stops the tries; no new try starts until it settles, and when it
   * opens the connection after all, the connection is up.
   */
  private async _try(): Promise<void> {
    if (this._isStopped) {
      return;
    }
    this._leaveHungOpen();
    if (this._opening !== undefined) {
      this._schedule();
      return;
    }
    const generation = this._generation;
    // A required one that never opened has no client to probe: its open is the try, shared with
    // the calls that open it meanwhile.
    if (this.isRequired && !this._isOpened) {
      this._isTrying = true;
      await this._begin().catch(() => undefined);
      if (generation === this._generation) {
        this._isTrying = false;
        if (!this._isUp) {
          this._schedule();
        }
      }
      return;
    }
    const timeoutMs = probeTimeoutMs();
    if (this._givenUp !== undefined) {
      if (Date.now() - this._givenUp.at < GIVEN_UP_WAITS * timeoutMs) {
        // The try given up is still running: wait for it instead of opening again.
        this._schedule();
        return;
      }
      // It never settles: a new try, so the connection is not left down for good.
      this._givenUp = undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    this._isTrying = true;
    // A probe that throws at once is a failed try too; `then` handles its rejection, so a probe
    // given up never becomes an unhandled rejection.
    const probe = Promise.resolve()
      // Called on the spec, so a spec object whose methods use `this` keeps it (`open` at the
      // start is called the same way).
      .then(() => (this._spec.probe === undefined ? this._spec.open() : this._spec.probe()))
      .then(
        () => 'up' as const,
        () => 'down' as const,
      );
    const deadline = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => {
        resolve('timeout');
      }, timeoutMs);
      // A try never keeps the process alive.
      timer.unref();
    });
    const result = await Promise.race([probe, deadline]);
    clearTimeout(timer);
    if (generation !== this._generation) {
      return;
    }
    this._isTrying = false;
    if (result === 'up') {
      this._markUp();
      return;
    }
    if (result === 'timeout') {
      log.warn('connection probe timed out', {
        area: this.area,
        connection: this.name,
        timeoutMs,
      });
      const givenUp = { probe, at: Date.now() };
      this._givenUp = givenUp;
      void probe.then((late) => {
        if (this._givenUp === givenUp) {
          this._givenUp = undefined;
        }
        // It opened the connection after all.
        if (late === 'up' && generation === this._generation) {
          this._markUp();
        }
      });
    }
    // Still down (unless an operation reported it up meanwhile): tried again later.
    if (!this._isUp) {
      this._schedule();
    }
  }
}

/**
 * One restore of a connection, its spec's `restore` or a listener of its return (`onRestore`): run
 * in the background once at a time, a return meanwhile runs it again after it; a failure is logged
 * once and run again with backoff while the connection is up; an unavailable error marks it down
 * instead, and its next return runs it again.
 */
class RestoreRun {
  /** Whether it has to run (or run again): set when the connection comes back, cleared by a success. */
  isPending = false;
  private readonly _connection: ConnectionImpl;
  private readonly _work: () => Promise<void>;
  /** Whether a run is under way; a return meanwhile runs it again after it. */
  private _isRunning = false;
  /** Whether the connection came back again while it ran: it runs once more. */
  private _isAgain = false;
  /** The planned next run after a failure. */
  private _cancel: StopWork | undefined;
  /** The jittered waits between the runs after a failure. */
  private readonly _backoff = new RetryBackoff();
  /** Whether its failure was logged; logged once until it succeeds. */
  private _isLogged = false;
  /** Whether it was removed (`onRestore`'s unsubscribe) or its area stopped. */
  private _isCancelled = false;

  constructor(connection: ConnectionImpl, work: () => Promise<void>) {
    this._connection = connection;
    this._work = work;
  }

  /** Runs it in the background, the connection being back. */
  begin(): void {
    this._isCancelled = false;
    this.isPending = true;
    this._backoff.reset();
    this._cancel?.();
    this._cancel = undefined;
    // Also when an operation's report brought it back (kept by the call's `waitUntil` on an edge
    // runtime).
    backgroundWork.defer(this._run());
  }

  /** Stops its planned run; a run under way ends without planning another. */
  cancel(): void {
    this._isCancelled = true;
    this._cancel?.();
    this._cancel = undefined;
  }

  /** Forgets its state, for a connection opened again. */
  reset(): void {
    this.isPending = false;
    this._isAgain = false;
    this._isLogged = false;
    this._backoff.reset();
  }

  /** Runs the work once at a time. Never rejects. */
  private async _run(): Promise<void> {
    if (this._isRunning) {
      this._isAgain = true;
      return;
    }
    const connection = this._connection;
    if (this._isCancelled || connection.isHalted || !connection.isUp || !this.isPending) {
      return;
    }
    this._isRunning = true;
    let failure: { readonly error: unknown } | undefined;
    try {
      await this._work();
    } catch (e) {
      failure = { error: e };
    } finally {
      this._isRunning = false;
    }
    await this._settle(failure);
  }

  /** Ends a run: done, run again, marked down, or planned again with backoff. */
  private async _settle(failure: { readonly error: unknown } | undefined): Promise<void> {
    const connection = this._connection;
    if (this._isCancelled || connection.isHalted) {
      return;
    }
    if (failure === undefined) {
      if (this._isAgain) {
        this._isAgain = false;
        await this._run();
        return;
      }
      this.isPending = false;
      this._backoff.reset();
      if (this._isLogged) {
        this._isLogged = false;
        log.info('connection restored', { area: connection.area, connection: connection.name });
      }
      return;
    }
    this._isAgain = false;
    if (failure.error instanceof ServiceUnavailableError) {
      // Down again: its next return runs it again.
      connection.markDown(failure.error);
      return;
    }
    if (!this._isLogged) {
      this._isLogged = true;
      log.warn('connection restore failed', failure.error, {
        area: connection.area,
        connection: connection.name,
      });
    }
    this._cancel = backgroundWork.retryLater(
      'leyyo.core.Connections.restore',
      this._backoff.next(),
      () => {
        this._cancel = undefined;
        return this._run();
      },
    );
  }
}

class ConnectionsImpl implements Connections {
  async probe(source: ProbeSource): Promise<void> {
    await (source.isConnected ? source.ping() : source.connect());
  }

  private readonly _optional = new Set<string>();
  private readonly _connections = new Map<string, ConnectionImpl>();

  markOptional(area: string, name: string): void {
    this._optional.add(this._key(area, name));
  }

  isOptional(area: string, name: string): boolean {
    return this._optional.has(this._key(area, name));
  }

  register(spec: ConnectionSpec): Connection {
    return this._entry(spec);
  }

  async start(spec: ConnectionSpec): Promise<Connection> {
    const connection = this._entry(spec);
    if (connection.shouldOpenAtStart) {
      await connection.openAtStart(startTries());
    } else if (connection.isIdle) {
      connection.leaveForUse();
    }
    return connection;
  }

  async startAll(specs: readonly ConnectionSpec[]): Promise<void> {
    const settled = await Promise.allSettled(specs.map((s) => this.start(s)));
    const failed = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
    if (failed !== undefined) {
      throw failed.reason;
    }
  }

  async open(spec: ConnectionSpec): Promise<Connection> {
    const connection = this._entry(spec);
    // A mistake in the setup is never a connection that is down, optional or not.
    await connection.openNow();
    return connection;
  }

  find(area: string, name: string): Connection | undefined {
    return this._connections.get(this._key(area, name));
  }

  list(): readonly Connection[] {
    return [...this._connections.values()];
  }

  stop(area: string): void {
    for (const connection of this._connections.values()) {
      if (connection.area === area) {
        connection.halt();
      }
    }
  }

  $testReset(): void {
    for (const connection of this._connections.values()) {
      connection.halt();
    }
    this._connections.clear();
    this._optional.clear();
  }

  /** The connection of the spec, made on its first call; again, it takes the new spec. */
  private _entry(spec: ConnectionSpec): ConnectionImpl {
    const key = this._key(spec.area, spec.name);
    let connection = this._connections.get(key);
    if (connection === undefined) {
      connection = new ConnectionImpl(spec, !this._optional.has(key));
      this._connections.set(key, connection);
    } else {
      // Opened again after `stop(area)`: its tries may run again.
      connection.respec(spec);
      // A live one keeps its state and its open under way.
      if (connection.isHalted) {
        connection.resume();
      }
    }
    return connection;
  }

  private _key(area: string, name: string): string {
    return `${area}\u0000${name}`;
  }
}

/**
 * How many probe deadlines a try given up is waited for before a new try starts anyway (a driver
 * whose open never settles would otherwise keep the connection down for good).
 */
const GIVEN_UP_WAITS = 5;

/** How much longer than an open the hook waiting for it may take. */
const HOOK_MARGIN_MS = 1000;

/** The caller deadline for a shared open, with the default before config loads. */
function openTimeoutMs(): number {
  const ms = config.isLoaded
    ? config.get(ConnectionsConfig).openTimeoutMs
    : DEFAULT_OPEN_TIMEOUT_MS;
  return Math.min(Math.max(ms, 1), MAX_TIMER_MS);
}

/** How often a required connection is tried at start: `CONNECTIONS_START_TRIES`, at least 1. */
function startTries(): number {
  const tries = config.isLoaded ? config.get(ConnectionsConfig).startTries : DEFAULT_START_TRIES;
  return Math.max(Math.trunc(tries), 1);
}

/** The largest step of the start waits: `CONNECTIONS_START_MAX_WAIT_MS`, at least 1. */
function startMaxWaitMs(): number {
  const ms = config.isLoaded
    ? config.get(ConnectionsConfig).startMaxWaitMs
    : DEFAULT_START_MAX_WAIT_MS;
  return Math.min(Math.max(Math.trunc(ms), 1), MAX_TIMER_MS);
}

/** The deadline of a background try: `CONNECTIONS_PROBE_TIMEOUT_MS`, the default before the load. */
function probeTimeoutMs(): number {
  const ms = config.isLoaded
    ? config.get(ConnectionsConfig).probeTimeoutMs
    : DEFAULT_PROBE_TIMEOUT_MS;
  return Math.min(Math.max(ms, 1), MAX_TIMER_MS);
}

/** The connections of the data sources, required or optional. */
export const connections: Connections = new ConnectionsImpl();

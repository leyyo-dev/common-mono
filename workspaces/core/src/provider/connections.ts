import { config } from '../config/engine.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { ServiceUnavailableError } from '../errors/http.errors.ts';
import { logger } from '../log/logger.ts';
import { ConnectionsConfig, DEFAULT_PROBE_TIMEOUT_MS } from '../config/connections.config.ts';
import { RetryBackoff } from './retry-backoff.ts';
import { MAX_TIMER_MS } from '../constants.ts';

const log = logger.named('leyyo.core.Connections');

/** The longest delay a timer of Node waits; a longer one fires after 1 ms. */

/** How a host opens one connection of its area. */
export interface ConnectionSpec {
  /** The area of the package, as in its metrics and health checks: `graphdb`, `cache`, `broker`. */
  readonly area: string;
  /** The name of the connection in its pool: `main`, `orders`. */
  readonly name: string;
  /** Opens it; throws when it cannot. */
  readonly open: () => Promise<void>;
  /** Tells whether a connection known to be down is back; `open` by default. */
  readonly probe?: () => Promise<void>;
  /** The error its operations fail with at once while it is known to be down. */
  readonly unavailable: () => Error;
}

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
  /** Adds a user of the connection (a class name), once. */
  use(user: string): void;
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
   * Opens a connection. A required one rethrows the error of its open; an optional one is logged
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
  private readonly _spec: ConnectionSpec;
  private readonly _users: string[] = [];
  private _isUp = true;
  private _timer: ReturnType<typeof setTimeout> | undefined;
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

  assertUp(): void {
    if (!this._isUp && !this.isRequired) {
      throw this._spec.unavailable();
    }
  }

  report(error?: unknown): void {
    if (error === undefined) {
      this._markUp();
    } else if (error instanceof ServiceUnavailableError) {
      this.markDown(error);
    }
  }

  use(user: string): void {
    if (!this._users.includes(user)) {
      this._users.push(user);
    }
  }

  /**
   * Marks it down after a failed open or operation: logged once, then tried again. A required
   * one is only logged; its operations keep reaching the library.
   */
  markDown(error: unknown): void {
    if (!this._isUp) {
      // Already down and logged; a connection opened again after `halt` is tried again.
      if (!this.isRequired) {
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
    if (!this.isRequired) {
      this._schedule();
    }
  }

  /** Lets it be tried again after `halt`; its host opens it again. */
  resume(): void {
    this._isStopped = false;
    this._backoff.reset();
  }

  /** Stops its tries. */
  halt(): void {
    this._isStopped = true;
    if (this._timer !== undefined) {
      clearTimeout(this._timer);
      this._timer = undefined;
    }
  }

  private _markUp(): void {
    if (this._isUp) {
      return;
    }
    this._isUp = true;
    this._backoff.reset();
    if (this._timer !== undefined) {
      clearTimeout(this._timer);
      this._timer = undefined;
    }
    log.info('connection back', { area: this.area, connection: this.name });
  }

  private _schedule(): void {
    if (this._isStopped || this._isTrying || this._timer !== undefined) {
      return;
    }
    this._timer = setTimeout(() => {
      this._timer = undefined;
      void this._try();
    }, this._backoff.next());
    // A try never keeps the process alive.
    this._timer.unref();
  }

  /**
   * Tries it once, within the probe deadline (`CONNECTIONS_PROBE_TIMEOUT_MS`), and plans the next
   * try unless it is back. A try that takes longer is logged and given up, so a driver without a
   * timeout of its own never stops the tries; no new try starts until it settles, and when it
   * opens the connection after all, the connection is up.
   */
  private async _try(): Promise<void> {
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
        if (late === 'up' && !this._isStopped) {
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

  async open(spec: ConnectionSpec): Promise<Connection> {
    const key = this._key(spec.area, spec.name);
    let connection = this._connections.get(key);
    if (connection === undefined) {
      connection = new ConnectionImpl(spec, !this._optional.has(key));
      this._connections.set(key, connection);
    } else {
      // Opened again after `stop(area)`: its tries may run again.
      connection.resume();
    }
    try {
      await spec.open();
      connection.report();
    } catch (e) {
      // A mistake in the setup is never a connection that is down, optional or not.
      if (connection.isRequired || e instanceof DeveloperError) {
        throw e;
      }
      connection.markDown(e);
    }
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

  private _key(area: string, name: string): string {
    return `${area}\u0000${name}`;
  }
}

/**
 * How many probe deadlines a try given up is waited for before a new try starts anyway (a driver
 * whose open never settles would otherwise keep the connection down for good).
 */
const GIVEN_UP_WAITS = 5;

/** The deadline of a background try: `CONNECTIONS_PROBE_TIMEOUT_MS`, the default before the load. */
function probeTimeoutMs(): number {
  const ms = config.isLoaded
    ? config.get(ConnectionsConfig).probeTimeoutMs
    : DEFAULT_PROBE_TIMEOUT_MS;
  return Math.min(Math.max(ms, 1), MAX_TIMER_MS);
}

/** The connections of the data sources, required or optional. */
export const connections: Connections = new ConnectionsImpl();

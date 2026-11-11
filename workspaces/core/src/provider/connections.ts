import { DeveloperError } from '../errors/base.error.ts';
import { ServiceUnavailableError } from '../errors/http.errors.ts';
import { logger } from '../log/logger.ts';

/** The first wait before a down connection is tried again; it doubles up to `MAX_RETRY_MS`. */
const FIRST_RETRY_MS = 1000;
/** The longest wait between two tries of a down connection. */
const MAX_RETRY_MS = 30_000;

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
}

class ConnectionImpl implements Connection {
  readonly area: string;
  readonly name: string;
  readonly isRequired: boolean;
  private readonly _spec: ConnectionSpec;
  private readonly _users: string[] = [];
  private _isUp = true;
  private _timer: ReturnType<typeof setTimeout> | undefined;
  private _waitMs = FIRST_RETRY_MS;
  private _isStopped = false;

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
      return;
    }
    this._isUp = false;
    log().warn('connection down', error, {
      area: this.area,
      connection: this.name,
      required: this.isRequired,
    });
    if (!this.isRequired) {
      this._schedule();
    }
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
    this._waitMs = FIRST_RETRY_MS;
    if (this._timer !== undefined) {
      clearTimeout(this._timer);
      this._timer = undefined;
    }
    log().info('connection back', { area: this.area, connection: this.name });
  }

  private _schedule(): void {
    if (this._isStopped || this._timer !== undefined) {
      return;
    }
    this._timer = setTimeout(() => {
      this._timer = undefined;
      void this._try();
    }, this._waitMs);
    // A try never keeps the process alive.
    this._timer.unref();
    this._waitMs = Math.min(this._waitMs * 2, MAX_RETRY_MS);
  }

  private async _try(): Promise<void> {
    try {
      await (this._spec.probe ?? this._spec.open)();
      this._markUp();
    } catch {
      // Still down: logged when it went down, tried again later.
      this._schedule();
    }
  }
}

class ConnectionsImpl implements Connections {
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

/** The logger of the connections; read when it writes, so its name is never cached. */
function log(): ReturnType<typeof logger.named> {
  return logger.named('leyyo.core.Connections');
}

/** The connections of the data sources, required or optional. */
export const connections: Connections = new ConnectionsImpl();

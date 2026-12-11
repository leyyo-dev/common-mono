import { once } from 'node:events';
import { DeveloperError } from '../errors/base.error.ts';
import type { Connection } from '../provider/connections.ts';

/** A check of one dependency the service needs (a database, a cache, another service). */
export interface HealthCheckSpec {
  /** Lowercase kebab-case, e.g. `couchbase`, `sql-orders`. */
  readonly name: string;
  /** A failing critical check makes the service `DOWN`, a non-critical one `DEGRADED`. Default: `true`. */
  readonly critical?: boolean;
  /** Overrides the default timeout of the checks for this one, in milliseconds. */
  readonly timeoutMs?: number;
  /**
   * The connection it checks (`connections`): the report shows whether it is required and what
   * uses it.
   */
  readonly connection?: Connection;
  /**
   * More details while its connection is idle (never opened, left for its first use) and optional:
   * the check does not run then and answers `UP` with `{ connection: 'idle' }` and these. An idle
   * required connection is opened by the check instead (common-1756).
   */
  readonly idleDetails?: () => Readonly<Record<string, unknown>> | undefined;
  /**
   * Resolves for `UP` (with anything, or with `{ status, details }`), throws for `DOWN`. It does
   * not run while its optional `connection` is idle (see `idleDetails`); a required one that is
   * idle is opened first (`ensureOpen`), and an open that fails is `DOWN`. While its `connection` is back but
   * its restore has not succeeded (`Connection.isRestoring`: a listener, worker or subscriber
   * still waits for it), a check that passed answers `DOWN` with `{ connection: 'restoring' }`
   * added to its details. The signal
   * is aborted when the check runs out of time; `healthChecks.register` makes every check give up
   * then with the signal's reason, so a check need not watch it (it may, to cancel its work). A
   * check never logs; the report holds the result.
   */
  check(signal: AbortSignal): Promise<unknown>;
}

/**
 * The health package plugged into the core (`@leyyo/app-infra`): it runs the checks and answers
 * the readiness report. The core calls it; packages never do.
 */
export interface HealthBackend {
  /** Adds a check; called once per check. */
  register(check: HealthCheckSpec): void;
  /** The readiness report; `status` is `UP`, `DEGRADED` or `DOWN`. */
  check(): Promise<{ readonly status: string }>;
}

/**
 * The health checks of the process: a package registers a check per connection here, and a
 * transport asks whether the service is ready. Nothing runs until a health package is plugged in
 * (`@leyyo/app-infra` does it when the application imports it); the checks registered before are
 * handed to it then, so the order of the imports does not matter.
 */
export interface HealthChecks {
  /** Whether a health package is plugged in. */
  readonly isOn: boolean;
  /**
   * Adds a check, once per name and process; it runs once a health package is plugged in.
   * @throws {DeveloperError} `leyyo.core.health-checks.invalid-name` for a name that is not
   * lowercase kebab-case, `leyyo.core.health-checks.duplicate` for a name registered already.
   */
  register(check: HealthCheckSpec): void;
  /** Whether a check of this name is registered. */
  has(name: string): boolean;
  /**
   * Whether the service is ready: its readiness report is `UP` or `DEGRADED`. Without a health
   * package it is ready while it runs.
   */
  isReady(): Promise<boolean>;
  /**
   * Plugs in the health package and hands it the checks registered so far; a health package does
   * it once. The same backend again does nothing.
   * @throws {DeveloperError} `leyyo.core.health-checks.taken` when another backend is plugged in.
   */
  use(backend: HealthBackend): void;
  /** Only for tests: forgets the checks and unplugs the backend. */
  $testReset(): void;
}

/** A check name: lowercase kebab-case, the key of the readiness report. */
const CHECK_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

class HealthChecksImpl implements HealthChecks {
  private readonly _checks = new Map<string, HealthCheckSpec>();
  private _backend: HealthBackend | undefined;

  get isOn(): boolean {
    return this._backend !== undefined;
  }

  register(check: HealthCheckSpec): void {
    if (!CHECK_NAME.test(check.name)) {
      throw new DeveloperError(
        'leyyo.core.health-checks.invalid-name',
        `The health check name "${check.name}" is not lowercase kebab-case`,
        {
          name: check.name,
          hint: 'Check names are the keys of the readiness report and the health endpoints; they are lowercase kebab-case.',
          fix: "Name the check in lowercase kebab-case: healthChecks.register({ name: 'sql-orders', critical: false, check: () => ... }).",
        },
      );
    }
    if (this._checks.has(check.name)) {
      throw new DeveloperError(
        'leyyo.core.health-checks.duplicate',
        `A health check named "${check.name}" is registered already`,
        {
          name: check.name,
          hint: 'The readiness report has one entry per check name; a second check of the same name would hide the first.',
          fix: `Register "${check.name}" once per process (ask healthChecks.has('${check.name}') first), or give the second check another name.`,
        },
      );
    }
    // Every check gives up when its signal aborts, also one whose driver ignores the signal: the
    // race lives here once instead of in every package that registers a check (common-1366).
    const raced: HealthCheckSpec = { ...check, check: (signal) => this._race(check, signal) };
    this._checks.set(check.name, raced);
    this._backend?.register(raced);
  }

  has(name: string): boolean {
    return this._checks.has(name);
  }

  async isReady(): Promise<boolean> {
    if (this._backend === undefined) {
      return true;
    }
    const report = await this._backend.check();
    return report.status !== 'DOWN';
  }

  use(backend: HealthBackend): void {
    if (this._backend === backend) {
      return;
    }
    if (this._backend !== undefined) {
      throw new DeveloperError(
        'leyyo.core.health-checks.taken',
        'A health package is plugged in already; only one may run',
        {
          hint: 'The readiness report comes from one health package; a second one would run the checks twice and answer the probes differently.',
          fix: 'Import one health package (@leyyo/app-infra) in the application; in a test, reset the core first (testResets.$testRun() or healthChecks.$testReset()).',
        },
      );
    }
    this._backend = backend;
    for (const check of this._checks.values()) {
      backend.register(check);
    }
  }

  /**
   * Runs `spec.check`, rejecting with the signal's reason as soon as the signal aborts (at once
   * when it is aborted already); the work of the check is not cancelled, only no longer awaited.
   */
  private async _race(spec: HealthCheckSpec, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    const connection = spec.connection;
    // An optional connection left for its first use is healthy: nothing needs its server yet. A
    // required one is opened here, so a server that is down reads DOWN before the first call
    // (common-1756, the leyyo rule dsr.3.8).
    const idle = connection?.isIdle === true ? connection : undefined;
    if (idle !== undefined && !idle.isRequired) {
      return { status: 'UP', details: { connection: 'idle', ...spec.idleDetails?.() } };
    }
    // Ends the wait for the abort once the check settled, so no listener stays on the signal.
    const settled = new AbortController();
    const aborted = once(signal, 'abort', { signal: settled.signal }).then(() => {
      signal.throwIfAborted();
    });
    try {
      const result = await Promise.race([
        Promise.resolve().then(async () => {
          await idle?.ensureOpen();
          return spec.check(signal);
        }),
        aborted,
      ]);
      // Back, but what waited for it is not mounted again yet: nothing takes its messages.
      return spec.connection?.isRestoring === true ? this._restoring(result) : result;
    } finally {
      settled.abort();
      aborted.catch(() => undefined);
    }
  }

  /** The result of a check whose connection still restores: `DOWN`, with its details kept. */
  private _restoring(result: unknown): { status: 'DOWN'; details: Record<string, unknown> } {
    const details =
      typeof result === 'object' && result !== null && 'details' in result
        ? (result as { details?: unknown }).details
        : undefined;
    return {
      status: 'DOWN',
      details: {
        ...(typeof details === 'object' && details !== null ? details : {}),
        connection: 'restoring',
      },
    };
  }

  $testReset(): void {
    this._checks.clear();
    this._backend = undefined;
  }
}

/**
 * The health checks of the process: `healthChecks.register({ name, critical, check })`;
 * `@leyyo/app-infra` plugs in its health service.
 */
export const healthChecks: HealthChecks = new HealthChecksImpl();

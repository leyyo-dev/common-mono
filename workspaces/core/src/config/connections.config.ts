import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** The time a probe of a down connection may take by default (`CONNECTIONS_PROBE_TIMEOUT_MS`). */
export const DEFAULT_PROBE_TIMEOUT_MS = 10_000;

/** The default time callers wait for a connection's first open. */
export const DEFAULT_OPEN_TIMEOUT_MS = 30_000;

/** How often a required connection is tried at start by default (`CONNECTIONS_START_TRIES`). */
export const DEFAULT_START_TRIES = 4;

/** The settings of the connections of the data sources, read from `CONNECTIONS_*`. */
@Config('leyyo.core.ConnectionsConfig', { prefix: 'CONNECTIONS' })
export class ConnectionsConfig {
  /** `CONNECTIONS_OPEN_TIMEOUT_MS`: how long callers wait for a shared open to finish. */
  @Field('leyyo.core.Integer')
  openTimeoutMs = DEFAULT_OPEN_TIMEOUT_MS;

  /**
   * `CONNECTIONS_PROBE_TIMEOUT_MS`: how long a background try of a down optional connection
   * (its `probe`, else its `open`) may take. One that takes longer is logged, given up and tried
   * again later, so a driver without a timeout of its own never stops the tries.
   */
  @Field('leyyo.core.Integer')
  probeTimeoutMs = DEFAULT_PROBE_TIMEOUT_MS;

  /**
   * `CONNECTIONS_START_TRIES`: how often a required connection that opens at start is tried
   * before the start fails (common-1757), with growing, jittered waits (1 s, 2 s, 4 s, ...): a
   * database that comes up seconds after the service (a pod beside it) does not fail the start.
   * Each failed try is logged; 1 tries once.
   */
  @Field('leyyo.core.Integer')
  startTries = DEFAULT_START_TRIES;
}

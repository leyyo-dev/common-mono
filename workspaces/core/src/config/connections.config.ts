import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** The time a probe of a down connection may take by default (`CONNECTIONS_PROBE_TIMEOUT_MS`). */
export const DEFAULT_PROBE_TIMEOUT_MS = 10_000;

/** The default time callers wait for a connection's first open. */
export const DEFAULT_OPEN_TIMEOUT_MS = 30_000;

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
}

import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** The time limit of the whole shutdown by default (`LIFECYCLE_STOP_TIMEOUT_MS`). */
export const DEFAULT_STOP_TIMEOUT_MS = 30_000;

/** The settings of the lifecycle of the process, read from `LIFECYCLE_*`. */
@Config('leyyo.core.LifecycleConfig', { prefix: 'LIFECYCLE' })
export class LifecycleConfig {
  /**
   * `LIFECYCLE_STOP_TIMEOUT_MS`: the time limit of the whole shutdown (the hub's stop, the drain
   * and shutdown hooks). A drain that needs longer (a scheduler waiting for its runs) raises it,
   * and the force exit of the platform (`INFRA_FORCE_EXIT_AFTER_MS`, Kubernetes'
   * `terminationGracePeriodSeconds`) with it. Read when the shutdown starts; a value outside 1 to
   * 2147483647 (the longest timer of Node) falls back to the default.
   */
  @Field('leyyo.core.Integer') stopTimeoutMs = DEFAULT_STOP_TIMEOUT_MS;
}

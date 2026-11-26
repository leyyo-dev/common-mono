import { CommonConfig } from './common.config.ts';
import { config } from './engine.ts';
import type { Environment } from './environment.ts';

/** The keys that state the environment, each an alias of the other in `CommonConfig`. */
const ENVIRONMENT_KEYS: readonly string[] = ['DEPLOY_ENV', 'NODE_ENV'];

/**
 * The environment as the security checks read it. `CommonConfig.deployEnv` falls back to
 * `development` when neither `DEPLOY_ENV` nor `NODE_ENV` is set, so a developer machine needs
 * nothing; a check that opens something in development (routes without security, the metrics, the
 * API document, GraphQL introspection) reads `deployment.environment` instead, which is
 * `production` until the environment is stated. A process that forgot the key stays closed.
 */
export interface Deployment {
  /**
   * The stated environment: `DEPLOY_ENV`, else `NODE_ENV`; `production` when neither is set or
   * the config is not loaded yet.
   */
  readonly environment: Environment;
  /** Whether `DEPLOY_ENV` or `NODE_ENV` was set. */
  readonly isStated: boolean;
}

class DeploymentImpl implements Deployment {
  get environment(): Environment {
    return this.isStated ? config.get(CommonConfig).deployEnv : 'production';
  }

  get isStated(): boolean {
    return (
      config.isLoaded &&
      config.report().some((r) => ENVIRONMENT_KEYS.includes(r.key) && r.status !== 'default')
    );
  }
}

/** The environment the security checks read. */
export const deployment: Deployment = new DeploymentImpl();

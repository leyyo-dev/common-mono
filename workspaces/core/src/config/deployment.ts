import { CommonConfig } from './common.config.ts';
import { config } from './engine.ts';
import { EnvironmentItems, type Environment } from './environment.ts';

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
   * The stated environment: `DEPLOY_ENV`, else `NODE_ENV`, of the loaded config, else of the
   * process (a config loaded from other sources than the environment, as in tests); `production`
   * when neither states it.
   */
  readonly environment: Environment;
  /** Whether `DEPLOY_ENV` or `NODE_ENV` was set, in the config or in the process. */
  readonly isStated: boolean;
}

class DeploymentImpl implements Deployment {
  get environment(): Environment {
    if (this._isInConfig()) {
      return config.get(CommonConfig).deployEnv;
    }
    const given = process.env['DEPLOY_ENV'] ?? process.env['NODE_ENV'];
    return (EnvironmentItems as readonly string[]).includes(given ?? '')
      ? (given as Environment)
      : 'production';
  }

  get isStated(): boolean {
    return this._isInConfig() || this._isInProcess();
  }

  /** Whether the loaded config states the environment. */
  private _isInConfig(): boolean {
    return (
      config.isLoaded &&
      config.report().some((r) => ENVIRONMENT_KEYS.includes(r.key) && r.status !== 'default')
    );
  }

  /** Whether the process states a known environment. */
  private _isInProcess(): boolean {
    const given = process.env['DEPLOY_ENV'] ?? process.env['NODE_ENV'];
    return (EnvironmentItems as readonly string[]).includes(given ?? '');
  }
}

/** The environment the security checks read. */
export const deployment: Deployment = new DeploymentImpl();

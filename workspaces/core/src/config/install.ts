import { isolatedWorkerMode } from '../isolated/worker-mode.ts';
import { config } from './engine.ts';
import { deployEnvironment, envSource, fileSource } from './sources.ts';

const handed = isolatedWorkerMode.data?.config;
if (handed === undefined) {
  // Default sources: JSON files under `config/`, then the environment (which wins); built from
  // `process.env` now, and again from the variables of `config.load({ env })`.
  config.useDefaultSources((env) => {
    const environment = deployEnvironment(env);
    return [
      fileSource(environment === undefined ? { env } : { environment, env }),
      envSource({ env }),
    ];
  });
} else {
  // An isolated worker reads the config the main thread handed over, never its own environment
  // or files, so `config.get(X)` gives what the main thread has.
  config.$leyyo.adopt(handed);
}

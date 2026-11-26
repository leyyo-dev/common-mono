import { config } from './engine.ts';
import { deployEnvironment, envSource, fileSource } from './sources.ts';

// Default sources: JSON files under `config/`, then the environment (which wins); built from
// `process.env` now, and again from the variables of `config.load({ env })`.
config.useDefaultSources((env) => {
  const environment = deployEnvironment(env);
  return [
    fileSource(environment === undefined ? { env } : { environment, env }),
    envSource({ env }),
  ];
});

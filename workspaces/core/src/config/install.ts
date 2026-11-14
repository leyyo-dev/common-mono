import { config } from './engine.ts';
import { deployEnvironment, envSource, fileSource } from './sources.ts';

// Default sources for Node: JSON files under `config/`, then the environment (which wins).
if (!config.hasSources) {
  const environment = deployEnvironment();
  config.useSources(fileSource(environment === undefined ? {} : { environment }), envSource());
}

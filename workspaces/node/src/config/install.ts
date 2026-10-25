import { config } from '@leyyo/core';
import { envSource, fileSource } from './sources.ts';

// Default sources for Node: JSON files under `config/`, then the environment (which wins).
if (!config.hasSources) {
  const environment = process.env['DEPLOY_ENV'] ?? process.env['NODE_ENV'];
  config.useSources(fileSource(environment === undefined ? {} : { environment }), envSource());
}

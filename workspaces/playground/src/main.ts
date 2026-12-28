import { config } from '@leyyo/core';
import { runDemo } from './demo.ts';
import { PlaygroundConfig } from './config/playground.config.ts';

config.load();
const { greeting, volume } = config.get(PlaygroundConfig);
for (const line of await runDemo(greeting, volume)) {
  console.log(line);
}

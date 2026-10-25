import { runDemo } from './demo.ts';
import { env } from './env.ts';

for (const line of await runDemo(env.GREETING, env.VOLUME)) {
  console.log(line);
}

import { Config, Field, Integer } from '@leyyo/core';
import { FQN } from './namespace.ts';

/** The settings of the playground, read from `PLAYGROUND_*` by the config of `@leyyo/core`. */
@Config(FQN.of('PlaygroundConfig'), { prefix: 'PLAYGROUND' })
export class PlaygroundConfig {
  /** `PLAYGROUND_GREETING`: what the speaker of the demo says. */
  @Field('leyyo.core.PlainText')
  greeting = 'Hello from Leyyo';
  /** `PLAYGROUND_VOLUME`: how loud, 0 to 10. */
  @Field('leyyo.core.Integer')
  @Integer({ min: 0, max: 10 })
  volume = 5;
}

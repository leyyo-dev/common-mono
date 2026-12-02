import { Fqn, Isolated, isolated } from '@leyyo/core';
import type { RelayAnswers, RelayUser } from './relay-user.ts';

const user = isolated.entry<RelayUser>(
  'isolated-test.RelayUser',
  new URL('./relay-user.ts', import.meta.url),
);

/** A class that starts a worker of its own from its worker (a nested run). */
@Isolated()
@Fqn('isolated-test.Nester')
export class Nester {
  /** Runs the relay user in a nested worker, whose relayed calls reach the main thread. */
  sendAll(count: number): Promise<RelayAnswers> {
    return user.run('sendAll', [count]);
  }
}

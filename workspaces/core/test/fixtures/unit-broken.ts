import { Fqn, Inject, Injectable, OnBootstrap, OnShutdown } from '@leyyo/core';

/** What the hooks of the fixture classes did, in order. */
export const brokenLog: string[] = [];
/** Switch that makes the bootstrap of `Broken` fail. */
export const brokenSwitch = { shouldFail: true };

/** A dependency created before `Broken`; it must be shut down when the unit fails. */
@Fqn('unit-test.broken.Pool')
@Injectable()
export class Pool {
  /** Records the shutdown. */
  @OnShutdown()
  close(): void {
    brokenLog.push('pool closed');
  }
}

/** Fails at bootstrap while the switch is on. */
@Fqn('unit-test.broken.Broken')
@Injectable()
export class Broken {
  @Inject(Pool)
  accessor pool!: Pool;

  /** Fails while the switch is on. */
  @OnBootstrap()
  start(): void {
    if (brokenSwitch.shouldFail) {
      throw new Error('cannot start');
    }
    brokenLog.push('broken started');
  }
}

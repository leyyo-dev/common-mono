import { Fqn, Injectable, OnBootstrap, OnShutdown } from '@leyyo/core';

/** Fails at bootstrap every time, so every load of its unit fails and adds hook reports. */
@Fqn('unit-test.retried.Failing')
@Injectable()
export class Failing {
  /** Always fails. */
  @OnBootstrap()
  start(): void {
    throw new Error('cannot start');
  }

  /** Runs when the failed load shuts down what it created. */
  @OnShutdown()
  close(): void {
    // nothing to close
  }
}

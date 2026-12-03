import { Fqn, Inject, Injectable, OnBootstrap, OnShutdown, token } from '@leyyo/core';

/** What the hooks of the fixture class did, in order. */
export const lateLog: string[] = [];

/** Value provided by the unit's async setup. */
export const LATE_VALUE = token<string>('unit-test.late.Value');

/** A class of a unit loaded while the application runs. */
@Fqn('unit-test.late.LateGreeter')
@Injectable()
export class LateGreeter {
  @Inject(LATE_VALUE)
  accessor value!: string;

  /** Records the bootstrap. */
  @OnBootstrap()
  start(): void {
    lateLog.push(`bootstrap ${this.value}`);
  }

  /** Records the shutdown. */
  @OnShutdown()
  stop(): void {
    lateLog.push('shutdown late');
  }
}

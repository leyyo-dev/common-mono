import { Fqn, Injectable, OnBootstrap } from '@leyyo/core';

/** What the hooks of the fixture classes did, in order. */
export const refusedLog: string[] = [];

/** A class its module defines next to the entry; the unit does not list it. */
@Fqn('unit-test.refused.RefusedHelper')
@Injectable()
export class RefusedHelper {}

/** The entry of a unit loaded while the application runs; a check refuses it while a switch is on. */
@Fqn('unit-test.refused.Refused')
@Injectable()
export class Refused {
  /** Records the bootstrap. */
  @OnBootstrap()
  start(): void {
    refusedLog.push('bootstrap refused');
  }
}

import { Fqn, Injectable, OnBootstrap } from '@leyyo/core';

/** What the hooks of the fixture classes did, in order. */
export const checkedLog: string[] = [];

/** A class its module defines next to the entry; the unit does not list it. */
@Fqn('unit-test.checked.CheckedHelper')
@Injectable()
export class CheckedHelper {}

/** The entry of a unit loaded while the application runs; its classes are checked first. */
@Fqn('unit-test.checked.Checked')
@Injectable()
export class Checked {
  /** Records the bootstrap. */
  @OnBootstrap()
  start(): void {
    checkedLog.push('bootstrap checked');
  }
}

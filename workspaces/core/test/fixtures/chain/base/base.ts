// A stand-in for a driver (`@leyyo/sql-postgres`): its folder is registered as a package in the tests.
import { ChainPoolSetup } from '../pool/pool.ts';

/** The driver's setup; its field keeps a constructor of its own, so its frame is in the stack. */
export class ChainBaseSetup extends ChainPoolSetup {
  readonly driver: string = 'base';
}

/** Creates a setup with this driver's own code (its `create`). */
export function createBase(name: string): ChainBaseSetup {
  return new ChainBaseSetup(name);
}

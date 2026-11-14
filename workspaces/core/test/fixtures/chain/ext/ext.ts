// A stand-in for a driver built on another driver (`@leyyo/newsql-cockroachdb`): its folder is
// registered as a package in the tests.
import { ChainBaseSetup } from '../base/base.ts';

/** The setup of the driver on the driver: it overrides `attach()` like the newsql setups. */
export class ChainExtSetup extends ChainBaseSetup {
  override readonly driver: string = 'ext';

  override attach(): string {
    return super.attach();
  }
}

/** Creates a setup with this driver's own code (its `create`). */
export function createExt(name: string): ChainExtSetup {
  return new ChainExtSetup(name);
}

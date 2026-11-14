// A stand-in for a pool's package (`@leyyo/sql`): its folder is registered as a package in the tests.
import { attachGuard } from '@leyyo/core';

/** The setup of the pool: checked where it is created and where it is attached, like `SqlSetup`. */
export class ChainPoolSetup {
  readonly name: string;

  constructor(name: string) {
    attachGuard.check({
      kind: 'chain connection',
      name,
      owner: '@test/chain-pool',
      skipCreator: true,
    });
    this.name = name;
  }

  /** Attaches the connection; returns its name. */
  attach(): string {
    attachGuard.check({ kind: 'chain connection', name: this.name, owner: '@test/chain-pool' });
    return this.name;
  }
}

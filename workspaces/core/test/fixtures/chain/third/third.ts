// A stand-in for a third package that uses the drivers: its folder is registered as a package in
// the tests.
import { createBase } from '../base/base.ts';
import { createExt } from '../ext/ext.ts';

/** Creates a setup of the driver on the driver from this package's own code. */
export function createExtHere(name: string): unknown {
  return createExt(name);
}

/** Creates a setup of the base driver from this package's own code. */
export function createBaseHere(name: string): unknown {
  return createBase(name);
}

/** Attaches a setup from this package's own code. */
export function attachHere(setup: { attach(): unknown }): unknown {
  return setup.attach();
}

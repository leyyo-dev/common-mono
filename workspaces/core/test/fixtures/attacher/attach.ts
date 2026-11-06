// A stand-in for another package: its folder is registered as a package in the tests.

/** Attaches a setup from this package's own code. */
export function attachHere(setup: { attach(): unknown }): unknown {
  return setup.attach();
}

/** Calls a callback of the application, which attaches. */
export function callBack(fn: () => unknown): unknown {
  return fn();
}

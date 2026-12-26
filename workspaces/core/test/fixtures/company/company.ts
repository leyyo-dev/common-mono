// A stand-in for a company's library with an attach of its own: its folder is registered as a
// package in the tests.
import { BaseAttach } from '@leyyo/core';
import { createBase } from '../chain/base/base.ts';

/** The names the attach added, in order; the tests read and empty it. */
export const companyAdded: string[] = [];

class CompanyAttach extends BaseAttach {
  protected process(): void {
    // Created and added from this package's own code.
    const setup = createBase('company');
    this.add({
      attach: () => {
        companyAdded.push(setup.attach());
      },
    });
  }
}

/** The attach of the library, for the applications that use it. */
export const companyAttach = new CompanyAttach();

/** Applies the attach from this package's own code, as an import must never do. */
export function applyHere(): void {
  companyAttach.apply();
}

/** Creates a setup from this package's own code, outside any attach. */
export function createHere(name: string): unknown {
  return createBase(name);
}

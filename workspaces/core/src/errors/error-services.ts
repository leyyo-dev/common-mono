import type { BaseError } from './base.error.ts';

/**
 * The services an error received from another service went through (`services` of its answer), so
 * the service that passes it on as it is adds its own name to the list.
 */
export interface ErrorServices {
  /** The services `error` went through before it came here; `undefined` for an error made here. */
  find(error: BaseError): readonly string[] | undefined;
  /** Records the services of an error revived from an answer (`reviveError`). */
  set(error: BaseError, services: readonly string[]): void;
}

class ErrorServicesImpl implements ErrorServices {
  private readonly _byError = new WeakMap<BaseError, readonly string[]>();

  find(error: BaseError): readonly string[] | undefined {
    return this._byError.get(error);
  }

  set(error: BaseError, services: readonly string[]): void {
    this._byError.set(error, [...services]);
  }
}

/** The services the errors received from other services went through. */
export const errorServices: ErrorServices = new ErrorServicesImpl();

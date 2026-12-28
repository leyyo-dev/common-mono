import { DeveloperError, LateSetupError } from '../errors/base.error.ts';
import type { ErrorParams } from '../errors/types.ts';

/**
 * Whether the setup of the process is over. It ends when the lifecycle reaches `running`: every
 * hook, unit and deferred load of the start has finished and the classes have been checked.
 * Before that, a broken setup rule stops the start; after it, only the work that broke it fails.
 */
interface SetupState {
  isDone: boolean;
}

const SETUP_KEY = Symbol.for('leyyo.core.setup');
const state: SetupState = ((globalThis as Record<symbol, SetupState | undefined>)[SETUP_KEY] ??= {
  isDone: false,
});

/** Whether the setup is over (the lifecycle reached `running`). */
export function isSetupDone(): boolean {
  return state.isDone;
}

/**
 * Marks the setup as over; the lifecycle does it.
 * @internal
 */
export function finishSetup(): void {
  state.isDone = true;
}

/**
 * The error of a broken setup rule: a `DeveloperError` during the setup, a `LateSetupError` after
 * it. Setup checks (decorator constraints, definitions, providers...) create their errors with
 * it, so they need not know when they run. Errors of work that runs per call, and errors of changes while running,
 * never use it.
 *
 * `code` is passed through as it is: every caller writes it as a literal, with its message, `hint`
 * and `fix`, and the site's catalog of keys reads them at the call of `setupError` (the leyyo
 * `err.2.12` exception), not here.
 */
export function setupError(
  code: string,
  message: string,
  params: ErrorParams = {},
): DeveloperError {
  if (state.isDone) {
    return new LateSetupError(code, message, params);
  }
  // eslint-disable-next-line leyyo/developer-error-key -- the caller passes the key as a literal
  return new DeveloperError(code, message, params);
}

/** Back to "setup not done". Only for tests. */
export function $testResetSetup(): void {
  state.isDone = false;
}

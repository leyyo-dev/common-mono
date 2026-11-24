import { DeveloperError } from '../errors/base.error.ts';

/**
 * The developer error of a context read or write outside a context (`leyyo.core.asl.no-context`):
 * `action` names what was called; `fix` replaces the default advice.
 */
export function noContextError(action: string, fix?: string): DeveloperError {
  // Two literal calls, not `fix ?? ...`, so the site's catalog of keys reads the default fix.
  if (fix === undefined) {
    return new DeveloperError(
      'leyyo.core.asl.no-context',
      `${action} needs an active context (asl.run)`,
      {
        action,
        hint: 'The context lives in async local storage; outside asl.run(...) (or a handler call, which runs in one) there is none to use.',
        fix: `Call ${action} inside a unit of work: asl.run('app', () => ...) for startup code, or from a handler; in tests asl.$test({}, () => ...).`,
      },
    );
  }
  return new DeveloperError(
    'leyyo.core.asl.no-context',
    `${action} needs an active context (asl.run)`,
    {
      action,
      hint: 'The context lives in async local storage; outside asl.run(...) (or a handler call, which runs in one) there is none to use.',
      fix,
    },
  );
}

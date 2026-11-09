import { DeveloperError } from './base.error.ts';

/**
 * Built-in error groups: `developer` (a mistake in the code or its setup), `validation` (input
 * that does not fit), `security` (authentication and authorization), `connection` (a remote
 * service, a database, a broker). An application adds its own with `defineErrorGroup`.
 */
export const BUILTIN_ERROR_GROUPS: readonly string[] = Object.freeze([
  'developer',
  'validation',
  'security',
  'connection',
]);

const GROUP_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const GROUPS_KEY = Symbol.for('leyyo.core.error-groups');
const groups: Set<string> = ((globalThis as Record<symbol, Set<string> | undefined>)[GROUPS_KEY] ??=
  new Set(BUILTIN_ERROR_GROUPS));

/**
 * Adds an error group, e.g. `defineErrorGroup('billing')`; names are kebab-case.
 * @throws {DeveloperError} `leyyo.core.error.invalid-group` for a name that is not kebab-case.
 */
export function defineErrorGroup(name: string): void {
  if (!GROUP_NAME.test(name)) {
    throw new DeveloperError(
      'leyyo.core.error.invalid-group',
      `Error group "${name}" must be kebab-case`,
      {
        group: name,
        hint: 'Error groups are kebab-case names, like the built-in ones (validation, developer), so they read the same in every log.',
        fix: "Use lowercase words joined by -: defineErrorGroup('billing') or defineErrorGroup('payment-gateway').",
      },
    );
  }
  groups.add(name);
}

/** Whether the group is built in or was added with `defineErrorGroup`. */
export function isErrorGroup(name: string): boolean {
  return groups.has(name);
}

/**
 * Checks that a group is known.
 * @throws {DeveloperError} `leyyo.core.error.unknown-group`.
 * @internal
 */
export function assertErrorGroup(name: string): void {
  if (!groups.has(name)) {
    throw new DeveloperError(
      'leyyo.core.error.unknown-group',
      `Error group "${name}" is not defined; add it with defineErrorGroup`,
      {
        group: name,
        hint: 'An error group is known before an error class names it, so a typo never makes a group of its own.',
        fix: `Call defineErrorGroup('${name}') in a module imported before the error class, or use a built-in group.`,
      },
    );
  }
}

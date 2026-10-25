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
      { group: name },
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
      { group: name },
    );
  }
}

/**
 * A kebab-case name: provider areas, technologies and names, error groups, stereotype kinds
 * (`log-writer`, `orders-api`). Internal; never exported from the package.
 */
export const KEBAB_CASE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * The longest delay a Node.js timer waits (2³¹ − 1 ms, about 24.8 days); a longer one fires after
 * 1 ms. Internal.
 */
export const MAX_TIMER_MS = 2_147_483_647;

/**
 * Whether `value` is a plain object (`{}` or `Object.create(null)`): no array, no class instance.
 * Exported from the package, so the other Leyyo packages keep no copy of their own.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Whether the class `cls` extends `base`, directly or through other classes (never itself). */
export function extendsClass(cls: object, base: object): boolean {
  for (
    let c: unknown = Object.getPrototypeOf(cls);
    typeof c === 'function' && c !== Function.prototype;
    c = Object.getPrototypeOf(c)
  ) {
    if (c === base) {
      return true;
    }
  }
  return false;
}

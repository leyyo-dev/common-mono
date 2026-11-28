// leyyo-define:literal
const ITEMS = [
  'class',
  'method',
  'getter',
  'setter',
  'accessor',
  'field',
  'literal-value',
  'config-alias',
] as const;
/**
 * What a deprecation is about: a class or the kind of its member (`@Deprecated`), a value of a
 * literal or an enum (`defineLiteral(..., { deprecated })`), an old config key kept by `@Alias`.
 */
export type DeprecationKind = (typeof ITEMS)[number];
/** Every kind of a deprecation, as `deprecations.list()` names it. */
export const DeprecationKindItems: readonly [DeprecationKind, ...DeprecationKind[]] = ITEMS;

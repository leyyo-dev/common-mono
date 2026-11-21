// leyyo-define:literal
const ITEMS = ['strip', 'allow', 'reject'] as const;
/**
 * What a DTO does with input fields it does not declare: `strip` drops them (with a `warn` log of
 * their keys), `allow` keeps them as they came, `reject` makes them an error. On output (a DTO as
 * the answer of a handler) `reject` drops them as `strip` does: it is about what a caller sends,
 * and a new column of a row must not break an answer.
 */
export type ExtraMode = (typeof ITEMS)[number];
/** Every mode of the undeclared input fields. */
export const ExtraModeItems: readonly [ExtraMode, ...ExtraMode[]] = ITEMS;

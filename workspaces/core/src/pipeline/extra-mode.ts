// samet-define:literal
const ITEMS = ['strip', 'allow', 'reject'] as const;
/**
 * What a DTO does with input fields it does not declare: `strip` drops them (with a `warn` log of
 * their keys), `allow` keeps them as they came, `reject` makes them an error.
 */
export type ExtraMode = (typeof ITEMS)[number];
/** Every mode of the undeclared input fields. */
export const ExtraModeItems: readonly [ExtraMode, ...ExtraMode[]] = ITEMS;

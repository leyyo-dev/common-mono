// samet-define:literal
const ITEMS = ['as-is', 'kebab', 'snake', 'upper-snake'] as const;
/** How `@ConfigKey()` turns a field's name into its key: `maxBatch` as is, or `max-batch`... */
export type ConfigKeyCase = (typeof ITEMS)[number];
/** Every case of `@ConfigKey()` keys. */
export const ConfigKeyCaseItems: readonly [ConfigKeyCase, ...ConfigKeyCase[]] = ITEMS;

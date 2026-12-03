// leyyo-define:literal
const ITEMS = ['create', 'change'] as const;
/**
 * What a call's input writes, as its transport says: `create` makes a record (HTTP `POST`), so
 * every field given is set; `change` changes one (`PUT`, `PATCH`), so a field given a value is
 * updated and one given `null` is cleared (common-1726).
 */
export type InputWrite = (typeof ITEMS)[number];
/** Every `InputWrite`. */
export const InputWriteItems: readonly [InputWrite, ...InputWrite[]] = ITEMS;

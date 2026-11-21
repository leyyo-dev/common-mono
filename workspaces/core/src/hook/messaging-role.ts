// leyyo-define:literal
const ITEMS = ['reader', 'writer'] as const;
/** What an endpoint of a messaging area does: reads (a consumer, a subscriber) or writes. */
export type MessagingRole = (typeof ITEMS)[number];
/** Every messaging role. */
export const MessagingRoleItems: readonly [MessagingRole, ...MessagingRole[]] = ITEMS;

// leyyo-define:literal
const ITEMS = ['inbound', 'outbound', 'mixed'] as const;
/**
 * What a driver does with its server: `inbound` takes calls or messages (an HTTP server, a
 * scheduler), `outbound` only makes calls (an HTTP remote, a cache, a mail client), `mixed` both (a
 * broker, a queue, a database). It decides when a connection opens: an inbound one at start, an
 * outbound one on its first use, a mixed one at start only when something inbound is mounted on it.
 */
export type ConnectionDirection = (typeof ITEMS)[number];
/** Every connection direction. */
export const ConnectionDirectionItems: readonly [ConnectionDirection, ...ConnectionDirection[]] =
  ITEMS;

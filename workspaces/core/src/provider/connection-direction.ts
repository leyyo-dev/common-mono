// leyyo-define:literal
const ITEMS = ['inbound', 'outbound', 'mixed'] as const;
/**
 * What a driver does with its server: `inbound` is a server the service runs for others to connect
 * to (an MQTT broker in the process), `outbound` only makes calls (an HTTP remote, a cache, a mail
 * client, a document store), `mixed` may also be listened on (a broker, a queue, a pubsub, SQL with
 * `LISTEN`). It decides when a connection opens: an inbound one at start, an
 * outbound one on its first use, a mixed one at start only when something inbound is mounted on it.
 */
export type ConnectionDirection = (typeof ITEMS)[number];
/** Every connection direction. */
export const ConnectionDirectionItems: readonly [ConnectionDirection, ...ConnectionDirection[]] =
  ITEMS;

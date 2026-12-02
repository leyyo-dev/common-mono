// leyyo-define:literal
const ITEMS = ['none', 'opportunistic', 'verified', 'unverified'] as const;
/**
 * How a connection that a driver opens is protected, as the driver reports it to
 * `transportPolicy`: `none`, plain text (`http://`, `ws://`, a database without TLS);
 * `opportunistic`, plain at first and upgraded only when the server offers it (SMTP without
 * `requireTLS`), so an attacker on the way can strip the upgrade; `verified`, TLS with the
 * server's certificate checked; `unverified`, TLS without the check (`rejectUnauthorized: false`),
 * which anyone on the way can impersonate. Only `verified` leaves the machine without an exception.
 */
export type TransportTls = (typeof ITEMS)[number];
/** Every transport protection. */
export const TransportTlsItems: readonly [TransportTls, ...TransportTls[]] = ITEMS;

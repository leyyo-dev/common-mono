import { token } from '../di/token.ts';

/**
 * What the caller sent with the call, whatever the transport: the headers and the query of an
 * HTTP request, of the upgrade request of a WebSocket connection (for each of its messages), and
 * the address of the client. Middleware that reads credentials or the caller's headers
 * (`@Authenticate` schemes, caller enrichers) reads only this, so they work on every transport
 * that sets it and depend on none of them.
 */
export interface CallRequest {
  /** Header names in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  /** The query parameters; a list for a repeated one. */
  readonly query: Readonly<Record<string, string | readonly string[]>>;
  /**
   * The client's address as the transport's framework reports it, when it knows it. A framework
   * with a trust-proxy setting turned on (Express's `trust proxy`, which the GCP Functions
   * Framework turns on; Fastify's `trustProxy`) takes it from the left-most `X-Forwarded-For`
   * value, which the client chooses. For logs only; never base a decision on it: read `peer`.
   */
  readonly ip?: string;
  /**
   * The address the call came from that no header can change: the remote address of the
   * connection (`socket.remoteAddress`) on a server, the address the platform's own front end saw
   * on a function platform (each provider says which). A proxy's address when the call came
   * through one. Everything that trusts an address reads this one: the rate limit, the address
   * lists and the geo lookup of `@leyyo/caller-ip`, which walks the forwarded headers itself, and
   * only from trusted proxies; the trusted gateways of `@leyyo/caller-gateway`. Absent when the
   * transport does not know it; then no address is trusted.
   */
  readonly peer?: string;
}

/**
 * The request of the running call, in its handler context (`ctx.find(CALL_REQUEST)`); the
 * transport sets it with `ctx.setLocal`. Absent in calls without a caller's request (a job, an
 * event).
 */
export const CALL_REQUEST = token<CallRequest>('leyyo.core.CallRequest', { snapshot: 'omit' });

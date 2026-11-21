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
  /** The client's address, when the transport knows it. */
  readonly ip?: string;
}

/**
 * The request of the running call, in its handler context (`ctx.find(CALL_REQUEST)`); the
 * transport sets it with `ctx.setLocal`. Absent in calls without a caller's request (a job, an
 * event).
 */
export const CALL_REQUEST = token<CallRequest>('leyyo.core.CallRequest', { snapshot: 'omit' });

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
  /**
   * Whether the connection to this server is TLS, as the transport sees it: the socket is
   * encrypted on a server, the platform's front end took HTTPS on a function platform (each
   * provider says how it knows). Behind a proxy that ends TLS it is `false` for a call the client
   * made over HTTPS; `requestTls.of` reads the scheme a trusted proxy states instead. Absent when
   * the transport cannot tell.
   */
  readonly isTls?: boolean;
}

/**
 * Reads the scheme a trusted proxy states for the call (`X-Forwarded-Proto`, `Forwarded:
 * proto=`): `true` for HTTPS, `false` for plain HTTP, `undefined` when the request came from no
 * trusted proxy or the proxy stated none.
 */
export type ProxyTlsResolver = (request: CallRequest) => boolean | undefined;

/**
 * Whether a call reached the service over TLS, also behind a proxy that ends TLS (security-7):
 * what a trusted proxy states when a package that knows the trusted proxies registered how to read
 * it (`@leyyo/caller-ip` does at import), else the transport's own `CallRequest.isTls`. A header
 * of the client alone never counts: only a proxy the deploy trusts can state the scheme.
 */
export interface RequestTls {
  /** `true` over TLS, `false` in plain text, `undefined` when neither the proxy nor the transport tells. */
  of(request: CallRequest): boolean | undefined;
  /**
   * Sets how the scheme of a trusted proxy is read; one at a time, the last one set wins
   * (`undefined` removes it).
   */
  useProxyResolver(resolver: ProxyTlsResolver | undefined): void;
}

class RequestTlsImpl implements RequestTls {
  private _resolver: ProxyTlsResolver | undefined;

  of(request: CallRequest): boolean | undefined {
    return this._resolver?.(request) ?? request.isTls;
  }

  useProxyResolver(resolver: ProxyTlsResolver | undefined): void {
    this._resolver = resolver;
  }
}

/** Whether a call came over TLS (security-7). */
export const requestTls: RequestTls = new RequestTlsImpl();

/**
 * The request of the running call, in its handler context (`ctx.find(CALL_REQUEST)`); the
 * transport sets it with `ctx.setLocal`. Absent in calls without a caller's request (a job, an
 * event).
 */
export const CALL_REQUEST = token<CallRequest>('leyyo.core.CallRequest', { snapshot: 'omit' });

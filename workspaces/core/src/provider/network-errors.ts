/**
 * The codes of Node.js for a server that cannot be reached or a connection that broke: the
 * errno names of its sockets and DNS lookups, and the socket codes of undici (`fetch`). A driver
 * maps an error with one of them to its "unavailable" error (503), never to a developer error.
 * Not here on purpose: the codes of TLS (a wrong certificate is a mistake in the setup, no outage)
 * and of streams (`ERR_STREAM_PREMATURE_CLOSE`: the body of the caller may be the one that broke).
 * @see POSIX (IEEE 1003.1) errno.h
 */
const NETWORK_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'EHOSTDOWN',
  'ENETUNREACH',
  'ENETDOWN',
  'ENOTFOUND',
  'EAI_AGAIN',
  // node:dns: the DNS server gave no answer in time, or failed.
  'ETIMEOUT',
  'ESERVFAIL',
  'EPIPE',
  // No free local port is left for one more connection; a socket that is not connected any more.
  'EADDRNOTAVAIL',
  'ENOTCONN',
  'ERR_SOCKET_CLOSED',
  'ERR_SOCKET_CONNECTION_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** How deep `codeOf` follows `cause` and `errors`: a wrapped driver error is a few levels deep. */
const MAX_DEPTH = 5;

/**
 * The one table of network error codes of leyyo, for the drivers of the data sources and the
 * clients that tell "the server cannot be reached" apart from other failures.
 */
export interface NetworkErrors {
  /** The codes that mean the server cannot be reached or the connection broke. */
  readonly codes: ReadonlySet<string>;
  /**
   * The network code of an error: its own `code`, else the first one found in its `cause` chain or
   * in the `errors` of an `AggregateError` (`fetch failed` carries it in `cause`; a connect that
   * tried several addresses in `errors`), at most 5 levels deep; `undefined` when there is none.
   */
  codeOf(e: unknown): string | undefined;
  /** Whether `codeOf(e)` finds a network code. */
  isNetwork(e: unknown): boolean;
}

class NetworkErrorsImpl implements NetworkErrors {
  readonly codes: ReadonlySet<string> = NETWORK_CODES;

  codeOf(e: unknown): string | undefined {
    return this._find(e, 0, new Set());
  }

  isNetwork(e: unknown): boolean {
    return this.codeOf(e) !== undefined;
  }

  /** Walks the error, its cause and its errors; a value seen before ends the walk (a cycle). */
  private _find(e: unknown, depth: number, seen: Set<object>): string | undefined {
    if (typeof e !== 'object' || e === null || depth > MAX_DEPTH || seen.has(e)) {
      return undefined;
    }
    seen.add(e);
    const { code, cause, errors } = e as { code?: unknown; cause?: unknown; errors?: unknown };
    if (typeof code === 'string' && NETWORK_CODES.has(code)) {
      return code;
    }
    const found = this._find(cause, depth + 1, seen);
    if (found !== undefined || !Array.isArray(errors)) {
      return found;
    }
    for (const item of errors as readonly unknown[]) {
      const inner = this._find(item, depth + 1, seen);
      if (inner !== undefined) {
        return inner;
      }
    }
    return undefined;
  }
}

/**
 * The network error codes and the check of an error against them:
 * `networkErrors.isNetwork(e) ? SqlUnavailableError.from(e) : e`.
 */
export const networkErrors: NetworkErrors = new NetworkErrorsImpl();

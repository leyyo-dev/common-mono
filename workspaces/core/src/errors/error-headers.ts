/** How deep `of` follows the causes: a wrapped error is a few levels deep. */
const MAX_DEPTH = 5;

/**
 * Headers an error asks its answer to carry, for the transports that write headers (the HTTP
 * server): `WWW-Authenticate` of a 401, `Retry-After` of a 429 or 503. Kept beside the error, never
 * in its params, so they are never shown, logged or sent as part of its body, and a code that
 * knows nothing of HTTP (an auth scheme, a limiter) can still ask for them.
 * @see RFC 9110 11.6.1
 */
export interface ErrorHeaders {
  /**
   * Adds headers to the answer of `error`; a header set twice keeps the last value. Answers the
   * error, so it can be thrown at once: `throw errorHeaders.set(new UnauthorizedError(), {...})`.
   */
  set<E extends object>(error: E, headers: Readonly<Record<string, string>>): E;
  /**
   * The headers of `error`, merged with those of its causes (`cause`, the `$causes` of a
   * `BaseError`; the error's own win), or `undefined` when none asked for any.
   */
  of(error: unknown): Readonly<Record<string, string>> | undefined;
}

class ErrorHeadersImpl implements ErrorHeaders {
  private readonly _headers = new WeakMap<object, Record<string, string>>();

  set<E extends object>(error: E, headers: Readonly<Record<string, string>>): E {
    this._headers.set(error, { ...this._headers.get(error), ...headers });
    return error;
  }

  of(error: unknown): Readonly<Record<string, string>> | undefined {
    const found: Record<string, string>[] = [];
    this._collect(error, 0, new Set(), found);
    if (found.length === 0) {
      return undefined;
    }
    // The causes first, so the error's own headers win.
    const merged: Record<string, string> = {};
    for (const headers of found.reverse()) {
      Object.assign(merged, headers);
    }
    return Object.freeze(merged);
  }

  /** Collects the headers of `error` and of its causes, nearest first. */
  private _collect(
    error: unknown,
    depth: number,
    seen: Set<object>,
    found: Record<string, string>[],
  ): void {
    if (depth >= MAX_DEPTH || typeof error !== 'object' || error === null || seen.has(error)) {
      return;
    }
    seen.add(error);
    const own = this._headers.get(error);
    if (own !== undefined) {
      found.push(own);
    }
    const { cause, $causes } = error as { cause?: unknown; $causes?: unknown };
    this._collect(cause, depth + 1, seen, found);
    if (Array.isArray($causes)) {
      for (const item of $causes) {
        this._collect(item, depth + 1, seen, found);
      }
    }
  }
}

/** The headers errors ask their answers to carry. */
export const errorHeaders: ErrorHeaders = new ErrorHeadersImpl();

import { token } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

/**
 * The attributes of a cookie an answer sets, as the `Set-Cookie` header has them (`maxAge` in
 * seconds); the same fields as `SetCookie` of the `cookie` package the server writes it with.
 * @see RFC 6265 4.1
 */
export interface CookieOptions {
  /** `Max-Age`, in seconds; `0` deletes the cookie in the browser. */
  readonly maxAge?: number;
  /** `Expires`. */
  readonly expires?: Date;
  /** `Domain`. */
  readonly domain?: string;
  /** `Path`. */
  readonly path?: string;
  /** `HttpOnly`: no script of the page reads it. */
  readonly httpOnly?: boolean;
  /** `Secure`: sent over HTTPS only. */
  readonly secure?: boolean;
  /** `Partitioned` (CHIPS). */
  readonly partitioned?: boolean;
  /** `Priority`. */
  readonly priority?: 'low' | 'medium' | 'high';
  /** `SameSite`; `true` is `Strict`. */
  readonly sameSite?: boolean | 'lax' | 'strict' | 'none';
}

/**
 * Sets the status and headers of the answer from a handler or a middleware. The HTTP server
 * (leyyo/server-mono) puts it into the handler context of every call under `HTTP_RESPONSE`; a
 * package that only sets a header (leyyo/entity-mono's `ETag`) reads it from here, without
 * depending on the server.
 */
export interface HttpResponseControl {
  /** The status of a successful answer; errors keep their own. */
  setStatus(status: number): void;
  /** A response header, e.g. `setHeader('Cache-Control', 'no-store')`. */
  setHeader(name: string, value: string): void;
  /**
   * Answers text instead of JSON: the handler returns a string, sent as it is with this media
   * type, e.g. `setContentType('text/plain; version=0.0.4; charset=utf-8')` for Prometheus.
   * Errors are still JSON.
   */
  setContentType(type: string): void;
  /**
   * Sets a cookie in the answer (`Set-Cookie`), e.g.
   * `setCookie('session', id, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 3600 })`.
   * Setting the same name again replaces it; `maxAge: 0` deletes it in the browser.
   */
  setCookie(name: string, value: string, options?: CookieOptions): void;
}

/** The status and headers of the running HTTP call's answer: `ctx.find(HTTP_RESPONSE)`. */
export const HTTP_RESPONSE = token<HttpResponseControl>(FQN.of('Response'));

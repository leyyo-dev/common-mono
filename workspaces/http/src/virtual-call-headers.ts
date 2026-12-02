import { headerAliases } from '@leyyo/core';

/** The settings `virtualCallHeaders.check` checks a virtual call's own headers against. */
export interface VirtualCallLimits {
  /** The headers a call may set itself, any case; another one is refused. */
  readonly allowed: readonly string[];
  /** More headers no call may set, any case, beside the fixed ones (`neverSet`). */
  readonly denied: readonly string[];
  /** The most headers a call may set. */
  readonly maxHeaders: number;
  /** The most bytes of the names and values of a call's headers, as UTF-8. */
  readonly maxHeaderBytes: number;
}

/**
 * Why `virtualCallHeaders.check` refuses a call's own headers: they are too many or too large
 * (`tooLarge`, a 431 for the caller), or one of them may not be set (`notAllowed`, its name in
 * lower case, a 400 for the caller). The caller answers with an error class of its own.
 */
export type VirtualCallRefusal =
  | {
      readonly tooLarge: {
        /** The number of the call's headers. */
        readonly headers: number;
        /** The bytes of their names and values. */
        readonly bytes: number;
        readonly maxHeaders: number;
        readonly maxBytes: number;
      };
    }
  | { readonly notAllowed: string };

/**
 * The header rules of a virtual call: an HTTP call that runs through the routes of the server
 * inside another request or connection, such as an entry of a bulk request (`@leyyo/app-bulk`) or
 * an `http` message of a WebSocket (`@leyyo/websocket-live`). Such a call runs as the caller of
 * the request or connection that carries it: it may set only the headers its settings allow, never
 * one of who the caller is, where the call comes from or what it carries across services, and its
 * answer keeps only the result headers that are safe in a JSON body.
 *
 * The rules are pure; the settings (which headers, how many, how large) and the errors stay with
 * the caller.
 * @see RFC 9110 5.1
 * @see RFC 6265 5.4
 */
export interface VirtualCallHeaders {
  /**
   * The headers no call may ever set, in lower case: the caller's credentials, cookies and proof
   * of possession, the host and the forwarding headers (`Via` too), the gateway's `caller`, the
   * trace, baggage, correlation and deadline (`Request-Timeout`), and the headers of the body or
   * the connection. An alias of one of them (`headerAliases`) is refused as it is.
   */
  readonly neverSet: ReadonlySet<string>;
  /** The prefixes of headers no call may ever set: those a proxy writes about the call. */
  readonly neverSetPrefixes: readonly string[];
  /**
   * The headers of an answer a virtual call keeps, in lower case; others stay out of the JSON it
   * is sent in, above all `Set-Cookie`, whose `HttpOnly` cookie would be readable there.
   */
  readonly resultHeaders: ReadonlySet<string>;
  /** The header names of a list, trimmed and in lower case, without empty ones. */
  names(list: readonly string[]): Set<string>;
  /**
   * Whether no call may ever set the header: one of `neverSet`, under a prefix of
   * `neverSetPrefixes`, or one of `denied` (all in lower case; `name` is compared as given).
   */
  isNeverSet(name: string, denied?: ReadonlySet<string>): boolean;
  /**
   * The headers of a settings list of allowed headers that no call may ever set (`isNeverSet`,
   * with `denied` as more of them), in lower case; empty when the list is fine. A caller refuses
   * such settings at start.
   */
  refused(allowed: readonly string[], denied: readonly string[]): string[];
  /**
   * Why a call's own headers are refused, or `undefined` when they are fine (also when it has
   * none): more of them than `maxHeaders` or more bytes than `maxHeaderBytes` first, then the
   * first one that `allowed` does not list or no call may set.
   */
  check(
    headers: Readonly<Record<string, string>>,
    limits: VirtualCallLimits,
  ): VirtualCallRefusal | undefined;
  /**
   * The cookies of a `Cookie` header a call gets from the request that carries it: all of them
   * when `names` is `undefined`, only those it names otherwise (none when it is empty), joined
   * with `; `.
   */
  cookies(header: string, names: readonly string[] | undefined): string;
  /**
   * The headers of an answer that `resultHeaders` lists (any case), with their names and values
   * as given (a value may be a list, as for a header sent more than once).
   */
  ofResult<V>(headers: Readonly<Record<string, V>>): Record<string, V>;
}

const NEVER_SET: ReadonlySet<string> = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'dpop',
  'host',
  ':authority',
  'forwarded',
  'x-real-ip',
  'caller',
  'traceparent',
  'tracestate',
  'baggage',
  'correlation-id',
  'via',
  'request-timeout',
  'content-length',
  'content-type',
  'content-encoding',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'upgrade',
  'expect',
  'te',
  'trailer',
]);

const NEVER_SET_PREFIXES: readonly string[] = ['x-forwarded-', 'proxy-'];

const RESULT_HEADERS: ReadonlySet<string> = new Set([
  'cache-control',
  'correlation-id',
  'content-language',
  'content-location',
  'deprecation',
  'etag',
  'expires',
  'last-modified',
  'link',
  'location',
  'retry-after',
  'sunset',
  'vary',
]);

const NO_DENIED: ReadonlySet<string> = new Set();

class VirtualCallHeadersImpl implements VirtualCallHeaders {
  readonly neverSet = NEVER_SET;
  readonly neverSetPrefixes = NEVER_SET_PREFIXES;
  readonly resultHeaders = RESULT_HEADERS;

  names(list: readonly string[]): Set<string> {
    return new Set(list.map((h) => h.trim().toLowerCase()).filter((h) => h !== ''));
  }

  isNeverSet(name: string, denied: ReadonlySet<string> = NO_DENIED): boolean {
    if (
      NEVER_SET.has(name) ||
      denied.has(name) ||
      NEVER_SET_PREFIXES.some((p) => name.startsWith(p))
    ) {
      return true;
    }
    // The alias of such a header (`x-correlation-id`) is read as it, so it is refused too.
    const plain = headerAliases.nameOf(name);
    return plain !== undefined && plain !== name && this.isNeverSet(plain, denied);
  }

  refused(allowed: readonly string[], denied: readonly string[]): string[] {
    const deniedNames = this.names(denied);
    return [...this.names(allowed)].filter((h) => this.isNeverSet(h, deniedNames));
  }

  check(
    headers: Readonly<Record<string, string>>,
    limits: VirtualCallLimits,
  ): VirtualCallRefusal | undefined {
    const own = Object.entries(headers);
    if (own.length === 0) {
      return undefined;
    }
    const bytes = own.reduce((sum, [n, v]) => sum + Buffer.byteLength(n) + Buffer.byteLength(v), 0);
    if (own.length > limits.maxHeaders || bytes > limits.maxHeaderBytes) {
      return {
        tooLarge: {
          headers: own.length,
          bytes,
          maxHeaders: limits.maxHeaders,
          maxBytes: limits.maxHeaderBytes,
        },
      };
    }
    const allowed = this.names(limits.allowed);
    const denied = this.names(limits.denied);
    for (const [name] of own) {
      const lower = name.trim().toLowerCase();
      if (!allowed.has(lower) || this.isNeverSet(lower, denied)) {
        return { notAllowed: lower };
      }
    }
    return undefined;
  }

  cookies(header: string, names: readonly string[] | undefined): string {
    if (names === undefined) {
      return header;
    }
    const kept = new Set(names.map((n) => n.trim()));
    return header
      .split(';')
      .map((c) => c.trim())
      .filter((c) => kept.has(c.split('=')[0]?.trim() ?? ''))
      .join('; ');
  }

  ofResult<V>(headers: Readonly<Record<string, V>>): Record<string, V> {
    return Object.fromEntries(
      Object.entries(headers).filter(([name]) => RESULT_HEADERS.has(name.toLowerCase())),
    );
  }
}

/** The header rules of virtual calls: bulk entries, WebSocket `http` messages. */
export const virtualCallHeaders: VirtualCallHeaders = new VirtualCallHeadersImpl();

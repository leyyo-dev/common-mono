import { asl, systemInfo, token, type HeaderBag } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

/** One hop of a `Via` header: `1.1 orders-service`, `HTTP/2 edge (Acme CDN)`. */
export interface ViaHop {
  /** The protocol the hop received the message with: `1.1`, `HTTP/2`. */
  readonly protocol: string;
  /** The host or pseudonym of the hop, with its port when it gave one. */
  readonly by: string;
  /** The comment of the hop, with its parentheses: `(Acme CDN)`. */
  readonly comment?: string;
}

/** The header name. */
const HEADER = 'Via';
const HEADER_LENGTH = HEADER.length;
/** The most hops kept of an incoming header: the last ones, the nearest to this service. */
const MAX_HOPS = 32;
/** One hop: a protocol, a host or pseudonym, and an optional comment. */
const HOP = /^([!#$%&'*+.^_`|~0-9A-Za-z/-]+)\s+([!#$%&'*+.^_`|~0-9A-Za-z:[\]-]+)(?:\s+(\(.*\)))?$/;
/** What a pseudonym of this service may not hold (an RFC 9110 token, no `:`). */
const NOT_TOKEN = /[^!#$%&'*+.^_`|~0-9A-Za-z-]/g;

/** The hops of the incoming call, kept in its context. */
const HOPS = token<readonly ViaHop[]>(FQN.of('Via'), { snapshot: 'omit' });

/**
 * The `Via` header of HTTP: the hops a request went through. A server keeps the hops of an
 * incoming call (`fromInbound`); an outgoing call made inside it carries them on, with this
 * service as the last hop (`1.1 orders-service`), so the service it calls sees the whole way and a
 * loop between services shows in its logs. An answer of the service writes no `Via`: only a proxy
 * or gateway that forwards a message adds one, and an origin server answers its own.
 * @see RFC 9110 7.6.3
 */
export interface ViaHeader {
  /** The header name: `Via`. */
  readonly header: string;
  /**
   * The hops of a `Via` value, in their order (the first is the farthest); hops that are not
   * well-formed are left out.
   */
  parse(value: string | undefined): ViaHop[];
  /** The `Via` value of hops: `1.0 fred, 1.1 p.example.net`. */
  format(hops: readonly ViaHop[]): string;
  /**
   * Keeps the hops of an incoming call's `Via` (any case) in its context, the last 32 of them;
   * nothing outside a context or without the header.
   */
  fromInbound(headers: HeaderBag): void;
  /** The hops of the active call's `Via`; empty without one. */
  readonly hops: readonly ViaHop[];
  /**
   * The hop of this service: `1.1` and the service name (`systemInfo.serviceName`, `leyyo` when
   * it has none) as its pseudonym.
   */
  readonly own: ViaHop;
  /**
   * Writes `Via` into outgoing headers: the hops of the active call and this service as the last
   * one; a `Via` the headers already hold (any case) gets this service added to it instead.
   */
  toHeaders(headers: Record<string, string>): void;
}

class ViaHeaderImpl implements ViaHeader {
  get header(): string {
    return HEADER;
  }

  parse(value: string | undefined): ViaHop[] {
    if (value === undefined) {
      return [];
    }
    const hops: ViaHop[] = [];
    for (const part of this._split(value)) {
      const match = HOP.exec(part.trim());
      if (match === null) {
        continue;
      }
      const [, protocol = '', by = '', comment] = match;
      hops.push(comment === undefined ? { protocol, by } : { protocol, by, comment });
    }
    return hops;
  }

  format(hops: readonly ViaHop[]): string {
    return hops
      .map((h) =>
        h.comment === undefined ? `${h.protocol} ${h.by}` : `${h.protocol} ${h.by} ${h.comment}`,
      )
      .join(', ');
  }

  fromInbound(headers: HeaderBag): void {
    // Every call comes here and few carry a `Via`: the names are told by their length first, no
    // list of entries is made, and the context is asked only when there are hops (server-532).
    let value: string | undefined;
    for (const key in headers) {
      if (key.length !== HEADER_LENGTH || key.toLowerCase() !== 'via') {
        continue;
      }
      const raw = Object.hasOwn(headers, key) ? headers[key] : undefined;
      if (raw !== undefined) {
        value = typeof raw === 'string' ? raw : raw.join(', ');
        break;
      }
    }
    if (value === undefined) {
      return;
    }
    const hops = this.parse(value);
    if (hops.length > 0 && asl.isActive) {
      asl.set(HOPS, hops.slice(-MAX_HOPS));
    }
  }

  get hops(): readonly ViaHop[] {
    return asl.find(HOPS) ?? [];
  }

  get own(): ViaHop {
    const name = systemInfo.serviceName?.replace(NOT_TOKEN, '-');
    return { protocol: '1.1', by: name === undefined || name === '' ? 'leyyo' : name };
  }

  toHeaders(headers: Record<string, string>): void {
    const given = Object.keys(headers).find((k) => k.toLowerCase() === 'via');
    const own = this.format([this.own]);
    if (given !== undefined) {
      const value = headers[given] ?? '';
      Reflect.deleteProperty(headers, given);
      headers[HEADER] = value.trim() === '' ? own : `${value}, ${own}`;
      return;
    }
    const hops = this.hops;
    headers[HEADER] = hops.length === 0 ? own : `${this.format(hops)}, ${own}`;
  }

  /** The hops of a value: split at the commas outside a comment. */
  private _split(value: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < value.length; index++) {
      const char = value[index];
      if (char === '(') {
        depth++;
      } else if (char === ')' && depth > 0) {
        depth--;
      } else if (char === ',' && depth === 0) {
        parts.push(value.slice(start, index));
        start = index + 1;
      }
    }
    parts.push(value.slice(start));
    return parts;
  }
}

/** The `Via` header of the active call: `viaHeader.hops`, `viaHeader.toHeaders(headers)`. */
export const viaHeader: ViaHeader = new ViaHeaderImpl();

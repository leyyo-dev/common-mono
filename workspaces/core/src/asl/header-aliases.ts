import { HEADER_NAME } from '../config/correlation.config.ts';
import { DeveloperError } from '../errors/base.error.ts';
import type { HeaderBag } from './correlation.ts';

/**
 * Leyyo's own request headers, lower case: the names carry no `X-` (RFC 6648), and each one is
 * also accepted as `X-<name>` from a client or a proxy that still sends the old form. `Caller` is
 * left out on purpose: only the gateway writes it, and a gateway that strips a client's `Caller`
 * would let an `X-Caller` through, which would then be read as the trusted caller.
 */
const OWN_NAMES: readonly string[] = [
  'correlation-id',
  'idempotency-key',
  'api-key',
  'csrf-token',
  'app-expected-version',
  'request-timeout',
];

/** The old prefix of custom headers. */
const X_PREFIX = 'x-';

/**
 * The other names Leyyo's own request headers arrive under: `X-Correlation-Id`,
 * `X-Idempotency-Key`, ... (the `X-` form RFC 6648 retired), and the names a provider in front of
 * the service gives them (`X-Acme-Tenant-Id` for `Tenant-Id`). Every alias is read as the plain
 * name on input; answers and outgoing calls only ever use the plain names. The core reads the
 * correlation id with it before any middleware runs; a server renames the headers of a request
 * once, when it comes in (`normalize`), so every later reader sees the plain names.
 * @see RFC 6648 3
 */
export interface HeaderAliases {
  /** The plain names, lower case, whose `X-` form is accepted. */
  readonly names: readonly string[];
  /**
   * Adds plain names whose `X-` form is accepted, e.g. the header of a package of its own:
   * `headerAliases.own('Tenant-Id')`. Never a header only a trusted hop writes (the gateway's
   * `Caller`): its alias would pass a gateway that strips only the plain name.
   * @throws {DeveloperError} `leyyo.core.header-alias.invalid-name` for a name that is not a header
   * name, or one that starts with `X-`.
   */
  own(...names: readonly string[]): void;
  /**
   * Reads `alias` as `name`: the header a provider in front of the service renamed,
   * `headerAliases.rename('X-Acme-Tenant-Id', 'Tenant-Id')`. A later rename of the same alias
   * replaces it.
   * @throws {DeveloperError} `leyyo.core.header-alias.invalid-name` for a name that is not a header
   * name or a name equal to its alias.
   */
  rename(alias: string, name: string): void;
  /** The plain name (lower case) an incoming header name stands for, or `undefined`. */
  nameOf(alias: string): string | undefined;
  /**
   * The value of `name` in incoming headers (any case), else of one of its aliases (the `X-` form,
   * a rename): the plain name wins when both came. The first value of a list.
   */
  find(headers: HeaderBag, name: string): string | undefined;
  /**
   * The headers with every alias renamed to its plain name in lower case, as a server keeps them;
   * an alias whose plain name came too is dropped. The same object when no alias came.
   */
  normalize<V>(headers: Readonly<Record<string, V>>): Readonly<Record<string, V>>;
  /** Drops the names and renames given in code. Only for tests. */
  $testReset(): void;
}

/** The value of a header, or the first of a list. */
function firstOf(raw: string | readonly string[] | undefined): string | undefined {
  return typeof raw === 'string' ? raw : raw?.[0];
}

class HeaderAliasesImpl implements HeaderAliases {
  private _names = new Set(OWN_NAMES);
  private _renames = new Map<string, string>();

  get names(): readonly string[] {
    return [...this._names];
  }

  own(...names: readonly string[]): void {
    for (const name of names) {
      this._check(name);
      if (name.toLowerCase().startsWith(X_PREFIX)) {
        throw new DeveloperError(
          'leyyo.core.header-alias.invalid-name',
          `A header of its own carries no X- prefix: ${name}`,
          {
            name,
            hint: 'RFC 6648 retired the X- prefix; the plain name is the header, and its X- form is accepted on input for it.',
            fix: `Give the name without X-, e.g. headerAliases.own('${name.slice(2)}').`,
          },
        );
      }
      this._names.add(name.toLowerCase());
    }
  }

  rename(alias: string, name: string): void {
    this._check(alias);
    this._check(name);
    if (alias.toLowerCase() === name.toLowerCase()) {
      throw new DeveloperError(
        'leyyo.core.header-alias.invalid-name',
        `A header cannot be its own alias: ${alias}`,
        {
          alias,
          name,
          hint: 'An alias is the other name a header arrives under; the plain name is read as it is.',
          fix: "Give the name the provider sends and the plain name, e.g. headerAliases.rename('X-Acme-Tenant-Id', 'Tenant-Id').",
        },
      );
    }
    this._renames.set(alias.toLowerCase(), name.toLowerCase());
  }

  nameOf(alias: string): string | undefined {
    const lower = alias.toLowerCase();
    const renamed = this._renames.get(lower);
    if (renamed !== undefined) {
      return renamed;
    }
    if (!lower.startsWith(X_PREFIX)) {
      return undefined;
    }
    const plain = lower.slice(X_PREFIX.length);
    return this._names.has(plain) ? plain : undefined;
  }

  find(headers: HeaderBag, name: string): string | undefined {
    const plain = name.toLowerCase();
    // Servers keep incoming names in lower case (`node:http`, Fastify, the edge adapters): the
    // plain name is one lookup, and a request reads several headers (common-1892).
    const direct = Object.hasOwn(headers, plain) ? firstOf(headers[plain]) : undefined;
    if (direct !== undefined) {
      return direct;
    }
    // The `X-` form of any name asked for, so a header renamed in config (`CORRELATION_HEADER`)
    // is read in its `X-` form too. `for...in` and no text per header: a name can only be the plain
    // one, its `X-` form or a rename by its length, so the other names are never lowered, and a
    // value is read only of a name that fits (server-532).
    const plainLength = plain.length;
    const prefixedLength = plainLength + X_PREFIX.length;
    const renames = this._renames.size === 0 ? undefined : this._renames;
    let alias: string | undefined;
    for (const key in headers) {
      const length = key.length;
      if (length !== plainLength && length !== prefixedLength && renames === undefined) {
        continue;
      }
      if (!Object.hasOwn(headers, key)) {
        continue;
      }
      const lower = key.toLowerCase();
      if (lower === plain) {
        const value = firstOf(headers[key]);
        if (value !== undefined) {
          return value;
        }
        continue;
      }
      if (
        alias === undefined &&
        ((length === prefixedLength && lower.startsWith(X_PREFIX) && lower.endsWith(plain)) ||
          renames?.get(lower) === plain)
      ) {
        alias = firstOf(headers[key]);
      }
    }
    return alias;
  }

  normalize<V>(headers: Readonly<Record<string, V>>): Readonly<Record<string, V>> {
    let out: Record<string, V> | undefined;
    for (const key of Object.keys(headers)) {
      const plain = this.nameOf(key);
      if (plain === undefined) {
        continue;
      }
      out ??= { ...headers };
      const value = out[key] as V;
      Reflect.deleteProperty(out, key);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === plain)) {
        out[plain] = value;
      }
    }
    return out ?? headers;
  }

  $testReset(): void {
    this._names = new Set(OWN_NAMES);
    this._renames = new Map();
  }

  /** @throws {DeveloperError} `leyyo.core.header-alias.invalid-name` for a non-header name. */
  private _check(name: string): void {
    if (!HEADER_NAME.test(name)) {
      throw new DeveloperError(
        'leyyo.core.header-alias.invalid-name',
        `Not an HTTP header name: ${name}`,
        {
          name,
          hint: 'A header alias names an HTTP header, so it must be a valid header name (RFC 9110 token).',
          fix: "Give a header name without spaces or separators, e.g. headerAliases.rename('X-Acme-Tenant-Id', 'Tenant-Id').",
        },
      );
    }
  }
}

/** The aliases of Leyyo's own request headers: `headerAliases.normalize(request.headers)`. */
export const headerAliases: HeaderAliases = new HeaderAliasesImpl();

import { BlockList, isIP } from 'node:net';
import { deployment } from '../config/deployment.ts';
import { config } from '../config/engine.ts';
import { TransportConfig } from '../config/transport.config.ts';
import type { Environment } from '../config/environment.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { healthChecks } from './health-checks.ts';
import { TransportTlsItems, type TransportTls } from './transport-tls.ts';

/**
 * The exception of one connection from the transport policy: it may leave the machine without
 * verified TLS (a service mesh that does mTLS for it, a legacy server on a closed network). The
 * reason says why, for the reader of the health output and of the warning.
 */
export interface TransportInsecure {
  /**
   * Why the connection needs no verified TLS: `'mTLS by the Istio sidecar'`. Required in
   * `staging` and `production`; a blank one is taken in `development` and `test` only, and never
   * hides the reason of the trusted network (`TRANSPORT_TRUSTED_REASON`) for a host it names. An
   * exception whose reason is `undefined` is no exception (an unset config field).
   */
  readonly reason?: string | undefined;
}

/** One connection a driver opens, as it reports it to `transportPolicy.check`. */
export interface TransportConnection {
  /** What it is, lowercase kebab-case: the driver (`postgres`, `smtp`, `gremlin`) or `http`, `jwks`. */
  readonly kind: string;
  /** The connection or client name (`main`, `orders`); `main` when missing. */
  readonly name?: string | undefined;
  /**
   * Where it goes: a URL (`https://idp.example/jwks`), `host[:port]`, `[v6]:port`, or a Unix socket
   * path (`/var/run/postgresql`), which never leaves the machine. Credentials in a URL are never
   * shown: errors and the listing keep its host and port only.
   */
  readonly address: string;
  /** How it is protected as the driver will open it, after its defaults and `.native(...)`. */
  readonly tls: TransportTls;
  /** Whether it carries credentials (a password, an API key, a token). */
  readonly hasCredentials: boolean;
  /** The connection's exception (`insecure: { reason }` of its options). */
  readonly insecure?: TransportInsecure | undefined;
  /**
   * Where the developer sets it, for the fix of an error: `SQL_POSTGRES_* or
   * .configure({ ... })`. The kind's options when missing.
   */
  readonly setting?: string | undefined;
}

/** What `transportPolicy.check` decided for a connection it let through. */
export type TransportVerdict = 'secure' | 'loopback' | 'exception';

/** A connection let through by its exception, as the health output and `exceptions()` list it. */
export interface TransportException {
  readonly kind: string;
  readonly name: string;
  /** The host and port only; never credentials, a path or a query. */
  readonly address: string;
  readonly tls: TransportTls;
  readonly hasCredentials: boolean;
  /** The reason of the exception; `undefined` for a blank one (development and test only). */
  readonly reason: string | undefined;
  /** The environment it was accepted in (`deployment.environment`). */
  readonly environment: Environment;
  /**
   * The pattern of `TRANSPORT_TRUSTED_HOSTS` its host matched, when the trusted network let it
   * through; missing for an exception of the connection itself (`insecure`).
   */
  readonly trustedHost?: string;
}

/**
 * The transport policy of every connection that leaves the machine (todo common-1660): secure by
 * default whatever the environment. Each driver reports its connection (`check`) before it opens
 * it, after its defaults and `.native(...)`, and the policy decides; no driver checks the
 * environment itself.
 *
 * - `verified` TLS goes anywhere.
 * - A loopback address (`127.0.0.0/8`, `::1`, `localhost`, a Unix socket) never leaves the machine
 *   and goes as it is: a developer machine and its containers need no setting.
 * - Anything else (`none`, `opportunistic`, `unverified`) is refused off loopback unless the
 *   connection has an exception, `insecure: { reason }`, or its host is in the trusted network of
 *   the deployment (`TransportConfig`: `TRANSPORT_TRUSTED_HOSTS` with `TRANSPORT_TRUSTED_REASON`,
 *   e.g. `*.svc.cluster.local` behind a service mesh doing mTLS), which counts as an exception with
 *   that reason. The connection's own `insecure` wins when it states a reason; a blank one counts
 *   as none, so the trusted network decides for its hosts. In `development` and `test` the exception
 *   is accepted, with a warning once; in `staging` and `production` (an unstated environment is
 *   `production`, `deployment.environment`) a blank reason is refused. Every accepted exception is
 *   listed by `exceptions()` and in the health output (the non-critical check
 *   `transport-exceptions`, `UP` with the list in its details), and warned about once.
 * @see RFC 9325
 * @see RFC 8314
 */
export interface TransportPolicy {
  /**
   * Decides a connection; the driver calls it before it opens one, and lets the error out (at
   * start for a connection opened or checked there).
   * @returns `secure` for verified TLS, `loopback` for one that never leaves the machine,
   * `exception` for one let through by its `insecure` or by the trusted network.
   * @throws {DeveloperError} `leyyo.core.transport.refused` off loopback without verified TLS
   * and without an exception; `leyyo.core.transport.no-reason` for an exception without a reason
   * in `staging` or `production`; `leyyo.core.transport.invalid` for a report that is not one
   * (an unknown `tls`, a blank `kind` or `address`).
   */
  check(connection: TransportConnection): TransportVerdict;
  /**
   * Whether an address never leaves the machine: a host of `127.0.0.0/8`, `::1` (also as an
   * IPv4-mapped `::ffff:127.x.x.x`), `localhost`, or a Unix socket path. Takes what `address` of
   * `check` takes.
   */
  isLoopback(address: string): boolean;
  /**
   * The host of an address as `check` reads it: the host name of a URL (without brackets), the
   * host of `host[:port]` or `[v6]:port`, the path of a Unix socket.
   */
  hostOf(address: string): string;
  /** The connections let through by their exceptions, in the order they were first checked. */
  exceptions(): readonly TransportException[];
  /** Only for tests: forgets the exceptions. */
  $testReset(): void;
}

/** The name of the health check that lists the exceptions. */
const HEALTH_CHECK = 'transport-exceptions';

/** A kind: lowercase kebab-case. */
const KIND = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The environments where an exception needs no reason. */
const LOOSE: ReadonlySet<Environment> = new Set(['development', 'test']);

class TransportPolicyImpl implements TransportPolicy {
  private readonly _exceptions = new Map<string, TransportException>();
  private readonly _warnedPatterns = new Set<string>();
  private readonly _loopback = this._loopbackList();

  check(connection: TransportConnection): TransportVerdict {
    this._checkReport(connection);
    if (connection.tls === 'verified') {
      return 'secure';
    }
    if (this.isLoopback(connection.address)) {
      return 'loopback';
    }
    const name = connection.name ?? 'main';
    const shown = this._shown(connection.address);
    const setting = connection.setting ?? `the options of ${connection.kind}`;
    // A blank option states nothing: it never hides the reason of the trusted network.
    const own = connection.insecure?.reason;
    const isOwnStated = own !== undefined && own.trim() !== '';
    const trusted = isOwnStated ? undefined : this._trustedOf(this.hostOf(connection.address));
    const reason = trusted === undefined ? own : trusted.reason;
    if (reason === undefined) {
      throw new DeveloperError(
        'leyyo.core.transport.refused',
        `${connection.kind} (${name}) would leave the machine ${this._words(connection.tls)}: ${shown}`,
        {
          kind: connection.kind,
          name,
          address: shown,
          tls: connection.tls,
          hasCredentials: connection.hasCredentials,
          hint: `Off loopback a connection goes with verified TLS in every environment: anyone on the way could read ${connection.hasCredentials ? 'its credentials and ' : ''}its data, or answer in place of the server.${this._tlsHint(connection.tls)}`,
          fix: `Use TLS with the certificate verified (https://, wss://, ssl: true; a private CA goes to the driver's ca option, never rejectUnauthorized: false), in ${setting}. Only when something else protects the path, state it: for a whole network (a service mesh doing mTLS), once for the deployment, TRANSPORT_TRUSTED_HOSTS=*.svc.cluster.local with TRANSPORT_TRUSTED_REASON; for this connection alone (a legacy server on a closed network), insecure: { reason: 'closed network' }.`,
        },
      );
    }
    const environment = deployment.environment;
    const isBlank = reason.trim() === '';
    if (isBlank && !LOOSE.has(environment)) {
      throw new DeveloperError(
        'leyyo.core.transport.no-reason',
        trusted === undefined
          ? `The exception of ${connection.kind} (${name}) gives no reason, and ${environment} needs one: ${shown}`
          : `The trusted network (${trusted.pattern}) gives no reason, and ${environment} needs one: ${shown}`,
        {
          kind: connection.kind,
          name,
          address: shown,
          tls: connection.tls,
          environment,
          ...(trusted === undefined ? {} : { trustedHost: trusted.pattern }),
          hint: `In staging and production every connection that leaves the machine ${this._words(connection.tls)} is listed with its reason (the health output, leyyo doctor), so whoever reads the list knows why it is allowed.`,
          fix:
            trusted === undefined
              ? `Give the reason in ${setting}: insecure: { reason: 'mTLS by the mesh' }; or use TLS with the certificate verified and drop the exception.`
              : "Set TRANSPORT_TRUSTED_REASON to why the trusted hosts need no verified TLS (TRANSPORT_TRUSTED_REASON='service mesh mTLS (Istio)'), or remove the pattern from TRANSPORT_TRUSTED_HOSTS.",
        },
      );
    }
    this._accept(
      connection,
      name,
      shown,
      isBlank ? undefined : reason,
      environment,
      trusted?.pattern,
    );
    return 'exception';
  }

  isLoopback(address: string): boolean {
    const host = this.hostOf(address);
    if (host.startsWith('/')) {
      return true;
    }
    const lower = host.toLowerCase().replace(/\.$/, '');
    if (lower === 'localhost') {
      return true;
    }
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)?.[1];
    const ip = mapped ?? lower;
    const family = isIP(ip);
    return family !== 0 && this._loopback.check(ip, family === 4 ? 'ipv4' : 'ipv6');
  }

  hostOf(address: string): string {
    const given = address.trim();
    if (given.startsWith('/')) {
      return given;
    }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(given)) {
      if (!URL.canParse(given)) {
        return given;
      }
      const url = new URL(given);
      return url.hostname.replace(/^\[(.*)\]$/, '$1');
    }
    const bracketed = /^\[([^\]]+)\](:\d+)?$/.exec(given);
    if (bracketed?.[1] !== undefined) {
      return bracketed[1];
    }
    // A bare IPv6 address has several colons; host:port has one.
    const colons = given.split(':').length - 1;
    return colons === 1 ? given.slice(0, given.indexOf(':')) : given;
  }

  exceptions(): readonly TransportException[] {
    return [...this._exceptions.values()];
  }

  $testReset(): void {
    this._exceptions.clear();
    this._warnedPatterns.clear();
  }

  /**
   * Refuses a report that is not one, so a driver's mistake never passes as `verified`.
   * @throws {DeveloperError} `leyyo.core.transport.invalid`.
   */
  private _checkReport(connection: TransportConnection): void {
    const problem = !(TransportTlsItems as readonly string[]).includes(connection.tls)
      ? `tls is ${connection.tls}`
      : !KIND.test(connection.kind)
        ? `kind is not lowercase kebab-case: ${connection.kind}`
        : connection.address.trim() === ''
          ? 'address is blank'
          : undefined;
    if (problem !== undefined) {
      throw new DeveloperError(
        'leyyo.core.transport.invalid',
        `A transport report of ${connection.kind} is not valid: ${problem}`,
        {
          kind: connection.kind,
          problem,
          hint: 'The policy decides by the report of the driver; a report it cannot read could pass a connection that should be refused.',
          fix: `Report the kind in kebab-case, the address the driver connects to, and tls as one of ${TransportTlsItems.join(', ')}: transportPolicy.check({ kind: 'postgres', address: host, tls: 'verified', hasCredentials: true }).`,
        },
      );
    }
  }

  /** Keeps an accepted exception, lists it in the health output, and warns about it once. */
  private _accept(
    connection: TransportConnection,
    name: string,
    shown: string,
    reason: string | undefined,
    environment: Environment,
    trustedHost: string | undefined,
  ): void {
    const entry: TransportException = {
      kind: connection.kind,
      name,
      address: shown,
      tls: connection.tls,
      hasCredentials: connection.hasCredentials,
      reason,
      environment,
      ...(trustedHost === undefined ? {} : { trustedHost }),
    };
    this._exceptions.set(`${connection.kind}\u0000${name}\u0000${shown}`, entry);
    if (!healthChecks.has(HEALTH_CHECK)) {
      healthChecks.register({
        name: HEALTH_CHECK,
        critical: false,
        check: () => Promise.resolve({ status: 'UP', details: { exceptions: this.exceptions() } }),
      });
    }
    if (trustedHost !== undefined) {
      // Once per pattern, not per connection: the trusted network is one decision.
      if (!this._warnedPatterns.has(trustedHost)) {
        this._warnedPatterns.add(trustedHost);
        developerWarnings.warn(
          'leyyo.core.transport.trusted',
          `Hosts matching ${trustedHost} leave the machine without verified TLS by the trusted network`,
          {
            trustedHost,
            reason: reason ?? '(none)',
            environment,
            hint: 'TRANSPORT_TRUSTED_HOSTS names this pattern, so the transport policy lets its connections leave the machine without verified TLS; each one is listed in the health output (transport-exceptions).',
            fix: 'Use TLS with the certificate verified and drop the pattern from TRANSPORT_TRUSTED_HOSTS when the path allows it.',
          },
        );
      }
      return;
    }
    developerWarnings.warn(
      'leyyo.core.transport.exception',
      `${connection.kind} (${name}) leaves the machine ${this._words(connection.tls)} by its exception: ${shown}`,
      {
        kind: connection.kind,
        name,
        address: shown,
        tls: connection.tls,
        hasCredentials: connection.hasCredentials,
        reason: reason ?? '(none)',
        environment,
        hint: 'The connection has insecure: { reason }, so the transport policy lets it leave the machine without verified TLS; it is listed in the health output (transport-exceptions).',
        fix: 'Use TLS with the certificate verified and drop the exception when the path allows it.',
      },
    );
  }

  /**
   * The pattern of `TRANSPORT_TRUSTED_HOSTS` a host matches, with the reason; `undefined` when
   * none matches or the config is not loaded. A pattern is an exact host, or `*.` and a domain
   * matched on whole labels: `*.svc` matches `orders.prod.svc`, never `evilsvc.com` or `svc`.
   */
  private _trustedOf(
    host: string,
  ): { readonly pattern: string; readonly reason: string } | undefined {
    if (!config.isLoaded) {
      return undefined;
    }
    const { trustedHosts, trustedReason } = config.get(TransportConfig);
    const lower = host.toLowerCase().replace(/\.$/, '');
    const pattern = trustedHosts.find((p) => {
      const given = p.toLowerCase();
      return given.startsWith('*.') ? lower.endsWith(given.slice(1)) : lower === given;
    });
    return pattern === undefined ? undefined : { pattern, reason: trustedReason ?? '' };
  }

  /** The host and port of an address, without credentials, a path or a query. */
  private _shown(address: string): string {
    const given = address.trim();
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(given) && URL.canParse(given)) {
      const url = new URL(given);
      return `${url.protocol}//${url.host}`;
    }
    // host:port, [v6]:port or a socket path; drop anything before an @ (user:password@host).
    return given.slice(given.lastIndexOf('@') + 1);
  }

  /** How a protection reads in a message. */
  private _words(tls: TransportTls): string {
    switch (tls) {
      case 'none':
        return 'in plain text';
      case 'opportunistic':
        return 'with TLS only when the server offers it';
      case 'unverified':
        return "with TLS that does not verify the server's certificate";
      case 'verified':
        return 'with verified TLS';
    }
  }

  /** The part of the hint about a protection that is not plain text. */
  private _tlsHint(tls: TransportTls): string {
    switch (tls) {
      case 'opportunistic':
        return ' An upgrade only when the server offers it is stripped by anyone on the way (RFC 3207 security considerations).';
      case 'unverified':
        return ' TLS without the certificate check is accepted by any server, an impostor too.';
      case 'none':
      case 'verified':
        return '';
    }
  }

  /** The loopback ranges: `127.0.0.0/8` and `::1`. */
  private _loopbackList(): BlockList {
    const list = new BlockList();
    list.addSubnet('127.0.0.0', 8, 'ipv4');
    list.addAddress('::1', 'ipv6');
    return list;
  }
}

/** The transport policy of the process. */
export const transportPolicy: TransportPolicy = new TransportPolicyImpl();

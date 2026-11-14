import { ErrorDef, NotAcceptableError, UnsupportedMediaTypeError } from '@leyyo/core';

/**
 * The client asked for an answer in a version the route does not have (`Accept: application/json;
 * version=3`), or refused every version it has. 406.
 */
@ErrorDef({
  message: '{{method}} {{path}} has no answer of version {{version}}; it has {{versions}}',
  fqn: 'leyyo.http.UnacceptableVersionError',
})
export class UnacceptableVersionError extends NotAcceptableError {}

/**
 * The client sent a body of a version the route does not have (`Content-Type: application/json;
 * version=3`). 415.
 */
@ErrorDef({
  message: '{{method}} {{path}} takes no body of version {{version}}; it has {{versions}}',
  fqn: 'leyyo.http.UnsupportedVersionError',
})
export class UnsupportedVersionError extends UnsupportedMediaTypeError {}

/** What `mediaVersion.pick` chooses from. */
export interface VersionChoice {
  /** The method and the path of the route, for the errors. */
  readonly method: string;
  readonly path: string;
  /** The versions the route has (`@Version`; 1 without it). */
  readonly versions: readonly number[];
  /** The request's `Accept` header. */
  readonly accept: string | undefined;
  /** The request's `Content-Type` header. */
  readonly contentType: string | undefined;
}

/**
 * API versions in media types: `application/json; version=2` in `Content-Type` (the body) and in
 * `Accept` (the answer). Only the media types the server writes itself carry a version of ours
 * (`application/json`, `application/*+json`, NDJSON, `text/event-stream`); the `version` of
 * another type (Prometheus' `text/plain; version=0.0.4`) is that format's own. No version means
 * version 1, so clients written before versioning never break.
 */
export interface MediaVersion {
  /**
   * The version a `Content-Type` names, as written (`'2'`); `undefined` when it names none.
   */
  ofContentType(header: string | undefined): string | undefined;
  /**
   * The versions an `Accept` header takes, best first (by `q`, then as written): a range without
   * a version of ours takes version 1; a missing or empty header takes version 1 only. A version
   * refused with `q=0` is left out. `isNamed` tells whether a range named a version of ours.
   */
  ofAccept(header: string | undefined): {
    readonly versions: readonly string[];
    readonly isNamed: boolean;
  };
  /**
   * The version of the route that answers a request. The body's version (`Content-Type`) wins
   * when it names one: the route must have it (else 415), and an `Accept` that names versions
   * must take it (else 406); an `Accept` that names none leaves the answer to the body's
   * version. Without a body version it is the best version of `Accept` the route has (else 406).
   * @throws {UnsupportedVersionError} The route has no version of the body.
   * @throws {UnacceptableVersionError} The route has no version the client takes.
   */
  pick(choice: VersionChoice): number;
  /**
   * A media type naming a version: `of('application/json; charset=utf-8', 2)` is
   * `application/json; charset=utf-8; version=2`. Version 1 is never written, so the answers of
   * version 1 stay as they were before versioning.
   */
  of(type: string, version: number): string;
}

/** The media types whose `version` parameter is ours. */
const VERSIONED = /^(application\/(json|[a-z0-9.+-]+\+json|x-ndjson|jsonl)|text\/event-stream)$/;
/** A version: a positive whole number without leading zeros. */
const VERSION = /^[1-9][0-9]{0,8}$/;

/** One media range of a header: our version if it names one, and its `q`. */
interface MediaRange {
  readonly version: string | undefined;
  readonly q: number;
  /** The type is one of ours (`VERSIONED`); only these refuse a version with `q=0`. */
  readonly isOurs: boolean;
}

class MediaVersionImpl implements MediaVersion {
  ofContentType(header: string | undefined): string | undefined {
    return header === undefined ? undefined : this._rangeOf(header).version;
  }

  ofAccept(header: string | undefined): {
    readonly versions: readonly string[];
    readonly isNamed: boolean;
  } {
    const ranges = (header ?? '')
      .split(',')
      .filter((part) => part.trim() !== '')
      .map((part) => this._rangeOf(part));
    if (ranges.length === 0) {
      return { versions: ['1'], isNamed: false };
    }
    // `text/html;q=0` refuses HTML, not version 1 of our types.
    const refused = new Set(
      ranges.filter((r) => r.q <= 0 && r.isOurs).map((r) => r.version ?? '1'),
    );
    const taken = ranges
      .filter((r) => r.q > 0)
      // A stable sort: ranges of the same q keep their written order.
      .sort((a, b) => b.q - a.q)
      .map((r) => r.version ?? '1')
      .filter((v) => !refused.has(v));
    return {
      versions: [...new Set(taken)],
      isNamed: ranges.some((r) => r.q > 0 && r.version !== undefined),
    };
  }

  pick(choice: VersionChoice): number {
    const has = (version: string): boolean =>
      VERSION.test(version) && choice.versions.includes(Number(version));
    const params = {
      method: choice.method,
      path: choice.path,
      versions: [...choice.versions].sort((a, b) => a - b).join(', '),
    };
    const accept = this.ofAccept(choice.accept);
    const body = this.ofContentType(choice.contentType);
    if (body !== undefined) {
      if (!has(body)) {
        throw new UnsupportedVersionError({ ...params, version: body });
      }
      if (accept.isNamed && !accept.versions.includes(body)) {
        throw new UnacceptableVersionError({ ...params, version: accept.versions[0] ?? body });
      }
      return Number(body);
    }
    const found = accept.versions.find(has);
    if (found === undefined) {
      throw new UnacceptableVersionError({ ...params, version: accept.versions[0] ?? '1' });
    }
    return Number(found);
  }

  of(type: string, version: number): string {
    return version > 1 ? `${type}; version=${String(version)}` : type;
  }

  /** A media range: its version if the type is ours, and its `q` (1 by default). */
  private _rangeOf(text: string): MediaRange {
    const [type = '', ...parts] = text.split(';');
    const params = new Map(
      parts.map((part) => {
        const at = part.indexOf('=');
        const name = (at < 0 ? part : part.slice(0, at)).trim().toLowerCase();
        const value = at < 0 ? '' : part.slice(at + 1).trim();
        return [name, value.replace(/^"(.*)"$/, '$1')] as const;
      }),
    );
    const q = params.has('q') ? Number(params.get('q')) : 1;
    const isOurs = VERSIONED.test(type.trim().toLowerCase());
    const version = isOurs ? params.get('version') : undefined;
    return { version: version === '' ? undefined : version, q: Number.isNaN(q) ? 1 : q, isOurs };
  }
}

/** API versions in media types: `mediaVersion.pick(...)`, `mediaVersion.of(type, 2)`. */
export const mediaVersion: MediaVersion = new MediaVersionImpl();

import { backgroundWork } from '../lifecycle/background-work.ts';

/** The deprecation of an object: since when, until when, and what replaces it. */
export interface DeprecatedOptions {
  /** The first version that deprecates it, `major.minor` (`2.4`) or `major.minor.patch`. */
  readonly since: string;
  /** The first version without it, `major.minor` (`3.0`) or `major.minor.patch`. */
  readonly removeIn: string;
  /**
   * What to use instead (`OrderService.place`, `leyyo.sales.PlaceOrder`); left out when nothing does.
   * On a route a path (`/v2/orders`) is sent as its successor (`deprecations.toHeaders`).
   */
  readonly use?: string;
  /**
   * The day it was deprecated, `YYYY-MM-DD` (UTC): a route sends it as `Deprecation: @<epoch
   * seconds>` (`deprecations.toHeaders`). Left out, no header is sent.
   * @see RFC 9745
   */
  readonly deprecatedAt?: string;
  /**
   * The day it stops working, `YYYY-MM-DD` (UTC), after `deprecatedAt`: a route sends it as
   * `Sunset: <IMF-fixdate>` (`deprecations.toHeaders`). Left out, no header is sent.
   * @see RFC 8594
   */
  readonly sunset?: string;
}

/** The deprecation of a class itself, on its own metadata (a subclass is not deprecated by it). */
const CLASS_MARK = Symbol.for('leyyo.core.deprecated.class');
/** The deprecated members of a class by name, on its metadata; a subclass copies its parent's. */
const MEMBER_MARKS = Symbol.for('leyyo.core.deprecated.members');

type Metadata = Record<PropertyKey, unknown>;

/** The metadata of a class, read with the symbol the polyfill of the core set. */
function metadataOf(cls: unknown): Metadata | undefined {
  const key = (Symbol as { metadata?: symbol }).metadata;
  if (key === undefined || typeof cls !== 'function') {
    return undefined;
  }
  return ((cls as unknown as Record<symbol, unknown>)[key] ?? undefined) as Metadata | undefined;
}

/**
 * The marks `@Deprecated` leaves on the metadata of a class, and the `DeveloperWarning` of a use
 * (`leyyo.core.deprecated.used`). It imports nothing that logs, so the error classes and the
 * container (which the log imports) can ask it; the warning is loaded and written lazily.
 * @internal
 */
export interface DeprecationMarks {
  /** Writes the deprecation of a class, or of its member `member`, on its decorator metadata. */
  mark(metadata: object, member: string | undefined, options: DeprecatedOptions): void;
  /** The deprecation of the class itself; a subclass of a deprecated class is not deprecated. */
  ofClass(cls: unknown): DeprecatedOptions | undefined;
  /** The deprecation of the member `member` of `cls`, declared on it or on a parent. */
  ofMember(cls: unknown, member: string): DeprecatedOptions | undefined;
  /**
   * Warns once about a use of a deprecated class (`member` left out) or member: the
   * `DeveloperWarning` `leyyo.core.deprecated.used`, naming what replaces it.
   * @param cls The class that declares it.
   */
  warn(cls: unknown, member: string | undefined, options: DeprecatedOptions): void;
  /** Forgets which uses were warned about. Only for tests. */
  $testReset(): void;
}

class DeprecationMarksImpl implements DeprecationMarks {
  /** The classes (with their members) warned about; each once per process. */
  private _warned = new WeakMap<object, Set<string>>();

  mark(metadata: object, member: string | undefined, options: DeprecatedOptions): void {
    const md = metadata as Metadata;
    if (member === undefined) {
      md[CLASS_MARK] = options;
      return;
    }
    if (!Object.hasOwn(md, MEMBER_MARKS)) {
      const inherited = md[MEMBER_MARKS] as Map<string, DeprecatedOptions> | undefined;
      md[MEMBER_MARKS] = new Map(inherited);
    }
    (md[MEMBER_MARKS] as Map<string, DeprecatedOptions>).set(member, options);
  }

  ofClass(cls: unknown): DeprecatedOptions | undefined {
    const key = (Symbol as { metadata?: symbol }).metadata;
    // A subclass without decorators of its own reads its parent's metadata as a static.
    if (key === undefined || typeof cls !== 'function' || !Object.hasOwn(cls, key)) {
      return undefined;
    }
    const md = metadataOf(cls);
    return md !== undefined && Object.hasOwn(md, CLASS_MARK)
      ? (md[CLASS_MARK] as DeprecatedOptions)
      : undefined;
  }

  ofMember(cls: unknown, member: string): DeprecatedOptions | undefined {
    const marks = metadataOf(cls)?.[MEMBER_MARKS] as Map<string, DeprecatedOptions> | undefined;
    return marks?.get(member);
  }

  warn(cls: unknown, member: string | undefined, options: DeprecatedOptions): void {
    if (typeof cls !== 'function') {
      return;
    }
    let warned = this._warned.get(cls);
    if (warned === undefined) {
      warned = new Set();
      this._warned.set(cls, warned);
    }
    const id = member ?? '';
    if (warned.has(id)) {
      return;
    }
    warned.add(id);
    // The stack of the use, taken now: the warning is made once its modules are loaded.
    const holder: { stack?: string } = {};
    Error.captureStackTrace(holder);
    const target = cls as abstract new (...args: never[]) => unknown;
    backgroundWork.defer(
      Promise.all([
        import('../errors/developer-where.ts'),
        import('../log/developer-warnings.ts'),
        import('./fqn.ts'),
      ]).then(([{ developerWhere }, { developerWarnings }, { peekFqn }]) => {
        const name = peekFqn(target) ?? target.name;
        const label = member === undefined ? name : `${name}.${member}`;
        const instead = options.use === undefined ? '' : `; use ${options.use}`;
        const where = developerWhere.find(holder.stack);
        developerWarnings.warn(
          'leyyo.core.deprecated.used',
          `${label} is deprecated since ${options.since} and removed in ${options.removeIn}${instead}`,
          {
            name: label,
            since: options.since,
            removeIn: options.removeIn,
            ...(options.use === undefined ? {} : { use: options.use }),
            ...(where === undefined ? {} : { where }),
            hint: `${label} still works until ${options.removeIn}, which no longer has it.`,
            fix:
              options.use === undefined
                ? `Stop using ${label} before moving to ${options.removeIn}.`
                : `Use ${options.use} instead of ${label} before moving to ${options.removeIn}.`,
          },
          member === undefined ? { cls: target } : { cls: target, member },
        );
      }),
    );
  }

  $testReset(): void {
    this._warned = new WeakMap();
  }
}

/**
 * The marks of `@Deprecated` and the warning of a use.
 * @internal
 */
export const deprecationMarks: DeprecationMarks = new DeprecationMarksImpl();

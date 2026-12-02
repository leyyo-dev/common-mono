import { backgroundWork } from '../lifecycle/background-work.ts';
import type { DeprecationKind } from './deprecation-kind.ts';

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
  /**
   * Where a reader learns more about the deprecation (a migration guide): an `https:` address or a
   * path of the service (`/docs/orders-v1`). A route sends it as
   * `Link: <...>; rel="deprecation"; type="text/html"` next to `Deprecation` and `Sunset`
   * (`deprecations.toHeaders`).
   * @see RFC 9745 3
   */
  readonly details?: string;
}

/** A deprecated object, as `deprecations.list()` names it. */
export interface Deprecation extends DeprecatedOptions {
  /**
   * The FQN of the class, or of its member (`<class FQN>.<member>`); the class name without one. A
   * value of a literal or an enum is `<literal FQN>#<value>`, an old config key of `@Alias`
   * `<config FQN>.<field>#<KEY>`.
   */
  readonly fqn: string;
  /** What is deprecated: the class, the kind of its member, a literal value or a config alias. */
  readonly kind: DeprecationKind;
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
  /**
   * Keeps the deprecated values of a literal or an enum (`defineLiteral(..., { deprecated })`),
   * for `valueOf`, `warnValue` and `deprecations.list()`.
   * @param owner The list of the literal, or the enum object; its FQN is read when listed.
   */
  markValues(owner: object, deprecated: ReadonlyMap<string, DeprecatedOptions>): void;
  /** The deprecation of a value of a literal or an enum, by its text. */
  valueOf(owner: object, value: string): DeprecatedOptions | undefined;
  /**
   * Warns once about a deprecated value of a literal or an enum that an input carried: the
   * `DeveloperWarning` `leyyo.core.deprecated.used`, naming `<literal FQN>#<value>`.
   */
  warnValue(owner: object, value: string, options: DeprecatedOptions): void;
  /**
   * Warns once about a config key set for a deprecated field (`@Deprecated` on a `@Config`
   * field): the `DeveloperWarning` `leyyo.core.deprecated.used`, naming the key. It counts as the
   * warning of the field, so the input of the section does not warn about it again.
   */
  warnKey(cls: unknown, member: string, key: string, options: DeprecatedOptions): void;
  /**
   * Warns once about an old config key that gave a field its value through a deprecated `@Alias`:
   * the `DeveloperWarning` `leyyo.core.deprecated.used`, naming the old key and the field's own.
   */
  warnAlias(
    cls: unknown,
    member: string,
    alias: string,
    key: string,
    options: DeprecatedOptions,
  ): void;
  /**
   * Adds the deprecations of another kind of object to `deprecations.list()` (the config adds its
   * deprecated aliases); read at every `list()`.
   */
  addLister(lister: () => readonly Deprecation[]): void;
  /** The deprecated values of the literals and enums, by their list or object. */
  values(): ReadonlyMap<object, ReadonlyMap<string, DeprecatedOptions>>;
  /** The listers added with `addLister`. */
  listers(): readonly (() => readonly Deprecation[])[];
  /** Forgets which uses were warned about. Only for tests. */
  $testReset(): void;
}

class DeprecationMarksImpl implements DeprecationMarks {
  /** The classes (with their members) warned about; each once per process. */
  private _warned = new WeakMap<object, Set<string>>();
  /** The deprecated values of literals and enums, by their list or object. */
  private readonly _values = new Map<object, ReadonlyMap<string, DeprecatedOptions>>();
  private readonly _listers: (() => readonly Deprecation[])[] = [];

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
    if (typeof cls !== 'function' || !this._isFirst(cls, member ?? '')) {
      return;
    }
    const target = cls as abstract new (...args: never[]) => unknown;
    this._emit(
      (fqnOf) => {
        const name = fqnOf(target) ?? target.name;
        const label = member === undefined ? name : `${name}.${member}`;
        return {
          name: label,
          message: `${label} is deprecated since ${options.since} and removed in ${options.removeIn}`,
          hint: `${label} still works until ${options.removeIn}, which no longer has it.`,
          fix:
            options.use === undefined
              ? `Stop using ${label} before moving to ${options.removeIn}.`
              : `Use ${options.use} instead of ${label} before moving to ${options.removeIn}.`,
        };
      },
      options,
      member === undefined ? { cls: target } : { cls: target, member },
    );
  }

  markValues(owner: object, deprecated: ReadonlyMap<string, DeprecatedOptions>): void {
    if (deprecated.size > 0) {
      this._values.set(owner, deprecated);
    }
  }

  valueOf(owner: object, value: string): DeprecatedOptions | undefined {
    return this._values.get(owner)?.get(value);
  }

  warnValue(owner: object, value: string, options: DeprecatedOptions): void {
    if (!this._isFirst(owner, `#${value}`)) {
      return;
    }
    this._emit((fqnOf) => {
      const label = `${fqnOf(owner) ?? 'literal'}#${value}`;
      return {
        name: label,
        message: `The value ${value} of ${fqnOf(owner) ?? 'a literal'} is deprecated since ${options.since} and removed in ${options.removeIn}`,
        hint: `${value} is still accepted until ${options.removeIn}, which no longer has it.`,
        fix:
          options.use === undefined
            ? `Stop sending ${value} before moving to ${options.removeIn}.`
            : `Send ${options.use} instead of ${value} before moving to ${options.removeIn}.`,
      };
    }, options);
  }

  warnKey(cls: unknown, member: string, key: string, options: DeprecatedOptions): void {
    if (typeof cls !== 'function' || !this._isFirst(cls, member)) {
      return;
    }
    const target = cls as abstract new (...args: never[]) => unknown;
    this._emit(
      (fqnOf) => {
        const label = `${fqnOf(target) ?? target.name}.${member}`;
        return {
          name: label,
          key,
          message: `The config key ${key} sets ${label}, which is deprecated since ${options.since} and removed in ${options.removeIn}`,
          hint: `${key} is still read until ${options.removeIn}, which no longer has ${label}.`,
          fix:
            options.use === undefined
              ? `Remove ${key} from the config before moving to ${options.removeIn}.`
              : `Set ${options.use} instead of ${key} before moving to ${options.removeIn}.`,
        };
      },
      options,
      { cls: target, member },
    );
  }

  warnAlias(
    cls: unknown,
    member: string,
    alias: string,
    key: string,
    options: DeprecatedOptions,
  ): void {
    if (typeof cls !== 'function' || !this._isFirst(cls, `${member}#${alias}`)) {
      return;
    }
    const target = cls as abstract new (...args: never[]) => unknown;
    this._emit(
      (fqnOf) => ({
        name: `${fqnOf(target) ?? target.name}.${member}#${alias}`,
        key: alias,
        message: `The config key ${alias} is deprecated since ${options.since} and removed in ${options.removeIn}`,
        hint: `${alias} is the old name of ${key}; it is still read until ${options.removeIn}, which reads only ${key}.`,
        fix: `Rename ${alias} to ${options.use ?? key} in the environment or the config files before moving to ${options.removeIn}.`,
      }),
      { ...options, use: options.use ?? key },
      { cls: target, member },
    );
  }

  addLister(lister: () => readonly Deprecation[]): void {
    this._listers.push(lister);
  }

  values(): ReadonlyMap<object, ReadonlyMap<string, DeprecatedOptions>> {
    return this._values;
  }

  listers(): readonly (() => readonly Deprecation[])[] {
    return this._listers;
  }

  $testReset(): void {
    this._warned = new WeakMap();
  }

  /** Whether `id` of `owner` was not warned about yet; marks it warned. */
  private _isFirst(owner: object, id: string): boolean {
    let warned = this._warned.get(owner);
    if (warned === undefined) {
      warned = new Set();
      this._warned.set(owner, warned);
    }
    if (warned.has(id)) {
      return false;
    }
    warned.add(id);
    return true;
  }

  /**
   * Writes the warning `leyyo.core.deprecated.used` once its modules are loaded, with the stack of
   * the use taken now. `text` builds the name, message, `hint` and `fix` with the FQN reader.
   */
  private _emit(
    text: (fqnOf: (target: object) => string | undefined) => {
      readonly name: string;
      readonly key?: string;
      readonly message: string;
      readonly hint: string;
      readonly fix: string;
    },
    options: DeprecatedOptions,
    target?: { readonly cls: abstract new (...args: never[]) => unknown; readonly member?: string },
  ): void {
    const holder: { stack?: string } = {};
    Error.captureStackTrace(holder);
    backgroundWork.defer(
      Promise.all([
        import('../errors/developer-where.ts'),
        import('../log/developer-warnings.ts'),
        import('./fqn.ts'),
      ]).then(([{ developerWhere }, { developerWarnings }, { peekFqn }]) => {
        const { name, key, message, hint, fix } = text(peekFqn);
        const instead = options.use === undefined ? '' : `; use ${options.use}`;
        const where = developerWhere.find(holder.stack);
        developerWarnings.warn(
          'leyyo.core.deprecated.used',
          `${message}${instead}`,
          {
            name,
            ...(key === undefined ? {} : { key }),
            since: options.since,
            removeIn: options.removeIn,
            ...(options.use === undefined ? {} : { use: options.use }),
            ...(where === undefined ? {} : { where }),
            hint,
            fix,
          },
          target,
        );
      }),
    );
  }
}

/**
 * The marks of `@Deprecated` and the warning of a use.
 * @internal
 */
export const deprecationMarks: DeprecationMarks = new DeprecationMarksImpl();

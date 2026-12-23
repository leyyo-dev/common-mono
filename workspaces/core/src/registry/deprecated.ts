import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from './builtins.ts';
import { deprecationCheck } from './deprecation-check.ts';
import { deprecationMarks, type DeprecatedOptions, type Deprecation } from './deprecation-marks.ts';
import { logger } from '../log/logger.ts';
import { getFqn } from './fqn.ts';
import { registry, type AnyClass } from './registry.ts';

/** A path `use` names that a route sends as its successor: `/v2/orders`, nothing a header breaks on. */
const SUCCESSOR_PATH = /^\/[^\s<>"]*$/;

/** The declaring class of a member, found from `this` by the metadata its decorator saw. */
function declaringClass(self: unknown, metadata: object): unknown {
  const key = (Symbol as { metadata?: symbol }).metadata;
  let cls: unknown =
    typeof self === 'function' ? self : (self as { constructor?: unknown } | null)?.constructor;
  while (typeof cls === 'function') {
    if (
      key !== undefined &&
      Object.hasOwn(cls, key) &&
      (cls as unknown as Record<symbol, unknown>)[key] === metadata
    ) {
      return cls;
    }
    cls = Object.getPrototypeOf(cls) as unknown;
  }
  return undefined;
}

/** `fn` that warns about the deprecated member before every call (once per process). */
function warningCall<F extends (...args: never[]) => unknown>(
  fn: F,
  member: string,
  metadata: object,
  options: DeprecatedOptions,
): F {
  const wrapped = function (this: unknown, ...args: Parameters<F>): unknown {
    deprecationMarks.warn(declaringClass(this, metadata), member, options);
    return fn.apply(this, args);
  };
  Object.defineProperty(wrapped, 'name', { value: fn.name });
  return wrapped as unknown as F;
}

const deprecatedDef = builtin('leyyo.core.Deprecated', () =>
  registry.define<DeprecatedOptions>({
    fqn: 'leyyo.core.Deprecated',
    targets: ['class', 'method', 'getter', 'setter', 'accessor', 'field'],
    repeat: 'once',
    inherit: 'none',
    tags: ['deprecation'],
    validate(options) {
      deprecationCheck.validate(options, '@Deprecated');
    },
    onDecorate(options, context) {
      if (context.kind !== 'class' && context.private) {
        throw new DeveloperError(
          'leyyo.core.deprecated.private-member',
          `@Deprecated is on the private member ${String(context.name)}`,
          {
            member: String(context.name),
            hint: 'Only what other code can use is deprecated; a private member is removed without a notice.',
            fix: `Remove @Deprecated from ${String(context.name)}.`,
          },
        );
      }
      deprecationMarks.mark(
        context.metadata,
        context.kind === 'class' ? undefined : String(context.name),
        options,
      );
    },
    replace(options, value, context) {
      const member = String(context.name);
      const metadata = context.metadata;
      switch (context.kind) {
        case 'method':
        case 'getter':
        case 'setter':
          return warningCall(value as (...args: never[]) => unknown, member, metadata, options);
        case 'accessor': {
          const target = value as ClassAccessorDecoratorTarget<unknown, unknown>;
          return {
            get(this: unknown): unknown {
              deprecationMarks.warn(declaringClass(this, metadata), member, options);
              return target.get.call(this);
            },
            set(this: unknown, next: unknown): void {
              deprecationMarks.warn(declaringClass(this, metadata), member, options);
              target.set.call(this, next);
            },
          };
        }
        case 'class':
        case 'field':
          // A class is warned about where it is used (the container, errors), a field where an
          // input carries it.
          return undefined;
      }
    },
  }),
);

/**
 * Marks a class or a public member as deprecated before it is removed:
 * `@Deprecated({ since: '2.4', removeIn: '3.0', use: 'OrderService.place' })`. Its use is the
 * `DeveloperWarning` `leyyo.core.deprecated.used` naming the replacement (once per object and
 * process): a call of a method, getter, setter or accessor; an instance of a class made by the
 * container or an error of an error class; a DTO field an input carries. `deprecations.list()`
 * names every deprecated object by its FQN. On a route the days `deprecatedAt` and `sunset` become
 * the `Deprecation` and `Sunset` headers (`deprecations.toHeaders`). Keep the JSDoc `@deprecated` tag next to it: only the
 * tag makes the editor strike a use through.
 * @throws {DeveloperError} `leyyo.core.deprecated.invalid-version` for a version that is not
 * `major.minor[.patch]`, `leyyo.core.deprecated.removal-not-after` for a `removeIn` not after
 * `since`, `leyyo.core.deprecated.invalid-date` for a `deprecatedAt` or `sunset` that is not a day
 * `YYYY-MM-DD`, `leyyo.core.deprecated.sunset-not-after` for a `sunset` not after `deprecatedAt`,
 * `leyyo.core.deprecated.empty-use` for an empty `use`, `leyyo.core.deprecated.invalid-details`
 * for a `details` that is neither an `https:` address nor a path,
 * `leyyo.core.deprecated.private-member` on a private member; when the class is defined.
 */
export const Deprecated = deprecatedDef.factory((options: DeprecatedOptions) =>
  deprecatedDef.decorate(options),
);

export type { Deprecation } from './deprecation-marks.ts';

/** The objects deprecated with `@Deprecated`, for the manifest, the site and `leyyo doctor`. */
export interface Deprecations {
  /**
   * Every deprecated class and member of the classes loaded, by FQN; then every deprecated value
   * of a literal or an enum (`<literal FQN>#<value>`) and every deprecated config alias
   * (`<config FQN>.<field>#<KEY>`).
   */
  list(): readonly Deprecation[];
  /** The deprecation of a class itself, or of a member of it (declared on it or a parent). */
  of(cls: AnyClass, member?: string): DeprecatedOptions | undefined;
  /**
   * The headers a route sends for its deprecation, by header name; empty without `deprecatedAt`
   * and `sunset`, so an object deprecated by versions only sends none (its warning and the
   * `deprecated: true` of the API document still go):
   * - `Deprecation: @<epoch seconds>` of `deprecatedAt` at 00:00 UTC (RFC 9745, a Structured
   *   Fields date);
   * - `Sunset: <IMF-fixdate>` of `sunset` at 00:00 UTC (RFC 8594), e.g.
   *   `Tue, 01 Jun 2027 00:00:00 GMT`;
   * - `Link: </v2/orders>; rel="successor-version"` when `use` is a path (it starts with `/`); a
   *   class or member name is no address and sends no `Link`;
   * - `Link: <details>; rel="deprecation"; type="text/html"` when `details` is given, joined to the
   *   successor's `Link` with `, `.
   *
   * An HTTP server merges `Link` with a `Link` header of its own (a comma-separated list) rather
   * than replacing it.
   * @see RFC 9745 2
   * @see RFC 9745 3
   * @see RFC 8594 3
   * @see RFC 8288 3
   * @see RFC 5829
   * @see RFC 9110 5.6.7
   */
  toHeaders(options: DeprecatedOptions): Readonly<Record<string, string>>;
  /**
   * Writes the objects of `list()` as one `info` line of the logger `leyyo.core.Deprecations`
   * (`deprecated objects`, with `count` and `items`: each with its `fqn`, `kind`, `since`,
   * `removeIn` and `use`); nothing when there are none. It reads no file: only `@Deprecated` and
   * the registry. Nothing calls it on its own; the application does, e.g. in a hook of its start.
   */
  log(): void;
}

class DeprecationsImpl implements Deprecations {
  list(): readonly Deprecation[] {
    const members = registry.classesBy(deprecatedDef).flatMap((cls) => {
      const name = getFqn(cls) ?? cls.name;
      return registry.decoratorsOf(cls, { def: deprecatedDef }).map((entry) => {
        const options = entry.options as DeprecatedOptions;
        return {
          fqn: entry.member === undefined ? name : `${name}.${entry.member}`,
          kind: entry.kind,
          since: options.since,
          removeIn: options.removeIn,
          ...(options.use === undefined ? {} : { use: options.use }),
          ...(options.deprecatedAt === undefined ? {} : { deprecatedAt: options.deprecatedAt }),
          ...(options.sunset === undefined ? {} : { sunset: options.sunset }),
          ...(options.details === undefined ? {} : { details: options.details }),
        };
      });
    });
    const values = [...deprecationMarks.values()].flatMap(([owner, byValue]) => {
      const name = getFqn(owner) ?? 'literal';
      return [...byValue].map(([value, options]): Deprecation => ({
        ...options,
        fqn: `${name}#${value}`,
        kind: 'literal-value',
      }));
    });
    return [...members, ...values, ...deprecationMarks.listers().flatMap((lister) => lister())];
  }

  of(cls: AnyClass, member?: string): DeprecatedOptions | undefined {
    return member === undefined
      ? deprecationMarks.ofClass(cls)
      : deprecationMarks.ofMember(cls, member);
  }

  toHeaders(options: DeprecatedOptions): Readonly<Record<string, string>> {
    const deprecatedAt =
      options.deprecatedAt === undefined ? undefined : deprecationCheck.dayOf(options.deprecatedAt);
    const sunset =
      options.sunset === undefined ? undefined : deprecationCheck.dayOf(options.sunset);
    if (deprecatedAt === undefined && sunset === undefined) {
      return {};
    }
    const headers: Record<string, string> = {};
    if (deprecatedAt !== undefined) {
      headers['Deprecation'] = `@${String(Math.floor(deprecatedAt / 1000))}`;
    }
    if (sunset !== undefined) {
      // `toUTCString` writes the IMF-fixdate: `Tue, 01 Jun 2027 00:00:00 GMT`.
      headers['Sunset'] = new Date(sunset).toUTCString();
    }
    const links: string[] = [];
    if (options.use !== undefined && SUCCESSOR_PATH.test(options.use)) {
      links.push(`<${options.use}>; rel="successor-version"`);
    }
    if (options.details !== undefined) {
      links.push(`<${options.details}>; rel="deprecation"; type="text/html"`);
    }
    if (links.length > 0) {
      headers['Link'] = links.join(', ');
    }
    return headers;
  }

  log(): void {
    const items = this.list().map((d) => ({
      fqn: d.fqn,
      kind: d.kind,
      since: d.since,
      removeIn: d.removeIn,
      ...(d.use === undefined ? {} : { use: d.use }),
    }));
    if (items.length > 0) {
      logger
        .named('leyyo.core.Deprecations')
        .info('deprecated objects', { count: items.length, items });
    }
  }
}

/** The objects deprecated with `@Deprecated`: `deprecations.list()`, `deprecations.of(cls)`, `deprecations.log()`. */
export const deprecations: Deprecations = new DeprecationsImpl();

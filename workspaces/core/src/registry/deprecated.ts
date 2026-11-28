import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from './builtins.ts';
import { deprecationMarks, type DeprecatedOptions } from './deprecation-marks.ts';
import { getFqn } from './fqn.ts';
import { registry, type AnyClass, type DecoratorTarget } from './registry.ts';

/** A version as `@Deprecated` takes it: `major.minor` or `major.minor.patch`. */
const VERSION = /^\d+\.\d+(\.\d+)?$/;

/** The parts of a version, as numbers; a missing patch is 0. */
function partsOf(version: string): readonly number[] {
  const parts = version.split('.').map(Number);
  return parts.length === 2 ? [...parts, 0] : parts;
}

/** Whether version `a` comes before `b`. */
function isBefore(a: string, b: string): boolean {
  const left = partsOf(a);
  const right = partsOf(b);
  for (let index = 0; index < 3; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) {
      return diff < 0;
    }
  }
  return false;
}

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
      for (const [name, version] of [
        ['since', options.since],
        ['removeIn', options.removeIn],
      ] as const) {
        if (!VERSION.test(version)) {
          throw new DeveloperError(
            'leyyo.core.deprecated.invalid-version',
            `@Deprecated takes ${name} as major.minor or major.minor.patch: ${version}`,
            {
              option: name,
              version,
              hint: 'The versions are compared and shown on the site; a tag or a word cannot be.',
              fix: `Write ${name} as the version of the package: @Deprecated({ since: '2.4', removeIn: '3.0' }).`,
            },
          );
        }
      }
      if (!isBefore(options.since, options.removeIn)) {
        throw new DeveloperError(
          'leyyo.core.deprecated.removal-not-after',
          `@Deprecated removes in ${options.removeIn}, which is not after ${options.since}`,
          {
            since: options.since,
            removeIn: options.removeIn,
            hint: 'A deprecated object stays at least until the version that removes it, which comes after the one that deprecated it.',
            fix: `Give removeIn a version after ${options.since}, usually the next major.`,
          },
        );
      }
      if (options.use?.trim() === '') {
        throw new DeveloperError(
          'leyyo.core.deprecated.empty-use',
          '@Deprecated names nothing to use instead',
          {
            hint: 'use names what replaces it; an empty one tells the reader nothing.',
            fix: "Name the replacement (use: 'OrderService.place'), or leave use out when nothing replaces it.",
          },
        );
      }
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
 * names every deprecated object by its FQN. Keep the JSDoc `@deprecated` tag next to it: only the
 * tag makes the editor strike a use through.
 * @throws {DeveloperError} `leyyo.core.deprecated.invalid-version` for a version that is not
 * `major.minor[.patch]`, `leyyo.core.deprecated.removal-not-after` for a `removeIn` not after
 * `since`, `leyyo.core.deprecated.empty-use` for an empty `use`,
 * `leyyo.core.deprecated.private-member` on a private member; when the class is defined.
 */
export const Deprecated = deprecatedDef.factory((options: DeprecatedOptions) =>
  deprecatedDef.decorate(options),
);

/** A deprecated object, as `deprecations.list()` names it. */
export interface Deprecation extends DeprecatedOptions {
  /** The FQN of the class, or of its member (`<class FQN>.<member>`); the class name without one. */
  readonly fqn: string;
  /** What is deprecated: the class, or the kind of its member (`method`, `field`, ...). */
  readonly kind: DecoratorTarget;
}

/** The objects deprecated with `@Deprecated`, for the manifest, the site and `leyyo doctor`. */
export interface Deprecations {
  /** Every deprecated class and member of the classes loaded, by FQN. */
  list(): readonly Deprecation[];
  /** The deprecation of a class itself, or of a member of it (declared on it or a parent). */
  of(cls: AnyClass, member?: string): DeprecatedOptions | undefined;
}

class DeprecationsImpl implements Deprecations {
  list(): readonly Deprecation[] {
    return registry.classesBy(deprecatedDef).flatMap((cls) => {
      const name = getFqn(cls) ?? cls.name;
      return registry.decoratorsOf(cls, { def: deprecatedDef }).map((entry) => {
        const options = entry.options as DeprecatedOptions;
        return {
          fqn: entry.member === undefined ? name : `${name}.${entry.member}`,
          kind: entry.kind,
          since: options.since,
          removeIn: options.removeIn,
          ...(options.use === undefined ? {} : { use: options.use }),
        };
      });
    });
  }

  of(cls: AnyClass, member?: string): DeprecatedOptions | undefined {
    return member === undefined
      ? deprecationMarks.ofClass(cls)
      : deprecationMarks.ofMember(cls, member);
  }
}

/** The objects deprecated with `@Deprecated`: `deprecations.list()`, `deprecations.of(cls)`. */
export const deprecations: Deprecations = new DeprecationsImpl();

import { DeveloperError } from '../errors/base.error.ts';
import { namespaceTool } from './namespace-tool.ts';
import { backgroundWork } from '../lifecycle/background-work.ts';
import { resolveOriginal } from './forward.ts';

/** Java-style fully qualified name: dot-separated segments, e.g. `leyyo.core.Component`. */
const FQN_PATTERN = /^[A-Za-z_$][\w$-]*(?:\.[A-Za-z_$][\w$-]*)*$/;

type Target = object;

declare const fqnBrand: unique symbol;

/**
 * An FQN made from a namespace (`FQN.of('Order')`) or read from a target (`getFqn(Order)`), never
 * typed by hand: a package names what it defines only through its namespace (`src/namespace.ts`),
 * so two names never clash by a typo. Strings stay for finding what others defined (`findByFqn`,
 * type expressions, config keys); at run time it is a plain string.
 */
export type FqnName = string & { readonly [fqnBrand]: true };

const fqnOf = new WeakMap<Target, string>();
/**
 * The target of each FQN, held strongly: a type named only by its FQN text (`'x.SysUserViewDto |
 * undefined'`) must stay findable; with a weak reference a collection removed it and the type
 * resolved no more (common-1339). FQNs are given to classes and objects that live as long as their
 * module, so nothing is kept that would be freed otherwise.
 */
const targetOf = new Map<string, Target>();
/** Targets whose FQN was read while they had none; assigning one later would make that read stale. */
const readBeforeSet = new WeakSet<Target>();

/** Whether the value is a well-formed FQN (dot-separated identifier segments). */
export function isValidFqn(value: string): boolean {
  return FQN_PATTERN.test(value);
}

/**
 * Assigns an FQN to the target. Assigning the same FQN to another target throws (two copies of
 * the package or conflicting names); assigning the same FQN to the same target again is ignored.
 */
export function setFqn(target: Target, fqn: string): void {
  // A namespace given where a name is wanted would read as its prefix: refused, never coerced.
  if (typeof fqn !== 'string') {
    throw new DeveloperError(
      'leyyo.core.fqn.not-a-name',
      'An FQN is a name, not a namespace or another value',
      {
        given: String(fqn),
        hint: 'A namespace (FQN of src/namespace.ts) names a class only through a decorator that adds the class name, or through FQN.of(...).',
        fix: "Pass FQN.of('Name'), or a decorator that takes the namespace: @Fqn(FQN), @ErrorDef(FQN, { ... }).",
      },
    );
  }
  if (!isValidFqn(fqn)) {
    throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid FQN "${fqn}"`, {
      fqn,
      hint: 'An FQN is dot-separated identifier segments (letters, digits, _, $, -), so it can name the target everywhere the same way.',
      fix: "Name it from the namespace of the package: @Fqn(FQN), or FQN.of('OrderService') for another name.",
    });
  }
  const current = fqnOf.get(target);
  if (current === fqn) {
    return;
  }
  if (current !== undefined) {
    throw new DeveloperError(
      'leyyo.core.fqn.reassigned',
      `Target already has FQN "${current}", cannot assign "${fqn}"`,
      {
        fqn,
        current,
        hint: 'A target keeps the one FQN it got first; others may already have read it.',
        fix: `Give the target one FQN only: keep "${current}" or change the first assignment to "${fqn}" (a subclass needs its own @Fqn, not its parent's).`,
      },
    );
  }
  if (readBeforeSet.has(target)) {
    throw new DeveloperError(
      'leyyo.core.fqn.read-before-set',
      `FQN "${fqn}" is assigned after the target's FQN was already read as missing; ` +
        'whoever read it holds a stale name. Assign the FQN at definition, e.g. with @Fqn',
      {
        fqn,
        hint: 'An FQN is read once (by a decorator, a registry, a log line) and kept; a later one cannot reach them.',
        fix: 'Give the class its FQN where it is defined, from the namespace of its package:\n@Fqn(FQN)\nclass ...',
      },
    );
  }
  const owner = targetOf.get(fqn);
  if (owner !== undefined && owner !== target) {
    throw new DeveloperError('leyyo.core.fqn.duplicated', `FQN "${fqn}" is already used`, {
      fqn,
      hint: 'An FQN finds one target; two targets with it are two names that clash, or two copies of one package.',
      fix: `Rename one of the two targets that use "${fqn}" (a copied @Fqn is the usual cause; for two classes of one name in two folders with @Fqn(FQN), write FQN.sub('<area>') on one), or load one copy of the package (npm ls; overrides in package.json).`,
    });
  }
  fqnOf.set(target, fqn);
  targetOf.set(fqn, target);
}

/**
 * Returns the FQN assigned to the target, if any. A replacement without an FQN of its own (an
 * `@Overrider`) has the FQN of the class it replaces, so what is stored under the name (a job's
 * runs, pauses and triggers) stays found when an application overrides the class. A target read
 * without an FQN cannot get one later (`setFqn` throws `leyyo.core.fqn.read-before-set`), so a
 * name read here never goes stale. Do not cache the result; read it again where it is needed.
 */
export function getFqn(target: Target): string | undefined {
  const own = fqnOf.get(target);
  if (own === undefined) {
    // Also when the replaced class's FQN is answered: an own FQN given later would make it stale.
    readBeforeSet.add(target);
  }
  return own ?? fqnOf.get(resolveOriginal(target));
}

/**
 * Returns the FQN without recording the read; only for diagnostics (error messages, logs) that
 * must not prevent a later assignment.
 * @internal
 */
export function peekFqn(target: Target): string | undefined {
  return fqnOf.get(target) ?? fqnOf.get(resolveOriginal(target));
}

/**
 * Display name of a class, function or object: its FQN when it has one, otherwise its name
 * (anonymous ones get a generated name). An object without its own FQN is named after its class.
 */
export function nameOf(target: Target): string {
  const fqn = getFqn(target);
  if (fqn !== undefined) {
    return fqn;
  }
  if (typeof target === 'function') {
    return ensureName(target as (...args: never[]) => unknown);
  }
  const proto = Object.getPrototypeOf(target) as { constructor?: unknown } | null;
  const ctor = proto?.constructor;
  return typeof ctor === 'function' && ctor !== Object ? nameOf(ctor) : 'Object';
}

/** Returns the target that owns the FQN, if it is still alive. */
export function findByFqn(fqn: string): Target | undefined {
  return targetOf.get(fqn);
}

/** Every FQN given to a target; the near names of an unknown type are looked up among them. */
export function knownFqns(): IterableIterator<string> {
  return targetOf.keys();
}

let anonymousCounter = 0;

/**
 * Gives an anonymous class or function a readable name; leaves names inferred by JS untouched.
 * The name is only for readability; identity relies on the reference and the FQN.
 */
export function ensureName(target: (...args: never[]) => unknown, prefix = 'Anonymous'): string {
  if (target.name !== '') {
    return target.name;
  }
  anonymousCounter += 1;
  const name = `${prefix}$${String(anonymousCounter)}`;
  Object.defineProperty(target, 'name', { value: name, configurable: true });
  return name;
}

/**
 * The namespace of a project (its FQN prefix), defined once (in `src/namespace.ts`) and never exported from the
 * package, so nobody writes `com.yelmer.sales.` by hand:
 * `export const FQN = defineNamespace('com.yelmer.sales')`, then `FQN.of('UserService')`.
 */
export class Namespace {
  /** The prefix, e.g. `com.yelmer.sales`. */
  readonly prefix: string;

  /**
   * Creates the namespace; use `defineNamespace`.
   * @throws {DeveloperError} `leyyo.core.fqn.invalid` for a malformed prefix.
   */
  constructor(prefix: string) {
    if (!isValidFqn(prefix)) {
      throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid FQN prefix "${prefix}"`, {
        fqn: prefix,
        hint: 'An FQN is dot-separated identifier segments (letters, digits, _, $, -), so it can name the target everywhere the same way.',
        fix: "Give the namespace a dotted prefix without a trailing dot: export const FQN = defineNamespace('velo.sales');",
      });
    }
    this.prefix = prefix;
    Object.freeze(this);
  }

  /**
   * The FQN of a name in this namespace: `FQN.of('UserService')` → `com.yelmer.sales.UserService`.
   * @throws {DeveloperError} `leyyo.core.fqn.invalid` when the result is not a valid FQN.
   */
  of(name: string): FqnName {
    const fqn = `${this.prefix}.${name}`;
    if (!isValidFqn(fqn)) {
      throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid FQN "${fqn}"`, {
        fqn,
        namespace: this.prefix,
        hint: 'An FQN is dot-separated identifier segments (letters, digits, _, $, -), so it can name the target everywhere the same way.',
        fix: `Pass identifier segments without a leading or trailing dot to the namespace ${this.prefix}: FQN.of('OrderService') or FQN.of('orders.OrderService').`,
      });
    }
    return fqn as FqnName;
  }

  /** A narrower namespace inside this one: `FQN.sub('orders')` → `com.yelmer.sales.orders`. */
  sub(name: string): Namespace {
    return new Namespace(this.of(name));
  }

  /** The prefix. */
  toString(): string {
    return this.prefix;
  }
}

/**
 * Defines the namespace of a project (an FQN prefix; not TypeScript's `namespace`); see
 * `Namespace`. A given prefix always wins. Without one (common-220) it is derived from the name of
 * the package whose file calls it (`@acme/sales-api` → `acme.salesapi`, `namespaceTool.derive`),
 * and checked against the lock of the package's build (`dist/leyyo.summary.json`): a derived value
 * that left it is the
 * developer warning `leyyo.core.namespace.changed`.
 * @throws {DeveloperError} `leyyo.core.fqn.invalid`, `leyyo.core.fqn.underivable`,
 * `leyyo.core.fqn.no-package`.
 */
export function defineNamespace(prefix?: string): Namespace {
  if (prefix !== undefined) {
    return new Namespace(prefix);
  }
  const holder: { stack?: string } = {};
  Error.captureStackTrace(holder, defineNamespace);
  const derived = namespaceTool.fromCaller(holder.stack);
  const { warning } = derived;
  if (warning !== undefined) {
    // Loaded lazily: the log imports this module (an import cycle).
    backgroundWork.defer(
      import('../log/developer-warnings.ts').then((m) => m.developerWarnings.emit(warning)),
    );
  }
  return new Namespace(derived.prefix);
}

/**
 * The FQN a class decorator gives its class: the name as given, or the class name in a namespace
 * (`@Fqn(FQN)`, `@ErrorDef(FQN, { ... })`, `@Config(FQN, ...)`), so the class name is never typed
 * twice.
 * @param given - The FQN, or the namespace of the project.
 * @param className - The name of the decorated class (`context.name`).
 * @param decorator - The decorator, for the error: `@Fqn`, `@ErrorDef`, ...
 * @throws {DeveloperError} `leyyo.core.fqn.anonymous` for a namespace on a class without a name.
 */
export function classFqnOf(
  given: string | Namespace,
  className: unknown,
  decorator: string,
): string {
  if (!(given instanceof Namespace)) {
    return given;
  }
  if (typeof className !== 'string' || className === '') {
    throw new DeveloperError(
      'leyyo.core.fqn.anonymous',
      `${decorator} with a namespace needs a named class; give the name: FQN.of(...)`,
      {
        namespace: given.prefix,
        decorator,
        hint: `${decorator} with the namespace adds the class name to it, and an anonymous class has none.`,
        fix: "Name the class (class OrderService ...), or give the name yourself: FQN.of('OrderService').",
      },
    );
  }
  return given.of(className);
}

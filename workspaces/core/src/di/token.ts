import { DeveloperError } from '../errors/base.error.ts';
import { setFqn } from '../registry/fqn.ts';

declare const tokenType: unique symbol;

/**
 * Typed key for a value that is not a class instance (a URL, a connection, a list of hosts...).
 * There are no string tokens: every token is an object with its own FQN, so two packages cannot
 * collide on a name and the value's type travels with the key.
 */
export class Token<T> {
  /** Phantom field: keeps `Token<string>` and `Token<number>` apart for the compiler. */
  declare readonly [tokenType]?: T;
  /** Fully qualified name of the token, e.g. `com.yelmer.sales.DbUrl`. */
  readonly fqn: string;

  /**
   * Creates the token and assigns its FQN; use `token<T>(fqn)` instead.
   * @throws {DeveloperError} `leyyo.core.fqn.duplicated` when another target already has the FQN.
   */
  constructor(fqn: string) {
    setFqn(this, fqn);
    this.fqn = fqn;
    Object.freeze(this);
  }

  /** `Token(<fqn>)`, for messages. */
  toString(): string {
    return `Token(${this.fqn})`;
  }
}

/** Creates a typed token, e.g. `const DB_URL = token<string>('com.yelmer.sales.DbUrl')`. */
export function token<T>(fqn: string): Token<T> {
  return new Token<T>(fqn);
}

/** A class, abstract ones included, whose instances are of type `T`. */
export type AbstractType<T = unknown> = abstract new (...args: never[]) => T;

/** A class that can be instantiated without arguments. */
export type ConcreteType<T = unknown> = new () => T;

/** What a dependency is looked up by: a class (abstract ones as interfaces) or a token. */
export type InjectionKey<T = unknown> = AbstractType<T> | Token<T>;

const LAZY = Symbol.for('leyyo.core.di.lazy');

/**
 * Reference to a class that is not defined yet where the reference is written (circular imports,
 * classes declared further down). Resolved when the container first needs it.
 */
export interface LazyRef<T> {
  readonly [LAZY]: true;
  /** Returns the referenced class or token. */
  readonly get: () => T;
}

/** Creates a lazy reference: `lazyRef(() => OrderService)`. */
export function lazyRef<T extends InjectionKey>(get: () => T): LazyRef<T> {
  return Object.freeze({ [LAZY]: true as const, get });
}

/** Whether the value is a `lazyRef`. */
export function isLazyRef(value: unknown): value is LazyRef<unknown> {
  return typeof value === 'object' && value !== null && Object.hasOwn(value, LAZY);
}

/**
 * Resolves a key that may be a lazy reference.
 * @throws {DeveloperError} `leyyo.core.di.invalid-key` when the result is neither a class nor a token.
 */
export function resolveKey<T>(key: InjectionKey<T> | LazyRef<InjectionKey<T>>): InjectionKey<T> {
  const resolved: unknown = isLazyRef(key) ? key.get() : key;
  if (typeof resolved !== 'function' && !(resolved instanceof Token)) {
    throw new DeveloperError(
      'leyyo.core.di.invalid-key',
      `Injection key must be a class or a token, got ${typeof resolved}`,
      {
        type: typeof resolved,
        hint: 'The container finds an instance by its class or a Token; a lazyRef must return one of them.',
        fix: 'Return the class or the token: lazyRef(() => OrderService); check the import when the lazyRef returns undefined (a module cycle not yet loaded).',
      },
    );
  }
  return resolved as InjectionKey<T>;
}

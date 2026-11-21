import { stereotypes } from '../registry/stereotype.ts';
import { findByFqn, peekFqn } from '../registry/fqn.ts';
import type { ErrorClass } from './kind.ts';

/**
 * Registered error classes, looked up when an error received from another service is revived.
 * Only registered classes are revived; anything else becomes the class of its status, when that
 * status passes on, else a plain BaseError.
 */
export interface ErrorPool {
  /**
   * Registers `ctor` under its FQN when it has one, and under its name as a fallback; two classes
   * of one name in two packages keep their own FQNs.
   */
  register(ctor: ErrorClass): void;
  /** Finds a registered error class by FQN, then by name. */
  find(key: string): ErrorClass | undefined;
  /** All registered error classes. */
  readonly classes: readonly ErrorClass[];
  /**
   * Registers the class that stands for an HTTP status (`409` → `ConflictError`); the HTTP error
   * classes of the core register themselves, so a revived error of an unknown class still is the
   * class of its status.
   */
  registerStatus(status: number, ctor: ErrorClass): void;
  /** The class of an HTTP status, when one registered for it. */
  findByStatus(status: number): ErrorClass | undefined;
}

class ErrorPoolImpl implements ErrorPool {
  private readonly _byFqn = new Map<string, ErrorClass>();
  private readonly _byName = new Map<string, ErrorClass>();
  private readonly _all = new Set<ErrorClass>();
  private readonly _byStatus = new Map<number, ErrorClass>();

  register(ctor: ErrorClass): void {
    const fqn = peekFqn(ctor);
    if (fqn !== undefined) {
      this._byFqn.set(fqn, ctor);
    }
    this._byName.set(ctor.name, ctor);
    this._all.add(ctor);
    stereotypes.$leyyo.mark(ctor, 'error');
  }

  find(key: string): ErrorClass | undefined {
    const own = this._byFqn.get(key);
    if (own !== undefined) {
      return own;
    }
    // A class given its FQN after it registered (the built-in ones).
    const byFqn = findByFqn(key);
    if (typeof byFqn === 'function' && this._all.has(byFqn as ErrorClass)) {
      return byFqn as ErrorClass;
    }
    return this._byName.get(key);
  }

  get classes(): readonly ErrorClass[] {
    return [...this._all];
  }

  registerStatus(status: number, ctor: ErrorClass): void {
    this._byStatus.set(status, ctor);
  }

  findByStatus(status: number): ErrorClass | undefined {
    return this._byStatus.get(status);
  }
}

/** Shared pool of the error classes registered with `@ErrorDef` (and the built-in ones). */
export const errorPool: ErrorPool = new ErrorPoolImpl();

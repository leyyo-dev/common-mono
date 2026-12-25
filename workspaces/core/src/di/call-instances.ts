import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { callScope } from '../handler/scope.ts';
import { token } from './token.ts';

/**
 * What a class of `@Injectable({ scope: 'call' })` may have: one instance lives for one call (an
 * HTTP request, an event, a job), and the transport ends it with the methods it has. A typical one
 * opens a resource on first use (a tenant's connection, a unit of work) and closes it here; a class
 * that only holds the state of one call needs none of them (common-226).
 */
export interface CallScoped {
  /** The call succeeded; runs before the answer is written. A failure turns the call into an error. */
  complete?(): void | Promise<void>;
  /** The call failed with `error`; runs before the error answer is written. */
  fail?(error: BaseError): void | Promise<void>;
  /** Always, last: after the answer is sent or the stream ended, even when another one failed. */
  release?(): void | Promise<void>;
}

/** The ending methods of `CallScoped`. */
const ENDINGS = ['complete', 'fail', 'release'] as const;

/** One call-scoped instance with its key. */
interface CallItem {
  readonly key: object;
  readonly instance: CallScoped;
}

/**
 * The call-scoped instances of one call, in creation order; the handler pipeline ends them.
 * @internal
 */
export class CallInstances {
  private readonly _items: CallItem[] = [];
  /**
   * The instances by key, for `find` on every read of a call-scoped accessor; made at the first
   * one, as most calls create none (common-1892).
   */
  private _byKey: Map<object, CallScoped> | undefined;
  private _isReleased = false;

  /** Whether its call ended: a scope forked from that call's still holds it (a connection). */
  get isReleased(): boolean {
    return this._isReleased;
  }

  /** The number of instances created in the call. */
  get size(): number {
    return this._items.length;
  }

  /** The instance of `key`, if the call created one. */
  find(key: object): CallScoped | undefined {
    return this._byKey?.get(key);
  }

  /**
   * Keeps the instance of `key` for the rest of the call.
   * @throws {DeveloperError} `leyyo.core.di.call-ended` after `release`.
   */
  add(key: object, instance: unknown): void {
    if (this._isReleased) {
      throw new DeveloperError(
        'leyyo.core.di.call-ended',
        'A call-scoped instance is read after its call ended; it was kept outside the call',
        {
          key: this._labelOf(key),
          hint: 'Call-scoped instances live until the call is answered; work that goes on afterwards cannot get them.',
          fix: `Await every use of ${this._labelOf(key)} inside the handler, and don't keep it or the call in a timer, an un-awaited promise or a field; background work uses a singleton.`,
        },
      );
    }
    if (!this._isCallScoped(instance)) {
      throw new DeveloperError(
        'leyyo.core.di.not-call-scoped',
        `${this._labelOf(key)} has the call scope but its ${this._broken(instance).join(', ')} is not a method`,
        {
          key: this._labelOf(key),
          broken: this._broken(instance),
          hint: 'The call scope ends each instance with complete() or fail() and then release() when it has them, so a member of these names is a method.',
          fix: `Make ${this._broken(instance).join(', ')} of ${this._labelOf(key)} methods (CallScoped), rename them, or give the class another scope.`,
        },
      );
    }
    this._items.push({ key, instance });
    (this._byKey ??= new Map()).set(key, instance);
  }

  /**
   * Runs `complete` of every instance in creation order. When one fails, it and the ones not
   * completed yet get `fail` with its error, and the error is thrown.
   */
  async complete(): Promise<void> {
    for (const [index, item] of this._items.entries()) {
      try {
        await item.instance.complete?.();
      } catch (e) {
        const error = BaseError.cast(e);
        await this.fail(error, index);
        throw error;
      }
    }
  }

  /** Runs `fail` of every instance from `from` on, in creation order; answers the failures. */
  async fail(error: BaseError, from = 0): Promise<unknown[]> {
    const failures: unknown[] = [];
    for (const item of this._items.slice(from)) {
      try {
        await item.instance.fail?.(error);
      } catch (e) {
        failures.push(e);
      }
    }
    return failures;
  }

  /**
   * Ends a call that created no instance, at once: `true` when it did (later instances are
   * refused as after `release`), `false` when it has instances to release (common-1892).
   */
  endIfEmpty(): boolean {
    if (this._items.length > 0 && !this._isReleased) {
      return false;
    }
    this._isReleased = true;
    return true;
  }

  /** Runs `release` of every instance in reverse order, every one; answers the failures. */
  async release(): Promise<unknown[]> {
    if (this._isReleased) {
      return [];
    }
    this._isReleased = true;
    const failures: unknown[] = [];
    for (const item of [...this._items].reverse()) {
      try {
        await item.instance.release?.();
      } catch (e) {
        failures.push(e);
      }
    }
    return failures;
  }

  /** The class name of a key, or the FQN of a token. */
  private _labelOf(key: object): string {
    if (typeof key === 'function') {
      return key.name;
    }
    const fqn = (key as { fqn?: unknown }).fqn;
    return typeof fqn === 'string' ? fqn : 'a token';
  }

  private _isCallScoped(instance: unknown): instance is CallScoped {
    return typeof instance === 'object' && instance !== null && this._broken(instance).length === 0;
  }

  /** The ending members of `instance` that are there but are no method. */
  private _broken(instance: unknown): string[] {
    const value = (instance ?? {}) as Partial<Record<keyof CallScoped, unknown>>;
    return ENDINGS.filter((name) => value[name] !== undefined && typeof value[name] !== 'function');
  }
}

/**
 * The key of the call-scoped instances in the context of a call.
 * @internal
 */
export const CALL_INSTANCES = token<CallInstances>('leyyo.core.di.CallInstances', {
  snapshot: 'omit',
});

/**
 * The call-scoped instances of the active call, if a handler call opened them.
 * @internal
 */
export function activeCallInstances(): CallInstances | undefined {
  const scope = callScope();
  return scope?.isActive === true ? scope.find(CALL_INSTANCES) : undefined;
}

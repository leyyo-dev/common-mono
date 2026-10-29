import { findByFqn, setFqn } from '../registry/fqn.ts';
import { registry, type DecoratorDef } from '../registry/registry.ts';
import { kindTool, type ErrorClass } from './kind.ts';
import { createError, defineHidden, DeveloperError, BaseError } from './base.error.ts';
import { assertErrorGroup } from './group.ts';
import { MultipleError } from './multiple.error.ts';
import type { ErrorParams, PublicError } from './types.ts';

/** Options of `@ErrorDef`. */
export interface ErrorDefOptions {
  /** Stable, machine-readable code, e.g. `sales.order.locked`; stored as `$code`, used as the i18n key. */
  readonly code?: string;
  /** Default message (English); translations are looked up by `code`. */
  readonly message?: string;
  /** HTTP-like status, stored as `$status`. */
  readonly status?: number;
  /** Further default params; inherited defaults are kept unless overridden here. */
  readonly params?: ErrorParams;
  /** Java-style fully qualified name of the error class, e.g. `com.yelmer.sales.OrderLockedError`. */
  readonly fqn?: string;
  /** Group of the class (see `BaseError.defGroup`); subclasses inherit it unless they set their own. */
  readonly group?: string;
}

/**
 * Registered error classes, looked up when an error received from another service is revived.
 * Only registered classes are revived; anything else becomes a plain BaseError.
 */
class ErrorPool {
  readonly #byCode = new Map<string, ErrorClass>();
  readonly #byName = new Map<string, ErrorClass>();

  /** Registers `ctor` under its name and, when given, its code. */
  register(ctor: ErrorClass, code?: string): void {
    if (code !== undefined) {
      const current = this.#byCode.get(code);
      if (current !== undefined && current !== ctor) {
        throw new DeveloperError(
          'leyyo.core.error.duplicate-code',
          `Error code "${code}" is already used by ${current.name}`,
          { code, current: current.name, error: ctor.name },
        );
      }
      this.#byCode.set(code, ctor);
    }
    this.#byName.set(ctor.name, ctor);
  }

  /** Finds a registered error class by FQN, code or name, in this order. */
  find(key: string): ErrorClass | undefined {
    const byFqn = findByFqn(key);
    if (typeof byFqn === 'function' && this.#byName.get(byFqn.name) === byFqn) {
      return byFqn as ErrorClass;
    }
    return this.#byCode.get(key) ?? this.#byName.get(key);
  }

  /** All registered error classes. */
  get classes(): readonly ErrorClass[] {
    return [...new Set([...this.#byName.values(), ...this.#byCode.values()])];
  }
}

/** Shared pool of the error classes registered with `@ErrorDef` (and the built-in ones). */
export const errorPool = new ErrorPool();
errorPool.register(BaseError);
errorPool.register(MultipleError);
errorPool.register(DeveloperError);

const errorDef: DecoratorDef<ErrorDefOptions> = registry.define<ErrorDefOptions>({
  fqn: 'leyyo.core.ErrorDef',
  targets: ['class'],
  inherit: 'none',
  validate(options) {
    if (options.status !== undefined && !Number.isInteger(options.status)) {
      throw new TypeError('@ErrorDef status must be an integer');
    }
    if (options.group !== undefined) {
      assertErrorGroup(options.group);
    }
  },
  onDecorate(options, context) {
    context.addInitializer(function (this: unknown) {
      const cls = this as ErrorClass & { readonly name: string };
      if (!(cls.prototype instanceof BaseError)) {
        throw new DeveloperError(
          'leyyo.core.error.not-an-error',
          `@ErrorDef can only be used on BaseError subclasses, not on ${cls.name}`,
          { target: cls.name },
        );
      }
      // Static fields run before class initializers, so an own `defParams` is already in place.
      const baseParams = cls.defParams ?? {};
      const defParams: ErrorParams = { ...baseParams, ...options.params };
      if (options.code !== undefined) {
        defParams['$code'] = options.code;
      }
      if (options.status !== undefined) {
        defParams['$status'] = options.status;
      }
      Object.defineProperty(cls, 'defParams', {
        value: Object.freeze(defParams),
        configurable: true,
      });
      if (options.message !== undefined) {
        Object.defineProperty(cls, 'defMessage', { value: options.message, configurable: true });
      }
      if (options.group !== undefined) {
        Object.defineProperty(cls, 'defGroup', { value: options.group, configurable: true });
      }
      if (options.fqn !== undefined) {
        setFqn(cls, options.fqn);
      }
      errorPool.register(cls, options.code);
    });
  },
});

/**
 * Declares an error class: its code, default message, status and params, and registers it so it
 * can be revived from JSON received from other services.
 * @example
 * ```ts
 * @ErrorDef({ code: 'sales.order.locked', status: 409, message: 'Order {{orderId}} is locked' })
 * export class OrderLockedError extends BaseError {
 *   constructor(orderId: number, lockedBy: string) {
 *     super({ orderId, lockedBy });
 *   }
 *   get orderId(): number {
 *     return this.params['orderId'] as number;
 *   }
 * }
 * ```
 */
export const ErrorDef = errorDef.factory((options: ErrorDefOptions = {}) =>
  errorDef.decorate(options),
);

/**
 * Revives an error from its public JSON (`toPublicJSON`), e.g. one returned by another service.
 * The class is looked up by `$code`, then by name; only registered classes are used, otherwise a
 * BaseError carrying the received name is returned. The class constructor is not run.
 */
export function reviveError(json: PublicError): BaseError {
  const params: ErrorParams = { ...json.params };
  // Never accept sensitive values from the outside.
  delete params['$sensitive'];
  const code = params['$code'];
  const ctor =
    (typeof code === 'string' ? errorPool.find(code) : undefined) ??
    errorPool.find(json.name) ??
    BaseError;
  // Received params are already final; do not let the local defaults change them.
  const err = createError(ctor, json.message, {}, reviveError);
  err.params = params;
  if (ctor === BaseError && json.name !== 'BaseError') {
    defineHidden(err, 'name', json.name);
  }
  if (kindTool.isMultiple(err)) {
    defineHidden(
      err,
      'items',
      (json.items ?? []).map((item) => reviveError(item)),
    );
  }
  return err;
}

/**
 * Checks that an error survives the trip to another service: its public JSON revives into the
 * same class with the same JSON, and it keeps no state outside `params`. Returns the problems
 * found; an empty array means the error is fine. Meant for tests of error classes.
 */
export function checkRevivable(error: BaseError): string[] {
  const problems: string[] = [];
  const ownFields = Object.keys(error).filter((key) => key !== 'params');
  if (ownFields.length > 0) {
    problems.push(`own fields outside params are lost on revive: ${ownFields.join(', ')}`);
  }
  const json = error.toPublicJSON();
  const revived = reviveError(JSON.parse(JSON.stringify(json)) as PublicError);
  if (Object.getPrototypeOf(revived) !== Object.getPrototypeOf(error)) {
    problems.push(`revived as ${revived.constructor.name} instead of ${error.constructor.name}`);
  }
  if (JSON.stringify(revived.toPublicJSON()) !== JSON.stringify(json)) {
    problems.push('revived public JSON differs');
  }
  return problems;
}

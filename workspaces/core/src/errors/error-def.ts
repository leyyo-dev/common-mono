import { stereotypes } from '../registry/stereotype.ts';
import { findByFqn, setFqn } from '../registry/fqn.ts';
import { registry, type DecoratorDef } from '../registry/registry.ts';
import { kindTool, type ErrorClass } from './kind.ts';
import { createError, defineHidden, DeveloperError, BaseError } from './base.error.ts';
import { assertErrorGroup } from './group.ts';
import { MultipleError } from './multiple.error.ts';
import { errorServices } from './error-services.ts';
import type { ErrorParams, ErrorResponse, PublicError } from './types.ts';

/** Options of `@ErrorDef`. */
export interface ErrorDefOptions {
  /** Default message (English); translations are looked up by the FQN, then the class name. */
  readonly message?: string;
  /**
   * HTTP-like status, stored as `$status`; only for the HTTP error classes of the core. An error of
   * an application extends the HTTP class of its status instead (`err.1.9`).
   */
  readonly status?: number;
  /** Further default params; inherited defaults are kept unless overridden here. */
  readonly params?: ErrorParams;
  /** Java-style fully qualified name of the error class, e.g. `com.yelmer.sales.OrderLockedError`. */
  readonly fqn?: string;
  /** Group of the class (see `BaseError.defGroup`); subclasses inherit it unless they set their own. */
  readonly group?: string;
  /**
   * A 5xx of the class is answered as it is, never hidden behind `InternalError` (see
   * `BaseError.isShown`): only for errors whose message and params are meant for the caller.
   */
  readonly isShown?: boolean;
}

/**
 * Registered error classes, looked up when an error received from another service is revived.
 * Only registered classes are revived; anything else becomes a plain BaseError.
 */
class ErrorPool {
  private readonly _byName = new Map<string, ErrorClass>();

  /** Registers `ctor` under its name. */
  register(ctor: ErrorClass): void {
    this._byName.set(ctor.name, ctor);
    stereotypes.$leyyo.mark(ctor, 'error');
  }

  /** Finds a registered error class by FQN, then by name. */
  find(key: string): ErrorClass | undefined {
    const byFqn = findByFqn(key);
    if (typeof byFqn === 'function' && this._byName.get(byFqn.name) === byFqn) {
      return byFqn as ErrorClass;
    }
    return this._byName.get(key);
  }

  /** All registered error classes. */
  get classes(): readonly ErrorClass[] {
    return [...new Set(this._byName.values())];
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
      throw new DeveloperError(
        'leyyo.core.error-def.invalid-status',
        `@ErrorDef status must be an integer: ${String(options.status)}`,
        {
          status: String(options.status),
          hint: 'The status is the HTTP status the error answers with, so it is a whole number such as 404 or 409.',
          fix: "Give an integer HTTP status: @ErrorDef({ status: 409, message: '...' }).",
        },
      );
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
          {
            target: cls.name,
            hint: '@ErrorDef sets the message, status and group of an error class, so it needs a class that extends BaseError.',
            fix: `Let ${cls.name} extend BaseError or one of its subclasses: class ${cls.name} extends BaseError {}.`,
          },
        );
      }
      // Static fields run before class initializers, so an own `defParams` is already in place.
      const baseParams = cls.defParams ?? {};
      const defParams: ErrorParams = { ...baseParams, ...options.params };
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
      if (options.isShown !== undefined) {
        Object.defineProperty(cls, 'isShown', { value: options.isShown, configurable: true });
      }
      if (options.fqn !== undefined) {
        setFqn(cls, options.fqn);
      }
      errorPool.register(cls);
    });
  },
});

/**
 * Declares an error class: its FQN, default message, status, group and params, and registers it so it
 * can be revived from JSON received from other services.
 * The status comes from the HTTP error class it extends (`ConflictError` is 409); never set it here
 * for an error of an application (leyyo rule `err.1.9`).
 * @example
 * ```ts
 * @ErrorDef({ fqn: 'com.acme.sales.OrderLockedError', message: 'Order {{orderId}} is locked' })
 * export class OrderLockedError extends ConflictError {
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
 * Revives an error from its public JSON (`toPublicJSON`) or an error answer, e.g. one returned by
 * another service. The class is looked up by FQN, then by name; only registered classes are used,
 * otherwise a BaseError carrying the received name is returned. The class constructor is not run.
 * The `services` of an answer stay with the error (`errorServices`), so passing it on as it is
 * adds this service to them.
 */
export function reviveError(json: PublicError | ErrorResponse): BaseError {
  const params: ErrorParams = { ...json.params };
  // Never accept sensitive values from the outside.
  delete params['$sensitive'];
  const found = errorPool.find(json.name);
  const ctor = found ?? BaseError;
  // Received params are already final; do not let the local defaults change them.
  const err = createError(ctor, json.message, {}, reviveError);
  err.params = params;
  if (found === undefined) {
    defineHidden(err, 'name', json.name);
  }
  const services = (json as Partial<ErrorResponse>).services;
  if (Array.isArray(services) && services.every((i) => typeof i === 'string')) {
    errorServices.set(err, services);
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

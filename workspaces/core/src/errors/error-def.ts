import { classFqnOf, Namespace, setFqn, type FqnName } from '../registry/fqn.ts';
import { registry, type DecoratorDef } from '../registry/registry.ts';
import { kindTool, type ErrorClass } from './kind.ts';
import {
  assignItems,
  createError,
  defineHidden,
  DeveloperError,
  BaseError,
  InvalidValueError,
  LateSetupError,
} from './base.error.ts';
import { assertErrorGroup } from './group.ts';
import { MultipleError } from './multiple.error.ts';
import { errorPool } from './error-pool.ts';
import { errorServices } from './error-services.ts';
import { dropOrigin } from './error-origin.ts';
import { errorStateOf } from './error-state.ts';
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
  /**
   * Java-style fully qualified name of the error class, e.g. `com.yelmer.sales.OrderLockedError`,
   * or the namespace of the project (`fqn: FQN`), which adds the class name.
   */
  readonly fqn?: string | Namespace;
  /** Group of the class (see `BaseError.defGroup`); subclasses inherit it unless they set their own. */
  readonly group?: string;
  /**
   * A 5xx of the class is answered as it is, never hidden (`HIDDEN_ERROR_NAMES`, see
   * `BaseError.isShown`): only for errors whose message and params are meant for the caller.
   */
  readonly isShown?: boolean;
  /**
   * A 5xx of the class is a refusal made on purpose (see `BaseError.isRefusal`): its call is logged
   * at `warn` without the stack.
   */
  readonly isRefusal?: boolean;
  /**
   * `false`: an error of the class captures no frames (see `BaseError.hasFrames`), for one made in
   * great numbers whose place says nothing.
   */
  readonly hasFrames?: boolean;
  /**
   * Params that only the service may read: the code that catches the error and the log have them in
   * `params`, a caller never does (its JSON, its message, a localized text), as the params under
   * `$internal`. For what tells the inside of the service (the name of a connection, a constraint, a
   * table). Added to those of the base class.
   */
  readonly internalParams?: readonly string[];
}

// The base error classes are defined where @ErrorDef cannot reach them (`base.error.ts` and
// `multiple.error.ts` load before the registry: an import cycle), so they get their FQNs here,
// after the registry and before the pool records them (common-1301). Names are written out, never
// read from the classes, which a bundler may rename.
const CORE_ERRORS = new Namespace('leyyo.core');
for (const [cls, name] of [
  [BaseError, 'BaseError'],
  [MultipleError, 'MultipleError'],
  [DeveloperError, 'DeveloperError'],
  [LateSetupError, 'LateSetupError'],
  [InvalidValueError, 'InvalidValueError'],
] as const) {
  setFqn(cls, CORE_ERRORS.of(name));
  errorPool.register(cls);
}

const errorDef: DecoratorDef<ErrorDefOptions, 'class'> = registry.define<ErrorDefOptions, 'class'>({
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
          fix: "Give an integer HTTP status: @ErrorDef(FQN, { status: 409, message: '...' }).",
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
      if (options.isRefusal !== undefined) {
        Object.defineProperty(cls, 'isRefusal', { value: options.isRefusal, configurable: true });
      }
      if (options.hasFrames !== undefined) {
        Object.defineProperty(cls, 'hasFrames', { value: options.hasFrames, configurable: true });
      }
      if (options.internalParams !== undefined && options.internalParams.length > 0) {
        const internalParams = [
          ...new Set([...(cls.internalParams ?? []), ...options.internalParams]),
        ];
        Object.defineProperty(cls, 'internalParams', {
          value: Object.freeze(internalParams),
          configurable: true,
        });
      }
      if (options.fqn !== undefined) {
        setFqn(cls, classFqnOf(options.fqn, context.name, '@ErrorDef'));
      }
      errorPool.register(cls);
    });
  },
});

/**
 * Declares an error class: its FQN, default message, status, group and params, and registers it so it
 * can be revived from JSON received from other services. The FQN comes first, from the namespace of
 * the package (`@ErrorDef(FQN, { ... })` adds the class name; `FQN.of('Other')` for another
 * name), never typed by hand. The form with `fqn` in the options is the older one, kept while the
 * packages move (`leyyo/error-def-fqn` rewrites it).
 * The status comes from the HTTP error class it extends (`ConflictError` is 409); never set it here
 * for an error of an application (leyyo rule `err.1.9`).
 * @example
 * ```ts
 * @ErrorDef(FQN, { message: 'Order {{orderId}} is locked' })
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
export const ErrorDef = errorDef.factory(
  (first: Namespace | FqnName | ErrorDefOptions = {}, options: Omit<ErrorDefOptions, 'fqn'> = {}) =>
    errorDef.decorate(
      typeof first === 'string' || first instanceof Namespace ? { ...options, fqn: first } : first,
    ),
);

/** How deep the items of a revived `MultipleError` go; deeper ones are dropped. */
const REVIVE_MAX_DEPTH = 8;
/** How many items a revived error holds in all, at every depth; more are dropped. */
const REVIVE_MAX_ITEMS = 100;
/** How many services of an answer a revived error keeps, the last ones. */
const REVIVE_MAX_SERVICES = 100;

/**
 * Revives an error from its public JSON (`toPublicJSON`) or an error answer, e.g. one returned by
 * another service. The class is looked up by FQN, then by name; only registered classes are used,
 * otherwise the HTTP error class of a received client status (`PaymentRequiredError` for a 402),
 * else a BaseError, carrying the received name. The class constructor is not run.
 *
 * What comes from another service is not trusted: `$sensitive` and every reserved `$` param
 * (`$status`, `$group`, `$code`, ...) are dropped, so the status and the group come from the
 * revived class; only a `DeveloperError` keeps its key (`$code`), and an unknown class keeps the
 * status the transport received (`status`: the HTTP status, the status of a gRPC code, a hook
 * reply's), else the `status` of an error answer, when it is 400-499 (a client error passes on;
 * anything else is a hidden 500). The `$` params no longer travel (`toPublicJSON`); a `$status`
 * in the params of a peer on an older core is still read when neither is given. A
 * `MultipleError` holds at most `REVIVE_MAX_ITEMS` items in all, `REVIVE_MAX_DEPTH` levels deep;
 * the error whose items were cut says how many in its `droppedItems` param. The `services` of an
 * answer (the last 100) stay with the error (`errorServices`), so passing it on
 * as it is adds this service to them.
 */
export function reviveError(json: PublicError | ErrorResponse, status?: number): BaseError {
  return revive(json, 0, { left: REVIVE_MAX_ITEMS }, status);
}

function revive(
  json: PublicError | ErrorResponse,
  depth: number,
  budget: { left: number },
  transportStatus?: number,
): BaseError {
  const found = errorPool.find(json.name);
  const status = passedStatus(json, found, transportStatus);
  // An unknown class whose status passes on is the class of that status (`PaymentRequiredError`
  // for a 402), with the received name, so `instanceof` of the status works on the caller's side.
  const ctor =
    found ?? (status === undefined ? undefined : errorPool.findByStatus(status)) ?? BaseError;
  // The class defaults (its `$status` among them), never the peer's reserved params.
  const err = createError(ctor, json.message, {}, reviveError);
  const state = errorStateOf(err);
  if (state !== undefined) {
    state.isRevived = true;
    dropOrigin(err);
  }
  const received: unknown = json.params;
  const params: ErrorParams = {};
  if (typeof received === 'object' && received !== null && !Array.isArray(received)) {
    for (const [key, value] of Object.entries(received)) {
      if (!key.startsWith('$')) {
        Object.defineProperty(params, key, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
    }
    const code = (received as ErrorParams)['$code'];
    if (err instanceof DeveloperError && typeof code === 'string') {
      params['$code'] = code;
    }
  }
  if (status !== undefined) {
    params['$status'] = status;
  }
  for (const key of Object.keys(err.params)) {
    if (key.startsWith('$') && !Object.hasOwn(params, key)) {
      params[key] = err.params[key];
    }
  }
  err.params = params;
  if (found === undefined) {
    defineHidden(err, 'name', json.name);
  }
  const services = (json as Partial<ErrorResponse>).services;
  if (Array.isArray(services) && services.every((i) => typeof i === 'string')) {
    errorServices.set(err, services.slice(-REVIVE_MAX_SERVICES));
  }
  if (kindTool.isMultiple(err)) {
    const given = (Array.isArray(json.items) ? (json.items as unknown[]) : []).filter(
      (i): i is PublicError =>
        typeof i === 'object' && i !== null && typeof (i as PublicError).name === 'string',
    );
    const taken = depth + 1 >= REVIVE_MAX_DEPTH ? 0 : Math.min(given.length, budget.left);
    budget.left -= taken;
    const items = given.slice(0, taken).map((item) => revive(item, depth + 1, budget));
    if (taken < given.length) {
      err.params['droppedItems'] = given.length - taken;
    }
    // Items no longer carry their `$status`: a class without its own status takes the client
    // status of the answer instead of one derived from items of classes unknown here.
    const answered = clientStatusOf(json, transportStatus);
    const isOwnStatus = Object.hasOwn(ctor.defParams ?? {}, '$status');
    if (answered !== undefined && !isOwnStatus) {
      assignItems(err, items, reviveError, { $status: answered });
      err.params['$status'] = answered;
    } else {
      assignItems(err, items, reviveError);
    }
  }
  return err;
}

/** The status of an unknown class when it passes on: its client status (`clientStatusOf`). */
function passedStatus(
  json: PublicError | ErrorResponse,
  found: unknown,
  given: number | undefined,
): number | undefined {
  return found === undefined ? clientStatusOf(json, given) : undefined;
}

/**
 * The client status (400-499) an error came with: the one the transport received, else the
 * `status` of an error answer, else a `$status` in the params of a peer on an older core.
 */
function clientStatusOf(
  json: PublicError | ErrorResponse,
  given: number | undefined,
): number | undefined {
  const received: unknown = json.params;
  const answered = (json as Partial<ErrorResponse>).status;
  const status =
    given ??
    (typeof answered === 'number' ? answered : undefined) ??
    (typeof received === 'object' && received !== null
      ? (received as ErrorParams)['$status']
      : undefined);
  return Number.isInteger(status) && (status as number) >= 400 && (status as number) < 500
    ? (status as number)
    : undefined;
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

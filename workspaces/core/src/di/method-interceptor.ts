import { DeveloperError } from '../errors/base.error.ts';
import { stableTopologicalSort } from '../registry/order.ts';
import {
  DecoratorDef,
  registry,
  type AnyClass,
  type DecoratorEntry,
  type DecoratorFactory,
} from '../registry/registry.ts';

/** One call of a wrapped method, as an interceptor sees it. */
export interface MethodCall<O> {
  /** The instance the method is called on. */
  readonly target: object;
  /** Its class. */
  readonly cls: AnyClass;
  /** The method's name. */
  readonly member: string;
  /** The arguments of the call. */
  readonly args: readonly unknown[];
  /** The options of the interceptor's decorator on this method. */
  readonly options: O;
}

/** Specification of a method interceptor, passed to `defineMethodInterceptor`. */
export interface MethodInterceptorSpec<O> {
  readonly fqn: string;
  readonly repeat?: 'once' | 'multiple';
  readonly tags?: readonly string[];
  /** Interceptors it runs inside of (they wrap it), whatever the written order says. */
  readonly after?: readonly DecoratorFactory<unknown>[];
  readonly validate?: (options: O) => void;
  /**
   * Wraps one call: runs `next()` (the next interceptor, then the method) zero or more times and
   * answers what the call answers (`@Retryable` calls it again, `@CircuitBreaker` may not call it).
   * `next(args)` passes other arguments on.
   */
  readonly around: (call: MethodCall<O>, next: (args?: readonly unknown[]) => unknown) => unknown;
}

/** A planned interceptor of one method. */
interface Planned {
  readonly def: DecoratorDef<unknown>;
  readonly spec: MethodInterceptorSpec<unknown>;
  readonly options: unknown;
}

const DISPATCH: unique symbol = Symbol('leyyo.core.method-interceptor.dispatch');
const specs = new WeakMap<DecoratorDef<unknown>, MethodInterceptorSpec<unknown>>();
const plans = new WeakMap<AnyClass, Map<string, readonly Planned[]>>();

/**
 * Defines a decorator that wraps a method of any class (a service of `@Injectable` or any other),
 * the way `defineInterceptor` wraps handlers: `@Retryable`, `@CircuitBreaker`, `@Transactional`,
 * `@Cacheable` are built on it. The interceptors of one method run in their written order, the
 * first outermost, changed only by `after`; the chain is planned once per class and method, at its
 * first call. Only instance methods are wrapped: on a static method the decorator is refused.
 * @example
 * const Timed = defineMethodInterceptor<undefined>({
 *   fqn: 'velo.Timed',
 *   around: async (call, next) => { const t = Date.now(); try { return await next(); } finally { log(call.member, Date.now() - t); } },
 * }).factory(() => ...);
 * @throws {DeveloperError} `leyyo.core.method-interceptor.static`, as the class is defined, when the
 * decorator it defines is put on a static method.
 */
export function defineMethodInterceptor<O = undefined>(
  spec: MethodInterceptorSpec<O>,
): DecoratorDef<O> {
  // The category is refused by registry.define: only this function knows the around function.
  const def = registry.$leyyo.defineAs<O, DecoratorDef<O>>(
    {
      fqn: spec.fqn,
      targets: ['method'],
      category: 'method-interceptor',
      repeat: spec.repeat ?? 'once',
      ...(spec.tags === undefined ? {} : { tags: spec.tags }),
      ...(spec.validate === undefined ? {} : { validate: spec.validate }),
      replace(_options, value, context) {
        if (typeof value !== 'function' || context.kind !== 'method') {
          return undefined;
        }
        if (context.static) {
          // The chain is planned for the class of the instance a call is made on; a static
          // method is called on the class itself, so it would run with no interceptor at all: a
          // @Transactional without a transaction, a @Retryable that never retries (01a-02).
          throw new DeveloperError(
            'leyyo.core.method-interceptor.static',
            `@${spec.fqn} must be on an instance method, not on the static ${String(context.name)}`,
            {
              decorator: spec.fqn,
              member: String(context.name),
              hint: 'A method interceptor wraps the calls made on the instances of the class; a static method has no instance, so it would run unwrapped and silently.',
              fix: `Move ${String(context.name)} into an @Injectable service as an instance method and call it on the instance (inject the service), or drop @${spec.fqn} from it.`,
            },
          );
        }
        // One dispatcher per method, whatever the number of interceptors on it.
        if ((value as { [DISPATCH]?: true })[DISPATCH] === true) {
          return value;
        }
        return dispatcherOf(value as (...args: unknown[]) => unknown, String(context.name));
      },
    },
    (owner, given) => new DecoratorDef<O>(owner, given),
  );
  specs.set(def as DecoratorDef<unknown>, spec as MethodInterceptorSpec<unknown>);
  return def;
}

/** The method wrapped: it plans its chain at its first call, then runs it on every call. */
function dispatcherOf(
  method: (...args: unknown[]) => unknown,
  member: string,
): (...args: unknown[]) => unknown {
  const dispatch = function (this: object, ...args: unknown[]): unknown {
    const cls = (this as { constructor: AnyClass }).constructor;
    const chain = planOf(cls, member);
    const run = (index: number, current: readonly unknown[]): unknown => {
      const step = chain[index];
      if (step === undefined) {
        return method.apply(this, current as unknown[]);
      }
      return step.spec.around(
        { target: this, cls, member, args: current, options: step.options },
        (next) => run(index + 1, next ?? current),
      );
    };
    return run(0, args);
  };
  Object.defineProperty(dispatch, DISPATCH, { value: true });
  Object.defineProperty(dispatch, 'name', { value: method.name });
  return dispatch;
}

/** The interceptors of a method of a class, in running order (outermost first). */
function planOf(cls: AnyClass, member: string): readonly Planned[] {
  let byMember = plans.get(cls);
  if (byMember === undefined) {
    byMember = new Map();
    plans.set(cls, byMember);
  }
  const known = byMember.get(member);
  if (known !== undefined) {
    return known;
  }
  // TC39 applies the decorators of one member bottom-up; reversing gives the written order.
  const entries: DecoratorEntry[] = registry
    .decoratorsOf(cls, { category: 'method-interceptor' })
    .filter((e) => e.member === member)
    .reverse();
  const planned = entries.map((e): Planned => {
    const def = e.def.root;
    const spec = specs.get(def);
    if (spec === undefined) {
      throw new DeveloperError(
        'leyyo.core.method-interceptor.invalid',
        `@${def.fqn} is a method interceptor but was not defined with defineMethodInterceptor`,
        {
          decorator: def.fqn,
          hint: 'A wrapped method runs only definitions that know their around function.',
          fix: `Define @${def.fqn} with defineMethodInterceptor instead of registry.define(...) with category 'method-interceptor'.`,
        },
      );
    }
    return { def, spec, options: e.options };
  });
  const constraints = planned.flatMap((p) =>
    (p.spec.after ?? []).flatMap((factory) => {
      const outer = registry.get<unknown>(factory);
      const before = planned.find((q) => q.def === outer);
      return before === undefined ? [] : [{ before, after: p, source: p.def.fqn }];
    }),
  );
  const ordered = stableTopologicalSort(planned, constraints);
  byMember.set(member, ordered);
  return ordered;
}

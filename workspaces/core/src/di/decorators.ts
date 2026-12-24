import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import { setFqn } from '../registry/fqn.ts';
import { registry } from '../registry/registry.ts';
import {
  containerOf,
  injectableDef,
  recordInjection,
  type InjectableOptions,
  type KeyRef,
} from './container.ts';
import { classSources } from './class-sources.ts';
import { isLazyRef, Token, type AbstractType } from './token.ts';

const injectDef = builtin('leyyo.core.Inject', () =>
  registry.define<KeyRef, 'accessor'>({
    fqn: 'leyyo.core.Inject',
    targets: ['accessor'],
    category: 'di',
    tags: ['injection'],
    validate(key) {
      if (!isLazyRef(key) && typeof key !== 'function' && !(key instanceof Token)) {
        throw new DeveloperError(
          'leyyo.core.di.invalid-key',
          '@Inject requires a class, a token or a lazyRef',
          {
            type: typeof key,
            hint: 'The container finds an instance by its class or a Token; strings and other values are no keys.',
            fix: "Pass the class, a token or a lazyRef: @Inject(OrderService), @Inject(DB_URL) with const DB_URL = token<string>('com.example.sales.DbUrl'), or @Inject(lazyRef(() => OrderService)) for a cycle of imports.",
          },
        );
      }
    },
    onDecorate(key, context) {
      recordInjection(context.metadata, { member: String(context.name), key });
      classSources.record(context.metadata, false);
    },
    replace(key, value) {
      const target = value as ClassAccessorDecoratorTarget<object, unknown>;
      const result: ClassAccessorDecoratorResult<object, unknown> = {
        get(this: object): unknown {
          const current = target.get.call(this);
          if (current !== undefined) {
            return current;
          }
          const owner = containerOf(this);
          const resolved = owner.get(key);
          // A call-scoped instance belongs to the current call: never kept, read again each time.
          if (!owner.$leyyo.isCallScoped(key)) {
            target.set.call(this, resolved);
          }
          return resolved;
        },
      };
      return result;
    },
  }),
);

/**
 * Lazy injection: the dependency is resolved on the first read of the accessor, from the
 * container that created the instance. Dependency cycles through such accessors are allowed.
 * Assigning the accessor (e.g. in a test) replaces the dependency.
 * @example
 * ```ts
 * @Injectable()
 * class OrderService {
 *   @Inject(OrderRepo) accessor repo!: OrderRepo;
 * }
 * ```
 */
export const Inject = injectDef.factory(
  <T>(key: KeyRef<T>) =>
    injectDef.decorate(key) as unknown as <This>(
      target: ClassAccessorDecoratorTarget<This, T>,
      context: ClassAccessorDecoratorContext<This, T>,
    ) => ClassAccessorDecoratorResult<This, T>,
);

/**
 * Creates a separate injectable subclass of `base` with its own FQN and its own instance, e.g. a
 * second connection of the same client. Scope and eagerness are taken from `base` unless given;
 * `provide` is not, so the fork never competes with `base` for an abstract key.
 * @throws {DeveloperError} `leyyo.core.fqn.duplicated` when the FQN is taken.
 */
export function fork<T extends AbstractType>(
  base: T,
  fqn: string,
  options: InjectableOptions = {},
): T {
  const [inherited] = registry.decoratorsOf(base, { def: injectableDef });
  const baseOptions = (inherited?.options as InjectableOptions | undefined) ?? {};
  const Base = base as unknown as new () => object;
  const Forked = class extends Base {};
  Object.defineProperty(Forked, 'name', {
    value: fqn.slice(fqn.lastIndexOf('.') + 1),
    configurable: true,
  });
  setFqn(Forked, fqn);
  registry.assign(Forked, injectableDef, {
    ...(baseOptions.scope === undefined ? {} : { scope: baseOptions.scope }),
    ...(baseOptions.eager === undefined ? {} : { eager: baseOptions.eager }),
    ...options,
  });
  return Forked as unknown as T;
}

import { DeveloperError } from '../errors/base.error.ts';
import { FqnScope, setFqn } from './fqn.ts';
import { registry, type DecoratorRef } from './registry.ts';

/**
 * Returns the definition with the FQN, creating it on first use. When a second copy of the same
 * version of a package shares the registry, definitions are not made again; packages that define
 * decorators (`@leyyo/http`...) use it too.
 */
export function builtin<D extends DecoratorRef>(fqn: string, create: () => D): D {
  return (registry.getDefinition(fqn) as D | undefined) ?? create();
}

/** Options of `@ClearProto`; without options every inherited decorator is cleared. */
export interface ClearProtoOptions {
  /** Decorators to clear (their aliases included). */
  readonly decorators?: readonly DecoratorRef[];
  /** Decorators with any of these tags to clear. */
  readonly tags?: readonly string[];
}

const clearProto = builtin('leyyo.core.ClearProto', () =>
  registry.defineSystem<ClearProtoOptions | undefined>({
    fqn: 'leyyo.core.ClearProto',
    targets: ['class'],
    repeat: 'multiple',
    inherit: 'none',
    onDecorate(options, context) {
      registry.addClearRule(context.metadata, {
        defs: options?.decorators ?? [],
        tags: options?.tags ?? [],
        all: options?.decorators === undefined && options?.tags === undefined,
      });
    },
  }),
);

/**
 * Clears decorators inherited from parent classes: all of them without options, otherwise only
 * the given decorators or the decorators with the given tags.
 */
export const ClearProto = clearProto.factory((options?: ClearProtoOptions) =>
  clearProto.decorate(options),
);

const closedForAssign = builtin('leyyo.core.ClosedForAssign', () =>
  registry.defineSystem({
    fqn: 'leyyo.core.ClosedForAssign',
    targets: ['class'],
    inherit: 'none',
    onDecorate(_options, context) {
      registry.markClosed(context.metadata);
    },
  }),
);

/** Closes the class to external decorator assignment (`registry.assign` throws). */
export const ClosedForAssign = closedForAssign.factory(() => closedForAssign.decorate());

const fqnDecorator = builtin('leyyo.core.Fqn', () =>
  registry.defineSystem<string | FqnScope>({
    fqn: 'leyyo.core.Fqn',
    targets: ['class'],
    inherit: 'none',
    validate(fqn) {
      if (!(fqn instanceof FqnScope) && (typeof fqn !== 'string' || fqn === '')) {
        throw new DeveloperError('leyyo.core.fqn.invalid', '@Fqn requires a non-empty name', {
          fqn,
        });
      }
    },
    onDecorate(fqn, context) {
      let name: string;
      if (fqn instanceof FqnScope) {
        if (context.name === undefined || typeof context.name !== 'string') {
          throw new DeveloperError(
            'leyyo.core.fqn.anonymous',
            '@Fqn with a scope needs a named class; give the name: @Fqn(FQN.of(...))',
            { scope: fqn.prefix },
          );
        }
        name = fqn.of(context.name);
      } else {
        name = fqn;
      }
      context.addInitializer(function (this: unknown) {
        setFqn(this as object, name);
      });
    },
  }),
);

/**
 * Gives the class a Java-style fully qualified name: `@Fqn('com.yelmer.sales.OrderService')`, or
 * with the project's scope `@Fqn(FQN)`, which adds the class name (`FQN.of('OrderService')`).
 */
export const Fqn = fqnDecorator.factory((fqn: string | FqnScope) => fqnDecorator.decorate(fqn));

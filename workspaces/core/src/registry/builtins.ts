import { DeveloperError } from '../errors/base.error.ts';
import { Namespace, setFqn } from './fqn.ts';
import {
  registry,
  type DecoratorFactory,
  type DecoratorLike,
  type DecoratorRef,
} from './registry.ts';

/**
 * Returns the definition with the FQN, creating it on first use. When a module is reloaded in a
 * test, definitions are not made again; packages that define decorators use it too.
 */
export function builtin<D extends DecoratorRef>(fqn: string, create: () => D): D {
  return (registry.getDefinition(fqn) as D | undefined) ?? create();
}

/** Options of `@ClearProto`; without options every inherited decorator is cleared. */
export interface ClearProtoOptions {
  /**
   * Decorators to clear (their aliases included): definitions or their factories (`Audited`).
   */
  readonly decorators?: readonly DecoratorLike[];
  /** Decorators with any of these tags to clear. */
  readonly tags?: readonly string[];
}

const clearProto = builtin('leyyo.core.ClearProto', () =>
  registry.$leyyo.defineSystem<ClearProtoOptions | undefined>({
    fqn: 'leyyo.core.ClearProto',
    targets: ['class'],
    repeat: 'multiple',
    inherit: 'none',
    onDecorate(options, context) {
      registry.$leyyo.addClearRule(context.metadata, {
        defs: (options?.decorators ?? []).map((d) =>
          typeof d === 'function'
            ? registry.get(d as DecoratorFactory<DecoratorRef>)
            : (d as DecoratorRef),
        ),
        tags: options?.tags ?? [],
        isAll: options?.decorators === undefined && options?.tags === undefined,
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
  registry.$leyyo.defineSystem({
    fqn: 'leyyo.core.ClosedForAssign',
    targets: ['class'],
    inherit: 'none',
    onDecorate(_options, context) {
      registry.$leyyo.markClosed(context.metadata);
    },
  }),
);

/** Closes the class to external decorator assignment (`registry.assign` throws). */
export const ClosedForAssign = closedForAssign.factory(() => closedForAssign.decorate());

const fqnDecorator = builtin('leyyo.core.Fqn', () =>
  registry.$leyyo.defineSystem<string | Namespace>({
    fqn: 'leyyo.core.Fqn',
    targets: ['class'],
    inherit: 'none',
    validate(fqn) {
      if (!(fqn instanceof Namespace) && (typeof fqn !== 'string' || fqn === '')) {
        throw new DeveloperError('leyyo.core.fqn.invalid', '@Fqn requires a non-empty name', {
          fqn,
          hint: '@Fqn gives the class its fully qualified name, so it needs a name or the namespace of the project.',
          fix: "Pass the name or the namespace: @Fqn('com.acme.sales.OrderService') or @Fqn(FQN).",
        });
      }
    },
    onDecorate(fqn, context) {
      let name: string;
      if (fqn instanceof Namespace) {
        if (context.name === undefined || typeof context.name !== 'string') {
          throw new DeveloperError(
            'leyyo.core.fqn.anonymous',
            '@Fqn with a namespace needs a named class; give the name: @Fqn(FQN.of(...))',
            {
              namespace: fqn.prefix,
              hint: '@Fqn(FQN) adds the class name to the namespace, and an anonymous class has none.',
              fix: "Name the class (class OrderService ...), or give the name yourself: @Fqn(FQN.of('OrderService')).",
            },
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
 * with the project's namespace `@Fqn(FQN)`, which adds the class name (`FQN.of('OrderService')`).
 */
export const Fqn = fqnDecorator.factory((fqn: string | Namespace) => fqnDecorator.decorate(fqn));

import { setFqn } from './fqn.ts';
import { registry, type DecoratorDef, type DecoratorRef } from './registry.ts';

/**
 * Returns the built-in definition with the FQN, creating it on first use. When a second copy of
 * the same version shares the registry, definitions are not made again.
 * @internal
 */
export function builtin<O>(fqn: string, create: () => DecoratorDef<O>): DecoratorDef<O> {
  return (registry.getDefinition(fqn) as DecoratorDef<O> | undefined) ?? create();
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
  registry.defineSystem<string>({
    fqn: 'leyyo.core.Fqn',
    targets: ['class'],
    inherit: 'none',
    validate(fqn) {
      if (typeof fqn !== 'string' || fqn === '') {
        throw new TypeError('@Fqn requires a non-empty name');
      }
    },
    onDecorate(fqn, context) {
      context.addInitializer(function (this: unknown) {
        setFqn(this as object, fqn);
      });
    },
  }),
);

/** Gives the class a Java-style fully qualified name, e.g. `@Fqn('com.samet.sales.OrderService')`. */
export const Fqn = fqnDecorator.factory((fqn: string) => fqnDecorator.decorate(fqn));

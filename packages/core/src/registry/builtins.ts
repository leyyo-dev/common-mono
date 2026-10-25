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
  /** Groups to clear. */
  readonly groups?: readonly string[];
}

const clearProto = builtin('leyyo.core.ClearProto', () =>
  registry.define<ClearProtoOptions | undefined>({
    fqn: 'leyyo.core.ClearProto',
    targets: ['class'],
    repeat: 'multiple',
    inherit: 'none',
    onDecorate(options, context) {
      registry.addClearRule(context.metadata, {
        defs: options?.decorators ?? [],
        groups: options?.groups ?? [],
        all: options?.decorators === undefined && options?.groups === undefined,
      });
    },
  }),
);

/**
 * Clears decorators inherited from parent classes: all of them without options, otherwise only
 * the given decorators or groups.
 */
export function ClearProto(options?: ClearProtoOptions) {
  return clearProto.decorate(options);
}

const closedForAssign = builtin('leyyo.core.ClosedForAssign', () =>
  registry.define({
    fqn: 'leyyo.core.ClosedForAssign',
    targets: ['class'],
    inherit: 'none',
    onDecorate(_options, context) {
      registry.markClosed(context.metadata);
    },
  }),
);

/** Closes the class to external decorator assignment (`registry.assign` throws). */
export function ClosedForAssign() {
  return closedForAssign.decorate();
}

const fqnDecorator = builtin('leyyo.core.Fqn', () =>
  registry.define<string>({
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
export function Fqn(fqn: string) {
  return fqnDecorator.decorate(fqn);
}

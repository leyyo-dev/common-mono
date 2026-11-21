import { DeveloperError } from '../errors/base.error.ts';
import { linkReplacement } from './forward.ts';
import { Namespace, setFqn } from './fqn.ts';
import {
  registry,
  type AnyClass,
  type DecoratorFactory,
  type DecoratorLike,
  type DecoratorRef,
} from './registry.ts';

/**
 * Returns the definition with the FQN, creating it on first use. When a module is reloaded in a
 * test, definitions are not made again; packages that define decorators use it too.
 */
export function builtin<D extends DecoratorRef>(fqn: string, create: () => D): D {
  return (registry.findDefinition(fqn) as D | undefined) ?? create();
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
          fix: "Pass the name or the namespace: @Fqn('velo.sales.OrderService') or @Fqn(FQN).",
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

/** A class decorated with one of the instance rules below, as it is created. */
type Creatable = new (...args: unknown[]) => object;

/**
 * Replaces a class with a subclass of the same name whose constructor first runs `check` with the
 * class being created (`new.target`) and the replacement; static members, `instanceof` and the
 * metadata of the class stay as they are.
 */
function guardCreation(
  value: unknown,
  check: (created: AnyClass, guarded: AnyClass) => void,
  after?: (created: AnyClass) => void,
): Creatable {
  const original = value as Creatable;
  const guarded = class extends original {
    constructor(...args: unknown[]) {
      check(new.target, guarded);
      super(...args);
      after?.(new.target);
    }
  };
  Object.defineProperty(guarded, 'name', { value: original.name });
  // A reference to the original (written before the decorator ran) resolves to the guarded one.
  linkReplacement(original, guarded);
  return guarded;
}

const staticClass = builtin('leyyo.core.StaticClass', () =>
  registry.$leyyo.defineSystem({
    fqn: 'leyyo.core.StaticClass',
    targets: ['class'],
    inherit: 'none',
    replace: (_options, value) =>
      guardCreation(value, (created) => {
        throw new DeveloperError(
          'leyyo.core.class.static',
          `${created.name} has only static members and is never created`,
          {
            class: created.name,
            hint: 'A class marked @StaticClass groups static members (constants, helpers of a domain); an instance of it would hold nothing.',
            fix: `Call its static members (${created.name}.member), or remove @StaticClass when the class is meant to be created.`,
          },
        );
      }),
  }),
);

/**
 * Marks a class that has only static members and is never created: `new` throws the developer
 * error `leyyo.core.class.static`.
 */
export const StaticClass = staticClass.factory(() => staticClass.decorate());

/** The classes of `@Singleton` that have their instance already. */
const created = new WeakSet<AnyClass>();

const singleton = builtin('leyyo.core.Singleton', () =>
  registry.$leyyo.defineSystem({
    fqn: 'leyyo.core.Singleton',
    targets: ['class'],
    inherit: 'none',
    replace: (_options, value) =>
      guardCreation(
        value,
        (target) => {
          if (created.has(target)) {
            throw new DeveloperError(
              'leyyo.core.class.singleton',
              `${target.name} is created once; a second instance was asked for`,
              {
                class: target.name,
                hint: 'A class marked @Singleton has one instance for the whole process, the one its module exports or the container creates.',
                fix: `Use that instance (export const instance = new ${target.name}() in its module, or inject it), never new ${target.name}() again.`,
              },
            );
          }
        },
        (target) => {
          created.add(target);
        },
      ),
  }),
);

/**
 * Marks a class that is created once in the process: a second `new` throws the developer error
 * `leyyo.core.class.singleton`. A subclass has an instance of its own. It is for a class outside
 * the container, written with its one exported instance (`export const slugTool = new
 * SlugToolImpl()`); a class of the container (`@Injectable`) has one instance per container
 * already, and a test that starts a container of its own creates it again.
 */
export const Singleton = singleton.factory(() => singleton.decorate());

const finalClass = builtin('leyyo.core.FinalClass', () =>
  registry.$leyyo.defineSystem({
    fqn: 'leyyo.core.FinalClass',
    targets: ['class'],
    inherit: 'none',
    replace: (_options, value) =>
      guardCreation(value, (target, guarded) => {
        if (target !== guarded) {
          throw new DeveloperError(
            'leyyo.core.class.final',
            `${guarded.name} is final; ${target.name} extends it`,
            {
              class: guarded.name,
              subclass: target.name,
              hint: 'A class marked @FinalClass is not meant to be extended; TypeScript has no final, so the subclass is refused when it is created.',
              fix: `Use ${guarded.name} as it is, or keep an instance of it in ${target.name} instead of extending it.`,
            },
          );
        }
      }),
  }),
);

/**
 * Marks a class that is never extended: creating an instance of a subclass throws the developer
 * error `leyyo.core.class.final` (the language has no hook when a class extends another).
 */
export const FinalClass = finalClass.factory(() => finalClass.decorate());

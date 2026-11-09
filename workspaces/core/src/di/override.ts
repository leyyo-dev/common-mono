import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import { linkReplacement, resolveForward } from '../registry/forward.ts';
import { registry, type AnyClass, type UniversalDecorator } from '../registry/registry.ts';
import { injectableDef, type InjectableOptions } from './container.ts';

/** One overridden class, as `overridesOf` answers it. */
export interface OverrideInfo {
  /** The class of the library. */
  readonly target: AnyClass;
  /** The class that replaces it. */
  readonly overrider: AnyClass;
  /** The members of the target it writes again. */
  readonly members: readonly string[];
}

const overridableDef = builtin('leyyo.core.Overridable', () =>
  registry.define({
    fqn: 'leyyo.core.Overridable',
    targets: ['class', 'method', 'getter', 'setter', 'accessor'],
    inherit: 'inherit',
    category: 'di',
  }),
);

const overriderDef = builtin('leyyo.core.Overrider', () =>
  registry.define<AnyClass>({
    fqn: 'leyyo.core.Overrider',
    targets: ['class'],
    inherit: 'none',
    category: 'di',
    stereotype: 'overrider',
  }),
);

/**
 * Lets an application write the member again with `@Overrider`: on a method, a getter or setter,
 * or an `accessor` field (a plain field cannot be seen before an instance exists); on the class,
 * every public member.
 */
export const Overridable = overridableDef.factory(() => overridableDef.decorate());

/** Every override, in the order the overriders were defined. */
const overrides: OverrideInfo[] = [];

/**
 * Replaces a library class with this subclass wherever the container, `inject` or the registry
 * resolve it: `@Overrider(PriceService) class MyPriceService extends PriceService { ... }`. The
 * class may write again only the `@Overridable` members of the target and add new ones. A
 * `new PriceService()` written by hand still makes the original. The overrider gets no FQN of its
 * own; names lead to the target, which leads here.
 * @throws {DeveloperError} `leyyo.core.override.not-extending`, `leyyo.core.override.not-overridable`,
 * `leyyo.core.override.twice`, when the class is defined.
 */
export const Overrider = overriderDef.factory(
  (target: AnyClass): UniversalDecorator =>
    (value, context) => {
      overriderDef.decorate(target)(value, context);
      context.addInitializer(function (this: unknown) {
        install(target, this as AnyClass);
      });
    },
);

/** Every override so far: which class replaces which, and the members it writes again. */
export function overridesOf(): readonly OverrideInfo[] {
  return [...overrides];
}

function install(target: AnyClass, overrider: AnyClass): void {
  if (!extendsClass(overrider, target)) {
    throw new DeveloperError(
      'leyyo.core.override.not-extending',
      `@Overrider(${target.name}) must be on a class that extends ${target.name}: ${overrider.name}`,
      {
        target: target.name,
        overrider: overrider.name,
        hint: "An overrider takes the place of its target, so it must be a subclass that keeps the target's API.",
        fix: `Declare it as: @Overrider(${target.name}) class ${overrider.name} extends ${target.name} { ... }`,
      },
    );
  }
  if (resolveForward(target) !== target) {
    throw new DeveloperError(
      'leyyo.core.override.twice',
      `${target.name} is already replaced; it can have one overrider: ${overrider.name}`,
      {
        target: target.name,
        overrider: overrider.name,
        hint: 'A class is replaced by one overrider only; two would leave it unclear which one the container builds.',
        fix: `Keep one @Overrider(${target.name}): merge ${overrider.name} into the existing overrider, or let ${overrider.name} extend that overrider instead (see overridesOf()).`,
      },
    );
  }
  const isAll = registry.decoratorsOf(target, { def: overridableDef, kind: 'class' }).length > 0;
  const allowed = new Set(
    registry
      .decoratorsOf(target, { def: overridableDef })
      .flatMap((e) => (e.member === undefined || e.isStatic ? [] : [e.member])),
  );
  const proto = overrider.prototype as object;
  const members: string[] = [];
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key === 'constructor' || !(key in (target.prototype as object))) {
      continue;
    }
    if (!isAll && !allowed.has(key)) {
      throw new DeveloperError(
        'leyyo.core.override.not-overridable',
        `${overrider.name}.${key} overrides ${target.name}.${key}, which is not @Overridable`,
        {
          target: target.name,
          overrider: overrider.name,
          member: key,
          hint: 'A library opens a member for replacement with @Overridable; the others may change inside it at any time.',
          fix: `Remove ${key} from ${overrider.name} and add a new member instead, or ask the owner of ${target.name} to mark ${key} @Overridable.`,
        },
      );
    }
    members.push(key);
  }
  const [injectable] = registry.decoratorsOf(target, { def: injectableDef });
  if (injectable !== undefined) {
    // The container creates the overrider where the target is asked for; the abstract key the
    // target provides stays the target's and leads here through the link.
    const options = (injectable.options as InjectableOptions | undefined) ?? {};
    registry.assign(overrider, injectableDef, {
      ...(options.scope === undefined ? {} : { scope: options.scope }),
      ...(options.eager === undefined ? {} : { eager: options.eager }),
    });
  }
  linkReplacement(target, overrider);
  overrides.push({ target, overrider, members });
}

function extendsClass(cls: AnyClass, base: AnyClass): boolean {
  for (
    let c: unknown = Object.getPrototypeOf(cls);
    typeof c === 'function' && c !== Function.prototype;
    c = Object.getPrototypeOf(c)
  ) {
    if (c === base) {
      return true;
    }
  }
  return false;
}

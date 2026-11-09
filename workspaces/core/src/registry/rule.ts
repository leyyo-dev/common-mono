import { stereotypes } from './stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from './builtins.ts';
import { isValidFqn } from './fqn.ts';
import {
  registry,
  type DecoratorFactory,
  type DecoratorRef,
  type UniversalDecorator,
} from './registry.ts';

/** The class a rule builds on: an empty one, or the class of the rules before it. */
export type RuleBase = new () => object;

/** A class made by a rule: extend it, or give it to `rules(...)` with others. */
export type RuleClass<C extends RuleBase = RuleBase> = C;

/** A rule made by `defineRule`: called with its params, it answers a class to extend. */
export interface ClassRule<P, C extends RuleBase> {
  (...args: undefined extends P ? [params?: P] : [params: P]): RuleClass<C>;
  /** The FQN of the rule. */
  readonly fqn: string;
}

/** A use of a rule in the chain of a class, as `rulesOf` answers it. */
export interface RuleUseOf {
  readonly fqn: string;
  readonly params: unknown;
}

/** Where a rule class came from, so `rules` can build it again on another base. */
interface RuleMark {
  readonly fqn: string;
  readonly params: unknown;
  readonly build: (base: RuleBase) => RuleBase;
}

const MARK = Symbol('leyyo.core.rule');

/** The base of the first rule: `Object`, so a rule class adds nothing of its own. */
const EmptyBase: RuleBase = Object;

/**
 * Defines a class rule: a parametric base class whose decorators (routes, fields, injections...)
 * the classes that extend it inherit, e.g. a CRUD controller:
 * ```ts
 * export const Crud = defineRule('com.acme.Crud', (o: CrudOptions, Base) => {
 *   class CrudApi extends Base {
 *     @Get() list(): Promise<OrderDto[]> { ... }
 *   }
 *   return CrudApi;
 * });
 * class OrderController extends Crud({ entity: OrderDto }) {}
 * ```
 * `build` must return a class that extends `Base`; several rules are combined with `rules(...)`.
 * @throws {DeveloperError} `leyyo.core.fqn.invalid` for a malformed FQN.
 */
export function defineRule<P = undefined, C extends RuleBase = RuleBase>(
  fqn: string,
  build: (params: P, Base: RuleBase) => C,
): ClassRule<P, C> {
  if (!isValidFqn(fqn)) {
    throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid rule FQN "${fqn}"`, {
      fqn,
      hint: 'An FQN is dot-separated identifier segments (letters, digits, _, $, -), so it can name the rule everywhere the same way.',
      fix: "Name the rule with dotted segments: defineRule('com.acme.Crud', (o, Base) => ...), or FQN.of('Crud') of the project's scope.",
    });
  }
  const make = (params: P, base: RuleBase): RuleBase => {
    const cls = build(params, base);
    if (typeof cls !== 'function' || !extendsClass(cls, base)) {
      throw new DeveloperError(
        'leyyo.core.rule.invalid-build',
        `Rule ${fqn} must return a class that extends the Base it is given`,
        {
          rule: fqn,
          hint: 'Rules are stacked by building each on the one before it, so build must extend the Base it gets, not a class of its own.',
          fix: `Return a class that extends the given Base in the build of ${fqn}:\n(o, Base) => {\n  class X extends Base { ... }\n  return X;\n}`,
        },
      );
    }
    const mark: RuleMark = { fqn, params, build: (next) => make(params, next) };
    Object.defineProperty(cls, MARK, { value: mark });
    return cls;
  };
  const rule = Object.assign((params?: P): C => make(params as P, EmptyBase) as C, { fqn });
  stereotypes.$leyyo.mark(rule, 'rule');
  return rule;
}

type Intersection<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void
  ? I
  : never;

/**
 * Combines classes made by rules into one base class, each built on the ones before it:
 * `class NoteController extends rules(Crud({ ... }), Audit()) {}`.
 * @throws {DeveloperError} `leyyo.core.rule.not-a-rule` for a class no rule made.
 */
export function rules<T extends readonly RuleBase[]>(
  ...parts: T
): new () => Intersection<InstanceType<T[number]>> {
  let base: RuleBase = EmptyBase;
  for (const [index, part] of parts.entries()) {
    const mark = markOf(part);
    if (mark === undefined) {
      throw new DeveloperError(
        'leyyo.core.rule.not-a-rule',
        `rules() takes classes made by rules; part ${String(index)} is not one`,
        {
          index,
          name: typeof part === 'function' ? part.name : typeof part,
          hint: 'rules() rebuilds each part on the parts before it, which only a class made by defineRule can do.',
          fix: 'Pass the results of rules only: rules(Crud({ ... }), Audit()). Extend a plain class directly, or make it a rule with defineRule.',
        },
      );
    }
    base = mark.build(base);
  }
  return base as new () => Intersection<InstanceType<T[number]>>;
}

/** The rules a class is built on, from the root: `[{ fqn: 'com.acme.Crud', params }]`. */
export function rulesOf(cls: abstract new (...args: never[]) => unknown): readonly RuleUseOf[] {
  const found: RuleUseOf[] = [];
  for (
    let c: unknown = cls;
    typeof c === 'function' && c !== Function.prototype;
    c = Object.getPrototypeOf(c)
  ) {
    const mark = markOf(c);
    if (mark !== undefined) {
      found.unshift({ fqn: mark.fqn, params: mark.params });
    }
  }
  return found;
}

/** Whether `cls` extends `base`, directly or through other classes. */
function extendsClass(cls: RuleBase, base: RuleBase): boolean {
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

function markOf(value: unknown): RuleMark | undefined {
  return typeof value === 'function' && Object.hasOwn(value, MARK)
    ? ((value as unknown as Record<symbol, RuleMark>)[MARK] ?? undefined)
    : undefined;
}

/** The parts of an accessor, as functions so they are called with the instance. */
interface AccessorParts {
  readonly get?: (this: unknown) => unknown;
  readonly set?: (this: unknown, value: unknown) => void;
  readonly init?: (this: unknown, value: unknown) => unknown;
}

/** A decorator a preset applies: any standard decorator. */
type PresetPart = (value: never, context: never) => unknown;

/**
 * Many member or class decorators as one, applied as if they were written in this order:
 * `const Title = preset(Field('text'), Trim(), MinLength(3), MaxLength(200))`, used as `@Title`.
 * A parametric one is a function: `const Name = (max: number) => preset(Field('text'), MaxLength(max))`.
 * Replaced values (methods, accessors) and field initializers are chained as TC39 chains them.
 */
export function preset(...decorators: readonly PresetPart[]): UniversalDecorator {
  // Typed like every leyyo decorator; at run time it returns the replacement TC39 expects.
  const decorator = (value: unknown, context: DecoratorContext): unknown => {
    let current = value;
    let changed = false;
    const inits: ((this: unknown, v: unknown) => unknown)[] = [];
    // Written decorators apply bottom-up; the last one first.
    for (const decorator of [...decorators].reverse()) {
      const result = (decorator as (v: unknown, c: DecoratorContext) => unknown)(current, context);
      if (result === undefined) {
        continue;
      }
      if (context.kind === 'field') {
        inits.push(result as (this: unknown, v: unknown) => unknown);
      } else if (context.kind === 'accessor') {
        const part = result as AccessorParts;
        const target = current as AccessorParts;
        current = { get: part.get ?? target.get, set: part.set ?? target.set };
        if (part.init !== undefined) {
          inits.push(part.init);
        }
        changed = true;
      } else {
        current = result;
        changed = true;
      }
    }
    const init =
      inits.length === 0
        ? undefined
        : function (this: unknown, initial: unknown): unknown {
            return inits.reduce((v, fn) => fn.call(this, v), initial);
          };
    if (context.kind === 'field') {
      return init;
    }
    if (context.kind === 'accessor') {
      return changed || init !== undefined
        ? { ...(current as object), ...(init === undefined ? {} : { init }) }
        : undefined;
    }
    return changed ? current : undefined;
  };
  return decorator as UniversalDecorator;
}

/** What `IgnoreRules` takes: decorators (functions made by a definition) or definitions. */
type IgnoredDecorator = DecoratorRef | DecoratorFactory<unknown>;

interface IgnoreRulesOptions {
  readonly decorators: readonly DecoratorRef[];
}

const ignoreRules = builtin('leyyo.core.IgnoreRules', () =>
  registry.$leyyo.defineSystem<IgnoreRulesOptions>({
    fqn: 'leyyo.core.IgnoreRules',
    targets: ['method', 'field', 'accessor', 'getter', 'setter'],
    repeat: 'multiple',
    inherit: 'none',
    onDecorate(options, context) {
      if (context.kind === 'class') {
        return;
      }
      registry.$leyyo.addClearRule(context.metadata, {
        defs: options.decorators,
        tags: [],
        all: options.decorators.length === 0,
        member: {
          name: typeof context.name === 'symbol' ? context.name.toString() : context.name,
          isStatic: context.static,
        },
      });
    },
  }),
);

/**
 * Drops decorators a member inherits, e.g. from a rule: `@IgnoreRules(Get, Output)` the given
 * ones (their aliases included), `@IgnoreRules()` all of them. The member's own decorators stay.
 */
export const IgnoreRules = ignoreRules.factory((...decorators: readonly IgnoredDecorator[]) =>
  ignoreRules.decorate({
    decorators: decorators.map((d): DecoratorRef =>
      typeof d === 'function'
        ? registry.get(d as DecoratorFactory<DecoratorRef>)
        : (d as DecoratorRef),
    ),
  }),
);

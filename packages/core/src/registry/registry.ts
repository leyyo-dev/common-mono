import { DeveloperError } from '../errors/base.error.ts';
import { isValidFqn, peekFqn } from './fqn.ts';
import { resolveForward } from './forward.ts';

/** Where a decorator can be used; same values as TC39 `context.kind`. */
export type DecoratorTarget = DecoratorContext['kind'];

/** Whether a decorator can be used more than once on the same target. */
export type DecoratorRepeat = 'once' | 'multiple';

/**
 * Behaviour across class inheritance:
 * - `override`: a subclass using the same decorator on the same target hides the parent's (default)
 * - `inherit`: the parent's entry stays effective as well
 * - `none`: not inherited, effective only on the class it is used on
 */
export type DecoratorInherit = 'override' | 'inherit' | 'none';

/** Any class, abstract ones included. */
export type AnyClass = abstract new (...args: never[]) => unknown;

/** Specification of a new decorator, passed to `Registry.define`. */
export interface DecoratorSpec<O> {
  /** Fully qualified name of the decorator, e.g. `leyyo.core.Component`. */
  readonly fqn: string;
  readonly targets: readonly DecoratorTarget[];
  readonly repeat?: DecoratorRepeat;
  readonly inherit?: DecoratorInherit;
  /** Groups for queries, e.g. `validator`, `pipe`. */
  readonly groups?: readonly string[];
  /** The class (including inherited decorators) must carry one of these, e.g. only in `@Controller` classes. */
  readonly requiresClass?: readonly DecoratorRef[];
  /** Validates the options; throws when they are invalid. */
  readonly validate?: (options: O) => void;
  /** The decorator's own work after it is recorded (e.g. writing a rule to the metadata). */
  readonly onDecorate?: (options: O, context: DecoratorContext) => void;
  /**
   * Replaces the decorated value (e.g. accessor get/set for lazy injection, a wrapped method).
   * Its result is what the TC39 decorator returns; `undefined` keeps the value as it is.
   * Only the original definition replaces; aliases use the original's replacement.
   */
  readonly replace?: (options: O, value: unknown, context: DecoratorContext) => unknown;
}

/** Specification of an alias, passed to `DecoratorDef.alias`. */
export interface AliasSpec<O> {
  readonly fqn: string;
  /** Can only narrow: must be a subset of the original's targets. */
  readonly targets?: readonly DecoratorTarget[];
  /** `once` is allowed when the original is `multiple`; the reverse is not. */
  readonly repeat?: DecoratorRepeat;
  readonly groups?: readonly string[];
  readonly requiresClass?: readonly DecoratorRef[];
  /** Defaults for options not given at the usage site. */
  readonly defaults?: Partial<O>;
}

/** One use of a decorator on a class or a member. */
export interface DecoratorEntry<O = unknown> {
  readonly def: DecoratorDef<O>;
  readonly kind: DecoratorTarget;
  /** Member name; `undefined` for class decorators. */
  readonly member: string | undefined;
  readonly isStatic: boolean;
  readonly isPrivate: boolean;
  readonly options: O;
  /** `direct`: written in the source code; `assigned`: assigned from outside. */
  readonly origin: 'direct' | 'assigned';
}

/** Event delivered to `Registry.onApply` listeners. */
export interface ApplyEvent<O = unknown> {
  readonly entry: DecoratorEntry<O>;
  /** The class, when known (class decorators and external assignments). */
  readonly owner: AnyClass | undefined;
}

type Listener = (event: ApplyEvent) => void;

interface ClearRule {
  readonly defs: readonly DecoratorRef[];
  readonly groups: readonly string[];
  readonly all: boolean;
}

type Metadata = Record<PropertyKey, unknown>;
/** A decorator usable on any target; the registry checks the target at run time. */
export type UniversalDecorator = (value: unknown, context: DecoratorContext) => void;

const ENTRIES = Symbol.for('leyyo.core.registry.entries');
const CLEAR = Symbol.for('leyyo.core.registry.clear');
const CLOSED = Symbol.for('leyyo.core.registry.closed');

/** Decorator reference independent of its option type (for queries, constraints and rules). */
export interface DecoratorRef {
  readonly fqn: string;
  readonly targets: readonly DecoratorTarget[];
  readonly repeat: DecoratorRepeat;
  readonly inherit: DecoratorInherit;
  readonly groups: readonly string[];
  readonly requiresClass: readonly DecoratorRef[];
  readonly parent: DecoratorRef | undefined;
  readonly root: DecoratorRef;
  isA(other: DecoratorRef): boolean;
}

/** A decorator definition. `def.decorate(options)` produces the actual decorator. */
export class DecoratorDef<O = undefined> implements DecoratorRef {
  readonly fqn: string;
  readonly targets: readonly DecoratorTarget[];
  readonly repeat: DecoratorRepeat;
  readonly inherit: DecoratorInherit;
  readonly groups: readonly string[];
  readonly requiresClass: readonly DecoratorRef[];
  readonly parent: DecoratorDef<O> | undefined;
  readonly #registry: Registry;
  readonly #validate: ((options: O) => void) | undefined;
  readonly #onDecorate: ((options: O, context: DecoratorContext) => void) | undefined;
  readonly #replace:
    ((options: O, value: unknown, context: DecoratorContext) => unknown) | undefined;
  readonly #defaults: Partial<O>;

  /**
   * Definitions are created with `Registry.define` or `def.alias`.
   * @internal
   */
  constructor(
    registry: Registry,
    spec: DecoratorSpec<O>,
    parent?: DecoratorDef<O>,
    defaults: Partial<O> = {},
  ) {
    this.#registry = registry;
    this.fqn = spec.fqn;
    this.targets = Object.freeze([...spec.targets]);
    this.repeat = spec.repeat ?? 'once';
    this.inherit = spec.inherit ?? 'override';
    this.groups = Object.freeze([...new Set([...(parent?.groups ?? []), ...(spec.groups ?? [])])]);
    this.requiresClass = Object.freeze([
      ...(parent?.requiresClass ?? []),
      ...(spec.requiresClass ?? []),
    ]);
    this.parent = parent;
    this.#validate = spec.validate;
    this.#onDecorate = spec.onDecorate;
    this.#replace = spec.replace;
    this.#defaults = parent === undefined ? { ...defaults } : { ...parent.#defaults, ...defaults };
    Object.freeze(this);
  }

  /** Is this definition `other` itself or an (indirect) alias of it? */
  isA(other: DecoratorRef): boolean {
    return (this as DecoratorRef) === other || (this.parent?.isA(other) ?? false);
  }

  /** The root of the chain (the original definition, not an alias). */
  get root(): DecoratorDef<O> {
    return this.parent?.root ?? this;
  }

  /**
   * Alias: extends a definition under a new name without changing it. An alias behaves like a
   * subtype: queries on the original also find usages of the alias. Constraints can only narrow.
   */
  alias(spec: AliasSpec<O>): DecoratorDef<O> {
    const targets = spec.targets ?? this.targets;
    const widened = targets.filter((t) => !this.targets.includes(t));
    if (widened.length > 0) {
      throw new DeveloperError(
        'leyyo.core.decorator.alias-widens',
        `Alias "${spec.fqn}" cannot add targets not allowed by "${this.fqn}": ${widened.join(', ')}`,
        { alias: spec.fqn, decorator: this.fqn, targets: widened },
      );
    }
    if (spec.repeat === 'multiple' && this.repeat === 'once') {
      throw new DeveloperError(
        'leyyo.core.decorator.alias-widens',
        `Alias "${spec.fqn}" cannot allow repeating "${this.fqn}"`,
        { alias: spec.fqn, decorator: this.fqn },
      );
    }
    const def = new DecoratorDef<O>(
      this.#registry,
      {
        fqn: spec.fqn,
        targets,
        repeat: spec.repeat ?? this.repeat,
        inherit: this.inherit,
        ...(spec.groups === undefined ? {} : { groups: spec.groups }),
        ...(spec.requiresClass === undefined ? {} : { requiresClass: spec.requiresClass }),
      },
      this,
      spec.defaults,
    );
    this.#registry.adopt(def);
    return def;
  }

  /** Merges the options with the defaults and runs every validator in the chain. */
  resolveOptions(options: O | undefined): O {
    const hasDefaults = Object.keys(this.#defaults).length > 0;
    // Options that are not plain objects (a class, a token...) are kept as they are.
    const isPlain =
      options !== null &&
      typeof options === 'object' &&
      [Object.prototype, null].includes(Object.getPrototypeOf(options) as object | null);
    const merged = (
      hasDefaults && isPlain
        ? { ...this.#defaults, ...options }
        : (options ?? (hasDefaults ? { ...this.#defaults } : options))
    ) as O;
    this.runValidate(merged);
    return merged;
  }

  /**
   * Runs the validators of the chain (from the root to the alias).
   * @internal
   */
  runValidate(options: O): void {
    this.parent?.runValidate(options);
    this.#validate?.(options);
  }

  /**
   * Runs the `onDecorate` hooks of the chain (from the root to the alias).
   * @internal
   */
  runOnDecorate(options: O, context: DecoratorContext): void {
    this.parent?.runOnDecorate(options, context);
    this.#onDecorate?.(options, context);
  }

  /**
   * Runs the replacement of the original definition, if it has one.
   * @internal
   */
  runReplace(options: O, value: unknown, context: DecoratorContext): unknown {
    return this.parent === undefined
      ? this.#replace?.(options, value, context)
      : this.parent.runReplace(options, value, context);
  }

  /**
   * Produces the actual decorator. When the definition has a `replace` hook, the decorator returns
   * its result; typed wrappers (e.g. an accessor decorator) cast it to their own signature.
   */
  decorate(...args: undefined extends O ? [options?: O] : [options: O]): UniversalDecorator {
    const options = this.resolveOptions(args[0]);
    return (value: unknown, context: DecoratorContext) =>
      this.#registry.apply(this, options, value, context);
  }
}

/** Filter for registry queries; every given field must match. */
export interface DecoratorFilter {
  readonly def?: DecoratorRef;
  readonly group?: string;
  readonly member?: string;
  readonly kind?: DecoratorTarget;
}

/**
 * Central decorator registry: every decorator, whichever package it comes from, lives here
 * under the same rules.
 */
export class Registry {
  readonly #definitions = new Map<string, DecoratorRef>();
  readonly #classes = new Set<AnyClass>();
  readonly #assigned = new Map<AnyClass, DecoratorEntry[]>();
  readonly #listeners = new Map<DecoratorRef, Listener[]>();
  readonly #events: ApplyEvent[] = [];
  #locked = false;

  /** Defines a new decorator. */
  define<O = undefined>(spec: DecoratorSpec<O>): DecoratorDef<O> {
    const def = new DecoratorDef<O>(this, spec);
    this.adopt(def);
    return def;
  }

  /**
   * Adds a definition (alias included) to the registry.
   * @internal
   */
  adopt(def: DecoratorRef): void {
    if (!isValidFqn(def.fqn)) {
      throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid decorator FQN "${def.fqn}"`, {
        fqn: def.fqn,
      });
    }
    if (def.targets.length === 0) {
      throw new DeveloperError(
        'leyyo.core.decorator.no-target',
        `Decorator "${def.fqn}" has no target`,
        { decorator: def.fqn },
      );
    }
    if (this.#definitions.has(def.fqn)) {
      throw new DeveloperError(
        'leyyo.core.decorator.duplicate-definition',
        `Decorator "${def.fqn}" is already defined`,
        { decorator: def.fqn },
      );
    }
    this.#definitions.set(def.fqn, def);
  }

  /** Returns the definition with the FQN, if any. */
  getDefinition(fqn: string): DecoratorRef | undefined {
    return this.#definitions.get(fqn);
  }

  /** Whether `lock()` has been called. */
  get isLocked(): boolean {
    return this.#locked;
  }

  /** Called at the end of startup: external assignment closes; constraints of known classes are checked. */
  lock(): void {
    for (const cls of this.#classes) {
      this.#checkRequirements(cls);
    }
    this.#locked = true;
  }

  /**
   * Body of the decorator produced by `def.decorate(...)`.
   * @internal
   */
  apply<O>(def: DecoratorDef<O>, options: O, value: unknown, context: DecoratorContext): unknown {
    const member = context.kind === 'class' ? undefined : memberName(context);
    const where = member ?? (typeof value === 'function' ? value.name : '?');
    if (!def.targets.includes(context.kind)) {
      throw new DeveloperError(
        'leyyo.core.decorator.invalid-target',
        `@${def.fqn} cannot be used on a ${context.kind} (${where}); allowed: ${def.targets.join(', ')}`,
        { decorator: def.fqn, kind: context.kind, member: where, allowed: def.targets },
      );
    }
    const entry: DecoratorEntry<O> = {
      def,
      kind: context.kind,
      member,
      isStatic: context.kind === 'class' ? false : context.static,
      isPrivate: context.kind === 'class' ? false : context.private,
      options,
      origin: 'direct',
    };
    const md = context.metadata;
    if (!Object.hasOwn(md, ENTRIES)) {
      md[ENTRIES] = [];
    }
    const own = md[ENTRIES] as DecoratorEntry[];
    this.#checkRepeat(own, entry as DecoratorEntry, where);
    own.push(entry as DecoratorEntry);
    def.runOnDecorate(options, context);

    if (context.kind === 'class') {
      const link = (cls: AnyClass): void => {
        this.link(cls);
      };
      context.addInitializer(function (this: unknown) {
        link(this as AnyClass);
      });
      this.#emit({ entry: entry as DecoratorEntry, owner: value as AnyClass });
    } else {
      this.#emit({ entry: entry as DecoratorEntry, owner: undefined });
    }
    return def.runReplace(options, value, context);
  }

  /**
   * Links a class to the registry (done automatically by class decorators). Classes that carry only
   * member decorators are linked when first queried. Constraints are checked while linking.
   */
  link(cls: AnyClass): void {
    const target = resolveForward(cls);
    if (this.#classes.has(target)) {
      return;
    }
    this.#classes.add(target);
    this.#checkRequirements(target);
  }

  /**
   * Assigns a decorator to a class from outside (third-party classes included). Only before the
   * lock; throws when the class is closed for assignment.
   */
  assign<O>(
    cls: AnyClass,
    def: DecoratorDef<O>,
    options: O,
    target?: {
      readonly member: string;
      readonly kind: DecoratorTarget;
      readonly isStatic?: boolean;
    },
  ): void {
    const owner = resolveForward(cls);
    const where = location(owner, target?.member);
    if (this.#locked) {
      throw new DeveloperError(
        'leyyo.core.registry.locked',
        `Registry is locked; @${def.fqn} cannot be assigned to ${where}`,
        { decorator: def.fqn, target: where },
      );
    }
    if (this.#isClosed(owner)) {
      throw new DeveloperError(
        'leyyo.core.decorator.closed',
        `${where} does not accept external decorators (@${def.fqn})`,
        { decorator: def.fqn, target: where },
      );
    }
    const kind = target?.kind ?? 'class';
    if (!def.targets.includes(kind)) {
      throw new DeveloperError(
        'leyyo.core.decorator.invalid-target',
        `@${def.fqn} cannot be used on a ${kind} (${where}); allowed: ${def.targets.join(', ')}`,
        { decorator: def.fqn, kind, member: where, allowed: def.targets },
      );
    }
    const entry: DecoratorEntry<O> = {
      def,
      kind,
      member: target?.member,
      isStatic: target?.isStatic ?? false,
      isPrivate: false,
      options: def.resolveOptions(options),
      origin: 'assigned',
    };
    const list = this.#assigned.get(owner) ?? [];
    this.#checkRepeat([...this.#ownEntries(owner), ...list], entry as DecoratorEntry, where);
    list.push(entry as DecoratorEntry);
    this.#assigned.set(owner, list);
    this.#classes.add(owner);
    this.#emit({ entry: entry as DecoratorEntry, owner });
  }

  /**
   * Called whenever the decorator (or one of its aliases) is applied. Earlier applications are
   * replayed in order, so nothing is missed even when someone else made the definition.
   */
  onApply<O>(def: DecoratorDef<O>, listener: (event: ApplyEvent<O>) => void): () => void {
    const key = def as unknown as DecoratorRef;
    const list = this.#listeners.get(key) ?? [];
    list.push(listener as Listener);
    this.#listeners.set(key, list);
    for (const event of this.#events) {
      if (event.entry.def.isA(key)) {
        listener(event as ApplyEvent<O>);
      }
    }
    return () => {
      const current = this.#listeners.get(key) ?? [];
      this.#listeners.set(
        key,
        current.filter((l) => l !== (listener as Listener)),
      );
    };
  }

  /** Decorators effective on the class: inheritance, `inherit` policy and clear rules applied. */
  decoratorsOf(cls: AnyClass, filter: DecoratorFilter = {}): readonly DecoratorEntry[] {
    const target = resolveForward(cls);
    if (this.#hasAnyEntries(target)) {
      this.link(target);
    }
    return this.#effective(target).filter((e) => matches(e, filter));
  }

  /** Whether the class (or the given member) carries the decorator or one of its aliases. */
  has(cls: AnyClass, def: DecoratorRef, member?: string): boolean {
    return this.decoratorsOf(cls, {
      def: def,
      ...(member === undefined ? {} : { member }),
    }).some((e) => e.member === member || member === undefined);
  }

  /** Classes linked to the registry that carry the decorator (or one of its aliases). */
  classesBy(def: DecoratorRef): readonly AnyClass[] {
    return [...this.#classes].filter((cls) => this.decoratorsOf(cls, { def: def }).length > 0);
  }

  /** Names of members that carry a decorator of the group. */
  membersBy(cls: AnyClass, group: string): readonly string[] {
    const names = this.decoratorsOf(cls, { group })
      .map((e) => e.member)
      .filter((m): m is string => m !== undefined);
    return [...new Set(names)];
  }

  /**
   * Rule of the `ClearProto` decorator.
   * @internal
   */
  addClearRule(metadata: DecoratorMetadataObject, rule: ClearRule): void {
    const md = metadata;
    if (!Object.hasOwn(md, CLEAR)) {
      md[CLEAR] = [];
    }
    (md[CLEAR] as ClearRule[]).push(rule);
  }

  /**
   * Mark of the `ClosedForAssign` decorator.
   * @internal
   */
  markClosed(metadata: DecoratorMetadataObject): void {
    metadata[CLOSED] = true;
  }

  #emit(event: ApplyEvent): void {
    this.#events.push(event);
    for (const [def, listeners] of this.#listeners) {
      if (event.entry.def.isA(def)) {
        for (const listener of listeners) {
          listener(event);
        }
      }
    }
  }

  #checkRepeat(existing: readonly DecoratorEntry[], entry: DecoratorEntry, where: string): void {
    if (entry.def.repeat === 'multiple') {
      return;
    }
    const root = entry.def.root;
    const duplicate = existing.some(
      (e) =>
        e.def.root === root &&
        e.member === entry.member &&
        e.isStatic === entry.isStatic &&
        e.kind === entry.kind,
    );
    if (duplicate) {
      throw new DeveloperError(
        'leyyo.core.decorator.repeated',
        `@${entry.def.fqn} can be used only once on ${where}`,
        { decorator: entry.def.fqn, target: where },
      );
    }
  }

  #checkRequirements(cls: AnyClass): void {
    const effective = this.#effective(cls);
    for (const entry of effective) {
      const required = entry.def.requiresClass;
      if (required.length === 0) {
        continue;
      }
      const satisfied = effective.some(
        (e) => e.kind === 'class' && required.some((r) => e.def.isA(r)),
      );
      if (!satisfied) {
        const where = location(cls, entry.member);
        throw new DeveloperError(
          'leyyo.core.decorator.requires-class',
          `@${entry.def.fqn} can be used only in classes marked with ${required
            .map((r) => `@${r.fqn}`)
            .join(' or ')}: ${where}`,
          { decorator: entry.def.fqn, target: where, requires: required.map((r) => r.fqn) },
        );
      }
    }
  }

  #ownMetadata(cls: AnyClass): Metadata | undefined {
    return Object.hasOwn(cls, Symbol.metadata)
      ? ((cls as unknown as Record<symbol, Metadata | null>)[Symbol.metadata] ?? undefined)
      : undefined;
  }

  #ownEntries(cls: AnyClass): readonly DecoratorEntry[] {
    const md = this.#ownMetadata(cls);
    return md !== undefined && Object.hasOwn(md, ENTRIES) ? (md[ENTRIES] as DecoratorEntry[]) : [];
  }

  #ownClearRules(cls: AnyClass): readonly ClearRule[] {
    const md = this.#ownMetadata(cls);
    return md !== undefined && Object.hasOwn(md, CLEAR) ? (md[CLEAR] as ClearRule[]) : [];
  }

  #isClosed(cls: AnyClass): boolean {
    return this.#ownMetadata(cls)?.[CLOSED] === true;
  }

  #hasAnyEntries(cls: AnyClass): boolean {
    return this.#chain(cls).some(
      (c) => this.#ownEntries(c).length > 0 || (this.#assigned.get(c)?.length ?? 0) > 0,
    );
  }

  /** Class chain from the root to the leaf (`Object` excluded). */
  #chain(cls: AnyClass): AnyClass[] {
    const chain: AnyClass[] = [];
    for (
      let c: unknown = cls;
      typeof c === 'function' && c !== Function.prototype;
      c = Object.getPrototypeOf(c)
    ) {
      chain.unshift(c as AnyClass);
    }
    return chain;
  }

  #effective(cls: AnyClass): DecoratorEntry[] {
    const chain = this.#chain(cls);
    let effective: DecoratorEntry[] = [];
    chain.forEach((level, index) => {
      const isLeaf = index === chain.length - 1;
      for (const rule of this.#ownClearRules(level)) {
        effective = effective.filter((e) => !clears(rule, e));
      }
      for (const entry of [...this.#ownEntries(level), ...(this.#assigned.get(level) ?? [])]) {
        if (entry.def.inherit === 'override') {
          effective = effective.filter(
            (e) =>
              !(
                e.def.root === entry.def.root &&
                e.member === entry.member &&
                e.isStatic === entry.isStatic &&
                e.kind === entry.kind
              ),
          );
        }
        effective.push(entry);
      }
      if (!isLeaf) {
        // Moving down to the next (child) level drops the non-inherited ones.
        effective = effective.filter((e) => e.def.inherit !== 'none');
      }
    });
    return effective;
  }
}

function memberName(context: Exclude<DecoratorContext, ClassDecoratorContext>): string {
  return typeof context.name === 'symbol' ? context.name.toString() : context.name;
}

function location(cls: AnyClass, member: string | undefined): string {
  const name = peekFqn(cls) ?? cls.name;
  return member === undefined ? name : `${name}.${member}`;
}

function matches(entry: DecoratorEntry, filter: DecoratorFilter): boolean {
  return (
    (filter.def === undefined || entry.def.isA(filter.def)) &&
    (filter.group === undefined || entry.def.groups.includes(filter.group)) &&
    (filter.member === undefined || entry.member === filter.member) &&
    (filter.kind === undefined || entry.kind === filter.kind)
  );
}

function clears(rule: ClearRule, entry: DecoratorEntry): boolean {
  return (
    rule.all ||
    rule.defs.some((d) => entry.def.isA(d)) ||
    rule.groups.some((g) => entry.def.groups.includes(g))
  );
}

interface GlobalSlot {
  readonly version: string;
  readonly registry: Registry;
}

const REGISTRY_KEY = Symbol.for('leyyo.core.registry');
/** Version of this package; copies of other versions are rejected by the single-copy guard. */
export const CORE_VERSION = '0.1.0';

/**
 * The single registry of the process. A second copy of the same version shares this registry;
 * a different version throws a clear error.
 */
function globalRegistry(): Registry {
  const slot = (globalThis as Record<symbol, GlobalSlot | undefined>)[REGISTRY_KEY];
  if (slot !== undefined) {
    if (slot.version !== CORE_VERSION) {
      throw new DeveloperError(
        'leyyo.core.duplicate-package',
        `@leyyo/core ${CORE_VERSION} is loaded while ${slot.version} is already active; use a single version`,
        { loaded: CORE_VERSION, active: slot.version },
      );
    }
    return slot.registry;
  }
  const registry = new Registry();
  Object.defineProperty(globalThis, REGISTRY_KEY, {
    value: { version: CORE_VERSION, registry } satisfies GlobalSlot,
  });
  return registry;
}

/** The process-wide registry. */
export const registry: Registry = globalRegistry();

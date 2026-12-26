import pkg from '../../package.json' with { type: 'json' };
import { DeveloperError } from '../errors/base.error.ts';
import { developerWhere } from '../errors/developer-where.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { isSetupDone, setupError } from '../lifecycle/setup.ts';
import { isValidFqn, peekFqn } from './fqn.ts';
import { metadataKey } from './metadata-key.ts';
import { resolveForward } from './forward.ts';
import { stereotypes, type StereotypeKind } from './stereotype.ts';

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

/**
 * What a decorator is for; one per definition. `system` is reserved for the core (it changes how
 * the language behaves: FQN, final classes...); packages add their own with `defineCategory`.
 */
export const BUILTIN_CATEGORIES: readonly string[] = Object.freeze([
  'system',
  'marker',
  'di',
  'lifecycle',
  'host',
  'endpoint',
  'field',
  'pipe',
  'validator',
  'middleware',
  'method-interceptor',
  'policy',
  'doc',
  'command',
]);

/**
 * Where a decorator takes part when handlers run: incoming (`http`, `graphql`, `ws`, `grpc`,
 * `mqtt`, `event`, `cron`, `cli`) or outgoing (`http-client`, `event-publisher`) work. Every
 * incoming context with a caller is here, so middleware packages (security, caller) name them
 * without loading the transport; transport packages add their others with `defineContext`
 * (`grpc-client`). `mqtt` is a message of a device or another outside caller: its writes follow
 * the field rules (`fieldGuard.authorizeWrite`), unlike an `event` of the service's own broker.
 * `queue` is a job of `@leyyo/queue`, `delayed` one of `@leyyo/delayed`: apart from `event`, so
 * `PROPAGATION_TRUSTED_KINDS` may trust jobs and not the events of a broker, or the other way.
 */
export const BUILTIN_CONTEXTS: readonly string[] = Object.freeze([
  'http',
  'graphql',
  'ws',
  'grpc',
  'mqtt',
  'event',
  'queue',
  'delayed',
  'cron',
  'cli',
  'http-client',
  'event-publisher',
]);

const FACTORY_DEF: unique symbol = Symbol.for('leyyo.core.decorator.def');

/** A decorator function linked to its definition with `def.factory`; `registry.get` finds it. */
export interface DecoratorFactory<D> {
  readonly [FACTORY_DEF]: D;
}

/** Specification of a new decorator, passed to `Registry.define`. */
export interface DecoratorSpec<O, K extends DecoratorTarget = DecoratorTarget> {
  /** Fully qualified name of the decorator, e.g. `leyyo.core.Component`. */
  readonly fqn: string;
  /**
   * Where it may be used. Written as a list in the spec, it types the decorator: tsc refuses it
   * on another target (TS1238, TS1240, TS1241), as the registry does at run time.
   */
  readonly targets: readonly K[];
  readonly repeat?: DecoratorRepeat;
  readonly inherit?: DecoratorInherit;
  /** What the decorator is for, e.g. `validator`; `marker` by default. See `BUILTIN_CATEGORIES`. */
  readonly category?: string;
  /** Free labels for queries, e.g. `http-client`, `security`. */
  readonly tags?: readonly string[];
  /**
   * The role of the class it is put on, e.g. `service` for `@Injectable`; only for class
   * decorators. Aliases keep it. See `stereotypes`.
   */
  readonly stereotype?: StereotypeKind;
  /**
   * Where it takes part when handlers run (see `BUILTIN_CONTEXTS`); every context when left out.
   * Required for middleware.
   */
  readonly contexts?: readonly string[];
  /** The class (including inherited decorators) must carry one of these, e.g. only in `@Controller` classes. */
  readonly requiresClass?: readonly DecoratorRef[];
  /** Validates the options; throws when they are invalid. */
  readonly validate?: (options: O) => void;
  /**
   * The decorator's own work after it is recorded (e.g. writing a rule to the metadata). Its
   * context is that of the spec's targets (`ClassMethodDecoratorContext` for `['method']`), so a
   * check of `context.kind` is needed only for a decorator of several targets (nvl-1015).
   */
  readonly onDecorate?: (options: O, context: DecoratorContextMap[K]) => void;
  /**
   * Replaces the decorated value (e.g. accessor get/set for lazy injection, a wrapped method).
   * Its result is what the TC39 decorator returns; `undefined` keeps the value as it is.
   * Only the original definition replaces; aliases use the original's replacement.
   */
  readonly replace?: (options: O, value: unknown, context: DecoratorContextMap[K]) => unknown;
}

/** Specification of an alias, passed to `DecoratorDef.alias`. */
export interface AliasSpec<O, K extends DecoratorTarget = DecoratorTarget> {
  readonly fqn: string;
  /** Can only narrow: must be a subset of the original's targets. */
  readonly targets?: readonly K[];
  /** `once` is allowed when the original is `multiple`; the reverse is not. */
  readonly repeat?: DecoratorRepeat;
  /** Added to the original's tags. */
  readonly tags?: readonly string[];
  /** Can only narrow: must be a subset of the original's contexts. */
  readonly contexts?: readonly string[];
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

/**
 * A `ClearProto` / `IgnoreRules` rule.
 * @internal
 */
export interface ClearRule {
  readonly defs: readonly DecoratorRef[];
  readonly tags: readonly string[];
  readonly isAll: boolean;
  /** Only the inherited decorators of this member (`IgnoreRules`); every member when left out. */
  readonly member?: { readonly name: string; readonly isStatic: boolean };
}

type Metadata = Record<PropertyKey, unknown>;
/** What a decorator conflicts with: a definition, a decorator function, or an FQN (optional). */
export type ConflictTarget = DecoratorRef | DecoratorFactory<unknown> | string;

/**
 * A decorator as the queries and rules take it: its definition, or the function made by
 * `def.factory` (`Audited`), resolved to its definition. Anything else is a developer error, never
 * an empty answer.
 */
export type DecoratorLike = DecoratorRef | DecoratorFactory<unknown>;

/**
 * The context of a class whose constructor is protected or private (`class VeloSecurity extends
 * JwtSecurityProvider`): TypeScript's own `ClassDecoratorContext<C>` needs a public constructor,
 * so a decorator typed with `DecoratorContext` alone cannot be put on such a class (TS1238).
 */
export interface RestrictedClassContext {
  readonly kind: 'class';
  readonly name: string | undefined;
  addInitializer(initializer: (this: unknown) => void): void;
  readonly metadata: DecoratorMetadata;
}

/** The decorator context TypeScript passes for each target. */
export interface DecoratorContextMap {
  readonly class: ClassDecoratorContext | RestrictedClassContext;
  readonly method: ClassMethodDecoratorContext;
  readonly getter: ClassGetterDecoratorContext;
  readonly setter: ClassSetterDecoratorContext;
  readonly field: ClassFieldDecoratorContext;
  readonly accessor: ClassAccessorDecoratorContext;
}

/**
 * A decorator made by `def.decorate(...)`, typed by the targets of its definition: tsc refuses it
 * on another target (TS1238 on a class, TS1240 on a field, TS1241 on a method or accessor), as
 * the registry does at run time (nvl-1015). Without a type argument it takes every target, also a
 * class with a protected constructor. Its context is compared both ways (as a method parameter),
 * so a decorator of some targets still fits where any decorator is taken.
 */
export type UniversalDecorator<K extends DecoratorTarget = DecoratorTarget> = {
  bivarianceHack(value: unknown, context: DecoratorContextMap[K]): void;
}['bivarianceHack'];

const ENTRIES = Symbol.for('leyyo.core.registry.entries');
const CLEAR = Symbol.for('leyyo.core.registry.clear');
const CLOSED = Symbol.for('leyyo.core.registry.closed');

/** Decorator reference independent of its option type (for queries, constraints and rules). */
export interface DecoratorRef {
  readonly fqn: string;
  readonly targets: readonly DecoratorTarget[];
  readonly repeat: DecoratorRepeat;
  readonly inherit: DecoratorInherit;
  readonly category: string;
  readonly tags: readonly string[];
  /** The role of the class it is put on, if it gives one. */
  readonly stereotype: StereotypeKind | undefined;
  /** `undefined`: every context. */
  readonly contexts: readonly string[] | undefined;
  readonly requiresClass: readonly DecoratorRef[];
  readonly parent: DecoratorRef | undefined;
  readonly root: DecoratorRef;
  isA(other: DecoratorRef): boolean;
}

/**
 * The members of a definition only leyyo packages use: `def.$leyyo`.
 * @internal
 */
export interface DecoratorDefLeyyo<O> {
  /**
   * Whether the decorator does work of its own when applied (`onDecorate` or `replace`), which
   * needs the TC39 decorator context: such decorators cannot be assigned from outside.
   */
  hasOwnWork(): boolean;
  /** Runs the validators of the chain (from the root to the alias). */
  runValidate(options: O): void;
  /** Runs the `onDecorate` hooks of the chain (from the root to the alias). */
  runOnDecorate(options: O, context: DecoratorContext): void;
  /** Runs the replacement of the original definition, if it has one. */
  runReplace(options: O, value: unknown, context: DecoratorContext): unknown;
}

/**
 * The members of the registry only leyyo packages use: `registry.$leyyo`.
 * @internal
 */
export interface RegistryLeyyo {
  /** Defines a system decorator; only the core does. */
  defineSystem<O = undefined, const K extends DecoratorTarget = DecoratorTarget>(
    spec: Omit<DecoratorSpec<O, K>, 'category'>,
  ): DecoratorDef<O, K>;
  /**
   * Defines a decorator whose definition is a subclass of `DecoratorDef` (e.g. a middleware
   * definition with a callback); the same checks as `define` apply, except the reserved
   * categories: `defineMethodInterceptor` defines its `method-interceptor` decorators through it.
   */
  defineAs<O, D extends DecoratorDef<O>>(
    spec: DecoratorSpec<O>,
    create: (registry: Registry, spec: DecoratorSpec<O>) => D,
  ): D;
  /** Adds a definition (alias included) to the registry. */
  adopt(def: DecoratorRef): void;
  /** Adds conflicting pairs; `def.conflicts(...)` calls it. */
  addConflicts(def: DecoratorRef, others: readonly ConflictTarget[]): void;
  /**
   * From now on a conflict on one target, or a decorator repeated on it, found when a decorator is
   * applied during the setup is held and thrown by the next `check()`, so the start reports it with its other problems
   * instead of an import failing on it alone (nvl-1016). The process-wide registry holds them; a
   * registry of its own (a test's) throws at once. After the setup it throws at once again.
   */
  holdConflicts(): void;
  /** Body of the decorator produced by `def.decorate(...)`. */
  apply<O>(def: DecoratorDef<O>, options: O, value: unknown, context: DecoratorContext): unknown;
  /** Rule of the `ClearProto` decorator. */
  addClearRule(metadata: DecoratorMetadataObject, rule: ClearRule): void;
  /** Mark of the `ClosedForAssign` decorator. */
  markClosed(metadata: DecoratorMetadataObject): void;
  /** Sets who tells the classes a class takes property decorators of (`DerivationReader`). */
  useDerivations(reader: DerivationReader): void;
  /**
   * The state of the entries: raised on every change of an entry, an assignment or a clear rule,
   * so what is read from a class's decorators may be kept while it stays (server-533).
   */
  version(): number;
  /**
   * The classes linked so far, in the order they were linked; a unit compares the list before and
   * after its imports to find the classes they added.
   */
  linked(): readonly AnyClass[];
  /**
   * Calls `listener` with every class a class decorator links after `lock()`, when its module is
   * evaluated: the start never saw it (common-1525). A class linked by its first instance or query (only
   * member decorators) is not given: it may have been defined before the start.
   * @returns A function that removes the listener.
   */
  onLateLink(listener: (cls: AnyClass) => void): () => void;
}

/**
 * A class whose fields another class has without extending it (`Order` of
 * `PickType(Order, ['id'])`), with the decorators of its properties that come along.
 */
export interface Derivation {
  readonly base: AnyClass;
  readonly carries: (entry: DecoratorEntry) => boolean;
}

/** The classes the class itself (not its parents) was made from, given its own entries. */
export type DerivationReader = (
  cls: AnyClass,
  own: readonly DecoratorEntry[],
) => readonly Derivation[];

/** A decorator definition. `def.decorate(options)` produces the actual decorator. */
export class DecoratorDef<
  O = undefined,
  K extends DecoratorTarget = DecoratorTarget,
> implements DecoratorRef {
  readonly fqn: string;
  readonly targets: readonly K[];
  readonly repeat: DecoratorRepeat;
  readonly inherit: DecoratorInherit;
  readonly category: string;
  readonly tags: readonly string[];
  readonly stereotype: StereotypeKind | undefined;
  readonly contexts: readonly string[] | undefined;
  readonly requiresClass: readonly DecoratorRef[];
  readonly parent: DecoratorDef<O> | undefined;
  private readonly _registry: Registry;
  private readonly _validate: ((options: O) => void) | undefined;
  private readonly _onDecorate: ((options: O, context: DecoratorContext) => void) | undefined;
  private readonly _replace:
    ((options: O, value: unknown, context: DecoratorContext) => unknown) | undefined;
  private readonly _defaults: Partial<O>;
  // Built in the constructor: the definition is frozen, so it cannot be set later.
  private readonly _view: DecoratorDefLeyyo<O>;

  /**
   * Definitions are created with `Registry.define` or `def.alias`.
   * @internal
   */
  constructor(
    registry: Registry,
    spec: DecoratorSpec<O, K>,
    parent?: DecoratorDef<O>,
    defaults: Partial<O> = {},
  ) {
    this._registry = registry;
    this.fqn = spec.fqn;
    this.targets = Object.freeze([...spec.targets]);
    this.repeat = spec.repeat ?? 'once';
    this.inherit = spec.inherit ?? 'override';
    this.category = parent?.category ?? spec.category ?? 'marker';
    this.tags = Object.freeze([...new Set([...(parent?.tags ?? []), ...(spec.tags ?? [])])]);
    this.stereotype = parent?.stereotype ?? spec.stereotype;
    const contexts = spec.contexts ?? parent?.contexts;
    this.contexts = contexts === undefined ? undefined : Object.freeze([...contexts]);
    this.requiresClass = Object.freeze([
      ...(parent?.requiresClass ?? []),
      ...(spec.requiresClass ?? []),
    ]);
    this.parent = parent;
    this._validate = spec.validate;
    // The registry checks the target before it runs them, so the context is one of K's.
    this._onDecorate = spec.onDecorate as
      ((options: O, context: DecoratorContext) => void) | undefined;
    this._replace = spec.replace as
      ((options: O, value: unknown, context: DecoratorContext) => unknown) | undefined;
    this._defaults = parent === undefined ? { ...defaults } : { ...parent._defaults, ...defaults };
    this._view = {
      hasOwnWork: () => this._hasOwnWork,
      runValidate: (options) => {
        this._runValidate(options);
      },
      runOnDecorate: (options, context) => {
        this._runOnDecorate(options, context);
      },
      runReplace: (options, value, context) => this._runReplace(options, value, context),
    };
    // A subclass (e.g. a middleware definition) adds its own fields and freezes itself.
    if (new.target === DecoratorDef) {
      Object.freeze(this);
    }
  }

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): DecoratorDefLeyyo<O> {
    return this._view;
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
   * Whether the decorator does work of its own when applied (`onDecorate` or `replace`), which
   * needs the TC39 decorator context: such decorators cannot be assigned from outside.
   * @internal
   */
  private get _hasOwnWork(): boolean {
    return (
      this._onDecorate !== undefined ||
      this._replace !== undefined ||
      this.parent?._hasOwnWork === true
    );
  }

  /**
   * Links a decorator function to this definition and returns it, so that `registry.get(fn)`
   * finds the definition, e.g.
   * `export const Trim = trimDef.factory(() => trimDef.decorate())`.
   */
  factory<F extends (...args: never[]) => unknown>(fn: F): F & DecoratorFactory<this> {
    Object.defineProperty(fn, FACTORY_DEF, { value: this });
    return fn as F & DecoratorFactory<this>;
  }

  /**
   * Alias: extends a definition under a new name without changing it. An alias behaves like a
   * subtype: queries on the original also find usages of the alias. Constraints can only narrow.
   */
  alias<const A extends K = K>(spec: AliasSpec<O, A>): DecoratorDef<O, A> {
    if (this.category === 'system') {
      throw new DeveloperError(
        'leyyo.core.decorator.system-alias',
        `"${this.fqn}" is a system decorator and cannot be aliased`,
        {
          alias: spec.fqn,
          decorator: this.fqn,
          hint: 'System decorators change how the language behaves (FQN, final classes); only the core defines them.',
          fix: `Use @${this.fqn} as it is, or define a decorator of your own with registry.define({ fqn: '${spec.fqn}', ... }).`,
        },
      );
    }
    const narrowedContexts =
      spec.contexts === undefined || this.contexts === undefined
        ? []
        : spec.contexts.filter((c) => !(this.contexts ?? []).includes(c));
    if (narrowedContexts.length > 0) {
      throw new DeveloperError(
        'leyyo.core.decorator.alias-widens',
        `Alias "${spec.fqn}" cannot add contexts not allowed by "${this.fqn}": ${narrowedContexts.join(', ')}`,
        {
          alias: spec.fqn,
          decorator: this.fqn,
          contexts: narrowedContexts,
          hint: 'An alias is found wherever its original is, so it may only narrow the original, never widen it.',
          fix: `Leave out ${narrowedContexts.join(', ')} from the contexts of ${spec.fqn}, or define a new decorator with registry.define for them.`,
        },
      );
    }
    const targets: readonly DecoratorTarget[] = spec.targets ?? this.targets;
    const widened = targets.filter(
      (t) => !(this.targets as readonly DecoratorTarget[]).includes(t),
    );
    if (widened.length > 0) {
      throw new DeveloperError(
        'leyyo.core.decorator.alias-widens',
        `Alias "${spec.fqn}" cannot add targets not allowed by "${this.fqn}": ${widened.join(', ')}`,
        {
          alias: spec.fqn,
          decorator: this.fqn,
          targets: widened,
          hint: 'An alias is found wherever its original is, so it may only narrow the original, never widen it.',
          fix: `Use only targets of ${this.fqn} (${this.targets.join(', ')}) in the alias ${spec.fqn}, or define a new decorator with registry.define.`,
        },
      );
    }
    if (spec.repeat === 'multiple' && this.repeat === 'once') {
      throw new DeveloperError(
        'leyyo.core.decorator.alias-widens',
        `Alias "${spec.fqn}" cannot allow repeating "${this.fqn}"`,
        {
          alias: spec.fqn,
          decorator: this.fqn,
          hint: 'An alias is found wherever its original is, so it may only narrow the original, never widen it.',
          fix: `Leave repeat out of the alias ${spec.fqn} (or set it to 'once'), since ${this.fqn} is used once per target.`,
        },
      );
    }
    const def = new DecoratorDef<O, A>(
      this._registry,
      {
        fqn: spec.fqn,
        // Checked above: a subset of the original's.
        targets: targets as readonly A[],
        repeat: spec.repeat ?? this.repeat,
        inherit: this.inherit,
        ...(spec.tags === undefined ? {} : { tags: spec.tags }),
        ...(spec.contexts === undefined ? {} : { contexts: spec.contexts }),
        ...(spec.requiresClass === undefined ? {} : { requiresClass: spec.requiresClass }),
      },
      this,
      spec.defaults,
    );
    this._registry.$leyyo.adopt(def);
    return def;
  }

  /** Merges the options with the defaults and runs every validator in the chain. */
  resolveOptions(options: O | undefined): O {
    const hasDefaults = Object.keys(this._defaults).length > 0;
    // Options that are not plain objects (a class, a token...) are kept as they are.
    const isPlain =
      options !== null &&
      typeof options === 'object' &&
      [Object.prototype, null].includes(Object.getPrototypeOf(options) as object | null);
    const merged = (
      hasDefaults && isPlain
        ? { ...this._defaults, ...options }
        : (options ?? (hasDefaults ? { ...this._defaults } : options))
    ) as O;
    this._runValidate(merged);
    return merged;
  }

  /**
   * Runs the validators of the chain (from the root to the alias).
   * @internal
   */
  private _runValidate(options: O): void {
    if (this.parent !== undefined) {
      this.parent._runValidate(options);
    }
    this._validate?.(options);
  }

  /**
   * Runs the `onDecorate` hooks of the chain (from the root to the alias).
   * @internal
   */
  private _runOnDecorate(options: O, context: DecoratorContext): void {
    if (this.parent !== undefined) {
      this.parent._runOnDecorate(options, context);
    }
    this._onDecorate?.(options, context);
  }

  /**
   * Runs the replacement of the original definition, if it has one.
   * @internal
   */
  private _runReplace(options: O, value: unknown, context: DecoratorContext): unknown {
    return this.parent === undefined
      ? this._replace?.(options, value, context)
      : this.parent._runReplace(options, value, context);
  }

  /**
   * Declares decorators that cannot be on the same target (a class, or the same member) as this
   * one, e.g. `registry.get(Key).conflicts(CanView, 'leyyo.entity.Hidden')`. A definition or a
   * decorator function must exist; an FQN is optional: the conflict holds once a decorator with
   * that FQN is defined, and holds nothing until then. The table is symmetric and covers aliases.
   * @throws {DeveloperError} `leyyo.core.fqn.invalid`, `leyyo.core.decorator.self-conflict`,
   * `leyyo.core.decorator.conflict` when a known class already breaks the new rule.
   */
  conflicts(...others: readonly ConflictTarget[]): this {
    this._registry.$leyyo.addConflicts(this, others);
    return this;
  }

  /**
   * Produces the actual decorator. When the definition has a `replace` hook, the decorator returns
   * its result; typed wrappers (e.g. an accessor decorator) cast it to their own signature.
   */
  decorate(...args: undefined extends O ? [options?: O] : [options: O]): UniversalDecorator<K> {
    const options = this.resolveOptions(args[0]);
    // A restricted class context is a class context at run time.
    return (value: unknown, context: DecoratorContext | RestrictedClassContext) =>
      this._registry.$leyyo.apply(this, options, value, context as DecoratorContext);
  }
}

/** Filter for registry queries; every given field must match. */
export interface DecoratorFilter {
  /** The decorator (its aliases included): a definition or its factory (`Audited`). */
  readonly def?: DecoratorLike;
  readonly category?: string;
  /** Matches when the definition carries any of these tags. */
  readonly tags?: readonly string[];
  /** Matches definitions that take part in this context (those without contexts take part in all). */
  readonly context?: string;
  readonly member?: string;
  readonly kind?: DecoratorTarget;
}

/** Filter of `Registry.definitions`. */
export type DefinitionFilter = Pick<DecoratorFilter, 'category' | 'tags' | 'context'>;

/**
 * Central decorator registry: every decorator, whichever package it comes from, lives here
 * under the same rules.
 */
export class Registry {
  private readonly _definitions = new Map<string, DecoratorRef>();
  private readonly _classes = new Set<AnyClass>();
  private readonly _assigned = new Map<AnyClass, DecoratorEntry[]>();
  /**
   * Member decorators that need a class decorator (`requiresClass`), applied to a class not yet
   * linked: `check()` finds those whose class never got one, which nothing would ever query
   * (common-1779).
   */
  private readonly _unlinked: UnlinkedMember[] = [];
  /**
   * The errors `_checkUnlinked` threw, by the metadata of the class and the member: a class linked
   * later (the container meets it) fails with the same error, so a start names the problem once.
   */
  private readonly _unlinkedErrors = new WeakMap<object, Map<string, DeveloperError>>();
  /**
   * The effective entries of a class, read on every request (the output check, the extra mode):
   * kept until any decorator, assignment or clear rule changes the registry (server-532).
   */
  private readonly _effectiveCache = new WeakMap<
    AnyClass,
    {
      readonly version: number;
      readonly entries: readonly DecoratorEntry[];
      byMember?: ReadonlyMap<string, readonly DecoratorEntry[]>;
    }
  >();
  /** The entries of `_effective` with those of the classes a class was made from. */
  private readonly _derivedCache: typeof this._effectiveCache = new WeakMap();
  private _derivations: DerivationReader = () => [];
  /** The classes `_withDerived` is reading, and whether one of them came again on the way. */
  private readonly _deriving = new Set<AnyClass>();
  private _isCircular = false;
  /** Raised on every change of an entry, an assignment or a clear rule. */
  private _version = 0;
  /** The state of the registry each class last passed its constraints in (`_checkConstraints`). */
  private readonly _checked = new WeakMap<AnyClass, string>();
  /**
   * The linked classes by every decorator they carry (with the definitions it is an alias of), for
   * `classesBy`: built in one pass over the classes and kept while neither the entries nor the
   * linked classes change. The start asks for many decorators (security areas, servers, config),
   * and each ask read every linked class before (server-534).
   */
  private _byDef:
    | {
        readonly version: number;
        readonly classSet: Set<AnyClass>;
        readonly size: number;
        readonly index: Map<DecoratorRef, AnyClass[]>;
      }
    | undefined;
  private readonly _listeners = new Map<DecoratorRef, Listener[]>();
  private readonly _events: ApplyEvent[] = [];
  private readonly _categories = new Set(BUILTIN_CATEGORIES);
  private readonly _contexts = new Set(BUILTIN_CONTEXTS);
  /** Pairs of decorators that cannot share a target; the second side may be an FQN not defined yet. */
  private readonly _conflicts: (readonly [DecoratorRef, DecoratorRef | string])[] = [];
  /** Whether a conflict found when a decorator is applied during the setup waits for `check`. */
  private _isHoldingConflicts = false;
  /** The conflicts found when decorators were applied, for the next `check` (nvl-1016). */
  private readonly _heldConflicts: DeveloperError[] = [];
  /** The held conflict of a class's own metadata, so its link replaces it instead of adding one. */
  private readonly _heldOf = new WeakMap<object, DeveloperError>();
  /** The held repeats of a class's own metadata, renamed after the class when it is linked. */
  private readonly _heldRepeats = new WeakMap<
    object,
    { entry: DecoratorEntry; error: DeveloperError }[]
  >();
  /**
   * The definitions named on either side of a conflict (a name once it is defined), kept while
   * neither the conflicts nor the definitions change: most decorators are in no conflict, and the
   * checks skip them at once (server-533). Both lists only grow, so their sizes date the set.
   */
  private _conflictRefsCache:
    { readonly stamp: string; readonly refs: ReadonlySet<DecoratorRef> } | undefined;
  private _isLocked = false;
  /** The metadata of the classes whose instance members already link them (`_linkOnInit`). */
  private readonly _instanceInitLinked = new WeakSet<object>();
  /** The metadata of the classes whose static members already link them (`_linkOnInit`). */
  private readonly _staticInitLinked = new WeakSet<object>();
  /** The listeners of `$leyyo.onLateLink`. */
  private readonly _lateLinkListeners = new Set<(cls: AnyClass) => void>();
  private _view: RegistryLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): RegistryLeyyo {
    this._view ??= {
      defineSystem: (spec) => this._defineSystem(spec),
      defineAs: (spec, create) => this._defineAs(spec, create),
      linked: () => [...this._classes],
      onLateLink: (listener) => {
        this._lateLinkListeners.add(listener);
        return () => {
          this._lateLinkListeners.delete(listener);
        };
      },
      adopt: (def) => {
        this._adopt(def);
      },
      addConflicts: (def, others) => {
        this._addConflicts(def, others);
      },
      holdConflicts: () => {
        this._isHoldingConflicts = true;
      },
      apply: (def, options, value, context) => this._apply(def, options, value, context),
      addClearRule: (metadata, rule) => {
        this._addClearRule(metadata, rule);
      },
      markClosed: (metadata) => {
        this._markClosed(metadata);
      },
      useDerivations: (reader) => {
        this._derivations = reader;
      },
      version: () => this._version,
    };
    return this._view;
  }

  /**
   * Defines a new decorator.
   * @throws {DeveloperError} `leyyo.core.decorator.unknown-category`,
   * `leyyo.core.decorator.reserved-category` (`system` is for the core),
   * `leyyo.core.method-interceptor.invalid` (category `method-interceptor` is for
   * `defineMethodInterceptor`),
   * `leyyo.core.decorator.unknown-context`, `leyyo.core.decorator.no-context` (middleware).
   */
  define<O = undefined, const K extends DecoratorTarget = DecoratorTarget>(
    spec: DecoratorSpec<O, K>,
  ): DecoratorDef<O, K> {
    if (spec.category === 'system') {
      throw new DeveloperError(
        'leyyo.core.decorator.reserved-category',
        `Category "system" is reserved for the core: ${spec.fqn}`,
        {
          decorator: spec.fqn,
          hint: 'System decorators change how the language behaves (FQN, final classes); only the core defines them.',
          fix: `Give ${spec.fqn} another category: a built-in one (marker, di, field, validator, ...) or your own added with registry.defineCategory(name).`,
        },
      );
    }
    if (spec.category === 'method-interceptor') {
      throw new DeveloperError(
        'leyyo.core.method-interceptor.invalid',
        `@${spec.fqn} is a method interceptor but was not defined with defineMethodInterceptor`,
        {
          decorator: spec.fqn,
          hint: 'A wrapped method runs only definitions that know their around function; one defined here would replace methods unchecked.',
          fix: `Define @${spec.fqn} with defineMethodInterceptor({ fqn: '${spec.fqn}', around: (call, next) => next() }) instead of registry.define(...) with category 'method-interceptor'.`,
        },
      );
    }
    return this._define(spec as unknown as DecoratorSpec<O>) as unknown as DecoratorDef<O, K>;
  }

  /**
   * Defines a system decorator; only the core does.
   * @internal
   */
  private _defineSystem<O = undefined, const K extends DecoratorTarget = DecoratorTarget>(
    spec: Omit<DecoratorSpec<O, K>, 'category'>,
  ): DecoratorDef<O, K> {
    return this._define<O>({
      ...spec,
      category: 'system',
    } as unknown as DecoratorSpec<O>) as unknown as DecoratorDef<O, K>;
  }

  /** Adds a category, e.g. `entity` of an ORM wrapper. */
  defineCategory(name: string): void {
    this._categories.add(name);
  }

  /** Adds a context, e.g. `grpc-client` of a transport package. */
  defineContext(name: string): void {
    this._contexts.add(name);
  }

  /** Whether `name` is a context: built in (`BUILTIN_CONTEXTS`) or added with `defineContext`. */
  isContext(name: string): boolean {
    return this._contexts.has(name);
  }

  /**
   * The definition of a decorator function (linked with `def.factory`) or of an FQN.
   * @throws {DeveloperError} `leyyo.core.decorator.unknown` when there is none.
   */
  get<D>(target: DecoratorFactory<D>): D;
  get(target: string): DecoratorRef;
  get(target: DecoratorFactory<unknown> | string): unknown {
    const def = this.find(target as string);
    if (def === undefined) {
      const name =
        typeof target === 'string' ? target : String((target as { name?: unknown }).name);
      throw new DeveloperError('leyyo.core.decorator.unknown', `Unknown decorator ${name}`, {
        decorator: name,
        hint: 'A decorator is known once its module defined it; a function is found only when linked with def.factory.',
        fix: `Import the module that defines ${name} before asking for it, check the FQN for a typo, or use registry.find(...) when it may be missing. A decorator function needs def.factory(fn).`,
      });
    }
    return def;
  }

  /** Like `get`, but returns `undefined` when there is no definition. */
  find<D>(target: DecoratorFactory<D>): D | undefined;
  find(target: string): DecoratorRef | undefined;
  find(target: DecoratorFactory<unknown> | string): unknown {
    if (typeof target === 'string') {
      return this._definitions.get(target);
    }
    return Object.hasOwn(target, FACTORY_DEF) ? target[FACTORY_DEF] : undefined;
  }

  /** Every definition (aliases included) matching the filter, in definition order. */
  definitions(filter: DefinitionFilter = {}): readonly DecoratorRef[] {
    return [...this._definitions.values()].filter((def) => matchesDef(def, filter));
  }

  /**
   * Defines a decorator whose definition is a subclass of `DecoratorDef` (e.g. a middleware
   * definition with a callback); the same checks as `define` apply.
   * @internal
   */
  private _defineAs<O, D extends DecoratorDef<O>>(
    spec: DecoratorSpec<O>,
    create: (registry: Registry, spec: DecoratorSpec<O>) => D,
  ): D {
    return this._define(spec, create);
  }

  private _define<O, D extends DecoratorDef<O> = DecoratorDef<O>>(
    spec: DecoratorSpec<O>,
    create: (registry: Registry, spec: DecoratorSpec<O>) => D = (registry, s) =>
      new DecoratorDef<O>(registry, s) as D,
  ): D {
    const category = spec.category ?? 'marker';
    if (!this._categories.has(category)) {
      throw new DeveloperError(
        'leyyo.core.decorator.unknown-category',
        `Unknown category "${category}" of ${spec.fqn}; add it with defineCategory first`,
        {
          decorator: spec.fqn,
          category,
          hint: 'Categories group decorators for queries, so a decorator may only use one that is defined.',
          fix: `Add the category before defining ${spec.fqn}:\nregistry.defineCategory('${category}');\nor use a built-in one (${BUILTIN_CATEGORIES.filter((c) => c !== 'system').join(', ')}).`,
        },
      );
    }
    const unknown = (spec.contexts ?? []).filter((c) => !this._contexts.has(c));
    if (unknown.length > 0) {
      throw new DeveloperError(
        'leyyo.core.decorator.unknown-context',
        `Unknown context(s) of ${spec.fqn}: ${unknown.join(', ')}`,
        {
          decorator: spec.fqn,
          contexts: unknown,
          hint: 'Contexts say where a decorator takes part when handlers run; only defined ones exist.',
          fix: `Use built-in contexts (${BUILTIN_CONTEXTS.join(', ')}), or import the transport package that adds ${unknown.join(', ')} (registry.defineContext(name)) before defining ${spec.fqn}.`,
        },
      );
    }
    if (spec.stereotype !== undefined) {
      stereotypes.$leyyo.assertKnown(spec.stereotype);
      if (!spec.targets.includes('class')) {
        throw new DeveloperError(
          'leyyo.core.decorator.stereotype-not-class',
          `${spec.fqn} gives the stereotype "${spec.stereotype}" but is not a class decorator`,
          {
            decorator: spec.fqn,
            stereotype: spec.stereotype,
            hint: 'A stereotype is the role of a class, so only a class decorator can give one.',
            fix: `Add 'class' to the targets of ${spec.fqn}, or leave its stereotype out.`,
          },
        );
      }
    }
    if (category === 'middleware' && (spec.contexts === undefined || spec.contexts.length === 0)) {
      throw new DeveloperError(
        'leyyo.core.decorator.no-context',
        `Middleware ${spec.fqn} must list the contexts it takes part in`,
        {
          decorator: spec.fqn,
          hint: 'Middleware runs only in the contexts it lists; without them no handler would know whether to run it.',
          fix: `List the contexts of ${spec.fqn}, e.g. contexts: ['http'] (built-in: ${BUILTIN_CONTEXTS.join(', ')}).`,
        },
      );
    }
    const def = create(this, spec);
    this._adopt(def);
    return def;
  }

  /**
   * Adds a definition (alias included) to the registry.
   * @internal
   */
  private _adopt(def: DecoratorRef): void {
    if (!isValidFqn(def.fqn)) {
      throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid decorator FQN "${def.fqn}"`, {
        fqn: def.fqn,
        hint: 'An FQN is dot-separated identifier segments (letters, digits, _, $, -), so it can name the decorator everywhere the same way.',
        fix: "Name the decorator with dotted segments: registry.define({ fqn: 'velo.sales.Audited', ... }).",
      });
    }
    if (def.targets.length === 0) {
      throw new DeveloperError(
        'leyyo.core.decorator.no-target',
        `Decorator "${def.fqn}" has no target`,
        {
          decorator: def.fqn,
          hint: 'A decorator with no target could not be used anywhere.',
          fix: `List where ${def.fqn} can be used, e.g. targets: ['class'] or ['method', 'field'] (the TC39 context kinds).`,
        },
      );
    }
    if (this._definitions.has(def.fqn)) {
      throw new DeveloperError(
        'leyyo.core.decorator.duplicate-definition',
        `Decorator "${def.fqn}" is already defined`,
        {
          decorator: def.fqn,
          hint: 'An FQN names one decorator; a second definition is a name clash or a module loaded twice.',
          fix: `Give one of the two definitions another FQN, or define ${def.fqn} once in a module the others import (check for two copies of its package with npm ls).`,
        },
      );
    }
    this._definitions.set(def.fqn, def);
    stereotypes.$leyyo.mark(def, 'decorator');
  }

  /** Returns the definition with the FQN, if any. */
  findDefinition(fqn: string): DecoratorRef | undefined {
    return this._definitions.get(fqn);
  }

  /** Whether `lock()` has been called. */
  get isLocked(): boolean {
    return this._isLocked;
  }

  /** Called at the end of startup: external assignment closes; constraints of known classes are checked. */
  lock(): void {
    this.check();
    this._isLocked = true;
  }

  /**
   * Opens the registry again after `lock()`, so the next test starts the application again; what
   * the modules defined stays. Only for tests.
   */
  $testUnlock(): void {
    this._isLocked = false;
  }

  /**
   * Checks the constraints (`requiresClass`, conflicts) of every known class. The lifecycle calls
   * it at the lock and again before `running`, for the classes loaded in between. A class with
   * only member decorators is known from its first instance (or first query) on, and checked then.
   * A conflict held when its decorator was applied (`$leyyo.holdConflicts`) is thrown first, once:
   * its class may be one no check ever reaches (only member decorators).
   * @throws {DeveloperError} `leyyo.core.decorator.requires-class`, `leyyo.core.decorator.conflict`.
   * @throws {MultipleError} of the held conflicts, when there are several.
   */
  check(): void {
    const held = this._heldConflicts.splice(0);
    const [first] = held;
    if (first !== undefined && held.length === 1) {
      throw first;
    }
    if (held.length > 1) {
      throw MultipleError.of(held, 'Decorators that cannot be used together', {
        count: held.length,
      });
    }
    for (const cls of this._classes) {
      this._checkConstraints(cls);
    }
    this._checkUnlinked();
  }

  /**
   * Fails for a member decorator that needs a class decorator on a class that has none, inherited
   * neither: no class decorator links such a class, so only a query would check it, and nothing
   * queries it (an `@OnBootstrap()` of a class nothing injects would never run, silently).
   */
  private _checkUnlinked(): void {
    if (this._unlinked.length === 0) {
      return;
    }
    const owners = new Map<object, AnyClass>();
    for (const cls of this._classes) {
      const own = this._ownMetadata(cls);
      if (own !== undefined) {
        owners.set(own, cls);
      }
    }
    // Each is checked once: a start that fails here ends; the next process decorates anew. Emptied
    // in place: a registry made with `Object.create` from this one shares the list.
    const pending = this._unlinked.splice(0);
    for (const member of pending) {
      // Its own class is linked: `_checkConstraints` checked it with the others.
      if (owners.has(member.metadata)) {
        continue;
      }
      // A subclass's metadata inherits from its parent's: the nearest linked ancestor decides.
      let ancestor: AnyClass | undefined;
      for (
        let md = Object.getPrototypeOf(member.metadata) as object | null;
        md !== null && ancestor === undefined;
        md = Object.getPrototypeOf(md) as object | null
      ) {
        ancestor = owners.get(md);
      }
      const required = member.entry.def.requiresClass;
      if (
        ancestor !== undefined &&
        this._effective(ancestor).some(
          (e) => e.kind === 'class' && required.some((r) => e.def.isA(r)),
        )
      ) {
        continue;
      }
      const fqn = member.entry.def.fqn;
      const names = required.map((r) => `@${r.fqn}`).join(' or ');
      // The stack names the class under tsc (a static block) and the line of the source.
      const stack = member.site.stack;
      const cls = developerWhere.classOf(stack);
      const line = developerWhere.find(stack);
      const name = member.entry.member ?? '?';
      const where = `${cls === undefined ? name : `${cls}.${name}`}${line === undefined ? '' : ` (${line})`}`;
      const error = setupError(
        'leyyo.core.decorator.requires-class',
        `@${fqn} can be used only in classes marked with ${names}: ${where} is in a class with no class decorator`,
        {
          decorator: fqn,
          target: where,
          requires: required.map((r) => r.fqn),
          hint: `@${fqn} works only inside a class that one of these decorators sets up (requiresClass); without one the class is never linked, so its @${fqn} would never take effect.`,
          fix: `Mark the class of ${where} with ${names}, or move the member to such a class.`,
        },
      );
      const errors = this._unlinkedErrors.get(member.metadata) ?? new Map<string, DeveloperError>();
      errors.set(`${fqn} ${name}`, error);
      this._unlinkedErrors.set(member.metadata, errors);
      throw error;
    }
  }

  /**
   * Adds conflicting pairs; `def.conflicts(...)` calls it.
   * @internal
   */
  private _addConflicts(def: DecoratorRef, others: readonly ConflictTarget[]): void {
    const added: (readonly [DecoratorRef, DecoratorRef | string])[] = [];
    for (const other of others) {
      const side = typeof other === 'string' ? other : this._refOf(other);
      if (typeof side === 'string') {
        if (!isValidFqn(side)) {
          throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid decorator FQN "${side}"`, {
            fqn: side,
            decorator: def.fqn,
            hint: 'An FQN is dot-separated identifier segments (letters, digits, _, $, -), so it can name the decorator everywhere the same way.',
            fix: `Pass the decorator function or a dotted FQN to conflicts of ${def.fqn}: .conflicts(Hidden) or .conflicts('velo.Hidden').`,
          });
        }
      } else if (def.isA(side) || side.isA(def)) {
        throw new DeveloperError(
          'leyyo.core.decorator.self-conflict',
          `@${def.fqn} cannot conflict with @${side.fqn}: one is an alias of the other`,
          {
            decorator: def.fqn,
            other: side.fqn,
            hint: 'An alias is its original wherever it is used, so a decorator cannot conflict with its own alias.',
            fix: `Remove ${side.fqn} from the conflicts of ${def.fqn}.`,
          },
        );
      }
      const fqn = typeof side === 'string' ? side : side.fqn;
      const isKnown = this._conflicts.some(
        ([a, b]) =>
          (a === def && (typeof b === 'string' ? b : b.fqn) === fqn) ||
          (typeof side !== 'string' && a === side && b === def),
      );
      if (!isKnown) {
        this._conflicts.push([def, side]);
        added.push([def, side]);
      }
    }
    // Classes known so far must keep the new rules too.
    for (const cls of this._classes) {
      this._checkConflicts(cls, added);
    }
  }

  /** FQNs of the decorators that conflict with the definition (or one it is an alias of). */
  conflictsOf(def: DecoratorRef | DecoratorFactory<unknown>): readonly string[] {
    const ref = this._refOf(def);
    const names = new Set<string>();
    for (const [a, b] of this._conflicts) {
      const other = typeof b === 'string' ? this._definitions.get(b) : b;
      if (ref.isA(a)) {
        names.add(typeof b === 'string' ? b : b.fqn);
      } else if (other !== undefined && ref.isA(other)) {
        names.add(a.fqn);
      }
    }
    return [...names];
  }

  /** FQNs named in conflicts that no decorator has yet; a typo shows up here. */
  unresolvedConflicts(): readonly string[] {
    return [
      ...new Set(
        this._conflicts
          .map(([, b]) => b)
          .filter((b): b is string => typeof b === 'string' && !this._definitions.has(b)),
      ),
    ];
  }

  /**
   * Body of the decorator produced by `def.decorate(...)`.
   * @internal
   */
  private _apply<O>(
    def: DecoratorDef<O>,
    options: O,
    value: unknown,
    context: DecoratorContext,
  ): unknown {
    metadataKey.check(def.fqn, context.metadata);
    const member = context.kind === 'class' ? undefined : memberName(context);
    const where = member ?? (typeof value === 'function' ? value.name : '?');
    if (!def.targets.includes(context.kind)) {
      throw new DeveloperError(
        'leyyo.core.decorator.invalid-target',
        `@${def.fqn} cannot be used on a ${context.kind} (${where}); allowed: ${def.targets.join(', ')}`,
        {
          decorator: def.fqn,
          kind: context.kind,
          member: where,
          allowed: def.targets,
          hint: 'A decorator is defined for some kinds of targets only; elsewhere its work would not fit.',
          fix: `Move @${def.fqn} to a ${def.targets.join(' or ')}, or use a decorator meant for a ${context.kind}.`,
        },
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
    // A held repeat keeps the first decorator only; the start reports the second (nvl-1021).
    const isHeld = this._checkRepeat(own, entry as DecoratorEntry, where, md);
    if (!isHeld) {
      this._checkOwnConflict(own, entry as DecoratorEntry, where, md);
      own.push(entry as DecoratorEntry);
      this._version++;
      def.$leyyo.runOnDecorate(options, context);
      if (context.kind !== 'class' && def.requiresClass.length > 0) {
        this._unlinked.push({ metadata: md, entry: entry as DecoratorEntry, site: stackHolder() });
      }
    }
    if (context.kind !== 'class') {
      this._linkOnInit(md, context);
    }

    if (context.kind === 'class') {
      if (def.stereotype !== undefined) {
        stereotypes.$leyyo.mark(value as AnyClass, def.stereotype);
      }
      const link = (cls: AnyClass): void => {
        const isLate = this._isLocked && !this._classes.has(resolveForward(cls));
        this.link(cls);
        if (isLate) {
          for (const listener of [...this._lateLinkListeners]) {
            listener(resolveForward(cls));
          }
        }
      };
      context.addInitializer(function (this: unknown) {
        link(this as AnyClass);
      });
      this._emit({ entry: entry as DecoratorEntry, owner: value as AnyClass });
    } else {
      this._emit({ entry: entry as DecoratorEntry, owner: undefined });
    }
    return def.$leyyo.runReplace(options, value, context);
  }

  /**
   * Links the class that declares a member decorator when the member's initializer first runs
   * (common-1728): a class whose only decorators are on members (a DTO of `@Field`s, a plain class
   * with a `@Deprecated()` method) has no class decorator to link it at its definition. One
   * initializer per class and kind: an instance member's runs in every constructor, so after the
   * first it only reads a flag; a static member's runs once, when the class is defined (skipped
   * when the class has a class decorator of its own, which links it, so a late class still warns).
   * A class whose member needs a class decorator it lacks (`requiresClass`) is left unlinked: the
   * start fails for it with the line of the member (common-1779), never a constructor.
   */
  private _linkOnInit(md: DecoratorMetadataObject, context: DecoratorContext): void {
    if (context.kind === 'class') {
      return;
    }
    const seen = context.static ? this._staticInitLinked : this._instanceInitLinked;
    if (seen.has(md)) {
      return;
    }
    seen.add(md);
    const isStatic = context.static;
    let isDone = false;
    const linkOwner = (self: unknown): void => {
      const owner = this._declaringClass(self, md);
      if (
        owner !== undefined &&
        !(isStatic && this._ownEntries(owner).some((e) => e.kind === 'class')) &&
        !this._hasUnmetRequirement(owner)
      ) {
        this.link(owner);
      }
      isDone = true;
    };
    context.addInitializer(function (this: unknown) {
      if (!isDone) {
        linkOwner(this);
      }
    });
  }

  /** The class whose own metadata is `md`: the instance's class or one of its parents (or `self`). */
  private _declaringClass(self: unknown, md: DecoratorMetadataObject): AnyClass | undefined {
    for (
      let c: unknown =
        typeof self === 'function'
          ? self
          : (Object.getPrototypeOf(self) as { constructor?: unknown } | null)?.constructor;
      typeof c === 'function' && c !== Function.prototype;
      c = Object.getPrototypeOf(c)
    ) {
      if (this._ownMetadata(c as AnyClass) === md) {
        return c as AnyClass;
      }
    }
    return undefined;
  }

  /** Whether a member of the class needs a class decorator (`requiresClass`) the class lacks. */
  private _hasUnmetRequirement(cls: AnyClass): boolean {
    const effective = this._effective(cls);
    return effective.some(
      (entry) =>
        entry.def.requiresClass.length > 0 &&
        !effective.some(
          (e) => e.kind === 'class' && entry.def.requiresClass.some((r) => e.def.isA(r)),
        ),
    );
  }

  /**
   * Links a class to the registry (done automatically by class decorators). A class that carries
   * only member decorators is linked when its first instance is made (a static member's: when it
   * is defined) or when it is first queried; one never made nor queried stays unknown to
   * `classesBy`. Constraints are checked while linking.
   */
  link(cls: AnyClass): void {
    const target = resolveForward(cls);
    if (this._classes.has(target)) {
      return;
    }
    this._classes.add(target);
    if (!this._isHoldingConflicts || isSetupDone()) {
      this._checkConstraints(target);
      return;
    }
    this._renameHeldRepeats(target);
    try {
      this._checkConstraints(target);
    } catch (e) {
      // A class decorator links its class at the import: its conflict waits for the start too
      // (nvl-1016); every other problem is thrown as it is.
      if (!(e instanceof DeveloperError) || e.code !== 'leyyo.core.decorator.conflict') {
        throw e;
      }
      // One problem, one error: the class's names the class, so it replaces the one its member
      // decorator held.
      const own = this._ownMetadata(target);
      const earlier = own === undefined ? undefined : this._heldOf.get(own);
      const at = earlier === undefined ? -1 : this._heldConflicts.indexOf(earlier);
      if (at >= 0) {
        this._heldConflicts[at] = e;
      } else {
        this._heldConflicts.push(e);
      }
      if (own !== undefined) {
        this._heldOf.set(own, e);
      }
    }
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
    if (this._isLocked) {
      throw new DeveloperError(
        'leyyo.core.registry.locked',
        `Registry is locked; @${def.fqn} cannot be assigned to ${where}`,
        {
          decorator: def.fqn,
          target: where,
          hint: 'Decorators are checked once at startup; after the lock, classes already in use would not see a new one.',
          fix: `Call registry.assign(...) for ${where} while the modules load, before lifecycle.start(), or write @${def.fqn} on the class itself.`,
        },
      );
    }
    if (def.$leyyo.hasOwnWork()) {
      throw new DeveloperError(
        'leyyo.core.decorator.not-assignable',
        `@${def.fqn} does its work while the class is defined, so it cannot be assigned from outside: ${where}`,
        {
          decorator: def.fqn,
          target: where,
          hint: 'Its onDecorate or replace needs the TC39 decorator context, which exists only where the class is written.',
          fix: `Write @${def.fqn} on ${where} in its source, or extend the class and decorate the subclass.`,
        },
      );
    }
    if (this._isClosed(owner)) {
      throw new DeveloperError(
        'leyyo.core.decorator.closed',
        `${where} does not accept external decorators (@${def.fqn})`,
        {
          decorator: def.fqn,
          target: where,
          hint: 'The class is marked @ClosedForAssign: its author keeps its decorators to the ones in its source.',
          fix: `Extend ${where} and put @${def.fqn} on the subclass, or ask its author to add it.`,
        },
      );
    }
    const kind = target?.kind ?? 'class';
    if (!def.targets.includes(kind)) {
      throw new DeveloperError(
        'leyyo.core.decorator.invalid-target',
        `@${def.fqn} cannot be used on a ${kind} (${where}); allowed: ${def.targets.join(', ')}`,
        {
          decorator: def.fqn,
          kind,
          member: where,
          allowed: def.targets,
          hint: 'A decorator is defined for some kinds of targets only; elsewhere its work would not fit.',
          fix: `Assign @${def.fqn} to a ${def.targets.join(' or ')}: registry.assign(cls, def, options, { member, kind: '${def.targets[0] ?? 'class'}' }).`,
        },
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
    const list = this._assigned.get(owner) ?? [];
    this._checkRepeat([...this._ownEntries(owner), ...list], entry as DecoratorEntry, where);
    list.push(entry as DecoratorEntry);
    this._assigned.set(owner, list);
    this._version++;
    this._classes.add(owner);
    if (kind === 'class' && def.stereotype !== undefined) {
      stereotypes.$leyyo.mark(owner, def.stereotype);
    }
    this._emit({ entry: entry as DecoratorEntry, owner });
  }

  /**
   * Called whenever the decorator (or one of its aliases) is applied. Earlier applications are
   * replayed in order, so nothing is missed even when someone else made the definition.
   */
  onApply<O>(def: DecoratorDef<O>, listener: (event: ApplyEvent<O>) => void): () => void {
    const key = def as unknown as DecoratorRef;
    const list = this._listeners.get(key) ?? [];
    list.push(listener as Listener);
    this._listeners.set(key, list);
    for (const event of this._events) {
      if (event.entry.def.isA(key)) {
        listener(event as ApplyEvent<O>);
      }
    }
    return () => {
      const current = this._listeners.get(key) ?? [];
      this._listeners.set(
        key,
        current.filter((l) => l !== (listener as Listener)),
      );
    };
  }

  /**
   * Decorators effective on the class: inheritance, `inherit` policy and clear rules applied. A
   * class made from others (`PickType(Order, ['id'])`, `Partial<Order>`, an interface that extends
   * `Order`) takes the decorators of their properties as a subclass does, never those of the class
   * itself: a type made from an entity is no second entity.
   */
  decoratorsOf(cls: AnyClass, filter: DecoratorFilter = {}): readonly DecoratorEntry[] {
    // Resolved once, before the class is read: a factory is its definition, a wrong value fails.
    const def = filter.def === undefined ? undefined : this._refOf(filter.def);
    const target = resolveForward(cls);
    if (!this._classes.has(target) && this._hasAnyEntries(target)) {
      this.link(target);
    }
    // A member's entries come from an index kept with the effective entries: a handler's checks
    // read its member many times while a server mounts its routes (server-533).
    const entries =
      filter.member === undefined
        ? this._withDerived(target)
        : (this._effectiveByMember(target).get(filter.member) ?? NO_ENTRIES);
    return entries.filter((e) => matches(e, filter, def));
  }

  /** Whether the class (or the given member) carries the decorator or one of its aliases. */
  has(cls: AnyClass, def: DecoratorLike, member?: string): boolean {
    return this.decoratorsOf(cls, {
      def: def,
      ...(member === undefined ? {} : { member }),
    }).some((e) => e.member === member || member === undefined);
  }

  /**
   * Classes linked to the registry that carry the decorator (or one of its aliases): a definition
   * or its factory (`Audited`).
   * @throws {DeveloperError} `leyyo.core.decorator.unknown` for a function no definition made,
   * `leyyo.core.decorator.not-a-decorator` for any other value.
   */
  classesBy(def: DecoratorLike): readonly AnyClass[] {
    const ref = this._refOf(def);
    return [...(this._classIndex().get(ref) ?? [])];
  }

  /** Names of members that carry a decorator with the tag. */
  membersBy(cls: AnyClass, tag: string): readonly string[] {
    const names = this.decoratorsOf(cls, { tags: [tag] })
      .map((e) => e.member)
      .filter((m): m is string => m !== undefined);
    return [...new Set(names)];
  }

  /**
   * Rule of the `ClearProto` decorator.
   * @internal
   */
  private _addClearRule(metadata: DecoratorMetadataObject, rule: ClearRule): void {
    const md = metadata;
    if (!Object.hasOwn(md, CLEAR)) {
      md[CLEAR] = [];
    }
    (md[CLEAR] as ClearRule[]).push(rule);
    this._version++;
  }

  /**
   * Mark of the `ClosedForAssign` decorator.
   * @internal
   */
  private _markClosed(metadata: DecoratorMetadataObject): void {
    metadata[CLOSED] = true;
  }

  private _emit(event: ApplyEvent): void {
    this._events.push(event);
    for (const [def, listeners] of this._listeners) {
      if (event.entry.def.isA(def)) {
        for (const listener of listeners) {
          listener(event);
        }
      }
    }
  }

  /**
   * A repeat held when its decorator was applied names the member only, since the class had no
   * name yet; its class decorator links it with its name, so the error is made again with it.
   */
  private _renameHeldRepeats(target: AnyClass): void {
    const own = this._ownMetadata(target);
    const held = own === undefined ? undefined : this._heldRepeats.get(own);
    if (held === undefined) {
      return;
    }
    for (const record of held) {
      const renamed = this._repeatError(record.entry, location(target, record.entry.member));
      const at = this._heldConflicts.indexOf(record.error);
      if (at >= 0) {
        this._heldConflicts[at] = renamed;
      }
      record.error = renamed;
    }
  }

  /**
   * Throws when `entry` repeats a decorator of `existing` that may be used once. With `metadata`
   * (a decorator being applied) the process-wide registry holds it during the setup instead and
   * answers `true`: the caller then drops the second decorator.
   */
  private _checkRepeat(
    existing: readonly DecoratorEntry[],
    entry: DecoratorEntry,
    given: string,
    metadata?: object,
  ): boolean {
    let where = given;
    if (entry.def.repeat === 'multiple') {
      return false;
    }
    const root = entry.def.root;
    const duplicate = existing.some(
      (e) =>
        e.def.root === root &&
        e.member === entry.member &&
        e.isStatic === entry.isStatic &&
        e.kind === entry.kind,
    );
    if (!duplicate) {
      return false;
    }
    where = where === entry.member ? developerWhere.placeOf(where) : where;
    const error = this._repeatError(entry, where);
    if (metadata === undefined || !this._isHoldingConflicts || isSetupDone()) {
      throw error;
    }
    this._heldConflicts.push(error);
    const held = this._heldRepeats.get(metadata) ?? [];
    held.push({ entry, error });
    this._heldRepeats.set(metadata, held);
    return true;
  }

  private _repeatError(entry: DecoratorEntry, where: string): DeveloperError {
    return new DeveloperError(
      'leyyo.core.decorator.repeated',
      `@${entry.def.fqn} can be used only once on ${where}`,
      {
        decorator: entry.def.fqn,
        target: where,
        hint: `@${entry.def.fqn} is defined with repeat: 'once'; its aliases count as the same decorator.`,
        fix: `Keep one @${entry.def.fqn} (or one of its aliases) on ${where} and merge the options into it.`,
      },
    );
  }

  /**
   * A conflict on one target of one class, found when the second decorator is applied: a class
   * with only member decorators is never linked, so the check of its class would never run
   * (nvl-t174). Inherited conflicts are left to `check`.
   */
  private _checkOwnConflict(
    existing: readonly DecoratorEntry[],
    entry: DecoratorEntry,
    where: string,
    metadata: object,
  ): void {
    if (!this._inConflict(entry.def)) {
      return;
    }
    for (const [a, b] of this._conflicts) {
      const other = typeof b === 'string' ? this._definitions.get(b) : b;
      if (other === undefined) {
        continue;
      }
      const partner = entry.def.isA(a) ? other : entry.def.isA(other) ? a : undefined;
      const second =
        partner === undefined
          ? undefined
          : existing.find(
              (e) =>
                e.def.isA(partner) &&
                e.member === entry.member &&
                e.isStatic === entry.isStatic &&
                e.kind === entry.kind,
            );
      if (second !== undefined) {
        // In the order of the pair, as the check of a class names them.
        const [x, y] = entry.def.isA(a) ? [entry.def, second.def] : [second.def, entry.def];
        // A member decorator knows only its member; the class is named when the stack names it
        // (common-1748).
        const place = where === entry.member ? developerWhere.placeOf(where) : where;
        const error = setupError(
          'leyyo.core.decorator.conflict',
          `@${x.fqn} and @${y.fqn} cannot be used together: ${place}`,
          {
            decorators: [x.fqn, y.fqn],
            target: place,
            hint: 'The two decorators are declared as conflicting (def.conflicts), on the same target or inherited from a parent.',
            fix: `Remove @${x.fqn} or @${y.fqn} from ${place}.`,
          },
        );
        if (this._isHoldingConflicts && !isSetupDone()) {
          // The start throws it with its other problems; the decorator is kept meanwhile.
          if (!this._heldOf.has(metadata)) {
            this._heldOf.set(metadata, error);
            this._heldConflicts.push(error);
          }
          return;
        }
        throw error;
      }
    }
  }

  /** Whether the definition, or one it is an alias of, is named in a conflict. */
  private _inConflict(def: DecoratorRef): boolean {
    const stamp = `${String(this._conflicts.length)}:${String(this._definitions.size)}`;
    let cached = this._conflictRefsCache;
    if (cached?.stamp !== stamp) {
      const refs = new Set<DecoratorRef>();
      for (const [a, b] of this._conflicts) {
        refs.add(a);
        const other = typeof b === 'string' ? this._definitions.get(b) : b;
        if (other !== undefined) {
          refs.add(other);
        }
      }
      cached = { stamp, refs };
      this._conflictRefsCache = cached;
    }
    for (let at: DecoratorRef | undefined = def; at !== undefined; at = at.parent) {
      if (cached.refs.has(at)) {
        return true;
      }
    }
    return false;
  }

  private _checkConstraints(cls: AnyClass): void {
    // The start checks every class more than once (the lock, before running, a unit loaded
    // later); a class passed already is checked again only after the registry changed (server-534).
    const stamp = `${String(this._version)}:${String(this._conflicts.length)}:${String(this._definitions.size)}`;
    if (this._checked.get(cls) === stamp) {
      return;
    }
    this._checkRequirements(cls);
    this._checkConflicts(cls, this._conflicts);
    this._checked.set(cls, stamp);
  }

  private _checkConflicts(
    cls: AnyClass,
    pairs: readonly (readonly [DecoratorRef, DecoratorRef | string])[],
  ): void {
    if (pairs.length === 0) {
      return;
    }
    const byTarget = new Map<string, DecoratorEntry[]>();
    for (const entry of this._effective(cls)) {
      if (!this._inConflict(entry.def)) {
        continue;
      }
      const key =
        entry.kind === 'class' ? '' : `${entry.isStatic ? 'static ' : ''}${entry.member ?? ''}`;
      const list = byTarget.get(key) ?? [];
      list.push(entry);
      byTarget.set(key, list);
    }
    for (const [a, b] of pairs) {
      const other = typeof b === 'string' ? this._definitions.get(b) : b;
      if (other === undefined) {
        continue;
      }
      for (const entries of byTarget.values()) {
        const first = entries.find((e) => e.def.isA(a));
        const second = entries.find((e) => e.def.isA(other));
        if (first !== undefined && second !== undefined) {
          const where = location(cls, first.member);
          throw setupError(
            'leyyo.core.decorator.conflict',
            `@${first.def.fqn} and @${second.def.fqn} cannot be used together: ${where}`,
            {
              decorators: [first.def.fqn, second.def.fqn],
              target: where,
              hint: 'The two decorators are declared as conflicting (def.conflicts), on the same target or inherited from a parent.',
              fix: `Remove @${first.def.fqn} or @${second.def.fqn} from ${where}; an inherited one is cleared with @ClearProto.`,
            },
          );
        }
      }
    }
  }

  /**
   * A decorator as its definition: a factory made by `def.factory` resolves to it, a definition
   * stays; anything else fails instead of matching nothing.
   * @throws {DeveloperError} `leyyo.core.decorator.unknown` for a function no definition made,
   * `leyyo.core.decorator.not-a-decorator` for any other value.
   */
  private _refOf(target: DecoratorLike): DecoratorRef {
    if (typeof target === 'function') {
      return this.get(target);
    }
    const ref = target as Partial<DecoratorRef> | null;
    if (typeof ref !== 'object' || ref === null || typeof ref.isA !== 'function') {
      throw new DeveloperError(
        'leyyo.core.decorator.not-a-decorator',
        'A decorator definition or its factory is expected',
        {
          given: typeof target,
          hint: 'Registry queries and rules match decorators by their definition; another value would match nothing, silently.',
          fix: 'Pass the decorator itself (Audited, made by def.factory) or its definition (registry.get(Audited)).',
        },
      );
    }
    return target as DecoratorRef;
  }

  private _checkRequirements(cls: AnyClass): void {
    const effective = this._effective(cls);
    for (const entry of effective) {
      const required = entry.def.requiresClass;
      if (required.length === 0) {
        continue;
      }
      const satisfied = effective.some(
        (e) => e.kind === 'class' && required.some((r) => e.def.isA(r)),
      );
      if (!satisfied) {
        const reported = this._unlinkedErrorOf(cls, `${entry.def.fqn} ${entry.member ?? '?'}`);
        if (reported !== undefined) {
          throw reported;
        }
        const where = location(cls, entry.member);
        throw setupError(
          'leyyo.core.decorator.requires-class',
          `@${entry.def.fqn} can be used only in classes marked with ${required
            .map((r) => `@${r.fqn}`)
            .join(' or ')}: ${where}`,
          {
            decorator: entry.def.fqn,
            target: where,
            requires: required.map((r) => r.fqn),
            hint: `@${entry.def.fqn} works only inside a class that one of these decorators sets up (requiresClass).`,
            fix: `Mark the class of ${where} with ${required.map((r) => `@${r.fqn}`).join(' or ')}, or move the member to such a class.`,
          },
        );
      }
    }
  }

  /** The error `_checkUnlinked` threw for a member of `cls` or of a parent of it, if any. */
  private _unlinkedErrorOf(cls: AnyClass, key: string): DeveloperError | undefined {
    for (
      let md: object | null = this._ownMetadata(cls) ?? null;
      md !== null;
      md = Object.getPrototypeOf(md) as object | null
    ) {
      const error = this._unlinkedErrors.get(md)?.get(key);
      if (error !== undefined) {
        return error;
      }
    }
    return undefined;
  }

  private _ownMetadata(cls: AnyClass): Metadata | undefined {
    return Object.hasOwn(cls, Symbol.metadata)
      ? ((cls as unknown as Record<symbol, Metadata | null>)[Symbol.metadata] ?? undefined)
      : undefined;
  }

  private _ownEntries(cls: AnyClass): readonly DecoratorEntry[] {
    const md = this._ownMetadata(cls);
    return md !== undefined && Object.hasOwn(md, ENTRIES) ? (md[ENTRIES] as DecoratorEntry[]) : [];
  }

  private _ownClearRules(cls: AnyClass): readonly ClearRule[] {
    const md = this._ownMetadata(cls);
    return md !== undefined && Object.hasOwn(md, CLEAR) ? (md[CLEAR] as ClearRule[]) : [];
  }

  private _isClosed(cls: AnyClass): boolean {
    return this._ownMetadata(cls)?.[CLOSED] === true;
  }

  private _hasAnyEntries(cls: AnyClass): boolean {
    return this._chain(cls).some(
      (c) => this._ownEntries(c).length > 0 || (this._assigned.get(c)?.length ?? 0) > 0,
    );
  }

  /** Class chain from the root to the leaf (`Object` excluded). */
  /** The index of `classesBy`, built again after a change of the entries or the linked classes. */
  private _classIndex(): Map<DecoratorRef, AnyClass[]> {
    const cached = this._byDef;
    if (
      cached?.version === this._version &&
      cached.classSet === this._classes &&
      cached.size === this._classes.size
    ) {
      return cached.index;
    }
    const index = new Map<DecoratorRef, AnyClass[]>();
    for (const cls of [...this._classes]) {
      const refs = new Set<DecoratorRef>();
      for (const entry of this._effective(cls)) {
        for (let at: DecoratorRef | undefined = entry.def; at !== undefined; at = at.parent) {
          refs.add(at);
        }
      }
      for (const ref of refs) {
        const classes = index.get(ref);
        if (classes === undefined) {
          index.set(ref, [cls]);
        } else {
          classes.push(cls);
        }
      }
    }
    this._byDef = {
      version: this._version,
      classSet: this._classes,
      size: this._classes.size,
      index,
    };
    return index;
  }

  private _chain(cls: AnyClass): AnyClass[] {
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

  private _effective(cls: AnyClass): readonly DecoratorEntry[] {
    const cached = this._effectiveCache.get(cls);
    if (cached?.version === this._version) {
      return cached.entries;
    }
    const entries = this._effectiveOf(cls);
    this._effectiveCache.set(cls, { version: this._version, entries });
    return entries;
  }

  /**
   * `_effective` with the property entries of the classes each level was made from. Only the readers
   * of a class ask for it: linking a class must not read the type records.
   */
  private _withDerived(cls: AnyClass): readonly DecoratorEntry[] {
    const cached = this._derivedCache.get(cls);
    if (cached?.version === this._version) {
      return cached.entries;
    }
    if (this._deriving.has(cls)) {
      // Records of types.json may extend each other in a circle.
      this._isCircular = true;
      return this._effective(cls);
    }
    this._deriving.add(cls);
    try {
      const entries = this._readDerived(cls);
      // What was read inside a circle lacks the classes still being read; only the first is whole.
      if (!this._isCircular || this._deriving.size === 1) {
        this._derivedCache.set(cls, { version: this._version, entries });
      }
      return entries;
    } finally {
      this._deriving.delete(cls);
      if (this._deriving.size === 0) {
        this._isCircular = false;
      }
    }
  }

  private _readDerived(cls: AnyClass): readonly DecoratorEntry[] {
    const derived = new Map<AnyClass, readonly DecoratorEntry[]>();
    for (const level of this._chain(cls)) {
      const own = [...this._ownEntries(level), ...(this._assigned.get(level) ?? [])];
      const entries = this._derivations(level, own).flatMap(({ base, carries }) =>
        this._withDerived(base).filter(
          (e) =>
            e.member !== undefined &&
            !e.isStatic &&
            (e.kind === 'field' || e.kind === 'accessor') &&
            e.def.inherit !== 'none' &&
            carries(e),
        ),
      );
      if (entries.length > 0) {
        derived.set(level, entries);
      }
    }
    return derived.size === 0 ? this._effective(cls) : this._effectiveOf(cls, derived);
  }

  /** The effective entries of the members of the class by member name, kept with `_withDerived`. */
  private _effectiveByMember(cls: AnyClass): ReadonlyMap<string, readonly DecoratorEntry[]> {
    const entries = this._withDerived(cls);
    const cached = this._derivedCache.get(cls);
    if (cached?.byMember !== undefined) {
      return cached.byMember;
    }
    const byMember = new Map<string, DecoratorEntry[]>();
    for (const entry of entries) {
      if (entry.member !== undefined) {
        const list = byMember.get(entry.member);
        if (list === undefined) {
          byMember.set(entry.member, [entry]);
        } else {
          list.push(entry);
        }
      }
    }
    if (cached !== undefined) {
      cached.byMember = byMember;
    }
    return byMember;
  }

  private _effectiveOf(
    cls: AnyClass,
    derived?: ReadonlyMap<AnyClass, readonly DecoratorEntry[]>,
  ): DecoratorEntry[] {
    const chain = this._chain(cls);
    let effective: DecoratorEntry[] = [];
    chain.forEach((level, index) => {
      const isLeaf = index === chain.length - 1;
      // Like those of a parent, and each once: a record may extend the class its class extends too.
      effective = [...new Set([...effective, ...(derived?.get(level) ?? [])])];
      for (const rule of this._ownClearRules(level)) {
        effective = effective.filter((e) => !clears(rule, e));
      }
      const own = [...this._ownEntries(level), ...(this._assigned.get(level) ?? [])];
      // An overriding entry hides the parents' entries only; repeated entries of one level stay.
      for (const entry of own) {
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
      }
      effective.push(...own);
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

/** A member decorator of `_unlinked`: the metadata of its class, its entry, where it was written. */
interface UnlinkedMember {
  readonly metadata: object;
  readonly entry: DecoratorEntry;
  /** The stack of the decoration, formatted only on the way to the error. */
  readonly site: { readonly stack?: string };
}

/**
 * A holder of the stack where a member decorator was written, the only hint to a class a member
 * decorator never sees; V8 formats the text only when `stack` is read.
 */
function stackHolder(): { readonly stack?: string } {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 50;
  const holder: { stack?: string } = {};
  try {
    Error.captureStackTrace(holder, stackHolder);
  } finally {
    Error.stackTraceLimit = limit;
  }
  return holder;
}

function location(cls: AnyClass, member: string | undefined): string {
  const name = peekFqn(cls) ?? cls.name;
  return member === undefined ? name : `${name}.${member}`;
}

/** No entries, shared by the reads of a member without any. */
const NO_ENTRIES: readonly DecoratorEntry[] = [];

function matches(
  entry: DecoratorEntry,
  filter: DecoratorFilter,
  def: DecoratorRef | undefined,
): boolean {
  return (
    (def === undefined || entry.def.isA(def)) &&
    matchesDef(entry.def, filter) &&
    (filter.member === undefined || entry.member === filter.member) &&
    (filter.kind === undefined || entry.kind === filter.kind)
  );
}

function matchesDef(def: DecoratorRef, filter: DefinitionFilter): boolean {
  return (
    (filter.category === undefined || def.category === filter.category) &&
    (filter.tags === undefined || filter.tags.some((t) => def.tags.includes(t))) &&
    (filter.context === undefined ||
      def.contexts === undefined ||
      def.contexts.includes(filter.context))
  );
}

function clears(rule: ClearRule, entry: DecoratorEntry): boolean {
  if (
    rule.member !== undefined &&
    (entry.member !== rule.member.name || entry.isStatic !== rule.member.isStatic)
  ) {
    return false;
  }
  return (
    rule.isAll ||
    rule.defs.some((d) => entry.def.isA(d)) ||
    rule.tags.some((t) => entry.def.tags.includes(t))
  );
}

interface GlobalSlot {
  readonly version: string;
  readonly registry: Registry;
}

const REGISTRY_KEY = Symbol.for('leyyo.core.registry');
/**
 * Version of this package, read from its package.json (which npm always ships), so a version
 * bump needs no second edit; copies of other versions are rejected by the single-copy guard.
 */
export const CORE_VERSION: string = pkg.version;

/**
 * The single registry of the process. Kept on globalThis, so a module reloaded in a
 * test finds it again; a second copy of the package fails first, in `packageGuard`.
 */
function globalRegistry(): Registry {
  const slot = (globalThis as Record<symbol, GlobalSlot | undefined>)[REGISTRY_KEY];
  if (slot !== undefined) {
    if (slot.version !== CORE_VERSION) {
      throw new DeveloperError(
        'leyyo.core.duplicate-package',
        `@leyyo/core ${CORE_VERSION} is loaded while ${slot.version} is already active; use a single version`,
        {
          loaded: CORE_VERSION,
          active: slot.version,
          hint: 'Two copies of @leyyo/core have their own classes, so instanceof and the registry would split between them.',
          fix: 'Find the copies with npm ls @leyyo/core and force one version with overrides in package.json:\n"overrides": { "@leyyo/core": "<version>" }',
        },
      );
    }
    return slot.registry;
  }
  const registry = new Registry();
  registry.$leyyo.holdConflicts();
  Object.defineProperty(globalThis, REGISTRY_KEY, {
    value: { version: CORE_VERSION, registry } satisfies GlobalSlot,
  });
  return registry;
}

/** The process-wide registry. */
export const registry: Registry = globalRegistry();

import { DeveloperError } from '../errors/base.error.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { builtin } from '../registry/builtins.ts';
import { deprecationMarks } from '../registry/deprecation-marks.ts';
import { peekFqn } from '../registry/fqn.ts';
import { resolveForward } from '../registry/forward.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { activeCallInstances, type CallInstances } from './call-instances.ts';
import { classSources } from './class-sources.ts';
import { cycleIn, stronglyConnected } from './graph.ts';
import {
  isLazyRef,
  resolveKey,
  Token,
  type AbstractType,
  type ConcreteType,
  type InjectionKey,
  type LazyRef,
} from './token.ts';
import { ProviderError } from './provider.error.ts';
import { ProviderTimeoutError } from './provider-timeout.error.ts';
import { MAX_TIMER_MS } from '../constants.ts';

/** A key or a lazy reference to one. */
export type KeyRef<T = unknown> = InjectionKey<T> | LazyRef<InjectionKey<T>>;

/**
 * How long an instance lives: `singleton` (one per container, the default), `transient` (a new
 * one for every lookup) or `call` (one per handler call, ended by the transport with the
 * `CallScoped` methods it has; a class with none only holds the state of one call, common-226).
 * Per-request data that needs no instance lives in the ASL context.
 */
export type Scope = 'singleton' | 'transient' | 'call';

/** Options of `@Injectable`. */
export interface InjectableOptions {
  /** Registers the class under this key as well, e.g. an abstract class used as an interface. */
  readonly provide?: AbstractType;
  readonly scope?: Scope;
  /** Created at bootstrap instead of on first use. Classes with lifecycle hooks are always eager. */
  readonly eager?: boolean;
}

/** Provides a fixed value. */
export interface ValueProvider<T> {
  readonly useValue: T;
}

/** Provides an instance of a class; the class needs no `@Injectable`. */
export interface ClassProvider<T> {
  readonly useClass: ConcreteType<T> | LazyRef<ConcreteType<T>>;
  readonly scope?: Scope;
  readonly eager?: boolean;
}

/**
 * Provides the result of a function called with the resolved `deps`. A factory that returns a
 * promise is an async provider: it is resolved at bootstrap, before anything can use it.
 */
export interface FactoryProvider<T> {
  readonly useFactory: (...deps: never[]) => T | Promise<T>;
  readonly deps?: readonly KeyRef[];
  readonly scope?: Scope;
}

/** How a key is provided. */
export type ProviderSpec<T> = ValueProvider<T> | ClassProvider<T> | FactoryProvider<T>;

/** Part of the container that `init` bootstraps: the keys and classes of a loaded unit. */
export interface InitScope {
  readonly keys?: readonly KeyRef[];
  readonly classes?: readonly AnyClass[];
}

/** Options of `init`. */
export interface InitOptions {
  /**
   * How long each async singleton factory may take; one that takes longer fails the init with a
   * `ProviderTimeoutError` naming it. The lifecycle passes its hook time limit; 10 seconds by
   * default.
   */
  readonly factoryTimeoutMs?: number;
}

/** The time an async singleton factory may take by default (as a lifecycle hook). */
const DEFAULT_FACTORY_TIMEOUT_MS = 10_000;
/** The longest delay a timer of Node waits; a longer one fires after 1 ms. */

/** Options of a container. */
export interface ContainerOptions {
  /**
   * Restricts which `@Injectable` classes the container sees: a list, or a test for classes that
   * are not defined yet (e.g. loaded later by a unit). By default it sees all of them. Meant for
   * tests and isolated sub-applications.
   */
  readonly classes?: readonly AnyClass[] | ((cls: AnyClass) => boolean);
  /**
   * Checks at the start that every dependency of every `@Injectable` class the container sees has
   * a provider, not only of the classes a call reaches (nvl-1036): an `@Inject` accessor, and an
   * `inject()` read that `leyyo extract` recorded. Meant for a test with `classes`: a dependency the
   * test neither listed nor provided fails its start with `leyyo.core.di.no-provider`, naming the
   * class that needs it, instead of the real class running or the first read failing. Off by
   * default, so a test that relies on the real classes of the file keeps running.
   */
  readonly strict?: boolean;
}

type Entry =
  | { readonly kind: 'value'; readonly value: unknown }
  | { readonly kind: 'alias'; readonly target: InjectionKey }
  | {
      readonly kind: 'class';
      readonly cls: () => ConcreteType;
      readonly scope: Scope;
      readonly eager: boolean;
    }
  | {
      readonly kind: 'factory';
      readonly factory: (...deps: unknown[]) => unknown;
      readonly deps: readonly KeyRef[];
      readonly scope: Scope;
    };

/**
 * Definition of `@Injectable`.
 * @internal
 */
export const injectableDef = builtin('leyyo.core.Injectable', () =>
  registry.define<InjectableOptions | undefined, 'class'>({
    fqn: 'leyyo.core.Injectable',
    targets: ['class'],
    inherit: 'none',
    category: 'di',
    tags: ['provider'],
    stereotype: 'service',
  }),
);

/** The decorator `@Injectable(...)` answers. */
type InjectableDecorator = ReturnType<typeof injectableDef.decorate>;

/**
 * `@Injectable`. With the call scope there is one instance per handler call, ended by the transport
 * with the methods of `CallScoped` it has: `complete` or `fail` before the answer, `release` after
 * it; a class with none only holds the state of one call (common-226).
 */
export type InjectableFactory = (options?: InjectableOptions) => InjectableDecorator;

/** Marks a class as injectable; it is created by the container, lazily unless `eager` is set. */
export const Injectable: InjectableFactory = injectableDef.factory(
  (options?: InjectableOptions) => {
    const decorate = injectableDef.decorate(options);
    // Not an onDecorate of the definition: that would keep fork() from assigning it.
    return (value: Parameters<InjectableDecorator>[0], context: ClassDecoratorContext) => {
      classSources.record(context.metadata, true);
      decorate(value, context);
    };
  },
);

interface InjectionPoint {
  readonly member: string;
  readonly key: KeyRef;
}

const INJECTIONS = Symbol.for('leyyo.core.di.injections');

/**
 * Records an `@Inject` dependency in the class metadata, starting from the inherited list.
 * @internal
 */
export function recordInjection(metadata: DecoratorMetadataObject, point: InjectionPoint): void {
  if (!Object.hasOwn(metadata, INJECTIONS)) {
    const inherited = (metadata[INJECTIONS] as readonly InjectionPoint[] | undefined) ?? [];
    metadata[INJECTIONS] = [...inherited];
  }
  (metadata[INJECTIONS] as InjectionPoint[]).push(point);
}

function injectionsOf(cls: AnyClass): readonly InjectionPoint[] {
  const md = (cls as unknown as Record<symbol, Record<symbol, unknown> | null | undefined>)[
    Symbol.metadata
  ];
  return (md?.[INJECTIONS] as readonly InjectionPoint[] | undefined) ?? [];
}

/**
 * Options of `@Injectable`; a host class (`@Controller`...), a policy class (`@Policy`) and a
 * command class (`@Command`) are injectable without it.
 */
function injectableOptions(cls: AnyClass): InjectableOptions | undefined {
  const entries = registry.decoratorsOf(cls);
  const entry = entries.find((e) => e.def.isA(injectableDef));
  if (entry !== undefined) {
    return (entry.options as InjectableOptions | undefined) ?? {};
  }
  return entries.some(
    (e) =>
      e.kind === 'class' &&
      (e.def.category === 'host' || e.def.category === 'policy' || e.def.category === 'command'),
  )
    ? {}
    : undefined;
}

/**
 * Readable name of a key for messages; does not record an FQN read.
 * @internal
 */
export function keyLabel(key: InjectionKey): string {
  if (key instanceof Token) {
    return key.toString();
  }
  return peekFqn(key) ?? (key.name === '' ? 'anonymous class' : key.name);
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

interface Construction {
  readonly container: Container;
  readonly key: InjectionKey;
}

/** Classes being constructed by a container, innermost last; `inject()` reads the top. */
const constructions: Construction[] = [];
/** How many instances (classes or factories) the containers are creating right now. */
let creating = 0;

/**
 * Whether a container is creating an instance right now: a class's constructor or a factory runs.
 * Pools refuse to attach then (`prv.6.6`).
 * @internal
 */
export function isCreatingInstance(): boolean {
  return creating > 0;
}
/** The container that created each instance; lazy `@Inject` accessors resolve from it. */
const owners = new WeakMap<object, Container>();

/**
 * The members of a container only leyyo packages use: `container.$leyyo`.
 * @internal
 */
export interface ContainerLeyyo {
  /** `provide` for a unit loaded after the lock: only new keys, never a replacement. */
  provideLate<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void;
  /** Resolves `key` for the class being constructed (`inject()`), recording the dependency. */
  injectFor<T>(owner: InjectionKey, key: KeyRef<T>): T;
  /** Hides the targets of a unit that failed to load: lookups no longer find them. */
  hide(targets: readonly object[]): void;
  /** Makes hidden targets visible again (a unit loads again). */
  reveal(targets: readonly object[]): void;
  /** Drops the providers and instances of the keys (a unit that failed to load). */
  forget(keys: readonly KeyRef[]): void;
  /** Whether `key` has the call scope, so an `@Inject` accessor never keeps its instance. */
  isCallScoped(key: KeyRef): boolean;
  /** The scope of `key`, through aliases; a value is a singleton. */
  scopeOf(key: KeyRef): Scope;
  /**
   * Finds a cycle of what the keys need while they are created, without creating any (common-1714):
   * the deps of the factories and, for each class, the keys `injectsOf` gives (its `inject()`
   * reads, as `leyyo extract` recorded them). Every `@Injectable` class this container sees counts,
   * also a lazy one nothing created yet. `@Inject` accessors are read on first use and form no
   * such cycle. The cycle is named from the class the rest of the application reaches it through,
   * as the first call that creates it would name it (common-1778).
   * @param injectsOf The keys a class reads with `inject()`.
   * @param whereOf Where `owner` reads `target` (`src/orders.service.ts:7`), the `where` of the
   * error; `undefined` when not known.
   * @throws {DeveloperError} `leyyo.core.di.cycle` with the chain of the first cycle.
   */
  checkCycles(
    injectsOf: (cls: AnyClass) => readonly KeyRef[],
    whereOf?: (owner: AnyClass, target: InjectionKey) => string | undefined,
  ): void;
  /**
   * The `@Inject` accessors without a provider that `lock()` would refuse, every one of them, for
   * a start that ends before the lock (a config that failed): one start names them beside the
   * keys of the config (nvl-1016). A key a bootstrap hook would provide is not there yet, so it is
   * listed too; the next start, with the config fixed, tells it apart.
   */
  missingAccessors(): readonly DeveloperError[];
  /**
   * Lets a container given its own `classes` see the classes a unit brings when it loads into it
   * (`Unit.load`, after their checks passed): the list names what the application starts with,
   * and a lazily loaded class or its services would otherwise be `leyyo.core.di.no-provider`
   * (common-1526).
   */
  admit(classes: readonly AnyClass[]): void;
  /**
   * The keys `key` depends on directly: the deps of its factory or its alias, and what its
   * instance read while it was created; `order` follows them.
   */
  dependenciesOf(key: KeyRef): readonly InjectionKey[];
  /**
   * The keys this container knows: those given with `provide` and the `@Injectable` classes it
   * sees, each once, in that order.
   */
  keys(): readonly InjectionKey[];
}

/**
 * Dependency injection container. There is no module encapsulation: every `@Injectable` class is
 * reachable, and every other key is registered with `provide`. Lookups follow forwarding links,
 * so a replaced class resolves to its replacement.
 */
export class Container {
  private readonly _classes: ((cls: AnyClass) => boolean) | undefined;
  private readonly _isStrict: boolean;
  /** The classes units brought into a container with its own `classes` (`$leyyo.admit`). */
  private readonly _admitted = new Set<AnyClass>();
  private readonly _providers = new Map<InjectionKey, Entry>();
  private readonly _overrides = new Map<InjectionKey, Entry>();
  private readonly _instances = new Map<InjectionKey, unknown>();
  private readonly _pending = new Map<InjectionKey, Promise<unknown>>();
  /** The error of each async factory that failed; a later read throws it, not `not-ready`. */
  private readonly _failed = new Map<InjectionKey, unknown>();
  /**
   * Which async factory waits for which other one right now, so a loop through classes that call
   * `inject()` is a `cycle` instead of a wait that only the time limit ends.
   */
  private readonly _waits = new Map<InjectionKey, Set<InjectionKey>>();
  /** Dependencies seen at run time (`inject()`, factory deps, aliases). */
  private readonly _edges = new Map<InjectionKey, Set<InjectionKey>>();
  private readonly _resolving: InjectionKey[] = [];
  /** Targets of units that failed to load; the container acts as if they did not exist. */
  private readonly _hidden = new Set<object>();
  /**
   * The entries `_discover` found after the lock, so a read on the call path does not scan the
   * registry again (an abstract key walks every `@Injectable` class). Misses are not kept: a unit
   * loaded later may bring the class.
   */
  private readonly _discovered = new Map<InjectionKey, Entry>();
  private _isLocked = false;
  /** The time limit of an async singleton factory; the last `init` sets it. */
  private _factoryTimeoutMs = DEFAULT_FACTORY_TIMEOUT_MS;
  private _view: ContainerLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): ContainerLeyyo {
    this._view ??= {
      dependenciesOf: (key) => this._dependencies(this._target(key)),
      keys: () => [
        ...new Set<InjectionKey>([...this._providers.keys(), ...this.classesBy(injectableDef)]),
      ],
      provideLate: (key, provider) => {
        this._provideLate(key, provider);
      },
      injectFor: (owner, key) => this._injectFor(owner, key),
      hide: (targets) => {
        this._hide(targets);
      },
      reveal: (targets) => {
        this._reveal(targets);
      },
      forget: (keys) => {
        this._forget(keys);
      },
      // Through aliases: `@Injectable({ provide, scope: 'call' })` is reached by its abstract key.
      isCallScoped: (key) => this._scopeOf(this._target(key)) === 'call',
      scopeOf: (key) => this._scopeOf(this._target(key)),
      admit: (classes) => {
        for (const cls of classes) {
          this._admitted.add(resolveForward(cls));
        }
      },
      checkCycles: (injectsOf, whereOf) => {
        this._checkCycles(injectsOf, whereOf);
      },
      missingAccessors: () => this._missingAccessors(),
    };
    return this._view;
  }

  /** Creates a container; see `ContainerOptions`. */
  constructor(options: ContainerOptions = {}) {
    const { classes } = options;
    this._isStrict = options.strict === true;
    if (typeof classes === 'function') {
      this._classes = classes;
    } else if (classes !== undefined) {
      const set = new Set(classes.map((c) => resolveForward(c)));
      this._classes = (cls) => set.has(cls);
    }
  }

  /** Whether `lock()` has been called. */
  get isLocked(): boolean {
    return this._isLocked;
  }

  /**
   * Called at the lock stage of the lifecycle: `provide` is closed from then on. The entry points
   * (the created instances: eager singletons and classes with hooks; the host classes this
   * container sees: controllers, listeners, ...; the policy classes) and every key they reach
   * through their declared dependencies are checked first: an `@Inject` accessor whose key has no
   * provider fails the start, not its first read.
   * @throws {DeveloperError} `leyyo.core.di.no-provider` for an accessor key without a provider.
   */
  lock(): void {
    this._checkAccessors();
    this._isLocked = true;
  }

  /**
   * Registers how `key` is provided.
   * @throws {DeveloperError} `leyyo.core.di.locked` after `lock()`;
   * `leyyo.core.di.duplicate-provider` when the key is already provided.
   */
  provide<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void {
    this._register(key, provider, false);
  }

  /**
   * `provide` for a unit loaded after the lock: only new keys, never a replacement.
   * @internal
   */
  private _provideLate<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void {
    this._register(key, provider, true);
  }

  private _register<T>(key: InjectionKey<T>, provider: ProviderSpec<T>, isLate: boolean): void {
    const target = this._target(key);
    if (this._isLocked && !isLate) {
      throw new DeveloperError(
        'leyyo.core.di.locked',
        `Container is locked; ${keyLabel(target)} cannot be provided`,
        {
          key: keyLabel(target),
          hint: 'The container locks when the application starts, so the graph of providers is fixed once instances exist.',
          fix: `Call container.provide(${keyLabel(target)}, ...) before lifecycle.start(), e.g. at the top of the entry module; a unit loaded later uses provide in its setup.`,
        },
      );
    }
    if (this._providers.has(target) || this._discover(target) !== undefined) {
      throw new DeveloperError(
        'leyyo.core.di.duplicate-provider',
        `${keyLabel(target)} is already provided`,
        {
          key: keyLabel(target),
          hint: 'A key has one provider: a provide call or an @Injectable class; a second one would leave it unclear which wins.',
          fix: `Remove one of the providers of ${keyLabel(target)}; to replace a library class use @Overrider(${keyLabel(target)}) on a subclass instead.`,
        },
      );
    }
    this._providers.set(target, normalize(provider));
  }

  /** Whether the key can be resolved (provided, or an `@Injectable` class this container sees). */
  has(key: KeyRef): boolean {
    return this._entryOf(this._target(key)) !== undefined;
  }

  /** Whether a singleton of the key has already been created. */
  isResolved(key: KeyRef): boolean {
    return this._instances.has(this._target(key));
  }

  /**
   * Returns the instance or value of the key, creating it when needed.
   * @throws {DeveloperError} `leyyo.core.di.no-provider`, `leyyo.core.di.cycle`,
   * `leyyo.core.di.not-ready` (an async provider used before bootstrap resolved it).
   */
  get<T>(key: KeyRef<T>): T {
    const target = this._target(key);
    if (this._instances.has(target)) {
      return this._instances.get(target) as T;
    }
    const entry = this._entryOf(target);
    if (entry === undefined) {
      const requester = this._resolving.at(-1);
      const file = requester === undefined ? undefined : this._fileOf(requester);
      throw new DeveloperError(
        'leyyo.core.di.no-provider',
        requester === undefined
          ? `No provider for ${keyLabel(target)}`
          : `No provider for ${keyLabel(target)}, required by ${keyLabel(requester)}${file === undefined ? '' : ` (${file})`}`,
        {
          key: keyLabel(target),
          ...(requester === undefined ? {} : { requiredBy: keyLabel(requester) }),
          ...(file === undefined ? {} : { file, where: file }),
          hint: 'The container creates only @Injectable classes it sees and keys given to container.provide.',
          fix: `Mark the class @Injectable(), or provide the key before start:\ncontainer.provide(${keyLabel(target)}, { useValue: ... })  // or useClass / useFactory\nCheck that the file defining it is imported somewhere (or listed in a loaded unit).`,
        },
      );
    }
    if (isCall(entry)) {
      const found = this._callInstancesFor(target).find(target);
      if (found !== undefined) {
        return found as T;
      }
    }
    return this._create(target, entry) as T;
  }

  /**
   * Resolves `key` for the class being constructed (`inject()`), recording the dependency.
   * @internal
   */
  private _injectFor<T>(owner: InjectionKey, key: KeyRef<T>): T {
    const target = this._target(key);
    this._checkCapture(owner, target);
    this._addEdge(owner, target);
    return this.get(key);
  }

  /**
   * Refuses an instance that would keep a call-scoped one beyond its call.
   * @throws {DeveloperError} `leyyo.core.di.call-scope-captured`.
   */
  private _checkCapture(owner: InjectionKey, target: InjectionKey): void {
    // Through aliases on both sides: an abstract key of a call-scoped class is call-scoped too.
    if (this._scopeOf(target) === 'call' && this._scopeOf(owner) !== 'call') {
      throw new DeveloperError(
        'leyyo.core.di.call-scope-captured',
        `${keyLabel(owner)} takes ${keyLabel(target)} once, so it would keep the instance of one ` +
          'call; use an @Inject accessor, which reads the instance of the current call',
        {
          key: keyLabel(target),
          owner: keyLabel(owner),
          hint: 'A singleton or transient instance outlives a call, so it cannot hold the instance of one call.',
          fix: `In ${keyLabel(owner)}, replace inject() or the factory dep with an accessor that reads the current call's instance:\n@Inject(${keyLabel(target)}) accessor dep!: ${keyLabel(target)};`,
        },
      );
    }
  }

  /**
   * The call-scoped instances of the active call.
   * @throws {DeveloperError} `leyyo.core.di.call-scope-outside-call` outside a handler call.
   */
  private _callInstancesFor(key: InjectionKey): CallInstances {
    const calls = activeCallInstances();
    if (calls === undefined) {
      throw new DeveloperError(
        'leyyo.core.di.call-scope-outside-call',
        `${keyLabel(key)} has the call scope and is read outside a handler call (a field ` +
          'initializer, a singleton at startup); read it in a call through an @Inject accessor',
        {
          key: keyLabel(key),
          hint: 'A call-scoped instance belongs to one handler call; outside a call there is none to give.',
          fix: `Read ${keyLabel(key)} only while a handler runs, through @Inject(${keyLabel(key)}) accessor dep!: ${keyLabel(key)}; or give it the singleton scope if it holds nothing of a call.`,
        },
      );
    }
    return calls;
  }

  /**
   * Bootstrap of the container: resolves every singleton factory (async ones in parallel, each
   * after its dependencies) and creates the eager instances. Failures are collected into one
   * error. With a scope (a loaded unit), only its keys and classes are bootstrapped. Each factory
   * has `options.factoryTimeoutMs` (10 seconds by default) to settle.
   * @throws {DeveloperError} `leyyo.core.di.cycle` when factory dependencies form a cycle.
   * @throws {MultipleError} with one `ProviderError` per failed provider (a
   * `ProviderTimeoutError` for one that ran out of time).
   */
  async init(scope?: InitScope, options: InitOptions = {}): Promise<void> {
    if (options.factoryTimeoutMs !== undefined) {
      this._factoryTimeoutMs = Math.min(Math.max(options.factoryTimeoutMs, 0), MAX_TIMER_MS);
    }
    const inScope = (key: InjectionKey): boolean =>
      scope === undefined ||
      (scope.keys ?? []).some((k) => this._target(k) === key) ||
      (scope.classes ?? []).some((c) => resolveForward(c) === key);
    const factories = [...this._allEntries()]
      .filter(([, entry]) => entry.kind === 'factory' && entry.scope === 'singleton')
      .map(([key]) => key)
      .filter(inScope);
    const edgesOf = (key: InjectionKey): Iterable<InjectionKey> => this._dependencies(key);
    for (const component of stronglyConnected(factories, edgesOf)) {
      const cycle = cycleIn(component, edgesOf);
      if (cycle !== undefined) {
        throw cycleError(cycle, this._kindOf);
      }
    }
    const results = await Promise.allSettled(factories.map((key) => this._resolveAsync(key)));
    const errors = [
      ...new Set(results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []))),
    ];
    if (errors.length > 0) {
      throw MultipleError.of(errors, 'Providers could not be resolved', { count: errors.length });
    }
    for (const key of this._eagerKeys().filter(inScope)) {
      this.get(key);
    }
  }

  /**
   * Hides the targets of a unit that failed to load: lookups no longer find them.
   * @internal
   */
  private _hide(targets: readonly object[]): void {
    this._discovered.clear();
    for (const target of targets) {
      this._hidden.add(resolveForward(target));
    }
  }

  /**
   * Makes hidden targets visible again (a unit loads again).
   * @internal
   */
  private _reveal(targets: readonly object[]): void {
    this._discovered.clear();
    for (const target of targets) {
      this._hidden.delete(resolveForward(target));
    }
  }

  /**
   * Drops the providers and instances of the keys (a unit that failed to load).
   * @internal
   */
  private _forget(keys: readonly KeyRef[]): void {
    this._discovered.clear();
    for (const key of keys) {
      const target = this._target(key);
      this._providers.delete(target);
      this._instances.delete(target);
      this._pending.delete(target);
      this._failed.delete(target);
      this._edges.delete(target);
    }
  }

  /**
   * `@Injectable` classes this container sees that carry `def` (e.g. a lifecycle hook), each once:
   * a class replaced by an `@Overrider` that carries `def` too (by inheritance) is left out, so a
   * host mounts it once, as the overrider the container builds for it (01a-13). The overrider
   * keeps the FQN of its target (`getFqn`).
   */
  classesBy(def: Parameters<typeof registry.classesBy>[0]): AnyClass[] {
    const found = registry
      .classesBy(def)
      .filter((cls) => this._sees(cls) && injectableOptions(cls) !== undefined);
    const present = new Set(found);
    return found.filter((cls) => {
      const latest = resolveForward(cls);
      return latest === cls || !present.has(latest);
    });
  }

  /**
   * Orders keys so that every key comes after the keys it depends on, directly or through other
   * keys. Keys in a dependency cycle (allowed through lazy `@Inject` accessors) keep their order.
   */
  order<K extends InjectionKey>(keys: readonly K[]): K[] {
    const closure: InjectionKey[] = [];
    const seen = new Set<InjectionKey>();
    const queue = keys.map((k) => this._target(k));
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      closure.push(key);
      queue.push(...this._dependencies(key));
    }
    const wanted = new Set<InjectionKey>(keys);
    return stronglyConnected(closure, (k) => this._dependencies(k))
      .flat()
      .filter((k): k is K => wanted.has(k));
  }

  /**
   * Replaces the provider of `key` in a test; works after the lock too. A created instance of the
   * key is dropped. Only for tests.
   */
  $testOverride<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void {
    const target = this._target(key);
    this._overrides.set(target, normalize(provider));
    this._instances.delete(target);
    this._pending.delete(target);
    this._failed.delete(target);
  }

  /** Forgets every provider, override and instance and unlocks the container. Only for tests. */
  $testReset(): void {
    this._discovered.clear();
    this._hidden.clear();
    this._providers.clear();
    this._overrides.clear();
    this._instances.clear();
    this._pending.clear();
    this._failed.clear();
    this._waits.clear();
    this._edges.clear();
    this._resolving.length = 0;
    this._isLocked = false;
  }

  private _target<T>(key: KeyRef<T>): InjectionKey<T> {
    return resolveForward(resolveKey(key));
  }

  private _sees(cls: AnyClass): boolean {
    const target = resolveForward(cls);
    return (
      !this._hidden.has(target) &&
      (this._classes === undefined || this._classes(target) || this._admitted.has(target))
    );
  }

  /** What a key is provided by (`class`, `factory`, ...), for the fix of a cycle. */
  private readonly _kindOf = (key: InjectionKey): Entry['kind'] | undefined =>
    this._entryOf(this._target(key))?.kind;

  private _entryOf(key: InjectionKey): Entry | undefined {
    if (this._hidden.has(key)) {
      return undefined;
    }
    const given = this._overrides.get(key) ?? this._providers.get(key);
    if (given !== undefined) {
      return given;
    }
    const known = this._discovered.get(key);
    if (known !== undefined) {
      return known;
    }
    const found = this._discover(key);
    if (found !== undefined && this._isLocked) {
      this._discovered.set(key, found);
    }
    return found;
  }

  private _allEntries(): Map<InjectionKey, Entry> {
    const all = new Map(this._providers);
    for (const [key, entry] of this._overrides) {
      all.set(key, entry);
    }
    return all;
  }

  /** Entry of an `@Injectable` class, or an alias to the class that provides an abstract key. */
  private _discover(key: InjectionKey): Entry | undefined {
    if (typeof key !== 'function') {
      return undefined;
    }
    const own = this._sees(key) ? injectableOptions(key) : undefined;
    if (own !== undefined) {
      return {
        kind: 'class',
        cls: () => key as unknown as ConcreteType,
        scope: own.scope ?? 'singleton',
        eager: own.eager ?? false,
      };
    }
    const implementations = registry
      .classesBy(injectableDef)
      .filter((cls) => this._sees(cls))
      .filter((cls) => {
        const provide = injectableOptions(cls)?.provide;
        return provide !== undefined && resolveForward(provide) === key;
      });
    if (implementations.length > 1) {
      throw new DeveloperError(
        'leyyo.core.di.duplicate-provider',
        `${keyLabel(key)} is provided by more than one class: ${implementations
          .map((c) => keyLabel(c))
          .join(', ')}`,
        {
          key: keyLabel(key),
          providers: implementations.map((c) => keyLabel(c)),
          hint: '@Injectable({ provide }) registers a class under another key; two classes under one key would leave it unclear which wins.',
          fix: `Keep provide: ${keyLabel(key)} on one class; give the others their own key, or create a second instance with fork(...).`,
        },
      );
    }
    const [implementation] = implementations;
    return implementation === undefined ? undefined : { kind: 'alias', target: implementation };
  }

  private _eagerKeys(): InjectionKey[] {
    const explicit = [...this._allEntries()]
      .filter(([, entry]) => entry.kind === 'class' && entry.eager && entry.scope === 'singleton')
      .map(([key]) => key);
    const decorated = registry
      .classesBy(injectableDef)
      .filter((cls) => this._sees(cls))
      .filter((cls) => {
        const options = injectableOptions(cls);
        return options?.eager === true && (options.scope ?? 'singleton') === 'singleton';
      });
    return this.order([...explicit, ...decorated]);
  }

  /**
   * Walks from the entry points (the created instances, the host and policy classes) along the
   * declared dependencies and checks that the key of every `@Inject` accessor on the way has a
   * provider. An `@Injectable` class that no entry point reaches is left alone, like a provider of
   * a Nest module nothing imports: a library may ship one whose key only its users provide.
   * @throws {DeveloperError} `leyyo.core.di.no-provider`
   */
  private _checkAccessors(): void {
    const [first] = this._missingAccessors();
    if (first !== undefined) {
      throw first;
    }
  }

  /** See `ContainerLeyyo.missingAccessors`. */
  private _missingAccessors(): DeveloperError[] {
    const missing: DeveloperError[] = [];
    const seen = new Set<InjectionKey>();
    const queue = [
      ...this._instances.keys(),
      ...this._eagerKeys(),
      ...this._entryPoints(),
      ...(this._isStrict ? this._seenClasses() : []),
    ];
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const entry = this._entryOf(key);
      for (const point of entry?.kind === 'class' ? injectionsOf(entry.cls()) : []) {
        const target = this._target(point.key);
        if (this._entryOf(target) === undefined) {
          const accessor = `${keyLabel(key)}.${point.member}`;
          const file = this._fileOf(key);
          missing.push(
            new DeveloperError(
              'leyyo.core.di.no-provider',
              `No provider for ${keyLabel(target)}, required by the @Inject accessor ${accessor}${file === undefined ? '' : ` (${file})`}`,
              {
                key: keyLabel(target),
                requiredBy: keyLabel(key),
                accessor,
                ...(file === undefined ? {} : { file, where: file }),
                hint: this._isStrict
                  ? 'A strict container checks the @Inject accessors of every class it sees at the start, so a dependency the test did not give fails the start instead of the real class running.'
                  : 'An @Inject accessor reads its key on first use; the start checks that every accessor reached from the created instances, the controllers and the policies has a provider, so a missing one fails the start instead of a call.',
                fix: `Mark the class @Injectable(), or provide the key before start:\ncontainer.provide(${keyLabel(target)}, { useValue: ... })  // or useClass / useFactory\nCheck that the file defining it is imported somewhere, or remove the accessor ${point.member} from ${keyLabel(key)}.`,
              },
            ),
          );
        }
      }
      queue.push(...this._dependencies(key));
    }
    return missing;
  }

  /** Every `@Injectable` class this container sees, for the checks of a strict container. */
  private _seenClasses(): InjectionKey[] {
    return registry
      .classesBy(injectableDef)
      .filter((cls) => this._sees(cls))
      .map((cls) => this._target(cls));
  }

  /**
   * In a strict container, the `inject()` reads `leyyo extract` recorded for the classes it sees that
   * have no provider: the first fails the start, naming the class that reads it (nvl-1036).
   * @throws {DeveloperError} `leyyo.core.di.no-provider`
   */
  private _checkReads(
    injectsOf: (cls: AnyClass) => readonly KeyRef[],
    whereOf?: (owner: AnyClass, target: InjectionKey) => string | undefined,
  ): void {
    for (const key of this._seenClasses()) {
      const entry = this._entryOf(key);
      if (entry?.kind !== 'class') {
        continue;
      }
      const cls = entry.cls();
      for (const dep of injectsOf(cls)) {
        const target = this._target(dep);
        if (this._entryOf(target) !== undefined) {
          continue;
        }
        const where = whereOf?.(cls, target) ?? this._fileOf(key);
        throw new DeveloperError(
          'leyyo.core.di.no-provider',
          `No provider for ${keyLabel(target)}, required by inject() in ${keyLabel(key)}${where === undefined ? '' : ` (${where})`}`,
          {
            key: keyLabel(target),
            requiredBy: keyLabel(key),
            ...(where === undefined ? {} : { where }),
            hint: 'A strict container checks the inject() reads of every class it sees at the start, so a dependency the test did not give fails the start instead of the real class running.',
            fix: `List the class in classes, or give it before the start:\ncontainer.provide(${keyLabel(target)}, { useValue: ... })  // or useClass / useFactory`,
          },
        );
      }
    }
  }

  /** The host classes (`@Controller`...) and the policies this container sees: what calls reach. */
  private _entryPoints(): InjectionKey[] {
    return registry
      .definitions()
      .filter((def) => def.category === 'host' || def.category === 'policy')
      .flatMap((def) => registry.classesBy(def))
      .filter((cls) => this._sees(cls) && injectableOptions(cls) !== undefined)
      .map((cls) => this._target(cls));
  }

  /**
   * The line where the class of `key` was defined, as `@Injectable` or `@Inject` recorded it on a
   * developer machine (common-1720); `undefined` for a token, a value or on a server.
   */
  private _fileOf(key: InjectionKey): string | undefined {
    const entry = this._entryOf(key);
    return entry?.kind === 'class' ? classSources.fileOf(entry.cls()) : undefined;
  }

  /** See `ContainerLeyyo.checkCycles`. */
  private _checkCycles(
    injectsOf: (cls: AnyClass) => readonly KeyRef[],
    whereOf?: (owner: AnyClass, target: InjectionKey) => string | undefined,
  ): void {
    if (this._isStrict) {
      this._checkReads(injectsOf, whereOf);
    }
    const keys = new Set<InjectionKey>(this._allEntries().keys());
    for (const cls of registry.classesBy(injectableDef)) {
      if (this._sees(cls)) {
        keys.add(this._target(cls));
      }
    }
    const edgesOf = (key: InjectionKey): InjectionKey[] => {
      const entry = this._entryOf(key);
      switch (entry?.kind) {
        case 'factory':
          return entry.deps.map((d) => this._target(d));
        case 'alias':
          return [entry.target];
        case 'class':
          return injectsOf(entry.cls()).map((d) => this._target(d));
        case 'value':
        case undefined:
          return [];
      }
    };
    const order = [...keys];
    for (const component of stronglyConnected(order, edgesOf)) {
      const entry = this._entryInto(component, order, edgesOf);
      const start =
        entry === undefined ? component : [entry, ...component.filter((k) => k !== entry)];
      const cycle = cycleIn(start, edgesOf);
      if (cycle !== undefined) {
        const named = entry === undefined ? cycle : rotated(cycle, entry);
        throw cycleError(named, this._kindOf, (owner, target) => {
          const found = this._entryOf(owner);
          return found?.kind === 'class' ? whereOf?.(found.cls(), target) : undefined;
        });
      }
    }
  }

  /**
   * The first member of `component` that a key outside it needs (by `inject()` or an `@Inject`
   * accessor), in the order of `keys`: the class a call reaches the cycle through, so the start
   * names the cycle as the first call that creates it would; `undefined` when nothing outside
   * needs it.
   */
  private _entryInto(
    component: readonly InjectionKey[],
    keys: readonly InjectionKey[],
    edgesOf: (key: InjectionKey) => readonly InjectionKey[],
  ): InjectionKey | undefined {
    if (component.length < 2) {
      return undefined;
    }
    const members = new Set(component);
    // The controllers and policies first: a call reaches the cycle through them, also when they
    // are no entry of the container yet and take the class with an @Inject accessor (common-1868).
    for (const key of [...this._entryPoints(), ...keys]) {
      if (members.has(key)) {
        continue;
      }
      const accessors =
        typeof key === 'function' ? injectionsOf(key).map((p) => this._target(p.key)) : [];
      const needed = [...edgesOf(key), ...this._dependencies(key), ...accessors].find((k) =>
        members.has(k),
      );
      if (needed !== undefined) {
        return needed;
      }
    }
    return undefined;
  }

  private _addEdge(from: InjectionKey, to: InjectionKey): void {
    const set = this._edges.get(from) ?? new Set();
    set.add(to);
    this._edges.set(from, set);
  }

  /** Dependencies of a key: declared ones (factory deps, `@Inject` accessors) and recorded ones. */
  private _dependencies(key: InjectionKey): InjectionKey[] {
    const deps = new Set(this._edges.get(key));
    const entry = this._entryOf(key);
    switch (entry?.kind) {
      case 'factory':
        for (const dep of entry.deps) {
          deps.add(this._target(dep));
        }
        break;
      case 'alias':
        deps.add(entry.target);
        break;
      case 'class':
        for (const point of injectionsOf(entry.cls())) {
          deps.add(this._target(point.key));
        }
        break;
      case 'value':
      case undefined:
        break;
    }
    return [...deps];
  }

  private _store(key: InjectionKey, value: unknown): void {
    this._instances.set(key, value);
  }

  /** The scope of a key, following aliases; values are singletons. */
  private _scopeOf(key: InjectionKey): Scope {
    const seen = new Set<InjectionKey>();
    let entry = this._entryOf(key);
    while (entry?.kind === 'alias' && !seen.has(entry.target)) {
      seen.add(entry.target);
      entry = this._entryOf(entry.target);
    }
    return entry === undefined || entry.kind === 'value' || entry.kind === 'alias'
      ? 'singleton'
      : entry.scope;
  }

  /** Marks the container that made an instance, so `inject()` in it finds this container. */
  private _own(value: unknown): void {
    if (typeof value === 'object' && value !== null) {
      owners.set(value, this);
    }
  }

  private _create(key: InjectionKey, entry: Entry): unknown {
    if (entry.kind === 'value') {
      return entry.value;
    }
    const at = this._resolving.indexOf(key);
    if (at >= 0) {
      throw cycleError([...this._resolving.slice(at), key], this._kindOf);
    }
    this._resolving.push(key);
    const isCreating = entry.kind === 'class' || entry.kind === 'factory';
    if (isCreating) {
      creating++;
    }
    try {
      return this._make(key, entry);
    } finally {
      if (isCreating) {
        creating--;
      }
      this._resolving.pop();
    }
  }

  private _make(key: InjectionKey, entry: Exclude<Entry, { kind: 'value' }>): unknown {
    switch (entry.kind) {
      case 'alias': {
        this._addEdge(key, entry.target);
        const value = this.get(entry.target);
        // Kept only for a singleton target; a transient or call-scoped one is asked every time.
        if (this._scopeOf(entry.target) === 'singleton') {
          this._store(key, value);
        }
        return value;
      }
      case 'class':
        return this._construct(key, entry.cls(), entry.scope);
      case 'factory':
        return this._callFactory(key, entry);
    }
  }

  private _construct(key: InjectionKey, cls: ConcreteType, scope: Scope): unknown {
    const target = resolveForward(cls);
    if (target.length > 0) {
      throw new DeveloperError(
        'leyyo.core.di.constructor-params',
        `${keyLabel(target)} is created by the container, so its constructor cannot take parameters; ` +
          'use @Inject accessors or inject() instead',
        {
          key: keyLabel(target),
          hint: 'The container creates classes with new and no arguments; dependencies come from inject() or @Inject accessors.',
          fix: `Remove the constructor parameters of ${keyLabel(target)}:\nreadonly db = inject(Db);  // resolved at once\n@Inject(Db) accessor db!: Db;  // resolved on first use\nor provide it with useFactory and deps.`,
        },
      );
    }
    const deprecation = deprecationMarks.ofClass(target);
    if (deprecation !== undefined) {
      deprecationMarks.warn(target, undefined, deprecation);
    }
    constructions.push({ container: this, key });
    let instance: unknown;
    try {
      instance = new target();
    } finally {
      constructions.pop();
    }
    if (typeof instance === 'object' && instance !== null) {
      owners.set(instance, this);
    }
    if (scope === 'singleton') {
      this._store(key, instance);
    } else if (scope === 'call') {
      this._callInstancesFor(key).add(key, instance);
    }
    return instance;
  }

  private _callFactory(key: InjectionKey, entry: Extract<Entry, { kind: 'factory' }>): unknown {
    if (this._failed.has(key)) {
      throw this._failed.get(key);
    }
    if (this._pending.has(key)) {
      throw notReady(key);
    }
    const args = entry.deps.map((dep) => {
      const target = this._target(dep);
      this._checkCapture(key, target);
      this._addEdge(key, target);
      return this.get(target);
    });
    const result = this._runFactory(key, entry, args);
    if (!isThenable(result)) {
      this._own(result);
      if (entry.scope === 'singleton') {
        this._store(key, result);
      } else if (entry.scope === 'call') {
        this._callInstancesFor(key).add(key, result);
      }
      return result;
    }
    if (entry.scope !== 'singleton') {
      throw new DeveloperError(
        'leyyo.core.di.async-transient',
        `${keyLabel(key)} is ${entry.scope} but its factory is async; async providers are singletons`,
        {
          key: keyLabel(key),
          hint: 'Async factories are resolved once at bootstrap; a value made per lookup or per call cannot wait for a promise.',
          fix: `Drop scope: '${entry.scope}' from the provider of ${keyLabel(key)}, or make its factory synchronous (await the async part in a singleton it depends on).`,
        },
      );
    }
    const pending = this._withinTime(key, result).then(
      (value) => {
        this._own(value);
        this._store(key, value);
        return value;
      },
      (e: unknown) => {
        throw this._fail(
          key,
          e instanceof ProviderTimeoutError
            ? e
            : ProviderError.from(e, { provider: keyLabel(key) }),
        );
      },
    );
    // The bootstrap reports the failure; keep it from being an unhandled rejection meanwhile.
    pending.catch(() => undefined);
    this._pending.set(key, pending);
    throw notReady(key);
  }

  /**
   * Calls a factory as the construction of its key, so an `inject()` it makes (synchronously) is
   * charged to the factory, not to a class whose construction is under way around it.
   */
  private _runFactory(
    key: InjectionKey,
    entry: Extract<Entry, { kind: 'factory' }>,
    args: readonly unknown[],
  ): unknown {
    constructions.push({ container: this, key });
    try {
      return entry.factory(...args);
    } finally {
      constructions.pop();
    }
  }

  /** Keeps the error of a failed async factory instead of its pending promise; returns it. */
  private _fail(key: InjectionKey, error: unknown): unknown {
    this._pending.delete(key);
    this._failed.set(key, error);
    return error;
  }

  /**
   * Waits for the pending async factory `target` on behalf of the async factory `owner`.
   * @throws {DeveloperError} `leyyo.core.di.cycle` when `target` waits, directly or through
   * others, for `owner`.
   */
  private async _awaitPending(
    owner: InjectionKey | undefined,
    target: InjectionKey,
    pending: Promise<unknown>,
  ): Promise<unknown> {
    if (owner === undefined || owner === target) {
      return pending;
    }
    const path = this._waitPath(target, owner);
    if (path !== undefined) {
      throw cycleError([owner, ...path], this._kindOf);
    }
    const waits = this._waits.get(owner) ?? new Set();
    waits.add(target);
    this._waits.set(owner, waits);
    try {
      return await pending;
    } finally {
      waits.delete(target);
    }
  }

  /** The keys from `from` to `to` along the waits of async factories, or `undefined`. */
  private _waitPath(from: InjectionKey, to: InjectionKey): InjectionKey[] | undefined {
    const seen = new Set<InjectionKey>();
    const walk = (key: InjectionKey): InjectionKey[] | undefined => {
      if (key === to) {
        return [key];
      }
      if (seen.has(key)) {
        return undefined;
      }
      seen.add(key);
      for (const next of this._waits.get(key) ?? []) {
        const rest = walk(next);
        if (rest !== undefined) {
          return [key, ...rest];
        }
      }
      return undefined;
    };
    return walk(from);
  }

  /**
   * The value of a factory, or a `ProviderTimeoutError` once its time limit passed; a factory
   * that never settles cannot hold the start. Its late value is never stored: it is disposed
   * when it arrives (`_disposeLate`), so a client that connected too late leaves no open socket.
   */
  private async _withinTime(key: InjectionKey, result: unknown): Promise<unknown> {
    if (!isThenable(result)) {
      return result;
    }
    const timeoutMs = this._factoryTimeoutMs;
    const value = Promise.resolve(result);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new ProviderTimeoutError({ provider: keyLabel(key), timeoutMs }));
        // The factory's own failure was reported by the race; only a late value is handled.
        value.then((late) => this._disposeLate(key, late)).catch(() => undefined);
      }, timeoutMs);
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void } | undefined)?.unref?.();
    });
    try {
      return await Promise.race([value, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Disposes the value of an async factory that settled after its time limit: it is never stored
   * or handed out, so nothing else would close it. A value with `Symbol.asyncDispose` or
   * `Symbol.dispose` (explicit resource management) is disposed; any other value is only logged.
   * Never throws.
   */
  private async _disposeLate(key: InjectionKey, late: unknown): Promise<void> {
    const { logger } = await import('../log/logger.ts');
    const log = logger.named('leyyo.core.Container');
    const provider = keyLabel(key);
    const dispose = disposerOf(late);
    if (dispose === undefined) {
      log.warn('async provider settled after its time limit; its value is dropped', { provider });
      return;
    }
    try {
      await dispose();
      log.warn('async provider settled after its time limit; its value is disposed', { provider });
    } catch (e) {
      log.warn('late async provider value could not be disposed', e, { provider });
    }
  }

  /**
   * Resolves a key at bootstrap, waiting for the async factories it reaches: through factory deps,
   * and through classes whose `inject()` reads one (found when their construction meets it, then
   * the construction is tried again once it is resolved). `owner` is the async factory this runs
   * for, so a loop of waits is a cycle.
   */
  private async _resolveAsync(key: InjectionKey, owner?: InjectionKey): Promise<unknown> {
    if (this._instances.has(key)) {
      return this._instances.get(key);
    }
    if (this._failed.has(key)) {
      throw this._failed.get(key);
    }
    const entry = this._entryOf(key);
    // Only an async singleton waits here; any other scope takes the synchronous path, which keeps
    // its scope (and refuses an async factory that is not a singleton).
    if (entry?.kind !== 'factory' || entry.scope !== 'singleton') {
      return this._getWaiting(key, owner);
    }
    let pending = this._pending.get(key);
    if (pending === undefined) {
      pending = (async () => {
        const args = await Promise.all(
          entry.deps.map((dep) => {
            const target = this._target(dep);
            this._checkCapture(key, target);
            this._addEdge(key, target);
            return this._resolveAsync(target, key);
          }),
        );
        try {
          const value = await this._withinTime(key, this._runFactory(key, entry, args));
          this._own(value);
          this._store(key, value);
          return value;
        } catch (e) {
          throw e instanceof ProviderTimeoutError
            ? e
            : ProviderError.from(e, { provider: keyLabel(key) });
        }
      })().catch((e: unknown) => {
        throw this._fail(key, e);
      });
      this._pending.set(key, pending);
    }
    return this._awaitPending(owner, key, pending);
  }

  /**
   * `get(key)` at bootstrap: an async factory its construction reads with `inject()` (or a sync
   * factory that turned out async) is awaited, then the construction runs again.
   */
  private async _getWaiting(key: InjectionKey, owner: InjectionKey | undefined): Promise<unknown> {
    for (;;) {
      try {
        return this.get(key);
      } catch (e) {
        const waiting = notReadyKeys.get(e as object);
        const pending = waiting === undefined ? undefined : this._pending.get(waiting);
        if (waiting === undefined || pending === undefined) {
          throw e;
        }
        await this._awaitPending(owner ?? key, waiting, pending);
      }
    }
  }
}

/** The dispose function of a value (`Symbol.asyncDispose`, else `Symbol.dispose`), bound to it. */
function disposerOf(value: unknown): (() => unknown) | undefined {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null) {
    return undefined;
  }
  const target = value as Partial<Record<symbol, unknown>>;
  const dispose = target[Symbol.asyncDispose] ?? target[Symbol.dispose];
  return typeof dispose === 'function' ? () => (dispose as () => unknown).call(value) : undefined;
}

function normalize<T>(provider: ProviderSpec<T>): Entry {
  if ('useValue' in provider) {
    return { kind: 'value', value: provider.useValue };
  }
  if ('useClass' in provider) {
    const ref = provider.useClass;
    return {
      kind: 'class',
      cls: () => (isLazyRef(ref) ? ref.get() : ref),
      // Without a scope of its own the provider takes the class's (`@Injectable({ scope })`), so
      // a call-scoped class is never shared; a lazy reference is read later, so it stays a singleton.
      scope:
        provider.scope ??
        (isLazyRef(ref) ? undefined : injectableOptions(ref)?.scope) ??
        'singleton',
      eager: provider.eager ?? false,
    };
  }
  return {
    kind: 'factory',
    factory: provider.useFactory as (...deps: unknown[]) => unknown,
    deps: provider.deps ?? [],
    scope: provider.scope ?? 'singleton',
  };
}

/** Whether an entry creates one instance per handler call. */
function isCall(entry: Entry | undefined): boolean {
  return entry !== undefined && 'scope' in entry && entry.scope === 'call';
}

/**
 * The developer error of a dependency cycle. The fix depends on what the keys are: a class breaks
 * the cycle with a lazy `@Inject` accessor, a factory (whose deps are all resolved before it runs)
 * by reading the other key when its value is used instead of listing it in its deps.
 * @param cycle The keys of the cycle, the first one again at its end.
 * @param kindOf What each key of the cycle is provided by (`class`, `factory`, ...).
 */
/** `cycle` (its first key again at its end) started at `start`, when it holds it. */
function rotated(cycle: readonly InjectionKey[], start: InjectionKey): readonly InjectionKey[] {
  const ring = cycle.slice(0, -1);
  const at = ring.indexOf(start);
  if (at <= 0) {
    return cycle;
  }
  const turned = [...ring.slice(at), ...ring.slice(0, at)];
  return [...turned, start];
}

/**
 * The name the code of a fix writes for a key: the class name, as it is imported where the fix
 * goes (`OrdersService`, never its FQN, which does not compile there); a token by its label.
 */
function codeNameOf(key: InjectionKey): string {
  return typeof key === 'function' && key.name !== '' ? key.name : keyLabel(key);
}

function cycleError(
  cycle: readonly InjectionKey[],
  kindOf: (key: InjectionKey) => Entry['kind'] | undefined,
  whereOf?: (owner: InjectionKey, target: InjectionKey) => string | undefined,
): DeveloperError {
  const chain = cycle.map((k) => keyLabel(k));
  // The cycle ends with its first key again; each key needs the one after it.
  const links = cycle.slice(0, -1).map((key, index) => {
    const next = cycle[index + 1] ?? key;
    return { key, next, owner: codeNameOf(key), other: codeNameOf(next) };
  });
  const classLink = links.find((l) => kindOf(l.key) === 'class');
  if (classLink !== undefined || links.every((l) => kindOf(l.key) !== 'factory')) {
    const last = links.at(-1);
    const owner = classLink?.owner ?? last?.owner ?? '';
    const other = classLink?.other ?? last?.other ?? '';
    const where = classLink === undefined ? undefined : whereOf?.(classLink.key, classLink.next);
    return new DeveloperError(
      'leyyo.core.di.cycle',
      `Dependency cycle: ${chain.join(' → ')}; break it with a lazy @Inject accessor`,
      {
        chain,
        ...(where === undefined ? {} : { where }),
        hint: 'Each class needs the other to be created first, so neither can be; a lazy accessor reads its dependency on first use, after both exist.',
        fix: `In one of the classes (${owner}), take the other as a lazy accessor instead of a constructor-time value:\n@Inject(${other}) accessor other!: ${other};\n(@Inject(lazyRef(() => ${other})) on both sides when their files import each other), or move what both use into a third class.`,
      },
    );
  }
  const link = links.find((l) => kindOf(l.key) === 'factory') ?? links[0];
  const owner = link?.owner ?? '';
  const other = link?.other ?? '';
  return new DeveloperError(
    'leyyo.core.di.cycle',
    `Dependency cycle: ${chain.join(' → ')}; break it by reading one dependency when it is used`,
    {
      chain,
      hint: 'A factory runs only after every key of its deps is resolved, so factories that list each other in their deps can never run; an @Inject accessor does not help them, as a factory has no fields.',
      fix: `Remove ${other} from the deps of the factory of ${owner} and read it when its value is used, after both exist:\ncontainer.provide(${owner}, { useFactory: () => create(() => container.get(${other})) });\nor move what both use into a third provider listed in the deps of both.`,
    },
  );
}

/** The key each `not-ready` error is about, so the bootstrap can wait for it. */
const notReadyKeys = new WeakMap<object, InjectionKey>();

function notReady(key: InjectionKey): DeveloperError {
  const error = new DeveloperError(
    'leyyo.core.di.not-ready',
    `${keyLabel(key)} is an async provider and is not resolved yet; it is resolved at bootstrap`,
    {
      key: keyLabel(key),
      hint: 'An async factory has its value only after the container bootstraps; reading it earlier finds a promise still pending.',
      fix: `Read ${keyLabel(key)} after lifecycle.start() (in a handler or an @OnReady hook), or list it in the deps of the factory that needs it, so bootstrap resolves it first.`,
    },
  );
  notReadyKeys.set(error, key);
  return error;
}

/**
 * Resolves a dependency while the container constructs a class: for field initializers,
 * e.g. `readonly db = inject(Db)`. The dependency is resolved at once (not lazily).
 * @throws {DeveloperError} `leyyo.core.di.no-context` outside a construction by a container.
 */
export function inject<T>(key: KeyRef<T>): T {
  const current = constructions.at(-1);
  if (current === undefined) {
    throw new DeveloperError(
      'leyyo.core.di.no-context',
      'inject() can only be used while the container creates an instance (in field initializers)',
      {
        hint: 'inject() records the dependency of the class being constructed; outside a construction there is none.',
        fix: 'Use it as a field initializer of a class the container creates: readonly db = inject(Db);\nElsewhere use container.get(Db) or an @Inject(Db) accessor.',
      },
    );
  }
  return current.container.$leyyo.injectFor(current.key, key);
}

const CONTAINER_KEY = Symbol.for('leyyo.core.container');

/** The process-wide container; kept on globalThis, so a module reloaded in a test finds it again. */
export const container: Container = ((globalThis as Record<symbol, Container | undefined>)[
  CONTAINER_KEY
] ??= new Container());

/**
 * The container that created the instance; instances created with `new` use the global one.
 * A host of a package (a broker, a queue, an HTTP server) takes its handler classes from the
 * container of the application it runs in, not from the whole process:
 * `containerOf(this).classesBy(listenerDef)` in its hook, so a test application with its own
 * `classes` starts only its own handlers.
 */
export function containerOf(instance: object): Container {
  return owners.get(instance) ?? container;
}

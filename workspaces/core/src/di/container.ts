import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { builtin } from '../registry/builtins.ts';
import { peekFqn } from '../registry/fqn.ts';
import { resolveForward } from '../registry/forward.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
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

/** A key or a lazy reference to one. */
export type KeyRef<T = unknown> = InjectionKey<T> | LazyRef<InjectionKey<T>>;

/**
 * How long an instance lives: `singleton` (one per container, the default) or `transient` (a new
 * one for every lookup). There is no request scope; per-request data lives in the ASL context.
 */
export type Scope = 'singleton' | 'transient';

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

/** Options of a container. */
export interface ContainerOptions {
  /**
   * Restricts which `@Injectable` classes the container sees: a list, or a test for classes that
   * are not defined yet (e.g. loaded later by a unit). By default it sees all of them. Meant for
   * tests and isolated sub-applications.
   */
  readonly classes?: readonly AnyClass[] | ((cls: AnyClass) => boolean);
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

/** A provider failed while it was being resolved. */
@ErrorDef({
  message: 'Provider {{provider}} could not be resolved',
  fqn: 'leyyo.core.ProviderError',
})
export class ProviderError extends BaseError {}

/**
 * Definition of `@Injectable`.
 * @internal
 */
export const injectableDef = builtin('leyyo.core.Injectable', () =>
  registry.define<InjectableOptions | undefined>({
    fqn: 'leyyo.core.Injectable',
    targets: ['class'],
    inherit: 'none',
    category: 'di',
    tags: ['provider'],
    stereotype: 'service',
  }),
);

/** Marks a class as injectable; it is created by the container, lazily unless `eager` is set. */
export const Injectable = injectableDef.factory((options?: InjectableOptions) =>
  injectableDef.decorate(options),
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
 * Options of `@Injectable`; a host class (`@Controller`...) and a policy class (`@Policy`) are
 * injectable without it.
 */
function injectableOptions(cls: AnyClass): InjectableOptions | undefined {
  const entries = registry.decoratorsOf(cls);
  const entry = entries.find((e) => e.def.isA(injectableDef));
  if (entry !== undefined) {
    return (entry.options as InjectableOptions | undefined) ?? {};
  }
  return entries.some(
    (e) => e.kind === 'class' && (e.def.category === 'host' || e.def.category === 'policy'),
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
}

/**
 * Dependency injection container. There is no module encapsulation: every `@Injectable` class is
 * reachable, and every other key is registered with `provide`. Lookups follow forwarding links,
 * so a replaced class resolves to its replacement.
 */
export class Container {
  readonly #classes: ((cls: AnyClass) => boolean) | undefined;
  readonly #providers = new Map<InjectionKey, Entry>();
  readonly #overrides = new Map<InjectionKey, Entry>();
  readonly #instances = new Map<InjectionKey, unknown>();
  readonly #pending = new Map<InjectionKey, Promise<unknown>>();
  /** Dependencies seen at run time (`inject()`, factory deps, aliases). */
  readonly #edges = new Map<InjectionKey, Set<InjectionKey>>();
  readonly #resolving: InjectionKey[] = [];
  /** Targets of units that failed to load; the container acts as if they did not exist. */
  readonly #hidden = new Set<object>();
  #locked = false;
  #view: ContainerLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): ContainerLeyyo {
    this.#view ??= {
      provideLate: (key, provider) => {
        this.#provideLate(key, provider);
      },
      injectFor: (owner, key) => this.#injectFor(owner, key),
      hide: (targets) => {
        this.#hide(targets);
      },
      reveal: (targets) => {
        this.#reveal(targets);
      },
      forget: (keys) => {
        this.#forget(keys);
      },
    };
    return this.#view;
  }

  /** Creates a container; see `ContainerOptions`. */
  constructor(options: ContainerOptions = {}) {
    const { classes } = options;
    if (typeof classes === 'function') {
      this.#classes = classes;
    } else if (classes !== undefined) {
      const set = new Set(classes.map((c) => resolveForward(c)));
      this.#classes = (cls) => set.has(cls);
    }
  }

  /** Whether `lock()` has been called. */
  get isLocked(): boolean {
    return this.#locked;
  }

  /** Called at the lock stage of the lifecycle: `provide` is closed from then on. */
  lock(): void {
    this.#locked = true;
  }

  /**
   * Registers how `key` is provided.
   * @throws {DeveloperError} `leyyo.core.di.locked` after `lock()`;
   * `leyyo.core.di.duplicate-provider` when the key is already provided.
   */
  provide<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void {
    this.#register(key, provider, false);
  }

  /**
   * `provide` for a unit loaded after the lock: only new keys, never a replacement.
   * @internal
   */
  #provideLate<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void {
    this.#register(key, provider, true);
  }

  #register<T>(key: InjectionKey<T>, provider: ProviderSpec<T>, isLate: boolean): void {
    const target = this.#target(key);
    if (this.#locked && !isLate) {
      throw new DeveloperError(
        'leyyo.core.di.locked',
        `Container is locked; ${keyLabel(target)} cannot be provided`,
        { key: keyLabel(target) },
      );
    }
    if (this.#providers.has(target) || this.#discover(target) !== undefined) {
      throw new DeveloperError(
        'leyyo.core.di.duplicate-provider',
        `${keyLabel(target)} is already provided`,
        { key: keyLabel(target) },
      );
    }
    this.#providers.set(target, normalize(provider));
  }

  /** Whether the key can be resolved (provided, or an `@Injectable` class this container sees). */
  has(key: KeyRef): boolean {
    return this.#entryOf(this.#target(key)) !== undefined;
  }

  /** Whether a singleton of the key has already been created. */
  isResolved(key: KeyRef): boolean {
    return this.#instances.has(this.#target(key));
  }

  /**
   * Returns the instance or value of the key, creating it when needed.
   * @throws {DeveloperError} `leyyo.core.di.no-provider`, `leyyo.core.di.cycle`,
   * `leyyo.core.di.not-ready` (an async provider used before bootstrap resolved it).
   */
  get<T>(key: KeyRef<T>): T {
    const target = this.#target(key);
    if (this.#instances.has(target)) {
      return this.#instances.get(target) as T;
    }
    const entry = this.#entryOf(target);
    if (entry === undefined) {
      const requester = this.#resolving.at(-1);
      throw new DeveloperError(
        'leyyo.core.di.no-provider',
        requester === undefined
          ? `No provider for ${keyLabel(target)}`
          : `No provider for ${keyLabel(target)}, required by ${keyLabel(requester)}`,
        {
          key: keyLabel(target),
          ...(requester === undefined ? {} : { requiredBy: keyLabel(requester) }),
        },
      );
    }
    return this.#create(target, entry) as T;
  }

  /**
   * Resolves `key` for the class being constructed (`inject()`), recording the dependency.
   * @internal
   */
  #injectFor<T>(owner: InjectionKey, key: KeyRef<T>): T {
    this.#addEdge(owner, this.#target(key));
    return this.get(key);
  }

  /**
   * Bootstrap of the container: resolves every singleton factory (async ones in parallel, each
   * after its dependencies) and creates the eager instances. Failures are collected into one
   * error. With a scope (a loaded unit), only its keys and classes are bootstrapped.
   * @throws {DeveloperError} `leyyo.core.di.cycle` when factory dependencies form a cycle.
   * @throws {MultipleError} with one `ProviderError` per failed provider.
   */
  async init(scope?: InitScope): Promise<void> {
    const inScope = (key: InjectionKey): boolean =>
      scope === undefined ||
      (scope.keys ?? []).some((k) => this.#target(k) === key) ||
      (scope.classes ?? []).some((c) => resolveForward(c) === key);
    const factories = [...this.#allEntries()]
      .filter(([, entry]) => entry.kind === 'factory' && entry.scope === 'singleton')
      .map(([key]) => key)
      .filter(inScope);
    const edgesOf = (key: InjectionKey): Iterable<InjectionKey> => this.#dependencies(key);
    for (const component of stronglyConnected(factories, edgesOf)) {
      const cycle = cycleIn(component, edgesOf);
      if (cycle !== undefined) {
        throw cycleError(cycle);
      }
    }
    const results = await Promise.allSettled(factories.map((key) => this.#resolveAsync(key)));
    const errors = [
      ...new Set(results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []))),
    ];
    if (errors.length > 0) {
      throw MultipleError.of(errors, 'Providers could not be resolved', { count: errors.length });
    }
    for (const key of this.#eagerKeys().filter(inScope)) {
      this.get(key);
    }
  }

  /**
   * Hides the targets of a unit that failed to load: lookups no longer find them.
   * @internal
   */
  #hide(targets: readonly object[]): void {
    for (const target of targets) {
      this.#hidden.add(resolveForward(target));
    }
  }

  /**
   * Makes hidden targets visible again (a unit loads again).
   * @internal
   */
  #reveal(targets: readonly object[]): void {
    for (const target of targets) {
      this.#hidden.delete(resolveForward(target));
    }
  }

  /**
   * Drops the providers and instances of the keys (a unit that failed to load).
   * @internal
   */
  #forget(keys: readonly KeyRef[]): void {
    for (const key of keys) {
      const target = this.#target(key);
      this.#providers.delete(target);
      this.#instances.delete(target);
      this.#pending.delete(target);
      this.#edges.delete(target);
    }
  }

  /** `@Injectable` classes this container sees that carry `def` (e.g. a lifecycle hook). */
  classesBy(def: Parameters<typeof registry.classesBy>[0]): AnyClass[] {
    return registry
      .classesBy(def)
      .filter((cls) => this.#sees(cls) && injectableOptions(cls) !== undefined);
  }

  /**
   * Orders keys so that every key comes after the keys it depends on, directly or through other
   * keys. Keys in a dependency cycle (allowed through lazy `@Inject` accessors) keep their order.
   */
  order<K extends InjectionKey>(keys: readonly K[]): K[] {
    const closure: InjectionKey[] = [];
    const seen = new Set<InjectionKey>();
    const queue = keys.map((k) => this.#target(k));
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      closure.push(key);
      queue.push(...this.#dependencies(key));
    }
    const wanted = new Set<InjectionKey>(keys);
    return stronglyConnected(closure, (k) => this.#dependencies(k))
      .flat()
      .filter((k): k is K => wanted.has(k));
  }

  /**
   * Replaces the provider of `key` in a test; works after the lock too. A created instance of the
   * key is dropped. Only for tests.
   */
  $testOverride<T>(key: InjectionKey<T>, provider: ProviderSpec<T>): void {
    const target = this.#target(key);
    this.#overrides.set(target, normalize(provider));
    this.#instances.delete(target);
    this.#pending.delete(target);
  }

  /** Forgets every provider, override and instance and unlocks the container. Only for tests. */
  $testReset(): void {
    this.#hidden.clear();
    this.#providers.clear();
    this.#overrides.clear();
    this.#instances.clear();
    this.#pending.clear();
    this.#edges.clear();
    this.#resolving.length = 0;
    this.#locked = false;
  }

  #target<T>(key: KeyRef<T>): InjectionKey<T> {
    return resolveForward(resolveKey(key));
  }

  #sees(cls: AnyClass): boolean {
    const target = resolveForward(cls);
    return !this.#hidden.has(target) && (this.#classes === undefined || this.#classes(target));
  }

  #entryOf(key: InjectionKey): Entry | undefined {
    if (this.#hidden.has(key)) {
      return undefined;
    }
    return this.#overrides.get(key) ?? this.#providers.get(key) ?? this.#discover(key);
  }

  #allEntries(): Map<InjectionKey, Entry> {
    const all = new Map(this.#providers);
    for (const [key, entry] of this.#overrides) {
      all.set(key, entry);
    }
    return all;
  }

  /** Entry of an `@Injectable` class, or an alias to the class that provides an abstract key. */
  #discover(key: InjectionKey): Entry | undefined {
    if (typeof key !== 'function') {
      return undefined;
    }
    const own = this.#sees(key) ? injectableOptions(key) : undefined;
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
      .filter((cls) => this.#sees(cls))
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
        { key: keyLabel(key), providers: implementations.map((c) => keyLabel(c)) },
      );
    }
    const [implementation] = implementations;
    return implementation === undefined ? undefined : { kind: 'alias', target: implementation };
  }

  #eagerKeys(): InjectionKey[] {
    const explicit = [...this.#allEntries()]
      .filter(([, entry]) => entry.kind === 'class' && entry.eager && entry.scope === 'singleton')
      .map(([key]) => key);
    const decorated = registry
      .classesBy(injectableDef)
      .filter((cls) => this.#sees(cls))
      .filter((cls) => {
        const options = injectableOptions(cls);
        return options?.eager === true && (options.scope ?? 'singleton') === 'singleton';
      });
    return this.order([...explicit, ...decorated]);
  }

  #addEdge(from: InjectionKey, to: InjectionKey): void {
    const set = this.#edges.get(from) ?? new Set();
    set.add(to);
    this.#edges.set(from, set);
  }

  /** Dependencies of a key: declared ones (factory deps, `@Inject` accessors) and recorded ones. */
  #dependencies(key: InjectionKey): InjectionKey[] {
    const deps = new Set(this.#edges.get(key));
    const entry = this.#entryOf(key);
    switch (entry?.kind) {
      case 'factory':
        for (const dep of entry.deps) {
          deps.add(this.#target(dep));
        }
        break;
      case 'alias':
        deps.add(entry.target);
        break;
      case 'class':
        for (const point of injectionsOf(entry.cls())) {
          deps.add(this.#target(point.key));
        }
        break;
      case 'value':
      case undefined:
        break;
    }
    return [...deps];
  }

  #store(key: InjectionKey, value: unknown): void {
    this.#instances.set(key, value);
  }

  #create(key: InjectionKey, entry: Entry): unknown {
    if (entry.kind === 'value') {
      return entry.value;
    }
    const at = this.#resolving.indexOf(key);
    if (at >= 0) {
      throw cycleError([...this.#resolving.slice(at), key]);
    }
    this.#resolving.push(key);
    const isCreating = entry.kind === 'class' || entry.kind === 'factory';
    if (isCreating) {
      creating++;
    }
    try {
      return this.#make(key, entry);
    } finally {
      if (isCreating) {
        creating--;
      }
      this.#resolving.pop();
    }
  }

  #make(key: InjectionKey, entry: Exclude<Entry, { kind: 'value' }>): unknown {
    switch (entry.kind) {
      case 'alias': {
        this.#addEdge(key, entry.target);
        const value = this.get(entry.target);
        this.#store(key, value);
        return value;
      }
      case 'class':
        return this.#construct(key, entry.cls(), entry.scope);
      case 'factory':
        return this.#callFactory(key, entry);
    }
  }

  #construct(key: InjectionKey, cls: ConcreteType, scope: Scope): unknown {
    const target = resolveForward(cls);
    if (target.length > 0) {
      throw new DeveloperError(
        'leyyo.core.di.constructor-params',
        `${keyLabel(target)} is created by the container, so its constructor cannot take parameters; ` +
          'use @Inject accessors or inject() instead',
        { key: keyLabel(target) },
      );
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
      this.#store(key, instance);
    }
    return instance;
  }

  #callFactory(key: InjectionKey, entry: Extract<Entry, { kind: 'factory' }>): unknown {
    if (this.#pending.has(key)) {
      throw notReady(key);
    }
    const args = entry.deps.map((dep) => {
      const target = this.#target(dep);
      this.#addEdge(key, target);
      return this.get(target);
    });
    const result = entry.factory(...args);
    if (!isThenable(result)) {
      if (entry.scope === 'singleton') {
        this.#store(key, result);
      }
      return result;
    }
    if (entry.scope === 'transient') {
      throw new DeveloperError(
        'leyyo.core.di.async-transient',
        `${keyLabel(key)} is transient but its factory is async; async providers are singletons`,
        { key: keyLabel(key) },
      );
    }
    const pending = Promise.resolve(result).then(
      (value) => {
        this.#store(key, value);
        return value;
      },
      (e: unknown) => {
        throw ProviderError.from(e, { provider: keyLabel(key) });
      },
    );
    // The bootstrap reports the failure; keep it from being an unhandled rejection meanwhile.
    pending.catch(() => undefined);
    this.#pending.set(key, pending);
    throw notReady(key);
  }

  async #resolveAsync(key: InjectionKey): Promise<unknown> {
    if (this.#instances.has(key)) {
      return this.#instances.get(key);
    }
    const entry = this.#entryOf(key);
    if (entry?.kind !== 'factory') {
      return this.get(key);
    }
    let pending = this.#pending.get(key);
    if (pending === undefined) {
      pending = (async () => {
        const args = await Promise.all(
          entry.deps.map((dep) => {
            const target = this.#target(dep);
            this.#addEdge(key, target);
            return this.#resolveAsync(target);
          }),
        );
        try {
          const value = await entry.factory(...args);
          this.#store(key, value);
          return value;
        } catch (e) {
          throw ProviderError.from(e, { provider: keyLabel(key) });
        }
      })();
      this.#pending.set(key, pending);
    }
    return pending;
  }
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
      scope: provider.scope ?? 'singleton',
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

function cycleError(cycle: readonly InjectionKey[]): DeveloperError {
  const chain = cycle.map((k) => keyLabel(k));
  return new DeveloperError(
    'leyyo.core.di.cycle',
    `Dependency cycle: ${chain.join(' → ')}; break it with a lazy @Inject accessor`,
    { chain },
  );
}

function notReady(key: InjectionKey): DeveloperError {
  return new DeveloperError(
    'leyyo.core.di.not-ready',
    `${keyLabel(key)} is an async provider and is not resolved yet; it is resolved at bootstrap`,
    { key: keyLabel(key) },
  );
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
 * @internal
 */
export function containerOf(instance: object): Container {
  return owners.get(instance) ?? container;
}

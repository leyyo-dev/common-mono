import { stereotypes } from '../registry/stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import type { RootLogger } from '../log/logger.ts';
import { attachGuard } from './attach-guard.ts';

/**
 * The areas Leyyo defines (or will), each with its own abstract provider class; an application or
 * a third-party package may define more with `provider.defineArea`.
 */
export const BUILTIN_PROVIDER_AREAS: readonly string[] = Object.freeze([
  'log-writer',
  'log-schema',
  'http-server',
  'http-client',
  'ws',
  'api-doc',
  'grpc-server',
  'grpc-client',
]);

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Base of every provider: what runs the application (an HTTP framework, a WebSocket server) or
 * does a local job for it (a log writer, a log schema). Each area has its own abstract subclass
 * (`LogWriterProvider`, ...), defined with `provider.defineArea`. A provider is never created with
 * `new`: `XProvider.create(name?)` gives its setup, whose `attach()` creates it and adds it to the
 * pool. Remote systems (databases, caches, brokers...) are not providers.
 */
export abstract class Provider<N = unknown> {
  /** The area, e.g. `log-writer`, `http-server`. */
  abstract readonly area: string;
  /** The technology, e.g. `pino`, `fastify`. */
  readonly tech: string;
  /** Unique within the area; the technology by default (`default` in an area with several). */
  readonly name: string;
  /** The library's object, for what it can do beyond Leyyo. */
  abstract readonly native: N;

  /**
   * Takes the technology and the name the setup was given; only the setup creates providers.
   * @throws {DeveloperError} `leyyo.core.provider.invalid-name` for a name that is not kebab-case.
   */
  protected constructor(tech: string, name?: string) {
    const label = name ?? tech;
    if (!KEBAB.test(tech) || !KEBAB.test(label)) {
      throw new DeveloperError(
        'leyyo.core.provider.invalid-name',
        `Provider technology and name must be kebab-case: ${tech}, ${label}`,
        {
          tech,
          name: label,
          hint: 'Provider names are part of labels and lookups (provider.get(Class, name)); kebab-case keeps them one form everywhere.',
          fix: "Give the setup a kebab-case name, e.g. XProvider.named('orders-admin'); a provider class passes a kebab-case technology to super(tech, name).",
        },
      );
    }
    this.tech = tech;
    this.name = label;
  }

  /**
   * The setup of a provider with a name: `FastifyProvider.named('admin').http({ ... })`; the same
   * as `create(name)`. Without a name a provider is set up with `create()`.
   */
  static named<S>(this: { create(name?: string): S }, name: string): S {
    return this.create(name);
  }

  /** `tech`, or `tech:name` when the name differs: `postgres:replica`. */
  get label(): string {
    return this.name === this.tech ? this.tech : `${this.tech}:${this.name}`;
  }
}

/** Creates the provider from the options its setup collected. */
export type ProviderFactory<P extends Provider, O extends object> = (
  options: Readonly<Partial<O>>,
  name: string | undefined,
) => P;

/**
 * The setup of a provider: only setup methods and `attach()`. Each area adds its method
 * (`.http(...)`, `.writer(...)`), each technology its own (`.fastify(...)`, `.pino(...)`); every
 * method returns the setup, so they chain, and is called at most once. `attach()` is optional: it
 * creates the provider there and returns it; a setup left without it is attached when the
 * application starts. After that, a setup method is a developer error.
 */
export class ProviderSetup<P extends Provider, O extends object = object> {
  private readonly _name: string | undefined;
  private readonly _create: ProviderFactory<P, O>;
  private readonly _options: Partial<O> = {};
  private _isUsed = false;

  /**
   * Takes the name given to `create` and how the provider is made; a provider class passes a
   * closure that calls its protected constructor.
   */
  constructor(name: string | undefined, create: ProviderFactory<P, O>) {
    attachGuard.check({
      kind: 'provider',
      name: name ?? 'main',
      owner: '@leyyo/core',
      skipCreator: true,
    });
    this._name = name;
    this._create = create;
    provider.$leyyo.track(this);
  }

  /**
   * Creates the provider and adds it to the pool; returns it.
   * @throws {DeveloperError} `leyyo.core.pool.attach-in-construction` and
   * `leyyo.core.pool.attach-from-package` (`attachGuard`), `leyyo.core.provider.attached` for a second call, the checks of the
   * area (`provider.$leyyo.attach`) and `leyyo.core.provider.missing-options` when the provider needs an
   * option that was not given.
   */
  attach(): P {
    attachGuard.check({ kind: 'provider', name: this._name ?? 'main', owner: '@leyyo/core' });
    const created = this._build();
    provider.$leyyo.attach(created);
    return created;
  }

  /**
   * Stores the options of one setup method; each method may be called once, before `attach`.
   * @throws {DeveloperError} `leyyo.core.provider.repeated-option`, `leyyo.core.provider.attached`.
   */
  protected set<K extends keyof O>(key: K, value: O[K]): this {
    this._assertOpen();
    if (Object.hasOwn(this._options, key)) {
      throw new DeveloperError(
        'leyyo.core.provider.repeated-option',
        `.${String(key)}() can be called once on a provider setup`,
        {
          method: String(key),
          hint: 'Each setup method sets one group of options; a second call would silently replace the first.',
          fix: `Pass all the options in one .${String(key)}({ ... }) call; for a second provider, start a new setup with XProvider.named('other-name').`,
        },
      );
    }
    this._options[key] = value;
    return this;
  }

  private _build(): P {
    this._assertOpen();
    this._isUsed = true;
    provider.$leyyo.untrack(this);
    return this._create(this._options, this._name);
  }

  private _assertOpen(): void {
    if (this._isUsed) {
      throw new DeveloperError(
        'leyyo.core.provider.attached',
        'This provider setup is already attached; create a new one',
        {
          hint: 'A setup creates one provider at attach(); after it, its options and attach() no longer reach anything.',
          fix: "Set every option before attach(), and start a new setup for another provider: XProvider.create() or XProvider.named('other-name').",
        },
      );
    }
  }
}

/** A provider class (of an area, or a technology); its constructor is protected, so only its prototype is typed. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- `instanceof` needs a Function; the prototype carries the type
export type ProviderClass<P extends Provider> = Function & { readonly prototype: P };

/** How an area takes its providers. */
export interface ProviderAreaSpec<P extends Provider> {
  /** Kebab-case, e.g. `log-writer`. */
  readonly area: string;
  /** The area's abstract provider class; a provider must extend it. */
  readonly base: ProviderClass<P>;
  /** The area holds several providers, told apart by their names; one by default. */
  readonly multiple?: boolean;
  /** Areas that must have a provider too when this one has one, e.g. `ws` needs `http-server`. */
  readonly requires?: readonly string[];
  /** Called once a provider passed the checks, e.g. to put it to work. */
  readonly onAttach?: (provider: P) => void;
}

interface Slot {
  readonly provider: Provider;
}

/**
 * The members of `ProviderPool` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface ProviderPoolLeyyo {
  /** Adds an attached provider to the pool and puts it to work; `ProviderSetup.attach()` calls it. */
  attach(value: Provider): void;
  /** Notes a setup that is not attached yet. */
  track(setup: object): void;
  /** Forgets a setup once it created its provider. */
  untrack(setup: object): void;
}

/**
 * The providers of the process: one per area unless the area holds several. An area without a
 * provider uses what the core does on its own (log lines go to the console). `attach()` of a setup adds one, `get(Class, name?)` gives it back typed, `report()` and
 * `print()` show what is plugged in.
 */
export class ProviderPool {
  private _view: ProviderPoolLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): ProviderPoolLeyyo {
    this._view ??= {
      attach: (value) => {
        this._attach(value);
      },
      track: (setup) => {
        this._track(setup);
      },
      untrack: (setup) => {
        this._untrack(setup);
      },
    };
    return this._view;
  }

  private readonly _slots = new Map<string, Slot[]>();
  private readonly _areas = new Map<string, ProviderAreaSpec<Provider>>();
  /** Setups created and not attached yet; the start fails while there are any. */
  private readonly _pending = new Set<object>();

  /**
   * Defines an area: `provider.defineArea({ area: 'log-writer', base: LogWriterProvider })`.
   * @throws {DeveloperError} `leyyo.core.provider.invalid-area`, `leyyo.core.provider.duplicate-area`.
   */
  defineArea<P extends Provider>(spec: ProviderAreaSpec<P>): void {
    if (!KEBAB.test(spec.area)) {
      throw new DeveloperError(
        'leyyo.core.provider.invalid-area',
        `Provider area "${spec.area}" must be kebab-case`,
        {
          area: spec.area,
          hint: 'Area names are stereotype sub-kinds (provider:log-writer) and lookup keys; they are kebab-case like the built-in ones.',
          fix: "Name the area in kebab-case: provider.defineArea({ area: 'log-writer', base: LogWriterProvider }).",
        },
      );
    }
    const known = this._areas.get(spec.area);
    // A second copy of the same package defines its areas again, with classes of the same name.
    if (known !== undefined && known.base.name !== spec.base.name) {
      throw new DeveloperError(
        'leyyo.core.provider.duplicate-area',
        `Provider area "${spec.area}" is already defined`,
        {
          area: spec.area,
          hint: 'An area has one abstract provider class; a second definition with another class would split its providers.',
          fix: `Define "${spec.area}" in one package and import its base class elsewhere, or give the new area another kebab-case name.`,
        },
      );
    }
    this._areas.set(spec.area, spec as unknown as ProviderAreaSpec<Provider>);
  }

  /**
   * Adds an attached provider: it must extend the area's class, and the area must not hold a
   * provider yet or, in an area with several, one of the same name. Then
   * the area puts it to work. `ProviderSetup.attach()` calls it.
   * @throws {DeveloperError} `leyyo.core.provider.unknown-area`, `leyyo.core.provider.wrong-class`,
   * `leyyo.core.provider.already-defined`, `leyyo.core.provider.duplicate-name`.
   * @internal
   */
  private _attach(value: Provider): void {
    const spec = this._specOf(value);
    if (!(value instanceof spec.base)) {
      throw new DeveloperError(
        'leyyo.core.provider.wrong-class',
        `A provider of the area "${spec.area}" must extend ${spec.base.name}`,
        {
          area: spec.area,
          hint: 'The area uses its providers through its abstract class, so each provider must extend it.',
          fix: `Make the provider class extend ${spec.base.name} (class MyProvider extends ${spec.base.name} { ... }), or give it the area it really belongs to.`,
        },
      );
    }
    const current = this._slots.get(spec.area) ?? [];
    if (spec.multiple === true) {
      const same = current.find((s) => s.provider.name === value.name);
      if (same !== undefined) {
        throw new DeveloperError(
          'leyyo.core.provider.duplicate-name',
          `The area "${spec.area}" already has a provider named "${value.name}"`,
          {
            area: spec.area,
            name: value.name,
            hint: 'Providers of one area are told apart by their names; two with the same name could not be found again.',
            fix: `Attach "${value.name}" once, or give the second provider another name: XProvider.named('other-name').`,
          },
        );
      }
    } else if (current[0] !== undefined) {
      throw new DeveloperError(
        'leyyo.core.provider.already-defined',
        `The area "${spec.area}" already has a provider (${current[0].provider.label})`,
        {
          area: spec.area,
          current: current[0].provider.label,
          name: value.label,
          hint: 'This area holds one provider; a second one would leave it unclear which one does the work.',
          fix: `Keep one provider of "${spec.area}": remove the other setup (a setup left without attach() is attached at the start too).`,
        },
      );
    }
    this._slots.set(spec.area, [...current, { provider: value }]);
    stereotypes.$leyyo.mark(value, 'provider', { sub: spec.area });
    spec.onAttach?.(value);
  }

  /**
   * Empties an area, so a test can attach its provider again. Only for tests.
   */
  $testClear(area: string): void {
    this._slots.delete(area);
  }

  /**
   * Empties every area and forgets the setups never attached; the areas stay defined. Only for
   * tests.
   */
  $testReset(): void {
    this._slots.clear();
    this._pending.clear();
  }

  /**
   * Notes a setup that is not attached yet.
   * @internal
   */
  private _track(setup: object): void {
    this._pending.add(setup);
  }

  /**
   * Forgets a setup once it created its provider.
   * @internal
   */
  private _untrack(setup: object): void {
    this._pending.delete(setup);
  }

  /**
   * The provider that extends the class (and has the name), typed:
   * `provider.get(LogWriterProvider)`, `provider.get(PostgresProvider, 'orders')`.
   * @throws {DeveloperError} `leyyo.core.provider.missing` when there is none.
   */
  get<P extends Provider>(cls: ProviderClass<P>, name?: string): P {
    const found = this.find(cls, name);
    if (found === undefined) {
      throw new DeveloperError(
        'leyyo.core.provider.missing',
        `No provider extends ${cls.name}${name === undefined ? '' : ` with the name "${name}"`}; ` +
          'create one and attach it',
        {
          provider: cls.name,
          ...(name === undefined ? {} : { name }),
          hint: 'provider.get(...) returns only an attached provider; none extends the class with this name.',
          fix: `Set up a provider that extends ${cls.name} at startup (import its package and its setup, e.g. XProvider.create()), check the name, or use provider.find(...) when it is optional.`,
        },
      );
    }
    return found;
  }

  /** The provider that extends the class (and has the name), or `undefined`. */
  find<P extends Provider>(cls: ProviderClass<P>, name?: string): P | undefined {
    for (const slots of this._slots.values()) {
      for (const { provider: value } of slots) {
        if (value instanceof cls && (name === undefined || value.name === name)) {
          // `instanceof` cannot narrow through a protected constructor; the prototype guarantees it.
          return value as P;
        }
      }
    }
    return undefined;
  }

  /** Every attached provider. */
  list(): readonly Provider[] {
    return [...this._slots.values()].flatMap((slots) => slots.map((s) => s.provider));
  }

  /** The areas defined so far. */
  areas(): readonly string[] {
    return [...this._areas.keys()];
  }

  /** The providers of each area: `{ 'log-writer': 'console', 'http-server': 'fastify' }`. */
  report(): Readonly<Record<string, string>> {
    return Object.fromEntries(
      [...this._slots].map(([area, slots]) => [
        area,
        slots.map((s) => s.provider.label).join(', '),
      ]),
    );
  }

  /** Writes the report as one info line, `providers`. */
  print(): void {
    // The logger is read from its global slot, so this module never imports it (no import cycle).
    const root = (globalThis as Record<symbol, RootLogger | undefined>)[
      Symbol.for('leyyo.core.logger')
    ];
    root?.named('leyyo.core.ProviderPool').info('providers', this.report());
  }

  /**
   * Attaches every setup left without `.attach()`, in the order they were created, and checks that
   * every area with a provider has the areas it requires. The lifecycle calls it at start.
   * @throws {DeveloperError} the errors of `attach()`, `leyyo.core.provider.required-missing`.
   */
  verify(): void {
    for (const setup of [...this._pending]) {
      (setup as { attach(): unknown }).attach();
    }
    const missing: string[] = [];
    for (const area of this._slots.keys()) {
      for (const required of this._areas.get(area)?.requires ?? []) {
        if (!this._slots.has(required)) {
          missing.push(`${area} needs ${required}`);
        }
      }
    }
    if (missing.length > 0) {
      throw new DeveloperError(
        'leyyo.core.provider.required-missing',
        `Providers are missing: ${missing.join(', ')}`,
        {
          missing,
          hint: 'Some areas build on others (ws needs http-server); an area cannot work without the areas it requires.',
          fix: 'Set up a provider of each required area at startup, e.g. an http-server provider before a ws provider.',
        },
      );
    }
  }

  /** Forgets setups that were never attached. Only for tests. */
  $testForgetPending(): void {
    this._pending.clear();
  }

  private _specOf(value: Provider): ProviderAreaSpec<Provider> {
    const spec = this._areas.get(value.area);
    if (spec === undefined) {
      throw new DeveloperError(
        'leyyo.core.provider.unknown-area',
        `The provider area "${value.area}" is not defined; import the package that defines it`,
        {
          area: value.area,
          name: value.name,
          hint: 'An area is defined by the package of its abstract provider class (provider.defineArea); it was not imported before the attach.',
          fix: `Import the package that defines "${value.area}" before attaching its providers, or define it: provider.defineArea({ area: '${value.area}', base: ... }).`,
        },
      );
    }
    return spec;
  }
}

const POOL_KEY = Symbol.for('leyyo.core.provider-pool');

/**
 * The providers of the process (`provider.get(...)`, `provider.report()`); kept on globalThis, so a
 * module reloaded in a test finds it again.
 */
export const provider: ProviderPool = ((globalThis as Record<symbol, ProviderPool | undefined>)[
  POOL_KEY
] ??= new ProviderPool());

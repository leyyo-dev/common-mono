import { DeveloperError } from '../errors/base.error.ts';
import type { RootLogger } from '../log/logger.ts';

/**
 * The areas Leyyo defines (or will), each with its own abstract provider class; an application or
 * a third-party package may define more with `provider.defineArea`.
 */
export const BUILTIN_PROVIDER_AREAS: readonly string[] = Object.freeze([
  'log-writer',
  'log-schema',
  'http-server',
  'ws',
]);

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Base of every provider: what runs the application (an HTTP framework, a WebSocket server) or
 * does a local job for it (a log writer, a log schema), one per area. Each area has its own
 * abstract subclass (`LogWriterProvider`, ...), defined with `provider.defineArea`;
 * `provider.define(new XProvider(...))` checks and sets it. Remote systems (databases, caches,
 * brokers...) are not providers.
 */
export abstract class Provider<N = unknown> {
  /** The area, e.g. `log-writer`, `db`, `http-server`. */
  abstract readonly area: string;
  /** The technology, e.g. `pino`, `postgres`, `fastify`. */
  readonly tech: string;
  /** The technology by default; an own name when it helps to tell it apart in logs. */
  readonly name: string;
  /** The library's object, for what it can do beyond Leyyo. */
  abstract readonly native: N;

  /**
   * Takes the technology and an optional name.
   * @throws {DeveloperError} `leyyo.core.provider.invalid-name` for a name that is not kebab-case.
   */
  constructor(tech: string, name?: string) {
    const label = name ?? tech;
    if (!KEBAB.test(tech) || !KEBAB.test(label)) {
      throw new DeveloperError(
        'leyyo.core.provider.invalid-name',
        `Provider technology and name must be kebab-case: ${tech}, ${label}`,
        { tech, name: label },
      );
    }
    this.tech = tech;
    this.name = label;
  }

  /** `tech`, or `tech:name` when the name differs: `postgres:replica`. */
  get label(): string {
    return this.name === this.tech ? this.tech : `${this.tech}:${this.name}`;
  }
}

/** An abstract provider class of an area. */
// The constructor's parameters belong to each area; only the instances are used here.
export type ProviderClass<P extends Provider> = abstract new (...args: never[]) => P;

/** How an area takes its provider. */
export interface ProviderAreaSpec<P extends Provider> {
  /** Kebab-case, e.g. `log-writer`. */
  readonly area: string;
  /** The area's abstract provider class; a provider must extend it. */
  readonly base: ProviderClass<P>;
  /** Areas that must have a provider too when this one has one, e.g. `ws` needs `http-server`. */
  readonly requires?: readonly string[];
  /** Called once a provider passed the checks, e.g. to put it to work. */
  readonly onDefine?: (provider: P) => void;
}

interface Slot {
  readonly provider: Provider;
  /** A default provider (e.g. the console writer) leaves when a provider is defined. */
  readonly isDefault: boolean;
}

/**
 * The providers of the process: one per area, some areas with a default. `define` adds one,
 * `get(Class)` gives it back typed, `report()` and `print()` show what is plugged in.
 */
export class ProviderPool {
  readonly #slots = new Map<string, Slot>();
  readonly #areas = new Map<string, ProviderAreaSpec<Provider>>();

  /**
   * Defines an area: `provider.defineArea({ area: 'log-writer', base: LogWriterProvider })`.
   * Its provider is then added with `define`.
   * @throws {DeveloperError} `leyyo.core.provider.invalid-area`, `leyyo.core.provider.duplicate-area`.
   */
  defineArea<P extends Provider>(spec: ProviderAreaSpec<P>): void {
    if (!KEBAB.test(spec.area)) {
      throw new DeveloperError(
        'leyyo.core.provider.invalid-area',
        `Provider area "${spec.area}" must be kebab-case`,
        { area: spec.area },
      );
    }
    const known = this.#areas.get(spec.area);
    // A second copy of the same package defines its areas again, with classes of the same name.
    if (known !== undefined && known.base.name !== spec.base.name) {
      throw new DeveloperError(
        'leyyo.core.provider.duplicate-area',
        `Provider area "${spec.area}" is already defined`,
        { area: spec.area },
      );
    }
    this.#areas.set(spec.area, spec as unknown as ProviderAreaSpec<Provider>);
  }

  /**
   * Sets the provider of its area (`provider.define(new PinoWriterProvider(...))`): it must extend
   * the area's class, and the area must not have a provider yet (a default one leaves). Then the
   * area puts it to work.
   * @throws {DeveloperError} `leyyo.core.provider.unknown-area`, `leyyo.core.provider.wrong-class`,
   * `leyyo.core.provider.already-defined`.
   */
  define(provider: Provider): void {
    const spec = this.#areas.get(provider.area);
    if (spec === undefined) {
      throw new DeveloperError(
        'leyyo.core.provider.unknown-area',
        `The provider area "${provider.area}" is not defined; import the package that defines it`,
        { area: provider.area, name: provider.name },
      );
    }
    if (!(provider instanceof spec.base)) {
      throw new DeveloperError(
        'leyyo.core.provider.wrong-class',
        `A provider of the area "${spec.area}" must extend ${spec.base.name}`,
        { area: spec.area },
      );
    }
    const current = this.#slots.get(spec.area);
    if (current !== undefined && !current.isDefault) {
      throw new DeveloperError(
        'leyyo.core.provider.already-defined',
        `The area "${spec.area}" already has a provider (${current.provider.label})`,
        { area: spec.area, current: current.provider.label, name: provider.label },
      );
    }
    this.#slots.set(spec.area, { provider, isDefault: false });
    spec.onDefine?.(provider);
  }

  /**
   * Replaces the default provider of an area (e.g. `@leyyo/node` writes to stdout instead of the
   * console) and puts it to work; a provider the application defined stays.
   * @throws {DeveloperError} `leyyo.core.provider.unknown-area`.
   * @internal
   */
  setDefault(value: Provider): void {
    const spec = this.#areas.get(value.area);
    if (spec === undefined) {
      throw new DeveloperError(
        'leyyo.core.provider.unknown-area',
        `The provider area "${value.area}" is not defined; import the package that defines it`,
        { area: value.area, name: value.name },
      );
    }
    const current = this.#slots.get(value.area);
    if (current !== undefined && !current.isDefault) {
      return;
    }
    this.#slots.set(value.area, { provider: value, isDefault: true });
    spec.onDefine?.(value);
  }

  /**
   * Sets the provider of an area without checks: a default (`isDefault`), or a provider of the
   * area's own tests and resets; `undefined` empties the area.
   * @internal
   */
  setSlot(area: string, value: Provider | undefined, isDefault: boolean): void {
    if (value === undefined) {
      this.#slots.delete(area);
    } else {
      this.#slots.set(area, { provider: value, isDefault });
    }
  }

  /**
   * The provider that extends the class, typed: `provider.get(LogWriterProvider)`.
   * @throws {DeveloperError} `leyyo.core.provider.missing` when there is none.
   */
  get<P extends Provider>(cls: ProviderClass<P>): P {
    const found = this.find(cls);
    if (found === undefined) {
      throw new DeveloperError(
        'leyyo.core.provider.missing',
        `No provider extends ${cls.name}; define one with provider.define`,
        { provider: cls.name },
      );
    }
    return found;
  }

  /** The provider that extends the class, or `undefined`. */
  find<P extends Provider>(cls: ProviderClass<P>): P | undefined {
    for (const { provider } of this.#slots.values()) {
      if (provider instanceof cls) {
        return provider;
      }
    }
    return undefined;
  }

  /** Every provider, defaults included. */
  list(): readonly Provider[] {
    return [...this.#slots.values()].map((s) => s.provider);
  }

  /** The areas defined so far. */
  areas(): readonly string[] {
    return [...this.#areas.keys()];
  }

  /** The provider of each area: `{ 'log-writer': 'console', 'http-server': 'fastify' }`. */
  report(): Readonly<Record<string, string>> {
    return Object.fromEntries([...this.#slots].map(([area, s]) => [area, s.provider.label]));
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
   * Checks that every area with a provider has the areas it requires. The lifecycle calls it at
   * start.
   * @throws {DeveloperError} `leyyo.core.provider.required-missing`.
   */
  verify(): void {
    const missing: string[] = [];
    for (const area of this.#slots.keys()) {
      for (const required of this.#areas.get(area)?.requires ?? []) {
        if (!this.#slots.has(required)) {
          missing.push(`${area} needs ${required}`);
        }
      }
    }
    if (missing.length > 0) {
      throw new DeveloperError(
        'leyyo.core.provider.required-missing',
        `Providers are missing: ${missing.join(', ')}`,
        { missing },
      );
    }
  }
}

const POOL_KEY = Symbol.for('leyyo.core.provider-pool');

/**
 * The providers of the process (`provider.define(...)`, `provider.report()`); a second copy of the
 * same version of the package shares it.
 */
export const provider: ProviderPool = ((globalThis as Record<symbol, ProviderPool | undefined>)[
  POOL_KEY
] ??= new ProviderPool());

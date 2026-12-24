import { DeveloperError } from '../errors/base.error.ts';
import { KEBAB_CASE } from '../constants.ts';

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
    if (!KEBAB_CASE.test(tech) || !KEBAB_CASE.test(label)) {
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

  /**
   * Whether a test attached this provider in place of the application's own (nvl-1036), as
   * `overrideProvider` of NestJS replaces one: a later `.attach()` of another provider of the area
   * (of the same name, in an area of several) attaches nothing and returns this one. `false` by
   * default; a test double overrides it (`TestSecurityProvider` with `isStandIn`) and refuses to
   * be made outside tests.
   */
  isStandIn(): boolean {
    return false;
  }

  /** `tech`, or `tech:name` when the name differs: `postgres:replica`. */
  get label(): string {
    return this.name === this.tech ? this.tech : `${this.tech}:${this.name}`;
  }
}

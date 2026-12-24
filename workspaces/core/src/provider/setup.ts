import { DeveloperError } from '../errors/base.error.ts';
import { attachGuard } from './attach-guard.ts';
import { provider } from './pool.ts';
import type { Provider } from './provider.ts';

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
   * option that was not given. When a test attached a stand-in of the area first
   * (`Provider.isStandIn`), nothing is attached and the stand-in is returned.
   */
  attach(): P {
    attachGuard.check({ kind: 'provider', name: this._name ?? 'main', owner: '@leyyo/core' });
    const created = this._build();
    // A test attached a stand-in first (`Provider.isStandIn`): the application's own provider is
    // made but not attached, and the stand-in is returned; typed as `P`, it has the methods of the
    // area's class only.
    const standIn = provider.$leyyo.standInFor(created);
    if (standIn !== undefined) {
      return standIn as P;
    }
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

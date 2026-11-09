import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { attachGuard } from '../provider/attach-guard.ts';
import { testResets } from '../registry/test-resets.ts';
import { logger } from '../log/logger.ts';
import type { HookConsumeOptions, HookTransport } from './hook-transport.ts';

/** A downstream channel of an area: what comes down, and what the area does with it. */
export interface HubChannel {
  /** `{area}.{event}` in kebab-case: `logger.levels-changed`. */
  readonly channel: string;
  /** `broadcast`: every pod (a cache, a level); `shared`: one pod of the service (a piece of work). */
  readonly mode: NonNullable<HookConsumeOptions['mode']>;
  /** Applies one item; a failure is logged and the item is dropped. */
  apply(data: unknown): Promise<void> | void;
}

/** How an area takes the whole state of the hub when its pod starts. */
export interface HubResync {
  /** The request channel: `logger.levels`. */
  readonly channel: string;
  /** Whether to ask at start (a setting of the area, e.g. `LOG_SHOULD_FETCH_ON_START`). */
  isOn(): boolean;
  /** The data of the request (the service it is for, ...). */
  request(): object;
  /** Applies the answer. */
  apply(answer: unknown): Promise<void> | void;
}

/**
 * One area of the hub (leyyo/common-mono `docs/hooks.md`, section 6): what the service declares
 * upstream, the channels it listens to downstream, and how it takes the state at start. A package
 * registers its area; it attaches nothing.
 */
export interface HubArea {
  /** The area: `logger`. */
  readonly name: string;
  /** What goes up as `{name}.declared` at start; nothing when it gives `undefined`. */
  declare?(): object | undefined;
  readonly channels?: readonly HubChannel[];
  readonly resync?: HubResync;
}

/**
 * The hub of the application, its side toward the central application: one transport for every
 * area, attached by the application only. At start (after the ready hooks) it listens to the
 * downstream channels of every area, takes their state, then sends their declarations up; at
 * stop (before the drain hooks) it stops listening. Without a transport it does nothing.
 */
export interface Hub {
  /** The transport, once attached. */
  readonly transport: HookTransport | undefined;
  /**
   * Attaches the transport of the hub; only the application does it, once.
   * @throws {DeveloperError} `leyyo.core.pool.attach-from-package`,
   * `leyyo.core.pool.attach-in-construction`, `leyyo.core.hub.attached`.
   */
  use(transport: HookTransport): void;
  /**
   * Registers an area; a package does it for its own area, at import.
   * @throws {DeveloperError} `leyyo.core.hub.area-taken` for a name registered twice.
   */
  area(area: HubArea): void;
  /** Starts the areas; the lifecycle calls it after the ready hooks. */
  start(): Promise<void>;
  /** Stops listening; the lifecycle calls it before the drain hooks. */
  stop(): Promise<void>;
  /** Forgets the transport and the listening; the areas stay. Only for tests. */
  $testReset(): void;
}

const log = logger.named('leyyo.core.Hub');

class HubImpl implements Hub {
  private _transport: HookTransport | undefined;
  private readonly _areas = new Map<string, HubArea>();
  private _stops: (() => Promise<void>)[] = [];

  get transport(): HookTransport | undefined {
    return this._transport;
  }

  use(transport: HookTransport): void {
    attachGuard.check({ kind: 'hub transport', name: 'hub', owner: '@leyyo/core' });
    if (this._transport !== undefined) {
      throw new DeveloperError('leyyo.core.hub.attached', 'The hub has a transport already', {
        hint: 'One hub per application talks to the central application, over one transport for every area.',
        fix: 'Call hub.use(transport) once, in the startup code of the application.',
      });
    }
    this._transport = transport;
  }

  area(area: HubArea): void {
    if (this._areas.has(area.name)) {
      throw new DeveloperError(
        'leyyo.core.hub.area-taken',
        `The hub area ${area.name} is registered twice`,
        {
          area: area.name,
          hint: 'An area is one package; two registrations of a name would listen to its channels twice.',
          fix: `Register the area ${area.name} once, in the package that owns it.`,
        },
      );
    }
    this._areas.set(area.name, area);
  }

  async start(): Promise<void> {
    const transport = this._transport;
    if (transport === undefined || this._stops.length > 0) {
      return;
    }
    for (const area of this._areas.values()) {
      await this._startArea(transport, area);
    }
  }

  async stop(): Promise<void> {
    const stops = this._stops.splice(0);
    await Promise.all(
      stops.map(async (stop) => {
        try {
          await stop();
        } catch (e) {
          log.warn('a hub channel could not be stopped', BaseError.cast(e));
        }
      }),
    );
  }

  $testReset(): void {
    this._transport = undefined;
    this._stops = [];
  }

  /** Listens first, then takes the state, then declares, so nothing that comes down is missed. */
  private async _startArea(transport: HookTransport, area: HubArea): Promise<void> {
    for (const channel of area.channels ?? []) {
      try {
        this._stops.push(
          await transport.consume(
            channel.channel,
            async (data) => {
              try {
                await channel.apply(data);
              } catch (e) {
                log.error('a hub item could not be applied', BaseError.cast(e), {
                  channel: channel.channel,
                });
              }
            },
            { mode: channel.mode },
          ),
        );
      } catch (e) {
        log.warn('a hub channel could not be listened to', BaseError.cast(e), {
          channel: channel.channel,
        });
      }
    }
    const resync = area.resync;
    if (resync?.isOn() === true) {
      try {
        await resync.apply(await transport.request(resync.channel, resync.request()));
      } catch (e) {
        // The pod starts with its own state; the next change brings it on.
        log.warn('the hub state could not be taken at start', BaseError.cast(e), {
          channel: resync.channel,
        });
      }
    }
    const declaration = area.declare?.();
    if (declaration !== undefined) {
      try {
        await transport.send(`${area.name}.declared`, declaration);
      } catch (e) {
        log.warn('a hub declaration could not be sent', BaseError.cast(e), { area: area.name });
      }
    }
  }
}

/** The hub of the application: `hub.use(httpHookTransport(client))` in its startup code. */
export const hub: Hub = new HubImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.hub', () => {
  hub.$testReset();
});

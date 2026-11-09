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

/** Hears a domain topic: the data and the key of each message. */
export type HubTopicListener = (data: unknown, key: string | undefined) => Promise<void> | void;

/**
 * Where the hub hears domain topics (the topics of the leyyo rules `nam.3.1` and `nam.3.6`:
 * `{entity}.pair-changed`, `{catalog}.i18n-catalog-changed`, ...), which services publish to
 * each other, not through a central application: `brokerHubTopics(broker)` of `@leyyo/broker`.
 * Every pod hears every message.
 */
export interface HubTopics {
  /**
   * Subscribes to the topics with one consumer of this pod; returns what stops it. The hub calls
   * it again with the whole list when its needs change.
   */
  subscribe(
    topics: readonly string[],
    handler: (topic: string, key: string | undefined, data: unknown) => Promise<void>,
  ): Promise<() => Promise<void>>;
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
  /**
   * Attaches where domain topics are heard; only the application does it, once.
   * @throws {DeveloperError} `leyyo.core.pool.attach-from-package`,
   * `leyyo.core.pool.attach-in-construction`, `leyyo.core.hub.attached`.
   */
  useTopics(topics: HubTopics): void;
  /**
   * Needs a domain topic: the listener hears its messages from the start of the hub (or now, when
   * it runs) until the returned function is called. A topic needed by several (three entities
   * that need the same enum) is one subscription, counted; it stops with the last one. All topics
   * share one consumer, subscribed again once after the needs change. A listener that fails is
   * logged. Without `useTopics` nothing is heard.
   */
  need(topic: string, listener: HubTopicListener): () => void;
  /** Resolves when the subscription follows every need. */
  whenSynced(): Promise<void>;
  /** The domain topics subscribed now. */
  readonly topics: readonly string[];
  /** Starts the areas; the lifecycle calls it after the ready hooks. */
  start(): Promise<void>;
  /** Stops listening; the lifecycle calls it before the drain hooks. */
  stop(): Promise<void>;
  /** Forgets the transport, the topics, the needs and the listening; the areas stay. Only for tests. */
  $testReset(): void;
}

const log = logger.named('leyyo.core.Hub');

class HubImpl implements Hub {
  private _transport: HookTransport | undefined;
  private readonly _areas = new Map<string, HubArea>();
  private _stops: (() => Promise<void>)[] = [];
  private _topicSource: HubTopics | undefined;
  private _needs = new Map<string, Set<HubTopicListener>>();
  private _topicStop: (() => Promise<void>) | undefined;
  private _subscribed: readonly string[] = [];
  private _isStarted = false;
  private _sync: Promise<void> = Promise.resolve();

  get transport(): HookTransport | undefined {
    return this._transport;
  }

  get topics(): readonly string[] {
    return this._subscribed;
  }

  useTopics(topics: HubTopics): void {
    attachGuard.check({ kind: 'hub topics', name: 'hub', owner: '@leyyo/core' });
    if (this._topicSource !== undefined) {
      throw new DeveloperError('leyyo.core.hub.attached', 'The hub has its topics already', {
        hint: 'One hub per application hears the domain topics, with one consumer for all of them.',
        fix: 'Call hub.useTopics(brokerHubTopics(broker)) once, in the startup code of the application.',
      });
    }
    this._topicSource = topics;
  }

  need(topic: string, listener: HubTopicListener): () => void {
    const set = this._needs.get(topic) ?? new Set<HubTopicListener>();
    set.add(listener);
    this._needs.set(topic, set);
    this._resync();
    let isGone = false;
    return () => {
      if (isGone) {
        return;
      }
      isGone = true;
      set.delete(listener);
      if (set.size === 0 && this._needs.get(topic) === set) {
        this._needs.delete(topic);
      }
      this._resync();
    };
  }

  whenSynced(): Promise<void> {
    return this._sync;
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
    if (this._isStarted) {
      return;
    }
    this._isStarted = true;
    const transport = this._transport;
    if (transport !== undefined) {
      for (const area of this._areas.values()) {
        await this._startArea(transport, area);
      }
    }
    this._resync();
    await this._sync;
  }

  async stop(): Promise<void> {
    this._isStarted = false;
    this._resync();
    await this._sync;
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
    this._topicSource = undefined;
    this._needs = new Map();
    this._topicStop = undefined;
    this._subscribed = [];
    this._isStarted = false;
    this._sync = Promise.resolve();
  }

  /**
   * Subscribes the topics needed now, one consumer for all, one change at a time; never awaited by
   * a listener, since the consumer that runs a listener stops when the topics change.
   */
  private _resync(): void {
    this._sync = this._sync
      .then(async () => {
        const wanted =
          this._isStarted && this._topicSource !== undefined ? [...this._needs.keys()].sort() : [];
        if (wanted.join(' ') === this._subscribed.join(' ')) {
          return;
        }
        const previous = this._topicStop;
        this._topicStop = undefined;
        this._subscribed = [];
        await previous?.();
        if (wanted.length === 0 || this._topicSource === undefined) {
          return;
        }
        this._topicStop = await this._topicSource.subscribe(wanted, (topic, key, data) =>
          this._hear(topic, key, data),
        );
        this._subscribed = wanted;
      })
      .catch((e: unknown) => {
        log.warn('the hub topics could not be subscribed', BaseError.cast(e));
      });
  }

  /** Hands a message to every listener of its topic; one that fails is logged. */
  private async _hear(topic: string, key: string | undefined, data: unknown): Promise<void> {
    await Promise.all(
      [...(this._needs.get(topic) ?? [])].map(async (listener) => {
        try {
          await listener(data, key);
        } catch (e) {
          log.error('a hub topic listener failed', BaseError.cast(e), { topic });
        }
      }),
    );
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

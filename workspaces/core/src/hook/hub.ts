import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { CommonConfig } from '../config/common.config.ts';
import { config } from '../config/engine.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { systemInfo } from '../config/system.ts';
import { attachGuard } from '../provider/attach-guard.ts';
import { RetryBackoff } from '../provider/retry-backoff.ts';
import { testResets } from '../registry/test-resets.ts';
import { logger } from '../log/logger.ts';
import { backgroundWork, type StopWork } from '../lifecycle/background-work.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import type { DigestKey, HookConsumeOptions, HookTransport } from './hook-transport.ts';
import { sourceHooks } from './source-hook.ts';
import { hubSigning, type HubRefusal, type HubSigningKeys } from './hub-signing.ts';
import { HubTimeoutError } from './hub-timeout.error.ts';
import { hubCallTimeoutMs } from './call-timeout.ts';

/** A downstream channel of an area: what comes down, and what the area does with it. */
export interface HubChannel {
  /** `{area}.{event}` in kebab-case: `logger.levels-changed`. */
  readonly channel: string;
  /** `broadcast`: every pod (a cache, a level); `shared`: one pod of the service (a piece of work). */
  readonly mode: NonNullable<HookConsumeOptions['mode']>;
  /** Whether to listen at all (a setting of the area); always without it. Asked at start. */
  isOn?(): boolean;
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
  /**
   * What goes up as `{name}.declared` at start, with `serviceVersion` (the version of the service)
   * added; nothing when it gives `undefined`. It may load what it declares first (the lazy
   * classes an API document describes) and answer a promise.
   */
  declare?(): object | undefined | Promise<object | undefined>;
  readonly channels?: readonly HubChannel[];
  readonly resync?: HubResync;
  /**
   * The keys of the area's own (`HUB_<AREA>_SIGNING_KEY` of its config section), when it has
   * any; `HUB_VERIFY_KEY`, else `HUB_SIGNING_KEY` otherwise. A key is a public (or private)
   * Ed25519 key in PEM, or a shared HMAC secret. With a key, the hub drops every message of the area's
   * channels and resync answers without a valid signature before the area sees it (`docs/hooks.md`,
   * section 6.12). An own key only separates areas that different publishers publish.
   */
  signingKeys?(): HubSigningKeys | undefined;
}

/** Hears a domain topic: the data and the key of each message. */
export type HubTopicListener = (data: unknown, key: string | undefined) => Promise<void> | void;

/**
 * Who hears a domain topic: `broadcast` (the default) every pod of the service (clearing a cache;
 * a listener that fails is logged), `shared` one pod of the service (work on stored records, such
 * as following a ref; a listener that fails fails the message, so the broker tries it again
 * and moves it to its dead letters at last).
 */
export type HubTopicMode = NonNullable<HookConsumeOptions['mode']>;

/** How a topic is needed. */
export interface HubNeedOptions {
  readonly mode?: HubTopicMode;
}

/**
 * Where the hub hears domain topics (the topics of the leyyo rules `nam.3.1` and `nam.3.6`:
 * `{entity}.lookup-changed`, `{catalog}.i18n-catalog-changed`, ...), which services publish to
 * each other, not through a central application: `brokerHubTopics(broker)` of `@leyyo/broker`.
 */
export interface HubTopics {
  /**
   * Subscribes to the topics with one consumer of this pod for the mode (`broadcast`: a group of
   * the pod; `shared`: the group of the service); returns what stops it. The hub calls it again
   * with the whole list of the mode when its needs change. A rejected handler is a message that
   * was not handled.
   */
  subscribe(
    topics: readonly string[],
    handler: (topic: string, key: string | undefined, data: unknown) => Promise<void>,
    options: { readonly mode: HubTopicMode },
  ): Promise<() => Promise<void>>;
}

/** Which areas an attached transport or topic source serves; every area without it. */
export interface HubUseOptions {
  /** The areas (`config`, `i18n`, `sources`); without it, the default of every other area. */
  readonly areas?: readonly string[];
  /**
   * The key the secrets of the data sources' events are digested with (HMAC-SHA256), given with
   * the transport that first serves `sources`; without it their secrets are left out.
   */
  readonly digestKey?: DigestKey;
}

/**
 * The hub of the application, its side toward the central applications: a default transport and
 * one per area where they differ (the config from one server, the texts from another), attached by
 * the application only. At start (after the ready hooks) it listens to the downstream channels of
 * every area, takes their state, then sends their declarations up; at stop (before the drain hooks)
 * it stops listening. An area without a transport does nothing.
 */
export interface Hub {
  /** The default transport, once attached. */
  readonly transport: HookTransport | undefined;
  /** The transport an area uses: its own, else the default. */
  transportOf(area: string): HookTransport | undefined;
  /**
   * Attaches a transport: the default without `areas`, else the one of those areas. Only the
   * application does it, once per area.
   * @throws {DeveloperError} `leyyo.core.pool.attach-from-package`,
   * `leyyo.core.pool.attach-in-construction`, `leyyo.core.hub.attached`.
   */
  use(transport: HookTransport, options?: HubUseOptions): void;
  /**
   * Registers an area; a package does it for its own area, at import.
   * @throws {DeveloperError} `leyyo.core.hub.area-taken` for a name registered twice.
   */
  area(area: HubArea): void;
  /**
   * Attaches where domain topics are heard: the default without `areas`, else the one of those
   * areas. Only the application does it, once per area.
   * @throws {DeveloperError} `leyyo.core.pool.attach-from-package`,
   * `leyyo.core.pool.attach-in-construction`, `leyyo.core.hub.attached`.
   */
  useTopics(topics: HubTopics, options?: HubUseOptions): void;
  /**
   * Needs a domain topic for an area (`i18n`, `entity`): the listener hears its messages from the
   * start of the hub (or now, when it runs) until the returned function is called. A topic needed
   * by several (three entities that need the same enum) is one subscription, counted; it stops
   * with the last one. The topics of the areas that share a topic source share one consumer,
   * subscribed again once after the needs change, one consumer per mode. In the `broadcast` mode
   * (the default) a listener that fails is logged; in the `shared` mode it fails the message, so
   * the broker tries it again. An area without a topic source hears nothing.
   */
  need(
    area: string,
    topic: string,
    listener: HubTopicListener,
    options?: HubNeedOptions,
  ): () => void;
  /** Resolves when the subscriptions follow every need. */
  whenSynced(): Promise<void>;
  /** The domain topics subscribed now, sorted. */
  readonly topics: readonly string[];
  /**
   * Starts the areas; the lifecycle calls it after the ready hooks.
   * @throws {DeveloperError} `leyyo.core.hub.signature.required` in production when an area
   * would take downstream messages without a signature; a key that is too short or not Ed25519.
   */
  start(): Promise<void>;
  /** Stops listening; the lifecycle calls it before the drain hooks. */
  stop(): Promise<void>;
  /**
   * Forgets the transports, the topic sources, the needs and the listening; the areas stay. Only
   * for tests.
   */
  $testReset(): void;
}

const log = logger.named('leyyo.core.Hub');

/** How often a dropped message of one channel and one reason is warned about at most. */
const DROP_WARN_MS = 60_000;

/** The key of the default in the maps of transports and topic sources. */
const DEFAULT = '';

/** The longest delay of a Node.js timer; a longer one fires at once. */

/** What a call of the hub to its transport or topic source was for, in its logs and timeout error. */
interface HubCallParams {
  /** `consume`, `request`, `send`, `subscribe` or `stop`. */
  readonly step: string;
  readonly [key: string]: unknown;
}

/**
 * Plans the next try of what failed (the subscriptions of the topics, the channels of the areas)
 * with a growing, jittered wait (`RetryBackoff`): one timer at a time, which never keeps the
 * process alive.
 */
class HubRetry {
  private _cancel: StopWork | undefined;
  private readonly _backoff = new RetryBackoff();

  constructor(private readonly _run: () => void) {}

  /** Plans a try, unless one is planned already. */
  schedule(): void {
    if (this._cancel !== undefined) {
      return;
    }
    this._cancel = backgroundWork.retryLater('leyyo.core.Hub.retry', this._backoff.next(), () => {
      this._cancel = undefined;
      this._run();
    });
  }

  /** Drops the planned try and starts the waits from the first again. */
  clear(): void {
    this._cancel?.();
    this._cancel = undefined;
    this._backoff.reset();
  }
}

/** A downstream channel that could not be consumed yet, with the transport it is consumed on. */
interface FailedChannel {
  readonly transport: HookTransport;
  readonly area: HubArea;
  readonly channel: HubChannel;
}

/** One consumer of a topic source and the topics it reads. */
interface Subscription {
  readonly stop: () => Promise<void>;
  readonly topics: readonly string[];
}

class HubImpl implements Hub {
  private _transports = new Map<string, HookTransport>();
  private readonly _areas = new Map<string, HubArea>();
  private _stops: (() => Promise<void>)[] = [];
  private _sources = new Map<string, HubTopics>();
  /** `area` NUL `mode` → topic → listeners. */
  private _needs = new Map<string, Map<string, Set<HubTopicListener>>>();
  /** A topic source → its consumer of each mode. */
  private _subscriptions = new Map<HubTopics, Map<HubTopicMode, Subscription>>();
  private _isStarted = false;
  private _sync: Promise<void> = Promise.resolve();
  private _isForwarding = false;
  /** Counts the starts and stops; a consume that resolves after a stop is stopped at once. */
  private _generation = 0;
  /** The channels that could not be consumed, tried again in the background. */
  private _failedChannels: FailedChannel[] = [];
  private readonly _topicRetry = new HubRetry(() => {
    this._resync();
  });
  private readonly _channelRetry = new HubRetry(() => {
    void this._retryChannels();
  });
  /** Channel NUL reason → when it was warned about last and how many were dropped since. */
  private _drops = new Map<string, { at: number; count: number }>();

  /**
   * The transport `sourceHooks` sends to: the events of every data source (`sql.opened`,
   * `cache.closed`, ...) go to the transport of the area `sources` at the moment they happen, so
   * a connection opened before the hub starts is reported too.
   */
  private readonly _sourcesForwarder: HookTransport = {
    // What `sourceHooks` sends is signed there already (`HookSet`).
    send: (channel, data) => this.transportOf('sources')?.send(channel, data) ?? Promise.resolve(),
    request: <R>(channel: string, data?: object): Promise<R> => {
      const transport = this.transportOf('sources');
      return transport === undefined
        ? Promise.reject(
            new DeveloperError(
              'leyyo.core.hub.no-transport',
              'The hub has no transport for sources',
              {
                channel,
                hint: 'The events of data sources go up through the transport of the area sources, or the default one.',
                fix: "Attach one in the application: hub.use(transport) or hub.use(transport, { areas: ['sources'] }).",
              },
            ),
          )
        : transport.request<R>(channel, data);
    },
    consume: (channel, handler, options) =>
      this.transportOf('sources')?.consume(channel, handler, options) ??
      Promise.resolve(() => Promise.resolve()),
  };

  get transport(): HookTransport | undefined {
    return this._transports.get(DEFAULT);
  }

  get topics(): readonly string[] {
    return [
      ...new Set(
        [...this._subscriptions.values()].flatMap((byMode) =>
          [...byMode.values()].flatMap((s) => s.topics),
        ),
      ),
    ].sort();
  }

  transportOf(area: string): HookTransport | undefined {
    return this._transports.get(area) ?? this._transports.get(DEFAULT);
  }

  use(transport: HookTransport, options: HubUseOptions = {}): void {
    attachGuard.check({ kind: 'hub transport', name: 'hub', owner: '@leyyo/core' });
    this._attach(
      this._transports,
      transport,
      options,
      'transport',
      'hub.use(httpHookTransport(client))',
    );
    // The data sources report through the hub from the first transport on (the area sources).
    if (!this._isForwarding && this.transportOf('sources') !== undefined) {
      this._isForwarding = true;
      sourceHooks.hook(
        this._sourcesForwarder,
        options.digestKey === undefined ? {} : { digestKey: options.digestKey },
      );
    }
  }

  useTopics(topics: HubTopics, options: HubUseOptions = {}): void {
    attachGuard.check({ kind: 'hub topics', name: 'hub', owner: '@leyyo/core' });
    this._attach(
      this._sources,
      topics,
      options,
      'topic source',
      "hub.useTopics(brokerHubTopics('main'))",
    );
  }

  need(
    area: string,
    topic: string,
    listener: HubTopicListener,
    options: HubNeedOptions = {},
  ): () => void {
    const needKey = `${area}\u0000${options.mode ?? 'broadcast'}`;
    const topics = this._needs.get(needKey) ?? new Map<string, Set<HubTopicListener>>();
    const set = topics.get(topic) ?? new Set<HubTopicListener>();
    set.add(listener);
    topics.set(topic, set);
    this._needs.set(needKey, topics);
    this._resync();
    let isGone = false;
    return () => {
      if (isGone) {
        return;
      }
      isGone = true;
      set.delete(listener);
      if (set.size === 0 && topics.get(topic) === set) {
        topics.delete(topic);
      }
      if (topics.size === 0 && this._needs.get(needKey) === topics) {
        this._needs.delete(needKey);
      }
      this._resync();
    };
  }

  whenSynced(): Promise<void> {
    return this._sync;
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
    this._generation += 1;
    await this._checkSigning();
    for (const area of this._areas.values()) {
      const transport = this.transportOf(area.name);
      if (transport !== undefined) {
        await this._startArea(transport, area);
      }
    }
    if (this._failedChannels.length > 0) {
      this._channelRetry.schedule();
    }
    this._resync();
    await this._sync;
  }

  async stop(): Promise<void> {
    this._isStarted = false;
    this._generation += 1;
    this._failedChannels = [];
    this._channelRetry.clear();
    this._resync();
    await this._sync;
    // A consumer that could not be stopped stays in `_subscriptions`; nothing tries it again now.
    this._topicRetry.clear();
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
    this._isForwarding = false;
    this._transports = new Map();
    this._stops = [];
    this._sources = new Map();
    this._needs = new Map();
    this._subscriptions = new Map();
    this._isStarted = false;
    this._sync = Promise.resolve();
    this._generation += 1;
    this._failedChannels = [];
    this._channelRetry.clear();
    this._topicRetry.clear();
    this._drops = new Map();
    hubSigning.$testReset();
  }

  /** Keeps a transport or a topic source as the default or for its areas, once each. */
  private _attach<T>(
    map: Map<string, T>,
    value: T,
    options: HubUseOptions,
    kind: string,
    example: string,
  ): void {
    const keys = options.areas === undefined ? [DEFAULT] : [...options.areas];
    for (const key of keys) {
      if (map.has(key)) {
        const which = key === DEFAULT ? 'the default' : `the area ${key}`;
        throw new DeveloperError(
          'leyyo.core.hub.attached',
          `The hub has a ${kind} for ${which} already`,
          {
            area: key === DEFAULT ? '(default)' : key,
            hint: `Each area talks over one ${kind}, its own or the default; two would leave it unclear which one it uses.`,
            fix: `Attach one ${kind} for ${which}, once, in the startup code of the application: ${example}.`,
          },
        );
      }
    }
    for (const key of keys) {
      map.set(key, value);
    }
  }

  /** The topic source of an area: its own, else the default. */
  private _sourceOf(area: string): HubTopics | undefined {
    return this._sources.get(area) ?? this._sources.get(DEFAULT);
  }

  /**
   * Subscribes the topics needed now, one consumer per topic source, one change at a time; never
   * awaited by a listener, since the consumer that runs a listener stops when the topics change.
   * A source and mode that fails is logged and the others go on; while the hub runs, the whole
   * sync is tried again with a growing wait until every source and mode follows the needs.
   */
  private _resync(): void {
    this._sync = this._sync
      .then(async () => {
        const wanted = new Map<HubTopics, Map<HubTopicMode, Set<string>>>();
        if (this._isStarted) {
          for (const [needKey, topics] of this._needs) {
            const { area, mode } = this._split(needKey);
            const source = this._sourceOf(area);
            if (source !== undefined) {
              const byMode = wanted.get(source) ?? new Map<HubTopicMode, Set<string>>();
              const set = byMode.get(mode) ?? new Set<string>();
              topics.forEach((_listeners, topic) => set.add(topic));
              byMode.set(mode, set);
              wanted.set(source, byMode);
            }
          }
        }
        let failures = 0;
        for (const source of new Set([...this._subscriptions.keys(), ...wanted.keys()])) {
          for (const mode of ['broadcast', 'shared'] as const) {
            const topics = [...(wanted.get(source)?.get(mode) ?? [])].sort();
            try {
              await this._follow(source, mode, topics);
            } catch (e) {
              failures += 1;
              log.warn('the hub topics could not be subscribed', BaseError.cast(e), {
                mode,
                topics,
              });
            }
          }
        }
        if (failures === 0) {
          this._topicRetry.clear();
        } else if (this._isStarted) {
          this._topicRetry.schedule();
        }
      })
      .catch((e: unknown) => {
        log.warn('the hub topics could not be subscribed', BaseError.cast(e));
      });
  }

  /** The area and the mode of a need's key. */
  private _split(needKey: string): { area: string; mode: HubTopicMode } {
    const at = needKey.indexOf('\u0000');
    return {
      area: needKey.slice(0, at),
      mode: needKey.slice(at + 1) === 'shared' ? 'shared' : 'broadcast',
    };
  }

  /** Makes the consumer of a topic source and a mode read these topics. */
  private async _follow(
    source: HubTopics,
    mode: HubTopicMode,
    topics: readonly string[],
  ): Promise<void> {
    const byMode = this._subscriptions.get(source) ?? new Map<HubTopicMode, Subscription>();
    const current = byMode.get(mode);
    if ((current?.topics ?? []).join(' ') === topics.join(' ')) {
      return;
    }
    try {
      if (current !== undefined) {
        // Kept until its stop succeeds, so a later try (or `hub.stop`) can still stop it; a new
        // consumer next to it would hear its topics twice.
        await this._bounded(current.stop(), { step: 'stop', mode, topics: current.topics });
        byMode.delete(mode);
      }
      if (topics.length > 0) {
        const params = { step: 'subscribe', mode, topics };
        const stop = await this._bounded(
          source.subscribe(
            topics,
            (topic, key, data) => this._hear(source, mode, topic, key, data),
            {
              mode,
            },
          ),
          params,
          (late) => {
            this._stopLate(late, params);
          },
        );
        byMode.set(mode, { stop, topics });
      }
    } finally {
      if (byMode.size === 0) {
        this._subscriptions.delete(source);
      } else {
        this._subscriptions.set(source, byMode);
      }
    }
  }

  /**
   * Hands a message to every listener of its topic in the areas of its source and mode. In the
   * `broadcast` mode a listener that fails is logged; in the `shared` mode the failures fail the
   * message, after every listener ran.
   */
  private async _hear(
    source: HubTopics,
    mode: HubTopicMode,
    topic: string,
    key: string | undefined,
    data: unknown,
  ): Promise<void> {
    const listeners = [...this._needs]
      .filter(([needKey]) => {
        const need = this._split(needKey);
        return need.mode === mode && this._sourceOf(need.area) === source;
      })
      .flatMap(([, topics]) => [...(topics.get(topic) ?? [])]);
    const results = await Promise.allSettled(listeners.map(async (l) => l(data, key)));
    const failures = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    if (failures.length === 0) {
      return;
    }
    if (mode === 'shared') {
      throw failures.length === 1
        ? failures[0]
        : MultipleError.of(failures.map((f) => BaseError.cast(f)));
    }
    for (const failure of failures) {
      log.error('a hub topic listener failed', BaseError.cast(failure), { topic });
    }
  }

  /**
   * Consumes a downstream channel; a failure is logged and the channel is kept for the background
   * tries.
   * @returns Whether it is consumed (or the hub stopped meanwhile, so it needs nothing more).
   */
  private async _listen(
    transport: HookTransport,
    area: HubArea,
    channel: HubChannel,
  ): Promise<boolean> {
    const generation = this._generation;
    const params = { step: 'consume', area: area.name, channel: channel.channel };
    try {
      const consumed = transport.consume(
        channel.channel,
        async (data) => {
          try {
            const opened = await this._open(area, channel.channel, data);
            if (!opened.ok) {
              return;
            }
            await channel.apply(opened.data);
          } catch (e) {
            log.error('a hub item could not be applied', BaseError.cast(e), {
              channel: channel.channel,
            });
          }
        },
        { mode: channel.mode },
      );
      // A consume that answers after its time limit is stopped: the background tries consume the
      // channel again, and two consumers would apply every item twice.
      const stop = await this._bounded(consumed, params, (late) => {
        this._stopLate(late, params);
      });
      if (generation === this._generation) {
        this._stops.push(stop);
      } else {
        // The hub stopped while the consume was on its way: nobody would stop it later.
        await stop().catch((e: unknown) => {
          log.warn('a hub channel could not be stopped', BaseError.cast(e), {
            channel: channel.channel,
          });
        });
      }
      return true;
    } catch (e) {
      log.warn('a hub channel could not be listened to', BaseError.cast(e), {
        channel: channel.channel,
      });
      return false;
    }
  }

  /** Tries the channels that could not be consumed again; plans the next try for those still failing. */
  private async _retryChannels(): Promise<void> {
    const generation = this._generation;
    const failed = this._failedChannels.splice(0);
    const left: FailedChannel[] = [];
    for (const item of failed) {
      if (generation !== this._generation) {
        return;
      }
      if (!(await this._listen(item.transport, item.area, item.channel))) {
        left.push(item);
      }
    }
    if (generation !== this._generation) {
      return;
    }
    this._failedChannels.push(...left);
    if (this._failedChannels.length === 0) {
      this._channelRetry.clear();
    } else {
      this._channelRetry.schedule();
    }
  }

  /**
   * Checks the keys at start (a short one or a PEM that is not an Ed25519 key stops it). Downstream
   * messages taken without a signature stop the start in production (`hubSigning.isKeyRequired`:
   * `deployment.environment`, production until it is stated, outside local runs;
   * `leyyo.core.hub.signature.required`) and are warned about once in the other environments,
   * outside local runs.
   * @throws {DeveloperError} `leyyo.core.hub.signature.required` in production without a key.
   */
  private async _checkSigning(): Promise<void> {
    let isUnsigned = false;
    let isShared = false;
    for (const area of this._areas.values()) {
      const listens = (area.channels?.length ?? 0) > 0 || area.resync !== undefined;
      if (!listens || this.transportOf(area.name) === undefined) {
        continue;
      }
      const keys = hubSigning.keysOf(area.signingKeys?.());
      const current = keys.current;
      // Reading the keys checks their bytes too, before the first message needs them.
      for (const key of [keys.current, keys.previous]) {
        if (key !== undefined) {
          await hubSigning.keyIdOf(key);
        }
      }
      if (current === undefined) {
        isUnsigned = true;
      } else if (!hubSigning.isKeyPair(current)) {
        isShared = true;
      }
    }
    const common = config.isLoaded ? config.get(CommonConfig) : undefined;
    const isLocal = common?.isLocal === true;
    if (isUnsigned && hubSigning.isKeyRequired) {
      // Production never takes unsigned commands: anyone on the transport could send them. The
      // environment is `deployment.environment`, production until it is stated.
      throw new DeveloperError(
        'leyyo.core.hub.signature.required',
        'the hub would take downstream messages without a signature in production',
        {
          hint: 'Anyone who can publish to the hub transport could change levels, watched errors or config values; in production (also while neither DEPLOY_ENV nor NODE_ENV states the environment) the hub starts only with a key to check them.',
          fix: 'Set HUB_VERIFY_KEY to the public Ed25519 key of the central application, which signs with its private key (HUB_SIGNING_KEY); on a developer machine set DEPLOY_ENV=development or IS_LOCAL=true.',
        },
      );
    }
    if (isUnsigned && common !== undefined && !isLocal) {
      developerWarnings.warn(
        'leyyo.core.hub.signature.none',
        'the hub takes downstream messages without a signature',
        {
          hint: 'Anyone who can publish to the hub transport can change levels, watched errors or config values.',
          fix: 'Set HUB_VERIFY_KEY to the public Ed25519 key of the central application, which signs with its private key (HUB_SIGNING_KEY).',
        },
      );
    }
    if (isShared && common !== undefined && !isLocal) {
      developerWarnings.warn(
        'leyyo.core.hub.signature.shared',
        'the hub checks downstream messages with a shared key',
        {
          hint: 'Every service that holds an HMAC key can sign commands with it: one leaked pod can silence the logs or change config values of all.',
          fix: 'Give the central application an Ed25519 private key (HUB_SIGNING_KEY, PEM) and the services only its public key (HUB_VERIFY_KEY).',
        },
      );
    }
  }

  /**
   * The data of a downstream message without its signature, when its signature holds (or no key
   * is set outside production: `hubSigning.openCommand`); a refused message is warned about, at
   * most once a minute per channel and reason.
   */
  private async _open(
    area: HubArea,
    channel: string,
    data: unknown,
  ): Promise<{ ok: true; data: unknown } | { ok: false }> {
    const opened = await hubSigning.openCommand(
      channel,
      data,
      hubSigning.keysOf(area.signingKeys?.()),
    );
    if (opened.ok) {
      return opened;
    }
    this._warnDrop(channel, opened.reason);
    return { ok: false };
  }

  private _warnDrop(channel: string, reason: HubRefusal): void {
    const key = `${channel}\u0000${reason}`;
    const now = Date.now();
    const drop = this._drops.get(key);
    if (drop !== undefined && now - drop.at < DROP_WARN_MS) {
      drop.count += 1;
      return;
    }
    this._drops.set(key, { at: now, count: 0 });
    log.warn('a hub message without a valid signature is dropped', {
      channel,
      reason,
      ...(drop === undefined || drop.count === 0 ? {} : { droppedSince: drop.count }),
    });
  }

  /**
   * Waits for a call to the transport or the topic source at most `HUB_CALL_TIMEOUT_MS`; a call
   * that takes longer rejects with a `HubTimeoutError` carrying `params`, so a transport that
   * never answers cannot hold the start. A value that comes after the time limit goes to `onLate`
   * (what it opened is stopped there); a late failure is ignored, it was reported as the timeout.
   */
  private _bounded<T>(
    work: Promise<T>,
    params: HubCallParams,
    onLate?: (value: T) => void,
  ): Promise<T> {
    const timeoutMs = hubCallTimeoutMs();
    // A transport that returns no promise is treated like one that answered at once.
    const answer = Promise.resolve(work);
    if (timeoutMs === 0) {
      return answer;
    }
    return new Promise<T>((resolve, reject) => {
      let isLate = false;
      const timer = setTimeout(() => {
        isLate = true;
        reject(new HubTimeoutError({ ...params, timeoutMs }));
      }, timeoutMs);
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void }).unref?.();
      answer.then(
        (value) => {
          if (isLate) {
            onLate?.(value);
            return;
          }
          clearTimeout(timer);
          resolve(value);
        },
        (e: unknown) => {
          if (!isLate) {
            clearTimeout(timer);
            reject(BaseError.cast(e));
          }
        },
      );
    });
  }

  /** Stops what a call opened after its time limit (a consumer, a subscription); logs both. */
  private _stopLate(stop: () => Promise<void>, params: HubCallParams): void {
    log.warn('a hub call answered after its time limit; what it opened is stopped', params);
    void Promise.resolve()
      .then(stop)
      .catch((e: unknown) => {
        log.warn('a hub channel could not be stopped', BaseError.cast(e), params);
      });
  }

  /**
   * Listens first, then takes the state, then declares, so nothing that comes down is missed. A
   * channel that cannot be consumed is tried again in the background (`_retryChannels`).
   */
  private async _startArea(transport: HookTransport, area: HubArea): Promise<void> {
    for (const channel of area.channels ?? []) {
      if (channel.isOn?.() === false) {
        continue;
      }
      if (!(await this._listen(transport, area, channel))) {
        this._failedChannels.push({ transport, area, channel });
      }
    }
    const resync = area.resync;
    if (resync?.isOn() === true) {
      try {
        const answer = await this._bounded(
          transport.request(
            resync.channel,
            await hubSigning.signReport(resync.channel, resync.request()),
          ),
          { step: 'request', area: area.name, channel: resync.channel },
        );
        const opened = await this._open(area, resync.channel, answer);
        if (opened.ok) {
          await resync.apply(opened.data);
        }
      } catch (e) {
        // The pod starts with its own state; the next change brings it on.
        log.warn('the hub state could not be taken at start', BaseError.cast(e), {
          channel: resync.channel,
        });
      }
    }
    let declaration: object | undefined;
    try {
      declaration = await area.declare?.();
    } catch (e) {
      log.warn('a hub declaration could not be built', BaseError.cast(e), { area: area.name });
    }
    if (declaration !== undefined) {
      try {
        // The version of the service goes with every declaration (`docs/hooks.md`, section 6.5).
        const channel = `${area.name}.declared`;
        await this._bounded(
          transport.send(
            channel,
            await hubSigning.signReport(channel, {
              ...declaration,
              ...(systemInfo.version === undefined ? {} : { serviceVersion: systemInfo.version }),
            }),
          ),
          { step: 'send', area: area.name, channel },
        );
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

import { DeveloperError } from '../errors/base.error.ts';
import { attachGuard } from '../provider/attach-guard.ts';
import { testResets } from '../registry/test-resets.ts';
import type { DigestKey, HookTransport } from './hook-transport.ts';
import { sourceHooks } from './source-hook.ts';
import { hubSigning } from './hub-signing.ts';
import type { HubArea, HubAreaState } from './hub-area.ts';
import { HubAreaRunner } from './hub-area-runner.ts';
import { HubSignatureGate } from './hub-signature-gate.ts';
import { HubSlots } from './hub-slots.ts';
import {
  HubTopicRouter,
  type HubNeedOptions,
  type HubTopicListener,
  type HubTopics,
} from './hub-topic-router.ts';

export type { HubArea, HubChannel, HubResync, HubAreaState, HubChannelState } from './hub-area.ts';
export type {
  HubNeedOptions,
  HubTopicListener,
  HubTopicMode,
  HubTopics,
} from './hub-topic-router.ts';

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
   * The registered areas, sorted, with what of each is used: whether it has a transport, and which
   * of its channels are on.
   */
  areas(): readonly HubAreaState[];
  /**
   * Sends the declaration of an area again (`{area}.declared`), when what it declares changed while
   * the service runs (a lazy class was loaded). Nothing before the start, after the stop, or
   * without a transport for the area; a failure is logged and tried again in the background.
   */
  redeclare(area: string): Promise<void>;
  /**
   * Takes the state of an area again (`HubArea.resync`), before work that must not run on an old one
   * (a purge that asks which records are held).
   * @returns Whether it was taken and applied; `false` before the start, after the stop, without a
   * transport or a resync that is on, or when the central application did not answer (logged).
   */
  refresh(area: string): Promise<boolean>;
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
  /**
   * Stops listening and ends the background work of the areas (`HubArea.halt`); the lifecycle
   * calls it before the drain hooks.
   */
  stop(): Promise<void>;
  /**
   * Forgets the transports, the topic sources, the needs and the listening; the areas stay. Only
   * for tests.
   */
  $testReset(): void;
}

class HubImpl implements Hub {
  private readonly _transports = new HubSlots<HookTransport>(
    'transport',
    'hub.use(httpHookTransport(client))',
  );
  private readonly _areas = new Map<string, HubArea>();
  private readonly _gate = new HubSignatureGate();
  private readonly _runner = new HubAreaRunner(this._gate);
  private readonly _topics = new HubTopicRouter();
  private _isStarted = false;
  private _isForwarding = false;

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
    return this._transports.default;
  }

  get topics(): readonly string[] {
    return this._topics.topics;
  }

  transportOf(area: string): HookTransport | undefined {
    return this._transports.of(area);
  }

  use(transport: HookTransport, options: HubUseOptions = {}): void {
    attachGuard.check({ kind: 'hub transport', name: 'hub', owner: '@leyyo/core' });
    this._transports.attach(transport, options.areas);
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
    this._topics.use(topics, options.areas);
  }

  need(
    area: string,
    topic: string,
    listener: HubTopicListener,
    options: HubNeedOptions = {},
  ): () => void {
    return this._topics.need(area, topic, listener, options);
  }

  whenSynced(): Promise<void> {
    return this._topics.whenSynced();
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

  areas(): readonly HubAreaState[] {
    return [...this._areas.values()]
      .map((area) => {
        const isAttached = this.transportOf(area.name) !== undefined;
        const { resync } = area;
        return {
          area: area.name,
          isAttached,
          channels: [
            ...(area.channels ?? []).map((c) => ({
              channel: c.channel,
              direction: 'downstream' as const,
              mode: c.mode,
              isOn: isAttached && c.isOn?.() !== false,
            })),
            ...(resync === undefined
              ? []
              : [
                  {
                    channel: resync.channel,
                    direction: 'request' as const,
                    isOn: isAttached && resync.isOn(),
                  },
                ]),
          ],
        };
      })
      .sort((a, b) => (a.area < b.area ? -1 : 1));
  }

  async redeclare(name: string): Promise<void> {
    const area = this._areas.get(name);
    const transport = this.transportOf(name);
    if (this._isStarted && area !== undefined && transport !== undefined) {
      await this._runner.redeclare(transport, area);
    }
  }

  async refresh(name: string): Promise<boolean> {
    const area = this._areas.get(name);
    const transport = this.transportOf(name);
    return this._isStarted && area?.resync?.isOn() === true && transport !== undefined
      ? this._runner.refresh(transport, area)
      : false;
  }

  async start(): Promise<void> {
    if (this._isStarted) {
      return;
    }
    this._isStarted = true;
    this._topics.open();
    const transportOf = (area: string): HookTransport | undefined => this.transportOf(area);
    await this._gate.check(this._areas.values(), transportOf);
    await this._runner.start(this._areas.values(), transportOf);
    await this._topics.sync();
  }

  async stop(): Promise<void> {
    this._isStarted = false;
    this._runner.halt();
    this._runner.haltAreas(this._areas.values(), (area) => this.transportOf(area));
    await this._topics.close();
    await this._runner.close();
  }

  $testReset(): void {
    this._isForwarding = false;
    this._transports.clear();
    this._isStarted = false;
    this._runner.reset();
    this._topics.reset();
    this._gate.reset();
    hubSigning.$testReset();
  }
}

/** The hub of the application: `hub.use(httpHookTransport(client))` in its startup code. */
export const hub: Hub = new HubImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.hub', () => {
  hub.$testReset();
});

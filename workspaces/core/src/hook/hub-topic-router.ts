import { BaseError } from '../errors/base.error.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { logger } from '../log/logger.ts';
import type { HookConsumeOptions } from './hook-transport.ts';
import { hubCallGuard } from './hub-call-guard.ts';
import { HubRetry } from './hub-retry.ts';
import { HubSlots } from './hub-slots.ts';

const log = logger.named('leyyo.core.Hub');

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

/** One consumer of a topic source and the topics it reads. */
interface Subscription {
  readonly stop: () => Promise<void>;
  readonly topics: readonly string[];
}

/**
 * The domain topics of the hub: the topic sources of the areas, the needs of the areas, and the
 * consumers that follow them, one per topic source and mode.
 * @internal
 */
export class HubTopicRouter {
  private readonly _sources = new HubSlots<HubTopics>(
    'topic source',
    "hub.useTopics(brokerHubTopics('main'))",
  );
  /** `area` NUL `mode` → topic → listeners. */
  private _needs = new Map<string, Map<string, Set<HubTopicListener>>>();
  /** A topic source → its consumer of each mode. */
  private _subscriptions = new Map<HubTopics, Map<HubTopicMode, Subscription>>();
  private _isStarted = false;
  private _sync: Promise<void> = Promise.resolve();
  private readonly _topicRetry = new HubRetry(() => {
    this._resync();
  });

  /** The domain topics subscribed now, sorted. */
  get topics(): readonly string[] {
    return [
      ...new Set(
        [...this._subscriptions.values()].flatMap((byMode) =>
          [...byMode.values()].flatMap((s) => s.topics),
        ),
      ),
    ].sort();
  }

  /** Attaches a topic source: the default without `areas`, else the one of those areas. */
  use(topics: HubTopics, areas: readonly string[] | undefined): void {
    this._sources.attach(topics, areas);
  }

  /**
   * Needs a domain topic for an area; the returned function ends the need (`Hub.need` says the
   * rest).
   */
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

  /** Resolves when the subscriptions follow every need. */
  whenSynced(): Promise<void> {
    return this._sync;
  }

  /** From now on the needs are subscribed (at the next `sync`, or the next change of a need). */
  open(): void {
    this._isStarted = true;
  }

  /** Makes the subscriptions follow the needs, and waits for it. */
  async sync(): Promise<void> {
    this._resync();
    await this._sync;
  }

  /** Stops every consumer and the background tries. */
  async close(): Promise<void> {
    this._isStarted = false;
    await this.sync();
    // A consumer that could not be stopped stays in `_subscriptions`; nothing tries it again now.
    this._topicRetry.clear();
  }

  /** Forgets the topic sources, the needs and the consumers, without stopping them. */
  reset(): void {
    this._sources.clear();
    this._needs = new Map();
    this._subscriptions = new Map();
    this._isStarted = false;
    this._sync = Promise.resolve();
    this._topicRetry.clear();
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
            const source = this._sources.of(area);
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
        await hubCallGuard.bounded(current.stop(), { step: 'stop', mode, topics: current.topics });
        byMode.delete(mode);
      }
      if (topics.length > 0) {
        const params = { step: 'subscribe', mode, topics };
        const stop = await hubCallGuard.bounded(
          source.subscribe(
            topics,
            (topic, key, data) => this._hear(source, mode, topic, key, data),
            {
              mode,
            },
          ),
          params,
          (late) => {
            hubCallGuard.stopLate(late, params);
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
        return need.mode === mode && this._sources.of(need.area) === source;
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
}

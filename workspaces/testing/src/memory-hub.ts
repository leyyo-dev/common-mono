import {
  DeveloperError,
  hookReplyTool,
  ServiceUnavailableError,
  type HookConsumeOptions,
  type HookReply,
  type HookTransport,
} from '@leyyo/core';

/** What a service sent to, or asked, a `MemoryHub`. */
export interface HubItem {
  readonly channel: string;
  /** As it arrived: a copy made through JSON. */
  readonly data: unknown;
  /** The service whose transport it came from. */
  readonly service: string;
}

/** Answers the requests of a channel; what it throws reaches the asker as over a real transport. */
export type HubAnswer = (data: unknown, service: string) => unknown;

interface Listener {
  readonly service: string;
  readonly mode: 'shared' | 'broadcast';
  readonly handler: (data: unknown) => Promise<void>;
}

interface HeldItem {
  readonly channel: string;
  readonly data: unknown;
}

/**
 * The hub in memory, the other side of a hook transport: it answers what a service asks, takes what
 * it sends and publishes to every service attached. What crosses is copied through JSON, so a
 * `Date`, a `Map` or an `undefined` arrives as it would over a broker or HTTP.
 * ```ts
 * const central = MemoryHub.create();
 * central.answer('config.values', () => ({ version: 3, config: {} }));
 * hub.use(central.transport());
 * await hub.start();
 * await central.publish('config.values-changed', { version: 4, config: {} });
 * ```
 * It signs nothing: `await hubSigning.sign(channel, data, keys)` makes what a signed test publishes.
 * A message that comes twice is published twice.
 */
export class MemoryHub {
  /** What the services sent, in order. */
  readonly sent: HubItem[] = [];
  /** What the services asked, in order, also what nobody answered. */
  readonly asked: HubItem[] = [];
  /** Nobody can reach it: every send, request, consume and publish is a `ServiceUnavailableError`. */
  isDown = false;
  private readonly _answers = new Map<string, HubAnswer>();
  private readonly _listeners = new Map<string, Set<Listener>>();
  /** How many items each service was given on a channel by its shared listeners. */
  private readonly _turns = new Map<string, number>();
  private _held: HeldItem[] | undefined;

  private constructor() {
    // Made with `create`, as the other memory servers of leyyo.
  }

  /** A new hub nobody is attached to. */
  static create(): MemoryHub {
    return new MemoryHub();
  }

  /** The channels listened to now, with their mode. */
  get consumed(): ReadonlyMap<string, 'shared' | 'broadcast'> {
    const modes = new Map<string, 'shared' | 'broadcast'>();
    for (const [channel, listeners] of this._listeners) {
      for (const { mode } of listeners) {
        modes.set(channel, mode);
      }
    }
    return modes;
  }

  /** A transport of a new instance (a pod) of `service`. */
  transport(service = 'test'): HookTransport {
    return {
      // Taken at once, so a test reads `sent` right after the code that sends without waiting.
      send: (channel, data) =>
        new Promise<void>((resolve) => {
          if (this.isDown) {
            throw new ServiceUnavailableError();
          }
          this.sent.push({ channel, data: this._copy(data), service });
          resolve();
        }),
      request: async <R>(channel: string, data?: object): Promise<R> => {
        await this._reach();
        const item: HubItem = { channel, data: this._copy(data), service };
        this.asked.push(item);
        return hookReplyTool.unwrap(this._copy(await this._reply(item)) as HookReply<R>);
      },
      consume: async (channel, handler, options) => {
        await this._reach();
        return this._listen(channel, service, handler, options);
      },
    };
  }

  /** Answers the requests of a channel from now on, instead of the answer before. */
  answer(channel: string, answer: HubAnswer): void {
    this._answers.set(channel, answer);
  }

  /**
   * Publishes to the listeners of a channel, the `broadcast` ones each, the `shared` ones in turn,
   * one per service, and waits for them. Answers how many got it: 0 when nobody listens, or while
   * messages are held. Rejects with what a listener threw; the others got it all the same.
   */
  async publish(channel: string, data: unknown): Promise<number> {
    await this._reach();
    const item: HeldItem = { channel, data: this._copy(data) };
    if (this._held !== undefined) {
      this._held.push(item);
      return 0;
    }
    return this._deliver(item);
  }

  /** Keeps what is published from now on until `release`: messages that come late. */
  hold(): void {
    this._held ??= [];
  }

  /** Delivers what was held, `reversed` in the opposite order; answers how many deliveries it made. */
  async release(order?: 'reversed'): Promise<number> {
    const held = this._held ?? [];
    this._held = undefined;
    let count = 0;
    for (const item of order === 'reversed' ? held.reverse() : held) {
      count += await this._deliver(item);
    }
    return count;
  }

  /** Every call answers later, as over a network, or not at all. */
  private async _reach(): Promise<void> {
    await Promise.resolve();
    if (this.isDown) {
      throw new ServiceUnavailableError();
    }
  }

  private async _reply({ channel, data, service }: HubItem): Promise<HookReply<unknown>> {
    const answer = this._answers.get(channel);
    if (answer === undefined) {
      throw new DeveloperError('leyyo.common.testing.not-answered', 'Nobody answers the channel', {
        channel,
        hint: 'A real transport would wait until its time limit; the memory hub says at once that the test gave no answer.',
        fix: `Give one before the service asks: central.answer('${channel}', () => ({ ... })).`,
      });
    }
    try {
      return hookReplyTool.ok(await answer(data, service));
    } catch (e) {
      return hookReplyTool.fail(e);
    }
  }

  private _listen(
    channel: string,
    service: string,
    handler: Listener['handler'],
    options?: HookConsumeOptions,
  ): () => Promise<void> {
    const listener: Listener = { service, handler, mode: options?.mode ?? 'shared' };
    const listeners = this._listeners.get(channel) ?? new Set();
    this._listeners.set(channel, listeners.add(listener));
    return () => {
      listeners.delete(listener);
      return Promise.resolve();
    };
  }

  private async _deliver({ channel, data }: HeldItem): Promise<number> {
    const chosen = this._chosen(channel);
    // Each has a copy of its own: what one changes, no other sees.
    const running = chosen.map(async (l) => l.handler(this._copy(data)));
    await Promise.allSettled(running);
    await Promise.all(running);
    return chosen.length;
  }

  /** Every broadcast listener, and of the shared ones the next of each service. */
  private _chosen(channel: string): Listener[] {
    const all = [...(this._listeners.get(channel) ?? [])];
    const chosen = all.filter((l) => l.mode === 'broadcast');
    const shared = Map.groupBy(
      all.filter((l) => l.mode === 'shared'),
      (l) => l.service,
    );
    for (const [service, listeners] of shared) {
      const key = `${channel} ${service}`;
      const turn = this._turns.get(key) ?? 0;
      this._turns.set(key, turn + 1);
      const next = listeners[turn % listeners.length];
      if (next !== undefined) {
        chosen.push(next);
      }
    }
    return chosen;
  }

  private _copy(data: unknown): unknown {
    return data === undefined ? undefined : JSON.parse(JSON.stringify(data));
  }
}

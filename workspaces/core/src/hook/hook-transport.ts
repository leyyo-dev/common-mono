/**
 * Carries the events of a hook and the commands back (`docs/hooks.md`): Leyyo's HTTP transport
 * (`@leyyo/http`), its broker transport (`@leyyo/broker`), or one of the application's own. A
 * channel is `{area}.{event}` or `{area}.{command}` in kebab-case (`sql.opened`).
 */
export interface HookTransport {
  /** Sends one event of a channel. */
  send(channel: string, data: object): Promise<void>;
  /** Asks the other side for data of a channel and waits for the answer. */
  request<R>(channel: string, data?: object): Promise<R>;
  /**
   * Listens to a channel the other side writes to; returns what stops it. `shared` (the default)
   * gives each item to one instance of the service, `broadcast` to every instance.
   */
  consume(
    channel: string,
    handler: (data: unknown) => Promise<void>,
    options?: HookConsumeOptions,
  ): Promise<() => Promise<void>>;
}

/** How a transport consumes a channel. */
export interface HookConsumeOptions {
  /**
   * `shared` (default): each item reaches one instance of the service (a trigger, a clear).
   * `broadcast`: every instance gets every item (a pause, a cancel, clearing a cache).
   */
  readonly mode?: 'shared' | 'broadcast';
}

/** The key secrets are digested with: the same in every service, kept in a secret of its own. */
export interface DigestKey {
  /** Names the key, so it can rotate. */
  readonly id: string;
  /** The key itself. */
  readonly secret: string;
}

/** What a hook over a transport is given besides its transport. */
export interface TransportHookOptions {
  /** The key secrets of its events are digested with; without it they are left out. */
  readonly digestKey?: DigestKey;
}

/** What `.hook(...)` takes besides the hook: its digest key, and whether it overrides. */
export interface HookAddOptions extends TransportHookOptions {
  /**
   * A default hook (of every data source, of an area) runs for every connection that has no hooks
   * of its own; with `override` it runs also for those, and their own hooks are skipped.
   */
  readonly override?: boolean;
}

/** Whether a value given to `.hook(...)` is a transport rather than a hook. */
export function isHookTransport(value: object): value is HookTransport {
  const candidate = value as Partial<HookTransport>;
  return (
    typeof candidate.send === 'function' &&
    typeof candidate.request === 'function' &&
    typeof candidate.consume === 'function'
  );
}

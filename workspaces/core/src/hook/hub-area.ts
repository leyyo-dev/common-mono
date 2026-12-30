import type { HookConsumeOptions } from './hook-transport.ts';
import type { HubSigningKeys } from './hub-signing.ts';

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
  /**
   * Ends the area's own background work (a refresh timer) when the hub stops; called only for an
   * area that has a transport. What it throws is logged.
   */
  halt?(): void;
}

/** Whether a channel the service listens to, or asks, is used in this process. */
export interface HubChannelState {
  readonly channel: string;
  /** `downstream`: listened to; `request`: the state asked for at start (`HubArea.resync`). */
  readonly direction: 'downstream' | 'request';
  /** Of a downstream one: `broadcast` or `shared`. */
  readonly mode?: HubChannel['mode'];
  /** The area has a transport and the setting of the channel is on. */
  readonly isOn: boolean;
}

/**
 * How an area stands in this process (`hub.areas()`). An area no code registered is not here: what a
 * package offers beside these is in its manifest.
 */
export interface HubAreaState {
  readonly area: string;
  /** Whether it has a transport, its own or the default; without one nothing goes up or comes down. */
  readonly isAttached: boolean;
  readonly channels: readonly HubChannelState[];
}

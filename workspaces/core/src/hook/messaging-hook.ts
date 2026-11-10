import { systemInfo } from '../config/system.ts';
import { testResets } from '../registry/test-resets.ts';
import type { HookEmitScope, HookSet } from './hook-set.ts';
import type { HookConsumeOptions } from './hook-transport.ts';
import type { MessagingKind } from './messaging-kind.ts';
import { messagingPolicyTool, type MessagingPolicy } from './messaging-policy.ts';
import type { MessagingRole } from './messaging-role.ts';
import type { SourceHook } from './source-hook.ts';

/** An endpoint of a messaging area as it is reported (`docs/hooks.md`, section 7). */
export interface MessagingEndpoint {
  /** The application (`orders-service`); `unknown` without one. */
  readonly service: string;
  /** The process's host name: the pod in Kubernetes. */
  readonly pod: string;
  /** `broker`, `queue`, `pubsub`, `mqtt`. */
  readonly area: string;
  /** The driver: `kafka`, `rabbitmq`, `redis`. */
  readonly tech: string;
  /** The name of the connection. */
  readonly source: string;
  readonly role: MessagingRole;
  /** The topic, queue, channel, pattern or filter. */
  readonly target: string;
  /** The logical consumer group; the pod part of a broadcast group goes as `pod`. */
  readonly group?: string;
  readonly mode?: NonNullable<HookConsumeOptions['mode']>;
  /** What the reader is for (`invoice-generator`). */
  readonly purpose?: string;
  /** The target is a pattern or a filter, not one name. */
  readonly isPattern?: boolean;
  /** Why it is there, in a few words, from the code. */
  readonly reason?: string;
  /** The driver's own: the Kafka partitions of the pod, the RabbitMQ queue, the NATS durable. */
  readonly details?: Readonly<Record<string, unknown>>;
  /** The policy of the target, when it was given by its policy (section 7.2). */
  readonly policy?: MessagingPolicy;
  /** The service is not in the policy's `access` for its role. */
  readonly isOutsidePolicy?: boolean;
  readonly kind: MessagingKind;
  /** When it was reported, ISO 8601. */
  readonly at: string;
}

/**
 * How an endpoint went since its last stats (`docs/hooks.md`, section 7.3): counts, never values
 * of messages.
 */
export interface MessagingStats {
  /** When the counting started, ISO 8601: the previous stats, or the first message. */
  readonly since: string;
  /** Messages handled (a reader) or written (a writer). */
  readonly done: number;
  /** Handler runs (a reader) or writes (a writer) that failed; a retry counts again. */
  readonly failed: number;
  /** Messages a reader moved to the dead letters. */
  readonly deadLettered: number;
  /** The time of the last message, ISO 8601; missing when none came yet. */
  readonly lastAt?: string;
  /** Messages waiting for the reader, where the driver can tell it (Kafka). */
  readonly lag?: number;
}

/** An endpoint with its stats. */
export interface MessagingEndpointStats extends MessagingEndpoint {
  readonly stats: MessagingStats;
}

/**
 * The counter of an endpoint, called by its base with every message: each call is one number
 * write, so it costs nothing worth measuring.
 */
export interface MessagingCounter {
  /** A message handled (a reader) or written (a writer). */
  done(): void;
  /** A handler run or a write failed. */
  failed(): void;
  /** A message moved to the dead letters. */
  deadLettered(): void;
}

/** The hook of a messaging area: the events of its connections and of its endpoints. */
export interface MessagingHook extends SourceHook {
  /** An endpoint is declared in code (a subscribe); again every 7 days. */
  endpointDeclared?(event: MessagingEndpoint): void | Promise<void>;
  /** An endpoint read or wrote its first message; again every 7 days when used since. */
  endpointObserved?(event: MessagingEndpoint): void | Promise<void>;
  /** The driver's assignment of a reader changed (a Kafka rebalance). */
  endpointAssigned?(event: MessagingEndpoint): void | Promise<void>;
  /** How an endpoint went since its last stats; every 5 minutes, while it is used or lags. */
  endpointStats?(event: MessagingEndpointStats): void | Promise<void>;
}

/** What a messaging base gives about an endpoint. */
export interface MessagingEndpointInput {
  readonly area: string;
  readonly tech: string;
  readonly source: string;
  readonly role: MessagingRole;
  readonly target: string;
  readonly group?: string;
  readonly mode?: NonNullable<HookConsumeOptions['mode']>;
  readonly purpose?: string;
  readonly isPattern?: boolean;
  readonly reason?: string;
  readonly details?: Readonly<Record<string, unknown>>;
  /** The policy of the target, when it was given by its policy. */
  readonly policy?: MessagingPolicy;
  /** The connection's own hooks (`.hook(...)` of its setup), when it has any. */
  readonly own?: HookSet<MessagingHook> | undefined;
}

/**
 * Reports the endpoints of the messaging areas; their bases call it. Nothing is built while no
 * hook would take it, and nothing ever waits or fails the work.
 */
export interface MessagingHookTool {
  /** Reports a declared endpoint once per process; it is sent again every 7 days. */
  declared(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): void;
  /**
   * The marker of an endpoint, called with every message it reads or writes: the first call
   * reports it as observed, the others only mark it used (one boolean write), so the refresh
   * sends it again only when it was used.
   */
  observer(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): () => void;
  /** Reports a new assignment of a reader (its `details`) when it differs from the last one. */
  assigned(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): void;
  /**
   * The counter of an endpoint; its stats go up every 5 minutes when it counted something or its
   * `lag` tells a number. `lag` is asked only when a hook takes the stats; a failing one is left
   * out of that report.
   */
  counter(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    lag?: () => Promise<number | undefined>,
  ): MessagingCounter;
  /** Sends the refresh now. Only for tests. */
  $testRefresh(): void;
  /** Sends the stats now. Only for tests. */
  $testStats(): Promise<void>;
  /** Forgets every endpoint and stops the refresh. Only for tests. */
  $testReset(): void;
}

/** The refresh of declared and used endpoints. */
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

/** The period of the stats. */
const STATS_MS = 5 * 60 * 1000;

/** The counts of one endpoint since its last stats. */
class EndpointCounter implements MessagingCounter {
  doneCount = 0;
  failedCount = 0;
  deadCount = 0;
  sinceMs = Date.now();
  lastMs = 0;

  constructor(
    readonly hooks: HookSet<MessagingHook>,
    readonly input: MessagingEndpointInput,
    readonly lag: (() => Promise<number | undefined>) | undefined,
  ) {}

  done(): void {
    this.doneCount++;
    this.lastMs = Date.now();
  }

  failed(): void {
    this.failedCount++;
  }

  deadLettered(): void {
    this.deadCount++;
  }
}

/** One endpoint the tool remembers. */
interface Known {
  readonly hooks: HookSet<MessagingHook>;
  readonly input: MessagingEndpointInput;
  isDeclared: boolean;
  isObserved: boolean;
  isUsed: boolean;
  details: string | undefined;
}

let everySource: HookSet<MessagingHook> | undefined;

/**
 * Gives the tool the set of every data source's hooks; `source-hook.ts` does it.
 * @internal
 */
export function useEverySource(set: HookSet<MessagingHook>): void {
  everySource = set;
}

class MessagingHookToolImpl implements MessagingHookTool {
  private readonly _known = new Map<string, Known>();
  private readonly _counters = new Map<string, EndpointCounter>();
  private _timer: ReturnType<typeof setInterval> | undefined;
  private _statsTimer: ReturnType<typeof setInterval> | undefined;

  declared(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): void {
    const known = this._remember(hooks, input);
    if (!known.isDeclared) {
      known.isDeclared = true;
      this._send(known, 'endpointDeclared', 'declared');
    }
  }

  observer(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): () => void {
    const known = this._remember(hooks, input);
    return () => {
      known.isUsed = true;
      if (!known.isObserved) {
        known.isObserved = true;
        this._send(known, 'endpointObserved', 'observed');
      }
    };
  }

  assigned(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): void {
    const known = this._remember(hooks, input);
    const details = JSON.stringify(input.details ?? {});
    if (details !== known.details) {
      known.details = details;
      this._send({ ...known, input }, 'endpointAssigned', 'assigned');
    }
  }

  counter(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    lag?: () => Promise<number | undefined>,
  ): MessagingCounter {
    const key = this._keyOf(input);
    let counter = this._counters.get(key);
    if (counter === undefined) {
      counter = new EndpointCounter(hooks, input, lag);
      this._counters.set(key, counter);
      this._statsTimer ??= setInterval(() => {
        void this._stats();
      }, STATS_MS);
      this._statsTimer.unref();
    }
    return counter;
  }

  $testRefresh(): void {
    this._refresh();
  }

  $testStats(): Promise<void> {
    return this._stats();
  }

  $testReset(): void {
    this._known.clear();
    this._counters.clear();
    messagingPolicyTool.$testReset();
    if (this._timer !== undefined) {
      clearInterval(this._timer);
      this._timer = undefined;
    }
    if (this._statsTimer !== undefined) {
      clearInterval(this._statsTimer);
      this._statsTimer = undefined;
    }
  }

  private _keyOf(input: MessagingEndpointInput): string {
    return [input.area, input.source, input.role, input.target, input.group ?? ''].join('\u0000');
  }

  /** Sends the stats of every endpoint that counted something or lags, then starts again. */
  private async _stats(): Promise<void> {
    const now = Date.now();
    await Promise.all(
      [...this._counters.values()].map(async (counter) => {
        const { doneCount, failedCount, deadCount, sinceMs, lastMs } = counter;
        counter.doneCount = 0;
        counter.failedCount = 0;
        counter.deadCount = 0;
        counter.sinceMs = now;
        const scope = this._scopeOf(counter.input);
        if (counter.hooks.$leyyo.isIdle(scope)) {
          return;
        }
        let lag: number | undefined;
        if (counter.lag !== undefined) {
          try {
            lag = await counter.lag();
          } catch {
            lag = undefined;
          }
        }
        if (doneCount + failedCount + deadCount === 0 && !(lag !== undefined && lag > 0)) {
          return;
        }
        const stats: MessagingStats = {
          since: new Date(sinceMs).toISOString(),
          done: doneCount,
          failed: failedCount,
          deadLettered: deadCount,
          ...(lastMs === 0 ? {} : { lastAt: new Date(lastMs).toISOString() }),
          ...(lag === undefined ? {} : { lag }),
        };
        counter.hooks.$leyyo.emit(
          'endpointStats',
          () => ({ ...this._endpointOf(counter.input, 'stats'), stats }),
          scope,
        );
      }),
    );
  }

  private _scopeOf(input: MessagingEndpointInput): HookEmitScope<MessagingHook> {
    return { own: input.own, defaults: everySource === undefined ? [] : [everySource] };
  }

  private _remember(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): Known {
    const key = this._keyOf(input);
    let known = this._known.get(key);
    if (known === undefined) {
      known = {
        hooks,
        input,
        isDeclared: false,
        isObserved: false,
        isUsed: false,
        details: undefined,
      };
      this._known.set(key, known);
      this._timer ??= setInterval(() => {
        this._refresh();
      }, REFRESH_MS);
      this._timer.unref();
    }
    return known;
  }

  /** Sends the declared endpoints again, and the observed ones used since the last refresh. */
  private _refresh(): void {
    for (const known of this._known.values()) {
      if (known.isDeclared) {
        this._send(known, 'endpointDeclared', 'declared');
      }
      if (known.isObserved && known.isUsed) {
        this._send(known, 'endpointObserved', 'observed');
      }
      known.isUsed = false;
    }
  }

  private _send(
    known: Pick<Known, 'hooks' | 'input'>,
    event: 'endpointDeclared' | 'endpointObserved' | 'endpointAssigned',
    kind: MessagingKind,
  ): void {
    const scope = this._scopeOf(known.input);
    if (known.hooks.$leyyo.isIdle(scope)) {
      return;
    }
    known.hooks.$leyyo.emit(event, () => this._endpointOf(known.input, kind), scope);
  }

  private _endpointOf(input: MessagingEndpointInput, kind: MessagingKind): MessagingEndpoint {
    // Everything the base gave but its own hooks.
    const fields = Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'own'));
    const isOutside =
      input.policy !== undefined && !messagingPolicyTool.isAllowed(input.policy, input.role);
    return {
      service: systemInfo.serviceName ?? 'unknown',
      pod: systemInfo.hostname,
      ...(fields as Omit<MessagingEndpointInput, 'own'>),
      ...(isOutside ? { isOutsidePolicy: true } : {}),
      kind,
      at: new Date().toISOString(),
    };
  }
}

/** Reports the endpoints of the messaging areas (`docs/hooks.md`, section 7). */
export const messagingHookTool: MessagingHookTool = new MessagingHookToolImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.messaging-hook-tool', () => {
  messagingHookTool.$testReset();
});

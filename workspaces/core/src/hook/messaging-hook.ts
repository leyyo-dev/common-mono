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
  /** Why and by whom a reader was paused or resumed (`kind` `paused`, `resumed`). */
  readonly change?: { readonly reason?: string; readonly by?: string };
  readonly kind: MessagingKind;
  /** When it was reported, ISO 8601. */
  readonly at: string;
}

/** The hook of a messaging area: the events of its connections and of its endpoints. */
export interface MessagingHook extends SourceHook {
  /** An endpoint is declared in code (a subscribe); again every 7 days. */
  endpointDeclared?(event: MessagingEndpoint): void | Promise<void>;
  /** An endpoint read or wrote its first message; again every 7 days when used since. */
  endpointObserved?(event: MessagingEndpoint): void | Promise<void>;
  /** The driver's assignment of a reader changed (a Kafka rebalance). */
  endpointAssigned?(event: MessagingEndpoint): void | Promise<void>;
  /** A reader was paused by a command of the hub, or started paused because one holds. */
  endpointPaused?(event: MessagingEndpoint): void | Promise<void>;
  /** A paused reader was resumed by a command of the hub. */
  endpointResumed?(event: MessagingEndpoint): void | Promise<void>;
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
  /** Reports that a reader was paused, with the reason and the sender of the command. */
  paused(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    change: { readonly reason?: string; readonly by?: string },
  ): void;
  /** Reports that a reader was resumed. */
  resumed(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    change: { readonly reason?: string; readonly by?: string },
  ): void;
  /** Sends the refresh now. Only for tests. */
  $testRefresh(): void;
  /** Forgets every endpoint and stops the refresh. Only for tests. */
  $testReset(): void;
}

/** The refresh of declared and used endpoints. */
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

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
  private _timer: ReturnType<typeof setInterval> | undefined;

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

  paused(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    change: { readonly reason?: string; readonly by?: string },
  ): void {
    this._sendChange(hooks, input, change, 'endpointPaused', 'paused');
  }

  resumed(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    change: { readonly reason?: string; readonly by?: string },
  ): void {
    this._sendChange(hooks, input, change, 'endpointResumed', 'resumed');
  }

  $testRefresh(): void {
    this._refresh();
  }

  private _sendChange(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    change: { readonly reason?: string; readonly by?: string },
    event: 'endpointPaused' | 'endpointResumed',
    kind: MessagingKind,
  ): void {
    const scope: HookEmitScope<MessagingHook> = {
      own: input.own,
      defaults: everySource === undefined ? [] : [everySource],
    };
    if (hooks.$leyyo.isIdle(scope)) {
      return;
    }
    const given = {
      ...(change.reason === undefined ? {} : { reason: change.reason }),
      ...(change.by === undefined ? {} : { by: change.by }),
    };
    hooks.$leyyo.emit(event, () => ({ ...this._endpointOf(input, kind), change: given }), scope);
  }

  $testReset(): void {
    this._known.clear();
    messagingPolicyTool.$testReset();
    if (this._timer !== undefined) {
      clearInterval(this._timer);
      this._timer = undefined;
    }
  }

  private _remember(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): Known {
    const key = [input.area, input.source, input.role, input.target, input.group ?? ''].join(
      '\u0000',
    );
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
    const scope: HookEmitScope<MessagingHook> = {
      own: known.input.own,
      defaults: everySource === undefined ? [] : [everySource],
    };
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

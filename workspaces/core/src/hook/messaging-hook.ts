import { systemInfo } from '../config/system.ts';
import { BaseError } from '../errors/base.error.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { logger } from '../log/logger.ts';
import { testResets } from '../registry/test-resets.ts';
import { attachSignal } from './attach-signal.ts';
import type { HookEmitScope, HookSet } from './hook-set.ts';
import type { HookConsumeOptions } from './hook-transport.ts';
import type { MessagingKind } from './messaging-kind.ts';
import { messagingPolicyTool, type MessagingPolicy } from './messaging-policy.ts';
import type { MessagingRole } from './messaging-role.ts';
import type { SourceHook } from './source-hook.ts';
import { EndpointMemory, type RememberedEndpoint } from './endpoint-memory.ts';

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
  /**
   * When it was reported, ISO 8601.
   * @see ISO 8601
   */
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
 * Reports the endpoints of the messaging areas; their bases call it. While no hook would take an
 * endpoint nothing happens (the leyyo `prd.11` rule): nothing is built, the endpoint is not
 * remembered and no refresh timer runs; a hook attached later takes what is declared and used from
 * then on, never what came before it. Nothing ever waits or fails the work.
 */
export interface MessagingHookTool {
  /**
   * Reports a declared endpoint once per process; it is sent again every 7 days. Without a hook
   * the endpoint is not kept; only that its area declared early is. A hook attached later reads
   * those endpoints again from the area (`registerSource`), or warns once that they were lost
   * (`leyyo.core.hub.endpoints.early`).
   */
  declared(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): void;
  /**
   * Registers where the endpoints an area declared can be read again (its readers and writers,
   * which its base keeps anyway), so a hook attached after they were declared still learns them:
   * the tool reads it once, when a hook for the area comes, and never without one. An area
   * without it gets the warning instead. One per hook set; the last one wins.
   */
  registerSource(hooks: HookSet<MessagingHook>, read: () => Iterable<MessagingEndpointInput>): void;
  /**
   * The marker of an endpoint, called with every message it reads or writes: the first call
   * reports it as observed, the others only mark it used (one boolean write), so the refresh
   * sends it again only when it was used. Without a hook a message costs one number compare.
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

/** One endpoint the tool remembers. */
interface Known extends RememberedEndpoint {
  readonly hooks: HookSet<MessagingHook>;
  readonly input: MessagingEndpointInput;
  details: string | undefined;
}

const log = logger.named('leyyo.core.MessagingEndpoints');

let everySource: HookSet<MessagingHook> | undefined;

/**
 * Gives the tool the set of every data source's hooks; `source-hook.ts` does it.
 * @internal
 */
export function useEverySource(set: HookSet<MessagingHook>): void {
  everySource = set;
}

class MessagingHookToolImpl implements MessagingHookTool {
  /** The areas (their hook sets, with their names) that declared without a hook; never the endpoints. */
  private readonly _early = new Map<HookSet<MessagingHook>, string>();
  private readonly _sources = new Map<
    HookSet<MessagingHook>,
    () => Iterable<MessagingEndpointInput>
  >();
  private readonly _memory = new EndpointMemory<Known>('messaging', {
    declared: (known) => this._deliver(known, 'endpointDeclared', 'declared'),
    observed: (known) => this._deliver(known, 'endpointObserved', 'observed'),
    isConsumed: (known) => this._isConsumed(known.hooks, known.input),
    nameOf: ({ input }) => [input.area, input.role, input.target].join(' '),
  });

  declared(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): void {
    if (!this._isConsumed(hooks, input)) {
      // Not the endpoint: only that this area declared before a hook came.
      this._early.set(hooks, input.area);
      return;
    }
    const known = this._remember(hooks, input);
    if (!known.isDeclared) {
      known.isDeclared = true;
      this._memory.report(known, 'declared');
    }
  }

  observer(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): () => void {
    // With a hook the endpoint is remembered now, as before; without one only when a message
    // finds that something was attached since, so nothing is kept for a hook that never comes.
    let known = this._isConsumed(hooks, input) ? this._remember(hooks, input) : undefined;
    let epoch = attachSignal.epoch;
    return () => {
      if (known === undefined) {
        if (epoch === attachSignal.epoch) {
          return;
        }
        epoch = attachSignal.epoch;
        if (!this._isConsumed(hooks, input)) {
          return;
        }
        known = this._remember(hooks, input);
      }
      known.isUsed = true;
      if (!known.isObserved) {
        known.isObserved = true;
        this._memory.report(known, 'observed');
      }
    };
  }

  registerSource(
    hooks: HookSet<MessagingHook>,
    read: () => Iterable<MessagingEndpointInput>,
  ): void {
    this._sources.set(hooks, read);
  }

  /**
   * Something was attached: the areas that declared endpoints before a hook took them and have
   * one now are read again; those that cannot be read are warned about.
   */
  late(): void {
    if (this._early.size === 0) {
      return;
    }
    const lost: string[] = [];
    for (const [hooks, area] of [...this._early]) {
      if (hooks.$leyyo.isIdle(this._scopeOf(undefined))) {
        continue;
      }
      this._early.delete(hooks);
      const read = this._sources.get(hooks);
      if (read === undefined) {
        lost.push(area);
        continue;
      }
      try {
        for (const input of read()) {
          this.declared(hooks, input);
        }
      } catch (e) {
        log.warn('the declared messaging endpoints could not be read again', BaseError.cast(e), {
          area,
        });
      }
    }
    if (lost.length > 0) {
      developerWarnings.warn(
        'leyyo.core.hub.endpoints.early',
        `Messaging endpoints were declared before a hook took them: ${lost.sort().join(', ')}`,
        {
          endpoints: lost,
          hint: 'Without a hook nothing is kept, so the readers and writers declared before it are never sent as declared; the central application sees them as used and never declared.',
          fix: 'Attach the hub or the hook before the connections subscribe: call hub.use(transport) or the hook(...) of the area first in the startup code of the application.',
        },
      );
    }
  }

  assigned(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): void {
    if (!this._isConsumed(hooks, input)) {
      return;
    }
    const known = this._remember(hooks, input);
    const details = detailsKey(input.details ?? {});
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
    void this._memory.refresh();
  }

  private _sendChange(
    hooks: HookSet<MessagingHook>,
    input: MessagingEndpointInput,
    change: { readonly reason?: string; readonly by?: string },
    event: 'endpointPaused' | 'endpointResumed',
    kind: MessagingKind,
  ): void {
    const scope = this._scopeOf(input);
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
    this._memory.clear();
    this._early.clear();
    messagingPolicyTool.$testReset();
  }

  /** The hooks an endpoint's events go to: its connection's own, or the area's and every source's. */
  private _scopeOf(input: MessagingEndpointInput | undefined): HookEmitScope<MessagingHook> {
    return { own: input?.own, defaults: everySource === undefined ? [] : [everySource] };
  }

  /** Whether a hook would take the endpoint's events: the one thing that reads the memory. */
  private _isConsumed(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): boolean {
    return !hooks.$leyyo.isIdle(this._scopeOf(input));
  }

  private _remember(hooks: HookSet<MessagingHook>, input: MessagingEndpointInput): Known {
    const key = [input.area, input.source, input.role, input.target, input.group ?? ''];
    return this._memory.remember(key, () => ({
      hooks,
      input,
      isDeclared: false,
      isObserved: false,
      isUsed: false,
      details: undefined,
    }));
  }

  /** A declared or observed report, waited for, so the memory sends one that failed again. */
  private _deliver(
    known: Known,
    event: 'endpointDeclared' | 'endpointObserved',
    kind: MessagingKind,
  ): Promise<void> {
    return known.hooks.$leyyo.deliver(
      event,
      () => this._endpointOf(known.input, kind),
      this._scopeOf(known.input),
    );
  }

  private _send(
    known: Pick<Known, 'hooks' | 'input'>,
    event: 'endpointAssigned',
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
      pod: systemInfo.instance,
      ...(fields as Omit<MessagingEndpointInput, 'own'>),
      ...(isOutside ? { isOutsidePolicy: true } : {}),
      kind,
      at: new Date().toISOString(),
    };
  }
}

const messagingHookToolImpl = new MessagingHookToolImpl();

/** Reports the endpoints of the messaging areas (`docs/hooks.md`, section 7). */
export const messagingHookTool: MessagingHookTool = messagingHookToolImpl;

// A hook attached after endpoints were declared: read them again, or warn.
attachSignal.onChange(() => {
  messagingHookToolImpl.late();
});

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.messaging-hook-tool', () => {
  messagingHookTool.$testReset();
});

/**
 * The details as a text to tell a change: a bigint as its digits and an object met again on the
 * way as `[cycle]`, so a value a library hands over never makes the report throw.
 */
function detailsKey(details: object): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(details, (_key, value: unknown) => {
    if (typeof value === 'bigint') {
      return value.toString();
    }
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) {
        return '[cycle]';
      }
      seen.add(value);
    }
    return value;
  });
}

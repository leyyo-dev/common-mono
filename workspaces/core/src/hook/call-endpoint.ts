import { systemInfo } from '../config/system.ts';
import { BaseError } from '../errors/base.error.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { logger } from '../log/logger.ts';
import { testResets } from '../registry/test-resets.ts';
import type { CallKind } from './call-kind.ts';
import type { CallRole } from './call-role.ts';
import { attachSignal } from './attach-signal.ts';
import { hub } from './hub.ts';
import { hubSigning } from './hub-signing.ts';
import { EndpointMemory, type RememberedEndpoint } from './endpoint-memory.ts';

/**
 * An endpoint of a call area as it is reported (`docs/hooks.md`, section 9): a route a service
 * serves or calls, by its template, never a concrete URL. The central application draws who calls
 * whom from them. Metadata only: no counts.
 */
export interface CallEndpoint {
  /** The application (`orders-service`); `unknown` without one. */
  readonly service: string;
  /** The process's host name: the pod in Kubernetes. */
  readonly pod: string;
  /** The version of the service, when it is known. */
  readonly serviceVersion?: string;
  /** `http`, `grpc`, `websocket`. */
  readonly area: string;
  /** The library: `fastify`, `express`, `node`, `fetch`, `grpc-js`, `ws`, `socket.io`. */
  readonly tech: string;
  readonly role: CallRole;
  /**
   * The template of what is called: an HTTP path with its `:param` segments and the context path
   * (`/orders-api/orders/:orderId`), a gRPC method (`orders.OrderService/GetOrder`), a WebSocket
   * path (`/orders-api/ws`) or event.
   */
  readonly target: string;
  /** The HTTP method, or the type of a WebSocket event (`order.created`) on its path. */
  readonly method?: string;
  /** A client's: the service it calls (`orders-service`), when it is known. */
  readonly remote?: string;
  /** A client's: the name of its connection (a pool of clients), when it has one. */
  readonly source?: string;
  /**
   * A server's: the class and the method that answer it (`OrderController.confirm`), when a class
   * does. The checks a service declares (`security.declared`) name their handlers the same way.
   */
  readonly handler?: string;
  readonly kind: CallKind;
  /**
   * When it was reported, ISO 8601.
   * @see ISO 8601
   */
  readonly at: string;
}

/** What an area gives about an endpoint. */
export type CallEndpointInput = Omit<
  CallEndpoint,
  'service' | 'pod' | 'serviceVersion' | 'kind' | 'at'
>;

/**
 * Reports the call endpoints of a service on the hub: `{area}.endpoint-declared` and
 * `{area}.endpoint-observed`, through the transport of the area `calls` (or the default). Nothing
 * ever waits or fails the work. Without a transport nothing happens (the leyyo `prd.11` rule):
 * nothing is sent, no endpoint is remembered and no refresh timer runs; a transport attached later
 * takes what is declared and used from then on, never what came before it.
 */
export interface CallEndpointTool {
  /** The endpoints declared so far, while the hub had a transport for them. */
  readonly declared: readonly CallEndpointInput[];
  /**
   * Reports an endpoint declared in code (a route mounted, a client made) once per process; it is
   * sent again every 7 days. Without a transport of the hub the endpoint is not kept; only that
   * its area and role declared early is. A transport attached later reads those endpoints again
   * from the area (`registerSource`), or warns once that they were lost
   * (`leyyo.core.hub.endpoints.early`).
   */
  declare(input: CallEndpointInput): void;
  /**
   * The marker of an endpoint, called with every call it serves or makes: the first call reports
   * it as observed, the others only mark it used (one boolean write), so the refresh sends it
   * again only when it was used. Without a transport of the hub a call costs one number compare
   * and nothing is kept; the first call after one is attached reports the endpoint.
   */
  observer(input: CallEndpointInput): () => void;
  /**
   * Registers where the endpoints an area declared in a role can be read again (its own registry
   * of routes or clients, which it keeps anyway), so a transport attached after they were
   * declared still learns them: the tool reads it once, when that transport comes, and never
   * without one. An area and role without it gets the warning instead. One per area and role;
   * the last one wins.
   */
  registerSource(area: string, role: CallRole, read: () => Iterable<CallEndpointInput>): void;
  /**
   * The endpoints of a role as their areas have them now (`registerSource`), with or without a
   * transport: read at every call and kept nowhere. An area that fails is logged and left out.
   */
  sourced(role: CallRole): readonly CallEndpointInput[];
  /** Sends the refresh now. Only for tests. */
  $testRefresh(): void;
  /** Forgets every endpoint and stops the refresh. Only for tests. */
  $testReset(): void;
}

/** One endpoint the tool remembers. */
interface Known extends RememberedEndpoint {
  readonly input: CallEndpointInput;
}

const log = logger.named('leyyo.core.CallEndpoints');

class CallEndpointToolImpl implements CallEndpointTool {
  /** `{area} {role}` of what was declared without a transport; never the endpoints. */
  private readonly _early = new Set<string>();
  private readonly _sources = new Map<string, () => Iterable<CallEndpointInput>>();
  private readonly _memory = new EndpointMemory<Known>({
    declared: (known) => {
      this._send(known.input, 'declared');
    },
    observed: (known) => {
      this._send(known.input, 'observed');
    },
    isConsumed: () => this._isConsumed,
  });

  get declared(): readonly CallEndpointInput[] {
    return this._memory.values.filter((k) => k.isDeclared).map((k) => k.input);
  }

  declare(input: CallEndpointInput): void {
    if (!this._isConsumed) {
      // Not the endpoint: only that this area and role declared before a transport came.
      this._early.add(`${input.area} ${input.role}`);
      return;
    }
    const known = this._remember(input);
    if (!known.isDeclared) {
      known.isDeclared = true;
      this._send(known.input, 'declared');
    }
  }

  observer(input: CallEndpointInput): () => void {
    // With a transport the endpoint is remembered now, as before; without one only when a call
    // finds that something was attached since, so nothing is kept for a hub that never comes.
    let known = this._isConsumed ? this._remember(input) : undefined;
    let epoch = attachSignal.epoch;
    return () => {
      if (known === undefined) {
        if (epoch === attachSignal.epoch) {
          return;
        }
        epoch = attachSignal.epoch;
        if (!this._isConsumed) {
          return;
        }
        known = this._remember(input);
      }
      known.isUsed = true;
      if (!known.isObserved) {
        known.isObserved = true;
        this._send(known.input, 'observed');
      }
    };
  }

  registerSource(area: string, role: CallRole, read: () => Iterable<CallEndpointInput>): void {
    this._sources.set(`${area} ${role}`, read);
  }

  sourced(role: CallRole): readonly CallEndpointInput[] {
    const endpoints: CallEndpointInput[] = [];
    for (const [key, read] of this._sources) {
      if (!key.endsWith(` ${role}`)) {
        continue;
      }
      try {
        endpoints.push(...read());
      } catch (e) {
        log.warn('the call endpoints of an area could not be read', BaseError.cast(e), {
          endpoints: key,
        });
      }
    }
    return endpoints;
  }

  /**
   * Something was attached: when the hub has a transport now and endpoints were declared before
   * it, they are read again from their areas; the areas that cannot be read are warned about.
   */
  late(): void {
    if (this._early.size === 0 || !this._isConsumed) {
      return;
    }
    const early = [...this._early];
    this._early.clear();
    const lost: string[] = [];
    for (const key of early) {
      const read = this._sources.get(key);
      if (read === undefined) {
        lost.push(key);
        continue;
      }
      try {
        for (const input of read()) {
          this.declare(input);
        }
      } catch (e) {
        log.warn('the declared call endpoints could not be read again', BaseError.cast(e), {
          endpoints: key,
        });
      }
    }
    if (lost.length > 0) {
      developerWarnings.warn(
        'leyyo.core.hub.endpoints.early',
        `Call endpoints were declared before the hub had a transport: ${lost.sort().join(', ')}`,
        {
          endpoints: lost,
          hint: 'Without a transport nothing is kept, so the endpoints declared before it are never sent as declared; the central application sees them as used and never declared.',
          fix: 'Attach the hub before the routes are mounted and the clients are made: call hub.use(transport) first in the startup code of the application.',
        },
      );
    }
  }

  /** The hub stopped: the refresh timer ends, the endpoints stay for a hub that starts again. */
  halt(): void {
    this._memory.pause();
  }

  /** The hub started: the refresh of what is remembered runs again. */
  resume(): void {
    this._memory.resume();
  }

  $testRefresh(): void {
    void this._memory.refresh();
  }

  $testReset(): void {
    this._memory.clear();
    this._early.clear();
  }

  /** Whether the hub has a transport for the call endpoints: the one thing that reads them. */
  private get _isConsumed(): boolean {
    return hub.transportOf('calls') !== undefined;
  }

  private _remember(input: CallEndpointInput): Known {
    const key = [
      input.area,
      input.role,
      input.method ?? '',
      input.target,
      input.remote ?? '',
      input.source ?? '',
    ];
    return this._memory.remember(key, () => ({
      input,
      isDeclared: false,
      isObserved: false,
      isUsed: false,
    }));
  }

  /** Sends one report; nothing when the hub has no transport for it. */
  private _send(input: CallEndpointInput, kind: CallKind): void {
    const transport = hub.transportOf('calls');
    if (transport === undefined) {
      return;
    }
    const endpoint: CallEndpoint = {
      service: systemInfo.serviceName ?? 'unknown',
      pod: systemInfo.instance,
      ...(systemInfo.version === undefined ? {} : { serviceVersion: systemInfo.version }),
      ...input,
      kind,
      at: new Date().toISOString(),
    };
    // Never in the way: the call goes on whether this is sent or not, also when the transport
    // throws at once or returns no promise.
    const failed = (e: unknown): void => {
      log.warn('a call endpoint could not be reported', e, {
        area: input.area,
        target: input.target,
      });
    };
    try {
      const channel = `${input.area}.endpoint-${kind}`;
      Promise.resolve(hubSigning.sendReport(transport, channel, endpoint)).catch(failed);
    } catch (e) {
      failed(e);
    }
  }
}

const callEndpointToolImpl = new CallEndpointToolImpl();

/** Reports the call endpoints of a service (`docs/hooks.md`, section 9). */
export const callEndpointTool: CallEndpointTool = callEndpointToolImpl;

// The area of the call endpoints on the hub: it declares nothing of its own at start. Its refresh
// timer lives with the hub: it ends when the hub stops and runs again when it starts.
hub.area({
  name: 'calls',
  declare: () => {
    callEndpointToolImpl.resume();
    return undefined;
  },
  halt: () => {
    callEndpointToolImpl.halt();
  },
});

// A transport attached after endpoints were declared: read them again, or warn.
attachSignal.onChange(() => {
  callEndpointToolImpl.late();
});

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.call-endpoint-tool', () => {
  callEndpointTool.$testReset();
});

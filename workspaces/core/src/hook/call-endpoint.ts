import { systemInfo } from '../config/system.ts';
import { logger } from '../log/logger.ts';
import { testResets } from '../registry/test-resets.ts';
import type { CallKind } from './call-kind.ts';
import type { CallRole } from './call-role.ts';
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
 * ever waits or fails the work; without a transport nothing is sent.
 */
export interface CallEndpointTool {
  /** The endpoints declared so far. */
  readonly declared: readonly CallEndpointInput[];
  /**
   * Reports an endpoint declared in code (a route mounted, a client made) once per process; it is
   * sent again every 7 days. One declared before the hub has a transport is sent when it starts.
   */
  declare(input: CallEndpointInput): void;
  /**
   * The marker of an endpoint, called with every call it serves or makes: the first call reports
   * it as observed, the others only mark it used (one boolean write), so the refresh sends it
   * again only when it was used.
   */
  observer(input: CallEndpointInput): () => void;
  /** Sends the refresh now. Only for tests. */
  $testRefresh(): void;
  /** Forgets every endpoint and stops the refresh. Only for tests. */
  $testReset(): void;
}

/** One endpoint the tool remembers. */
interface Known extends RememberedEndpoint {
  readonly input: CallEndpointInput;
  /** Declared, but not sent yet: the hub had no transport. */
  isPending: boolean;
}

const log = logger.named('leyyo.core.CallEndpoints');

class CallEndpointToolImpl implements CallEndpointTool {
  private readonly _memory = new EndpointMemory<Known>({
    declared: (known) => {
      known.isPending = !this._send(known.input, 'declared');
    },
    observed: (known) => {
      this._send(known.input, 'observed');
    },
  });

  get declared(): readonly CallEndpointInput[] {
    return this._memory.values.filter((k) => k.isDeclared).map((k) => k.input);
  }

  declare(input: CallEndpointInput): void {
    const known = this._remember(input);
    if (!known.isDeclared) {
      known.isDeclared = true;
      known.isPending = !this._send(known.input, 'declared');
    }
  }

  observer(input: CallEndpointInput): () => void {
    const known = this._remember(input);
    return this._memory.observer(known, () => {
      this._send(known.input, 'observed');
    });
  }

  /** Sends the endpoints declared before the hub had a transport; the hub's start calls it. */
  flush(): void {
    for (const known of this._memory.values) {
      if (known.isPending) {
        known.isPending = !this._send(known.input, 'declared');
      }
    }
  }

  $testRefresh(): void {
    this._memory.refresh();
  }

  $testReset(): void {
    this._memory.clear();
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
      isPending: false,
      isObserved: false,
      isUsed: false,
    }));
  }

  /** Sends one report; `false` when the hub has no transport for it. */
  private _send(input: CallEndpointInput, kind: CallKind): boolean {
    const transport = hub.transportOf('calls');
    if (transport === undefined) {
      return false;
    }
    const endpoint: CallEndpoint = {
      service: systemInfo.serviceName ?? 'unknown',
      pod: systemInfo.hostname,
      ...(systemInfo.version === undefined ? {} : { serviceVersion: systemInfo.version }),
      ...input,
      kind,
      at: new Date().toISOString(),
    };
    // Never in the way: the call goes on whether this is sent or not, also when the transport
    // throws at once or returns no promise.
    const failed = (e: unknown): void => {
      log.warn('a call endpoint could not be reported', {
        area: input.area,
        target: input.target,
        cause: e,
      });
    };
    try {
      const channel = `${input.area}.endpoint-${kind}`;
      Promise.resolve(transport.send(channel, hubSigning.signReport(channel, endpoint))).catch(
        failed,
      );
    } catch (e) {
      failed(e);
    }
    return true;
  }
}

const callEndpointToolImpl = new CallEndpointToolImpl();

/** Reports the call endpoints of a service (`docs/hooks.md`, section 9). */
export const callEndpointTool: CallEndpointTool = callEndpointToolImpl;

// The area of the call endpoints on the hub: it declares nothing of its own at start, but sends
// the endpoints declared before the hub had a transport.
hub.area({
  name: 'calls',
  declare: () => {
    callEndpointToolImpl.flush();
    return undefined;
  },
});

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.call-endpoint-tool', () => {
  callEndpointTool.$testReset();
});

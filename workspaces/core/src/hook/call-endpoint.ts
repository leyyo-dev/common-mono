import { systemInfo } from '../config/system.ts';
import { logger } from '../log/logger.ts';
import { testResets } from '../registry/test-resets.ts';
import type { CallKind } from './call-kind.ts';
import type { CallRole } from './call-role.ts';
import { hub } from './hub.ts';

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
  /** When it was reported, ISO 8601. */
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

/** The refresh of declared and used endpoints. */
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

/** One endpoint the tool remembers. */
interface Known {
  readonly input: CallEndpointInput;
  isDeclared: boolean;
  /** Declared, but not sent yet: the hub had no transport. */
  isPending: boolean;
  isObserved: boolean;
  isUsed: boolean;
}

const log = logger.named('leyyo.core.CallEndpoints');

class CallEndpointToolImpl implements CallEndpointTool {
  private readonly _known = new Map<string, Known>();
  private _timer: ReturnType<typeof setInterval> | undefined;

  get declared(): readonly CallEndpointInput[] {
    return [...this._known.values()].filter((k) => k.isDeclared).map((k) => k.input);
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
    return () => {
      known.isUsed = true;
      if (!known.isObserved) {
        known.isObserved = true;
        this._send(known.input, 'observed');
      }
    };
  }

  /** Sends the endpoints declared before the hub had a transport; the hub's start calls it. */
  flush(): void {
    for (const known of this._known.values()) {
      if (known.isPending) {
        known.isPending = !this._send(known.input, 'declared');
      }
    }
  }

  $testRefresh(): void {
    this._refresh();
  }

  $testReset(): void {
    this._known.clear();
    if (this._timer !== undefined) {
      clearInterval(this._timer);
      this._timer = undefined;
    }
  }

  private _remember(input: CallEndpointInput): Known {
    const key = [
      input.area,
      input.role,
      input.method ?? '',
      input.target,
      input.remote ?? '',
      input.source ?? '',
    ].join('\u0000');
    let known = this._known.get(key);
    if (known === undefined) {
      known = { input, isDeclared: false, isPending: false, isObserved: false, isUsed: false };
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
        known.isPending = !this._send(known.input, 'declared');
      }
      if (known.isObserved && known.isUsed) {
        this._send(known.input, 'observed');
      }
      known.isUsed = false;
    }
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
    // Never in the way: the call goes on whether this is sent or not.
    transport.send(`${input.area}.endpoint-${kind}`, endpoint).catch((e: unknown) => {
      log.warn('a call endpoint could not be reported', {
        area: input.area,
        target: input.target,
        cause: e,
      });
    });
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

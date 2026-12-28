import { token } from '@leyyo/core';
import type { HttpFile } from './file.ts';
import type { HttpMethod } from './route.ts';
import { FQN } from './leyyo/namespace.ts';

/**
 * A request as the HTTP server (leyyo/server-mono) sees it, whatever the framework: its providers
 * turn their framework's request into it (body parsed, files taken out of multipart forms, header
 * names lower case).
 */
export interface HttpRequest {
  readonly method: HttpMethod;
  /** The path without the query, e.g. `/orders/7`. */
  readonly path: string;
  /** Path parameters of the matched route: `/orders/:orderId` → `{ orderId: '7' }`. */
  readonly params: Readonly<Record<string, string>>;
  readonly query: Readonly<Record<string, string | readonly string[]>>;
  /** Header names in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  /** The parsed JSON body, or the fields of a multipart form; `undefined` without a body. */
  readonly body: unknown;
  /** Files of a multipart form, by field. */
  readonly files: Readonly<Record<string, readonly HttpFile[]>>;
  /**
   * The bytes of the body as they came, for a body that is not a multipart form: what a signature
   * of the body covers (a webhook, `@VerifyWebhook` of `@leyyo/webhook-receiver`). Never parse it
   * again for the input; `body` is that.
   */
  readonly rawBody?: Uint8Array;
  /**
   * The body as it arrives, for a route that takes its body as a stream (`@StreamBody` of
   * `@leyyo/server`): a body that is no form, no JSON and no text (a tus chunk, a file sent as the
   * body), so it is never held whole; `body` and `rawBody` are then unset. It runs once, within the
   * server's `bodyLimitBytes` (past it, `BodyTooLargeError`); a client that goes or a request
   * that is cut fails it. A part the handler leaves unread is dropped after the answer.
   */
  readonly bodyStream?: AsyncIterable<Uint8Array>;
  /**
   * The client's address as the framework reports it; it follows the framework's trust-proxy
   * setting (the left-most `X-Forwarded-For`, chosen by the client, when that is on). For logs
   * only (`CallRequest.ip` of `@leyyo/core`).
   */
  readonly ip?: string;
  /**
   * The address no header can change (`CallRequest.peer` of `@leyyo/core`): the socket's
   * `remoteAddress` on a server, never a framework's trust-proxy result; on a function platform
   * the address its front end saw, as each provider documents. What every trust decision reads.
   */
  readonly peer?: string;
  /**
   * Whether the connection to this server is TLS (`CallRequest.isTls` of `@leyyo/core`): the
   * socket is encrypted on a server; on a function platform what its front end took, as each
   * provider documents. Absent when the transport cannot tell.
   */
  readonly isTls?: boolean;
  /** The invocation of a function platform; only its providers set it (`faasCall`). */
  readonly faas?: FaasRequest;
  /**
   * Aborted when the client closes its connection before the answer is written, with a
   * `ClientGoneError` (server-27); the handler's `ctx.signal` follows it, so work nobody waits
   * for can stop (`fetch(url, { signal: ctx.signal })`, a query, `GRAPHQL_SIGNAL` of
   * leyyo/graphql-mono). Set by the providers on a Node.js server; a function platform has none.
   */
  readonly signal?: AbortSignal;
}

/** What a function platform tells about one invocation. */
export interface FaasRequest {
  /** The platform's id of the invocation. */
  readonly invocationId?: string;
  /** Whether it is the first invocation of the process; `dispatch` sets it. */
  readonly isColdStart?: boolean;
}

/**
 * The request of the running HTTP call, for middleware (e.g. the `Authorization` header): the HTTP
 * server (leyyo/server-mono) puts it into the handler context of every call with
 * `ctx.setLocal(HTTP_REQUEST, request)`; a package that only reads it (the body and the route
 * parameters of `@leyyo/caller-idempotency`) reads it from here, without depending on the server.
 */
export const HTTP_REQUEST = token<HttpRequest>(FQN.of('Request'));

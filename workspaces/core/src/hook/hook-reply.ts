import { BaseError } from '../errors/base.error.ts';
import { reviveError } from '../errors/error-def.ts';
import { InternalServerError } from '../errors/http.errors.ts';
import type { PublicError } from '../errors/types.ts';

/**
 * The answer to a hook request over a transport that has no error status of its own (the broker
 * transport's reply, `docs/hooks.md` section 3): the data, or the error the other side refused
 * with, as every Leyyo error travels (`toPublicJSON`).
 */
export type HookReply<R> =
  { readonly isOk: true; readonly data: R } | { readonly isOk: false; readonly error: PublicError };

/** Builds and opens `HookReply`s; both sides of a transport use it. */
export interface HookReplyTool {
  /** The reply of an answer. */
  ok<R>(data: R): HookReply<R>;
  /**
   * The reply of a failure. A Leyyo error with a 4xx status (the caller's fault) goes as its
   * public JSON; anything else (a 5xx, a developer error, a foreign error) as a bare
   * `InternalServerError`, so nothing of it leaves the process.
   */
  fail(error: unknown): HookReply<never>;
  /**
   * The data of a reply, or its error thrown: revived as its class when the class is registered
   * with core, else a `BaseError` carrying the received name.
   */
  unwrap<R>(reply: HookReply<R>): R;
  /** Whether a value received over a transport has the shape of a reply. */
  isReply(value: unknown): value is HookReply<unknown>;
}

class HookReplyToolImpl implements HookReplyTool {
  ok<R>(data: R): HookReply<R> {
    return { isOk: true, data };
  }

  fail(error: unknown): HookReply<never> {
    if (error instanceof BaseError) {
      const status = error.params['$status'];
      if (typeof status === 'number' && status >= 400 && status < 500) {
        return { isOk: false, error: error.toPublicJSON() };
      }
    }
    return { isOk: false, error: new InternalServerError().toPublicJSON() };
  }

  unwrap<R>(reply: HookReply<R>): R {
    if (reply.isOk) {
      return reply.data;
    }
    throw reviveError(reply.error);
  }

  isReply(value: unknown): value is HookReply<unknown> {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const candidate = value as { isOk?: unknown; error?: unknown };
    if (candidate.isOk === true) {
      return 'data' in candidate;
    }
    return (
      candidate.isOk === false &&
      typeof candidate.error === 'object' &&
      candidate.error !== null &&
      typeof (candidate.error as { name?: unknown }).name === 'string'
    );
  }
}

/** Builds and opens the replies of hook requests (`docs/hooks.md`, section 3). */
export const hookReplyTool: HookReplyTool = new HookReplyToolImpl();

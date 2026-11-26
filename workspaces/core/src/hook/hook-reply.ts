import type { BaseError } from '../errors/base.error.ts';
import { reviveError } from '../errors/error-def.ts';
import { InternalServerError } from '../errors/http.errors.ts';
import type { PublicError } from '../errors/types.ts';
import { toErrorResult } from '../handler/result.ts';

/**
 * The answer to a hook request over a transport that has no error status of its own (the broker
 * transport's reply, `docs/hooks.md` section 3): the data, or the error the other side refused
 * with, as every Leyyo error travels (`toPublicJSON`).
 */
export type HookReply<R> =
  | { readonly isOk: true; readonly data: R }
  | {
      readonly isOk: false;
      readonly error: PublicError;
      /**
       * The status of the error (400-599), as an HTTP answer has it; the `$` params of the error
       * never travel (`toPublicJSON`), so this is how a client error of a class unknown on the
       * other side keeps its status. Missing in a reply of a peer on an older core.
       */
      readonly status?: number;
    };

/** Builds and opens `HookReply`s; both sides of a transport use it. */
export interface HookReplyTool {
  /** The reply of an answer. */
  ok<R>(data: R): HookReply<R>;
  /**
   * The reply of a failure, made as an HTTP answer is (`toErrorResult`, common-154): a Leyyo error
   * with a 4xx status (the caller's fault), or a 5xx one whose class is shown (`@ErrorDef({
   * isShown: true })`), goes as its public JSON with its message (and its items') in the language
   * of the running call; anything else (a hidden 5xx, a developer error, a foreign error) as a bare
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
    const result = toErrorResult(error);
    if (
      result.ok ||
      (result.status >= 500 && (result.error.constructor as typeof BaseError).isShown !== true)
    ) {
      return { isOk: false, error: new InternalServerError().toPublicJSON(), status: 500 };
    }
    // The error itself, without what only an HTTP answer carries (time, correlation, services).
    const { name, message, params, items } = result.body;
    return {
      isOk: false,
      error: { name, message, params, ...(items === undefined ? {} : { items }) },
      status: result.status,
    };
  }

  unwrap<R>(reply: HookReply<R>): R {
    if (reply.isOk) {
      return reply.data;
    }
    throw reviveError(reply.error, typeof reply.status === 'number' ? reply.status : undefined);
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

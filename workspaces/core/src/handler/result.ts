import { errorTexts } from '../asl/language.ts';
import { config } from '../config/engine.ts';
import { systemInfo } from '../config/system.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { errorServices } from '../errors/error-services.ts';
import { DEFAULT_SERVICES_MAX, ErrorsConfig } from '../config/errors.config.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { propagation } from '../asl/propagation.ts';
import type { ErrorResponse, PublicError } from '../errors/types.ts';
import { List } from '../types/list.ts';
import { logger } from '../log/logger.ts';
import { variants } from '../pipeline/variants.ts';
import type { AnyClass } from '../registry/registry.ts';

const log = logger.named('leyyo.core.ErrorTexts');

/**
 * The `name` of the answer of a hidden error (a 5xx, or an error without a status, whose class is
 * not shown): the error itself stays in the process. Compare an answer's name with it, never with
 * the text, to tell a hidden error from a public one (common-1293).
 */
export const HIDDEN_ERROR_NAME = 'leyyo.core.InternalError';

/**
 * The name and message of a hidden error's answer by its status: a hidden 503 and 504 keep a
 * general name of their own (the public `ServiceUnavailableError` and `GatewayTimeoutError`, with
 * no params), so a client that tells errors apart by name can decide to retry; the status already
 * says as much, so the name tells nothing more (nvl-t492). Every other hidden status answers
 * `HIDDEN_ERROR_NAME`.
 */
const HIDDEN_BY_STATUS: ReadonlyMap<number, { readonly name: string; readonly message: string }> =
  new Map([
    [503, { name: 'leyyo.core.ServiceUnavailableError', message: 'Service unavailable' }],
    [504, { name: 'leyyo.core.GatewayTimeoutError', message: 'Gateway timeout' }],
  ]);

/**
 * Every name a hidden error's answer may carry: `HIDDEN_ERROR_NAME` and the names of a hidden 503
 * and 504. A body with one of them has the fixed English message of the core, never a text of
 * the call's language; transports check it with `HIDDEN_ERROR_NAMES.has(name)`.
 */
export const HIDDEN_ERROR_NAMES: ReadonlySet<string> = new Set([
  HIDDEN_ERROR_NAME,
  ...[...HIDDEN_BY_STATUS.values()].map((i) => i.name),
]);

/**
 * Turns a handler's output into plain JSON-ready data: DTO instances and other objects become
 * plain objects (own enumerable fields), lists and sets arrays, maps objects, dates ISO strings,
 * bigints strings; bytes (`Uint8Array`, `Buffer`) stay bytes. `undefined` fields are left out. Circular references are refused.
 */
export function serialize(value: unknown): unknown {
  return toPlain(value, new Map(), '$');
}

/**
 * The plain form of `value`, found at `at` (`$.bikes[0].owner`); `path` holds the objects above
 * it with where each was found, so a back reference names both ends of its circle.
 */
function toPlain(value: unknown, path: Map<object, string>, at: string): unknown {
  switch (typeof value) {
    case 'bigint':
      return value.toString();
    case 'function':
    case 'symbol':
      return undefined;
    case 'undefined':
    case 'string':
    case 'number':
    case 'boolean':
      return value;
    case 'object':
      break;
  }
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  // Bytes (a file to download) go out as they are; the transport writes them.
  if (value instanceof Uint8Array) {
    return value;
  }
  const above = path.get(value);
  if (above !== undefined) {
    throw new DeveloperError(
      'leyyo.core.handler.circular-output',
      `Output has a circular reference: ${at} is ${above} again`,
      {
        path: at,
        target: above,
        hint: 'The output is turned into plain JSON-like data; an object that contains itself never ends.',
        fix: 'Return a tree without back references (e.g. an id instead of the parent object), or declare an @Output DTO that leaves the back reference out.',
      },
    );
  }
  path.set(value, at);
  try {
    if (Array.isArray(value) || value instanceof List || value instanceof Set) {
      return [...(value as Iterable<unknown>)].map(
        (item, index) => toPlain(item, path, `${at}[${String(index)}]`) ?? null,
      );
    }
    const entries =
      value instanceof Map ? [...(value as Map<unknown, unknown>)] : Object.entries(value);
    const plain: Record<string, unknown> = Object.fromEntries(
      entries.flatMap(([key, item]) => {
        const converted = toPlain(item, path, `${at}.${String(key)}`);
        return converted === undefined ? [] : [[String(key), converted]];
      }),
    );
    // A field on the wire only (`variants.define('kind', ...)` for a type without `kind`).
    const cls = (value as { constructor?: unknown }).constructor;
    if (typeof cls === 'function' && cls !== Object && !(value instanceof Map)) {
      for (const rule of variants.of(cls as AnyClass)) {
        if ('field' in rule && !(rule.field in plain)) {
          plain[rule.field] = rule.value;
        }
      }
    }
    return plain;
  } finally {
    path.delete(value);
  }
}

/** What a handler call ended with, ready for a transport to send. */
export type HandlerResult =
  | {
      readonly ok: true;
      readonly body: unknown;
      /**
       * The items of a handler that returned an async iterable (a server stream, a subscription,
       * server-sent events), each one through the output pipeline like a body; `body` is
       * `undefined` then; the bytes of a handler tagged `answers-result` (`ANSWERS_RESULT_TAG`)
       * pass as they are. It runs in the call's context; a failing item ends it with a
       * `BaseError`, logged once.
       */
      readonly stream?: AsyncIterable<unknown>;
    }
  | {
      readonly ok: false;
      /** HTTP-like status: `$status` of the error when it is 400-599, else 500. */
      readonly status: number;
      /** The body of the error answer (`ErrorResponse`). */
      readonly body: ErrorResponse;
      /** The error itself, for logging; never sent. */
      readonly error: BaseError;
    };

/**
 * Maps any thrown value to the result a transport sends: the body of an error answer with the
 * error's public JSON (no stack, no sensitive values), its message and its items' in the language
 * of the running call (`errorTexts.localize`), the time, the correlation id and the services it
 * went through (only to a caller inside the platform, see `servicesOf`). Errors without a status,
 * and 5xx ones, are hidden behind a generic message and the name `HIDDEN_ERROR_NAME`
 * (`leyyo.core.InternalError`), a 503 behind `leyyo.core.ServiceUnavailableError` and a 504 behind
 * `leyyo.core.GatewayTimeoutError` (`HIDDEN_ERROR_NAMES`), so internal details never leave the
 * process, unless their class is shown (`@ErrorDef({ isShown: true })`). Call it in the call's
 * context.
 */
export function toErrorResult(thrown: unknown, correlationId?: string): HandlerResult {
  const error = BaseError.cast(thrown);
  const declared = error.params['$status'];
  // Only an error status leaves: a `$status` of 200, 302 or 1e9 (an error revived from a peer, a
  // param set by hand) would answer success or break the transport, so it is a hidden 500.
  const status =
    typeof declared === 'number' && Number.isInteger(declared) && declared >= 400 && declared <= 599
      ? declared
      : 500;
  const around = {
    status,
    time: Date.now(),
    ...(correlationId === undefined ? {} : { correlation: correlationId }),
    ...servicesOf(error),
  };
  if (status >= 500 && (error.constructor as typeof BaseError).isShown !== true) {
    const { name, message } = HIDDEN_BY_STATUS.get(status) ?? {
      name: HIDDEN_ERROR_NAME,
      message: 'Internal error',
    };
    return { ok: false, status, body: { name, message, params: {}, ...around }, error };
  }
  return { ok: false, status, body: { ...localized(error), ...around }, error };
}

/** The public JSON of `error`, its message and its items' in the language of the running call. */
function localized(error: BaseError): PublicError {
  const json = error.toPublicJSON();
  const message = messageOf(error);
  if (!(error instanceof MultipleError) || json.items === undefined) {
    return { ...json, message };
  }
  const leaves = error.leaves;
  const items = json.items.map((item, index) => {
    const leaf = leaves[index];
    return leaf === undefined ? item : { ...item, message: messageOf(leaf) };
  });
  return { ...json, message, items };
}

/**
 * The message of `error` in the language of the call, or its own message when the text source
 * fails: making the answer of an error must never fail the call itself.
 */
function messageOf(error: BaseError): string {
  try {
    return errorTexts.localize(error);
  } catch (e) {
    log.warn('an error text could not be made', e, {
      name: error.name,
    });
    return error.message;
  }
}

/**
 * The services of the answer: those the error went through when it came from another service
 * as it is, then this one; the last `ERRORS_SERVICES_MAX` of them, none when it is `0`. Only a
 * caller inside the platform gets them (`propagation.isFromPlatform`, the trust of its context
 * fields): an outside caller has the correlation id, and the chain of services is found in the
 * logs with it (nvl-t483).
 */
function servicesOf(error: BaseError): Pick<ErrorResponse, 'services'> {
  // An error before the config is loaded (at start) lists the default number.
  const max = config.isLoaded ? config.get(ErrorsConfig).servicesMax : DEFAULT_SERVICES_MAX;
  if (max <= 0 || !propagation.isFromPlatform) {
    return {};
  }
  const services = [...(errorServices.find(error) ?? []), systemInfo.serviceName ?? 'unknown'];
  return { services: services.slice(-max) };
}

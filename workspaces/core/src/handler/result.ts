import { BaseError, DeveloperError } from '../errors/base.error.ts';
import type { PublicError } from '../errors/types.ts';
import { List } from '../types/list.ts';

/**
 * Turns a handler's output into plain JSON-ready data: DTO instances and other objects become
 * plain objects (own enumerable fields), lists and sets arrays, maps objects, dates ISO strings,
 * bigints strings; bytes (`Uint8Array`, `Buffer`) stay bytes. `undefined` fields are left out. Circular references are refused.
 */
export function serialize(value: unknown): unknown {
  return toPlain(value, new Set());
}

function toPlain(value: unknown, path: Set<object>): unknown {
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
  if (path.has(value)) {
    throw new DeveloperError(
      'leyyo.core.handler.circular-output',
      'Output has a circular reference',
      {
        hint: 'The output is turned into plain JSON-like data; an object that contains itself never ends.',
        fix: 'Return a tree without back references (e.g. an id instead of the parent object), or declare an @Output DTO that leaves the back reference out.',
      },
    );
  }
  path.add(value);
  try {
    if (Array.isArray(value) || value instanceof List || value instanceof Set) {
      return [...(value as Iterable<unknown>)].map((item) => toPlain(item, path) ?? null);
    }
    const entries =
      value instanceof Map ? [...(value as Map<unknown, unknown>)] : Object.entries(value);
    return Object.fromEntries(
      entries.flatMap(([key, item]) => {
        const plain = toPlain(item, path);
        return plain === undefined ? [] : [[String(key), plain]];
      }),
    );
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
       * `undefined` then. It runs in the call's context; a failing item ends it with a
       * `BaseError`, logged once.
       */
      readonly stream?: AsyncIterable<unknown>;
    }
  | {
      readonly ok: false;
      /** HTTP-like status: `$status` of the error, else 500. */
      readonly status: number;
      /** The public error, with the correlation id of the call when there is one. */
      readonly body: PublicError & { readonly correlationId?: string };
      /** The error itself, for logging; never sent. */
      readonly error: BaseError;
    };

/**
 * Maps any thrown value to the result a transport sends: the error's public JSON (no stack, no
 * sensitive values). Errors without a status, and 5xx ones, are hidden behind a generic message
 * with their code only, so internal details never leave the process.
 */
export function toErrorResult(thrown: unknown, correlationId?: string): HandlerResult {
  const error = BaseError.cast(thrown);
  const trace = correlationId === undefined ? {} : { correlationId };
  const declared = error.params['$status'];
  const status = typeof declared === 'number' ? declared : 500;
  if (status >= 500) {
    return {
      ok: false,
      status,
      body: {
        name: 'InternalError',
        message: 'Internal error',
        params: {},
        ...trace,
      },
      error,
    };
  }
  return { ok: false, status, body: { ...error.toPublicJSON(), ...trace }, error };
}

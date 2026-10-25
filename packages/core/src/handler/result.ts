import { BaseError } from '../errors/base.error.ts';
import type { PublicError } from '../errors/types.ts';
import { List } from '../types/list.ts';

/**
 * Turns a handler's output into plain JSON-ready data: DTO instances and other objects become
 * plain objects (own enumerable fields), lists and sets arrays, maps objects, dates ISO strings,
 * bigints strings. `undefined` fields are left out. Circular references are refused.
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
  if (path.has(value)) {
    throw new BaseError('Output has a circular reference', {
      $code: 'leyyo.core.handler.circular-output',
      $status: 500,
    });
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
  | { readonly ok: true; readonly body: unknown }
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
        params: { $code: error.code },
        ...trace,
      },
      error,
    };
  }
  return { ok: false, status, body: { ...error.toPublicJSON(), ...trace }, error };
}

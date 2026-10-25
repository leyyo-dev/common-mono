import { BaseError } from '../errors/base.error.ts';
import { kindTool } from '../errors/kind.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { redact } from '../pipeline/output.ts';

/** What replaces a masked value. */
export const REDACTED = '[Redacted]';

/**
 * Keys whose values never reach the logs, at any depth, compared without case: HTTP headers,
 * passwords, secrets, tokens and card data. A safety net beside `@Pii` and `@Secret`, not a
 * permission to log such data.
 */
const REDACTED_KEYS: ReadonlySet<string> = new Set(
  [
    'authorization',
    'proxy-authorization',
    'cookie',
    'set-cookie',
    'x-api-key',
    'password',
    'passwd',
    'secret',
    'clientSecret',
    'client_secret',
    'privateKey',
    'private_key',
    'token',
    'accessToken',
    'access_token',
    'refreshToken',
    'refresh_token',
    'idToken',
    'id_token',
    'apiKey',
    'api_key',
    'cardNumber',
    'cvv',
  ].map((key) => key.toLowerCase()),
);

/** Bearer or Basic credentials, and raw JWTs (a base64url header starting with `{"`). */
const SECRET_TEXT = /^(?:(?:Bearer|Basic)\s+\S+|eyJ[\w-]*\.[\w-]*\.[\w-]*)$/i;

const MAX_DEPTH = 10;

/** An error as it is written to a log line; never holds `sensitive` values. */
export interface LoggedError {
  /** The class name (a third-party `class X extends Error` without its own name gives `X`). */
  readonly name: string;
  /** `code` of a BaseError. */
  readonly code?: string;
  readonly message: string;
  /** Params of a BaseError without the reserved `$` keys, masked like the fields of a line. */
  readonly params?: Readonly<Record<string, unknown>>;
  readonly stack?: string;
  /** Wrapped errors, nearest first (name and message only). */
  readonly causes?: readonly { readonly name: string; readonly message: string }[];
  /** Group of the error (`developer`, `validation`, `security`...), when it has one. */
  readonly group?: string;
  /** The errors a `MultipleError` holds. */
  readonly items?: readonly LoggedError[];
}

/**
 * A value as it is written to a log: the log copy of DTOs (`@Pii`, `@Secret`, `@Exclude`), then
 * plain JSON-ready data with sensitive keys and credential values masked. Never throws: cycles
 * become `[Circular]`, values deeper than ten levels `[Deep]`.
 * @internal
 */
export function toLogValue(value: unknown): unknown {
  let copy: unknown;
  try {
    copy = redact(value);
  } catch {
    copy = value;
  }
  return toPlain(copy, [], 0);
}

/**
 * Fields of a line, masked; `undefined` when none is left.
 * @internal
 */
export function toLogFields(
  fields: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> | undefined {
  const plain = toLogValue(fields);
  return typeof plain === 'object' && plain !== null && Object.keys(plain).length > 0
    ? (plain as Record<string, unknown>)
    : undefined;
}

/**
 * An error as it is written to a log line: a BaseError with its code, masked params, stack and
 * causes; any other error with its name, message and stack; any other thrown value as a message.
 * @internal
 */
export function toLoggedError(error: unknown): LoggedError {
  if (error instanceof BaseError) {
    const json = error.toJSON();
    const params = toLogFields(
      Object.fromEntries(Object.entries(json.params).filter(([key]) => !key.startsWith('$'))),
    );
    return {
      name: json.name,
      code: json.code,
      ...(json.group === undefined ? {} : { group: json.group }),
      message: json.message,
      ...(params === undefined ? {} : { params }),
      ...(json.stack === undefined ? {} : { stack: json.stack }),
      ...(json.$causes.length === 0 ? {} : { causes: json.$causes }),
      ...(error instanceof MultipleError ? { items: error.items.map(toLoggedError) } : {}),
    };
  }
  if (error instanceof Error) {
    return {
      name: kindTool.getName(error),
      message: maskText(error.message),
      ...(error.stack === undefined ? {} : { stack: error.stack }),
    };
  }
  // `JSON.stringify` gives `undefined` for `undefined` and functions.
  const json = JSON.stringify(toLogValue(error)) as string | undefined;
  const text = typeof error === 'string' ? error : (json ?? String(error));
  return { name: 'unknown', message: maskText(text) };
}

/** The text, or `[Redacted]` when it is a credential itself. */
function maskText(text: string): string {
  return SECRET_TEXT.test(text.trim()) ? REDACTED : text;
}

function toPlain(value: unknown, ancestors: object[], depth: number): unknown {
  switch (typeof value) {
    case 'string':
      return maskText(value);
    case 'number':
      return Number.isFinite(value) ? value : String(value);
    case 'bigint':
      return value.toString();
    case 'boolean':
    case 'undefined':
      return value;
    case 'function':
    case 'symbol':
      return undefined;
    case 'object':
      break;
  }
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (value instanceof Error) {
    const error = toLoggedError(value);
    return { name: error.name, message: error.message };
  }
  if (ancestors.includes(value)) {
    return '[Circular]';
  }
  if (depth >= MAX_DEPTH) {
    return '[Deep]';
  }
  const path = [...ancestors, value];
  if (Array.isArray(value) || value instanceof Set) {
    return [...(value as Iterable<unknown>)].map((item) => toPlain(item, path, depth + 1) ?? null);
  }
  const entries: [unknown, unknown][] =
    value instanceof Map ? [...(value as Map<unknown, unknown>)] : Object.entries(value);
  const out: Record<string, unknown> = {};
  for (const [rawKey, item] of entries) {
    const key = String(rawKey);
    const plain = REDACTED_KEYS.has(key.toLowerCase()) ? REDACTED : toPlain(item, path, depth + 1);
    if (plain !== undefined) {
      Object.defineProperty(out, key, {
        value: plain,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return out;
}

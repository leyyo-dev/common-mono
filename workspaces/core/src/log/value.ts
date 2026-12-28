import { BaseError, DeveloperError, logMessageOf } from '../errors/base.error.ts';
import { MAX_SUPPRESSED } from '../errors/constants.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import { kindTool } from '../errors/kind.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { internalParamsOf, setOwn } from '../errors/param-tool.ts';
import { knownPii } from '../pipeline/known-pii.ts';
import { redact } from '../pipeline/output.ts';
import type { AnyClass } from '../registry/registry.ts';
import type { LogContext } from './record.ts';
import { isDto } from '../pipeline/rules.ts';
import { piiMasker } from '../pipeline/pii-masker.ts';

/** What replaces a masked value. */
export const REDACTED = '[Redacted]';

/**
 * Keys whose values never reach the logs, at any depth, compared without case: HTTP headers,
 * passwords, secrets, tokens and card data. A safety net beside `@Pii` and `@Secret`, not a
 * permission to log such data; `LOG_PII_KEYS`, `addPiiKeys` and OTA add more, never fewer.
 */
export const BUILTIN_PII_KEYS: readonly string[] = Object.freeze([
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
  'email',
  'phone',
]);

/** Bearer or Basic credentials, and raw JWTs (a base64url header starting with `{"`). */
const SECRET_TEXT = /^(?:(?:Bearer|Basic)\s+\S+|eyJ[\w-]*\.[\w-]*\.[\w-]*)$/i;

/**
 * The same credentials inside a text: a Bearer token of at least 16 characters, a Basic value that
 * is base64 of `user:password`, a JWT. The lengths and the check of Basic keep words of a sentence
 * ("Bearer of news", "Basic plan") as they are.
 */
const SECRET_IN_TEXT = /\b(Bearer|Basic)\s+([\w.~+/-]+=*)|\beyJ[\w-]*\.[\w-]+\.[\w-]*/gi;

/**
 * Key words whose keys never reach the logs whatever comes before them (`apiToken`,
 * `session_token`, `dbPassword`, `x-client-secret`), beside the exact keys of `BUILTIN_PII_KEYS`.
 * Compared without case, `-` and `_`.
 */
const PII_KEY_ENDINGS: readonly string[] = Object.freeze([
  'token',
  'password',
  'passwd',
  'secret',
  'apikey',
  'privatekey',
]);

/**
 * Key words of contact data whose keys are masked whatever comes before them (`customerEmail`,
 * `contact_phone`), in the shape of their value (`a***@mail.example`, `*********4567`) like the
 * mask of `@Pii`, so a value already masked by `@Pii` stays as it is. Compared like
 * `PII_KEY_ENDINGS`.
 */
const CONTACT_KEY_ENDINGS: readonly string[] = Object.freeze([
  'email',
  'emailaddress',
  'phone',
  'phonenumber',
]);

/** A key that ends with a key word of `PII_KEY_ENDINGS`. */
const SECRET_KEY_KIND = 1;
/** A key that ends with a key word of `CONTACT_KEY_ENDINGS`. */
const CONTACT_KEY_KIND = 2;
/** How many key names `keyKinds` keeps; the keys of a log line are few, but data may bring any. */
const MAX_KEY_KINDS = 4096;
/**
 * The kind of each key name met (`SECRET_KEY_KIND`, `CONTACT_KEY_KIND`, both or `0`): every key of
 * every log line was lowered, stripped and compared with ten endings, twice (common-1892).
 */
const keyKinds = new Map<string, number>();

/** The kind of a key name, kept for the next lines. */
function keyKindOf(key: string): number {
  let kind = keyKinds.get(key);
  if (kind === undefined) {
    const plain = key.toLowerCase().replace(/[-_]/g, '');
    kind =
      (PII_KEY_ENDINGS.some((ending) => plain.endsWith(ending)) ? SECRET_KEY_KIND : 0) |
      (CONTACT_KEY_ENDINGS.some((ending) => plain.endsWith(ending)) ? CONTACT_KEY_KIND : 0);
    if (keyKinds.size < MAX_KEY_KINDS) {
      keyKinds.set(key, kind);
    }
  }
  return kind;
}

/** Whether a key ends with a key word of `PII_KEY_ENDINGS` or `CONTACT_KEY_ENDINGS` (`apiToken`, `db_password`, `customerEmail`). */
export function isPiiKeyName(key: string): boolean {
  return keyKindOf(key) !== 0;
}

/** Whether a key ends with a key word of `CONTACT_KEY_ENDINGS`. */
function isContactKeyName(key: string): boolean {
  return (keyKindOf(key) & CONTACT_KEY_KIND) !== 0;
}

/** A whole value that is an e-mail address: `ann@mail.example`. */
const EMAIL_VALUE = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/;

/** A whole value that is a phone number in the international form, once spaces, `-`, `.` and parentheses are gone. */
const PHONE_VALUE = /^\+[1-9]\d{7,14}$/;

/** What a phone number may hold besides its digits and `+`. */
const PHONE_PUNCTUATION = /[\s().-]/g;

/**
 * A string value that is personal data by its shape, masked as `@Pii` masks it: an e-mail address
 * (`a***@mail.example`) or a phone number in the international form (`*********4567`);
 * `undefined` for any other value. A safety net for values under keys nobody marked, not a
 * permission to log them. A value masked already keeps its form.
 * @see RFC 5322 3.4.1
 * @see ITU-T E.164
 */
function maskPiiValue(text: string): string | undefined {
  if (text.length > 320) {
    return undefined;
  }
  if (text.includes('@')) {
    return EMAIL_VALUE.test(text) ? piiMasker.email(text) : undefined;
  }
  if (text.startsWith('+') && PHONE_VALUE.test(text.replace(PHONE_PUNCTUATION, ''))) {
    return piiMasker.last(text, 4);
  }
  return undefined;
}

/**
 * The value under a contact key: a string in the shape of `@Pii`'s mask, anything else
 * `[Redacted]`; a value masked already (`[Redacted]`, `***`) stays as it is.
 */
function maskContact(value: unknown): string {
  if (typeof value !== 'string') {
    return REDACTED;
  }
  if (value === REDACTED || value.includes('***')) {
    return value;
  }
  return value.includes('@') ? piiMasker.email(value) : piiMasker.last(value, 4);
}

/** At most this many causes of an error are written. */
const MAX_CAUSES = 10;
/**
 * The own fields of an error that is not a leyyo error that a line writes (common-1747): those of
 * a Node.js system error (`node:net`, `node:dns`, `node:fs`), which say what failed and where, and
 * hold no data of a call. Only strings and numbers are taken. Every other own field (a driver's
 * query, its parameters, a request's headers, `path` and `dest` of a file, which may name a user)
 * stays out: nobody chose it to be logged.
 */
const SAFE_ERROR_FIELDS: readonly string[] = [
  'code',
  'errno',
  'syscall',
  'address',
  'port',
  'hostname',
];

/**
 * Marks an error as written to the log, so a second line for the same error stays short: an own,
 * hidden property holding the logger of the first line, its time and the number of lines.
 */
export const ERROR_LOGGED: unique symbol = Symbol.for('leyyo.core.error.logged');

/** What `ERROR_LOGGED` holds. */
export interface ErrorLoggedMark {
  readonly logger: string | undefined;
  readonly at: Date;
  count: number;
}

/** Marks of errors that cannot take a property (frozen ones). */
const frozenMarks = new WeakMap<object, ErrorLoggedMark>();

/** Size limits of a line; larger values are cut and the line is marked `truncated`. */
export interface LogLimits {
  /** Characters of one string, stacks included. */
  readonly maxString: number;
  /** Items of one array, set or map. */
  readonly maxItems: number;
  /** Keys of one object. */
  readonly maxKeys: number;
  /** Levels of nesting. */
  readonly maxDepth: number;
  /** Characters of the fields of a line as JSON. */
  readonly maxLine: number;
}

/** The default size limits. */
export const DEFAULT_LOG_LIMITS: LogLimits = Object.freeze({
  maxString: 8192,
  maxItems: 100,
  maxKeys: 100,
  maxDepth: 10,
  maxLine: 65_536,
});

/**
 * How values of one line are turned into log values.
 * @internal
 */
export interface LogValueOptions {
  /** Whether a key (in lower case) holds personal data or a secret. */
  readonly isPiiKey: (key: string) => boolean;
  readonly limits: LogLimits;
  readonly shortenStack: (stack: string) => string;
  /**
   * Personal data values a log schema mapping read clear (`read(key, { isClear: true })`): they
   * are not masked as known personal data in this value (log-67).
   */
  readonly clearValues?: ReadonlySet<unknown>;
}

/**
 * What happened while a line was built.
 * @internal
 */
export interface LogValueTrack {
  isTruncated: boolean;
}

/** A wrapped error as it is written: name and message, with the key of a developer error and the group when it has them. */
export interface LoggedCause {
  readonly name: string;
  readonly message: string;
  readonly code?: string;
  readonly group?: string;
  /**
   * Params of a BaseError cause without the reserved `$` keys, masked like the fields of a line:
   * a class of its own does not take them over, so the log is where they show.
   */
  readonly params?: Readonly<Record<string, unknown>>;
  /**
   * The own fields of a cause that is not a leyyo error and that are safe to log (`code`, `errno`,
   * `syscall`, `address`, `port`, `hostname` of a Node.js system error), masked like the fields of
   * a line; its other own fields stay in `sensitive` of the error that wraps it (common-1747).
   */
  readonly fields?: Readonly<Record<string, unknown>>;
  /** The cause was already written by an earlier line. */
  readonly alreadyLogged?: true;
}

/** An error as it is written to a log line; never holds `sensitive` values. */
export interface LoggedError {
  /** The class name (a third-party `class X extends Error` without its own name gives `X`). */
  readonly name: string;
  /** The key of a developer error (`code`) or a developer warning; other errors have none. */
  readonly code?: string;
  readonly message: string;
  /** Params of a BaseError without the reserved `$` keys, masked like the fields of a line. */
  readonly params?: Readonly<Record<string, unknown>>;
  /**
   * The own fields of an error that is not a leyyo error and that are safe to log, as in
   * `LoggedCause.fields` (common-1747).
   */
  readonly fields?: Readonly<Record<string, unknown>>;
  /** The stack, shortened (`~/`, `$/`, scope shortcuts) and without Node's internal frames. */
  readonly stack?: string;
  /** Wrapped errors, nearest first: `$causes` of a BaseError, `cause` of any other error. */
  readonly causes?: readonly LoggedCause[];
  /** The line of the application's code a developer error or warning points at (`where`). */
  readonly where?: string;
  /**
   * The page of the key of a leyyo developer error or warning on the site,
   * `https://leyyo.dev/e-<key>/` (common-229).
   */
  readonly address?: string;
  /** Group of the error (`developer`, `validation`, `security`...), when it has one. */
  readonly group?: string;
  /** The errors a `MultipleError` or an `AggregateError` holds. */
  readonly items?: readonly LoggedError[];
  /** Set when an earlier line wrote the same error; the stack and causes are then left out. */
  readonly alreadyLogged?: { readonly logger?: string; readonly count: number };
  /**
   * The call the error was created in (`errorOrigin`), only when the line is written elsewhere: in
   * a call of another correlation id, or outside any call.
   */
  readonly origin?: LogContext;
}

/**
 * A value as it is written to a log: the log copy of DTOs (`@Pii`, `@Secret`, `@Exclude`), then
 * plain JSON-ready data with personal data keys, known personal data values and credentials
 * masked, cut to the limits. Never throws: cycles become `[Circular]`, values nested too deep
 * `[Deep]`, a value that throws while it is read `[Unreadable]`.
 * @internal
 */
export function toLogValue(
  value: unknown,
  options: LogValueOptions,
  track: LogValueTrack,
): unknown {
  return plainOf(logCopyOf(value), options, track);
}

/**
 * Fields of a line, masked; `undefined` when none is left. Each source is copied for the log by
 * its own class before the sources are merged, later keys winning: a DTO given as the fields
 * (`log.info('bike registered', bike)`) keeps the masks of its class at the top of the line, as it
 * keeps them under a key (`{ bike }`). A spread (`{ ...bike }`) would drop the class and its masks.
 * `isLeftOut` leaves keys out after the copy (the reserved `$` params of an error).
 * @internal
 */
export function toLogFields(
  sources: readonly object[],
  options: LogValueOptions,
  track: LogValueTrack,
  isLeftOut?: (key: string) => boolean,
): Readonly<Record<string, unknown>> | undefined {
  const merged: Record<string, unknown> = {};
  for (const source of sources) {
    const whole = logCopyOf(source);
    const copy = whole === UNREADABLE ? fieldsCopyOf(source) : whole;
    if (typeof copy !== 'object' || copy === null) {
      continue;
    }
    for (const key of Object.keys(copy)) {
      if (isLeftOut?.(key) !== true) {
        setOwn(merged, key, (copy as Record<string, unknown>)[key]);
      }
    }
  }
  const plain = plainOf(merged, options, track);
  if (typeof plain !== 'object' || plain === null || Object.keys(plain).length === 0) {
    return undefined;
  }
  const size = JSON.stringify(plain).length;
  if (size > options.limits.maxLine) {
    track.isTruncated = true;
    return { '…': `[Too large: ${String(size)} chars]` };
  }
  return plain as Record<string, unknown>;
}

/** What a log writes for a value whose copy or reading threw. */
const UNREADABLE = '[Unreadable]';

/**
 * The log copy of a value: DTOs by their class (`@Pii`, `@Secret`, `@Exclude`, masked types).
 * `[Unreadable]` when the copy throws (a pipe, a getter, a Proxy): never the value itself, which
 * would put its personal data into the log unmasked.
 */
function logCopyOf(value: unknown): unknown {
  try {
    return redact(value);
  } catch {
    return UNREADABLE;
  }
}

/**
 * The log copy of a source of fields key by key, after the copy of the whole source threw: only
 * the field that throws is `[Unreadable]`, the others keep their masked copies.
 */
function fieldsCopyOf(source: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let keys: string[];
  try {
    keys = Object.keys(source);
  } catch {
    return { '…': UNREADABLE };
  }
  for (const key of keys) {
    let copy: unknown;
    try {
      copy = logCopyOf((source as Record<string, unknown>)[key]);
    } catch {
      copy = UNREADABLE;
    }
    setOwn(out, key, copy);
  }
  return out;
}

/** A log copy as plain JSON-ready data, masked and cut; `[Unreadable]` when reading it throws. */
function plainOf(copy: unknown, options: LogValueOptions, track: LogValueTrack): unknown {
  try {
    return toPlain(copy, [], 0, options, track);
  } catch {
    // A getter, a Proxy or the stack shaper threw while the value was read.
    return UNREADABLE;
  }
}

/**
 * An error as it is written to a log line: a BaseError with its code, group, masked params, stack
 * and causes; any other error with its name, message, stack and `cause` chain; any other thrown
 * value as a message. An error written before comes back short, with `alreadyLogged`.
 * @internal
 */
export function toLoggedError(
  error: unknown,
  logger: string | undefined,
  options: LogValueOptions,
  track: LogValueTrack,
  isNested = false,
): LoggedError {
  if (error instanceof DeveloperWarning) {
    // Never thrown, so no stack and no causes: the key, the guide and the place.
    const params = toLogFields(
      [error.params],
      options,
      track,
      (key) => key.startsWith('$') || key === 'where',
    );
    return {
      name: error.name,
      code: error.key,
      ...(error.where === undefined ? {} : { where: error.where }),
      ...(error.address === undefined ? {} : { address: error.address }),
      group: error.group,
      message: cut(maskText(error.message), options, track),
      ...(params === undefined ? {} : { params }),
    };
  }
  if (!(error instanceof Error)) {
    // `JSON.stringify` gives `undefined` for `undefined` and functions.
    const json = JSON.stringify(toLogValue(error, options, track)) as string | undefined;
    const text = typeof error === 'string' ? error : (json ?? String(error));
    return { name: 'unknown', message: cut(maskText(text), options, track) };
  }
  const base = error instanceof BaseError ? error : undefined;
  const head = {
    name: kindTool.getPublicName(error),
    ...(base instanceof DeveloperError ? { code: base.code } : {}),
    ...(base instanceof DeveloperError && base.where !== undefined ? { where: base.where } : {}),
    ...(base instanceof DeveloperError && base.address !== undefined
      ? { address: base.address }
      : {}),
    ...(base?.group === undefined ? {} : { group: base.group }),
    // A message with placeholders is filled again with the masked params: a param of personal
    // data must not stay readable in it while its own value is masked.
    message: cut(maskText(messageOf(error)), options, track),
  };
  if (!isNested) {
    const mark = markOf(error);
    if (mark !== undefined) {
      mark.count += 1;
      return {
        ...head,
        alreadyLogged: {
          ...(mark.logger === undefined ? {} : { logger: mark.logger }),
          count: mark.count,
        },
      };
    }
    setMark(error, { logger, at: new Date(), count: 1 });
  }
  const params =
    base === undefined
      ? undefined
      : toLogFields(
          [internalParamsOf(base.params) ?? {}, base.params],
          options,
          track,
          isReservedParam,
        );
  const fields = base === undefined ? safeFieldsOf(error, options, track) : undefined;
  const stack =
    error.stack === undefined
      ? undefined
      : cut(maskText(maskMessages(options.shortenStack(error.stack), error)), options, track);
  const causes = causesOf(error, options, track);
  const members = membersOf(error);
  return {
    ...head,
    ...(params === undefined ? {} : { params }),
    ...(fields === undefined ? {} : { fields }),
    ...(stack === undefined ? {} : { stack }),
    ...(causes.length === 0 ? {} : { causes }),
    ...(members === undefined
      ? {}
      : { items: members.map((i) => toLoggedError(i, logger, options, track, true)) }),
  };
}

/** The errors an error holds: `items` of a MultipleError, `errors` of an AggregateError. */
function membersOf(error: Error): readonly unknown[] | undefined {
  if (error instanceof MultipleError) {
    return error.items;
  }
  if (error instanceof AggregateError) {
    return error.errors as unknown[];
  }
  return undefined;
}

/** The wrapped errors, nearest first, at most ten; a cycle ends the chain. */
function causesOf(error: Error, options: LogValueOptions, track: LogValueTrack): LoggedCause[] {
  const chain: unknown[] = [];
  if (error instanceof BaseError) {
    chain.push(...error.$causes);
  } else {
    const seen = new Set<unknown>([error]);
    let next: unknown = error.cause;
    while (next !== undefined && next !== null && !seen.has(next)) {
      seen.add(next);
      chain.push(next);
      next = next instanceof Error ? next.cause : undefined;
    }
  }
  // A cause that holds errors (a MultipleError, an AggregateError) is followed by them, each a
  // cause of its own with its code and params (hint, fix): a hook that fails on two refusals
  // shows both ways out, not only "The stores cannot start" (vs-nestjs, 2026-12-11).
  for (let index = 0; index < chain.length && chain.length <= MAX_CAUSES; index++) {
    const held = chain[index] instanceof Error ? membersOf(chain[index] as Error) : undefined;
    if (held !== undefined) {
      chain.splice(index + 1, 0, ...held.filter((h) => !chain.includes(h)));
    }
  }
  const causes = chain.slice(0, MAX_CAUSES).map((cause): LoggedCause => {
    if (!(cause instanceof Error)) {
      return { name: 'unknown', message: cut(maskText(String(cause)), options, track) };
    }
    const code = cause instanceof DeveloperError ? cause.code : undefined;
    const group = cause instanceof BaseError ? cause.group : undefined;
    const params =
      cause instanceof BaseError
        ? toLogFields(
            [internalParamsOf(cause.params) ?? {}, cause.params],
            options,
            track,
            isReservedParam,
          )
        : undefined;
    const fields = cause instanceof BaseError ? undefined : safeFieldsOf(cause, options, track);
    return {
      name: kindTool.getPublicName(cause),
      message: cut(maskText(messageOf(cause)), options, track),
      ...(code === undefined ? {} : { code }),
      ...(group === undefined ? {} : { group }),
      ...(params === undefined ? {} : { params }),
      ...(fields === undefined ? {} : { fields }),
      ...(markOf(cause) === undefined ? {} : { alreadyLogged: true as const }),
    };
  });
  if (chain.length > MAX_CAUSES) {
    track.isTruncated = true;
    causes.push({ name: '…', message: `[+${String(chain.length - MAX_CAUSES)} more]` });
  }
  return causes;
}

/**
 * The own fields of `SAFE_ERROR_FIELDS` that an error that is not a leyyo error has, masked like
 * the fields of a line; `undefined` when it has none. A getter that throws is left out.
 */
function safeFieldsOf(
  error: Error,
  options: LogValueOptions,
  track: LogValueTrack,
): Readonly<Record<string, unknown>> | undefined {
  const picked: Record<string, unknown> = {};
  for (const key of SAFE_ERROR_FIELDS) {
    if (!Object.hasOwn(error, key)) {
      continue;
    }
    let value: unknown;
    try {
      value = (error as unknown as Record<string, unknown>)[key];
    } catch {
      continue;
    }
    if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
      setOwn(picked, key, value);
    }
  }
  return Object.keys(picked).length === 0 ? undefined : toLogFields([picked], options, track);
}

/** Whether a param is reserved (`$status`, `$group`, ...): the error's own, never logged as a param. */
function isReservedParam(key: string): boolean {
  return key.startsWith('$');
}

function markOf(error: Error): ErrorLoggedMark | undefined {
  const own = (error as unknown as Record<symbol, ErrorLoggedMark | undefined>)[ERROR_LOGGED];
  return own ?? frozenMarks.get(error);
}

function setMark(error: Error, mark: ErrorLoggedMark): void {
  try {
    Object.defineProperty(error, ERROR_LOGGED, { value: mark, configurable: true });
  } catch {
    // A frozen error cannot take a property; its mark lives beside it.
    frozenMarks.set(error, mark);
  }
}

/**
 * The text, `[Redacted]` when it is a credential itself, else with the credentials inside it
 * replaced: `retried with Basic [Redacted]`.
 */
/**
 * Whether a text is a credential by its shape: an `Authorization` value (`Bearer ...`,
 * `Basic ...`) or a JWT.
 */
export function isSecretText(text: string): boolean {
  return SECRET_TEXT.test(text.trim());
}

function maskText(text: string): string {
  if (SECRET_TEXT.test(text.trim())) {
    return REDACTED;
  }
  return text.replace(SECRET_IN_TEXT, (found: string, scheme?: string, value?: string) => {
    if (scheme === undefined || value === undefined) {
      return REDACTED;
    }
    return isCredential(scheme, value) ? `${scheme} ${REDACTED}` : found;
  });
}

/** Whether the value after `Bearer` or `Basic` in a text is a credential, not a word. */
function isCredential(scheme: string, value: string): boolean {
  if (scheme.toLowerCase() === 'bearer') {
    return value.length >= 16;
  }
  try {
    return value.length >= 8 && atob(value).includes(':');
  } catch {
    return false;
  }
}

/** A string cut to the limit, with how much was left out. */
function cut(text: string, options: LogValueOptions, track: LogValueTrack): string {
  const max = options.limits.maxString;
  if (text.length <= max) {
    return text;
  }
  track.isTruncated = true;
  return `${text.slice(0, max)}…[+${String(text.length - max)} chars]`;
}

function isBuffer(value: object): value is ArrayBufferLike {
  return (
    value instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer)
  );
}

/** Whether `redact` answers the value as it is, without a copy of what it holds. */
function isOpaque(value: object): boolean {
  if (Array.isArray(value) || value instanceof Set || value instanceof Map) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as { constructor?: unknown } | null;
  if (proto === null || proto === Object.prototype) {
    return false;
  }
  const cls = proto.constructor;
  return !(typeof cls === 'function' && isDto(cls as AnyClass));
}

function toPlain(
  value: unknown,
  ancestors: object[],
  depth: number,
  options: LogValueOptions,
  track: LogValueTrack,
): unknown {
  switch (typeof value) {
    case 'string':
      if (knownPii.has(value) && options.clearValues?.has(value) !== true) {
        return REDACTED;
      }
      return maskPiiValue(value) ?? cut(maskText(value), options, track);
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
  if (ArrayBuffer.isView(value) || isBuffer(value)) {
    // Never its content: a buffer of some megabytes would be walked byte by byte.
    return `[Bytes: ${String(value.byteLength)}]`;
  }
  if (value instanceof Error) {
    // The message as the log writes it everywhere: a template filled with the masked params, never
    // the raw message, which holds a `@Pii` or `@Secret` param in clear text.
    return {
      name: kindTool.getPublicName(value),
      message: cut(maskText(messageOf(value)), options, track),
    };
  }
  if (ancestors.includes(value)) {
    return '[Circular]';
  }
  if (depth >= options.limits.maxDepth) {
    track.isTruncated = true;
    return '[Deep]';
  }
  const path = [...ancestors, value];
  // The log copy (`redact`) keeps an instance of a class that is no DTO as it is, so the DTOs in it
  // are not masked yet.
  const maskedOf = isOpaque(value) ? logCopyOf : (item: unknown) => item;
  const { maxItems, maxKeys } = options.limits;
  if (Array.isArray(value) || value instanceof Set) {
    const items = [...(value as Iterable<unknown>)];
    const out = items
      .slice(0, maxItems)
      .map((item) => toPlain(item, path, depth + 1, options, track) ?? null);
    if (items.length > maxItems) {
      track.isTruncated = true;
      out.push(`[+${String(items.length - maxItems)} more]`);
    }
    return out;
  }
  const entries: [unknown, unknown][] =
    value instanceof Map ? [...(value as Map<unknown, unknown>)] : Object.entries(value);
  const out: Record<string, unknown> = {};
  // Without a copy of the first `maxKeys` entries (common-1892).
  let index = 0;
  for (const [rawKey, item] of entries) {
    if (index++ === maxKeys) {
      break;
    }
    const key = String(rawKey);
    const lower = key.toLowerCase();
    const plain = isContactKeyName(lower)
      ? maskContact(item)
      : options.isPiiKey(lower)
        ? REDACTED
        : toPlain(maskedOf(item), path, depth + 1, options, track);
    if (plain === undefined) {
      continue;
    }
    if (key === '__proto__') {
      // An own key, never the prototype.
      Object.defineProperty(out, key, {
        value: plain,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    } else {
      out[key] = plain;
    }
  }
  if (entries.length > maxKeys) {
    track.isTruncated = true;
    out['…'] = `[+${String(entries.length - maxKeys)} keys]`;
  }
  return out;
}

/** The message of an error as the log writes it: a template filled with the masked params. */
function messageOf(error: Error): string {
  return error instanceof BaseError ? logMessageOf(error) : error.message;
}

/**
 * The stack with the messages of the error, of its causes and of its members, which head its
 * sections ("Caused by", "Suppressed"), written as the log writes the messages themselves.
 */
function maskMessages(stack: string, error: Error, seen = new Set<Error>()): string {
  if (seen.has(error)) {
    return stack;
  }
  seen.add(error);
  let masked = stack;
  if (error instanceof BaseError && error.message !== '') {
    const written = logMessageOf(error);
    if (written !== error.message) {
      masked = masked.split(error.message).join(written);
    }
  }
  const causes = [
    ...(error.cause instanceof Error ? [error.cause] : []),
    ...(error instanceof BaseError ? error.$causes.filter((c) => c instanceof Error) : []),
    // The items of a MultipleError and the errors of an AggregateError head the "Suppressed"
    // sections of the stack; the stack holds the first few only.
    ...(membersOf(error) ?? [])
      .slice(0, MAX_SUPPRESSED)
      .filter((m): m is Error => m instanceof Error),
  ];
  for (const cause of causes) {
    masked = maskMessages(masked, cause, seen);
  }
  return masked;
}

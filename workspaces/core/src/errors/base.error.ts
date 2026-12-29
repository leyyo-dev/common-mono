import { MAX_CAUSE_DEPTH, MAX_CAUSE_SCAN } from './constants.ts';
import { developerWhere } from './developer-where.ts';
import { ERROR_STATE, errorStateOf, type MaskedEntry } from './error-state.ts';
import { keepOrigin, takeOrigin } from './error-origin.ts';
import { formatOwnText, formatPublicText } from './error-i18n-source.ts';
import { kindTool, type ErrorClass } from './kind.ts';
import { internalParamsOf, paramTool, setOwn } from './param-tool.ts';
import { stackTool, type StackBoundary } from './stack.ts';
import type { ErrorParams, PublicError, SerializedError } from './types.ts';
import { backgroundWork } from '../lifecycle/background-work.ts';
import { deprecationMarks } from '../registry/deprecation-marks.ts';

/** Defines `key` on `target` as a writable, non-enumerable property. */
export function defineHidden(target: object, key: PropertyKey, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: false,
    configurable: true,
  });
}

/** What hears every error the application creates; set by a package that watches errors. */
let watcher: ((error: BaseError) => void) | undefined;

/**
 * Sets what hears every error created with `new`, `from` or `cast` (not the ones revived from
 * another service); a package that watches errors sets it (`errorHub` of `@leyyo/app-hub` while
 * the central application watches an error, `docs/hooks.md`, 6.8). `undefined` removes it.
 */
export function setErrorWatcher(hear: ((error: BaseError) => void) | undefined): void {
  watcher = hear;
  hasWatcherFailed = false;
}

/** Whether a failure of the current watcher was warned about already. */
let hasWatcherFailed = false;

/**
 * Tells the watcher of an error. It runs inside the constructor, `from` and `cast`: a watcher that
 * throws never replaces the error being made; its failure is warned about once per watcher.
 */
function tellWatcher(error: BaseError): void {
  const hear = watcher;
  if (hear === undefined) {
    return;
  }
  try {
    hear(error);
  } catch (e) {
    if (hasWatcherFailed) {
      return;
    }
    hasWatcherFailed = true;
    // The logger is loaded then: it imports this module itself.
    backgroundWork.defer(
      import('../log/logger.ts').then(({ logger }) => {
        logger
          .named('leyyo.core.ErrorWatcher')
          .warn('an error watcher failed; the error goes on as it is', e);
      }),
    );
  }
}

/**
 * Tells the watcher of an error made outside the constructor, `from` and `cast`, once it is
 * complete (`MultipleError.of`, after its items).
 * @internal
 */
export function hearError(error: BaseError): void {
  tellWatcher(error);
}

/**
 * Fills in an error instance: name, params with the class defaults, sensitive values and a lazy
 * stack. Shared by the constructor and by `createError`, so both paths produce the same object.
 */
function initializeError(
  err: BaseError,
  ctor: ErrorClass,
  params: ErrorParams | undefined,
  boundary: StackBoundary,
): void {
  const deprecation = deprecationMarks.ofClass(ctor);
  if (deprecation !== undefined) {
    deprecationMarks.warn(ctor, undefined, deprecation);
  }
  defineHidden(err, 'name', ctor.name);
  defineHidden(err, '$causes', []);
  const [builtParams, sensitive] = paramTool.build(ctor, params);
  err.params = builtParams;
  // Messages may refer to params, e.g. `Order {{orderId}} is locked`. The template is kept, so
  // the message leaves the service filled with the masked params (`publicMessageOf`). The own
  // message, read by the code that catches it, is filled from `$internal` too.
  if (err.message.includes('{{')) {
    defineHidden(err, '_template', err.message);
    err.message = formatOwnText(err.message, builtParams);
  }
  defineHidden(err, '_sensitive', sensitive);
  // A MultipleError always has items, also when it is hydrated without its constructor.
  if (kindTool.isMultipleClass(ctor)) {
    defineHidden(err, 'items', []);
  }
  stackTool.defineLazy(err, ctor.hasFrames === false ? undefined : boundary);
  keepOrigin(err);
}

/**
 * Creates an error of `ctor` without running its constructor (the "hydration" path used by `from`,
 * `cast`, `of` and by reviving errors received from other services). The result is a real `Error`
 * whose prototype is `ctor.prototype`; it is filled in exactly like the constructor does.
 *
 * That is why an error class's constructor may have any signature, but must only turn its
 * arguments into a message and params and call `super`; any extra field must be a getter over
 * `params`. Field initializers in error classes are not allowed, because this path skips them.
 */
export function createError<T extends BaseError>(
  ctor: ErrorClass<T>,
  message: string | undefined,
  params?: ErrorParams,
  boundary: StackBoundary = createError,
): T {
  // Without the native stack, as in the constructor: `initializeError` captures its own.
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 0;
  let err: T;
  try {
    err = Reflect.construct(Error, [message ?? ctor.defMessage ?? ''], ctor) as T;
  } finally {
    Error.stackTraceLimit = limit;
  }
  initializeError(err, ctor, params, boundary);
  return err;
}

/**
 * Base class of every error: it can be chained, carries structured params, keeps sensitive
 * values apart and produces clean stack traces.
 *
 * Subclasses may declare `defMessage` and `defParams` (or use `@ErrorDef`) and may define a
 * constructor with any signature, as long as the constructor only builds the message and params.
 */
export class BaseError extends Error {
  /** Default message; a message given when creating the error overrides it. */
  static readonly defMessage?: string;
  /** Default params; params given when creating the error override them key by key. */
  static readonly defParams?: ErrorParams;
  /**
   * Group of the error (`developer`, `validation`, `security`, `connection` or one added with
   * `defineErrorGroup`); inherited like `defMessage`, a subclass overrides it.
   */
  static readonly defGroup?: string;

  /**
   * Whether a 5xx of the class is answered as it is (its name, message and params) instead of the
   * hidden answer (`HIDDEN_ERROR_NAMES`: `leyyo.core.InternalError`, or the bare name of a 503 or
   * 504): a maintenance with its reason and end. Set with `@ErrorDef({ isShown: true })`;
   * inherited, a subclass overrides it.
   */
  static readonly isShown?: boolean;

  /**
   * Whether a 5xx of the class is a refusal the service makes on purpose (a circuit that is open):
   * the call that ends with it is logged at `warn` with the error's name and message, without its
   * stack, instead of `handler failed` at `error`; what made the service refuse is logged once
   * where it happened. Set with `@ErrorDef({ isRefusal: true })`; inherited, a subclass overrides it.
   */
  static readonly isRefusal?: boolean;
  /**
   * Whether an error of the class keeps the frames of the place that made it. `false` for an error
   * made in great numbers whose place says nothing (a field that does not fit, a path without a
   * route): its `stack` is its name and message, with the "Caused by" sections, and making it costs
   * about half. Set with `@ErrorDef({ hasFrames: false })`; inherited, a subclass overrides it.
   */
  static readonly hasFrames?: boolean;
  /**
   * Params that only the service reads: the code that catches the error and the log see them in
   * `params`, a caller never does (the public JSON, the public message, a localized text drop them
   * as they drop the params under `$internal`). For what tells the inside of the service: the name
   * of a connection or a driver, a constraint, a table. Set with `@ErrorDef({ internalParams })`;
   * inherited, a subclass adds its own.
   */
  static readonly internalParams?: readonly string[];

  /** Structured data of the error; safe to log. */
  declare params: ErrorParams;
  /** Wrapped errors, nearest first. Non-enumerable. */
  declare $causes: Error[];
  declare private readonly _sensitive: ErrorParams;

  /** Creates the error with an optional message and params. */
  constructor(message?: string, params?: ErrorParams);
  /** Creates the error with params only; the message comes from `defMessage`. */
  constructor(params?: ErrorParams);
  constructor(messageOrParams?: string | ErrorParams, params?: ErrorParams) {
    const [message, ownParams] = paramTool.splitArgs(messageOrParams, params);
    // The stack is captured once, lazily shaped by `initializeError`; the native one of `Error`
    // was captured too and thrown away, the dearest part of a new error (common-1892).
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 0;
    try {
      super(message ?? new.target.defMessage ?? '');
    } finally {
      Error.stackTraceLimit = limit;
    }
    initializeError(this, new.target, ownParams, new.target);
    tellWatcher(this);
  }

  /** Group of the error: `$group` of its params when given, otherwise its class's `defGroup`. */
  get group(): string | undefined {
    const own = this.params['$group'];
    return typeof own === 'string' && own !== '' ? own : (this.constructor as ErrorClass).defGroup;
  }

  /**
   * Values that must not be logged: fields of wrapped errors and values given as `$sensitive`.
   * Never shown by `console.log`, spreading or `JSON.stringify`.
   */
  get sensitive(): ErrorParams {
    return this._sensitive;
  }

  /**
   * Returns `error` as is when it is any BaseError; otherwise wraps it with this class.
   * Useful where a meaningful error from a lower layer must not be overridden.
   */
  static cast<T extends BaseError>(
    this: ErrorClass<T>,
    error: unknown,
    messageOrParams?: string | ErrorParams,
    params?: ErrorParams,
  ): T | BaseError {
    if (kindTool.isBase(error)) {
      return error;
    }
    // eslint-disable-next-line @typescript-eslint/unbound-method -- only a stack boundary, never called
    return wrapError(this, error, BaseError.cast, ...paramTool.splitArgs(messageOrParams, params));
  }

  /**
   * Returns `error` as is when it is already of this class; otherwise wraps it: its own fields
   * move to `sensitive`, its causes to `$causes` and its stack becomes a "Caused by" section.
   * A log line still writes the fields of a wrapped error that is not a leyyo error that say what
   * failed and hold no data (`code`, `errno`, `syscall`, `address`, `port`, `hostname` of a
   * Node.js system error) in its `causes` entry, and a cause raised inside Node (`node:net`)
   * keeps its first `node:` frames in the "Caused by" section (common-1747); they never reach
   * an answer. The params of a wrapped BaseError stay on it (in `$causes`, logged with it): only the plain
   * `BaseError` takes them over. A class of its own has its own status, group and params, so a
   * class without a status answers a hidden 500 whatever it wraps, and the wrapped error's data
   * never reaches an answer; pass what the caller may see explicitly.
   */
  static from<T extends BaseError>(
    this: ErrorClass<T>,
    error: unknown,
    messageOrParams?: string | ErrorParams,
    params?: ErrorParams,
  ): T {
    if (error instanceof this) {
      return error;
    }
    // eslint-disable-next-line @typescript-eslint/unbound-method -- only a stack boundary, never called
    return wrapError(this, error, BaseError.from, ...paramTool.splitArgs(messageOrParams, params));
  }

  /** JSON for logs: includes the stack and the causes. Never send it to clients. */
  toJSON(): SerializedError {
    return {
      name: this.name,
      ...(this.group === undefined ? {} : { group: this.group }),
      message: this.message,
      params: this.params,
      stack: this.stack,
      $causes: this.$causes.map((cause) => ({
        name: kindTool.getName(cause),
        message: cause.message,
      })),
    };
  }

  /**
   * JSON for clients and other services: its name (the FQN of its class when it has one), message
   * and params only. Personal data in the params is masked as a log line masks it (`@Pii` and
   * `@Secret` fields, keys such as `password`, values seen as personal data). The reserved `$`
   * params (`$status`, `$group`, `$code`, ...) are the error's own and never leave the service:
   * the status travels in the transport (the HTTP status, the gRPC code, `HookReply.status`).
   */
  toPublicJSON(): PublicError {
    // A class of its own without an FQN leaves the service under its bare class name.
    if (this.name === this.constructor.name) {
      unnamedReporter?.(this.constructor as ErrorClass);
    }
    // A revived error of an unknown class keeps the name it came with.
    return {
      name: kindTool.getPublicName(this),
      message: publicMessageOf(this),
      params: wireParamsOf(this),
    };
  }
}

kindTool.registerBase(BaseError);

/** Hears the class of every error sent over the wire; set by `contractNames`, which warns. */
let unnamedReporter: ((cls: ErrorClass) => void) | undefined;

/**
 * Sets what hears the class of an error as it leaves the service (`toPublicJSON`), so a class
 * without an FQN is warned about (`leyyo.core.fqn.missing`); `contractNames` sets it.
 * @internal
 */
export function setUnnamedErrorReporter(report: (cls: ErrorClass) => void): void {
  unnamedReporter = report;
}

/** Masks the params of an error as they leave the service; set by the logger, which knows them. */
let publicMasker: ((value: unknown) => unknown) | undefined;

/**
 * Sets how the params of an error are masked as they leave the service (`toPublicJSON`).
 * @internal
 */
export function setPublicParamsMasker(masker: (value: unknown) => unknown): void {
  publicMasker = masker;
}

/**
 * The template of an error's message (`Order {{orderId}} is locked`), when it had placeholders.
 * @internal
 */
function templateOf(error: Error): string | undefined {
  const template = (error as { _template?: unknown })._template;
  return typeof template === 'string' ? template : undefined;
}

/**
 * The wrapped error whose message `error` took over and still has: its template and its params
 * decide what the caller and the log may read of it.
 */
function messageSourceOf(error: BaseError): BaseError | undefined {
  const source = errorStateOf(error)?.messageOf;
  return source !== undefined && kindTool.isBase(source) && source.message === error.message
    ? source
    : undefined;
}

/**
 * The message of an error as it leaves the service (its JSON, a localized text): the template
 * filled with the masked params, so a param marked as personal data never goes out in the message
 * while its own value is masked, and without the placeholders of the params under `$internal`. A
 * message without placeholders as it is.
 * @internal
 */
export function publicMessageOf(error: BaseError): string {
  const source = messageSourceOf(error);
  if (source !== undefined) {
    return publicMessageOf(source);
  }
  const template = templateOf(error);
  if (template === undefined) {
    return error.message;
  }
  const entry = maskedEntryOf(error);
  if (entry.message?.template !== template) {
    entry.message = { template, text: formatPublicText(template, entry.result) };
  }
  return entry.message.text;
}

/**
 * The message of an error as the log writes it: like `publicMessageOf`, but filled from the masked
 * params under `$internal` too, which the log shows and a caller never gets (http-323).
 * @internal
 */
export function logMessageOf(error: BaseError): string {
  const source = messageSourceOf(error);
  if (source !== undefined) {
    return logMessageOf(source);
  }
  const template = templateOf(error);
  if (template === undefined) {
    return publicMessageOf(error);
  }
  const internal = internalParamsOf(error.params);
  const entry = maskedEntryOf(error);
  return internal === undefined && entry.internal === undefined
    ? publicMessageOf(error)
    : formatOwnText(template, {
        ...entry.result,
        ...entry.internal,
        $internal: internal === undefined ? {} : maskParams(internal),
      });
}

/**
 * The params of an error as they leave: masked, the reserved `$` params as they are.
 * @internal
 */
export function publicParamsOf(error: BaseError): ErrorParams {
  return { ...maskedEntryOf(error).result };
}

/**
 * The masked params of an error, made again when a value or the masker changed. One answer reads
 * them several times (the message, the JSON, each localized text), and masking is the costly part
 * of an error answer (common-1892): it runs once while the params keep their own values and the
 * masker stays the same.
 */
function maskedEntryOf(error: BaseError): MaskedEntry {
  const { params } = error;
  const state = errorStateOf(error);
  const kept = state?.masked;
  if (
    kept?.params === params &&
    kept.masker === publicMasker &&
    isSameShallow(kept.values, params)
  ) {
    return kept;
  }
  const [result, internal] = splitInternal(
    maskParams(params),
    (error.constructor as ErrorClass).internalParams,
  );
  const entry: MaskedEntry = {
    masker: publicMasker,
    params,
    values: { ...params },
    result: Object.freeze(result),
    internal,
  };
  if (state !== undefined) {
    state.masked = entry;
  }
  return entry;
}

/** Whether `params` still hold exactly the own fields `values` were copied from. */
function isSameShallow(values: ErrorParams, params: ErrorParams): boolean {
  // `for in` walks the keys without making a list of them; an inherited one is no field.
  let count = 0;
  for (const key in params) {
    if (Object.hasOwn(params, key)) {
      if (!Object.hasOwn(values, key) || values[key] !== params[key]) {
        return false;
      }
      count++;
    }
  }
  for (const key in values) {
    if (Object.hasOwn(values, key)) {
      count--;
    }
  }
  return count === 0;
}

/** Whether an object has a reserved field of its own (`$status`, `$variant`). */
function hasReserved(params: ErrorParams): boolean {
  for (const key in params) {
    if (key.startsWith('$') && Object.hasOwn(params, key)) {
      return true;
    }
  }
  return false;
}

/**
 * Takes the class's `internalParams` out of the masked params: they go under `$internal` of the
 * result too, so a text for a caller drops their placeholders as it drops those of `$internal`.
 */
function splitInternal(
  masked: ErrorParams,
  keys: readonly string[] | undefined,
): [result: ErrorParams, internal: ErrorParams | undefined] {
  if (!keys?.some((key) => Object.hasOwn(masked, key))) {
    return [masked, undefined];
  }
  const internal: ErrorParams = {};
  const result: ErrorParams = {};
  for (const key of Object.keys(masked)) {
    setOwn(keys.includes(key) ? internal : result, key, masked[key]);
  }
  const given = internalParamsOf(masked);
  setOwn(result, '$internal', given === undefined ? internal : { ...given, ...internal });
  return [result, internal];
}

/** The params of an error masked, the reserved `$` params as they are. */
function maskParams(params: ErrorParams): ErrorParams {
  const keys = Object.keys(params);
  if (publicMasker === undefined || keys.every((key) => key.startsWith('$'))) {
    return { ...params };
  }
  // Masked as they are, never spread first: params given as a DTO keep the masks of its class.
  const masked = publicMasker(params);
  // In loops, without the entry arrays of `entries`, `filter` and `fromEntries` (common-1892).
  const result: ErrorParams = {};
  if (typeof masked === 'object' && masked !== null) {
    if (!hasReserved(params) && !hasReserved(masked as ErrorParams)) {
      return { ...masked };
    }
    const values = masked as Record<string, unknown>;
    for (const key of Object.keys(values)) {
      if (!key.startsWith('$')) {
        setOwn(result, key, values[key]);
      }
    }
  }
  for (const key of keys) {
    if (key.startsWith('$')) {
      setOwn(result, key, params[key]);
    }
  }
  return result;
}

/**
 * The params of an error on the wire (`toPublicJSON`): masked, without the reserved `$` params,
 * which belong to the error and stay on the server (history-40, entity-598).
 */
function wireParamsOf(error: BaseError): ErrorParams {
  const masked = maskedEntryOf(error).result;
  if (!hasReserved(masked)) {
    return { ...masked };
  }
  const wire: ErrorParams = {};
  for (const key of Object.keys(masked)) {
    if (!key.startsWith('$')) {
      setOwn(wire, key, masked[key]);
    }
  }
  return wire;
}

/** Own properties of a wrapped error that are not copied into sensitive. */

const EXCLUDED_KEYS = new Set<PropertyKey>([
  'message',
  'stack',
  'cause',
  'name',
  '$causes',
  '_sensitive',
  '_template',
  ERROR_STATE,
]);

/** Wraps `error` with `ctor`; see `BaseError.from`. */
function wrapError<T extends BaseError>(
  ctor: ErrorClass<T>,
  error: unknown,
  boundary: StackBoundary,
  message?: string,
  params?: ErrorParams,
): T {
  // Explicit params are the outer layer, the wrapped error's fields the inner one:
  // explicit → class defParams → wrapped error.
  const explicitParams = paramTool.flatten(params ?? {});

  // Non-Error values, e.g. `throw 'boom'`. Their content is unknown, so they are sensitive.
  if (!(error instanceof Error)) {
    const plain = createError(
      ctor,
      message ?? ctor.defMessage ?? String(error),
      paramTool.withFields(explicitParams, {
        $sensitive: paramTool.mergeSensitive(explicitParams, { originalValue: error }),
      }),
      boundary,
    );
    tellWatcher(plain);
    return plain;
  }

  // A native AggregateError becomes a MultipleError first, so that its errors show up as items.
  const multipleErrorClass = kindTool.multipleErrorClass;
  if (
    error instanceof AggregateError &&
    multipleErrorClass !== undefined &&
    !kindTool.isMultipleClass(ctor)
  ) {
    return wrapError(
      ctor,
      wrapError(multipleErrorClass, error, boundary),
      boundary,
      message,
      params,
    );
  }

  // Own fields of the wrapped error may hold connection info, queries, headers or tokens;
  // nobody chose them to be logged, so they are sensitive.
  const fields: ErrorParams = {};
  for (const key of Reflect.ownKeys(error)) {
    if (EXCLUDED_KEYS.has(key)) {
      continue;
    }
    // These hold errors, not data.
    if (key === 'errors' && error instanceof AggregateError) {
      continue;
    }
    if (key === 'items' && kindTool.isMultiple(error)) {
      continue;
    }
    // A BaseError's params are taken from the inner error below.
    if (key === 'params' && kindTool.isBase(error)) {
      continue;
    }
    setOwn(fields, key, (error as unknown as ErrorParams)[key]);
  }

  const causes = collectCauses(error);
  // The nearest BaseError in the chain contributes its params and sensitive values as the
  // innermost layer; for the plain BaseError (`cast`) also its $status, so the status survives
  // a library wrapping it in a plain Error (`paramsOfInner`).
  const innerError = causes.find((cause): cause is BaseError => kindTool.isBase(cause));
  const innerParams = innerError === undefined ? {} : paramsOfInner(ctor, innerError.params);

  // The wrapped error's message stays visible in the stack; pass it explicitly to reuse it.
  const err = createError(
    ctor,
    message ?? ctor.defMessage ?? error.message,
    paramTool.withFields(explicitParams, {
      params: innerParams,
      $sensitive: paramTool.mergeSensitive(explicitParams, {
        ...paramTool.flatten(fields),
        params: innerError?.sensitive ?? {},
      }),
    }),
    boundary,
  );
  if (error instanceof AggregateError && kindTool.isMultiple(err)) {
    assignItems(err, error.errors, boundary, explicitParams);
  }
  err.$causes = limitCauses(causes);
  const state = errorStateOf(err);
  if (state !== undefined && message === undefined && ctor.defMessage === undefined) {
    state.messageOf = error;
  }
  stackTool.defineLazy(err, boundary, error);
  if (innerError !== undefined) {
    takeOrigin(err, innerError);
  }
  tellWatcher(err);
  return err;
}

/**
 * The params a wrapped BaseError gives the error around it. The plain `BaseError` (`cast` of a
 * library's error) keeps them all, so the status of an error a library wrapped survives. A class
 * of its own takes none: its status and group are its own (`err.1.2`), and the data of the wrapped
 * error (an HTTP call's `method`, `url`, `status`) stays on that error in `$causes`, written to the
 * log with it and never sent in an answer. What the caller may see is passed explicitly:
 * `PaymentDeclinedError.from(e, { reason })`.
 */
function paramsOfInner(ctor: ErrorClass, inner: ErrorParams): ErrorParams {
  return ctor === BaseError ? inner : {};
}

/**
 * Sets the items of a MultipleError and derives its `$status` from them. Items that are not
 * BaseErrors are wrapped. Precedence: explicit params → class defParams → derived.
 */
export function assignItems(
  err: BaseError & { readonly items: BaseError[] },
  items: readonly unknown[],
  boundary: StackBoundary,
  explicitParams?: ErrorParams,
): void {
  const errors = items.map((item) =>
    kindTool.isBase(item) ? item : wrapError(kindTool.baseErrorClass, item, boundary),
  );
  defineHidden(err, 'items', errors);
  const defParams = (err.constructor as ErrorClass).defParams;
  const isStatusGiven =
    Object.hasOwn(explicitParams ?? {}, '$status') || Object.hasOwn(defParams ?? {}, '$status');
  const status = deriveStatus(errors);
  if (!isStatusGiven && status !== undefined) {
    err.params['$status'] = status;
  }
}

/** The common status of the errors; otherwise 500 if any is 5xx, else 400. No status counts as 500. */
function deriveStatus(errors: readonly BaseError[]): number | undefined {
  if (errors.length === 0) {
    return undefined;
  }
  const statuses = errors.map((error) => {
    const status = error.params['$status'];
    return typeof status === 'number' ? status : 500;
  });
  if (statuses.every((status) => status === statuses[0])) {
    return statuses[0];
  }
  return statuses.some((status) => status >= 500) ? 500 : 400;
}

function limitCauses(causes: Error[]): Error[] {
  if (causes.length <= MAX_CAUSE_DEPTH) {
    return causes;
  }
  // Keep the nearest ones and the root cause, drop the ones in between.
  return [...causes.slice(0, MAX_CAUSE_DEPTH - 1), ...causes.slice(-1)];
}

/** Walks the native `cause` chain, nearest first. A BaseError already holds the rest of its chain. */
function collectCauses(error: Error): Error[] {
  const causes: Error[] = [];
  const seenErrors = new Set<unknown>();
  let currentError: unknown = error;
  while (
    currentError instanceof Error &&
    !seenErrors.has(currentError) &&
    causes.length < MAX_CAUSE_SCAN
  ) {
    if (kindTool.isBase(currentError)) {
      causes.push(currentError, ...currentError.$causes);
      break;
    }
    seenErrors.add(currentError);
    causes.push(currentError);
    currentError = currentError.cause;
  }
  return causes;
}

/** The keys of leyyo's own developer errors and warnings, the ones the site has a page for. */
const LEYYO_KEY = 'leyyo.';
/** Where the site keeps the page of a key: `https://leyyo.dev/e-<key>/`. */
const KEY_PAGES = 'https://leyyo.dev/e-';

/**
 * Error caused by a mistake in the code, its setup or its configuration (wrong usage, a missing
 * option, a conflicting registration, a cycle), not by the user or a runtime failure. Retrying never
 * helps; the code or the configuration has to be fixed. It has no `$status`, so handlers answer 500.
 *
 * It guides the developer in four parts: the message says what happened, with the application's
 * own names; `where` is the line of the application's code; the `hint` param says why, the rule in
 * one sentence; the `fix` param says how to fix it, a snippet to copy or the choices. The text log
 * of a developer machine prints them as a block; the JSON log keeps them as fields. A leyyo key
 * has a page of its own on the site (`address`), printed under them.
 */
export class DeveloperError extends BaseError {
  static override readonly defGroup: string = 'developer';

  /**
   * Creates a developer error whose message is its code: `new DeveloperError('sales.order.reserved-key', { key })`.
   * @param code Stable code of the case, e.g. `leyyo.core.decorator.repeated`; stored as `$code`.
   * @param params Structured data of the case.
   */
  constructor(code: string, params?: ErrorParams);

  /**
   * Creates a developer error with its own message.
   * @param code Stable code of the case, e.g. `leyyo.core.decorator.repeated`; stored as `$code`.
   * @param message Developer-facing explanation.
   * @param params Structured data of the case.
   */
  constructor(code: string, message: string, params?: ErrorParams);

  constructor(code: string, messageOrParams: string | ErrorParams = {}, params: ErrorParams = {}) {
    const hasMessage = typeof messageOrParams === 'string';
    super(hasMessage ? messageOrParams : code, {
      ...(hasMessage ? params : messageOrParams),
      $code: code,
    });
    const given = this.params['where'];
    this.where = typeof given === 'string' ? given : developerWhere.find(this.stack);
  }

  /**
   * The line of the application's code the mistake is in: the `where` param when the thrower knows
   * it (two ends as `a.ts:3 -> b.ts:9`), else the first frame of the stack outside leyyo.
   */
  readonly where: string | undefined;

  /**
   * The key of the mistake (`leyyo.core.decorator.repeated`), kept in `$code`: the only code an
   * error has; other errors are told apart by their class. A wrapped error without a `$code`
   * (`DeveloperError.from(e)`) answers its name.
   */
  get code(): string {
    const code = this.params['$code'];
    return typeof code === 'string' && code !== '' ? code : this.name;
  }

  /**
   * The page of the key on the leyyo site, `https://leyyo.dev/e-<key>/` (common-229): what
   * happened, why, how to fix it and the tests that show it; a person opens it, an agent reads its
   * `.md` twin. `undefined` for a key outside leyyo (an application's own
   * `sales.order.reserved-key`), which has no page there. Kept out of the message and the params,
   * so neither changes; the logs print it (`address` of the JSON line, `docs:` of the text block).
   */
  get address(): string | undefined {
    return DeveloperError.addressOf(this.code);
  }

  /** JSON for logs, with the key as `code`. */
  override toJSON(): SerializedError {
    return { ...super.toJSON(), code: this.code };
  }

  /**
   * The page of a developer error or warning key on the leyyo site:
   * `DeveloperError.addressOf('leyyo.core.asl.no-context')` is
   * `https://leyyo.dev/e-leyyo.core.asl.no-context/`; `undefined` for a key that does not start
   * with `leyyo.`.
   */
  static addressOf(key: string): string | undefined {
    return key.startsWith(LEYYO_KEY) ? `${KEY_PAGES}${key}/` : undefined;
  }
}

/**
 * The same kind of mistake as a `DeveloperError`, found after the setup was over: code loaded
 * while the application runs (a lazy import, a unit) broke a rule that the setup checks. Only the
 * work that loaded it fails, never the running application. Its code is the one the mistake has
 * during the setup, so logs find both. Created by `setupError`, never directly.
 */
export class LateSetupError extends DeveloperError {}

/**
 * A value that does not fit what is expected (wrong type, out of range, unknown option...) inside
 * the code: a value the application itself holds or builds, not the input of a caller. It is
 * internal on purpose: it has no status, so a handler answers it as the hidden 500
 * `leyyo.core.InternalError` (the caller cannot fix what the code got wrong). Input of a caller is refused
 * with a `ValidationError` (422) or an `UnprocessableContentError` instead. Its FQN,
 * `leyyo.core.InvalidValueError`, is given in `error-def.ts`, since this file cannot use `@ErrorDef`.
 */
export class InvalidValueError extends BaseError {
  static override readonly defGroup: string = 'validation';
  static override readonly defMessage: string = 'Invalid value';
}

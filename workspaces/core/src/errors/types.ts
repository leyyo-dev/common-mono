/** Structured data of an error. Keys starting with `$` are reserved system fields (`$status`, `$group`, a developer error's `$code`, ...). */
export type ErrorParams = Record<PropertyKey, unknown>;

/** JSON representation of an error for logs, returned by `toJSON`. Contains the stack; never send it to clients. */
export interface SerializedError {
  /** Name of the error, the class name by default. */
  name: string;
  /** The key of a developer error; other errors have none, they are told apart by their name. */
  code?: string;
  /** Group of the error (`developer`, `validation`...), when it has one. */
  group?: string;
  /** Message of the error. */
  message: string;
  /** Structured data of the error; safe to log. */
  params: ErrorParams;
  /** Stack trace including the `Caused by` sections. */
  stack?: string | undefined;
  /** Wrapped errors, nearest first (name and message only). */
  $causes: { name: string; message: string }[];
}

/** JSON representation of a MultipleError for logs. */
export interface SerializedMultipleError extends SerializedError {
  /** JSON representations of the collected errors. */
  items: SerializedError[];
}

/**
 * One error as it leaves the service: no stack, no causes, no sensitive values. The receiving side
 * revives it as its class (`reviveError`).
 */
export interface ErrorItem {
  /** The error's FQN, or its class name without one; tells errors apart. */
  name: string;
  /** Message of the error; in an answer, in the caller's language. */
  message: string;
  /** Structured data of the error; nothing sensitive, no PII. */
  params: ErrorParams;
}

/**
 * JSON representation of an error that is safe to send to clients and other services, returned
 * by `toPublicJSON`; what a broker reply, gRPC and GraphQL carry.
 */
export interface PublicError extends ErrorItem {
  /**
   * The errors of a MultipleError, one level: an item has no items of its own (a nested
   * MultipleError gives its items in its place).
   */
  items?: ErrorItem[];
}

/** The body of an error answer: the error, when it happened and where it went. */
export interface ErrorResponse extends PublicError {
  /**
   * The status of the answer (400-599), as the HTTP status gives it; in the body too, so a
   * transport without a status of its own (a WebSocket frame, a server-sent `error` event) carries
   * it, and a caller that does not know the error's class keeps a client status (`reviveError`).
   * The error's own `$status` param never travels. Missing in an answer of an older core.
   */
  status?: number;
  /** When the answer was made, UTC epoch milliseconds. */
  time: number;
  /** The correlation id of the call. */
  correlation?: string;
  /**
   * The services the error went through: the first threw it, the last answered. An error caught
   * and thrown as another one starts a new list (`ERRORS_SERVICES_MAX` shortens it).
   */
  services?: string[];
  /**
   * Only in `development` (`deployment.environment`), on an answer that hides its error (a 5xx
   * shown as `leyyo.core.InternalError` and the like): the hidden error and what caused it, from
   * the error itself down its causes, each with the errors it collected (a ValidationError's
   * fields). Never in another environment: the messages may carry another service's contract or
   * a value of the call (CWE-209; nvl-1020, decided by the user 2026-12-26).
   * @see MITRE CWE-209
   */
  chain?: ErrorChainLink[];
}

/** One error of `ErrorResponse.chain`: its name, its message, and what it collected. */
export interface ErrorChainLink {
  name: string;
  message: string;
  items?: { name: string; message: string }[];
}

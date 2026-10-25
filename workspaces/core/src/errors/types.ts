/** Structured data of an error. Keys starting with `$` are reserved system fields (`$code`, `$status`, ...). */
export type ErrorParams = Record<PropertyKey, unknown>;

/** JSON representation of an error for logs, returned by `toJSON`. Contains the stack; never send it to clients. */
export interface SerializedError {
  /** Name of the error, the class name by default. */
  name: string;
  /** Stable, machine-readable code; also the i18n key. */
  code: string;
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
 * JSON representation of an error that is safe to send to clients and other services, returned
 * by `toPublicJSON`: no stack, no causes, no sensitive values.
 */
export interface PublicError {
  /** Name of the error; the receiving side uses it to revive the same error class. */
  name: string;
  /** Message of the error. */
  message: string;
  /** Structured data of the error; `$code` is the i18n key. */
  params: ErrorParams;
  /** Collected errors of a MultipleError. */
  items?: PublicError[];
}

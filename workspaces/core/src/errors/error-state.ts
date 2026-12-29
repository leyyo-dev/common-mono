import type { ErrorParams } from './types.ts';
import type { TraceIds } from '../asl/tracing.ts';
import type { CallOrigin } from '../handler/scope.ts';

/** The object a stack was captured on, with the name and message of that moment. */
export interface StackHolder {
  name: string;
  message: string;
  stack?: string;
}

/** What the public params and the public message of an error were made of, and the result. */
export interface MaskedEntry {
  readonly masker: ((value: unknown) => unknown) | undefined;
  readonly params: ErrorParams;
  /** The own fields `params` had then. */
  readonly values: ErrorParams;
  readonly result: ErrorParams;
  /** The masked params of the class's `internalParams`, taken out of `result` (only the log has them). */
  readonly internal: ErrorParams | undefined;
  message?: { readonly template: string; readonly text: string };
}

/** What the core keeps of one error beside its public fields. */
export interface ErrorState {
  readonly holder: StackHolder;
  cause: Error | undefined;
  /** The stack once built or set. */
  stack: string | undefined;
  /** The masked params, once an answer or a log line asked for them. */
  masked: MaskedEntry | undefined;
  /** The wrapped error whose message this error took over, having none of its own. */
  messageOf: Error | undefined;
  /** Whether it came from another service, which sent no `$internal` (`reviveError`). */
  isRevived: boolean;
  /** The ids of the call it was created in, shared by the errors of the call (`errorOrigin`). */
  call: CallOrigin | undefined;
  /** The span that was active when it was created. */
  trace: TraceIds | undefined;
}

/**
 * The hidden property an error keeps its state in. Never a `WeakMap` by error: a map that lives as
 * long as the process sits in the old generation, and V8 keeps the values of its young entries
 * alive through a young collection. Every refused call then outlived one or two of them with its
 * stack, params and context, until a major collection (common-1892).
 */
export const ERROR_STATE: unique symbol = Symbol('leyyo.core.error.state');

/** The own state of `error`; `undefined` for an object that only inherits one. */
export function errorStateOf(error: object): ErrorState | undefined {
  return Object.hasOwn(error, ERROR_STATE)
    ? (error as { [ERROR_STATE]?: ErrorState })[ERROR_STATE]
    : undefined;
}

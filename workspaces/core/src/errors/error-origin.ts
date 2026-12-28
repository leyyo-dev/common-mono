import { errorStateOf } from './error-state.ts';
import { callScope } from '../handler/scope.ts';
import type { TraceIds } from '../asl/tracing.ts';
import type { LogContext } from '../log/record.ts';

/**
 * The call an error was created in. A log line and a report read the context of the moment they
 * are written; an error kept, awaited or reported somewhere else still tells its own call here.
 */
export interface ErrorOrigin {
  /**
   * The ids of the call `error` was created in: the kind and id of its context, its correlation
   * id once anything asked for it, and the active span. Never a value of the call (tenant, user).
   * `from` keeps the origin of the leyyo error it wraps. `undefined` for an error created outside
   * a call, one received from another service and one that is not a leyyo error.
   */
  find(error: unknown): LogContext | undefined;
}

/** Reads the ids of the active span; set by the tracing while a tracer is plugged in. */
let readTrace: (() => TraceIds | undefined) | undefined;

/**
 * Sets what reads the ids of the active span for new errors; `undefined` removes it.
 * @internal
 */
export function setOriginTrace(read: (() => TraceIds | undefined) | undefined): void {
  readTrace = read;
}

/**
 * Keeps the active call on a new error. Two assignments: the ids stand in one object per call
 * (`CallScope.origin`), so an error copies nothing and never holds the values of its call.
 * @internal
 */
export function keepOrigin(error: Error): void {
  const state = errorStateOf(error);
  if (state === undefined) {
    return;
  }
  state.call = callScope()?.origin;
  if (readTrace !== undefined && state.call !== undefined) {
    // A tracer that throws never replaces the error being made.
    try {
      state.trace = readTrace();
    } catch {
      state.trace = undefined;
    }
  }
}

/**
 * Gives `error` the origin of the error it wraps, when that one has its own.
 * @internal
 */
export function takeOrigin(error: Error, wrapped: Error): void {
  const state = errorStateOf(error);
  const inner = errorStateOf(wrapped);
  if (state !== undefined && inner?.call !== undefined) {
    state.call = inner.call;
    state.trace = inner.trace;
  }
}

/**
 * Forgets the origin of an error revived from another service: it was created there.
 * @internal
 */
export function dropOrigin(error: Error): void {
  const state = errorStateOf(error);
  if (state !== undefined) {
    state.call = undefined;
    state.trace = undefined;
  }
}

class ErrorOriginImpl implements ErrorOrigin {
  find(error: unknown): LogContext | undefined {
    const state = typeof error === 'object' && error !== null ? errorStateOf(error) : undefined;
    if (state?.call === undefined) {
      return undefined;
    }
    const { kind, contextId, contextPath, correlationId } = state.call;
    return {
      kind,
      contextId,
      ...(contextPath === undefined ? {} : { contextPath }),
      ...(correlationId === undefined ? {} : { correlationId }),
      ...(state.trace === undefined
        ? {}
        : { traceId: state.trace.traceId, spanId: state.trace.spanId }),
    };
  }
}

/** The calls the errors were created in. */
export const errorOrigin: ErrorOrigin = new ErrorOriginImpl();

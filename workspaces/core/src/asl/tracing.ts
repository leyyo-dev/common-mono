import { DeveloperError, type BaseError } from '../errors/base.error.ts';
import { token } from '../di/token.ts';
import { callScope } from '../handler/scope.ts';
import type { HeaderBag } from './correlation.ts';
import { aslAttributeFields } from './rules.ts';

/** A value of a span attribute. */
export type TraceAttribute = string | number | boolean | readonly string[];

/** The ids of the active span, for the log lines written in it. */
export interface TraceIds {
  readonly traceId: string;
  readonly spanId: string;
}

/** A span a tracer started for a call. */
export interface TraceSpan {
  /** Runs `fn` with the span active, so the spans started below it are its children. */
  within<R>(fn: () => R): R;
  /**
   * Ends the span with the call's attributes and, for a failed call, its error.
   * Called once; later calls do nothing.
   */
  end(attributes: Readonly<Record<string, TraceAttribute>>, error?: BaseError): void;
}

/**
 * The tracer plugged into the core by a tracing package (`@leyyo/app-otel`); the core calls it,
 * services never do.
 */
export interface CallTracer {
  /**
   * Starts the span of a call of `kind` (`http`, `event`...) named after its handler or operation;
   * `parent` is what `extract` answered in the call's context, else the active span is the parent.
   */
  start(name: string, kind: string, parent: unknown): TraceSpan;
  /** Writes the trace context of the active span into outgoing headers (`traceparent`). */
  inject(headers: Record<string, string>): void;
  /** Reads the trace context of incoming headers; `undefined` when they carry none. */
  extract(headers: HeaderBag): unknown;
  /** The ids of the active span, if any. */
  activeIds(): TraceIds | undefined;
}

/**
 * Traces of calls: a span per handler call and per GraphQL operation, with the call fields that
 * name an OpenTelemetry `attribute`, and the trace context carried in the headers that
 * `propagation` reads and writes. Nothing happens until a tracer is plugged in.
 */
export interface Tracing {
  /** Whether a tracer is plugged in. */
  readonly isOn: boolean;
  /**
   * Plugs in the tracer; a tracing package does it once.
   * @throws {DeveloperError} `leyyo.core.tracing.taken` when another tracer is plugged in.
   */
  use(tracer: CallTracer): void;
  /**
   * Starts the span of the running call, named after its handler or operation; `undefined`
   * without a tracer or outside a context.
   */
  start(name: string): TraceSpan | undefined;
  /**
   * Ends a span with the call fields of the context (those with an `attribute`, never personal
   * data), the context kind and the correlation id.
   */
  end(span: TraceSpan | undefined, error?: BaseError): void;
  /**
   * Keeps the trace context of incoming headers in the running context, as the parent of the
   * call's span. `propagation.fromHeaders` calls it.
   */
  extract(headers: HeaderBag): void;
  /** Writes the trace context into outgoing headers. `propagation.toHeaders` calls it. */
  inject(headers: Record<string, string>): void;
  /** The ids of the active span, for the log lines. */
  activeIds(): TraceIds | undefined;
  /** Only for tests: unplugs the tracer. */
  $testReset(): void;
}

/** The remote parent of the running call, read from its headers. */
const PARENT = token<unknown>('leyyo.core.TraceParent');

class TracingImpl implements Tracing {
  private _tracer: CallTracer | undefined;

  get isOn(): boolean {
    return this._tracer !== undefined;
  }

  use(tracer: CallTracer): void {
    if (this._tracer !== undefined && this._tracer !== tracer) {
      throw new DeveloperError(
        'leyyo.core.tracing.taken',
        'A tracer is plugged in already; only one tracing package may run',
      );
    }
    this._tracer = tracer;
  }

  start(name: string): TraceSpan | undefined {
    const scope = callScope();
    if (this._tracer === undefined || scope?.isActive !== true) {
      return undefined;
    }
    const parent = scope.find(PARENT);
    if (parent !== undefined) {
      // The remote parent is the parent of the first span only; the spans of the call below it
      // (the resolvers of a GraphQL operation) are children of the active span.
      scope.set(PARENT, undefined);
    }
    return this._tracer.start(name, scope.kind ?? 'call', parent);
  }

  end(span: TraceSpan | undefined, error?: BaseError): void {
    if (span === undefined) {
      return;
    }
    const scope = callScope();
    const attributes: Record<string, TraceAttribute> = {};
    if (scope?.isActive === true) {
      for (const field of aslAttributeFields()) {
        const value = scope.find(field.token);
        const attribute = this._attributeOf(value);
        if (attribute !== undefined && field.rule.attribute !== undefined) {
          attributes[field.rule.attribute] = attribute;
        }
      }
      if (scope.kind !== undefined) {
        attributes['leyyo.call.kind'] = scope.kind;
      }
      if (scope.correlationId !== undefined) {
        attributes['leyyo.correlation_id'] = scope.correlationId;
      }
    }
    span.end(attributes, error);
  }

  extract(headers: HeaderBag): void {
    const scope = callScope();
    if (this._tracer === undefined || scope?.isActive !== true) {
      return;
    }
    const parent = this._tracer.extract(headers);
    if (parent !== undefined) {
      scope.set(PARENT, parent);
    }
  }

  inject(headers: Record<string, string>): void {
    this._tracer?.inject(headers);
  }

  activeIds(): TraceIds | undefined {
    return this._tracer?.activeIds();
  }

  $testReset(): void {
    this._tracer = undefined;
  }

  /** A context value as an attribute: scalars and lists of text; anything else is left out. */
  private _attributeOf(value: unknown): TraceAttribute | undefined {
    if (typeof value === 'string' || typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (Array.isArray(value) && value.every((i) => typeof i === 'string')) {
      return value;
    }
    return undefined;
  }
}

/** Traces of calls; `@leyyo/app-otel` plugs in its tracer: `tracing.use(tracer)`. */
export const tracing: Tracing = new TracingImpl();

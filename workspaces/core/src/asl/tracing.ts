import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { token } from '../di/token.ts';
import { setOriginTrace } from '../errors/error-origin.ts';
import { callScope } from '../handler/scope.ts';
import { backgroundWork } from '../lifecycle/background-work.ts';
import type { HeaderBag } from './correlation.ts';
import { callAttributes, type CallAttributeValue } from './call-attributes.ts';

/** A value of a span attribute. */
export type TraceAttribute = CallAttributeValue;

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
  /**
   * The ids of the trace context that incoming headers carry, read with the tracer's own
   * propagators (so whatever format `extract` reads, this names); `undefined` when they carry
   * none. Optional: a tracer that cannot name the ids of a remote context leaves it out.
   */
  idsOf?(headers: HeaderBag): TraceIds | undefined;
}

/**
 * Traces of calls: a span per handler call and per GraphQL operation, with the call fields that
 * name an OpenTelemetry `attribute`, and the trace context carried in the headers that
 * `propagation` reads and writes. Nothing happens until a tracer is plugged in.
 * @see OpenTelemetry Specification
 * @see W3C Trace Context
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
   * Runs `fn` in a span of its own (`start`), active while it runs, and ends the span when `fn`
   * returns or its promise settles, with its error when it fails; without a tracer or outside a
   * context it only runs `fn`. A relayed call of an isolated worker runs so on both threads, so
   * what it sends carries the caller's trace (`traceparent`).
   */
  run<R>(name: string, fn: () => R): R;
  /**
   * Ends a span with the call attributes of the context (`callAttributes`, the names the log lines
   * use), `ctx.kind` and `ctx.correlationId`.
   */
  end(span: TraceSpan | undefined, error?: BaseError): void;
  /**
   * Keeps the trace context of incoming headers in the running context, as the parent of the
   * call's span. `propagation.fromHeaders` calls it. A tracer that throws (a malformed
   * `traceparent`) is logged once and the call starts a trace of its own.
   */
  extract(headers: HeaderBag): void;
  /**
   * Writes the trace context into outgoing headers. `propagation.toHeaders` calls it; a tracer that
   * throws is logged once and the call goes on without them.
   */
  inject(headers: Record<string, string>): void;
  /** The ids of the active span, for the log lines. */
  activeIds(): TraceIds | undefined;
  /**
   * The ids of the trace context that incoming headers carry, as the tracer reads them
   * (`CallTracer.idsOf`). It needs no context, so a transport can ask before a call has one (a
   * function platform that correlates a call by its trace id). `undefined` without a tracer, with
   * a tracer that cannot name them, and when the headers carry no trace; a tracer that throws (a
   * malformed `traceparent`) is logged once and answers `undefined`.
   */
  idsOf(headers: HeaderBag): TraceIds | undefined;
  /** Only for tests: unplugs the tracer. */
  $testReset(): void;
}

/** The remote parent of the running call, read from its headers. */
const PARENT = token<unknown>('leyyo.core.TraceParent', { snapshot: 'omit' });

class TracingImpl implements Tracing {
  private _tracer: CallTracer | undefined;
  /** The messages already warned about, so a broken tracer is told once, not with every call. */
  private readonly _warned = new Set<string>();

  get isOn(): boolean {
    return this._tracer !== undefined;
  }

  use(tracer: CallTracer): void {
    if (this._tracer !== undefined && this._tracer !== tracer) {
      throw new DeveloperError(
        'leyyo.core.tracing.taken',
        'A tracer is plugged in already; only one tracing package may run',
        {
          hint: 'Every call gets one span from one tracer; two tracing packages would split or double the traces.',
          fix: 'Import one tracing package (e.g. @leyyo/app-otel) in the application, and remove the other one (or its tracing.use(...) call).',
        },
      );
    }
    this._tracer = tracer;
    setOriginTrace(() => tracer.activeIds());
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
    // A tracer that throws never fails the call: it runs without a span.
    try {
      return this._tracer.start(name, scope.kind ?? 'call', parent);
    } catch (e) {
      this._warn('a span could not be started; the call runs without it', e);
      return undefined;
    }
  }

  run<R>(name: string, fn: () => R): R {
    const span = this.start(name);
    if (span === undefined) {
      return fn();
    }
    let result: R;
    try {
      result = span.within(fn);
    } catch (e) {
      this.end(span, BaseError.cast(e));
      throw e;
    }
    if (!(result instanceof Promise)) {
      this.end(span);
      return result;
    }
    return result.then(
      (value: unknown) => {
        this.end(span);
        return value;
      },
      (e: unknown) => {
        this.end(span, BaseError.cast(e));
        throw e;
      },
    ) as R;
  }

  end(span: TraceSpan | undefined, error?: BaseError): void {
    if (span === undefined) {
      return;
    }
    const scope = callScope();
    // The names the log lines use too: the call attributes and `ctx.kind`, `ctx.correlationId`.
    const attributes: Record<string, TraceAttribute> = { ...callAttributes.read() };
    if (scope?.isActive === true) {
      if (scope.kind !== undefined) {
        attributes['ctx.kind'] = scope.kind;
      }
      if (scope.correlationId !== undefined) {
        attributes['ctx.correlationId'] = scope.correlationId;
      }
    }
    // Called where a call ends, also on its error path: a tracer that throws never replaces the
    // outcome of the call.
    try {
      span.end(attributes, error);
    } catch (e) {
      this._warn('a span could not be ended', e);
    }
  }

  extract(headers: HeaderBag): void {
    const scope = callScope();
    if (this._tracer === undefined || scope?.isActive !== true) {
      return;
    }
    // A malformed traceparent of a caller, or a tracer that throws, never fails the call: the call
    // starts a trace of its own.
    try {
      const parent = this._tracer.extract(headers);
      if (parent !== undefined) {
        scope.set(PARENT, parent);
      }
    } catch (e) {
      this._warn('the trace of a call could not be read', e);
    }
  }

  inject(headers: Record<string, string>): void {
    // An outgoing call goes on without its trace headers rather than failing.
    try {
      this._tracer?.inject(headers);
    } catch (e) {
      this._warn('the trace headers of a call could not be written', e);
    }
  }

  activeIds(): TraceIds | undefined {
    return this._tracer?.activeIds();
  }

  idsOf(headers: HeaderBag): TraceIds | undefined {
    // What a caller sent never fails the call that asks for its ids.
    try {
      return this._tracer?.idsOf?.(headers);
    } catch (e) {
      this._warn('the trace ids of a call could not be read', e);
      return undefined;
    }
  }

  $testReset(): void {
    this._tracer = undefined;
    setOriginTrace(undefined);
    this._warned.clear();
  }

  /**
   * Warns once per message about a tracer that threw; the logger is loaded then, as it imports
   * this module itself.
   */
  private _warn(message: string, e: unknown): void {
    if (this._warned.has(message)) {
      return;
    }
    this._warned.add(message);
    backgroundWork.defer(
      import('../log/logger.ts').then(({ logger }) => {
        logger.named('leyyo.core.Tracing').warn(message, e);
      }),
    );
  }
}

/** Traces of calls; `@leyyo/app-otel` plugs in its tracer: `tracing.use(tracer)`. */
export const tracing: Tracing = new TracingImpl();

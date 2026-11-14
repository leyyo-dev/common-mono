import { asl } from './asl.ts';
import type { HeaderBag } from './correlation.ts';
import { aslPropagatedFields } from './rules.ts';
import { tracing } from './tracing.ts';
import { noContextError } from './no-context.ts';

/** The W3C Baggage header; OpenTelemetry carries its own entries in it too. */
const HEADER = 'baggage';
/** The W3C limit of a baggage header. */
const MAX_BYTES = 8192;

/**
 * Carries the context fields marked `propagate` across services, in the W3C `baggage` header of
 * HTTP calls and events: one entry per field, its FQN as the key and its value as percent-encoded
 * JSON (`com.yelmer.sales.Ctx.locale=%22tr%22`), and the trace context (`traceparent`) of
 * `tracing` when a tracer is plugged in. Transports call it; services never do.
 */
export interface Propagation {
  /** The header name: `baggage`. */
  readonly header: string;
  /**
   * Writes the propagated fields of the active context into outgoing headers (of a request or an
   * event), after the entries already there; fields that would pass 8192 bytes are left out.
   */
  toHeaders(headers: Record<string, string>): void;
  /**
   * Reads the propagated fields found in incoming headers into the inbound layer of the active
   * context, through the checks of their rules (type, kinds) and their inbound filters (the
   * language of the call goes through the language policy); an unknown key or a value that breaks
   * a rule is skipped.
   *
   * Call it only for a trusted source (a call from inside the platform): the values are what the
   * caller claims. They are overridable suggestions, read only while the service has set no value
   * of its own: a local set replaces them, the first one of a `setOnce` field too (and only that
   * freezes it). Until replaced they are carried on to the next hop by `toHeaders`.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  fromHeaders(headers: HeaderBag): void;
}

class PropagationImpl implements Propagation {
  get header(): string {
    return HEADER;
  }

  toHeaders(headers: Record<string, string>): void {
    // The trace context (`traceparent`) of the active span, when a tracer is plugged in.
    tracing.inject(headers);
    const existing = Object.entries(headers).find(([k]) => k.toLowerCase() === HEADER);
    const entries = existing === undefined || existing[1] === '' ? [] : [existing[1]];
    let bytes = entries.join(',').length;
    for (const { field } of aslPropagatedFields()) {
      if (!asl.has(field.token)) {
        continue;
      }
      const value = asl.find(field.token);
      if (value === undefined) {
        continue;
      }
      const entry = `${field.token.fqn}=${encodeURIComponent(JSON.stringify(value))}`;
      const next = bytes + (entries.length === 0 ? 0 : 1) + entry.length;
      if (next > MAX_BYTES) {
        continue;
      }
      entries.push(entry);
      bytes = next;
    }
    if (entries.length > 0) {
      if (existing !== undefined && existing[0] !== HEADER) {
        Reflect.deleteProperty(headers, existing[0]);
      }
      headers[HEADER] = entries.join(',');
    }
  }

  fromHeaders(headers: HeaderBag): void {
    if (asl.kind === undefined) {
      throw noContextError(
        'propagation.fromHeaders',
        "Start the call's context first, then read the headers in it: asl.run(kind, () => { propagation.fromHeaders(headers); ... }).",
      );
    }
    // The caller's trace context, the parent of this call's span.
    tracing.extract(headers);
    const raw = Object.entries(headers).find(([k]) => k.toLowerCase() === HEADER)?.[1];
    const text = typeof raw === 'string' ? raw : raw?.join(',');
    if (text === undefined || text === '') {
      return;
    }
    const known = new Map(aslPropagatedFields().map((p) => [p.field.token.fqn, p]));
    for (const member of text.split(',')) {
      const pair = member.split(';', 1)[0] ?? '';
      const at = pair.indexOf('=');
      const found = at < 0 ? undefined : known.get(pair.slice(0, at).trim());
      if (found === undefined) {
        continue;
      }
      try {
        const value: unknown = JSON.parse(decodeURIComponent(pair.slice(at + 1).trim()));
        found.suggest(value);
      } catch {
        // A value from outside that does not fit its field is not carried on.
      }
    }
  }
}

/** The propagated context fields of the process: `propagation.toHeaders(headers)`. */
export const propagation: Propagation = new PropagationImpl();

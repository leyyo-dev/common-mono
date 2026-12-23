import { config } from '../config/engine.ts';
import { PropagationConfig } from '../config/propagation.config.ts';
import { asl } from './asl.ts';
import type { HeaderBag } from './correlation.ts';
import { aslPropagatedFields } from './rules.ts';
import { tracing } from './tracing.ts';
import { noContextError } from './no-context.ts';
import { token } from '../di/token.ts';
import { developerWarnings } from '../log/developer-warnings.ts';

/** The W3C Baggage header; OpenTelemetry carries its own entries in it too. */
const HEADER = 'baggage';
/** The W3C limit of a baggage header. */
const MAX_BYTES = 8192;
/** Whether the inbound transport took the call's context fields (`fromInbound`); forks share it. */
const FROM_PLATFORM = token<boolean>('leyyo.core.PropagationFromPlatform', { snapshot: 'omit' });
/**
 * The `baggage` of a call `fromInbound` did not trust, kept until the call proves to come from a
 * service (`trustCaller`); forks share it.
 */
const HELD_BAGGAGE = token<string>('leyyo.core.PropagationHeldBaggage', { snapshot: 'omit' });

/** How an inbound transport reads the headers of a call (`propagation.fromInbound`). */
export interface InboundPropagationOptions {
  /**
   * Whether the network of the call is trusted, as the transport was told (`isBaggageTrusted` of
   * its setup or its config): every caller that reaches it is inside the platform. `undefined`
   * leaves it to `PROPAGATION_TRUSTED_KINDS`. A call it does not trust still has its baggage taken
   * when it proves to come from a service (`trustCaller`).
   */
  readonly trusted?: boolean | undefined;
}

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
   * event), after the entries already there; a field that would take the header past 8192 bytes
   * (the W3C limit) is left out, with the warning `leyyo.core.propagation.header.full`. The start
   * keeps the propagated fields within `PROPAGATION_MAX_BYTES` (`baggageBudget`), so only the
   * entries of others can fill it.
   * @see W3C Baggage
   */
  toHeaders(headers: Record<string, string>): void;
  /**
   * Registers a callback that `toHeaders` runs first, in the context of the outgoing call, so a
   * package can set a propagated field it makes only on demand (the level roll of
   * `@leyyo/log-levels`) before the fields are written. The last thing a call does before it
   * leaves; nothing runs for calls that send nothing.
   */
  onOutbound(callback: () => void): void;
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
  /**
   * Whether the network of the active call is trusted, so the context fields of its `baggage` are
   * taken without a token: the transport's own answer when it has one (`override`), else whether
   * the call's kind (`asl.kind`) is in `PROPAGATION_TRUSTED_KINDS`, else not. The one place every
   * inbound transport asks.
   */
  isTrusted(override?: boolean): boolean;
  /**
   * Warns for each kind of `PROPAGATION_TRUSTED_KINDS` that `isContext` does not know, a typo or a
   * renamed kind that would trust nothing (common-1900); the lifecycle calls it once the
   * application runs, when the transports have defined their contexts.
   */
  checkKinds(isContext: (kind: string) => boolean): void;
  /**
   * Reads the headers of an incoming call: the caller's trace context always, the context fields
   * of its `baggage` only from a trusted network (`isTrusted`). Otherwise the baggage is held
   * until the call proves to come from a service (`trustCaller`), and dropped with the call when
   * it never does: a user's token or none is outside, whatever the network (common-1777). Every
   * inbound transport (HTTP, gRPC, GraphQL, WebSocket, brokers, MQTT, ...) calls this instead of
   * deciding itself.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a context.
   */
  fromInbound(headers: HeaderBag, options?: InboundPropagationOptions): void;
  /**
   * Marks the active call as one from a service: its caller proved it with a machine token (the
   * one `@RequireM2m` of `@leyyo/security` accepts; the security area calls this when it verifies
   * one). The baggage `fromInbound` held is taken now, as a trusted network's is, and the call is
   * from the platform (`isFromPlatform`). Nothing happens outside a call or for a call whose
   * baggage was taken already.
   */
  trustCaller(): void;
  /**
   * Whether the active call comes from inside the platform: the answer `fromInbound` gave it
   * (`isTrusted`) or `trustCaller` later, else `isTrusted()` by its kind; `true` outside a call,
   * where no outside caller waits. An error answer lists the services it went through only then.
   */
  readonly isFromPlatform: boolean;
}

class PropagationImpl implements Propagation {
  private readonly _outbound: (() => void)[] = [];

  get header(): string {
    return HEADER;
  }

  onOutbound(callback: () => void): void {
    this._outbound.push(callback);
  }

  toHeaders(headers: Record<string, string>): void {
    for (const c of this._outbound) {
      c();
    }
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
        // Once per field: the entries before it (OpenTelemetry's, other services') filled it.
        developerWarnings.warn(
          'leyyo.core.propagation.header.full',
          `${field.token.fqn} was left out of the baggage header: it would take it past ${String(MAX_BYTES)} bytes`,
          {
            key: field.token.fqn,
            bytes: entry.length,
            headerBytes: bytes,
            hint: 'W3C Baggage limits the header to 8192 bytes; the propagated fields fit PROPAGATION_MAX_BYTES, so the entries already in the header took the rest.',
            fix: 'Lower PROPAGATION_MAX_BYTES and the bounds of the propagated fields, or find which service or library writes the large entries before this one.',
          },
        );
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

  isTrusted(override?: boolean): boolean {
    return override ?? this._isTrustedKind(asl.kind);
  }

  /** Whether calls of the kind are trusted by `PROPAGATION_TRUSTED_KINDS`. */
  private _isTrustedKind(kind: string | undefined): boolean {
    return (
      kind !== undefined &&
      config.isLoaded &&
      config.get(PropagationConfig).trustedKinds.includes(kind)
    );
  }

  checkKinds(isContext: (kind: string) => boolean): void {
    if (!config.isLoaded) {
      return;
    }
    for (const kind of config.get(PropagationConfig).trustedKinds) {
      if (!isContext(kind)) {
        developerWarnings.warn(
          'leyyo.core.propagation.unknown.kind',
          `PROPAGATION_TRUSTED_KINDS names ${kind}, a kind no call has`,
          {
            kind,
            hint: 'A kind of the list is the kind of a call (asl.kind): built in (http, grpc, event, queue, delayed, ...) or added by a transport package; a name no call has trusts nothing.',
            fix: `Correct ${kind} in PROPAGATION_TRUSTED_KINDS, or load the transport that adds it.`,
          },
        );
      }
    }
  }

  fromInbound(headers: HeaderBag, options: InboundPropagationOptions = {}): void {
    // The context is read once for its kind and the write: every call comes here (server-532).
    const storage = asl.$leyyo;
    const frame = storage.active();
    if (frame === undefined) {
      throw noContextError(
        'propagation.fromInbound',
        "Start the call's context first, then read the headers in it: asl.run(kind, () => { propagation.fromInbound(headers); ... }).",
      );
    }
    const isTrusted = options.trusted ?? this._isTrustedKind(frame.kind);
    storage.writeIn(frame, FROM_PLATFORM, isTrusted, false);
    if (isTrusted) {
      this.fromHeaders(headers);
      return;
    }
    // The caller's trace context is read either way; its claims about the context only when it
    // proves to be a service (`trustCaller`).
    tracing.extract(headers);
    const text = this._baggageOf(headers);
    if (text !== undefined) {
      asl.set(HELD_BAGGAGE, text);
      this._warnJobKind(options.trusted);
    }
  }

  /**
   * Warns once when a job of `@leyyo/queue` or `@leyyo/delayed` brings baggage that is held while
   * `event` is trusted and the job's own kind is not: jobs were `event` calls until core 2.0.211,
   * so such a list stopped trusting them without a word (common-1900).
   */
  private _warnJobKind(override: boolean | undefined): void {
    const kind = asl.kind;
    if (override !== undefined || (kind !== 'queue' && kind !== 'delayed') || !config.isLoaded) {
      return;
    }
    const trusted = config.get(PropagationConfig).trustedKinds;
    if (!trusted.includes('event')) {
      return;
    }
    developerWarnings.warn(
      'leyyo.core.propagation.job.untrusted',
      `The baggage of a ${kind} job is held: PROPAGATION_TRUSTED_KINDS trusts event, not ${kind}`,
      {
        kind,
        trusted,
        hint: `A job of @leyyo/${kind} is a call of its own kind, apart from the events of a broker, so trusting event does not trust it; its context fields (the language, the caller) wait for a machine token.`,
        fix: `Add ${kind} to PROPAGATION_TRUSTED_KINDS when the producers of its jobs are inside the platform (${[...trusted, kind].join(';')}).`,
      },
    );
  }

  trustCaller(): void {
    if (!asl.isActive || asl.find(FROM_PLATFORM) === true) {
      return;
    }
    asl.set(FROM_PLATFORM, true);
    const text = asl.find(HELD_BAGGAGE);
    // Read once: `FROM_PLATFORM` is true from here on.
    if (text !== undefined) {
      this._readFields(text);
    }
  }

  get isFromPlatform(): boolean {
    if (!asl.isActive) {
      return true;
    }
    return asl.find(FROM_PLATFORM) ?? this.isTrusted();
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
    const text = this._baggageOf(headers);
    if (text !== undefined) {
      this._readFields(text);
    }
  }

  /** The `baggage` of incoming headers as one text; `undefined` when there is none. */
  private _baggageOf(headers: HeaderBag): string | undefined {
    const raw = Object.entries(headers).find(([k]) => k.toLowerCase() === HEADER)?.[1];
    const text = typeof raw === 'string' ? raw : raw?.join(',');
    return text === undefined || text === '' ? undefined : text;
  }

  /** Suggests the propagated fields of a `baggage` text; an unknown or broken entry is skipped. */
  private _readFields(text: string): void {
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

import { asl } from '../asl/asl.ts';
import { propagation } from '../asl/propagation.ts';
import { $leyyoAslFields } from '../asl/rules.ts';
import { AUTH_CLAIMS, AUTH_SCHEME, GROUPS, PERMISSIONS, ROLES } from '../auth/auth.ts';
import { Token } from '../di/token.ts';
import { defineHidden, DeveloperError, type BaseError } from '../errors/base.error.ts';
import { reviveError } from '../errors/error-def.ts';
import { kindTool } from '../errors/kind.ts';
import type { ErrorParams, PublicError } from '../errors/types.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { fieldsOf, isDto } from '../pipeline/rules.ts';
import { findByFqn, peekFqn } from '../registry/fqn.ts';
import type { AnyClass } from '../registry/registry.ts';
import { cast } from '../types/cast.ts';

/**
 * The context of a call as it crosses into an isolated worker: plain data, rebuilt there with the
 * codecs of outgoing calls. The fields marked `propagate` (the language, the tenant, ...) and the
 * trace context travel as the `baggage` and `traceparent` headers of an outgoing call do; the
 * caller (its scheme, claims, permissions, roles and groups) and the context fields that are not
 * propagated (the caller's ids of `@leyyo/caller`, ...) travel as their values, as the worker
 * belongs to the same service. The caller's credential (`AUTH_TOKEN`) never crosses: the main
 * thread verified it, the worker gets only what it proved (common-1683).
 * @internal
 */
export interface CarriedContext {
  /** The kind of the context the call came from (`cron`, `http`, ...); `app` outside one. */
  readonly kind: string;
  readonly correlationId: string | undefined;
  /** `baggage` and `traceparent`, as `propagation.toHeaders` writes them. */
  readonly headers: Readonly<Record<string, string>>;
  /** The caller's values, by the FQN of their token. */
  readonly caller: readonly (readonly [string, unknown])[];
  /**
   * The values of the context fields (`defineAslRules`) that are not propagated, by the FQN of
   * their token; the worker sets those whose rule set it loaded.
   */
  readonly fields: readonly (readonly [string, unknown])[];
  /** When the call must end, UTC epoch milliseconds; `undefined` without a deadline. */
  readonly deadline: number | undefined;
}

/**
 * A value of an argument or a result as it crosses: structured-clone data, a DTO as its FQN and
 * its fields, so the other side rebuilds it as its class.
 * @internal
 */
export interface CarriedValue {
  /** The FQN of the DTO class of the value; `undefined` for a value that is no DTO. */
  readonly dto: string | undefined;
  readonly value: unknown;
}

/**
 * An error as it crosses back to the main thread: leyyo's error envelope (`toPublicJSON`: the
 * FQN of its class, its message and its masked params), the key of a developer error, its status
 * and the stack of the worker. The main thread revives it as its class (`reviveError`).
 * @internal
 */
export interface CarriedError extends PublicError {
  /** The key of a developer error (`$code`). */
  readonly code: string | undefined;
  /** The `$status` of the error. */
  readonly status: number | undefined;
  readonly stack: string | undefined;
}

/**
 * The tokens of the caller a worker takes: what `@Authenticate` and IAM wrote into the call, but
 * the credential itself (`AUTH_TOKEN`), which stays on the main thread.
 */
const CALLER_TOKENS: readonly Token<unknown>[] = [
  AUTH_SCHEME,
  AUTH_CLAIMS,
  PERMISSIONS,
  ROLES,
  GROUPS,
];

/**
 * Encodes what crosses between the main thread and an isolated worker and decodes it on the other
 * side: the call's context, arguments and results, and errors.
 * @internal
 */
export interface IsolatedCodec {
  /** The context of the active call (`asl`), with its deadline. */
  captureContext(deadline: number | undefined): CarriedContext;
  /**
   * Runs `fn` in a context rebuilt from `carried`: the same kind and correlation id, the caller's
   * values, then the propagated fields and the trace context read from the carried headers.
   */
  runInContext<R>(carried: CarriedContext, fn: () => R): R;
  /** A value as it crosses. */
  encodeValue(value: unknown): CarriedValue;
  /**
   * The value rebuilt: a DTO as its class when this side knows the FQN, with its server-set
   * fields (`@ServerSet`), also in nested DTOs; as plain data with the developer warning `leyyo.core.isolated.dto.unknown` when it does not.
   */
  decodeValue(carried: CarriedValue): unknown;
  /** An error as it crosses. */
  encodeError(error: unknown): CarriedError;
  /**
   * The error revived as its class, with the stack of the other side; `side` names it in the last
   * frame (`isolated worker` by default).
   */
  decodeError(carried: CarriedError, where: string, side?: string): BaseError;
}

class IsolatedCodecImpl implements IsolatedCodec {
  captureContext(deadline: number | undefined): CarriedContext {
    const headers: Record<string, string> = {};
    const caller: (readonly [string, unknown])[] = [];
    const fields: (readonly [string, unknown])[] = [];
    if (asl.isActive) {
      propagation.toHeaders(headers);
      for (const token of CALLER_TOKENS) {
        const value = asl.find(token);
        if (value !== undefined) {
          caller.push([token.fqn, value]);
        }
      }
      for (const { token, rule } of $leyyoAslFields()) {
        // The propagated ones cross in `baggage`, with the checks of an incoming call.
        if (rule.propagate === true || token.snapshot !== 'show' || !asl.has(token)) {
          continue;
        }
        const value = asl.find(token);
        if (value !== undefined && this._isCloneable(value)) {
          fields.push([token.fqn, value]);
        }
      }
    }
    return {
      kind: asl.kind ?? 'app',
      correlationId: asl.isActive ? asl.correlationId : undefined,
      headers,
      caller,
      fields,
      deadline,
    };
  }

  runInContext<R>(carried: CarriedContext, fn: () => R): R {
    const byFqn = new Map(CALLER_TOKENS.map((t) => [t.fqn, t]));
    const values = carried.caller.flatMap(([fqn, value]) => {
      const token = byFqn.get(fqn);
      return token === undefined ? [] : [[token, value] as const];
    });
    // A field whose rule set this side never loaded has no reader here; it is left out.
    for (const [fqn, value] of carried.fields) {
      const token = findByFqn(fqn);
      if (token instanceof Token) {
        values.push([token, value] as const);
      }
    }
    return asl.run(
      carried.kind,
      () => {
        // The main thread is this service: its context fields are trusted as its own.
        propagation.fromHeaders(carried.headers);
        return fn();
      },
      {
        ...(carried.correlationId === undefined ? {} : { correlationId: carried.correlationId }),
        values,
      },
    );
  }

  encodeValue(value: unknown): CarriedValue {
    const cls = this._dtoClassOf(value);
    const fqn = cls === undefined ? undefined : peekFqn(cls);
    return { dto: fqn, value: this._plain(value) };
  }

  decodeValue(carried: CarriedValue): unknown {
    if (carried.dto === undefined) {
      return carried.value;
    }
    const target = findByFqn(carried.dto);
    if (typeof target !== 'function') {
      developerWarnings.warn(
        'leyyo.core.isolated.dto.unknown',
        `The DTO ${carried.dto} of an isolated call is not loaded here; it arrives as plain data`,
        {
          fqn: carried.dto,
          hint: 'An argument or a result crosses a worker as data; it is rebuilt as its class only where the module of the class is loaded.',
          fix: `Import the module of ${carried.dto} where the value arrives (the module of the isolated class for an argument, the caller for a result), or pass plain data.`,
        },
      );
      return carried.value;
    }
    // The other side is this service, not a client: the fields its server set cross too.
    return cast(carried.value, target as AnyClass, { trusted: true });
  }

  encodeError(error: unknown): CarriedError {
    const stack = error instanceof Error ? error.stack : undefined;
    if (kindTool.isBase(error)) {
      const json = this._clone(error.toPublicJSON());
      const status = error.params['$status'];
      return {
        name: json.name,
        message: json.message,
        params: json.params,
        ...(json.items === undefined ? {} : { items: json.items }),
        code: error instanceof DeveloperError ? error.code : undefined,
        status: typeof status === 'number' ? status : undefined,
        stack,
      };
    }
    const name = error instanceof Error ? error.name : 'Error';
    const message = error instanceof Error ? error.message : String(error);
    return { name, message, params: {}, code: undefined, status: undefined, stack };
  }

  decodeError(carried: CarriedError, where: string, side = 'isolated worker'): BaseError {
    const params: ErrorParams = { ...carried.params };
    if (carried.code !== undefined) {
      params['$code'] = carried.code;
    }
    const error = reviveError(
      {
        name: carried.name,
        message: carried.message,
        params,
        ...(carried.items === undefined ? {} : { items: carried.items }),
      },
      carried.status,
    );
    if (carried.stack !== undefined) {
      // The frames of the other side, where the error was thrown; the revive's own say nothing.
      defineHidden(error, 'stack', `${carried.stack}\n    at <${side}> (${where})`);
    }
    return error;
  }

  /** Whether a value crosses into a worker as a structured clone. */
  private _isCloneable(value: unknown): boolean {
    try {
      structuredClone(value);
      return true;
    } catch {
      return false;
    }
  }

  /** The DTO class of a value; `undefined` for a value that is no instance of a DTO. */
  private _dtoClassOf(value: unknown): AnyClass | undefined {
    if (typeof value !== 'object' || value === null) {
      return undefined;
    }
    const ctor = (value as { constructor?: unknown }).constructor;
    return typeof ctor === 'function' && ctor !== Object && isDto(ctor as AnyClass)
      ? (ctor as AnyClass)
      : undefined;
  }

  /** The value with its DTOs, deep, as plain objects of their fields; the rest as it is. */
  private _plain(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((i) => this._plain(i));
    }
    const cls = this._dtoClassOf(value);
    if (cls === undefined) {
      return value;
    }
    const record = value as Record<string, unknown>;
    return Object.fromEntries(fieldsOf(cls).map((f) => [f.name, this._plain(record[f.name])]));
  }

  /** The envelope as plain JSON: params of any kind cross a worker as JSON would carry them. */
  private _clone(json: PublicError): PublicError {
    try {
      return JSON.parse(JSON.stringify(json)) as PublicError;
    } catch {
      return { name: json.name, message: json.message, params: {} };
    }
  }
}

/**
 * The codec of isolated calls.
 * @internal
 */
export const isolatedCodec: IsolatedCodec = new IsolatedCodecImpl();

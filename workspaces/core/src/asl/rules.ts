import { stereotypes } from '../registry/stereotype.ts';
import { cast, toNode, type TypeInput } from '../types/cast.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { isValidFqn, setFqn } from '../registry/fqn.ts';
import { token, type Token } from '../di/token.ts';
import { asl, type AslFrame, type AslKind } from './asl.ts';
import { noContextError } from './no-context.ts';
import { baggageLimitCheck } from './baggage-limits.ts';

/** Rules of one context field. */
export interface AslFieldRule {
  /** Type of the value; `set` casts to it (e.g. `"5"` from a header to `leyyo.core.Integer`). */
  readonly type: TypeInput;
  /** Value read when the field is not set. */
  readonly default?: unknown;
  /**
   * Can be set once per context (identity, tenant): a later `set` throws. A value suggested by the
   * caller (inbound baggage) does not count: the first local set replaces it and freezes the field.
   */
  readonly setOnce?: boolean;
  /**
   * Personal data: masked wherever context values leave (logs, error params); never with
   * `propagate`, `render` or `attribute`.
   */
  readonly pii?: boolean;
  /**
   * A secret (a token, a key, a password): masked wherever context values leave, as `pii` is, and
   * also where a log schema asks for it clear (`read(key, { isClear: true })` still masks it).
   * Never with `propagate`, `render` or `attribute`, and never the condition of a call's log level
   * (`@leyyo/log-levels` refuses such a rule). On a server nothing is written to `.TODO.md`
   * (g:tdo.1.4); on a developer machine the sensitive part of a developer error may still hold it.
   */
  readonly secret?: boolean;
  /**
   * Carried to remote calls (clients write it into their requests, in the `baggage` header). A
   * value read from an incoming call is only a suggestion: a local set replaces it, also of a
   * `setOnce` field. Never with `pii` or `secret`. Its worst case in header bytes must be bounded (by
   * `maxLength`, `maxItems` or its type) and, with the other propagated fields of the process,
   * fit `PROPAGATION_MAX_BYTES`; the start checks it (`baggageBudget`).
   */
  readonly propagate?: boolean;
  /**
   * The most UTF-16 units of every text in the value: the value itself, the items of a list and
   * the keys and values of a map, at any depth outside a DTO (whose fields bound themselves with
   * their own rules, `PlainText<{ max: 64 }>`, `@MaxLength`). A longer value is refused when set
   * (`leyyo.core.asl.over-limit`) and skipped when an incoming call suggests it.
   */
  readonly maxLength?: number;
  /**
   * The most items of every list, set, map or record in the value, at any depth outside a DTO;
   * refused and skipped as `maxLength` is.
   */
  readonly maxItems?: number;
  /**
   * Readable by templates (the `context` helper of `@leyyo/template`): a value a rendered text may
   * show, such as a tenant's name. Off by default; never with `pii` (the user, 2026-11-10).
   */
  readonly render?: boolean;
  /**
   * Its values have no small set (the id of a user, an order or a call): never a dimension that
   * keys a cache or splits the texts of a service (the variations of `@leyyo/i18n-client` refuse
   * it), as every value would be an entry of its own in the cache and on the server. Off by
   * default: the application marks such fields.
   */
  readonly isUnbounded?: boolean;
  /** Context kinds it may be set in, e.g. `['event']` for a topic; every kind when left out. */
  readonly kinds?: readonly AslKind[];
  /**
   * The OpenTelemetry attribute the value is written to on the span of the call (`http.route`,
   * `messaging.destination.name`); a field without one is not written. Never with `pii`.
   * @see OpenTelemetry Semantic Conventions
   */
  readonly attribute?: string;
  /**
   * Context kinds the attribute is written in, e.g. `['http']` for `http.response.status_code` of
   * a field that every kind of call has; every kind when left out. The field itself is set in all
   * of them (log-109).
   */
  readonly attributeKinds?: readonly AslKind[];
}

/** The rules of every field of `T`; a type alone is short for `{ type }`. */
export type AslSchema<T> = { readonly [K in keyof T]-?: TypeInput | AslFieldRule };

/** A field of a rule set with its token and normalized rules. */
export interface AslField {
  readonly name: string;
  readonly token: Token<unknown>;
  readonly rule: AslFieldRule;
}

/** Methods of a rule set; its fields are read as properties (`ctx.tenantId`). */
export interface AslRuleSetBase<T> {
  /** FQN of the rule set, e.g. `com.yelmer.sales.Ctx`. */
  readonly fqn: string;
  /** Tokens of the fields, for direct access (`asl.find(ctx.tokens.userId)`). */
  readonly tokens: { readonly [K in keyof T]-?: Token<T[K]> };
  /** The fields with their rules. */
  readonly fields: readonly AslField[];
  /**
   * Sets a field in the active context: cast to its type, checked against its rules.
   * @throws {DeveloperError} `leyyo.core.asl.no-context`, `leyyo.core.asl.set-once`,
   * `leyyo.core.asl.wrong-kind`, `leyyo.core.asl.invalid-value`, `leyyo.core.asl.over-limit`.
   */
  set<K extends keyof T & string>(name: K, value: T[K]): void;
  /**
   * Sets several fields at once, e.g. a transport writing what it knows about a call. Every value
   * is checked first; when one fails, none is set.
   * @throws {DeveloperError} the errors of `set`.
   */
  setAll(values: { readonly [K in keyof T]?: T[K] }): void;
}

/** A rule set: its methods and a typed getter per field (the value, its default or `undefined`). */
export type AslRuleSet<T> = AslRuleSetBase<T> & { readonly [K in keyof T]: T[K] | undefined };

/**
 * The last primitive value of each field and its cast: a call writes the same few values again
 * and again (its route, its kind, the name of a queue), and a cast is a walk with its own context
 * (common-1892). A primitive casts to the same value every time; an object, or a cast that makes
 * one, is cast every time.
 */
const lastCasts = new WeakMap<AslField, { readonly raw: unknown; readonly value: unknown }>();

/** `cast(value, field.rule.type)`, kept for the last primitive value of the field. */
function castOnce(field: AslField, value: unknown): unknown {
  const isPrimitive = typeof value !== 'object' && typeof value !== 'function';
  if (isPrimitive) {
    const last = lastCasts.get(field);
    if (last !== undefined && Object.is(last.raw, value)) {
      return last.value;
    }
  }
  const casted = cast(value, field.rule.type);
  // A cast that makes an object (a date of a text) is made again: callers may change it.
  if (
    isPrimitive &&
    (typeof casted !== 'object' || casted === null) &&
    typeof casted !== 'function'
  ) {
    lastCasts.set(field, { raw: value, value: casted });
  }
  return casted;
}

/** Every rule set of the process. */
const ruleSets: AslRuleSetBase<unknown>[] = [];

/**
 * Fields of every rule set marked `pii`, `secret`, `propagate` or `render`, e.g. for a logger, an
 * HTTP client or a template.
 * @internal
 */
export function $leyyoAslFieldsWhere(
  flag: 'pii' | 'secret' | 'propagate' | 'render',
): readonly AslField[] {
  return ruleSets.flatMap((set) => set.fields.filter((f) => f.rule[flag] === true));
}

/**
 * Every field of every rule set, e.g. for the context an isolated worker takes.
 * @internal
 */
export function $leyyoAslFields(): readonly AslField[] {
  return ruleSets.flatMap((set) => set.fields);
}

/** A field marked `propagate` and how a value suggested by the caller is stored. */
export interface AslPropagatedField {
  readonly field: AslField;
  /**
   * Stores a value read from an incoming call in the inbound layer of the active context, after
   * the checks of the field (type, kinds) and its inbound filter; never freezes it.
   * @throws {DeveloperError} the errors of `set`, except `set-once`.
   */
  suggest(value: unknown): void;
}

/** Fields marked `propagate` with their `suggest`, in the order of their rule sets. */
const propagated: AslPropagatedField[] = [];

/** Filters of values suggested by the caller, by field token; see `aslInboundFilter`. */
const inboundFilters = new Map<Token<unknown>, (value: unknown) => unknown>();

/**
 * The fields marked `propagate`, each with the `suggest` that stores an incoming value.
 * @internal
 */
export function aslPropagatedFields(): readonly AslPropagatedField[] {
  return propagated;
}

/**
 * Sets the filter of a propagated field's incoming values (`propagation.fromHeaders`), applied
 * after the cast: it answers the value to keep or `undefined` to drop it, e.g. a language checked
 * by the language policy as a local set is: `aslInboundFilter(ctx.tokens.language, (v) => ...)`.
 * Set it once, next to the rule set; a later call replaces the field's filter.
 */
export function aslInboundFilter(key: Token<unknown>, filter: (value: unknown) => unknown): void {
  inboundFilters.set(key, filter);
}

/**
 * The fields with an OpenTelemetry `attribute`, for the span of a call; none is personal data
 * (`defineAslRules` refuses it).
 * @internal
 */
export function aslAttributeFields(): readonly AslField[] {
  // Rule sets are only added, so their count says whether the list is still whole; every log line
  // reads it (common-1892).
  if (attributeFields.count !== ruleSets.length) {
    attributeFields = {
      count: ruleSets.length,
      fields: ruleSets.flatMap((set) => set.fields.filter((f) => f.rule.attribute !== undefined)),
    };
  }
  return attributeFields.fields;
}

/** What `aslAttributeFields` found, and in how many rule sets. */
let attributeFields: { readonly count: number; readonly fields: readonly AslField[] } = {
  count: 0,
  fields: [],
};

/**
 * Defines context fields with a type and rules, under an FQN; each field gets its own token
 * (`com.yelmer.sales.Ctx.tenantId`), so rule sets of different packages never collide:
 *
 * ```ts
 * export const ctx = defineAslRules<SalesCtx>(FQN.of('Ctx'), {
 *   tenantId: { type: 'leyyo.core.PlainText', setOnce: true },
 *   locale: { type: 'leyyo.core.PlainText', default: 'tr', propagate: true, maxLength: 35 },
 *   roles: 'List<leyyo.core.PlainText>',
 * });
 * ctx.set('tenantId', 't1');
 * ctx.tenantId; // 't1'
 * ```
 * @throws {DeveloperError} `leyyo.core.fqn.invalid` for a malformed FQN or field name,
 * `leyyo.core.asl.render-pii`, `leyyo.core.asl.propagate-pii` or `leyyo.core.asl.attribute-pii`
 * for a field marked `pii` and `render`, `propagate` or `attribute`, `leyyo.core.asl.secret-leaves`
 * for a field marked `secret` and one of them, `leyyo.core.asl.invalid-limit`
 * for a `maxLength` or `maxItems` that is no count.
 */
export function defineAslRules<T>(fqn: string, schema: AslSchema<T>): AslRuleSet<T> {
  if (!isValidFqn(fqn)) {
    throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid FQN "${fqn}"`, {
      fqn,
      hint: 'A rule set and its fields are keyed by FQN (dot-separated identifier segments), so rule sets of different packages never collide.',
      fix: "Use dotted identifier segments: defineAslRules<SalesCtx>('velo.sales.Ctx', { ... }).",
    });
  }
  const fields: AslField[] = Object.entries(schema as Record<string, TypeInput | AslFieldRule>).map(
    ([name, given]) => {
      const rule: AslFieldRule =
        typeof given === 'object' && 'type' in given ? given : { type: given };
      if (rule.render === true && rule.pii === true) {
        throw new DeveloperError(
          'leyyo.core.asl.render-pii',
          `${fqn}.${name} is personal data and cannot be shown by templates`,
          {
            key: `${fqn}.${name}`,
            hint: 'render lets a rendered text (a page, an email) show the value; personal data never leaves that way.',
            fix: `Remove render (or pii) from ${name}; give a template what it may show in its data.`,
          },
        );
      }
      if (rule.propagate === true && rule.pii === true) {
        throw new DeveloperError(
          'leyyo.core.asl.propagate-pii',
          `${fqn}.${name} is personal data and cannot be carried to remote calls`,
          {
            key: `${fqn}.${name}`,
            hint: 'propagate writes the value into the baggage header of every outgoing call and event, where proxies, brokers and other services see and log it; personal data never leaves that way.',
            fix: `Remove propagate (or pii) from ${name}; pass personal data in the body of the calls that need it.`,
          },
        );
      }
      if (rule.attribute !== undefined && rule.pii === true) {
        throw new DeveloperError(
          'leyyo.core.asl.attribute-pii',
          `${fqn}.${name} is personal data and cannot be a span attribute`,
          {
            key: `${fqn}.${name}`,
            hint: 'attribute writes the value on the span of every call, which the tracer exports; personal data never leaves that way.',
            fix: `Remove attribute (or pii) from ${name}.`,
          },
        );
      }
      if (rule.secret === true) {
        const flags = (['propagate', 'render', 'attribute'] as const).filter(
          (f) => rule[f] !== undefined && rule[f] !== false,
        );
        if (flags.length > 0) {
          throw new DeveloperError(
            'leyyo.core.asl.secret-leaves',
            `${fqn}.${name} is a secret and cannot have ${flags.join(', ')}`,
            {
              key: `${fqn}.${name}`,
              flags,
              hint: 'propagate writes the value into the baggage header of outgoing calls, render lets a rendered text show it, attribute writes it on the span; a secret never leaves the process that way.',
              fix: `Remove ${flags.join(', ')} (or secret) from ${name} in defineAslRules('${fqn}', { ... }).`,
            },
          );
        }
      }
      for (const limit of ['maxLength', 'maxItems'] as const) {
        const max = rule[limit];
        if (max !== undefined && !(Number.isSafeInteger(max) && max >= 0)) {
          throw new DeveloperError(
            'leyyo.core.asl.invalid-limit',
            `${fqn}.${name} has ${limit} ${String(max)}, which is no count`,
            {
              key: `${fqn}.${name}`,
              limit,
              max,
              hint: `${limit} bounds the value of the field, so it is a whole number of 0 or more.`,
              fix: `Give ${name} a ${limit} such as 64 in defineAslRules('${fqn}', { ... }).`,
            },
          );
        }
      }
      return { name, token: token<unknown>(`${fqn}.${name}`), rule };
    },
  );
  const byName = new Map(fields.map((f) => [f.name, f]));
  /**
   * Checks a value against the rules of its field and answers it cast; writes nothing. The value
   * alone, no object a field: `setAll` runs on every call (common-1892).
   */
  const fieldOf = (name: string): AslField => {
    const field = byName.get(name);
    if (field === undefined) {
      const unknown = `${fqn}.${name}`;
      throw new DeveloperError('leyyo.core.asl.unknown-field', `${unknown} is not defined`, {
        key: unknown,
        hint: 'A rule set takes only the fields of its schema, each with its type and rules.',
        fix: `Add ${name} to the schema of defineAslRules('${fqn}', { ... }), or check the field name.`,
      });
    }
    return field;
  };
  // The `$leyyo` view of the storage, made once: a call sets fields on every request.
  const storage = asl.$leyyo;
  /**
   * `frame` is the active context, read once by the caller for all its fields (`storage.active()`):
   * a transport writes several fields a call, and every read of the storage costs (server-532).
   */
  /** The active context a field is set in. */
  const frameOf = (field: AslField, frame: AslFrame | undefined): AslFrame => {
    if (frame === undefined) {
      throw noContextError(`set ${field.token.fqn}`);
    }
    return frame;
  };
  const check = (field: AslField, value: unknown, frame: AslFrame, isInbound = false): unknown => {
    const name = field.name;
    // The field's FQN, made once with its token: a call sets fields on every request.
    const where = field.token.fqn;
    const kind = frame.kind;
    const kinds = field.rule.kinds;
    if (kinds !== undefined && !kinds.includes(kind)) {
      throw new DeveloperError(
        'leyyo.core.asl.wrong-kind',
        `${where} can be set only in ${kinds.join(', ')} contexts, not in ${kind}`,
        {
          key: where,
          kind,
          kinds,
          hint: 'The rule of the field lists the kinds of context it belongs to (its kinds); other contexts must not write it.',
          fix: `Set ${where} only in ${kinds.join(', ')} contexts, or add '${kind}' to the kinds of ${name} in defineAslRules('${fqn}', { ... }).`,
        },
      );
    }
    if (!isInbound && storage.isFrozenIn(frame, field.token)) {
      throw new DeveloperError(
        'leyyo.core.asl.set-once',
        `${field.token.fqn} can be set only once in a context`,
        {
          key: field.token.fqn,
          hint: 'The field has setOnce in its rule, so the first value of a context stays (e.g. a tenant or the caller identity).',
          fix: `Set ${field.token.fqn} once, where the call starts; a fork keeps it, so work that needs another value starts a context of its own (asl.run(kind, () => ..., { correlationId: asl.correlationId })), or drop setOnce from its rule.`,
        },
      );
    }
    let casted: unknown;
    try {
      casted = value === undefined ? undefined : castOnce(field, value);
    } catch (e) {
      throw DeveloperError.from(e, `${where} got a value that does not fit its type`, {
        $code: 'leyyo.core.asl.invalid-value',
        key: where,
        hint: 'A field is cast to the type of its rule when it is set; this value cannot be cast to it.',
        fix: `Pass a value of the type of ${where} (see its rule in defineAslRules('${fqn}', { ... })), or change the type of ${name} there.`,
      });
    }
    const { maxLength, maxItems } = field.rule;
    const breach =
      casted === undefined || (maxLength === undefined && maxItems === undefined)
        ? undefined
        : baggageLimitCheck.breach(casted, toNode(field.rule.type), { maxLength, maxItems });
    if (breach !== undefined) {
      throw new DeveloperError(
        'leyyo.core.asl.over-limit',
        `${where} got a value past its ${breach.limit} of ${String(breach.max)} at ${breach.path} (${String(breach.size)})`,
        {
          key: where,
          path: breach.path,
          limit: breach.limit,
          max: breach.max,
          size: breach.size,
          hint: `The rule of the field bounds its value (${breach.limit}), so its worst case in the baggage header of outgoing calls is known at start.`,
          fix: `Pass a shorter value, or raise ${breach.limit} of ${name} in defineAslRules('${fqn}', { ... }) while the propagated fields still fit PROPAGATION_MAX_BYTES.`,
        },
      );
    }
    return casted;
  };
  const set: AslRuleSetBase<T> = {
    fqn,
    tokens: Object.freeze(Object.fromEntries(fields.map((f) => [f.name, f.token]))) as never,
    fields: Object.freeze(fields),
    set(name, value) {
      const field = fieldOf(name);
      const frame = frameOf(field, storage.active());
      storage.writeIn(frame, field.token, check(field, value, frame), field.rule.setOnce === true);
    },
    setAll(values) {
      // Every value is checked before the first is written, so a wrong one writes nothing.
      const record = values as Record<string, unknown>;
      const active = storage.active();
      // One list a call, the fields read again by name instead of a second one (common-1892).
      const casts: unknown[] = [];
      for (const name in record) {
        const field = fieldOf(name);
        casts.push(check(field, record[name], frameOf(field, active)));
      }
      let index = 0;
      for (const name in record) {
        const field = fieldOf(name);
        storage.writeIn(
          frameOf(field, active),
          field.token,
          casts[index++],
          field.rule.setOnce === true,
        );
      }
    },
  };
  for (const field of fields) {
    Object.defineProperty(set, field.name, {
      enumerable: true,
      get: () => storage.valueOr(field.token, field.rule.default),
    });
  }
  setFqn(set, fqn);
  for (const field of fields) {
    if (field.rule.pii === true || field.rule.secret === true) {
      asl.$leyyo.markPii(field.token);
    }
    if (field.rule.secret === true) {
      asl.$leyyo.markSecret(field.token);
    }
  }
  for (const field of fields) {
    if (field.rule.propagate === true) {
      propagated.push({
        field,
        suggest: (value) => {
          const checked = check(field, value, frameOf(field, storage.active()), true);
          const filter = inboundFilters.get(field.token);
          const kept = filter === undefined || checked === undefined ? checked : filter(checked);
          if (kept !== undefined) {
            asl.$leyyo.suggest(field.token, kept);
          }
        },
      });
    }
  }
  ruleSets.push(set);
  stereotypes.$leyyo.mark(set, 'asl');
  return Object.freeze(set) as AslRuleSet<T>;
}

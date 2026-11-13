import { stereotypes } from '../registry/stereotype.ts';
import { cast, type TypeInput } from '../types/cast.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { isValidFqn, setFqn } from '../registry/fqn.ts';
import { token, type Token } from '../di/token.ts';
import { asl, type AslKind } from './asl.ts';

/** Rules of one context field. */
export interface AslFieldRule {
  /** Type of the value; `set` casts to it (e.g. `"5"` from a header to `integer`). */
  readonly type: TypeInput;
  /** Value read when the field is not set. */
  readonly default?: unknown;
  /** Can be set once per context (identity, tenant): a later `set` throws. */
  readonly setOnce?: boolean;
  /** Personal data: masked wherever context values leave (logs, error params). */
  readonly pii?: boolean;
  /** Carried to remote calls (clients write it into their requests). */
  readonly propagate?: boolean;
  /**
   * Readable by templates (the `context` helper of `@leyyo/template`): a value a rendered text may
   * show, such as a tenant's name. Off by default; never with `pii` (the user, 2026-11-10).
   */
  readonly render?: boolean;
  /** Context kinds it may be set in, e.g. `['event']` for a topic; every kind when left out. */
  readonly kinds?: readonly AslKind[];
  /**
   * The OpenTelemetry attribute the value is written to on the span of the call (`http.route`,
   * `messaging.destination.name`); a field without one is not written. Personal data never is.
   */
  readonly attribute?: string;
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
   * `leyyo.core.asl.wrong-kind`, `leyyo.core.asl.invalid-value`.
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

/** Every rule set of the process. */
const ruleSets: AslRuleSetBase<unknown>[] = [];

/**
 * Fields of every rule set marked `pii`, `propagate` or `render`, e.g. for a logger, an HTTP
 * client or a template.
 * @internal
 */
export function $leyyoAslFieldsWhere(flag: 'pii' | 'propagate' | 'render'): readonly AslField[] {
  return ruleSets.flatMap((set) => set.fields.filter((f) => f.rule[flag] === true));
}

/**
 * The fields marked `propagate`, each with the rule set that writes it after its checks.
 * @internal
 */
export function aslPropagatedFields(): readonly {
  readonly field: AslField;
  readonly ruleSet: AslRuleSetBase<unknown>;
}[] {
  return ruleSets.flatMap((ruleSet) =>
    ruleSet.fields.filter((f) => f.rule.propagate === true).map((field) => ({ field, ruleSet })),
  );
}

/**
 * The fields with an OpenTelemetry `attribute` that are not personal data, for the span of a call.
 * @internal
 */
export function aslAttributeFields(): readonly AslField[] {
  return ruleSets.flatMap((set) =>
    set.fields.filter((f) => f.rule.attribute !== undefined && f.rule.pii !== true),
  );
}

/**
 * Defines context fields with a type and rules, under an FQN; each field gets its own token
 * (`com.yelmer.sales.Ctx.tenantId`), so rule sets of different packages never collide:
 *
 * ```ts
 * export const ctx = defineAslRules<SalesCtx>(FQN.of('Ctx'), {
 *   tenantId: { type: 'text', setOnce: true },
 *   locale: { type: 'text', default: 'tr', propagate: true },
 *   roles: 'List<text>',
 * });
 * ctx.set('tenantId', 't1');
 * ctx.tenantId; // 't1'
 * ```
 * @throws {DeveloperError} `leyyo.core.fqn.invalid` for a malformed FQN or field name,
 * `leyyo.core.asl.render-pii` for a field marked both `render` and `pii`.
 */
export function defineAslRules<T>(fqn: string, schema: AslSchema<T>): AslRuleSet<T> {
  if (!isValidFqn(fqn)) {
    throw new DeveloperError('leyyo.core.fqn.invalid', `Invalid FQN "${fqn}"`, {
      fqn,
      hint: 'A rule set and its fields are keyed by FQN (dot-separated identifier segments), so rule sets of different packages never collide.',
      fix: "Use dotted identifier segments: defineAslRules<SalesCtx>('com.acme.sales.Ctx', { ... }).",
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
      return { name, token: token<unknown>(`${fqn}.${name}`), rule };
    },
  );
  const byName = new Map(fields.map((f) => [f.name, f]));
  /** Checks a value against the rules of its field and casts it; writes nothing. */
  const check = (name: string, value: unknown): { field: AslField; value: unknown } => {
    const where = `${fqn}.${name}`;
    const field = byName.get(name);
    if (field === undefined) {
      throw new DeveloperError('leyyo.core.asl.unknown-field', `${where} is not defined`, {
        key: where,
        hint: 'A rule set takes only the fields of its schema, each with its type and rules.',
        fix: `Add ${name} to the schema of defineAslRules('${fqn}', { ... }), or check the field name.`,
      });
    }
    if (asl.kind === undefined) {
      throw new DeveloperError(
        'leyyo.core.asl.no-context',
        `set ${field.token.fqn} needs an active context (asl.run)`,
        {
          action: `set ${field.token.fqn}`,
          hint: 'The context lives in async local storage; outside asl.run(...) (or a handler call, which runs in one) there is none to use.',
          fix: `Set ${field.token.fqn} inside a unit of work: asl.run('app', () => ...) for startup code, or from a handler; in tests asl.$test({}, () => ...).`,
        },
      );
    }
    const kinds = field.rule.kinds;
    if (kinds !== undefined && !kinds.includes(asl.kind)) {
      throw new DeveloperError(
        'leyyo.core.asl.wrong-kind',
        `${where} can be set only in ${kinds.join(', ')} contexts, not in ${asl.kind}`,
        {
          key: where,
          kind: asl.kind,
          kinds,
          hint: 'The rule of the field lists the kinds of context it belongs to (its kinds); other contexts must not write it.',
          fix: `Set ${where} only in ${kinds.join(', ')} contexts, or add '${asl.kind}' to the kinds of ${name} in defineAslRules('${fqn}', { ... }).`,
        },
      );
    }
    if (asl.$leyyo.isFrozen(field.token)) {
      throw new DeveloperError(
        'leyyo.core.asl.set-once',
        `${field.token.fqn} can be set only once in a context`,
        {
          key: field.token.fqn,
          hint: 'The field has setOnce in its rule, so the first value of a context stays (e.g. a tenant or the caller identity).',
          fix: `Set ${field.token.fqn} once, where the call starts; nested work that needs another value runs in its own context (asl.fork(kind, () => ...)), or drop setOnce from its rule.`,
        },
      );
    }
    try {
      return { field, value: value === undefined ? undefined : cast(value, field.rule.type) };
    } catch (e) {
      throw DeveloperError.from(e, `${where} got a value that does not fit its type`, {
        $code: 'leyyo.core.asl.invalid-value',
        key: where,
        hint: 'A field is cast to the type of its rule when it is set; this value cannot be cast to it.',
        fix: `Pass a value of the type of ${where} (see its rule in defineAslRules('${fqn}', { ... })), or change the type of ${name} there.`,
      });
    }
  };
  const write = (field: AslField, value: unknown): void => {
    asl.set(field.token, value);
    if (field.rule.setOnce === true) {
      asl.$leyyo.freeze(field.token);
    }
  };
  const set: AslRuleSetBase<T> = {
    fqn,
    tokens: Object.freeze(Object.fromEntries(fields.map((f) => [f.name, f.token]))) as never,
    fields: Object.freeze(fields),
    set(name, value) {
      const checked = check(name, value);
      write(checked.field, checked.value);
    },
    setAll(values) {
      const checked = Object.entries(values).map(([name, value]) => check(name, value));
      for (const item of checked) {
        write(item.field, item.value);
      }
    },
  };
  for (const field of fields) {
    Object.defineProperty(set, field.name, {
      enumerable: true,
      get: () => (asl.has(field.token) ? asl.find(field.token) : field.rule.default),
    });
  }
  setFqn(set, fqn);
  for (const field of fields) {
    if (field.rule.pii === true) {
      asl.$leyyo.markPii(field.token);
    }
  }
  ruleSets.push(set);
  stereotypes.$leyyo.mark(set, 'asl');
  return Object.freeze(set) as AslRuleSet<T>;
}

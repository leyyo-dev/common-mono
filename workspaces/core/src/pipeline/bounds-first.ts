import type { FieldInfo, WalkContext } from '../types/walk.ts';
import type { FieldSpec, FieldValidator } from './rules.ts';
import { scopeNodeOf } from './scope.ts';

/** The bounds that a pattern rule of a field waits for. */
interface PatternBounds {
  /** On the whole value: broken, the pattern runs on no part of it. */
  readonly whole: readonly FieldValidator[];
  /** On the same part as the pattern (`MaxLength.items` for `Matches.items`). */
  readonly part: readonly FieldValidator[];
}

/**
 * Which rules of a field wait for its length and size rules: a pattern may take a time that grows
 * with the square of the text or worse, so it never runs on a text its field refuses for its
 * length, whatever the order the rules are written in.
 */
export interface BoundsFirst {
  /** The bounds each pattern rule of a field waits for; `undefined` when none does. */
  of(spec: FieldSpec, field: FieldInfo): ReadonlyMap<FieldValidator, PatternBounds> | undefined;
  /**
   * Whether `part` breaks one of the bounds. A bound is a rule of the field and is told on its own,
   * so what stops a pattern always refuses the value.
   */
  isBroken(
    bounds: readonly FieldValidator[],
    part: unknown,
    field: FieldInfo,
    ctx: WalkContext,
  ): boolean;
}

/** The pattern rules of a `@leyyo/rule-validator` that does not say `runsPattern` yet. */
const PATTERN_RULES: ReadonlySet<string> = new Set(['leyyo.rule.Matches', 'leyyo.rule.NotMatch']);

/** The rules that check nothing but a length or a size, whatever type they stand on. */
const BOUND_RULES: ReadonlySet<string> = new Set([
  'leyyo.rule.MinLength',
  'leyyo.rule.MaxLength',
  'leyyo.rule.BetweenLength',
  'leyyo.rule.MinItems',
  'leyyo.rule.MaxItems',
]);

/** The JSON Schema keywords of a bound; the size they limit is read by `sizeOf`. */
const LOWER = ['minLength', 'minItems', 'minProperties'] as const;
const UPPER = ['maxLength', 'maxItems', 'maxProperties'] as const;

type Schema = Readonly<Record<string, unknown>>;

class BoundsFirstImpl implements BoundsFirst {
  private readonly _plans = new WeakMap<
    FieldSpec,
    ReadonlyMap<FieldValidator, PatternBounds> | null
  >();

  of(spec: FieldSpec, field: FieldInfo): ReadonlyMap<FieldValidator, PatternBounds> | undefined {
    if (spec.validators.length < 2) {
      return undefined;
    }
    let plan = this._plans.get(spec);
    if (plan === undefined) {
      plan = this._planOf(spec, field);
      this._plans.set(spec, plan);
    }
    return plan ?? undefined;
  }

  isBroken(
    bounds: readonly FieldValidator[],
    part: unknown,
    field: FieldInfo,
    ctx: WalkContext,
  ): boolean {
    if (part === undefined || part === null) {
      return false;
    }
    return bounds.some(
      (bound) =>
        bound.spec.check(part, bound.options, ctx) !== undefined &&
        // A rule with more than a bound (`PlainText`) may refuse a text of a good length.
        (BOUND_RULES.has(bound.spec.fqn) || this._isOutside(part, this._schemaOf(bound, field))),
    );
  }

  private _planOf(
    spec: FieldSpec,
    field: FieldInfo,
  ): ReadonlyMap<FieldValidator, PatternBounds> | null {
    const patterns = spec.validators.filter((v) => this._isPattern(v));
    if (patterns.length === 0) {
      return null;
    }
    // A pattern rule is never a bound: two rules that wait for each other would both stay untold.
    const bounds = spec.validators.filter((v) => !this._isPattern(v) && this._isBound(v, field));
    if (bounds.length === 0) {
      return null;
    }
    const whole = bounds.filter((v) => v.scope === 'self');
    return new Map(
      patterns.map((v) => [
        v,
        { whole, part: v.scope === 'self' ? [] : bounds.filter((b) => b.scope === v.scope) },
      ]),
    );
  }

  private _isPattern(validator: FieldValidator): boolean {
    return validator.spec.runsPattern === true || PATTERN_RULES.has(validator.spec.fqn);
  }

  private _isBound(validator: FieldValidator, field: FieldInfo): boolean {
    if (BOUND_RULES.has(validator.spec.fqn)) {
      return true;
    }
    const schema = this._schemaOf(validator, field);
    return [...LOWER, ...UPPER].some((key) => typeof schema[key] === 'number');
  }

  /** The JSON Schema part a rule gives for the value it sees; empty without one. */
  private _schemaOf(validator: FieldValidator, field: FieldInfo): Schema {
    try {
      const schema = validator.spec.properties?.['json-schema']?.(validator.options, {
        direction: 'input',
        owner: field.owner,
        field: field.name,
        scope: validator.scope,
        node: scopeNodeOf(field.node, validator.scope) ?? field.node,
      });
      return schema ?? {};
    } catch {
      // A property that fails is the document's problem; the rule itself still runs.
      return {};
    }
  }

  private _isOutside(part: unknown, schema: Schema): boolean {
    const size = sizeOf(part);
    if (size === undefined) {
      return false;
    }
    const isBelow = LOWER.some((key) => typeof schema[key] === 'number' && size < schema[key]);
    return isBelow || UPPER.some((key) => typeof schema[key] === 'number' && size > schema[key]);
  }
}

/** The length of a text or a list, the number of entries of a set, a map or an object. */
function sizeOf(value: unknown): number | undefined {
  if (typeof value === 'string' || Array.isArray(value)) {
    return value.length;
  }
  if (value instanceof Set || value instanceof Map) {
    return value.size;
  }
  return typeof value === 'object' && value !== null ? Object.keys(value).length : undefined;
}

/** Lets the length and size rules of a field stop its pattern rules. */
export const boundsFirst: BoundsFirst = new BoundsFirstImpl();

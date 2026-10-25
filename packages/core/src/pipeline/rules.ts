import { DeveloperError } from '../errors/base.error.ts';
import type { ErrorParams } from '../errors/types.ts';
import type { LazyRef } from '../di/token.ts';
import { isLazyRef } from '../di/token.ts';
import { builtin } from '../registry/builtins.ts';
import {
  registry,
  type AnyClass,
  type DecoratorDef,
  type DecoratorEntry,
} from '../registry/registry.ts';
import { toNode, type TypeInput } from '../types/cast.ts';
import type { TypeNode } from '../types/node.ts';
import type { WalkContext } from '../types/walk.ts';

/** The type of a field: an expression, a tree, a class or a lazy reference to a class. */
export type FieldType = TypeInput | LazyRef<AnyClass>;

/** Options of `@Field`. */
export interface FieldOptions {
  readonly type: FieldType;
}

/** Options of `@Dto`. */
export interface DtoOptions {
  /** What happens to input fields the class does not declare: `strip` (default) or `reject`. */
  readonly extra?: 'strip' | 'reject';
}

/**
 * When a pipe runs: on the raw input value (`beforeCast`), on the cast value before or after the
 * validators, on the way out (`response`), or on the copy written to logs and errors (`log`).
 */
export type PipeMode = 'beforeCast' | 'beforeValidate' | 'afterValidate' | 'response' | 'log';

/** Returned by a pipe to drop the field from its output (e.g. PII in logs). */
export const REMOVE: unique symbol = Symbol('leyyo.core.pipe.remove') as never;

/** Specification of a validator, passed to `defineValidator`. */
export interface ValidatorSpec<O> {
  /** FQN of the validator; also the code and the i18n key of its violations. */
  readonly fqn: string;
  /** Message of a violation; `{{param}}` refers to the params `check` returns. */
  readonly message: string;
  /**
   * Checks a value; returns `undefined` when it passes, otherwise the params of the violation
   * (e.g. `{ min: 3 }`). Never throws.
   */
  readonly check: (value: unknown, options: O, ctx: WalkContext) => ErrorParams | undefined;
  /** Also checks `undefined` and `null` (e.g. a required rule); other validators skip them. */
  readonly runOnEmpty?: boolean;
}

/** Specification of a pipe, passed to `definePipe`. */
export interface PipeSpec<O> {
  readonly fqn: string;
  readonly mode: PipeMode;
  /**
   * Returns the changed value, or the value as it is when it does not apply. Idempotent; never
   * throws. `REMOVE` drops the field (only in `response` and `log` modes).
   */
  readonly transform: (value: unknown, options: O, ctx: RuleContext) => unknown;
}

/** What a pipe knows about where it runs. */
export interface RuleContext {
  readonly mode: PipeMode;
  /** The DTO class and field the value belongs to. */
  readonly owner: AnyClass;
  readonly field: string;
  /** The declared type of the field. */
  readonly node: TypeNode;
}

/** A validator of a field, ready to run. */
export interface FieldValidator {
  readonly spec: ValidatorSpec<unknown>;
  readonly options: unknown;
}

/** A pipe of a field, ready to run. */
export interface FieldPipe {
  readonly spec: PipeSpec<unknown>;
  readonly options: unknown;
}

/** Everything known about one field of a DTO class. */
export interface FieldSpec {
  readonly name: string;
  readonly node: TypeNode;
  readonly validators: readonly FieldValidator[];
  readonly pipes: ReadonlyMap<PipeMode, readonly FieldPipe[]>;
}

const fieldDef = builtin('leyyo.core.Field', () =>
  registry.define<FieldOptions>({
    fqn: 'leyyo.core.Field',
    targets: ['field'],
    category: 'field',
    onDecorate(_options, context) {
      if (context.kind === 'field' && (context.private || context.static)) {
        throw new DeveloperError(
          'leyyo.core.dto.invalid-field',
          `@Field must be on a public instance field: ${String(context.name)}`,
          { member: String(context.name) },
        );
      }
    },
  }),
);

const dtoDef = builtin('leyyo.core.Dto', () =>
  registry.define<DtoOptions | undefined>({ fqn: 'leyyo.core.Dto', targets: ['class'] }),
);

/**
 * Declares a field of a DTO class with its type, e.g. `@Field('integer') age!: number`,
 * `@Field(AddressDto) address!: AddressDto`. The type is required: there is no runtime type
 * information in standard decorators.
 */
export const Field = fieldDef.factory((type: FieldType) => fieldDef.decorate({ type }));

/** Options of a DTO class; a class with `@Field`s is a DTO also without it. */
export const Dto = dtoDef.factory((options?: DtoOptions) => dtoDef.decorate(options));

const validators = new Map<DecoratorDef<unknown>, ValidatorSpec<unknown>>();
const pipes = new Map<DecoratorDef<unknown>, PipeSpec<unknown>>();

/**
 * Defines a validator decorator for DTO fields, e.g.
 * `const MinLength = defineValidator<number>({ fqn, message, check })`, used as `@MinLength(3)`.
 */
export function defineValidator<O = undefined>(spec: ValidatorSpec<O>) {
  const def = builtin(spec.fqn, () =>
    registry.define<O>({ fqn: spec.fqn, targets: ['field'], category: 'validator' }),
  );
  validators.set(def as DecoratorDef<unknown>, spec as ValidatorSpec<unknown>);
  return def.factory((...args: undefined extends O ? [options?: O] : [options: O]) =>
    def.decorate(...args),
  );
}

/** Defines a pipe decorator for DTO fields; it runs in the mode of its definition. */
export function definePipe<O = undefined>(spec: PipeSpec<O>) {
  const def = builtin(spec.fqn, () =>
    registry.define<O>({ fqn: spec.fqn, targets: ['field'], category: 'pipe' }),
  );
  pipes.set(def as DecoratorDef<unknown>, spec as PipeSpec<unknown>);
  return def.factory((...args: undefined extends O ? [options?: O] : [options: O]) =>
    def.decorate(...args),
  );
}

const fieldCache = new WeakMap<AnyClass, readonly FieldSpec[]>();

/** Options of `@Dto` of the class (inherited ones included). */
export function dtoOptionsOf(cls: AnyClass): DtoOptions {
  const [entry] = registry.decoratorsOf(cls, { def: dtoDef });
  return (entry?.options as DtoOptions | undefined) ?? {};
}

/** Whether the class declares (or inherits) `@Field`s. */
export function isDto(cls: AnyClass): boolean {
  return registry.decoratorsOf(cls, { def: fieldDef }).length > 0;
}

/**
 * The fields of a DTO class with their types and rules, in declaration order. A field's rules
 * run in the order they are written.
 */
export function fieldsOf(cls: AnyClass): readonly FieldSpec[] {
  let fields = fieldCache.get(cls);
  if (fields === undefined) {
    const entries = registry.decoratorsOf(cls);
    fields = entries.flatMap((e) =>
      e.def.isA(fieldDef) && e.member !== undefined ? [buildField(e.member, e, entries)] : [],
    );
    fieldCache.set(cls, fields);
  }
  return fields;
}

function buildField(
  name: string,
  field: DecoratorEntry,
  entries: readonly DecoratorEntry[],
): FieldSpec {
  // TC39 applies the decorators of a member bottom-up; reversing gives the written order.
  const own = entries.filter((e) => e.member === name && e.kind === 'field').reverse();
  const fieldValidators: FieldValidator[] = [];
  const fieldPipes = new Map<PipeMode, FieldPipe[]>();
  for (const entry of own) {
    const validator = specOf(validators, entry);
    if (validator !== undefined) {
      fieldValidators.push({ spec: validator, options: entry.options });
    }
    const pipe = specOf(pipes, entry);
    if (pipe !== undefined) {
      fieldPipes.set(pipe.mode, [
        ...(fieldPipes.get(pipe.mode) ?? []),
        { spec: pipe, options: entry.options },
      ]);
    }
  }
  const type = (field.options as FieldOptions).type;
  return {
    name,
    get node(): TypeNode {
      return toNode(isLazyRef(type) ? type.get() : type);
    },
    validators: fieldValidators,
    pipes: fieldPipes,
  };
}

/** The spec of the entry's definition, or of the definition it is an alias of. */
function specOf<S>(
  map: ReadonlyMap<DecoratorDef<unknown>, S>,
  entry: DecoratorEntry,
): S | undefined {
  for (
    let def: DecoratorDef<unknown> | undefined = entry.def;
    def !== undefined;
    def = def.parent
  ) {
    const spec = map.get(def);
    if (spec !== undefined) {
      return spec;
    }
  }
  return undefined;
}

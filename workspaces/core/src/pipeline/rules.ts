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
  type UniversalDecorator,
} from '../registry/registry.ts';
import { toNode, type TypeInput } from '../types/cast.ts';
import { ruleSets, type RuleSet, type RuleSetKind, type RuleSetRef } from './rule-set.ts';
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
  /**
   * Type parameters of a generic DTO, e.g. `['T']`: its fields use them (`@Field('T[]')`) and
   * every use gives their types (`'com.acme.Page<com.acme.OrderDto>'`, `generic(Page, OrderDto)`).
   */
  readonly params?: readonly string[];
  /**
   * Types of type parameters of a parent class, for a subclass that fixes them:
   * `@Dto({ bind: { T: OrderDto } }) class OrderPage extends Page<OrderDto> {}`.
   */
  readonly bind?: Readonly<Record<string, TypeInput>>;
}

/** The type parameters of a DTO class still to be given, and the ones its classes fixed. */
export interface DtoGenerics {
  /** Given at every use, in this order. */
  readonly params: readonly string[];
  /** Fixed by `bind` of the class or a parent class (the nearest wins). */
  readonly bound: ReadonlyMap<string, TypeNode>;
}

const TYPE_PARAM = /^[A-Z][A-Za-z0-9]*$/;

/**
 * When a pipe runs: on the raw input value (`beforeCast`), on the cast value before or after the
 * validators, on the way out (`response`), or on the copy written to logs and errors (`log`).
 */
export type PipeMode = 'beforeCast' | 'beforeValidate' | 'afterValidate' | 'response' | 'log';

/** Returned by a pipe to drop the field from its output (e.g. PII in logs). */
export const REMOVE: unique symbol = Symbol('leyyo.core.pipe.remove') as never;

/** Specification of a validator, passed to `defineValidator`. */
export interface ValidatorSpec<O> {
  /** FQN of the validator; also the i18n key of its violations. */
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
  /**
   * Checks the options where the decorator is used, so a wrong use (`@MinLength(-1)`) fails when
   * the class is defined; throws a `DeveloperError`.
   */
  readonly validate?: (options: O) => void;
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
  /** Checks the options where the decorator is used, like `ValidatorSpec.validate`. */
  readonly validate?: (options: O) => void;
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

/** Keys of a rule set given to a field (`@Expose`, `@Groups`); `set` is undefined for unbound keys. */
export interface FieldKeys {
  readonly set: RuleSet | undefined;
  readonly keys: readonly string[];
}

/** Decides from the whole input object whether a field's validators run. */
export type ValidateIfFn = (input: Readonly<Record<string, unknown>>) => boolean;

/** Everything known about one field of a DTO class. */
export interface FieldSpec {
  readonly name: string;
  readonly node: TypeNode;
  readonly validators: readonly FieldValidator[];
  readonly pipes: ReadonlyMap<PipeMode, readonly FieldPipe[]>;
  /** Views the field is sent in; `undefined`: every view. */
  readonly expose: FieldKeys | undefined;
  /** Never sent out (responses and logs); still read from input. */
  readonly exclude: boolean;
  /** Validation groups its validators run in; `undefined`: always. */
  readonly groups: FieldKeys | undefined;
  readonly validateIf: ValidateIfFn | undefined;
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
  registry.define<DtoOptions | undefined>({
    fqn: 'leyyo.core.Dto',
    targets: ['class'],
    validate: (options) => {
      const params = options?.params ?? [];
      const bad = params.filter((p, index) => !TYPE_PARAM.test(p) || params.indexOf(p) !== index);
      if (bad.length > 0) {
        throw new DeveloperError(
          'leyyo.core.dto.invalid-param',
          `Type parameters must be unique PascalCase names such as T or TItem: ${bad.join(', ')}`,
          { params: bad },
        );
      }
    },
  }),
);

/**
 * Declares a field of a DTO class with its type, e.g. `@Field('integer') age!: number`,
 * `@Field(AddressDto) address!: AddressDto`. The type is required: there is no runtime type
 * information in standard decorators.
 */
export const Field = fieldDef.factory((type: FieldType) => fieldDef.decorate({ type }));

/** Options of a DTO class; a class with `@Field`s is a DTO also without it. */
export const Dto = dtoDef.factory((options?: DtoOptions) => dtoDef.decorate(options));

interface KeysOptions {
  readonly ref: RuleSetRef;
  readonly keys: readonly string[];
}

const exposeDef = builtin('leyyo.core.Expose', () =>
  registry.define<KeysOptions>({ fqn: 'leyyo.core.Expose', targets: ['field'], tags: ['view'] }),
);
const excludeDef = builtin('leyyo.core.Exclude', () =>
  registry.define({ fqn: 'leyyo.core.Exclude', targets: ['field'], tags: ['view'] }),
);
const groupsDef = builtin('leyyo.core.Groups', () =>
  registry.define<KeysOptions>({ fqn: 'leyyo.core.Groups', targets: ['field'], tags: ['group'] }),
);
const validateIfDef = builtin('leyyo.core.ValidateIf', () =>
  registry.define<ValidateIfFn>({
    fqn: 'leyyo.core.ValidateIf',
    targets: ['field'],
    tags: ['group'],
  }),
);

function keysDecorator(def: typeof exposeDef) {
  function decorator<T extends string>(set: RuleSet<T>, ...keys: T[]): UniversalDecorator;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- optional generic narrows the keys of a set named by FQN
  function decorator<T extends string = string>(fqn: string, ...keys: T[]): UniversalDecorator;
  function decorator(isDefault: true, ...keys: string[]): UniversalDecorator;
  function decorator(isBound: false, ...keys: string[]): UniversalDecorator;
  function decorator(ref: RuleSetRef, ...keys: string[]): UniversalDecorator {
    if (keys.length === 0) {
      throw new DeveloperError(
        'leyyo.core.rule-set.no-keys',
        `@${def.fqn} needs at least one key`,
        {
          decorator: def.fqn,
        },
      );
    }
    return def.decorate({ ref, keys });
  }
  return decorator;
}

/**
 * Sends the field only in the given views: `@Expose(UserView, 'admin')`, by the set's FQN, the
 * default set (`true`) or unchecked keys (`false`). Fields without it are sent in every view.
 */
export const Expose = exposeDef.factory(keysDecorator(exposeDef));

/** Never sends the field out (responses and logs); it is still read from input. */
export const Exclude = excludeDef.factory(() => excludeDef.decorate());

/**
 * Runs the field's validators only in the given validation groups: `@Groups(Step, 'create')`,
 * by FQN, the default set (`true`) or unchecked keys (`false`). The cast always runs.
 */
export const Groups = groupsDef.factory(keysDecorator(groupsDef));

/** Runs the field's validators only when `fn` returns true for the whole input object. */
export const ValidateIf = validateIfDef.factory((fn: ValidateIfFn) => validateIfDef.decorate(fn));

const validators = new Map<DecoratorDef<unknown>, ValidatorSpec<unknown>>();
const pipes = new Map<DecoratorDef<unknown>, PipeSpec<unknown>>();

/**
 * Defines a validator decorator for DTO fields, e.g.
 * `const MinLength = defineValidator<number>({ fqn, message, check })`, used as `@MinLength(3)`.
 */
export function defineValidator<O = undefined>(spec: ValidatorSpec<O>) {
  const def = builtin(spec.fqn, () =>
    registry.define<O>({
      fqn: spec.fqn,
      targets: ['field'],
      category: 'validator',
      ...(spec.validate === undefined ? {} : { validate: spec.validate }),
    }),
  );
  validators.set(def as DecoratorDef<unknown>, spec as ValidatorSpec<unknown>);
  return def.factory((...args: undefined extends O ? [options?: O] : [options: O]) =>
    def.decorate(...args),
  );
}

/** Defines a pipe decorator for DTO fields; it runs in the mode of its definition. */
export function definePipe<O = undefined>(spec: PipeSpec<O>) {
  const def = builtin(spec.fqn, () =>
    registry.define<O>({
      fqn: spec.fqn,
      targets: ['field'],
      category: 'pipe',
      ...(spec.validate === undefined ? {} : { validate: spec.validate }),
    }),
  );
  pipes.set(def as DecoratorDef<unknown>, spec as PipeSpec<unknown>);
  return def.factory((...args: undefined extends O ? [options?: O] : [options: O]) =>
    def.decorate(...args),
  );
}

const fieldCache = new WeakMap<AnyClass, readonly FieldSpec[]>();
/** Fields of classes made by mapped types (`PartialType`...), which carry no decorators. */
const mappedFields = new WeakMap<AnyClass, () => readonly FieldSpec[]>();

/**
 * Gives a class made by a mapped type its fields.
 * @internal
 */
export function setMappedFields(cls: AnyClass, fields: () => readonly FieldSpec[]): void {
  mappedFields.set(cls, fields);
}

/** The mapped fields of the class or of its nearest mapped ancestor. */
function inheritedMappedFields(cls: AnyClass): readonly FieldSpec[] {
  for (
    let c: unknown = cls;
    typeof c === 'function' && c !== Function.prototype;
    c = Object.getPrototypeOf(c)
  ) {
    const fields = mappedFields.get(c as AnyClass);
    if (fields !== undefined) {
      return fields();
    }
  }
  return [];
}

/** Options of `@Dto` of the class (inherited ones included). */
export function dtoOptionsOf(cls: AnyClass): DtoOptions {
  const [entry] = registry.decoratorsOf(cls, { def: dtoDef });
  return (entry?.options as DtoOptions | undefined) ?? {};
}

/** Classes made by mapped types, with the classes they were made from. */
const mappedBases = new WeakMap<AnyClass, readonly AnyClass[]>();

/**
 * Notes the classes a mapped type was made from; it takes their type parameters.
 * @internal
 */
export function setMappedBases(cls: AnyClass, bases: readonly AnyClass[]): void {
  mappedBases.set(cls, bases);
}

/**
 * The type parameters of a DTO class: those of the nearest class (or mapped base) that declares
 * `params`, without the ones fixed by `bind` on the way.
 */
export function genericsOf(cls: AnyClass): DtoGenerics {
  const bound = new Map<string, TypeNode>();
  for (
    let c: unknown = cls;
    typeof c === 'function' && c !== Function.prototype;
    c = Object.getPrototypeOf(c)
  ) {
    const own = registry.decoratorsOf(c as AnyClass, { def: dtoDef })[0]?.options as
      DtoOptions | undefined;
    for (const [name, type] of Object.entries(own?.bind ?? {})) {
      if (!bound.has(name)) {
        bound.set(name, toNode(type));
      }
    }
    const bases = mappedBases.get(c as AnyClass);
    if (own?.params === undefined && bases !== undefined) {
      // A mapped type takes the parameters still open in its bases, and what they fixed.
      const generics = bases.map((base) => genericsOf(base));
      for (const [name, node] of generics.flatMap((g) => [...g.bound])) {
        if (!bound.has(name)) {
          bound.set(name, node);
        }
      }
      const params = [...new Set(generics.flatMap((g) => g.params))];
      return { params: params.filter((p) => !bound.has(p)), bound };
    }
    if (own?.params !== undefined) {
      return { params: own.params.filter((p) => !bound.has(p)), bound };
    }
  }
  return { params: [], bound };
}

/** Whether the class declares (or inherits, also from a mapped type) `@Field`s. */
export function isDto(cls: AnyClass): boolean {
  return fieldsOf(cls).length > 0;
}

/**
 * The fields of a DTO class with their types and rules, in declaration order. A field's rules
 * run in the order they are written.
 */
export function fieldsOf(cls: AnyClass): readonly FieldSpec[] {
  let fields = fieldCache.get(cls);
  if (fields === undefined) {
    const entries = registry.decoratorsOf(cls);
    const own = entries.flatMap((e) =>
      e.def.isA(fieldDef) && e.member !== undefined ? [buildField(cls, e.member, e, entries)] : [],
    );
    const ownNames = new Set(own.map((f) => f.name));
    fields = [...inheritedMappedFields(cls).filter((f) => !ownNames.has(f.name)), ...own];
    fieldCache.set(cls, fields);
  }
  return fields;
}

function buildField(
  cls: AnyClass,
  name: string,
  field: DecoratorEntry,
  entries: readonly DecoratorEntry[],
): FieldSpec {
  const where = `${cls.name}.${name}`;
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
  const optionOf = <O>(def: DecoratorDef<O>): O | undefined =>
    own.find((e) => e.def.isA(def))?.options as O | undefined;
  const keysOf = (def: DecoratorDef<KeysOptions>, kind: RuleSetKind): FieldKeys | undefined => {
    const options = optionOf(def);
    if (options === undefined) {
      return undefined;
    }
    const set = ruleSets.resolve(kind, options.ref, where);
    if (set === undefined) {
      ruleSets.noteUnbound(where);
    } else {
      set.check(options.keys, where);
    }
    return { set, keys: options.keys };
  };
  return {
    name,
    get node(): TypeNode {
      return toNode(isLazyRef(type) ? type.get() : type);
    },
    validators: fieldValidators,
    pipes: fieldPipes,
    expose: keysOf(exposeDef, 'view'),
    exclude: own.some((e) => e.def.isA(excludeDef)),
    groups: keysOf(groupsDef, 'group'),
    validateIf: optionOf(validateIfDef),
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

import { stereotypes } from '../registry/stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { developerWhere } from '../errors/developer-where.ts';
import type { ErrorParams } from '../errors/types.ts';
import type { LazyRef } from '../di/token.ts';
import { isLazyRef } from '../di/token.ts';
import { builtin } from '../registry/builtins.ts';
import {
  registry,
  type AnyClass,
  type DecoratorFactory,
  type Derivation,
  type DecoratorDef,
  type DecoratorEntry,
  type UniversalDecorator,
} from '../registry/registry.ts';
import { toNode, type TypeInput } from '../types/cast.ts';
import { parseFieldType, parseType } from '../types/parser.ts';
import { TypeSyntaxError } from '../types/type-syntax.error.ts';
import { BUILTIN_TYPES } from '../types/builtins.ts';
import {
  resolveType,
  setFormatTypeProvider,
  setShapeClassProvider,
} from '../types/type-registry.ts';
import { peekFqn, setFqn } from '../registry/fqn.ts';
import { typeRecords, type TypeRecord, type TypeRecordField } from './type-records.ts';
import { unionMembers } from '../types/union-members.ts';
import { recordFields } from './record-fields.ts';
import { ruleRelations, type RuleCover } from './rule-relations.ts';
import type { ExtraMode } from './extra-mode.ts';
import { classOfNode } from '../types/type-registry.ts';
import { ruleSets, type RuleSet, type RuleSetKind, type RuleSetRef } from './rule-set.ts';
import { contractNames } from '../types/contract-names.ts';
import type { TypeNode } from '../types/node.ts';
import {
  FAILED,
  type TypeDef,
  type TypeProperty,
  type TypePropertyContext,
  type Visited,
  type WalkContext,
} from '../types/walk.ts';
import { RuleViolationError } from './rule-violation.error.ts';
import { dynamicOptions } from './dynamic.ts';
import { scopeNodeOf, type RuleScope } from './scope.ts';

/** The type of a field: an expression, a tree, a class or a lazy reference to a class. */
export type FieldType = TypeInput | LazyRef<AnyClass>;

/** Options of `@Field`. */
export interface FieldOptions {
  readonly type: FieldType;
}

/** Options of `@Dto`. */
export interface DtoOptions {
  /**
   * What happens to input fields the class does not declare: `strip` (drop them, with a `warn` log
   * of their keys), `allow` (keep them as they came) or `reject` (an error); the application's
   * `INPUT_EXTRA` by default.
   */
  readonly extra?: ExtraMode;
  /**
   * Type parameters of a generic DTO, e.g. `['T']`: its fields use them (`@Field('T[]')`) and
   * every use gives their types (`'velo.Page<velo.OrderDto>'`, `generic(Page, OrderDto)`).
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

/** What a named property of a validator or pipe knows about the field it is used on. */
export interface RulePropertyContext extends TypePropertyContext {
  /** The DTO class and field the rule is used on. */
  readonly owner: AnyClass;
  readonly field: string;
  /** What the rule applies to. */
  readonly scope: RuleScope;
  /** The type the rule sees: the field's type, or its item, key or value type for a scope. */
  readonly node: TypeNode;
}

/**
 * A named property of a validator or pipe for another tool, e.g. its part of the JSON Schema
 * (`json-schema`): `{ minLength: 3 }` for `MinLength(3)`. `undefined` when it adds nothing.
 */
export type RuleProperty<O> = (
  options: O,
  ctx: RulePropertyContext,
) => Readonly<Record<string, unknown>> | undefined;

/**
 * The JavaScript type of a format's values. On the wire (JSON) a `date` is an ISO 8601 text in
 * UTC and a `bigint` a decimal text, since JSON has no bigint; the others are sent as they are.
 * @see ISO 8601
 * @see RFC 8259 6
 */
export type FormatPrimitive = 'string' | 'number' | 'boolean' | 'bigint' | 'date';

/** A GraphQL scalar a format names for itself: `scalar Email @specifiedBy(url: "...")`. */
export interface FormatScalar {
  /** The scalar's name, a GraphQL name in PascalCase (`Email`). */
  readonly name: string;
  /** The URL of the scalar's specification, given as `@specifiedBy(url:)`. */
  readonly specifiedBy?: string;
  /** The scalar's description; the validator's message otherwise. */
  readonly description?: string;
}

/** What a format type is: its validator's FQN, its primitive and its own scalar. */
export interface FormatInfo {
  readonly fqn: string;
  readonly primitive: FormatPrimitive;
  readonly scalar?: FormatScalar;
}

/** Specification of a validator, passed to `defineValidator`. */
export interface ValidatorSpec<O, K extends RuleTarget = 'field'> {
  /** FQN of the validator; also the i18n key of its violations. */
  readonly fqn: string;
  /** Message of a violation; `{{param}}` refers to the params `check` returns. */
  readonly message: string;
  /**
   * Messages of the cases that read differently, by the `$variant` the check returns (a range
   * open on one side: `{ 'at-least': 'Must be an integer of at least {{min}}' }`). Their texts
   * are keyed `<validator>#<variant>` (`Integer#at-least`); without one the plain message is used.
   */
  readonly variants?: Readonly<Record<string, string>>;
  /**
   * Checks a value; returns `undefined` when it passes, otherwise the params of the violation
   * (e.g. `{ min: 3 }`). Never throws.
   */
  readonly check: (value: unknown, options: O, ctx: WalkContext) => ErrorParams | undefined;
  /** Also checks `undefined` and `null` (e.g. a required rule); other validators skip them. */
  readonly runOnEmpty?: boolean;
  /**
   * It runs a regular expression whose time may grow faster than the text (`Matches`). On a field
   * it is skipped for a value that a length or size rule of the field refuses (`MaxLength`, or a
   * rule with a `maxLength` in its `json-schema`), in whatever order they are written.
   */
  readonly runsPattern?: boolean;
  /**
   * Checks the options when the decorator factory is called (`MinLength(-1)`), so a wrong use
   * fails as the class is defined; throws a `DeveloperError`.
   */
  readonly validate?: (options: O) => void;
  /**
   * The scopes it may be used in; every scope by default. `self` is `MinLength(3)`, the others
   * `MinLength.items(3)`, `.keys(3)`, `.values(3)`; another use fails as the class is defined.
   */
  readonly scopes?: readonly RuleScope[];
  /**
   * Where the validator may be written: on a field (the default) and, for one that checks a whole
   * object (`RequiresAny`), on a class too; then it checks the input object of the DTO after its
   * fields.
   */
  readonly targets?: readonly K[];
  /**
   * The primitive a format type of this validator casts to (`leyyo.rule.IsIban` → `string`,
   * `leyyo.core.Port` → `number`): the JavaScript type of its values, and through it their wire
   * form (`docs/type-reflection.md`, "Wire form"). Required on a validator that can be a format
   * type (given to `defineFormat`, or named as a type in a type expression or a type record):
   * there is no default, so naming one without it is a `DeveloperError`
   * (`leyyo.core.format.no-primitive`). A validator that only sits on a field of a known type
   * (`IsTrimmed`, `MaxLength`) needs none.
   */
  readonly primitive?: FormatPrimitive;
  /**
   * The GraphQL scalar of the format type, when it has one of its own (`Email`): read by
   * `@leyyo/graphql`, which otherwise gives the scalar of the primitive. Needs a `primitive`.
   */
  readonly scalar?: FormatScalar;
  /**
   * The FQN of the pipe that turns a value into the canonical form this validator checks, for a
   * format that has one (`leyyo.rule.ToIban` of `leyyo.rule.IsIban`). A format type of the
   * validator implies the pipe, then the validator (`docs/type-reflection.md`).
   */
  readonly canonical?: string;
  /**
   * How a value it checks is masked when it is personal data, by the default mask of `@Pii`:
   * `e***@mail.example` for an email (`piiMasker` has the common ones). A field of its format
   * type, or with this validator on it, is masked so; without it `@Pii` masks the whole value.
   * Never throws.
   */
  readonly mask?: (value: unknown) => unknown;
  /**
   * Named properties for other tools, by kebab-case name: `json-schema` (its part of the schema
   * of the type it sees), later `graphql`. Callers read them through `fieldsOf(cls)`.
   */
  readonly properties?: Readonly<Record<string, RuleProperty<O>>>;
  /**
   * What it covers, for the warnings on what a field says twice (`ruleRelations`): the rules it
   * applies already and the rule each option stands for (`PlainText`: `rules: ['leyyo.rule.Trim']`,
   * `options: { max: 'leyyo.rule.MaxLength' }`). Never changes what runs.
   */
  readonly covers?: RuleCover;
  /** The rules (formats) that cover this one already: `coveredBy: ['leyyo.core.PlainText']`. */
  readonly coveredBy?: readonly string[];
  /** The rules this one is the same as: `sameAs: ['leyyo.rule.Trim']`. */
  readonly sameAs?: readonly string[];
}

/** How one use of a pipe differs from its definition: `@Trim('both', { mode: 'response' })`. */
export interface PipeUse {
  /**
   * The mode this use runs in, one of the pipe's `modes`; its default mode without it. A use in
   * another mode is a rule of its own, so one field may carry the pipe once per mode.
   */
  readonly mode?: PipeMode;
}

/**
 * What `definePipe` takes: a pipe of one mode (`mode`), or of the modes a use may pick from
 * (`modes`, the first is its default).
 */
export type PipeInit<O> = Omit<PipeSpec<O>, 'mode' | 'modes'> &
  (
    | { readonly mode: PipeMode; readonly modes?: undefined }
    | { readonly modes: readonly [PipeMode, ...PipeMode[]]; readonly mode?: undefined }
  );

/** Specification of a pipe, as `definePipe` keeps it. */
export interface PipeSpec<O> {
  readonly fqn: string;
  /** The mode of a use that picks none: `mode` of the definition, or the first of its `modes`. */
  readonly mode: PipeMode;
  /** The modes a use may pick (`PipeUse.mode`), the default first; only `mode` for a pipe of one mode. */
  readonly modes: readonly PipeMode[];
  /**
   * Returns the changed value, or the value as it is when it does not apply. Idempotent; never
   * throws. `REMOVE` drops the field (only in `response` and `log` modes).
   */
  readonly transform: (value: unknown, options: O, ctx: RuleContext) => unknown;
  /** Checks the options when the decorator factory is called, like `ValidatorSpec.validate`. */
  readonly validate?: (options: O) => void;
  /**
   * The pipe fills a missing value with a default (`Integer<{ default: 10 }>`, a `@Default(10)`).
   * `PartialType` drops it, like the field initializers: a partial update (a PATCH) leaves a
   * field it was not sent out, never writes the default over the stored value.
   */
  readonly isDefault?: boolean;
  /** The scopes it may be used in, like `ValidatorSpec.scopes`. */
  readonly scopes?: readonly RuleScope[];
  /**
   * Named properties for other tools, like `ValidatorSpec.properties`. A pipe changes the shape
   * of a value only in its own direction (`beforeCast` input, `response` output); the property
   * looks at `ctx.direction`.
   */
  readonly properties?: Readonly<Record<string, RuleProperty<O>>>;
  /** What it covers, like `ValidatorSpec.covers`. */
  readonly covers?: RuleCover;
  /** The rules that cover this one already, like `ValidatorSpec.coveredBy`. */
  readonly coveredBy?: readonly string[];
  /** The rules this one is the same as, like `ValidatorSpec.sameAs`. */
  readonly sameAs?: readonly string[];
}

/** What a pipe knows about where it runs. */
export interface RuleContext {
  readonly mode: PipeMode;
  /** The DTO class and field the value belongs to. */
  readonly owner: AnyClass;
  readonly field: string;
  /** What the pipe applies to; it gets one item, key or value at a time outside `self`. */
  readonly scope: RuleScope;
  /** The type the pipe sees: the field's type, or its item, key or value type for a scope. */
  readonly node: TypeNode;
}

/** A validator of a field, ready to run. */
export interface FieldValidator {
  readonly spec: ValidatorSpec<unknown, RuleTarget>;
  readonly options: unknown;
  readonly scope: RuleScope;
}

/** A pipe of a field, ready to run. */
export interface FieldPipe {
  readonly spec: PipeSpec<unknown>;
  readonly options: unknown;
  readonly scope: RuleScope;
}

/** Keys of a rule set given to a field (`@Expose`, `@Groups`); `set` is undefined for unbound keys. */
export interface FieldKeys {
  readonly set: RuleSet | undefined;
  readonly keys: readonly string[];
}

/**
 * Decides from the whole object whether a field's validators run. It gets the object as cast
 * (types converted, defaults and pipes applied, undeclared and server-set input left out), never
 * the raw input, so a caller cannot shape a value to skip a check: `' company '` is `'company'`
 * here as in the handler, a date is a `Date`. It is asked only when every field cast; an object
 * with a wrong field reports that field and skips the conditional ones.
 */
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
  /** Set by the server (`@ServerSet`, `ServerSet<T>`): its input value is ignored. */
  readonly serverSet: boolean;
}

const fieldDef = builtin('leyyo.core.Field', () =>
  registry.define<FieldOptions, 'field'>({
    fqn: 'leyyo.core.Field',
    targets: ['field'],
    category: 'field',
    onDecorate(options, context) {
      if (typeof options.type === 'string') {
        // A type expression that does not parse is the developer's mistake: it fails as the
        // class is defined, never as a 400 to every caller (todo [133]). Only the syntax is
        // checked here; the names may be defined later and are resolved at the first use.
        try {
          parseFieldType(options.type);
        } catch (e) {
          if (!(e instanceof TypeSyntaxError)) {
            throw e;
          }
          throw new DeveloperError(
            'leyyo.core.dto.invalid-type',
            `@Field of ${String(context.name)} has a type expression that does not parse: ${e.message}`,
            {
              member: String(context.name),
              expression: options.type,
              column: e.params['column'],
              reason: e.params['reason'],
              cause: e,
              hint: 'A type expression is written like a TypeScript type: names, generics, unions, arrays, literals. The options of a format are an object argument of the whole type only, written as JSON values: leyyo.core.Integer<{ min: 18, default: 20 }>.',
              fix: `Correct the type of ${String(context.name)}; options of a format inside a union or another type go into the rule's decorator: @Field('leyyo.core.Integer | undefined') @Integer({ min: 18 }), @Field('List<leyyo.core.Integer>') @Integer.items({ min: 18 }).`,
            },
          );
        }
      }
      if (context.private || context.static) {
        throw new DeveloperError(
          'leyyo.core.dto.invalid-field',
          `@Field must be on a public instance field: ${String(context.name)}`,
          {
            member: String(context.name),
            hint: 'cast and check read and write fields from outside the class, which cannot reach private (#) or static fields.',
            fix: `Make ${String(context.name)} a public instance field (no #, no static), or remove @Field from it.`,
          },
        );
      }
    },
  }),
);

const dtoDef = builtin('leyyo.core.Dto', () =>
  registry.define<DtoOptions | undefined, 'class'>({
    fqn: 'leyyo.core.Dto',
    targets: ['class'],
    stereotype: 'dto',
    validate: (options) => {
      const params = options?.params ?? [];
      const bad = params.filter((p, index) => !TYPE_PARAM.test(p) || params.indexOf(p) !== index);
      if (bad.length > 0) {
        throw new DeveloperError(
          'leyyo.core.dto.invalid-param',
          `Type parameters must be unique PascalCase names such as T or TItem: ${bad.join(', ')}`,
          {
            params: bad,
            hint: 'A type parameter of @Dto names a slot that each use fills; it must be a unique PascalCase name.',
            fix: "List distinct PascalCase names: @Dto({ params: ['T'] }) or @Dto({ params: ['TItem', 'TKey'] }).",
          },
        );
      }
    },
  }),
);

/**
 * Declares a field of a DTO class with its type, e.g. `@Field('leyyo.core.Integer') age!: number`,
 * `@Field(AddressDto) address!: AddressDto`. Standard decorators carry no runtime type
 * information, so the type is written as an argument: `@Field()` is filled from the TypeScript
 * type by `leyyo fill`, and fails as the class is defined while it is still empty.
 */
export const Field = fieldDef.factory((type?: FieldType) => {
  if (type === undefined) {
    // Thrown when the decorator is applied, so the message names the field.
    const empty = (_value: unknown, context: { readonly name: string | symbol }): never => {
      const field = String(context.name);
      // The class is named when the stack names it (common-1748).
      const place = developerWhere.placeOf(field);
      throw new DeveloperError('leyyo.core.dto.no-type', `@Field() of ${place} has no type yet`, {
        field: place,
        hint: 'Standard decorators carry no runtime type information; @Field() is a placeholder that leyyo fill replaces with the TypeScript type of the field.',
        fix: `Run leyyo fill in the project, or write the TypeScript type of ${field} as the argument: @Field('string') for a string, @Field('number[]') for a list, @Field(AddressDto) for a DTO.`,
      });
    };
    return empty;
  }
  return fieldDef.decorate({ type });
});

/** Options of a DTO class; a class with `@Field`s is a DTO also without it. */
export const Dto = dtoDef.factory((options?: DtoOptions) => dtoDef.decorate(options));

const inferDef = builtin('leyyo.core.Infer', () =>
  registry.define({ fqn: 'leyyo.core.Infer', targets: ['class'], stereotype: 'dto' }),
);

/**
 * Takes the types of the class's fields from their TypeScript types, with no `@Field`: `leyyo extract`
 * writes them into `assets/leyyo/types.json` of the package, read at the first use of the class.
 * The class is a DTO; its public instance fields are its fields, its TypeScript type parameters
 * its `params`. A `@Field(type)` on a field still wins over the record. The class needs an FQN
 * (`@Fqn(FQN)`), the key of its record.
 */
export const Infer = inferDef.factory(() => inferDef.decorate());

const strictDef = builtin('leyyo.core.Strict', () =>
  registry.define({ fqn: 'leyyo.core.Strict', targets: ['class'] }),
);
const allowExtraDef = builtin('leyyo.core.AllowExtraProperties', () =>
  registry.define({ fqn: 'leyyo.core.AllowExtraProperties', targets: ['class'] }),
);
const serverSetDef = builtin('leyyo.core.ServerSet', () =>
  registry.define({ fqn: 'leyyo.core.ServerSet', targets: ['field'] }),
);

/** Refuses input fields the DTO does not declare; the same as `@Dto({ extra: 'reject' })`. */
export const Strict = strictDef.factory(() => strictDef.decorate());

/**
 * Keeps input fields the DTO does not declare, as they came and unchecked; the same as
 * `@Dto({ extra: 'allow' })`. For data passed on (metadata, a payload carried along), never for a
 * record that is written as it comes: it opens the door to mass assignment.
 */
export const AllowExtraProperties = allowExtraDef.factory(() => allowExtraDef.decorate());

/**
 * A field the server sets (`id`, `createdAt`): its input value is ignored, so a create and a read
 * DTO need no `Omit`; read-only in documents.
 */
export const ServerSet = serverSetDef.factory(() => serverSetDef.decorate());

/**
 * What the DTO does with undeclared input fields by its own word (`@Dto({ extra })`, `@Strict`,
 * `@AllowExtraProperties`, the marker of its record); `undefined` leaves it to the application.
 */
export function extraModeOf(cls: AnyClass): ExtraMode | undefined {
  const own = dtoOptionsOf(cls).extra;
  if (own !== undefined) {
    return own;
  }
  if (registry.decoratorsOf(cls, { def: strictDef }).length > 0) {
    return 'reject';
  }
  if (registry.decoratorsOf(cls, { def: allowExtraDef }).length > 0) {
    return 'allow';
  }
  const bases = mappedAncestorOf(cls)?.bases;
  if (bases !== undefined) {
    // A mapped type keeps the word of the classes it was made from: `PartialType` of a `@Strict`
    // DTO still rejects undeclared fields; of several, the strictest.
    const modes = bases.map((b) => extraModeOf(b));
    return modes.includes('reject')
      ? 'reject'
      : modes.includes('strip')
        ? 'strip'
        : modes.find((m) => m !== undefined);
  }
  return inferredRecordOf(cls)?.extra;
}

interface KeysOptions {
  readonly ref: RuleSetRef;
  readonly keys: readonly string[];
}

const exposeDef = builtin('leyyo.core.Expose', () =>
  registry.define<KeysOptions, 'field'>({
    fqn: 'leyyo.core.Expose',
    targets: ['field'],
    tags: ['view'],
  }),
);
const excludeDef = builtin('leyyo.core.Exclude', () =>
  registry.define({ fqn: 'leyyo.core.Exclude', targets: ['field'], tags: ['view'] }),
);
const groupsDef = builtin('leyyo.core.Groups', () =>
  registry.define<KeysOptions, 'field'>({
    fqn: 'leyyo.core.Groups',
    targets: ['field'],
    tags: ['group'],
  }),
);
const validateIfDef = builtin('leyyo.core.ValidateIf', () =>
  registry.define<ValidateIfFn, 'field'>({
    fqn: 'leyyo.core.ValidateIf',
    targets: ['field'],
    tags: ['group'],
  }),
);

function keysDecorator(def: typeof exposeDef) {
  function decorator<T extends string>(set: RuleSet<T>, ...keys: T[]): UniversalDecorator<'field'>;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- optional generic narrows the keys of a set named by FQN
  function decorator<T extends string = string>(
    fqn: string,
    ...keys: T[]
  ): UniversalDecorator<'field'>;
  function decorator(isDefault: true, ...keys: string[]): UniversalDecorator<'field'>;
  function decorator(isBound: false, ...keys: string[]): UniversalDecorator<'field'>;
  function decorator(ref: RuleSetRef, ...keys: string[]): UniversalDecorator<'field'> {
    if (keys.length === 0) {
      throw new DeveloperError(
        'leyyo.core.rule-set.no-keys',
        `@${def.fqn} needs at least one key`,
        {
          decorator: def.fqn,
          hint: 'The keys say in which views or groups the field takes part; with none it would take part in none.',
          fix: `Name at least one key of the set: @${def.fqn.split('.').pop() ?? def.fqn}(true, 'public') for the default set, or (set, 'admin') for another.`,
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

/** Runs the field's validators only when `fn` returns true for the whole cast object (see `ValidateIfFn`). */
export const ValidateIf = validateIfDef.factory((fn: ValidateIfFn) => validateIfDef.decorate(fn));

interface ScopedSpec<S> {
  readonly spec: S;
  readonly scope: RuleScope;
  /** The mode a use of a pipe picked (`PipeUse.mode`); the default of its definition without it. */
  readonly mode?: PipeMode;
}

const validators = new Map<DecoratorDef<unknown>, ScopedSpec<ValidatorSpec<unknown, RuleTarget>>>();
const pipes = new Map<DecoratorDef<unknown>, ScopedSpec<PipeSpec<unknown>>>();

/** What a validator or pipe decorator applies: `ruleOf(MinLength(3))`. */
export type RuleUse =
  | {
      readonly kind: 'validator';
      readonly spec: ValidatorSpec<unknown, RuleTarget>;
      readonly options: unknown;
      readonly scope: RuleScope;
    }
  | {
      readonly kind: 'pipe';
      readonly spec: PipeSpec<unknown>;
      readonly options: unknown;
      readonly scope: RuleScope;
      /** The mode the use runs in: the one it picked, else the default of the pipe. */
      readonly mode: PipeMode;
    };

/** Every decorator made by a rule factory, with what it applies. */
const madeRules = new WeakMap<UniversalDecorator, RuleUse>();

/**
 * What a decorator made by `defineValidator` or `definePipe` applies, e.g. `ruleOf(MinLength(3))`
 * or `ruleOf(MinLength.items(3))`; `undefined` for any other function. Options may hold
 * `dynamic(...)` values; `checkRule` reads them.
 */
export function ruleOf(decorator: unknown): RuleUse | undefined {
  return typeof decorator === 'function'
    ? madeRules.get(decorator as UniversalDecorator)
    : undefined;
}

/** The decorator factory of a validator or pipe in one scope, e.g. `MinLength` or `MinLength.items`. */
export type RuleDecorator<O, K extends RuleTarget = 'field'> = ((
  ...args: undefined extends O ? [options?: O] : [options: O]
) => UniversalDecorator<K>) &
  DecoratorFactory<DecoratorDef<O>>;

/** Where a validator may be written: a field, or for one of a whole object a class too. */
export type RuleTarget = 'field' | 'class';

/**
 * A validator or pipe decorator: `@MinLength(3)` checks the value, `@MinLength.items(3)` every
 * item of a collection, `.keys(3)` / `.values(3)` every key or value of a `Map` or `Record`.
 */
export type RuleFactory<O, K extends RuleTarget = 'field'> = RuleDecorator<O, K> & {
  readonly items: RuleDecorator<O>;
  readonly keys: RuleDecorator<O>;
  readonly values: RuleDecorator<O>;
};

/**
 * The decorator factory of a pipe in one scope: its options, then how this use differs
 * (`@Trim('both', { mode: 'response' })`, `@Lowercase(undefined, { mode: 'response' })`).
 */
export type PipeDecorator<O> = ((
  ...args: undefined extends O ? [options?: O, use?: PipeUse] : [options: O, use?: PipeUse]
) => UniversalDecorator<'field'>) &
  DecoratorFactory<DecoratorDef<O>>;

/** A pipe decorator: `RuleFactory` whose uses may pick their mode. */
export type PipeFactory<O> = PipeDecorator<O> & {
  readonly items: PipeDecorator<O>;
  readonly keys: PipeDecorator<O>;
  readonly values: PipeDecorator<O>;
};

interface RuleSpecBase<O> {
  readonly fqn: string;
  readonly validate?: (options: O) => void;
  readonly scopes?: readonly RuleScope[];
  readonly covers?: RuleCover;
  readonly coveredBy?: readonly string[];
  readonly sameAs?: readonly string[];
}

/**
 * Defines one decorator per scope: `self` under the rule's FQN, the others under `<fqn>.<scope>`,
 * so each scope is a rule of its own (used once per field, overridden on its own).
 */
function defineRule<O, S extends RuleSpecBase<O>>(
  spec: S,
  category: 'validator' | 'pipe',
  specs: Map<DecoratorDef<unknown>, ScopedSpec<S>>,
): RuleFactory<O> {
  const allowed = spec.scopes ?? ['self', 'items', 'keys', 'values'];
  if (spec.covers !== undefined) {
    ruleRelations.cover(spec.fqn, spec.covers);
  }
  for (const covering of spec.coveredBy ?? []) {
    ruleRelations.cover(covering, { rules: [spec.fqn] });
  }
  for (const same of spec.sameAs ?? []) {
    ruleRelations.equate(spec.fqn, same);
  }
  const factoryOf = (scope: RuleScope): RuleDecorator<O> => {
    const fqn = scope === 'self' ? spec.fqn : `${spec.fqn}.${scope}`;
    if (!allowed.includes(scope)) {
      return ((): never => {
        throw new DeveloperError(
          'leyyo.core.rule.scope-not-allowed',
          `@${spec.fqn} cannot be used in the ${scope} scope`,
          {
            rule: spec.fqn,
            scope,
            scopes: allowed,
            hint: `@${spec.fqn} declares the scopes it supports; ${scope} is not one of them.`,
            fix: `Use @${spec.fqn} in one of its scopes: ${allowed.join(', ')} (self is @${spec.fqn}(...), the others .items(...), .keys(...), .values(...)).`,
          },
        );
      }) as unknown as RuleDecorator<O>;
    }
    const define = (defFqn: string): DecoratorDef<O> =>
      builtin(defFqn, () =>
        registry.define<O>({
          fqn: defFqn,
          targets:
            category === 'validator' && scope === 'self'
              ? [
                  ...((spec as { readonly targets?: readonly ('field' | 'class')[] }).targets ?? [
                    'field',
                  ]),
                ]
              : ['field'],
          category,
          // The category is a tag too, so the rules are found and dropped as a group:
          // `decoratorsOf(cls, { tags: ['validator'] })`, `@ClearProto({ tags: ['validator'] })`.
          tags: [category],
          // Options with a dynamic value are checked when the rule runs, with the value read.
          ...(spec.validate === undefined
            ? {}
            : {
                validate: (options: O) => {
                  if (!dynamicOptions.has(options)) {
                    spec.validate?.(options);
                  }
                },
              }),
        }),
      );
    const def = define(fqn);
    specs.set(def as DecoratorDef<unknown>, { spec, scope });
    if (scope === 'self') {
      stereotypes.$leyyo.mark(def, category);
    }
    const pipe = category === 'pipe' ? (spec as unknown as PipeSpec<unknown>) : undefined;
    /** The definition of a use in a mode of its own: `<fqn>.<mode>`, made at its first use. */
    const modeDefs = new Map<PipeMode, DecoratorDef<O>>();
    const defOf = (mode: PipeMode | undefined): DecoratorDef<O> => {
      if (pipe === undefined || mode === undefined || mode === pipe.mode) {
        return def;
      }
      if (!pipe.modes.includes(mode)) {
        throw new DeveloperError(
          'leyyo.core.pipe.mode-not-allowed',
          `@${spec.fqn} cannot run in the ${mode} mode`,
          {
            rule: spec.fqn,
            mode,
            modes: pipe.modes,
            hint: `A pipe names the modes it may run in (modes of definePipe); ${mode} is not one of them, since what it does has no meaning there (a default on the way out, a log mask on input).`,
            fix: `Use @${spec.fqn} in one of its modes: ${pipe.modes.join(', ')} (${pipe.mode} without a mode), or add '${mode}' to modes of its definePipe when the pipe is your own.`,
          },
        );
      }
      let own = modeDefs.get(mode);
      if (own === undefined) {
        own = define(`${fqn}.${mode}`);
        modeDefs.set(mode, own);
        specs.set(own as DecoratorDef<unknown>, { spec, scope, mode });
      }
      return own;
    };
    return def.factory((...args: undefined extends O ? [options?: O] : [options: O]) => {
      const use = (args as unknown as [unknown, PipeUse | undefined])[1];
      const used = defOf(use?.mode);
      const decorator = used.decorate(...([args[0]] as unknown as typeof args));
      madeRules.set(decorator, {
        kind: category,
        spec: spec as unknown as ValidatorSpec<unknown, RuleTarget> | PipeSpec<unknown>,
        options: used.resolveOptions(args[0]),
        scope,
        ...(pipe === undefined ? {} : { mode: use?.mode ?? pipe.mode }),
      } as RuleUse);
      return decorator;
    });
  };
  return Object.assign(factoryOf('self'), {
    items: factoryOf('items'),
    keys: factoryOf('keys'),
    values: factoryOf('values'),
  });
}

/**
 * Defines a validator decorator for DTO fields, e.g.
 * `const MinLength = defineValidator<number>({ fqn, message, check })`, used as `@MinLength(3)`
 * or, on the items of a collection, `@MinLength.items(3)`. The options type is never inferred from
 * the spec: without `<O>` the validator takes no options (`IsEmpty()`), so `IsEmpty(3)` does not
 * compile.
 */
export function defineValidator<O = undefined, const K extends RuleTarget = 'field'>(
  spec: ValidatorSpec<NoInfer<O>, K>,
): RuleFactory<O, K> {
  checkScalar(spec);
  return defineRule<O, ValidatorSpec<O, RuleTarget>>(
    spec,
    'validator',
    validators,
  ) as unknown as RuleFactory<O, K>;
}

const SCALAR_NAME = /^[A-Z][A-Za-z0-9]*$/;

/**
 * A validator's own GraphQL scalar needs a primitive and a GraphQL name.
 * @throws {DeveloperError} `leyyo.core.format.invalid-scalar`.
 */
function checkScalar(spec: ValidatorSpec<never, RuleTarget>): void {
  const { scalar } = spec;
  if (scalar === undefined || (spec.primitive !== undefined && SCALAR_NAME.test(scalar.name))) {
    return;
  }
  throw new DeveloperError(
    'leyyo.core.format.invalid-scalar',
    `The scalar ${scalar.name} of ${spec.fqn} needs a primitive and a PascalCase GraphQL name`,
    {
      format: spec.fqn,
      scalar: scalar.name,
      hint: 'A scalar of its own makes the validator a format type; its values and their wire form come from the primitive.',
      fix: `defineValidator({ fqn: '${spec.fqn}', primitive: 'string', scalar: { name: 'Email' }, ... })`,
    },
  );
}

/**
 * Defines a pipe decorator for DTO fields. It runs in the mode of its definition (`mode`), or,
 * with `modes`, in the first of them unless a use picks another: `@Trim('both', { mode:
 * 'response' })`. A use in another mode is a rule of its own (`<fqn>.<mode>`), so one field may
 * carry the pipe on input and in the answer.
 * @throws {DeveloperError} `leyyo.core.pipe.invalid-modes` for `modes` that is empty or names a
 * mode twice; a use throws `leyyo.core.pipe.mode-not-allowed` for a mode outside them.
 */
export function definePipe<O = undefined>(spec: PipeInit<NoInfer<O>>): PipeFactory<O> {
  const modes: readonly PipeMode[] = spec.modes ?? [spec.mode];
  const [mode] = modes;
  if (mode === undefined || new Set(modes).size !== modes.length) {
    throw new DeveloperError(
      'leyyo.core.pipe.invalid-modes',
      `modes of the pipe ${spec.fqn} must name each mode once, at least one`,
      {
        rule: spec.fqn,
        modes,
        hint: 'modes are the modes a use of the pipe may pick; the first is the mode of a use that picks none.',
        fix: "Give each mode once, the default first: definePipe({ fqn, modes: ['beforeValidate', 'response'], transform }).",
      },
    );
  }
  const full = { ...spec, mode, modes } as PipeSpec<O>;
  return defineRule<O, PipeSpec<O>>(full, 'pipe', pipes) as PipeFactory<O>;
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
function dtoOptionsOf(cls: AnyClass): DtoOptions {
  const [entry] = registry.decoratorsOf(cls, { def: dtoDef });
  return (entry?.options as DtoOptions | undefined) ?? {};
}

/** Classes made by mapped types, with the classes they were made from. */
const mappedBases = new WeakMap<AnyClass, readonly AnyClass[]>();
/** Whether a mapped type has a field of its bases. */
const mappedHas = new WeakMap<AnyClass, (field: string) => boolean>();
/** The kind of mapped type a class was made by. */
const mappedKinds = new WeakMap<AnyClass, MappedKind>();

/**
 * The nearest class made by a mapped type: the class itself or a class it extends
 * (`class UpdateDto extends PartialType(CreateDto) {}`).
 */
function mappedAncestorOf(
  cls: AnyClass,
): { readonly bases: readonly AnyClass[]; readonly kind: MappedKind } | undefined {
  for (
    let current: unknown = cls;
    typeof current === 'function' && current !== Function.prototype;
    current = Object.getPrototypeOf(current)
  ) {
    const bases = mappedBases.get(current as AnyClass);
    if (bases !== undefined) {
      return { bases, kind: mappedKinds.get(current as AnyClass) ?? 'intersection' };
    }
  }
  return undefined;
}

/**
 * The mapped types: `PartialType`, `RequiredType`, `PickType`, `OmitType`, `IntersectionType`, and
 * `ReplaceFields<T, From, To>` of a type expression.
 */
export type MappedKind = 'partial' | 'required' | 'pick' | 'omit' | 'intersection' | 'replace';

/**
 * Notes the classes a mapped type was made from; it takes their type parameters, their mode of
 * undeclared fields and their class rules.
 * @internal
 */
export function setMappedBases(
  cls: AnyClass,
  bases: readonly AnyClass[],
  kind: MappedKind = 'intersection',
  has: (field: string) => boolean = () => true,
): void {
  mappedHas.set(cls, has);
  mappedBases.set(cls, bases);
  mappedKinds.set(cls, kind);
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
    // An @Infer class and a shape have their TypeScript type parameters in their records.
    const params = own?.params ?? inferredRecordOf(c as AnyClass)?.params;
    if (params !== undefined) {
      return { params: params.filter((p) => !bound.has(p)), bound };
    }
  }
  return { params: [], bound };
}

/**
 * The type record of an `@Infer` class; `undefined` for any other class.
 * @throws {DeveloperError} `leyyo.core.types.no-fqn` when the class has no FQN,
 * `leyyo.core.types.no-record` when no `types.json` has its record.
 */
function inferredRecordOf(cls: AnyClass): TypeRecord | undefined {
  const shape = shapeFqns.get(cls);
  if (shape !== undefined) {
    return typeRecords.get(shape, cls.name);
  }
  if (registry.decoratorsOf(cls, { def: inferDef }).length === 0) {
    return undefined;
  }
  const fqn = peekFqn(cls);
  if (fqn === undefined) {
    throw new DeveloperError('leyyo.core.types.no-fqn', `@Infer class ${cls.name} has no FQN`, {
      class: cls.name,
      hint: 'The record of an @Infer class in types.json is keyed by the FQN of the class.',
      fix: `Give ${cls.name} an FQN (@Fqn(FQN.of('${cls.name}'))) and run leyyo extract.`,
    });
  }
  return typeRecords.get(fqn, cls.name);
}

/** The rules of the fields of a shape that its type cannot say, by field name. */
export type ShapeRules<T> = Readonly<
  Partial<Record<keyof T & string, readonly UniversalDecorator[]>>
>;

/** The classes made for shapes, by FQN, and their FQNs. */
const shapeClasses = new Map<string, AnyClass>();
const shapeFqns = new WeakMap<AnyClass, string>();
/** The rules of `defineShape`, by FQN, until the shape is made: of its fields and of itself. */
const shapeRules = new Map<
  string,
  {
    readonly fields: Readonly<Record<string, readonly UniversalDecorator[] | undefined>>;
    readonly own: readonly UniversalDecorator[];
  }
>();

/**
 * Gives the fields of a shape (a plain interface or type alias that is a DTO) what its type cannot
 * say: views, groups, `ValidateIf`, any decorator of a field, keyed by `keyof T`:
 * `defineShape<CreateOrderDto>('velo.CreateOrderDto', { password: [Exclude()] })`. The class-level
 * rules of the shape follow, as on a class (`@RequiresAny([...])`, a project's own validator with
 * `targets: ['class']`): `defineShape<InvoiceDto>('velo.InvoiceDto', {}, [SameCurrency()])`. The
 * FQN is written by `leyyo fill` (`defineShape<T>({ ... })` gets it), never derived from `T`,
 * which does not exist at runtime. Call it while the modules load, before the shape is used.
 * @throws {DeveloperError} `leyyo.core.shape.no-fqn` without an FQN, `leyyo.core.shape.late` after
 * the shape was used, `leyyo.core.shape.repeated` for a second call of one FQN.
 */
export function defineShape<T>(
  fqn: string,
  rules?: ShapeRules<T>,
  classRules?: readonly UniversalDecorator[],
): void;
/**
 * The form before `leyyo fill` wrote the FQN; it throws `leyyo.core.shape.no-fqn`.
 * @throws {DeveloperError} `leyyo.core.shape.no-fqn`.
 */
export function defineShape<T>(
  rules: ShapeRules<T>,
  classRules?: readonly UniversalDecorator[],
): void;
export function defineShape<T>(
  fqnOrRules: string | ShapeRules<T>,
  rules?: ShapeRules<T> | readonly UniversalDecorator[],
  classRules?: readonly UniversalDecorator[],
): void {
  if (typeof fqnOrRules !== 'string') {
    throw new DeveloperError('leyyo.core.shape.no-fqn', 'defineShape() has no FQN yet', {
      hint: 'The rules of a shape are found by its FQN; leyyo fill writes it from the type argument.',
      fix: "Run leyyo fill, or write the FQN yourself: defineShape<CreateOrderDto>('velo.CreateOrderDto', { ... }).",
    });
  }
  const fqn = fqnOrRules;
  if (shapeClasses.has(fqn)) {
    throw new DeveloperError('leyyo.core.shape.late', `${fqn} was used before defineShape`, {
      type: fqn,
      hint: 'The fields of a shape are built at its first use; rules given later would be lost.',
      fix: `Call defineShape for ${fqn} in a module that loads before the shape is used (next to its types).`,
    });
  }
  if (shapeRules.has(fqn)) {
    throw new DeveloperError('leyyo.core.shape.repeated', `defineShape of ${fqn} is called twice`, {
      type: fqn,
      hint: 'One shape has one set of rules.',
      fix: `Merge the two defineShape calls of ${fqn} into one.`,
    });
  }
  shapeRules.set(fqn, {
    fields: Array.isArray(rules) ? {} : ((rules as ShapeRules<T> | undefined) ?? {}),
    own: classRules ?? [],
  });
}

/**
 * The class that stands for a shape: made once, at its first use, when a record has the FQN and no
 * class does; its fields come from the record, the rules of `defineShape` are its decorators.
 */
export function shapeClassOf(fqn: string): AnyClass | undefined {
  let cls = shapeClasses.get(fqn);
  if (cls !== undefined) {
    return cls;
  }
  const record = typeRecords.find(fqn);
  if (record === undefined || record.alias !== undefined) {
    return undefined;
  }
  const name = fqn.slice(fqn.lastIndexOf('.') + 1);
  // eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a shape has no members; its fields come from its record
  const made = { [name]: class {} }[name];
  if (made === undefined) {
    return undefined;
  }
  cls = made;
  const metadata: DecoratorMetadataObject = Object.create(null) as DecoratorMetadataObject;
  Object.defineProperty(cls, Symbol.metadata, { value: metadata });
  const given = shapeRules.get(fqn);
  for (const [field, decorators] of Object.entries(given?.fields ?? {})) {
    for (const decorator of decorators ?? []) {
      // The TC39 protocol of a field decorator, as if the shape were a class written in source.
      const context = {
        kind: 'field',
        name: field,
        static: false,
        private: false,
        metadata,
        access: { has: () => false, get: () => undefined, set: () => undefined },
        addInitializer: () => undefined,
      } as unknown as ClassFieldDecoratorContext;
      (decorator as (value: undefined, context: ClassFieldDecoratorContext) => unknown)(
        undefined,
        context,
      );
    }
  }
  for (const decorator of given?.own ?? []) {
    // The TC39 protocol of a class decorator, as if `@SameCurrency()` were written on the class.
    const context = {
      kind: 'class',
      name,
      metadata,
      addInitializer: () => undefined,
    } as unknown as ClassDecoratorContext;
    (decorator as (value: AnyClass, context: ClassDecoratorContext) => unknown)(cls, context);
  }
  shapeClasses.set(fqn, cls);
  shapeFqns.set(cls, fqn);
  setFqn(cls, fqn);
  stereotypes.$leyyo.mark(cls, 'dto', { sub: 'shape' });
  return cls;
}

/** Whether the class stands for a shape, whose values are plain objects. */
export function isShape(cls: AnyClass): boolean {
  return shapeFqns.has(cls);
}

/**
 * The shape each plain object was cast to. A shape's value has no class of its own, so without it
 * the way out (`transform`) could not tell which of its fields are secret, excluded or masked.
 */
const shapeValues = new WeakMap<object, AnyClass>();

/** Remembers the shape a plain object is cast to. */
export function markShapeValue(value: object, cls: AnyClass): void {
  shapeValues.set(value, cls);
}

/** The shape a plain object was cast to; `undefined` for any other object. */
export function shapeOfValue(value: object): AnyClass | undefined {
  return shapeValues.get(value);
}

/**
 * The fields of the DTO a type node names: a class with `@Field`s or `@Infer`, or a shape by its
 * FQN; `undefined` for any other type. For the readers of fields (documents, schemas).
 */
export function fieldsOfNode(node: TypeNode): readonly FieldSpec[] | undefined {
  if (node.kind !== 'ref') {
    return undefined;
  }
  const cls = classOfNode(node) ?? shapeClassOf(node.name);
  return cls !== undefined && isDto(cls) ? fieldsOf(cls) : undefined;
}

const classRuleCache = new WeakMap<AnyClass, readonly FieldValidator[]>();

/**
 * The class rules a mapped type takes from the classes it was made from, as its fields take their
 * rules: all of them, except that `PartialType` drops the ones that also check an empty input
 * (`runOnEmpty`), like the required rules of its fields.
 */
function mappedClassRulesOf(cls: AnyClass): readonly FieldValidator[] {
  const ancestor = mappedAncestorOf(cls);
  if (ancestor === undefined) {
    return [];
  }
  const isPartial = ancestor.kind === 'partial';
  return ancestor.bases
    .flatMap((b) => classRulesOf(b))
    .filter((r) => !isPartial || r.spec.runOnEmpty !== true);
}

/**
 * The class-level rules of a DTO: validators written on the class (`@RequiresAny(['email',
 * 'phone'])`) and the `rules` of its record; they check the whole input object after its fields.
 * @throws {DeveloperError} `leyyo.core.types.unknown-rule` for a record rule no validator has,
 * `leyyo.core.types.not-class-rule` for one whose validator does not target a class.
 */
export function classRulesOf(cls: AnyClass): readonly FieldValidator[] {
  let rules = classRuleCache.get(cls);
  if (rules === undefined) {
    const written = registry
      .decoratorsOf(cls)
      .filter((e) => e.kind === 'class')
      .flatMap((e) => {
        const validator = specOf(validators, e);
        return validator === undefined ? [] : [withOptions(validator, e.options)];
      });
    const recorded = (inferredRecordOf(cls)?.rules ?? []).map((rule) => {
      const spec = classRuleSpecOf(cls.name, rule);
      spec.validate?.(rule.options);
      return { spec, scope: 'self' as const, options: rule.options };
    });
    rules = [...recorded, ...written, ...mappedClassRulesOf(cls)];
    classRuleCache.set(cls, rules);
  }
  return rules;
}

/**
 * The validator of a class-level rule of a record (a tag the type extends: `leyyo.RequiresAny<[...]>`,
 * a project's own `foobar.SameCurrency`).
 * @throws {DeveloperError} `leyyo.core.types.unknown-rule` when no validator has the FQN,
 * `leyyo.core.types.not-class-rule` when the validator does not target a class.
 */
function classRuleSpecOf(where: string, rule: RecordRule): ValidatorSpec<unknown, RuleTarget> {
  const spec = formatValidatorOf(rule.fqn);
  if (spec === undefined) {
    throw new DeveloperError(
      'leyyo.core.types.unknown-rule',
      `${where} names a rule that is not defined: ${rule.fqn}`,
      {
        class: where,
        rule: rule.fqn,
        hint: "A tag a type extends (leyyo.RequiresAny<[...]>, a project's own RuleTag) names its validator by FQN; no loaded module defines it.",
        fix: `Import the package or the module that defines ${rule.fqn} (defineValidator({ fqn: '${rule.fqn}', targets: ['class'], ... })) before the type is used, or run leyyo extract again.`,
      },
    );
  }
  if (spec.targets?.includes('class') !== true) {
    throw new DeveloperError(
      'leyyo.core.types.not-class-rule',
      `${where} extends ${rule.fqn}, which checks fields only`,
      {
        class: where,
        rule: rule.fqn,
        hint: 'A tag a type extends is a rule of the whole value; its validator must list the class among its targets.',
        fix: `Add targets: ['field', 'class'] (or ['class']) to the defineValidator of ${rule.fqn}, or put the tag on a field (number & ${rule.fqn.slice(rule.fqn.lastIndexOf('.') + 1)}).`,
      },
    );
  }
  return spec;
}

/**
 * Checks the rules of every type record read so far (`types.json`): each tag of a field names a
 * validator or a pipe, each tag a type extends a validator of a class. The lifecycle calls it when
 * the application starts, so a tag whose FQN no loaded module defines stops the start instead of
 * failing the first call that uses the type. Records not read yet are checked at their first use.
 * @throws {DeveloperError} `leyyo.core.types.unknown-rule`, `leyyo.core.types.not-class-rule`.
 */
export function checkRecordRules(): void {
  for (const [fqn, record] of typeRecords.peek() ?? []) {
    for (const rule of record.rules ?? []) {
      classRuleSpecOf(fqn, rule);
    }
    for (const [name, field] of Object.entries(record.fields ?? {})) {
      for (const rule of field.rules ?? []) {
        if (formatValidatorOf(rule.fqn) === undefined && pipeOf(rule.fqn) === undefined) {
          throw unknownFieldRule(`${fqn}.${name}`, rule.fqn);
        }
      }
    }
  }
}

/** The error of a field's tag whose FQN no validator or pipe has. */
function unknownFieldRule(where: string, fqn: string): DeveloperError {
  return new DeveloperError(
    'leyyo.core.types.unknown-rule',
    `${where} names a rule that is not defined: ${fqn}`,
    {
      field: where,
      rule: fqn,
      hint: "A tag of a type (leyyo.MaxLength<200>, a project's own RuleTag) names its validator or pipe by FQN; no loaded module defines it.",
      fix: `Import the package or the module that defines ${fqn} (e.g. @leyyo/rule-validator, or the defineValidator / definePipe of a project) before the type is used, or run leyyo extract again.`,
    },
  );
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
    const record = inferredRecordOf(cls);
    const marked = record === undefined ? {} : recordFields.of(record);
    const explicit = entries.flatMap((e) =>
      e.def.isA(fieldDef) && e.member !== undefined
        ? [
            buildExplicitField(
              cls,
              e.member,
              (e.options as FieldOptions).type,
              entries,
              Object.hasOwn(marked, e.member) ? marked[e.member] : undefined,
            ),
          ]
        : [],
    );
    // An @Infer class takes its fields from its record, in its order; the type of a @Field still
    // wins, with the marks and the rules of the record.
    const recorded =
      record === undefined
        ? []
        : Object.entries(marked).map(
            ([name, field]) =>
              explicit.find((f) => f.name === name) ??
              buildField(cls, name, field.type, entries, field.options, field.rules, field),
          );
    const recordedNames = new Set(recorded.map((f) => f.name));
    const own = [...recorded, ...explicit.filter((f) => !recordedNames.has(f.name))];
    const ownNames = new Set(own.map((f) => f.name));
    fields = [...inheritedMappedFields(cls).filter((f) => !ownNames.has(f.name)), ...own];
    fieldCache.set(cls, fields);
    // A class with fields is a DTO also without `@Dto`, also when they are all inherited
    // (`class PatchDto extends PartialType(OrderDto) {}`, whose made base is a `dto:partial`, gives
    // its sub-kind); one with another role keeps it.
    if (fields.length > 0 && stereotypes.of(cls) === undefined) {
      const base = stereotypes.of(Object.getPrototypeOf(cls) as object);
      stereotypes.$leyyo.mark(
        cls,
        'dto',
        base?.kind === 'dto' && base.sub !== undefined ? { sub: base.sub } : undefined,
      );
    }
  }
  return fields;
}

/** Changes the type of a field by its decorators (a field's own discriminator of a union). */
export type FieldNodeWrapper = (
  node: TypeNode,
  entries: readonly DecoratorEntry[],
  where: string,
  recorded: FieldRecordMarks,
) => TypeNode;

/** What a type record says of a field beside its type. */
type FieldRecordMarks = Pick<
  TypeRecordField,
  'serverSet' | 'secret' | 'discriminator' | 'discriminatorKeys'
>;

let fieldNodeWrapper: FieldNodeWrapper | undefined;

/**
 * Sets the wrapper of field types; the variants of the pipeline set it.
 * @internal
 */
export function setFieldNodeWrapper(wrapper: FieldNodeWrapper): void {
  fieldNodeWrapper = wrapper;
}

function wrapFieldNode(
  node: TypeNode,
  entries: readonly DecoratorEntry[],
  where: string,
  recorded: FieldRecordMarks,
): TypeNode {
  return fieldNodeWrapper === undefined ? node : fieldNodeWrapper(node, entries, where, recorded);
}

/** A rule of a field; `options` reads its dynamic values when the rule runs. */
function withOptions<S extends RuleSpecBase<unknown>>(
  rule: ScopedSpec<S>,
  options: unknown,
): ScopedSpec<S> & { readonly options: unknown } {
  if (!dynamicOptions.has(options)) {
    return { ...rule, options };
  }
  const read = dynamicOptions.reader(options, rule.spec.validate);
  return Object.defineProperty({ ...rule }, 'options', {
    get: read,
    enumerable: true,
  }) as ScopedSpec<S> & {
    readonly options: unknown;
  };
}

/**
 * A field of `@Field`: a type expression with the options of its format
 * (`leyyo.core.Integer<{ default: 2 }>`) is built as the type record of the interface form is,
 * the type without them and the options as the record's `options`. In an `@Infer` class the field
 * keeps what the TypeScript type says beside its type: `ServerSet`, `Secret` and the rule tags.
 */
function buildExplicitField(
  cls: AnyClass,
  name: string,
  type: FieldType,
  entries: readonly DecoratorEntry[],
  recorded?: TypeRecordField,
): FieldSpec {
  const rules = recorded?.rules;
  const marks: FieldRecordMarks = {
    ...(recorded?.serverSet === undefined ? {} : { serverSet: recorded.serverSet }),
    ...(recorded?.secret === undefined ? {} : { secret: recorded.secret }),
  };
  if (typeof type !== 'string') {
    return buildField(cls, name, type, entries, undefined, rules, marks);
  }
  // `@Field` checked the syntax as the class was defined.
  const { node, options } = parseFieldType(type);
  return options === undefined
    ? buildField(cls, name, type, entries, undefined, rules, marks)
    : buildField(cls, name, node, entries, options, rules, marks);
}

function buildField(
  cls: AnyClass,
  name: string,
  type: FieldType,
  entries: readonly DecoratorEntry[],
  formatOptions?: unknown,
  recordRules: readonly RecordRule[] = [],
  marks: FieldRecordMarks = {},
): FieldSpec {
  const where = `${cls.name}.${name}`;
  // TC39 applies the decorators of a member bottom-up; reversing gives the written order.
  const own = entries.filter((e) => e.member === name && e.kind === 'field').reverse();
  const fieldValidators: FieldValidator[] = [];
  const fieldPipes = new Map<PipeMode, FieldPipe[]>();
  addRecordRules(
    where,
    [...recordRules, ...(marks.secret === true ? [{ fqn: 'leyyo.core.Secret' }] : [])],
    own,
    fieldValidators,
    fieldPipes,
  );
  addFormatDefault(formatOptions, fieldPipes);
  const scopes = new Set<RuleScope>();
  for (const entry of own) {
    const validator = specOf(validators, entry);
    if (validator !== undefined) {
      fieldValidators.push(withOptions(validator, entry.options));
      scopes.add(validator.scope);
    }
    const pipe = specOf(pipes, entry);
    if (pipe !== undefined) {
      const mode = pipe.mode ?? pipe.spec.mode;
      fieldPipes.set(mode, [...(fieldPipes.get(mode) ?? []), withOptions(pipe, entry.options)]);
      scopes.add(pipe.scope);
    }
  }
  checkScopes(where, scopes, () => toNode(isLazyRef(type) ? type.get() : type));
  const optionOf = <O>(def: DecoratorDef<O>): O | undefined =>
    own.find((e) => e.def.isA(def))?.options as O | undefined;
  const keysOf = (def: DecoratorDef<KeysOptions>, kind: RuleSetKind): FieldKeys | undefined => {
    const options = optionOf(def);
    if (options === undefined) {
      return undefined;
    }
    const set = ruleSets.resolve(kind, options.ref, where);
    if (set === undefined) {
      ruleSets.$leyyo.noteUnbound(where);
    } else {
      set.check(options.keys, where);
    }
    return { set, keys: options.keys };
  };
  let node: TypeNode | undefined;
  // The held member of a union is a mistake of the definition: every read throws the same error,
  // so the start checks that meet the field (unions, handler types) name it once.
  let heldError: DeveloperError | undefined;
  // Read once: a wrapper (a field's own discriminator) gives the node an identity of its own.
  const nodeOf = (): TypeNode => {
    if (node !== undefined) {
      return node;
    }
    if (heldError !== undefined) {
      throw heldError;
    }
    const wrapped = wrapFieldNode(toNode(isLazyRef(type) ? type.get() : type), own, where, marks);
    try {
      node = checkHeldMembers(wrapped, where);
    } catch (e) {
      if (e instanceof DeveloperError) {
        heldError = e;
      }
      throw e;
    }
    return node;
  };
  let implied: ImpliedRules | undefined;
  const impliedOf = (): ImpliedRules =>
    (implied ??= impliedRules(nodeOf, fieldValidators, fieldPipes, formatOptions));
  return {
    name,
    get node(): TypeNode {
      return nodeOf();
    },
    get validators(): readonly FieldValidator[] {
      return impliedOf().validators;
    },
    get pipes(): ReadonlyMap<PipeMode, readonly FieldPipe[]> {
      return impliedOf().pipes;
    },
    expose: keysOf(exposeDef, 'view'),
    exclude: own.some((e) => e.def.isA(excludeDef)),
    groups: keysOf(groupsDef, 'group'),
    validateIf: optionOf(validateIfDef),
    serverSet: marks.serverSet === true || own.some((e) => e.def.isA(serverSetDef)),
  };
}

/** A rule of a record (a tag of the type: `leyyo.MaxLength<200>`), by FQN. */
interface RecordRule {
  readonly fqn: string;
  readonly options?: unknown;
}

/** Fills a missing value with the `default` of a format's options (`Integer<{ default: 10 }>`). */
function addFormatDefault(options: unknown, fieldPipes: Map<PipeMode, FieldPipe[]>): void {
  if (typeof options !== 'object' || options === null || !Object.hasOwn(options, 'default')) {
    return;
  }
  const value = (options as { readonly default: unknown }).default;
  const spec: PipeSpec<unknown> = {
    fqn: 'leyyo.core.FormatDefault',
    mode: 'beforeCast',
    modes: ['beforeCast'],
    isDefault: true,
    transform: (given) => (given === undefined ? value : given),
  };
  fieldPipes.set('beforeCast', [
    { spec, scope: 'self', options: undefined },
    ...(fieldPipes.get('beforeCast') ?? []),
  ]);
}

/**
 * Adds the rules of a record, in their written order (pipes run in it), before the decorators of
 * the field; a decorator of the same rule on the field wins, with its options.
 * @throws {DeveloperError} `leyyo.core.types.unknown-rule` for an FQN no validator or pipe has.
 */
function addRecordRules(
  where: string,
  rules: readonly RecordRule[],
  own: readonly DecoratorEntry[],
  fieldValidators: FieldValidator[],
  fieldPipes: Map<PipeMode, FieldPipe[]>,
): void {
  const written = new Set(
    own.flatMap((e) => {
      const spec = specOf(validators, e)?.spec ?? specOf(pipes, e)?.spec;
      return spec === undefined ? [] : [spec.fqn];
    }),
  );
  for (const rule of rules) {
    if (written.has(rule.fqn)) {
      continue;
    }
    const validator = formatValidatorOf(rule.fqn);
    const pipe = validator === undefined ? pipeOf(rule.fqn) : undefined;
    if (validator !== undefined) {
      validator.validate?.(rule.options);
      fieldValidators.push({ spec: validator, scope: 'self', options: rule.options });
    } else if (pipe !== undefined) {
      pipe.validate?.(rule.options);
      fieldPipes.set(pipe.mode, [
        ...(fieldPipes.get(pipe.mode) ?? []),
        { spec: pipe, scope: 'self', options: rule.options },
      ]);
    } else {
      throw unknownFieldRule(where, rule.fqn);
    }
  }
}

/** The rules of a field with the ones its format types imply. */
interface ImpliedRules {
  readonly validators: readonly FieldValidator[];
  readonly pipes: ReadonlyMap<PipeMode, readonly FieldPipe[]>;
}

/** The validator of a format FQN in the `self` scope, if one is defined. */
function formatValidatorOf(fqn: string): ValidatorSpec<unknown, RuleTarget> | undefined {
  for (const { spec, scope } of validators.values()) {
    if (scope === 'self' && spec.fqn === fqn) {
      return spec;
    }
  }
  return undefined;
}

/**
 * The primitive of a validator named as a format type; it has no default.
 * @throws {DeveloperError} `leyyo.core.format.no-primitive` when the validator has none.
 */
function primitiveOfSpec(spec: ValidatorSpec<unknown, RuleTarget>): FormatPrimitive {
  if (spec.primitive !== undefined) {
    return spec.primitive;
  }
  throw new DeveloperError(
    'leyyo.core.format.no-primitive',
    `${spec.fqn} is used as a format type but its validator has no primitive`,
    {
      format: spec.fqn,
      hint: 'A format type casts its values to the primitive of its validator (a date, a number, ...); there is no default, so a format without one would stay a text that is never cast.',
      fix: `Give the validator its primitive: defineValidator({ fqn: '${spec.fqn}', primitive: 'string', ... }) ('number', 'boolean', 'bigint' or 'date' for values of those types).`,
    },
  );
}

/**
 * The primitive a format type casts to (`leyyo.core.Integer` → `number`, `leyyo.core.Email` →
 * `string`), by the validator of its FQN; `undefined` for a name that is no format of the process.
 * @throws {DeveloperError} `leyyo.core.format.no-primitive` for a validator without a primitive.
 */
export function formatPrimitiveOf(name: string): FormatPrimitive | undefined {
  return formatOf(name)?.primitive;
}

/**
 * The format type of a name (`leyyo.core.Email`): its FQN, primitive and own GraphQL scalar;
 * `undefined` for a name that is no format of the process.
 * @throws {DeveloperError} `leyyo.core.format.no-primitive` for a validator without a primitive.
 */
export function formatOf(name: string): FormatInfo | undefined {
  const spec = formatValidatorOf(name);
  return spec === undefined ? undefined : infoOf(spec, primitiveOfSpec(spec));
}

/**
 * Every format of the process: the validators with a primitive (the ones that can be a format
 * type), in the order they were defined.
 */
export function listFormats(): readonly FormatInfo[] {
  return [...validators.values()].flatMap(({ spec, scope }) =>
    scope === 'self' && spec.primitive !== undefined ? [infoOf(spec, spec.primitive)] : [],
  );
}

function infoOf(spec: ValidatorSpec<unknown, RuleTarget>, primitive: FormatPrimitive): FormatInfo {
  return {
    fqn: spec.fqn,
    primitive,
    ...(spec.scalar === undefined ? {} : { scalar: spec.scalar }),
  };
}

/**
 * Refuses a union with a member another member holds (`string | Email`, `List<T> | T[]`): the held
 * member is never picked, so its rules never run.
 * @throws {DeveloperError} `leyyo.core.type.held-member`.
 */
function checkHeldMembers(node: TypeNode, where: string): TypeNode {
  const held = unionMembers.heldOf(node, formatPrimitiveOf);
  if (held === undefined) {
    return node;
  }
  throw new DeveloperError(
    'leyyo.core.type.held-member',
    held.reason === 'format'
      ? `${held.member} is part of ${held.holder}, so ${held.union} is ${held.holder}`
      : `${held.member} and ${held.holder} are one type in ${held.union}`,
    {
      where,
      union: held.union,
      member: held.member,
      holder: held.holder,
      hint: 'A union takes the first member a value fits; a member inside another is never taken, so its rules never run.',
      fix:
        held.reason === 'format'
          ? `Write ${held.holder} alone, or drop ${held.holder}: ${held.rest}.`
          : `Keep one of ${held.member} and ${held.holder}.`,
    },
  );
}

/** The pipe of an FQN in the `self` scope, if one is defined. */
function pipeOf(fqn: string): PipeSpec<unknown> | undefined {
  for (const { spec, scope } of pipes.values()) {
    if (scope === 'self' && spec.fqn === fqn) {
      return spec;
    }
  }
  return undefined;
}

/**
 * A field whose type names a validator's FQN (`leyyo.rule.IsIban`, also `... | undefined`) gets
 * its canonical pipe first and the validator, with the options of the record; a validator of the
 * same FQN written on the field replaces the implied one, so its own options win.
 */
function impliedRules(
  nodeOf: () => TypeNode,
  explicit: readonly FieldValidator[],
  explicitPipes: ReadonlyMap<PipeMode, readonly FieldPipe[]>,
  options: unknown,
): ImpliedRules {
  const node = nodeOf();
  const members = node.kind === 'union' ? node.items : [node];
  const formats = members.flatMap((m) => {
    const spec = m.kind === 'ref' && m.args.length === 0 ? formatValidatorOf(m.name) : undefined;
    // A built-in format (`leyyo.core.PlainText`) checks itself as a type; its validator is
    // implied only for its options.
    const isSelfChecked = m.kind === 'ref' && BUILTIN_TYPES.includes(m.name);
    return spec === undefined || (isSelfChecked && options === undefined) ? [] : [spec];
  });
  if (formats.length === 0) {
    return { validators: explicit, pipes: explicitPipes };
  }
  const written = new Set(explicit.filter((v) => v.scope === 'self').map((v) => v.spec.fqn));
  const added = formats
    .filter((spec) => !written.has(spec.fqn))
    .map((spec) => ({ spec, scope: 'self' as const, options }));
  const pipesOut = new Map<PipeMode, readonly FieldPipe[]>(explicitPipes);
  for (const spec of formats) {
    const canonical = spec.canonical === undefined ? undefined : pipeOf(spec.canonical);
    if (canonical !== undefined) {
      const list = pipesOut.get(canonical.mode) ?? [];
      // The canonical form first; the pipes written on the field see it.
      pipesOut.set(canonical.mode, [
        { spec: canonical, scope: 'self', options: undefined },
        ...list,
      ]);
    }
  }
  return { validators: [...added, ...explicit], pipes: pipesOut };
}

const formatTypes = new Map<string, TypeDef | undefined>();

// A type expression may name a validator's FQN: the type casts to the validator's primitive. On a
// DTO field's own value the field gets the validator (and its canonical pipe) implied
// (`impliedRules`, with the options of the record, groups and `@ValidateIf`); anywhere else (the
// whole input, an item, a key or a value) the type runs them itself (`formatType`).
/**
 * The type of a type alias of a union (`type Payment = Card | Transfer`): with a discriminant the
 * member is picked by the literal of that field (`kind: 'card'`), so a value matches one member
 * only; without one, the members are tried as any union.
 */
function aliasType(name: string, record: TypeRecord): TypeDef {
  let node: TypeNode | undefined;
  // `type X = Discriminated<...>` carries its map like a field does.
  const nodeOf = (): TypeNode =>
    (node ??= wrapFieldNode(toNode(record.alias ?? 'unknown'), [], name, {
      ...(record.discriminator === undefined ? {} : { discriminator: record.discriminator }),
      ...(record.discriminatorKeys === undefined
        ? {}
        : { discriminatorKeys: record.discriminatorKeys }),
    }));
  return {
    name,
    apply(value, _args, ctx) {
      const union = nodeOf();
      const key = record.discriminant;
      if (key === undefined || typeof value !== 'object' || value === null) {
        return ctx.visit(value, union);
      }
      const given = (value as Record<string, unknown>)[key];
      const members = union.kind === 'union' ? union.items : [union];
      for (const member of members) {
        const field =
          member.kind === 'ref' && typeRecords.find(member.name) !== undefined
            ? recordFields.ofType(member)[key]
            : undefined;
        const literal = field === undefined ? undefined : toNode(field.type);
        if (literal?.kind === 'literal' && literal.value === given) {
          return ctx.visit(value, member);
        }
      }
      return ctx.at(key, () =>
        ctx.fail(name, given, `no member has ${key} ${JSON.stringify(given)}`),
      );
    },
  };
}

const aliasTypes = new Map<string, TypeDef>();

recordFields.useRuleKinds({
  isRunOnEmpty: (fqn) => formatValidatorOf(fqn)?.runOnEmpty === true,
  isLogPipe: (fqn) => pipeOf(fqn)?.mode === 'log',
});

/**
 * The classes the parents of a record name, with the decorators that come along: `Omit` and `Pick`
 * leave those of the fields they drop, `Partial` the rules its fields lose (`PartialType`).
 */
function derivationsOf(
  node: TypeNode,
  carries: (entry: DecoratorEntry) => boolean,
  seen: ReadonlySet<string> = new Set(),
): readonly Derivation[] {
  if (node.kind === 'intersection') {
    return node.items.flatMap((i) => derivationsOf(i, carries, seen));
  }
  if (node.kind !== 'ref' || seen.has(node.name)) {
    return [];
  }
  const [base, keys] = node.args;
  if (base !== undefined) {
    const inner = (also: (entry: DecoratorEntry) => boolean): readonly Derivation[] =>
      derivationsOf(base, (e) => carries(e) && also(e), seen);
    switch (node.name) {
      case 'Readonly':
      case 'Required':
        return inner(() => true);
      case 'Partial':
        return inner(
          (e) =>
            specOf(validators, e)?.spec.runOnEmpty !== true &&
            specOf(pipes, e)?.spec.isDefault !== true,
        );
      case 'ReplaceFields':
        // Rules were written for the old type; what is no rule stays, as what hides it in logs.
        return inner(
          (e) =>
            specOf(validators, e) === undefined &&
            [undefined, 'log'].includes(specOf(pipes, e)?.spec.mode),
        );
      case 'Pick':
      case 'Omit': {
        const names = new Set(
          (keys?.kind === 'union' ? keys.items : [keys]).map((k) =>
            k?.kind === 'literal' ? k.value : undefined,
          ),
        );
        return inner((e) => names.has(e.member) === (node.name === 'Pick'));
      }
    }
  }
  const alias = typeRecords.find(node.name)?.alias;
  if (alias !== undefined) {
    return derivationsOf(parseType(alias), carries, new Set([...seen, node.name]));
  }
  const cls = classOfNode(node);
  return cls === undefined ? [] : [{ base: cls, carries }];
}

registry.$leyyo.useDerivations((cls, own) => {
  const bases = mappedBases.get(cls);
  if (bases !== undefined) {
    const has = mappedHas.get(cls);
    // Its types, validators and pipes are in the fields of the mapped type, changed as it says.
    return bases.map((base) => ({
      base,
      carries: (e) =>
        has?.(e.member ?? '') === true &&
        !e.def.isA(fieldDef) &&
        specOf(validators, e) === undefined &&
        specOf(pipes, e) === undefined,
    }));
  }
  const fqn =
    shapeFqns.get(cls) ?? (own.some((e) => e.def.isA(inferDef)) ? peekFqn(cls) : undefined);
  const parents = fqn === undefined ? undefined : typeRecords.find(fqn)?.extends;
  return (parents ?? []).flatMap((p) =>
    // The record has the types of its fields.
    derivationsOf(parseType(p), (e) => !e.def.isA(fieldDef)).filter(({ base }) => base !== cls),
  );
});

// Readers of DTO fields find a shape's class through `classOfNode`.
setShapeClassProvider((fqn) => shapeClassOf(fqn));

setFormatTypeProvider((name) => {
  const record = formatValidatorOf(name) === undefined ? typeRecords.find(name) : undefined;
  if (record?.alias !== undefined) {
    let def = aliasTypes.get(name);
    if (def === undefined) {
      def = aliasType(name, record);
      aliasTypes.set(name, def);
    }
    return def;
  }
  // A shape: its class is made now; the type of a DTO class comes from the class then.
  if (formatValidatorOf(name) === undefined && shapeClassOf(name) !== undefined) {
    return resolveType(name);
  }
  if (!formatTypes.has(name)) {
    const spec = formatValidatorOf(name);
    const primitive = spec === undefined ? undefined : resolveType(primitiveOfSpec(spec));
    formatTypes.set(
      name,
      spec === undefined || primitive === undefined
        ? undefined
        : new FormatTypeDef(name, spec, primitive),
    );
  }
  return formatTypes.get(name);
});

/**
 * The type of a format (a validator named as a type): it casts to the validator's primitive; a
 * value that is not a DTO field's own (whose field checks it, `impliedRules`) also gets the
 * canonical pipe (in cast mode) and the validator, and fails with a `RuleViolationError` of it.
 * Outside a DTO the canonical pipe's owner is this class.
 */
class FormatTypeDef implements TypeDef {
  readonly name: string;
  readonly mask?: (value: unknown) => unknown;
  readonly properties?: Readonly<Record<string, TypeProperty>>;
  private readonly _spec: ValidatorSpec<unknown, RuleTarget>;
  private readonly _primitive: TypeDef;
  private readonly _node: TypeNode;

  constructor(name: string, spec: ValidatorSpec<unknown, RuleTarget>, primitive: TypeDef) {
    this.name = name;
    this._spec = spec;
    this._primitive = primitive;
    this._node = parseType(name);
    // The format masks its values as its validator does (`e***@mail.example`).
    if (spec.mask !== undefined) {
      this.mask = spec.mask;
    }
    if (primitive.properties !== undefined) {
      this.properties = primitive.properties;
    }
  }

  apply(value: unknown, _args: readonly TypeNode[], ctx: WalkContext): Visited {
    // On output only the primitive is cast, as for a DTO's fields (`dto.ts`): what a handler
    // answers is not reshaped by the canonical pipe, and a stored value that breaks the rule now
    // (one row of a list) does not fail the whole answer (01b-02).
    if (ctx.side === 'output') {
      return this._primitive.apply(value, [], ctx);
    }
    if (ctx.isFieldSelf) {
      return ctx.failAs(this.name, value, () => this._primitive.apply(value, [], ctx));
    }
    const spec = this._spec;
    const canonical =
      ctx.mode === 'cast' && spec.canonical !== undefined ? pipeOf(spec.canonical) : undefined;
    const input = this._transform(canonical?.mode === 'beforeCast' ? canonical : undefined, value);
    const cast = ctx.failAs(this.name, input, () => this._primitive.apply(input, [], ctx));
    if (cast === FAILED) {
      return FAILED;
    }
    const out = this._transform(canonical?.mode === 'beforeValidate' ? canonical : undefined, cast);
    const params = spec.check(out, undefined, ctx);
    if (params !== undefined) {
      ctx.violation(RuleViolationError.of(spec, ctx.path, params));
      return FAILED;
    }
    return out;
  }

  /** The value through the canonical pipe, when it runs at this step. */
  private _transform(pipe: PipeSpec<unknown> | undefined, value: unknown): unknown {
    return pipe === undefined
      ? value
      : pipe.transform(value, undefined, {
          mode: pipe.mode,
          owner: FormatTypeDef,
          field: '$',
          scope: 'self',
          node: this._node,
        });
  }
}

/** A rule in the `items`, `keys` or `values` scope needs a field with such parts. */
function checkScopes(where: string, scopes: ReadonlySet<RuleScope>, nodeOf: () => TypeNode): void {
  const scoped = [...scopes].filter((scope) => scope !== 'self');
  if (scoped.length === 0) {
    return;
  }
  const node = nodeOf();
  for (const scope of scoped) {
    if (scopeNodeOf(node, scope) === undefined) {
      const type = contractNames.labelOf(node);
      throw new DeveloperError(
        'leyyo.core.rule.scope-mismatch',
        `${where} (${type}) has no ${scope}: a collection has items, a Map or Record keys and values`,
        {
          field: where,
          scope,
          type,
          hint: `A rule in the ${scope} scope runs on the parts of a value; the field's type has no such parts.`,
          fix: `Use the rule without .${scope} on ${where}, or give the field a type with ${scope} (an array or Set for items, a Map or Record for keys and values).`,
        },
      );
    }
  }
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

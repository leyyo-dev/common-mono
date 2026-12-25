import { isPlainObject } from '../constants.ts';
import { config } from '../config/engine.ts';
import { InputConfig } from '../config/input.config.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { deprecationMarks } from '../registry/deprecation-marks.ts';
import { toNode, type CastOptions, type TypeInput } from '../types/cast.ts';
import { contractNames } from '../types/contract-names.ts';
import { resolveType } from '../types/type-registry.ts';
import {
  FAILED,
  WalkContext,
  type FieldInfo,
  type FieldRunner,
  type Visited,
  type WalkOptions,
} from '../types/walk.ts';
import './dto.ts';
import './dto-operators.ts';
import { boundsFirst } from './bounds-first.ts';
import { fieldMasker } from './field-masker.ts';
import { knownPii } from './known-pii.ts';
import { dynamicOptions } from './dynamic.ts';
import {
  fieldsOf,
  REMOVE,
  ruleOf,
  type FieldPipe,
  type FieldSpec,
  type FieldValidator,
  type PipeMode,
} from './rules.ts';
import { eachScope, mapScope, scopeNodeOf } from './scope.ts';
import { RuleViolationError } from './rule-violation.error.ts';
import { ValidationError } from './validation.error.ts';
import type { InputWrite } from '../auth/input-write.ts';

/**
 * Runs pipes of one mode on a value; a pipe that throws is a mistake in its code. A pipe of the
 * `items`, `keys` or `values` scope runs on every such part; `REMOVE` leaves that part out.
 * @internal
 */
export function runPipes(
  value: unknown,
  list: readonly FieldPipe[] | undefined,
  mode: PipeMode,
  field: FieldInfo,
): unknown {
  if (list === undefined) {
    // Most fields have no pipes of a mode: no list and no loop (server-532).
    return value;
  }
  let current = value;
  for (const pipe of list) {
    if (current === REMOVE) {
      break;
    }
    const { scope } = pipe;
    const ctx = {
      mode,
      owner: field.owner,
      field: field.name,
      scope,
      node: scopeNodeOf(field.node, scope) ?? field.node,
    };
    try {
      current =
        scope === 'self'
          ? pipe.spec.transform(current, pipe.options, ctx)
          : mapScope(
              current,
              scope,
              (part) => pipe.spec.transform(part, pipe.options, ctx),
              REMOVE,
            );
    } catch (e) {
      throw DeveloperError.from(
        e,
        `Pipe ${pipe.spec.fqn} threw on ${field.name}; pipes never throw`,
        {
          $code: 'leyyo.core.pipe.failed',
          pipe: pipe.spec.fqn,
          field: field.name,
          hint: 'A pipe only reshapes a value; rejecting a value is the job of a validator, which reports a violation instead of throwing.',
          fix: `Make the transform of ${pipe.spec.fqn} return the value unchanged when it cannot handle it, and check the value with a validator (defineValidator) on ${field.name}.`,
        },
      );
    }
  }
  return current;
}

function specOf(field: FieldInfo): FieldSpec | undefined {
  // A loop, not `find`: no closure per field (server-532).
  for (const spec of fieldsOf(field.owner)) {
    if (spec.name === field.name) {
      return spec;
    }
  }
  return undefined;
}

/** The walk options of the input settings. */
type InputDefaults = Pick<WalkOptions, 'extra' | 'maxItems' | 'maxKeys' | 'maxDepth' | 'maxIssues'>;

/** The defaults of InputConfig, until the config is loaded. */
const PRELOAD_DEFAULTS: InputDefaults = Object.freeze({
  extra: 'strip',
  maxItems: 10_000,
  maxKeys: 1_000,
  maxDepth: 64,
  maxIssues: 100,
});

/** The options of the last loaded input settings, kept while the same section is loaded. */
let loadedDefaults: { readonly section: InputConfig; readonly options: InputDefaults } | undefined;

/** The application's input settings (`INPUT_*`), once the config is loaded. */
function inputDefaults(): InputDefaults {
  if (!config.isLoaded) {
    return PRELOAD_DEFAULTS;
  }
  const input = config.get(InputConfig);
  if (loadedDefaults?.section !== input) {
    loadedDefaults = {
      section: input,
      options: Object.freeze({
        extra: input.extra,
        maxItems: input.maxItems,
        maxKeys: input.maxKeys,
        maxDepth: input.maxDepth,
        maxIssues: input.maxIssues,
      }),
    };
  }
  return loadedDefaults.options;
}

/**
 * Which raw inputs of handlers came as JSON: a transport marks the object it built from a JSON
 * body, with the top-level fields it took from a text source instead (the path, the query, a
 * header), and the handler's input pipeline reads that object as JSON (`WalkOptions.json`): no
 * `"yes"` for a boolean, no `"22"` for a number (common-1725). An input not marked is read
 * leniently, as a text source needs.
 */
export interface JsonInput {
  /**
   * Marks `raw` as a JSON body.
   * @param raw The object built from the body.
   * @param except Its top-level fields that came from a text source; a set is kept, not copied.
   */
  mark(raw: object, except?: Iterable<string>): void;
  /** The mark of `raw`, when it has one. */
  of(raw: unknown): { readonly except: ReadonlySet<string> } | undefined;
}

/** The mark of a body without a field of a text source: one object for every body. */
const WHOLE_JSON: { readonly except: ReadonlySet<string> } = Object.freeze({
  except: new Set<string>(),
});

class JsonInputImpl implements JsonInput {
  private readonly _marks = new WeakMap<object, { readonly except: ReadonlySet<string> }>();

  mark(raw: object, except: Iterable<string> = []): void {
    // A set (the fields of a route, the same at every call) is kept as it is: a copy a body was the
    // most of what a write left behind for the old generation (common-1892).
    const fields = except instanceof Set ? (except as ReadonlySet<string>) : new Set(except);
    this._marks.set(raw, fields.size === 0 ? WHOLE_JSON : { except: fields });
  }

  of(raw: unknown): { readonly except: ReadonlySet<string> } | undefined {
    return typeof raw === 'object' && raw !== null ? this._marks.get(raw) : undefined;
  }
}

/** The JSON marks of the raw inputs of handlers. */
export const jsonInput: JsonInput = new JsonInputImpl();

/** Options of `parseInput`. */
export interface ParseOptions extends CastOptions {
  /**
   * Validation groups of this input, e.g. `['create']`: validators of fields with `@Groups` run
   * only when one of their groups is asked for; without groups they do not run.
   */
  readonly groups?: readonly string[];
}

/** Whether the field's validators run by its groups; `@ValidateIf` is decided on the cast object. */
function isInGroups(spec: FieldSpec, groups: readonly string[] | undefined): boolean {
  return spec.groups === undefined || spec.groups.keys.some((k) => groups?.includes(k) === true);
}

/** The pipeline around one field: pipes, cast, pipes, validators, pipes. Cast mode only. */
function runField(
  raw: unknown,
  field: FieldInfo,
  ctx: WalkContext,
  groups: readonly string[] | undefined,
): Visited {
  const spec = specOf(field);
  if (spec === undefined || ctx.mode !== 'cast') {
    return ctx.visit(raw, field.node, field.name);
  }
  const { name } = field;
  if (raw !== undefined) {
    const deprecation = deprecationMarks.ofMember(field.owner, name);
    if (deprecation !== undefined) {
      // A deprecated field is still read, with the warning.
      deprecationMarks.warn(field.owner, name, deprecation);
    }
  }
  const input = runPipes(raw, spec.pipes.get('beforeCast'), 'beforeCast', field);
  // The field's validators check the formats of its own type; a format inside it checks itself.
  const cast = ctx.visitAsField(name, input, field.node);
  if (cast === FAILED) {
    return FAILED;
  }
  const value = runPipes(cast, spec.pipes.get('beforeValidate'), 'beforeValidate', field);
  const { validateIf } = spec;
  const inGroups = isInGroups(spec, groups);
  if (validateIf === undefined || !inGroups) {
    return finishField(value, spec, field, ctx, inGroups);
  }
  // The condition reads the cast object, never the raw input: a value the caller shaped to fail
  // the condition (`' company '`, `"true"`, an undeclared or server-set key) is not what the
  // handler gets, so it must not decide whether the field is checked (01b-01).
  const { output } = field;
  if (field.defer === undefined || output === undefined) {
    return finishField(value, spec, field, ctx, validateIf(output ?? {}));
  }
  field.defer({
    decide: () => validateIf(output),
    finish: (shouldValidate) => finishField(value, spec, field, ctx, shouldValidate),
  });
  // The value until the condition is decided: the other conditions see it as cast.
  return value;
}

/**
 * The validators of a field (when `shouldValidate`), then its `afterValidate` pipes. They run as
 * written, but a pattern rule skips a value or a part that a length or size rule refuses.
 */
function finishField(
  value: unknown,
  spec: FieldSpec,
  field: FieldInfo,
  ctx: WalkContext,
  shouldValidate: boolean,
): Visited {
  const violationsBefore = ctx.violations.length;
  if (shouldValidate && spec.validators.length > 0) {
    const waiting = boundsFirst.of(spec, field);
    ctx.at(field.name, () => {
      for (const validator of spec.validators) {
        const bounds = waiting?.get(validator);
        if (bounds !== undefined && boundsFirst.isBroken(bounds.whole, value, field, ctx)) {
          continue;
        }
        if (validator.scope === 'self') {
          checkPart(validator, value, ctx);
        } else {
          eachScope(value, validator.scope, (part, segment) => {
            if (bounds !== undefined && boundsFirst.isBroken(bounds.part, part, field, ctx)) {
              return;
            }
            ctx.at(segment, () => {
              checkPart(validator, part, ctx);
            });
          });
        }
      }
    });
    if (ctx.violations.length > violationsBefore) {
      return FAILED;
    }
  }
  const result = runPipes(value, spec.pipes.get('afterValidate'), 'afterValidate', field);
  learnPii(result, spec, field);
  return result;
}

/** One validator on a value or a part of it; empty values pass unless it runs on them. */
function checkPart(validator: FieldValidator, part: unknown, ctx: WalkContext): void {
  if ((part === undefined || part === null) && validator.spec.runOnEmpty !== true) {
    return;
  }
  const params = validator.spec.check(part, validator.options, ctx);
  if (params !== undefined) {
    ctx.violation(RuleViolationError.of(validator.spec, ctx.path, params));
  }
}

/**
 * A string that a field's log pipes (`@Pii`, `@Secret`) or its own mask (a validator or type of
 * personal data, `IsCardNumber`) would mask is remembered as personal data the moment it enters,
 * so the log masks it also where it later shows up bare. The strings of a list, set, map or record
 * field are learnt one by one (`@Pii() emails: string[]`, common-1458).
 */
function learnPii(value: unknown, spec: FieldSpec, field: FieldInfo): void {
  if (value === undefined || value === null) {
    return;
  }
  const items = typeof value === 'string' ? undefined : itemsOf(value);
  if (typeof value !== 'string' && items?.some((item) => typeof item === 'string') !== true) {
    return;
  }
  const logPipes = spec.pipes.get('log');
  const masked =
    logPipes !== undefined && logPipes.length > 0
      ? runPipes(value, logPipes, 'log', field)
      : fieldMasker.own(value, spec);
  if (masked === undefined || masked === value) {
    return;
  }
  if (typeof value === 'string') {
    knownPii.add(value);
    return;
  }
  // Item by item where the mask kept the shape; all of them where it replaced the whole value.
  const maskedItems = itemsOf(masked);
  for (const [index, item] of (items ?? []).entries()) {
    if (typeof item === 'string' && maskedItems?.[index] !== item) {
      knownPii.add(item);
    }
  }
}

/**
 * The items of a list, set or array, the values of a map or a plain record (in their order, as
 * `fieldMasker.each` keeps it); `undefined` for any other value.
 */
function itemsOf(value: unknown): readonly unknown[] | undefined {
  if (Array.isArray(value) || value instanceof Set) {
    return [...(value as Iterable<unknown>)];
  }
  if (value instanceof Map) {
    return [...(value as Map<unknown, unknown>).values()];
  }
  return isPlainObject(value) ? Object.values(value) : undefined;
}

/** Options of `checkRule`. */
export interface CheckRuleOptions {
  /** The path of the checked value in violations, e.g. `$.limit`; `$` by default. */
  readonly path?: string;
  /**
   * Most violations collected; the parts after them are not checked, so a list of a million
   * items cannot make a million errors (each with a stack). The application's `INPUT_MAX_ISSUES`
   * (100) by default.
   */
  readonly maxIssues?: number;
}

/**
 * Runs the validator a decorator applies on a value outside a DTO, e.g.
 * `checkRule(MinLength(3), name, { path: '$.name' })`, and answers its violations: none when it
 * passes, one per broken item, key or value for a scoped rule (`MinLength.items(3)`), at most
 * `maxIssues`. Empty values pass unless the validator runs on them; dynamic options are read now.
 * @throws {DeveloperError} `leyyo.core.rule.not-validator` when the decorator is not a validator's.
 */
export function checkRule(
  decorator: unknown,
  value: unknown,
  options: CheckRuleOptions = {},
): readonly RuleViolationError[] {
  const rule = ruleOf(decorator);
  if (rule?.kind !== 'validator') {
    throw new DeveloperError(
      'leyyo.core.rule.not-validator',
      'checkRule takes a decorator made by defineValidator',
      {
        kind: rule?.kind ?? typeof decorator,
        hint: 'checkRule runs the validate function of a rule; pipes, transforms and other decorators have none.',
        fix: "Pass a validator's decorator, e.g. checkRule(MinLength(3), value, { path: '$.name' }); a pipe is applied on a DTO field instead.",
      },
    );
  }
  const { spec, scope } = rule;
  const ruleOptions = dynamicOptions.read(rule.options, spec.validate);
  const ctx = new WalkContext('check', resolveType, {
    ...(options.path === undefined ? {} : { path: options.path }),
  });
  const violations: RuleViolationError[] = [];
  const maxIssues = Math.max(1, options.maxIssues ?? inputDefaults().maxIssues ?? 100);
  const check = (part: unknown): void => {
    if (violations.length >= maxIssues) {
      return;
    }
    if ((part === undefined || part === null) && spec.runOnEmpty !== true) {
      return;
    }
    const params = spec.check(part, ruleOptions, ctx);
    if (params !== undefined) {
      violations.push(RuleViolationError.of(spec, ctx.path, params));
    }
  };
  if (scope === 'self') {
    check(value);
  } else {
    eachScope(value, scope, (part, segment) => {
      ctx.at(segment, () => {
        check(part);
      });
    });
  }
  return violations;
}

/** The field runner of an input without validation groups. */
const UNGROUPED_RUNNER: FieldRunner = (raw, field, walk) => runField(raw, field, walk, undefined);

/** The field runners by the groups list of the input; a handler passes the same list every call. */
const groupedRunners = new WeakMap<readonly string[], FieldRunner>();

/** The field runner of a parse, made once per groups list, not per call (server-532). */
function fieldRunnerOf(groups: readonly string[] | undefined): FieldRunner {
  if (groups === undefined) {
    return UNGROUPED_RUNNER;
  }
  let runner = groupedRunners.get(groups);
  if (runner === undefined) {
    runner = (raw, field, walk): Visited => runField(raw, field, walk, groups);
    groupedRunners.set(groups, runner);
  }
  return runner;
}

/**
 * Takes input into a type through the whole input pipeline: for each DTO field `beforeCast`
 * pipes, cast, `beforeValidate` pipes, validators, `afterValidate` pipes; nested DTOs, lists and
 * maps in the same pass. Every problem is collected, up to `maxIssues` (`INPUT_MAX_ISSUES`, 100):
 * then the walk stops and the list ends with a `TooManyIssuesError`.
 * @throws {ValidationError} with one item per wrong value or broken rule.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- T is the caller's expected type
export function parseInput<T = unknown>(
  value: unknown,
  type: TypeInput,
  options: ParseOptions = {},
): T {
  const node = toNode(type);
  const { groups, ...walkOptions } = options;
  const ctx = new WalkContext('cast', resolveType, {
    ...inputDefaults(),
    ...walkOptions,
    fieldRunner: fieldRunnerOf(groups),
  });
  const result = ctx.visit(value, node);
  if (result === FAILED || ctx.issues.length > 0 || ctx.violations.length > 0) {
    throw ValidationError.of([...ctx.issues, ...ctx.violations], {
      type: contractNames.textOf(node),
    });
  }
  return result as T;
}

/**
 * What the raw inputs of handlers write, as their transport says (common-1726): `@leyyo/server`
 * marks the input of a `POST` as `create` and of a `PUT` or `PATCH` as `change`, and the handler's
 * input pipeline checks the fields of its DTO against their write rules (`fieldGuard.authorizeInput`)
 * before the handler runs. An input not marked is not checked there.
 */
export interface InputWriteMarks {
  /** Marks `raw` as an input that writes. */
  mark(raw: object, write: InputWrite): void;
  /** The mark of `raw`, when it has one. */
  of(raw: unknown): InputWrite | undefined;
}

class InputWriteMarksImpl implements InputWriteMarks {
  private readonly _marks = new WeakMap<object, InputWrite>();

  mark(raw: object, write: InputWrite): void {
    this._marks.set(raw, write);
  }

  of(raw: unknown): InputWrite | undefined {
    return typeof raw === 'object' && raw !== null ? this._marks.get(raw) : undefined;
  }
}

/** The write marks of handler inputs. */
export const inputWriteMarks: InputWriteMarks = new InputWriteMarksImpl();

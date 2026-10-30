import { UnprocessableContentError } from '../errors/http.errors.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import type { ErrorParams } from '../errors/types.ts';
import { toNode, type CastOptions, type TypeInput } from '../types/cast.ts';
import { formatType } from '../types/node.ts';
import { resolveType } from '../types/type-registry.ts';
import { FAILED, WalkContext, type FieldInfo, type Visited } from '../types/walk.ts';
import './dto.ts';
import { knownPii } from './known-pii.ts';
import { fieldsOf, REMOVE, type FieldPipe, type FieldSpec, type PipeMode } from './rules.ts';
import { eachScope, mapScope, scopeNodeOf } from './scope.ts';

/** A value breaks a validator. Its code is the validator's FQN, also the i18n key of its text. */
@ErrorDef({ status: 422, fqn: 'leyyo.core.RuleViolationError', group: 'validation' })
export class RuleViolationError extends UnprocessableContentError {
  /** Where the value is, e.g. `$.user.name`. */
  get path(): string {
    return this.params['path'] as string;
  }
}

/**
 * Input does not pass the pipeline: `items` holds one `TypeMismatchError` per value of a wrong
 * type and one `RuleViolationError` per broken validator, each with its path.
 */
@ErrorDef({
  status: 422,
  message: 'Input is not valid',
  fqn: 'leyyo.core.ValidationError',
  group: 'validation',
})
export class ValidationError extends MultipleError {}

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
  let current = value;
  for (const pipe of list ?? []) {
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
        { $code: 'leyyo.core.pipe.failed', pipe: pipe.spec.fqn, field: field.name },
      );
    }
  }
  return current;
}

function specOf(field: FieldInfo): FieldSpec | undefined {
  return fieldsOf(field.owner).find((f) => f.name === field.name);
}

/** Options of `parseInput`. */
export interface ParseOptions extends CastOptions {
  /**
   * Validation groups of this input, e.g. `['create']`: validators of fields with `@Groups` run
   * only when one of their groups is asked for; without groups they do not run.
   */
  readonly groups?: readonly string[];
}

/** Whether the field's validators run: its groups and its `@ValidateIf`. */
function shouldValidate(
  spec: FieldSpec,
  field: FieldInfo,
  groups: readonly string[] | undefined,
): boolean {
  if (spec.groups !== undefined && !spec.groups.keys.some((k) => groups?.includes(k) === true)) {
    return false;
  }
  return spec.validateIf === undefined || spec.validateIf(field.parent ?? {});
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
  const input = runPipes(raw, spec.pipes.get('beforeCast'), 'beforeCast', field);
  const cast = ctx.visit(input, field.node, name);
  if (cast === FAILED) {
    return FAILED;
  }
  const value = runPipes(cast, spec.pipes.get('beforeValidate'), 'beforeValidate', field);
  const violationsBefore = ctx.violations.length;
  const validatorsToRun = shouldValidate(spec, field, groups) ? spec.validators : [];
  ctx.at(name, () => {
    for (const validator of validatorsToRun) {
      const check = (part: unknown): void => {
        if ((part === undefined || part === null) && validator.spec.runOnEmpty !== true) {
          return;
        }
        const params = validator.spec.check(part, validator.options, ctx);
        if (params !== undefined) {
          ctx.violation(violationOf(validator.spec.fqn, validator.spec.message, ctx.path, params));
        }
      };
      if (validator.scope === 'self') {
        check(value);
      } else {
        eachScope(value, validator.scope, (part, segment) => {
          ctx.at(segment, () => {
            check(part);
          });
        });
      }
    }
  });
  if (ctx.violations.length > violationsBefore) {
    return FAILED;
  }
  const result = runPipes(value, spec.pipes.get('afterValidate'), 'afterValidate', field);
  learnPii(result, spec, field);
  return result;
}

/**
 * A string that a field's log pipes would mask (`@Pii`, `@Secret`) is remembered as personal
 * data the moment it enters, so the log masks it also where it later shows up bare.
 */
function learnPii(value: unknown, spec: FieldSpec, field: FieldInfo): void {
  const logPipes = spec.pipes.get('log');
  if (typeof value !== 'string' || logPipes === undefined || logPipes.length === 0) {
    return;
  }
  if (runPipes(value, logPipes, 'log', field) !== value) {
    knownPii.add(value);
  }
}

function violationOf(
  code: string,
  message: string,
  path: string,
  params: ErrorParams,
): RuleViolationError {
  return new RuleViolationError(message, { ...params, path, rule: code });
}

/**
 * Takes input into a type through the whole input pipeline: for each DTO field `beforeCast`
 * pipes, cast, `beforeValidate` pipes, validators, `afterValidate` pipes; nested DTOs, lists and
 * maps in the same pass. Every problem is collected.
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
    ...walkOptions,
    fieldRunner: (raw, field, walk) => runField(raw, field, walk, groups),
  });
  const result = ctx.visit(value, node);
  const problems = [...ctx.issues, ...ctx.violations];
  if (result === FAILED || problems.length > 0) {
    throw ValidationError.of(problems, { type: formatType(node) });
  }
  return result as T;
}

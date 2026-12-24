import { DeveloperError } from '../errors/base.error.ts';
import { setOwn } from '../errors/param-tool.ts';
import type { AnyClass } from '../registry/registry.ts';
import { setClassTypeProvider } from '../types/type-registry.ts';
import { contractNames } from '../types/contract-names.ts';
import { substituteType, type TypeNode } from '../types/node.ts';
import { FAILED, type DeferredField, type FieldInfo, type TypeDef } from '../types/walk.ts';
import { RuleViolationError } from './rule-violation.error.ts';
import { logger } from '../log/logger.ts';
import {
  classRulesOf,
  extraModeOf,
  fieldsOf,
  genericsOf,
  isDto,
  isShape,
  markShapeValue,
  type FieldSpec,
} from './rules.ts';

const log = logger.named('leyyo.core.Dto');

/**
 * When the undeclared keys of a DTO were last logged, by side and class; at most once a minute
 * each, so a dropped output field never hides a dropped input field of the same DTO.
 */
const extraLogged = {
  input: new WeakMap<AnyClass, number>(),
  output: new WeakMap<AnyClass, number>(),
};
const EXTRA_LOG_MS = 60_000;

/** The warning about dropped keys, by the side they were dropped from, with its key. */
const DROPPED = {
  input: {
    key: 'leyyo.core.dto.input.dropped',
    message: 'undeclared input fields were dropped',
    fix: 'Declare the fields, or mark the DTO @AllowExtraProperties() or @Strict().',
  },
  output: {
    key: 'leyyo.core.dto.output.dropped',
    message: 'undeclared output fields were dropped',
    fix: 'Declare the fields in the DTO of the answer, or leave them out of what the handler returns.',
  },
} as const;

/** Logs the keys a DTO dropped (never their values), at most once a minute per DTO and side. */
function logDropped(
  cls: AnyClass,
  name: string,
  keys: readonly string[],
  side: 'input' | 'output',
): void {
  const now = Date.now();
  const logged = extraLogged[side];
  const last = logged.get(cls);
  if (last !== undefined && now - last < EXTRA_LOG_MS) {
    return;
  }
  logged.set(cls, now);
  log.warn(DROPPED[side].message, {
    // A key to find the case by in the logs, as developer warnings have.
    key: DROPPED[side].key,
    type: contractNames.textOf(name),
    keys,
    fix: DROPPED[side].fix,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Type of a DTO class: cast builds a new instance from a plain object (or another instance) and
 * walks every `@Field` with its type, then runs the rules of the class on the whole object (a
 * shape gives a plain object instead of an instance); check verifies an instance and its fields. Field initializers
 * are the defaults of missing fields. A generic DTO takes its type arguments from each use and
 * puts them into its field types.
 */
function dtoType(cls: AnyClass, name: string): TypeDef {
  // A shape (an interface or a type alias) has plain objects as values: no class, no `new`.
  const shape = isShape(cls);
  const create = (): Record<string, unknown> => {
    if (shape) {
      const made: Record<string, unknown> = {};
      markShapeValue(made, cls);
      return made;
    }
    if (cls.length > 0) {
      throw new DeveloperError(
        'leyyo.core.dto.constructor-params',
        `${name} is created by cast, so its constructor cannot take parameters`,
        {
          type: name,
          hint: 'cast creates a DTO with new and no arguments, then sets its fields; a constructor parameter would stay undefined.',
          fix: `Remove the constructor parameters of ${name}; give its fields initializers as defaults, or build it with a static factory method that calls cast.`,
        },
      );
    }
    return new (cls as unknown as new () => Record<string, unknown>)();
  };
  const { params, bound } = genericsOf(cls);
  // Field types with the type arguments of a use, by field type and by the argument list.
  const substituted = new WeakMap<TypeNode, WeakMap<readonly TypeNode[], TypeNode>>();
  const fieldNode = (node: TypeNode, args: readonly TypeNode[]): TypeNode => {
    if (params.length === 0 && bound.size === 0) {
      return node;
    }
    let byArgs = substituted.get(node);
    if (byArgs === undefined) {
      byArgs = new WeakMap();
      substituted.set(node, byArgs);
    }
    let result = byArgs.get(args);
    if (result === undefined) {
      const bindings = new Map(bound);
      params.forEach((param, index) => {
        const arg = args[index];
        if (arg !== undefined) {
          bindings.set(param, arg);
        }
      });
      result = substituteType(node, bindings);
      byArgs.set(args, result);
    }
    return result;
  };
  return {
    name,
    params: params.length,
    ...(params.length === 0 && bound.size === 0
      ? { plainClass: cls }
      : { genericClass: { cls, params, bound } }),
    apply(value, args, ctx) {
      if (ctx.mode === 'check' && !shape ? !(value instanceof cls) : !isRecord(value)) {
        return ctx.fail(name, value);
      }
      const input = value as Record<string, unknown>;
      const inputKeys = Object.keys(input);
      if (inputKeys.length > ctx.maxKeys) {
        return ctx.fail(name, value, `more than ${String(ctx.maxKeys)} keys`);
      }
      const output = ctx.mode === 'check' ? input : create();
      const fields = fieldsOf(cls);
      let hasFailed = false;
      // Fields whose validators wait for the whole cast object (`@ValidateIf`).
      const deferred: { readonly name: string; readonly work: DeferredField }[] = [];
      const isTypeOnly = ctx.isTypeOnly;
      for (const field of fields) {
        // A field the server sets takes nothing from a client's input; a value of this service
        // itself keeps it: a handler's answer (`side: 'output'`) or a DTO crossing an isolated
        // worker (`trusted`).
        const isServerSet =
          field.serverSet && ctx.mode === 'cast' && ctx.side === 'input' && !ctx.trusted;
        const given =
          Object.hasOwn(input, field.name) && !isServerSet ? input[field.name] : undefined;
        const raw = given === undefined && ctx.mode === 'cast' ? output[field.name] : given;
        if (isServerSet && raw === undefined) {
          // Nothing to check yet: the server sets it after the input is read, and its own value
          // is checked then; a required type (`PlainText`, not `| undefined`) must not refuse
          // every input meanwhile.
          continue;
        }
        // Without a field runner (an output, a plain cast) a field is walked by its type alone:
        // no closure and no field info per field (server-534: 300 000 of each for 100 000 DTOs).
        // One object per field and no closure: a cast field's `defer` is a method of its info
        // (common-1892).
        const result = isTypeOnly
          ? ctx.visit(raw, fieldNode(field.node, args), field.name)
          : ctx.visitInputField(
              raw,
              ctx.mode === 'cast'
                ? new CastField(
                    cls,
                    field.name,
                    fieldNode(field.node, args),
                    input,
                    output,
                    deferred,
                  )
                : {
                    owner: cls,
                    name: field.name,
                    node: fieldNode(field.node, args),
                    parent: input,
                  },
            );
        if (result === FAILED) {
          hasFailed = true;
        } else if (
          ctx.mode === 'cast' &&
          // An absent field that stays undefined gets no key: an interface DTO keeps the shape of
          // its JSON (a remote's answer equals the server's). A class keeps the key its field
          // declaration made.
          (result !== undefined ||
            Object.hasOwn(input, field.name) ||
            Object.hasOwn(output, field.name))
        ) {
          output[field.name] = result;
        }
      }
      if (deferred.length > 0 && !hasFailed) {
        // Every condition reads the same complete object before any of them runs its field; an
        // object with a failed field is incomplete, so its conditions are not asked.
        const decisions = deferred.map((d) => d.work.decide());
        deferred.forEach((d, index) => {
          const result = d.work.finish(decisions[index] === true);
          if (result === FAILED) {
            hasFailed = true;
          } else if (result !== undefined || Object.hasOwn(output, d.name)) {
            output[d.name] = result;
          }
        });
      }
      const extra = ctx.mode === 'cast' ? extraKeys(inputKeys, fields) : [];
      if (extra.length > 0) {
        // Read only when there are extra keys: three registry reads per object of a large
        // answer otherwise (server-532).
        const mode = extraModeOf(cls) ?? ctx.extra;
        // `reject` is about what a caller sends: on output the undeclared fields are dropped (a
        // new column of a row never breaks an answer; the user, 2026-11-20, todo [128]).
        if (mode === 'reject' && ctx.side === 'input') {
          for (const key of extra) {
            ctx.at(key, () => ctx.fail('nothing', input[key], 'unknown field'));
          }
          hasFailed = true;
        } else if (mode === 'allow') {
          // An own property even for `__proto__`: a plain assignment would swap the prototype of
          // the instance with what the caller sent.
          for (const key of extra) {
            // Kept as they came, inside the limits of the input; a key that sets a prototype is
            // refused on input (common-1459).
            const kept =
              ctx.side === 'input' && key === '__proto__'
                ? ctx.at(key, () => ctx.fail('nothing', input[key], 'a key that sets a prototype'))
                : ctx.at(key, () => ctx.opaque(input[key], 'unknown'));
            if (kept === FAILED) {
              hasFailed = true;
            } else {
              setOwn(output, key, kept);
            }
          }
        } else {
          logDropped(cls, name, extra, ctx.side);
        }
      }
      if (ctx.mode === 'cast' && ctx.side === 'input') {
        // A field the caller left out, or sent as null where the type takes none, stays absent: a
        // class field declaration (`isElectric?: boolean`) makes an own key of `undefined`, and
        // `{ ...stored, ...input }` would then wipe the stored value (nvl-t201, nvl-t136).
        // From the last field back: V8 deletes the property added last without turning the
        // object into a dictionary, so trailing optional fields leave it fast (common-1892).
        for (let index = fields.length - 1; index >= 0; index--) {
          const field = fields[index];
          if (
            field !== undefined &&
            Object.hasOwn(output, field.name) &&
            output[field.name] === undefined
          ) {
            Reflect.deleteProperty(output, field.name);
          }
        }
      }
      // The rules of the class check the whole object once its fields are right; only what a
      // caller sends: on output they are loose, as undeclared fields and formats are (01b-02).
      if (!hasFailed && ctx.mode === 'cast' && ctx.side === 'input') {
        for (const rule of classRulesOf(cls)) {
          const params = rule.spec.check(output, rule.options, ctx);
          if (params !== undefined) {
            // The message of the variant its check named, as for a rule of a field.
            ctx.violation(RuleViolationError.of(rule.spec, ctx.path, params));
            hasFailed = true;
          }
        }
      }
      return hasFailed ? FAILED : output;
    },
  };
}

/** The names of the fields of a DTO, made once per list of fields (`fieldsOf` keeps it). */
const fieldNames = new WeakMap<readonly FieldSpec[], ReadonlySet<string>>();

/** The keys of an input that are no field of the DTO. */
function extraKeys(inputKeys: readonly string[], fields: readonly FieldSpec[]): readonly string[] {
  let names = fieldNames.get(fields);
  if (names === undefined) {
    names = new Set(fields.map((f) => f.name));
    fieldNames.set(fields, names);
  }
  const known = names;
  return inputKeys.filter((k) => !known.has(k));
}

/**
 * The info of a field walked in cast mode; `defer` puts its work on the list of the object. A
 * method, not an arrow per field, which the bundle (esbuild `keepNames`) would name with a
 * `defineProperty` per field of every object cast (server-532).
 */
class CastField implements FieldInfo {
  constructor(
    readonly owner: AnyClass,
    readonly name: string,
    readonly node: TypeNode,
    readonly parent: Readonly<Record<string, unknown>>,
    readonly output: Readonly<Record<string, unknown>>,
    private readonly _deferred: { readonly name: string; readonly work: DeferredField }[],
  ) {}

  defer(work: DeferredField): void {
    this._deferred.push({ name: this.name, work });
  }
}

setClassTypeProvider((cls, name) => (isDto(cls) ? dtoType(cls, name) : undefined));

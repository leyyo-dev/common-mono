import { DeveloperError } from '../errors/base.error.ts';
import type { AnyClass } from '../registry/registry.ts';
import { setClassTypeProvider } from '../types/type-registry.ts';
import { substituteType, type TypeNode } from '../types/node.ts';
import { FAILED, type TypeDef } from '../types/walk.ts';
import { RuleViolationError } from './rule-violation.error.ts';
import { classRulesOf, dtoOptionsOf, fieldsOf, genericsOf, isDto, isShape } from './rules.ts';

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
      return {};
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
    apply(value, args, ctx) {
      if (ctx.mode === 'check' && !shape ? !(value instanceof cls) : !isRecord(value)) {
        return ctx.fail(name, value);
      }
      const input = value as Record<string, unknown>;
      const output = ctx.mode === 'check' ? input : create();
      const fields = fieldsOf(cls);
      let hasFailed = false;
      for (const field of fields) {
        const given = Object.hasOwn(input, field.name) ? input[field.name] : undefined;
        const raw = given === undefined && ctx.mode === 'cast' ? output[field.name] : given;
        const result = ctx.visitField(raw, {
          owner: cls,
          name: field.name,
          node: fieldNode(field.node, args),
          parent: input,
        });
        if (result === FAILED) {
          hasFailed = true;
        } else if (ctx.mode === 'cast') {
          output[field.name] = result;
        }
      }
      if (ctx.mode === 'cast' && dtoOptionsOf(cls).extra === 'reject') {
        const known = new Set(fields.map((f) => f.name));
        for (const key of Object.keys(input).filter((k) => !known.has(k))) {
          ctx.at(key, () => ctx.fail('nothing', input[key], 'unknown field'));
          hasFailed = true;
        }
      }
      // The rules of the class check the whole object once its fields are right.
      if (!hasFailed && ctx.mode === 'cast') {
        for (const rule of classRulesOf(cls)) {
          const params = rule.spec.check(output, rule.options, ctx);
          if (params !== undefined) {
            ctx.violation(
              new RuleViolationError(rule.spec.message, {
                ...params,
                path: ctx.path,
                rule: rule.spec.fqn,
              }),
            );
            hasFailed = true;
          }
        }
      }
      return hasFailed ? FAILED : output;
    },
  };
}

setClassTypeProvider((cls, name) => (isDto(cls) ? dtoType(cls, name) : undefined));

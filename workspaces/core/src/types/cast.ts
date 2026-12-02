import { DeveloperError } from '../errors/base.error.ts';
import './builtins.ts';
import { TypeCheckError } from './type-check.error.ts';
import { contractNames } from './contract-names.ts';
import { refType, type TypeNode } from './node.ts';
import { parseType } from './parser.ts';
import { classNode, resolveType } from './type-registry.ts';
import { FAILED, WalkContext, type WalkMode, type WalkOptions } from './walk.ts';

/** A type given as an expression (`'Map<string, integer>'`), a parsed tree or a class. */
export type TypeInput = string | TypeNode | (abstract new (...args: never[]) => unknown);

/** Options of `cast`. */
export type CastOptions = WalkOptions;

/** Result of `tryCast`. */
export type CastResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: TypeCheckError };

/** The tree of a type input: an expression is parsed, a class becomes its named node. */
export function toNode(type: TypeInput): TypeNode {
  if (typeof type === 'string') {
    return parseType(type);
  }
  return typeof type === 'function' ? classNode(type) : type;
}

/**
 * The type of a generic DTO (or another generic type) with its type arguments:
 * `generic(Page, OrderDto)` is `Page<OrderDto>`, for `@Output(generic(Page, OrderDto))`.
 * @throws {DeveloperError} `leyyo.core.type.not-generic` when the base is not a plain named type.
 */
export function generic(base: TypeInput, ...args: TypeInput[]): TypeNode {
  const node = toNode(base);
  if (node.kind !== 'ref' || node.args.length > 0) {
    const type = contractNames.labelOf(node);
    throw new DeveloperError(
      'leyyo.core.type.not-generic',
      `generic() needs a named type without arguments, not ${type}`,
      {
        type,
        hint: 'generic() adds the type arguments to a generic type, so it takes the bare type, not one that already has arguments.',
        fix: 'Pass the generic class and its arguments: generic(Page, OrderDto) for Page<OrderDto>.',
      },
    );
  }
  return refType(node.name, ...args.map((arg) => toNode(arg)));
}

function walk(
  mode: WalkMode,
  value: unknown,
  node: TypeNode,
  options?: WalkOptions,
): CastResult<unknown> {
  const ctx = new WalkContext(mode, resolveType, options);
  const result = ctx.visit(value, node);
  // A format inside the type (`Email[]`, a list item) reports a broken rule as a violation: it
  // fails the cast as a mismatch does, and is listed with its path and rule, never dropped (01b-02).
  if (result === FAILED || ctx.issues.length > 0 || ctx.violations.length > 0) {
    return {
      ok: false,
      error: TypeCheckError.of([...ctx.issues, ...ctx.violations], {
        type: contractNames.textOf(node),
      }),
    };
  }
  return { ok: true, value: result };
}

/**
 * Converts `value` to `type`, e.g. `cast('12', 'leyyo.core.Integer')` → `12`,
 * `cast({ a: '1' }, 'Map<string, boolean>')` → `Map { 'a' => true }`. Lenient by default
 * (numeric strings, boolean words, one-item arrays, single values for collections, `''` for
 * `undefined`); `strict: true` accepts exact types only. Inputs are never modified.
 * @throws {TypeCheckError} With one `TypeMismatchError` per wrong field.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- T is the caller's expected type
export function cast<T = unknown>(value: unknown, type: TypeInput, options?: CastOptions): T {
  const result = walk('cast', value, toNode(type), options);
  if (!result.ok) {
    throw result.error;
  }
  return result.value as T;
}

/** Like `cast`, but returns the error instead of throwing it. */
export function tryCast<T = unknown>(
  value: unknown,
  type: TypeInput,
  options?: CastOptions,
): CastResult<T> {
  return walk('cast', value, toNode(type), options) as CastResult<T>;
}

/**
 * Throws unless `value` already is of `type`; nothing is converted.
 * @throws {TypeCheckError} With one `TypeMismatchError` per wrong field.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- T is the caller's expected type
export function assertType<T = unknown>(
  value: unknown,
  type: TypeInput,
  options?: Omit<WalkOptions, 'strict'>,
): asserts value is T {
  const result = walk('check', value, toNode(type), options);
  if (!result.ok) {
    throw result.error;
  }
}

/** Whether `value` already is of `type`; nothing is converted. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- T is the caller's expected type
export function isType<T = unknown>(value: unknown, type: TypeInput): value is T {
  return walk('check', value, toNode(type)).ok;
}

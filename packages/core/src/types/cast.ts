import './builtins.ts';
import { TypeCheckError } from './errors.ts';
import { formatType, type TypeNode } from './node.ts';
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

/**
 * The tree of a type input.
 * @internal
 */
export function toNode(type: TypeInput): TypeNode {
  if (typeof type === 'string') {
    return parseType(type);
  }
  return typeof type === 'function' ? classNode(type) : type;
}

function walk(
  mode: WalkMode,
  value: unknown,
  node: TypeNode,
  options?: WalkOptions,
): CastResult<unknown> {
  const ctx = new WalkContext(mode, resolveType, options);
  const result = ctx.visit(value, node);
  if (result === FAILED || ctx.issues.length > 0) {
    return { ok: false, error: TypeCheckError.of(ctx.issues, { type: formatType(node) }) };
  }
  return { ok: true, value: result };
}

/**
 * Converts `value` to `type`, e.g. `cast('12', 'integer')` → `12`,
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

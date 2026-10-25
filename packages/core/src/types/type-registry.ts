import { DeveloperError } from '../errors/base.error.ts';
import { findByFqn, isValidFqn, setFqn } from '../registry/fqn.ts';
import type { TypeDef, WalkContext } from './walk.ts';

/** Options of `defineEnum` and `defineLiteral`. */
export interface EnumOptions<V extends string | number = string | number> {
  /** Extra spellings accepted by cast, e.g. `{ en: Language.English }`. Case-insensitive. */
  readonly alt?: Readonly<Record<string, V>>;
}

const builtins = new Map<string, TypeDef>();
const byFqn = new Map<string, TypeDef>();
const byShortName = new Map<string, TypeDef[]>();
const classDefs = new WeakMap<object, TypeDef>();

/**
 * Registers a built-in type (`string`, `Map`...).
 * @internal
 */
export function defineBuiltinType(def: TypeDef): void {
  builtins.set(def.name, def);
}

/**
 * Registers a type under its FQN, e.g. a format type of another package. It can then be used in
 * type expressions by its FQN, or by its last segment while that is unique.
 */
export function defineType(def: TypeDef): void {
  if (!isValidFqn(def.name) || !def.name.includes('.')) {
    throw new DeveloperError(
      'leyyo.core.type.invalid-name',
      `A custom type needs an FQN such as com.samet.Iban, not "${def.name}"`,
      { type: def.name },
    );
  }
  if (builtins.has(def.name) || byFqn.has(def.name)) {
    throw new DeveloperError('leyyo.core.type.duplicate', `Type "${def.name}" is already defined`, {
      type: def.name,
    });
  }
  byFqn.set(def.name, def);
  const shortName = def.name.slice(def.name.lastIndexOf('.') + 1);
  byShortName.set(shortName, [...(byShortName.get(shortName) ?? []), def]);
}

/**
 * Finds the definition of a type name: a built-in, a registered FQN, a class with that FQN, or
 * the short name of a registered type when it is unique.
 */
export function resolveType(name: string): TypeDef {
  const def = builtins.get(name) ?? byFqn.get(name) ?? classType(name);
  if (def !== undefined) {
    return def;
  }
  const candidates = byShortName.get(name) ?? [];
  if (candidates.length === 1 && candidates[0] !== undefined) {
    return candidates[0];
  }
  if (candidates.length > 1) {
    throw new DeveloperError(
      'leyyo.core.type.ambiguous',
      `Type "${name}" is ambiguous; use one of: ${candidates.map((c) => c.name).join(', ')}`,
      { type: name, candidates: candidates.map((c) => c.name) },
    );
  }
  throw new DeveloperError('leyyo.core.type.unknown', `Unknown type "${name}"`, { type: name });
}

/** A class with the FQN `name`, checked with `instanceof`. */
function classType(name: string): TypeDef | undefined {
  const target = findByFqn(name);
  if (typeof target !== 'function') {
    return undefined;
  }
  let def = classDefs.get(target);
  if (def === undefined) {
    const cls = target as abstract new (...args: never[]) => unknown;
    def = {
      name,
      apply: (value, _args, ctx) => (value instanceof cls ? value : ctx.fail(name, value)),
    };
    classDefs.set(target, def);
  }
  return def;
}

/** Values of an enum object, without the reverse entries TypeScript adds to numeric enums. */
function enumValues(
  target: Readonly<Record<string, string | number>>,
): Map<string, string | number> {
  const entries = new Map<string, string | number>();
  for (const [key, value] of Object.entries(target)) {
    const isReverse = typeof value === 'string' && target[value] === Number(key);
    if (!isReverse) {
      entries.set(key, value);
    }
  }
  return entries;
}

function choiceType<V extends string | number>(
  fqn: string,
  entries: ReadonlyMap<string, V>,
  alt: Readonly<Record<string, V>>,
): TypeDef {
  const values = [...entries.values()];
  const byLowerKey = new Map<string, V>();
  for (const [key, value] of [...entries, ...Object.entries(alt)]) {
    byLowerKey.set(key.toLowerCase(), value);
  }
  return {
    name: fqn,
    apply(value: unknown, _args, ctx: WalkContext) {
      if (values.includes(value as V)) {
        return value;
      }
      if (ctx.lenient && (typeof value === 'string' || typeof value === 'number')) {
        const text = String(value).trim();
        // The value written as text ("1" for a numeric enum), then a key or an alternative.
        const byValue = values.find((item) => String(item) === text);
        if (byValue !== undefined) {
          return byValue;
        }
        const byKey = byLowerKey.get(text.toLowerCase());
        if (byKey !== undefined) {
          return byKey;
        }
      }
      return ctx.fail(fqn, value);
    },
  };
}

/**
 * Registers an enum (a TypeScript `enum` or a plain object of values) as a type and gives it an
 * FQN. Cast accepts its values, its keys and `alt` spellings, all case-insensitive.
 */
export function defineEnum<V extends string | number>(
  target: Readonly<Record<string, V>>,
  fqn: string,
  options: EnumOptions<V> = {},
): void {
  setFqn(target, fqn);
  defineType(choiceType(fqn, enumValues(target) as Map<string, V>, options.alt ?? {}));
}

/** Registers a list of allowed values, e.g. `['draft', 'active'] as const`, as a type with an FQN. */
export function defineLiteral<V extends string | number>(
  values: readonly V[],
  fqn: string,
  options: EnumOptions<V> = {},
): void {
  setFqn(values, fqn);
  defineType(
    choiceType(fqn, new Map(values.map((value) => [String(value), value])), options.alt ?? {}),
  );
}

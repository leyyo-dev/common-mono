import { stereotypes } from '../registry/stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { deprecationCheck } from '../registry/deprecation-check.ts';
import { deprecationMarks, type DeprecatedOptions } from '../registry/deprecation-marks.ts';
import { findByFqn, isValidFqn, knownFqns, peekFqn, setFqn } from '../registry/fqn.ts';
import { refType, type IntersectionNode, type RefNode, type TypeNode } from './node.ts';
import { valueDisplays, type ValueDisplay } from './value-displays.ts';
import type { TypeDef, WalkContext } from './walk.ts';

/** Options of `defineEnum` and `defineLiteral`. */
export interface DefineEnumOptions<V extends string | number = string | number> {
  /** Extra spellings accepted by cast, e.g. `{ en: Language.English }`. Case-insensitive. */
  readonly alt?: Readonly<Record<string, V>>;
  /**
   * Values that still work but are going away, by value (its text for a number):
   * `{ 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } }`, checked like the
   * options of `@Deprecated`. An input or a config value that carries one is still taken, with
   * the `DeveloperWarning` `leyyo.core.deprecated.used` (once per value and process);
   * `deprecations.list()` names it `<FQN>#<value>`. Keep the value in the list until `removeIn`.
   */
  readonly deprecated?: Readonly<Partial<Record<`${V}`, DeprecatedOptions>>>;
  /**
   * What a menu, a combo or a badge shows next to the text of a value, by value (its text for a
   * number): `{ TR: { icon: 'flag-tr', color: '#d32f2f' } }` (leyyo `nam.6.5`). A literal or an
   * enum that gives one is shown with a `DisplayLookup`, one that does not (or gives `{}`) with a
   * `BaseLookup`. Read with `valueDisplays.of(fqn)`. Write it in place in the call, so `leyyo extract`
   * sees it and types `{Model}Lookup` as `DisplayLookup<{Model}>`.
   */
  readonly display?: Readonly<Partial<Record<`${V}`, ValueDisplay>>>;
}

const builtins = new Map<string, TypeDef>();
const byFqn = new Map<string, TypeDef>();
const byShortName = new Map<string, TypeDef[]>();
const classDefs = new WeakMap<object, TypeDef>();
/** Classes without an FQN, by the synthetic name their nodes carry. */
const unnamedClasses = new Map<string, object>();
const classNames = new WeakMap<object, string>();
let unnamedCounter = 0;

/** Builds the type of class with a richer behavior than `instanceof` (e.g. a DTO). */
export type ClassTypeProvider = (
  cls: abstract new (...args: never[]) => unknown,
  name: string,
) => TypeDef | undefined;
let classTypeProvider: ClassTypeProvider | undefined;

/** The node a walk uses for an intersection instead of walking its members one by one. */
export type IntersectionProvider = (node: IntersectionNode) => TypeNode | undefined;
let intersectionProvider: IntersectionProvider | undefined;

/**
 * Sets who merges intersections (the pipeline does: `A & B` of DTOs is one DTO).
 * @internal
 */
export function setIntersectionProvider(provider: IntersectionProvider): void {
  intersectionProvider = provider;
}

/** The merged node of an intersection, when its provider has one. */
export function mergedIntersection(node: IntersectionNode): TypeNode | undefined {
  return intersectionProvider?.(node);
}

/** Builds the type of a format, named by the FQN of its validator (`leyyo.rule.IsIban`). */
export type FormatTypeProvider = (name: string) => TypeDef | undefined;
let formatTypeProvider: FormatTypeProvider | undefined;

/**
 * Sets who builds the types of formats (the pipeline does, from the validators).
 * @internal
 */
export function setFormatTypeProvider(provider: FormatTypeProvider): void {
  formatTypeProvider = provider;
}

/**
 * Sets who builds class types (the pipeline does, for DTO classes).
 * @internal
 */
export function setClassTypeProvider(provider: ClassTypeProvider): void {
  classTypeProvider = provider;
}

/**
 * The type node of a class: its FQN when it has one, otherwise a synthetic name such as
 * `AddressDto$1`, known only to this registry.
 */
export function classNode(cls: abstract new (...args: never[]) => unknown): RefNode {
  const fqn = peekFqn(cls);
  if (fqn !== undefined) {
    return refType(fqn);
  }
  let name = classNames.get(cls);
  if (name === undefined) {
    unnamedCounter += 1;
    name = `${cls.name === '' ? 'Anonymous' : cls.name}$${String(unnamedCounter)}`;
    classNames.set(cls, name);
    unnamedClasses.set(name, cls);
  }
  return refType(name);
}

/**
 * The class a synthetic name of `classNode` stands for; `undefined` for any other name (an FQN, a
 * built-in). The synthetic name is the registry's own key and never names the class in a
 * contract (`contractNames`).
 * @internal
 */
export function unnamedClassOf(name: string): AnyClassOf | undefined {
  return unnamedClasses.get(name) as AnyClassOf | undefined;
}

type AnyClassOf = abstract new (...args: never[]) => unknown;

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
  addType(def);
  stereotypes.$leyyo.mark(def, 'type');
}

/** Registers a type under its FQN; enums and literals are registered this way too. */
function addType(def: TypeDef): void {
  if (!isValidFqn(def.name) || !def.name.includes('.')) {
    throw new DeveloperError(
      'leyyo.core.type.invalid-name',
      `A custom type needs an FQN such as com.yelmer.Iban, not "${def.name}"`,
      {
        type: def.name,
        hint: 'Custom types share one registry with every package, so each is named by a dotted FQN.',
        fix: `Name it with a dotted FQN of your package, e.g. defineType({ name: 'com.example.sales.${def.name.slice(def.name.lastIndexOf('.') + 1) || 'Iban'}', ... }).`,
      },
    );
  }
  if (builtins.has(def.name) || byFqn.has(def.name)) {
    throw new DeveloperError('leyyo.core.type.duplicate', `Type "${def.name}" is already defined`, {
      type: def.name,
      hint: 'A type is found by its FQN, so each FQN is defined once in the process (built-in names are taken too).',
      fix: `Define ${def.name} in one module and import it where needed, or give the second type another FQN.`,
    });
  }
  byFqn.set(def.name, def);
  const shortName = def.name.slice(def.name.lastIndexOf('.') + 1);
  byShortName.set(shortName, [...(byShortName.get(shortName) ?? []), def]);
}

/**
 * Finds the definition of a type name: a built-in, a registered FQN, a class with that FQN, the
 * FQN of a validator (a format: its primitive, the validator implied on a field), or the short
 * name of a registered type when it is unique.
 */
export function resolveType(name: string): TypeDef {
  const def =
    builtins.get(name) ??
    byFqn.get(name) ??
    classType(name, unnamedClasses.get(name)) ??
    formatTypeProvider?.(name);
  if (def !== undefined) {
    return def;
  }
  const candidates = byShortName.get(name) ?? [];
  if (candidates.length === 1 && candidates[0] !== undefined) {
    return candidates[0];
  }
  throw unresolvedType(name, candidates);
}

/**
 * Checks that a type name resolves as `resolveType` resolves it, without building the type of a
 * class (common-1746): the start checks the names of the mounted handlers' types this way.
 * @returns The class the name stands for (a class with that FQN, the synthetic name of
 * `classNode`, or the class made for a shape), whose fields a check then walks; `undefined` for
 * any other type (a built-in, an enum, a literal, a format, a unique short name).
 * @throws {DeveloperError} `leyyo.core.type.unknown`, `leyyo.core.type.ambiguous`, as
 * `resolveType`.
 * @internal
 */
export function checkTypeName(name: string): AnyClassOf | undefined {
  if (builtins.has(name) || byFqn.has(name)) {
    return undefined;
  }
  const target = unnamedClasses.get(name) ?? findByFqn(name);
  if (typeof target === 'function') {
    return target as AnyClassOf;
  }
  if (formatTypeProvider?.(name) !== undefined) {
    // A format or a shape; a shape has the class made for it, whose fields are walked.
    return shapeClassProvider?.(name);
  }
  const candidates = byShortName.get(name) ?? [];
  if (candidates.length === 1) {
    return undefined;
  }
  throw unresolvedType(name, candidates);
}

/** The error of a name no type has (`candidates` empty) or several have by their short name. */
function unresolvedType(name: string, candidates: readonly TypeDef[]): DeveloperError {
  if (candidates.length > 1) {
    return new DeveloperError(
      'leyyo.core.type.ambiguous',
      `Type "${name}" is ambiguous; use one of: ${candidates.map((c) => c.name).join(', ')}`,
      {
        type: name,
        candidates: candidates.map((c) => c.name),
        hint: 'A short type name works only while one registered type ends with it.',
        fix: `Write the full FQN instead of ${name}: ${candidates.map((c) => c.name).join(' or ')}.`,
      },
    );
  }
  const near = nearTypeNames(name);
  return new DeveloperError('leyyo.core.type.unknown', `Unknown type "${name}"`, {
    type: name,
    ...(near.length === 0 ? {} : { near }),
    hint: 'A type expression names built-in types, types made by defineType, enums, literals or classes with an FQN.',
    fix: `Check the spelling of ${name}${near.length === 0 ? '' : ` (near: ${near.join(', ')})`}; import the module that defines it before it is used, or pass the class itself instead of its name.`,
  });
}

/** At most this many near names in the error of an unknown type. */
const MAX_NEAR = 5;

/**
 * The registered names near an unknown one, for its error: the same class name in another
 * namespace (a moved or renamed namespace), a class name with a word added or dropped in the same
 * namespace (`Extra` -> `ExtraDto`), or a name at most two edits away (a misspelled class). Only computed for the error, so its cost never reaches a call.
 */
function nearTypeNames(name: string): string[] {
  const dot = name.lastIndexOf('.');
  const space = name.slice(0, dot + 1);
  const short = name.slice(dot + 1);
  const near: string[] = [];
  for (const known of new Set([...builtins.keys(), ...byFqn.keys(), ...knownFqns()])) {
    const knownDot = known.lastIndexOf('.');
    const knownShort = known.slice(knownDot + 1);
    // A suffix or a prefix added in the same namespace (`Extra` -> `ExtraDto`).
    const isGrown =
      known.slice(0, knownDot + 1) === space &&
      Math.min(short.length, knownShort.length) >= 3 &&
      (knownShort.includes(short) || short.includes(knownShort));
    if (knownShort === short || isGrown || isNear(known, name)) {
      near.push(known);
    }
  }
  return near.sort().slice(0, MAX_NEAR);
}

/** Whether `a` and `b` are at most two edits apart (Levenshtein, bounded). */
function isNear(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 2) {
    return false;
  }
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let row = 1; row <= a.length; row++) {
    const current = [row];
    let best = row;
    for (let column = 1; column <= b.length; column++) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1;
      const value = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + cost,
      );
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > 2) {
      return false;
    }
    previous = current;
  }
  return (previous[b.length] ?? 0) <= 2;
}

/** A class with the FQN `name` (or the synthetic name of a class without one). */
function classType(name: string, unnamed: object | undefined): TypeDef | undefined {
  const target = unnamed ?? findByFqn(name);
  if (typeof target !== 'function') {
    return undefined;
  }
  let def = classDefs.get(target);
  if (def === undefined) {
    const cls = target as abstract new (...args: never[]) => unknown;
    def = classTypeProvider?.(cls, name) ?? {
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

/**
 * The deprecated values of `options`, checked like `@Deprecated`'s options; each must be a value of
 * the literal or the enum.
 */
function deprecatedOf<V extends string | number>(
  fqn: string,
  values: readonly V[],
  options: DefineEnumOptions<V>,
): ReadonlyMap<string, DeprecatedOptions> {
  const out = new Map<string, DeprecatedOptions>();
  const given = (options.deprecated ?? {}) as Readonly<
    Record<string, DeprecatedOptions | undefined>
  >;
  for (const [value, deprecation] of Object.entries(given)) {
    if (deprecation === undefined) {
      continue;
    }
    if (!values.some((item) => String(item) === value)) {
      throw new DeveloperError(
        'leyyo.core.deprecated.unknown-value',
        `${fqn} deprecates ${value}, which is not one of its values`,
        {
          type: fqn,
          value,
          hint: 'A deprecated value still works until it is removed, so it stays in the list of values; a value not in it is a typo or was removed already.',
          fix: `Add ${value} back to the values of ${fqn} until its removeIn, or remove it from deprecated.`,
        },
      );
    }
    deprecationCheck.validate(deprecation, `The deprecation of ${value} in ${fqn}`);
    out.set(value, deprecation);
  }
  return out;
}

function choiceType<V extends string | number>(
  fqn: string,
  entries: ReadonlyMap<string, V>,
  alt: Readonly<Record<string, V>>,
  owner: object,
  deprecated: ReadonlyMap<string, DeprecatedOptions>,
): TypeDef {
  const values = [...entries.values()];
  const byLowerKey = new Map<string, V>();
  for (const [key, value] of [...entries, ...Object.entries(alt)]) {
    byLowerKey.set(key.toLowerCase(), value);
  }
  return {
    name: fqn,
    properties: { 'json-schema': () => ({ enum: values }) },
    // A value of the list goes out as it is; a key, an alternative or a text of a number is a
    // conversion, left to the walk.
    isExact: (value) => values.includes(value as V),
    isValue: (value) => values.includes(value as V),
    apply(value: unknown, _args, ctx: WalkContext) {
      // A deprecated value is still taken; an input (a call, a config value) is warned about it.
      const taken = (item: V): V => {
        if (deprecated.size > 0 && ctx.mode === 'cast' && ctx.side === 'input') {
          const deprecation = deprecated.get(String(item));
          if (deprecation !== undefined) {
            deprecationMarks.warnValue(owner, String(item), deprecation);
          }
        }
        return item;
      };
      if (values.includes(value as V)) {
        return taken(value as V);
      }
      if (
        ctx.isLenient &&
        !ctx.isJson &&
        (typeof value === 'string' || typeof value === 'number')
      ) {
        const text = String(value).trim();
        // The value written as text ("1" for a numeric enum), then a key or an alternative.
        const byValue = values.find((item) => String(item) === text);
        if (byValue !== undefined) {
          return taken(byValue);
        }
        const byKey = byLowerKey.get(text.toLowerCase());
        if (byKey !== undefined) {
          return taken(byKey);
        }
      }
      return ctx.failChoice(fqn, value, values);
    },
  };
}

/**
 * Registers an enum (a TypeScript `enum` or a plain object of values) as a type and gives it an
 * FQN. Cast accepts its values, its keys and `alt` spellings, all case-insensitive; `deprecated`
 * names values that are going away (see `DefineEnumOptions.deprecated`).
 * @throws {DeveloperError} `leyyo.core.deprecated.unknown-value` for a deprecated value that is
 * not a value of the enum, and the errors of `@Deprecated`'s checks (`leyyo.core.deprecated.*`);
 * `leyyo.core.display.unknown-value`, `unknown-field` and `invalid-field` for a wrong `display`.
 */
export function defineEnum<V extends string | number>(
  target: Readonly<Record<string, V>>,
  fqn: string,
  options: DefineEnumOptions<V> = {},
): void {
  const entries = enumValues(target) as Map<string, V>;
  const deprecated = deprecatedOf(fqn, [...entries.values()], options);
  const displays = valueDisplays.check(fqn, [...entries.values()], options.display);
  setFqn(target, fqn);
  addType(choiceType(fqn, entries, options.alt ?? {}, target, deprecated));
  deprecationMarks.markValues(target, deprecated);
  valueDisplays.mark(target, displays);
  stereotypes.$leyyo.mark(target, 'enum');
}

/**
 * Registers a list of allowed values, e.g. `['draft', 'active'] as const`, as a type with an FQN;
 * `deprecated` names values that are going away:
 * `defineLiteral(OrderStatusItems, FQN.of('OrderStatus'), { deprecated: { 'legacy-hold': { since:
 * '2.4', removeIn: '3.0', use: 'on-hold' } } })` (see `DefineEnumOptions.deprecated`).
 * @throws {DeveloperError} `leyyo.core.deprecated.unknown-value` for a deprecated value that is
 * not in the list, and the errors of `@Deprecated`'s checks (`leyyo.core.deprecated.*`);
 * `leyyo.core.display.unknown-value`, `unknown-field` and `invalid-field` for a wrong `display`.
 */
export function defineLiteral<V extends string | number>(
  values: readonly V[],
  fqn: string,
  options: DefineEnumOptions<V> = {},
): void {
  const deprecated = deprecatedOf(fqn, values, options);
  const displays = valueDisplays.check(fqn, values, options.display);
  setFqn(values, fqn);
  addType(
    choiceType(
      fqn,
      new Map(values.map((value) => [String(value), value])),
      options.alt ?? {},
      values,
      deprecated,
    ),
  );
  deprecationMarks.markValues(values, deprecated);
  valueDisplays.mark(values, displays);
  stereotypes.$leyyo.mark(values, 'literal');
}

/**
 * The class a type node names (by FQN or by the synthetic name of `classNode`), or the class made
 * for a shape of that FQN, if any; e.g. to walk the fields of a nested DTO when building a schema.
 */
export function classOfNode(
  node: RefNode,
): (abstract new (...args: never[]) => unknown) | undefined {
  const target = unnamedClasses.get(node.name) ?? findByFqn(node.name);
  if (typeof target === 'function') {
    return target as abstract new (...args: never[]) => unknown;
  }
  // A registered type (a built-in, an enum, a literal, a defineType) is no shape: asking the
  // records for it would read every types.json while the config loads.
  if (builtins.has(node.name) || byFqn.has(node.name)) {
    return undefined;
  }
  // A shape (a plain interface named by its FQN) stands for the class made for it, so every reader
  // of DTO fields (documents, schemas, contracts) reads shapes as they read classes.
  return shapeClassProvider?.(node.name);
}

/** Gives the class made for a shape, by its FQN. */
export type ShapeClassProvider = (
  fqn: string,
) => (abstract new (...args: never[]) => unknown) | undefined;
let shapeClassProvider: ShapeClassProvider | undefined;

/**
 * Sets who makes the classes of shapes (the pipeline does, from the type records).
 * @internal
 */
export function setShapeClassProvider(provider: ShapeClassProvider): void {
  shapeClassProvider = provider;
}

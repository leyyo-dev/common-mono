import { setOwn } from '../errors/param-tool.ts';
import type { AnyClass } from '../registry/registry.ts';
import { List } from '../types/list.ts';
import type { TypeNode } from '../types/node.ts';
import { resolveType } from '../types/type-registry.ts';
import { runPipes } from './input.ts';
import { fieldGuard, type AccessCaller } from '../auth/auth.ts';
import { knownPii } from './known-pii.ts';
import type { RuleSet } from './rule-set.ts';
import { definePipe, fieldsOf, isDto, REMOVE, type FieldSpec } from './rules.ts';

/** How `@Pii` masks a value: by its type's mask (default), entirely, partly, or not at all. */
export type PiiMask = 'type' | 'full' | 'partial' | 'remove';

/** Options of `@Pii`. */
export interface PiiOptions {
  /**
   * `type` (default): the `mask` of the field's type (e.g. an email or a phone type), else
   * `full`. `full`: `***`. `partial`: only the last 4 characters stay. `remove`: the field is
   * left out.
   */
  readonly mask?: PiiMask;
}

const FULL = '***';

/** Applies `fn` to every item of a collection, keeping its kind; other values directly. */
function eachItem(value: unknown, fn: (item: unknown) => unknown): unknown {
  if (value instanceof List) {
    return List.from(value.map(fn));
  }
  if (Array.isArray(value)) {
    return value.map(fn);
  }
  if (value instanceof Set) {
    return new Set([...value].map(fn));
  }
  if (value instanceof Map) {
    return new Map([...value].map(([key, item]) => [key, fn(item)]));
  }
  return fn(value);
}

const full = (value: unknown): unknown => eachItem(value, () => FULL);

const partial = (value: unknown): unknown =>
  eachItem(value, (item) => {
    const text = typeof item === 'string' ? item : String(item);
    return text.length > 4 ? `${'*'.repeat(text.length - 4)}${text.slice(-4)}` : FULL;
  });

/** Masks a value by the `mask` of its declared type, walking collections and unions. */
function maskByType(value: unknown, node: TypeNode): unknown {
  switch (node.kind) {
    case 'ref': {
      const def = resolveType(node.name);
      if (def.mask !== undefined) {
        return def.mask(value);
      }
      const itemNode = ['Array', 'List', 'Set'].includes(node.name)
        ? node.args[0]
        : ['Map', 'Record'].includes(node.name)
          ? node.args[1]
          : undefined;
      if (itemNode !== undefined && typeof value === 'object' && value !== null) {
        if (node.name === 'Record') {
          return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, maskByType(item, itemNode)]),
          );
        }
        return eachItem(value, (item) => maskByType(item, itemNode));
      }
      return full(value);
    }
    case 'array':
      return eachItem(value, (item) => maskByType(item, node.item));
    case 'union': {
      // `Email | undefined`: the member that is not empty decides.
      const member = node.items.find(
        (item) =>
          !(item.kind === 'literal' && item.value === null) &&
          !(item.kind === 'ref' && ['undefined', 'null'].includes(item.name)),
      );
      return member === undefined ? full(value) : maskByType(value, member);
    }
    case 'literal':
    case 'tuple':
    case 'intersection':
      return full(value);
  }
}

/**
 * Marks a field as personal data: in the `log` mode (logs, error params) its value is masked by
 * the mask of its type, unless `mask` says otherwise. Empty values stay as they are.
 * @see GDPR
 */
export const Pii = definePipe<PiiOptions | undefined>({
  fqn: 'leyyo.core.Pii',
  mode: 'log',
  transform(value, options, ctx) {
    if (value === undefined || value === null) {
      return value;
    }
    switch (options?.mask ?? 'type') {
      case 'type':
        return maskByType(value, ctx.node);
      case 'full':
        return full(value);
      case 'partial':
        return partial(value);
      case 'remove':
        return REMOVE;
    }
  },
});

/** The output view of a `transform` in `response` mode. */
export interface ViewOptions {
  /** The view; fields with `@Expose` are sent only in their views, so none without a view. */
  readonly view?: string;
  /** The view's set; an `@Expose` of another set does not match. */
  readonly viewSet?: RuleSet;
  /**
   * Who receives the value, for the field rules of `fieldGuard` (a security package); read from the
   * active call when not given. Fields the caller may not see are left out.
   */
  readonly caller?: AccessCaller;
}

/**
 * Copies a value for the way out, running the field pipes of `mode` on every DTO instance it
 * contains: `response` before a value is sent, `log` before it is logged or put into an error.
 * `@Exclude` fields never leave; in `response` mode `@Expose` fields leave only in their views.
 * The input is never changed; shared and circular references are copied once.
 */
export function transform(
  value: unknown,
  mode: 'response' | 'log',
  options: ViewOptions = {},
): unknown {
  return copy(value, mode, new WeakMap(), options);
}

/** Whether a field leaves in this mode and view: never when excluded, by its views in responses. */
function isSent(field: FieldSpec, mode: 'response' | 'log', options: ViewOptions): boolean {
  if (field.exclude) {
    return false;
  }
  const expose = field.expose;
  if (mode === 'log' || expose === undefined) {
    return true;
  }
  const isSameSet =
    expose.set === undefined || options.viewSet === undefined || expose.set === options.viewSet;
  return options.view !== undefined && isSameSet && expose.keys.includes(options.view);
}

/** The fields of a DTO by name, made once per class (`fieldsOf` is cached too). */
const fieldMaps = new WeakMap<AnyClass, ReadonlyMap<string, FieldSpec>>();

function fieldMapOf(cls: AnyClass): ReadonlyMap<string, FieldSpec> {
  let map = fieldMaps.get(cls);
  if (map === undefined) {
    map = new Map(fieldsOf(cls).map((f) => [f.name, f]));
    fieldMaps.set(cls, map);
  }
  return map;
}

/** The copy of a value for logs and error params: `@Pii` fields masked. */
export function redact(value: unknown): unknown {
  return transform(value, 'log');
}

function copy(
  value: unknown,
  mode: 'response' | 'log',
  seen: WeakMap<object, unknown>,
  options: ViewOptions,
): unknown {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const known = seen.get(value);
  if (known !== undefined) {
    return known;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = value instanceof List ? new List() : [];
    seen.set(value, out);
    for (const item of value as unknown[]) {
      out.push(copy(item, mode, seen, options));
    }
    return out;
  }
  if (value instanceof Set) {
    const out = new Set<unknown>();
    seen.set(value, out);
    for (const item of value) {
      out.add(copy(item, mode, seen, options));
    }
    return out;
  }
  if (value instanceof Map) {
    const out = new Map<unknown, unknown>();
    seen.set(value, out);
    for (const [key, item] of value) {
      out.set(key, copy(item, mode, seen, options));
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value) as object | null;
  const cls = (proto as { constructor?: unknown } | null)?.constructor;
  const isPlain = proto === null || proto === Object.prototype;
  const dto = !isPlain && typeof cls === 'function' && isDto(cls as AnyClass);
  if (!isPlain && !dto) {
    // Dates, buffers, class instances that are not DTOs: kept as they are.
    return value;
  }
  const out = Object.create(proto) as object;
  seen.set(value, out);
  const fields = dto ? fieldMapOf(cls as AnyClass) : undefined;
  // Logs see every field; only responses follow the caller's field rules.
  const isVisible =
    dto && mode === 'response' ? fieldGuard.viewerOf(cls as AnyClass, options.caller) : undefined;
  for (const key of Object.keys(value)) {
    const item = copy((value as Record<string, unknown>)[key], mode, seen, options);
    const field: FieldSpec | undefined = fields?.get(key);
    if (field !== undefined && !isSent(field, mode, options)) {
      continue;
    }
    if (isVisible !== undefined && !isVisible(key)) {
      continue;
    }
    const result =
      field === undefined
        ? item
        : runPipes(item, field.pipes.get(mode), mode, {
            owner: cls as AnyClass,
            name: key,
            node: field.node,
          });
    if (mode === 'log' && typeof item === 'string' && result !== item) {
      // Seen as personal data now: masked also where it shows up bare later.
      knownPii.add(item);
    }
    if (result !== REMOVE) {
      setOwn(out, key, result);
    }
  }
  return out;
}

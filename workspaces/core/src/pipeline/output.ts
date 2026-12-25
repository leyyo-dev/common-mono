import { setOwn } from '../errors/param-tool.ts';
import type { AnyClass } from '../registry/registry.ts';
import { List } from '../types/list.ts';
import { runPipes } from './input.ts';
import { fieldGuard, type AccessCaller } from '../auth/auth.ts';
import { knownPii } from './known-pii.ts';
import { fieldMasker } from './field-masker.ts';
import type { RuleSet } from './rule-set.ts';
import { definePipe, fieldsOf, isDto, REMOVE, shapeOfValue, type FieldSpec } from './rules.ts';

/**
 * How `@Pii` masks a value: by the mask of its validator or type (default), entirely, partly, not
 * at all, or by leaving it out.
 */
export type PiiMask = 'type' | 'full' | 'partial' | 'none' | 'remove';

/** Options of `@Pii`. */
export interface PiiOptions {
  /**
   * `type` (default): the `mask` of a validator on the field (`@Email()`) or of its type (a
   * format type such as `leyyo.core.Email`): `e***@mail.example`; without one, `full`.
   * `full`: `***`. `partial`: only the last 4 characters stay. `none`: the value stays as it is,
   * for a field whose validator or type would mask it on its own (`@Pii({ mask: 'none' })` on a
   * card number logged in full on purpose). `remove`: the field is left out.
   */
  readonly mask?: PiiMask;
}

/**
 * Marks a field as personal data: in the `log` mode (logs, error params) its value is masked by
 * the mask of a validator on the field or of its type, unless `mask` says otherwise. Empty values
 * stay as they are. A field whose validator or type has a mask (`IsCardNumber`, `leyyo.core.Email`)
 * is masked so also without `@Pii`.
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
      case 'type': {
        const field = fieldsOf(ctx.owner).find((f) => f.name === ctx.field);
        return fieldMasker.byRule(value, field, ctx.scope) ?? fieldMasker.byType(value, ctx.node);
      }
      case 'full':
        return fieldMasker.full(value);
      case 'partial':
        return fieldMasker.partial(value);
      case 'none':
        return value;
      case 'remove':
        return REMOVE;
    }
  },
});

/** The pipes that decide how a field shows in logs; without one, its own mask applies. */
const MASKING_PIPES: ReadonlySet<string> = new Set(['leyyo.core.Pii', 'leyyo.core.Secret']);

/** Whether `@Pii` or `@Secret` decides how the field shows in logs. */
function hasMaskingPipe(field: FieldSpec): boolean {
  return field.pipes.get('log')?.some((pipe) => MASKING_PIPES.has(pipe.spec.fqn)) === true;
}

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
 * `@Exclude` fields never leave; in `response` mode `@Secret` fields never leave (they are read
 * from input only, `writeOnly` in the OpenAPI document) and `@Expose` fields leave only in their
 * views. The input is never changed; shared and circular references are copied once.
 */
export function transform(
  value: unknown,
  mode: 'response' | 'log',
  options: ViewOptions = {},
): unknown {
  return copy(value, mode, new WeakMap(), options, 0);
}

/** A value whose response form is being made: met again, the value has a circle. */

/** The state of one `transformShared`: the values met, whether one had a circle. */
interface ShareWalk {
  /** The objects being walked now, from the root down: one met again is a circle. */
  readonly open: Set<object>;
  /** The copies made so far, so an object met twice gets the same copy. */
  readonly copies: Map<object, unknown>;
  /** What the walk knows of each class of the answer, found once per walk (server-534). */
  readonly plans: Map<unknown, SharePlan | undefined>;
  hasCircle: boolean;
  /** Whether `JSON.stringify` writes the result, not `serialize`: a `toJSON` is asked there. */
  readonly isJson: boolean;
  /** The key of the value walked next, as `toJSON` gets it. */
  key: string;
  /** Whether the object walked now has an object among its values. */
  hasObjectChild: boolean;
}

/** What a DTO class gives in this walk: the fields that never leave, the response pipes. */
interface SharePlan {
  readonly fields: ReadonlyMap<string, FieldSpec>;
  /** Fields excluded, secret, or of other views. */
  readonly dropped: ReadonlySet<string>;
  /** Fields with response pipes. */
  readonly piped: ReadonlyMap<string, FieldSpec>;
  /** The keys the caller may see, when the class limits them (`fieldGuard`). */
  readonly isVisible: ((key: string) => unknown) | undefined;
}

/**
 * The response form of a value as `transform` makes it, sharing every object, array, set and map
 * in which nothing changes instead of copying it: only for a caller that copies the result again
 * and never changes it (the handler's `serialize`), so an answer of many DTOs that need no pipe,
 * view or field rule is not copied twice (server-534). A field with response pipes gets a copy of
 * its value, so a pipe never sees the caller's object. A value with a circle is copied by
 * `transform` (the circle is kept, as `transform` keeps it).
 * @internal
 */
export function transformShared(value: unknown, options: ViewOptions = {}): unknown {
  const walk: ShareWalk = {
    open: new Set(),
    copies: new Map(),
    plans: new Map(),
    hasCircle: false,
    hasObjectChild: false,
    isJson: false,
    key: '',
  };
  const result = share(value, walk, options, 0);
  return walk.hasCircle ? transform(value, 'response', options) : result;
}

/**
 * The response form of an object that `JSON.stringify` writes next, not `serialize`: the fields
 * that never leave are taken out of what is written, so a value with a `toJSON` is asked for its
 * answer first, itself and not a copy (common-t2220). The value itself when nothing of it changes;
 * `undefined` when something does and it holds itself, which has no JSON.
 * @internal
 */
export function transformJson(value: object, options: ViewOptions): unknown {
  const walk: ShareWalk = {
    open: new Set(),
    copies: new Map(),
    plans: new Map(),
    hasCircle: false,
    hasObjectChild: false,
    isJson: true,
    key: '',
  };
  const result = share(value, walk, options, 0);
  return walk.hasCircle && result !== value ? undefined : result;
}

function share(value: unknown, walk: ShareWalk, options: ViewOptions, depth: number): unknown {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  if (depth >= RESPONSE_COPY_MAX_DEPTH) {
    return DEEP;
  }
  if (walk.open.has(value)) {
    // The result is thrown away: transform copies the value again.
    walk.hasCircle = true;
    return value;
  }
  const known = walk.copies.get(value);
  if (known !== undefined) {
    walk.hasObjectChild = true;
    return known;
  }
  walk.open.add(value);
  walk.hasObjectChild = false;
  const result = shareObject(value, walk, options, depth);
  walk.open.delete(value);
  // Set by the walk of its values (`shareObject` calls `share`), which the linter cannot see.
  const hasObjectChild = Reflect.get(walk, 'hasObjectChild');
  // A copy is kept, and so is an object with objects below it, so a shared part met again is not
  // walked again (a chain of diamonds would double each level). A leaf shared as it is (a DTO of
  // texts and numbers) is not kept: met again, it costs only its keys (server-534).
  if (result !== value || hasObjectChild) {
    walk.copies.set(value, result);
  }
  // Its parent has an object among its values: this one.
  walk.hasObjectChild = true;
  return result;
}

/** What `cls` gives in this walk; `undefined` for a class that is no DTO. */
function planOf(cls: unknown, walk: ShareWalk, options: ViewOptions): SharePlan | undefined {
  if (walk.plans.has(cls)) {
    return walk.plans.get(cls);
  }
  let plan: SharePlan | undefined;
  if (typeof cls === 'function' && isDto(cls as AnyClass)) {
    const fields = fieldMapOf(cls as AnyClass);
    const dropped = new Set<string>();
    const piped = new Map<string, FieldSpec>();
    for (const [name, field] of fields) {
      if (!isSent(field, 'response', options)) {
        dropped.add(name);
      } else if ((field.pipes.get('response')?.length ?? 0) > 0) {
        piped.set(name, field);
      }
    }
    plan = {
      fields,
      dropped,
      piped,
      isVisible: fieldGuard.viewerOf(cls as AnyClass, options.caller),
    };
  }
  walk.plans.set(cls, plan);
  return plan;
}

/** Whether `JSON.stringify` asks the value for its own answer. */
function hasToJson(value: object): value is object & { toJSON(key: string): unknown } {
  return typeof (value as { readonly toJSON?: unknown }).toJSON === 'function';
}

/**
 * Whether an instance of a class that is no DTO is written by its own fields, so a DTO it holds
 * must follow its field rules (common-t2218): not a date, bytes, a pattern or a stream.
 */
function isHolder(value: object): boolean {
  return !(
    value instanceof Date ||
    ArrayBuffer.isView(value) ||
    value instanceof RegExp ||
    Symbol.asyncIterator in value
  );
}

function shareObject(value: object, walk: ShareWalk, options: ViewOptions, depth: number): unknown {
  if (!walk.isJson) {
    return shareFields(value, walk, options, depth);
  }
  if (!isHolder(value)) {
    return value;
  }
  return hasToJson(value)
    ? shareAnswer(value, walk, options, depth)
    : shareFields(value, walk, options, depth);
}

/** A value that writes itself: its `toJSON` answer without what may not leave. */
function shareAnswer(
  value: object & { toJSON(key: string): unknown },
  walk: ShareWalk,
  options: ViewOptions,
  depth: number,
): unknown {
  let answer: unknown;
  try {
    answer = value.toJSON(walk.key);
  } catch {
    // `JSON.stringify` asks it again and fails the answer with the same error.
    return value;
  }
  if (typeof answer !== 'object' || answer === null || !isHolder(answer)) {
    return value;
  }
  if (answer !== value && walk.open.has(answer)) {
    walk.hasCircle = true;
    return value;
  }
  // The answer is not asked for a `toJSON` of its own, as `JSON.stringify` does not either.
  const isNew = !walk.open.has(answer);
  if (isNew) {
    walk.open.add(answer);
  }
  let shared = shareFields(answer, walk, options, depth);
  if (isNew) {
    walk.open.delete(answer);
  }
  const plan =
    answer === value || Array.isArray(answer)
      ? undefined
      : planOf((value as { constructor?: unknown }).constructor, walk, options);
  if (plan !== undefined) {
    shared = withoutHidden(value, answer, shared as object, plan);
  }
  return shared === answer ? value : shared;
}

/** The answer of a DTO's `toJSON` (`{ ...this }`) with the field rules of the DTO. */
function withoutHidden(value: object, answer: object, shared: object, plan: SharePlan): object {
  const out: Record<string, unknown> = {};
  let hasChange = false;
  for (const key of Object.keys(shared)) {
    let item = (shared as Record<string, unknown>)[key];
    if (
      plan.dropped.has(key) ||
      (plan.isVisible !== undefined && plan.fields.has(key) && plan.isVisible(key) !== true)
    ) {
      hasChange = true;
      continue;
    }
    const field = plan.piped.get(key);
    const raw = (answer as Record<string, unknown>)[key];
    if (field !== undefined && raw === (value as Record<string, unknown>)[key]) {
      const info = { owner: value.constructor as AnyClass, name: key, node: field.node };
      item = runPipes(item, field.pipes.get('response') ?? [], 'response', info);
      hasChange = true;
      if (item === REMOVE) {
        continue;
      }
    }
    setOwn(out, key, item);
  }
  return hasChange ? out : shared;
}

/** A set or a map for JSON: the same one unless something in it may not leave. */
function shareCollection(
  value: Set<unknown> | Map<unknown, unknown>,
  walk: ShareWalk,
  options: ViewOptions,
  depth: number,
): unknown {
  if (value instanceof Set) {
    const items = [...value].map((i) => share(i, walk, options, depth + 1));
    const raw = [...value];
    return items.every((i, index) => i === raw[index]) ? value : new Set(items);
  }
  let hasChange = false;
  const out = new Map<unknown, unknown>();
  for (const [key, item] of value) {
    const shared = share(item, walk, options, depth + 1);
    hasChange ||= shared !== item;
    out.set(key, shared);
  }
  return hasChange ? out : value;
}

/** A value by its own items or fields. */
function shareFields(value: object, walk: ShareWalk, options: ViewOptions, depth: number): unknown {
  if (Array.isArray(value)) {
    const items = value as unknown[];
    let out: unknown[] | undefined;
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      walk.key = String(index);
      const shared = share(item, walk, options, depth + 1);
      if (out === undefined && shared !== item) {
        out = value instanceof List && !walk.isJson ? new List() : [];
        out.push(...items.slice(0, index));
      }
      out?.push(shared);
    }
    return out ?? value;
  }
  if (value instanceof Set || value instanceof Map) {
    // Rare in answers: copied as transform copies them.
    return walk.isJson
      ? shareCollection(value, walk, options, depth)
      : copy(value, 'response', new WeakMap(), options, depth);
  }
  const proto = Object.getPrototypeOf(value) as object | null;
  const isPlain = proto === null || proto === Object.prototype;
  // The value of a shape is a plain object: its fields are those of the shape it was cast to.
  const cls = isPlain ? shapeOfValue(value) : (proto as { constructor?: unknown }).constructor;
  const plan = cls === undefined ? undefined : planOf(cls, walk, options);
  if (!isPlain && plan === undefined && !isHolder(value)) {
    return value;
  }
  const keys = Object.keys(value);
  let out: object | undefined;
  let index = -1;
  for (const key of keys) {
    index++;
    const item = (value as Record<string, unknown>)[key];
    let result: unknown;
    if (
      plan !== undefined &&
      (plan.dropped.has(key) || (plan.isVisible !== undefined && plan.isVisible(key) !== true))
    ) {
      result = REMOVE;
    } else {
      const field = plan?.piped.get(key);
      walk.key = key;
      result =
        field === undefined
          ? share(item, walk, options, depth + 1)
          : runPipes(
              copy(item, 'response', new WeakMap(), options, depth + 1),
              field.pipes.get('response') ?? [],
              'response',
              {
                owner: cls as AnyClass,
                name: key,
                node: field.node,
              },
            );
    }
    if (walk.isJson && key === 'toJSON' && typeof item === 'function') {
      // Asked already; a copy that kept it would answer the original.
      result = out === undefined ? item : REMOVE;
    }
    if (out === undefined && result !== item) {
      // `JSON.stringify` needs no class, and must not ask the copy for a `toJSON`.
      out = (walk.isJson ? {} : Object.create(proto)) as object;
      for (const done of keys.slice(0, index)) {
        if (walk.isJson && done === 'toJSON') {
          continue;
        }
        setOwn(out, done, (value as Record<string, unknown>)[done]);
      }
    }
    if (out !== undefined && result !== REMOVE) {
      setOwn(out, key, result);
    }
  }
  return out ?? value;
}

/**
 * How many levels of objects the log copy goes into; deeper values are written as `[Deep]`. Input
 * kept as it came (`unknown` fields, `allow` extras) is out of reach of the walk's `maxDepth`, and
 * a copy that ran out of stack would leave nothing masked.
 */
const LOG_COPY_MAX_DEPTH = 64;

/**
 * How many levels of objects the response copy goes into; deeper values are written as `[Deep]`,
 * so a handler that answers a value deeper than the stack allows (an `unknown` field of its own
 * data) answers instead of failing with a `RangeError` (common-1659). Higher than the log's: an
 * input inside `INPUT_MAX_DEPTH` (64), echoed inside an answer, keeps all of its levels.
 */
const RESPONSE_COPY_MAX_DEPTH = 256;

/** What the copies write for an object below their depth limit. */
const DEEP = '[Deep]';

/**
 * Whether a field leaves in this mode and view: never when excluded, never a secret in responses
 * (its log copy is masked), by its views in responses.
 */
function isSent(field: FieldSpec, mode: 'response' | 'log', options: ViewOptions): boolean {
  if (field.exclude) {
    return false;
  }
  if (mode === 'response' && isSecret(field)) {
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

/**
 * Whether a field leaves in a response with these view options, as `transform` decides it.
 * @internal
 */
export function isSentInResponse(field: FieldSpec, options: ViewOptions): boolean {
  return isSent(field, 'response', options);
}

/** The FQN of `@Secret`; the pipeline knows it by name, so it doesn't depend on the config module. */
const SECRET_FQN = 'leyyo.core.Secret';

/** Whether a field carries `@Secret`, found once per field (server-532). */
const secrets = new WeakMap<FieldSpec, boolean>();

function isSecret(field: FieldSpec): boolean {
  let is = secrets.get(field);
  if (is === undefined) {
    is = field.pipes.get('log')?.some((pipe) => pipe.spec.fqn === SECRET_FQN) === true;
    secrets.set(field, is);
  }
  return is;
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

/**
 * The copy of a value for logs and error params: `@Pii` fields masked; objects nested deeper than
 * 64 levels are written as `[Deep]`.
 */
export function redact(value: unknown): unknown {
  return transform(value, 'log');
}

function copy(
  value: unknown,
  mode: 'response' | 'log',
  seen: WeakMap<object, unknown>,
  options: ViewOptions,
  depth: number,
): unknown {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const known = seen.get(value);
  if (known !== undefined) {
    return known;
  }
  if (depth >= (mode === 'log' ? LOG_COPY_MAX_DEPTH : RESPONSE_COPY_MAX_DEPTH)) {
    return DEEP;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = value instanceof List ? new List() : [];
    seen.set(value, out);
    for (const item of value as unknown[]) {
      out.push(copy(item, mode, seen, options, depth + 1));
    }
    return out;
  }
  if (value instanceof Set) {
    const out = new Set<unknown>();
    seen.set(value, out);
    for (const item of value) {
      out.add(copy(item, mode, seen, options, depth + 1));
    }
    return out;
  }
  if (value instanceof Map) {
    const out = new Map<unknown, unknown>();
    seen.set(value, out);
    for (const [key, item] of value) {
      out.set(key, copy(item, mode, seen, options, depth + 1));
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value) as object | null;
  const isPlain = proto === null || proto === Object.prototype;
  // The value of a shape is a plain object: its fields are those of the shape it was cast to.
  const cls = isPlain ? shapeOfValue(value) : (proto as { constructor?: unknown }).constructor;
  const dto = typeof cls === 'function' && isDto(cls as AnyClass);
  if (!isPlain && !dto && (mode === 'log' || !isHolder(value))) {
    // Dates, buffers, class instances that are not DTOs: kept as they are.
    return value;
  }
  if (!isPlain && !dto) {
    // Copied only when something in it may not leave: a copy has no private fields (`#x`), so
    // a response pipe could not call its methods.
    const walk: ShareWalk = {
      open: new Set(),
      copies: new Map(),
      plans: new Map(),
      hasCircle: false,
      hasObjectChild: false,
      isJson: false,
      key: '',
    };
    const shared = share(value, walk, options, depth);
    if (!walk.hasCircle) {
      seen.set(value, shared);
      return shared;
    }
  }
  const out = Object.create(proto) as object;
  seen.set(value, out);
  const fields = dto ? fieldMapOf(cls as AnyClass) : undefined;
  // Logs see every field; only responses follow the caller's field rules.
  const isVisible: ((field: string) => unknown) | undefined =
    dto && mode === 'response' ? fieldGuard.viewerOf(cls as AnyClass, options.caller) : undefined;
  for (const key of Object.keys(value)) {
    // A field that does not leave is never copied.
    const field: FieldSpec | undefined = fields?.get(key);
    if (field !== undefined && !isSent(field, mode, options)) {
      continue;
    }
    if (isVisible !== undefined && isVisible(key) !== true) {
      continue;
    }
    const item = copy((value as Record<string, unknown>)[key], mode, seen, options, depth + 1);
    const pipes = field?.pipes.get(mode);
    let result =
      field === undefined || pipes === undefined || pipes.length === 0
        ? item
        : runPipes(item, pipes, mode, {
            owner: cls as AnyClass,
            name: key,
            node: field.node,
          });
    if (mode === 'log' && field !== undefined && result !== REMOVE && !hasMaskingPipe(field)) {
      // Personal data by its validator or type (a card number, an IBAN): masked without @Pii.
      result = fieldMasker.own(result, field) ?? result;
    }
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

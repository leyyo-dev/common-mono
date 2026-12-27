import { DeveloperError, type BaseError } from '../errors/base.error.ts';
import type { AnyClass } from '../registry/registry.ts';
import { ChoiceMismatchError, TypeMismatchError } from './type-mismatch.error.ts';
import { TooManyIssuesError } from './too-many-issues.error.ts';
import { refType, type ArrayNode, type LiteralNode, type RefNode, type TypeNode } from './node.ts';
import { contractNames } from './contract-names.ts';
import { tagType } from './tag.ts';
import { mergedIntersection } from './type-registry.ts';

/**
 * Picks the member of a union of object types for an object value (`Car | Truck` by `type`), or
 * answers `undefined` when the union is not one; set by the variants of the pipeline.
 */
export type UnionPicker = (
  value: object,
  node: TypeNode,
  members: readonly TypeNode[],
  ctx: WalkContext,
) =>
  | {
      readonly member: TypeNode;
      /** A field on the wire only: the member does not declare it, the picked value keeps it. */
      readonly keep?: { readonly field: string; readonly value: unknown };
    }
  | { readonly failed: Visited }
  | undefined;

let unionPicker: UnionPicker | undefined;

/**
 * Sets how a union of object types picks its member.
 * @internal
 */
export function setUnionPicker(picker: UnionPicker): void {
  unionPicker = picker;
}

/** What the walk does with values: convert them (`cast`) or only verify them (`check`). */
export type WalkMode = 'cast' | 'check';

/** A step in the path of a value: a property name, an index or the n-th key of a map. */
export type PathSegment = string | number | { readonly key: number };

/** Returned by `visit` when the value did not match; the problem is already recorded. */
export const FAILED: unique symbol = Symbol('leyyo.core.type.failed') as never;

/** Result of a visit: the (converted) value or `FAILED`. */
export type Visited = unknown;

/** Which way a value goes when a named property is asked for: read from input or sent out. */
export type PropertyDirection = 'input' | 'output';

/** What a named property of a type knows. */
export interface TypePropertyContext {
  readonly direction: PropertyDirection;
}

/**
 * A named property of a type for another tool, e.g. its JSON Schema (`json-schema`):
 * `{ type: 'string', format: 'date-time' }` for `date`. `undefined` when it adds nothing.
 */
export type TypeProperty = (
  args: readonly TypeNode[],
  ctx: TypePropertyContext,
) => Readonly<Record<string, unknown>> | undefined;

/**
 * Behaviour of one named type, e.g. `leyyo.core.Integer` or `Map`. `apply` checks (and in cast mode converts)
 * the value; it reports problems with `ctx.fail` and walks children with `ctx.visit`.
 */
export interface TypeDef {
  /** Name used in type expressions: a built-in name or an FQN. */
  readonly name: string;
  /** Number of generic arguments; `Map` has 2. Defaults to 0. */
  readonly params?: number;
  /** Checks or converts `value`; returns the result or `FAILED` (via `ctx.fail`). */
  apply(value: unknown, args: readonly TypeNode[], ctx: WalkContext): Visited;
  /**
   * How a value of this type is masked when its field is marked `@Pii`, e.g. `j***@x.com` for
   * an email or `*******1234` for a phone. Without it, `@Pii` masks the whole value.
   */
  readonly mask?: (value: unknown) => unknown;
  /**
   * Named properties for other tools, by kebab-case name: `json-schema` (the JSON Schema of the
   * type itself, without its arguments' schemas), later `graphql`. Callers read them through
   * `resolveType(name).properties`.
   */
  readonly properties?: Readonly<Record<string, TypeProperty>>;
  /**
   * Whether `value` is of the type in an answer (`side: 'output'`), so `apply` gives it back as it
   * is there: compiled output plans take such a value without a walk. A type without it is walked.
   * @internal
   */
  readonly isExact?: (value: unknown) => boolean;
  /**
   * Whether `value` is of the type as it is, on either side and in every mode, with nothing to
   * convert: a check accepts it and a cast gives it back. A union of one present member
   * (`T | undefined`) takes such a value at once instead of a check in a walk of its own and a cast
   * after it (common-1892). A type without it is tried.
   * @internal
   */
  readonly isValue?: (value: unknown) => boolean;
  /**
   * The DTO class of a class type without type parameters: compiled output plans write it field
   * by field.
   * @internal
   */
  readonly plainClass?: AnyClass;
  /**
   * The DTO class of a generic class type (`HttpList<T>`) and the bindings of its type parameters
   * for the arguments of a use: compiled output plans write it field by field (common-1892).
   * @internal
   */
  readonly genericClass?: {
    readonly cls: AnyClass;
    readonly params: readonly string[];
    readonly bound: ReadonlyMap<string, TypeNode>;
  };
}

/** Called for every value that matched its node; the hook point of validators, pipes and PII. */
export type TypeVisitor = (value: unknown, node: TypeNode, ctx: WalkContext) => void;

/** A field of a DTO class, as the walk sees it. */
export interface FieldInfo {
  /** The DTO class. */
  readonly owner: abstract new (...args: never[]) => unknown;
  readonly name: string;
  readonly node: TypeNode;
  /**
   * The input object the field is read from, as the caller sent it: no pipe, cast or default has
   * touched it. Never decide on it what the caller must not choose (`@ValidateIf` reads `output`).
   */
  readonly parent?: Readonly<Record<string, unknown>>;
  /**
   * Cast mode: the object the fields are cast into. It is complete (every field cast, its
   * defaults and pipes applied, undeclared and server-set input left out) when the work given to
   * `defer` runs.
   */
  readonly output?: Readonly<Record<string, unknown>>;
  /**
   * Cast mode: runs work of the field after every field of its object is cast, e.g. the
   * validators of a field with `@ValidateIf`, whose condition reads the whole cast object.
   */
  readonly defer?: (work: DeferredField) => void;
}

/**
 * The rest of a field's pipeline, run once every field of its object is cast. Every `decide` of
 * an object runs before any `finish`, so all conditions read the same object.
 */
export interface DeferredField {
  /** Whether the field's validators run, decided on the complete cast object. */
  readonly decide: () => boolean;
  /** Runs the rest of the field (its validators when `shouldValidate`); its value or `FAILED`. */
  readonly finish: (shouldValidate: boolean) => Visited;
}

/**
 * Walks one DTO field: by default only its type is visited; the pipeline puts pipes and
 * validators around the visit. Returns the field's value or `FAILED`.
 */
export type FieldRunner = (raw: unknown, field: FieldInfo, ctx: WalkContext) => Visited;

/** Finds the definition of a named type. */
export type TypeResolver = (name: string) => TypeDef;

/** Options of a walk. */
export interface WalkOptions {
  /** Cast only: exact types only, no lenient conversions (`"12"` stays a string). */
  readonly strict?: boolean;
  /**
   * Cast only: the value is a JSON body, except the top-level fields named here (they came from a
   * text source: the path, the query, a header). Where JSON has the type itself (a string, a
   * number, a boolean, an array) its value is taken only as it is: `"yes"` is no boolean and
   * `"22"` no number there (common-1725). Types JSON cannot carry (a date, a bigint, a set) still
   * convert. Without it every value is read leniently, as text sources need.
   */
  readonly json?: { readonly except: ReadonlySet<string> };
  /** Maximum nesting depth; deeper values are reported. Defaults to 64. */
  readonly maxDepth?: number;
  /**
   * Most items of an array, list, set, map or record; more are reported. No limit by default;
   * `parseInput` takes the application's `INPUT_MAX_ITEMS` (10,000 by default).
   */
  readonly maxItems?: number;
  /**
   * Most keys of an input object of a DTO; more are reported. No limit by default; `parseInput`
   * takes the application's `INPUT_MAX_KEYS` (1,000 by default).
   */
  readonly maxKeys?: number;
  /**
   * Most problems (type issues and rule violations together) one walk collects; at the limit the
   * walk stops and adds one `TooManyIssuesError`. Defaults to 100; `parseInput` takes the
   * application's `INPUT_MAX_ISSUES` (100 by default).
   */
  readonly maxIssues?: number;
  /**
   * What a DTO does with input fields it does not declare, unless it says so itself: `strip`
   * (drop them, the default), `allow` (keep them as they came) or `reject` (an error).
   */
  readonly extra?: 'strip' | 'allow' | 'reject';
  /**
   * Which side of a handler the walked value is: `input` (what a caller sent, the default) or
   * `output` (what a handler answers). An output is this service's own value, so it keeps the
   * fields the server sets (`@ServerSet`, `ServerSet<T>`) like `trusted`; it also changes the
   * words of the warning about dropped fields.
   */
  readonly side?: 'input' | 'output';
  /** Called for every matched value, in the order they are left. */
  readonly visitors?: readonly TypeVisitor[];
  /** Walks DTO fields; see `FieldRunner`. */
  readonly fieldRunner?: FieldRunner;
  /**
   * The path of the walked value itself, e.g. `$.order` when it is a part of something larger;
   * every issue and violation is reported below it (`$.order.lines[0].qty`). `$` by default.
   */
  readonly path?: string;
  /**
   * Cast only: the value comes from this service itself, not from a client (a DTO that crossed
   * into an isolated worker or back), so the fields the server sets (`@ServerSet`,
   * `ServerSet<T>`) are read from it like any other field, also in nested DTOs. `false` by
   * default: a client's value never sets them.
   */
  readonly trusted?: boolean;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** How much of a key a path shows: a key of a caller's record may be as long as its body. */
const MAX_KEY_LENGTH = 64;

/**
 * Formats a path, e.g. `$.user.tags[2]`, `$["a b"]`, `$.map(k:0)`. A key longer than 64 characters
 * is cut, with its length: `$["aaa…(1000)"]`.
 */
export function formatPath(segments: readonly PathSegment[]): string {
  let path = '$';
  for (const segment of segments) {
    if (typeof segment === 'number') {
      path += `[${String(segment)}]`;
    } else if (typeof segment === 'object') {
      path += `(k:${String(segment.key)})`;
    } else if (segment.length > MAX_KEY_LENGTH) {
      const start = segment.slice(0, MAX_KEY_LENGTH);
      path += `[${JSON.stringify(`${start}…(${String(segment.length)})`)}]`;
    } else if (IDENTIFIER.test(segment)) {
      path += `.${segment}`;
    } else {
      path += `[${JSON.stringify(segment)}]`;
    }
  }
  return path;
}

/**
 * The root path of a walk.
 * @throws {DeveloperError} `leyyo.core.walk.invalid-path` when it does not start with `$`.
 */
function rootOf(path: string | undefined): string {
  if (path === undefined) {
    return '$';
  }
  if (!path.startsWith('$')) {
    throw new DeveloperError('leyyo.core.walk.invalid-path', `A walk path starts with $: ${path}`, {
      path,
      hint: 'Violations name their place as a path from the root value, which is $.',
      fix: `Start the path with $: '$.${path}' (e.g. { path: '$.name' }), or leave it out for the root.`,
    });
  }
  return path;
}

/** Kind of a value for messages; never the value itself. */
export function kindOf(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return value.constructor === Array ? 'array' : (value.constructor as { name: string }).name;
  }
  if (typeof value === 'object') {
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto === null || proto === Object.prototype) {
      return 'object';
    }
    const name = (value.constructor as { name?: string } | undefined)?.name;
    return name === undefined || name === '' ? 'object' : name;
  }
  if (typeof value === 'number' && Number.isNaN(value)) {
    return 'NaN';
  }
  return typeof value;
}

/** An object met by `WalkContext.opaque`, with the way to it from the free value. */
interface OpaqueStep {
  readonly value: object;
  /** 1 for the free value itself. */
  readonly depth: number;
  readonly parent: OpaqueStep | undefined;
  /** Its key or index in `parent`; `undefined` for the free value itself. */
  readonly segment: PathSegment | undefined;
}

/** A result of the walk for a source object and a node; the next for the same object. */
interface SeenEntry {
  readonly node: TypeNode;
  result: unknown;
  readonly next: SeenEntry | undefined;
}

/** State of one walk: mode, current path, collected problems and already visited objects. */
/** The visitors of a walk without any; shared, not a new list per walk. */
const NO_VISITORS: readonly TypeVisitor[] = Object.freeze([]);

/**
 *
 */
export class WalkContext {
  /** Whether values are converted or only verified. */
  readonly mode: WalkMode;
  /** Exact types only. */
  readonly strict: boolean;
  private readonly _maxDepth: number;
  /** Most items of a collection. */
  readonly maxItems: number;
  /** Most keys of a DTO's input object. */
  readonly maxKeys: number;
  /** Most problems before the walk stops; lowered to 1 inside a `trial`. */
  private _maxIssues: number;
  /** The `maxIssues` of the walk as given, named by its `TooManyIssuesError`. */
  private _issueLimit: number;
  /** Set once `_maxIssues` problems were found: every further visit fails at once. */
  private _isStopped = false;
  private readonly _json: { readonly except: ReadonlySet<string> } | undefined;
  /** Whether the current top-level field came as JSON; the whole value until a field is entered. */
  private _jsonField = true;
  /** What a DTO does with undeclared input fields, unless it says so itself. */
  readonly extra: 'strip' | 'allow' | 'reject';
  /** Which side of a handler the walked value is; see `WalkOptions.side`. */
  readonly side: 'input' | 'output';
  /** The value comes from this service: server-set fields are read; see `WalkOptions.trusted`. */
  readonly trusted: boolean;
  private readonly _resolve: TypeResolver;
  /** The defs of the ref nodes met, made at the first ref (common-1892). */
  private _defs: Map<RefNode, TypeDef> | undefined;
  /** The refs resolved before `_defs` is made. */
  private _refVisits = 0;
  private readonly _visitors: readonly TypeVisitor[];
  private readonly _fieldRunner: FieldRunner | undefined;
  private readonly _path: PathSegment[];
  private readonly _root: string;
  private _issues: TypeMismatchError[] = [];
  /** Inside a `trial`: its problems are dropped, so a failure records one shared marker. */
  private _isTrial = false;
  private _violations: BaseError[] = [];
  /**
   * Results by source object and node; shared and circular references are walked once. A plain
   * `Map` made at the first object (the context lives as long as the walk, so it holds nothing
   * longer) with a short list per object: most objects are walked as one node (common-1892).
   */
  private _seen: Map<object, SeenEntry> | undefined;
  /** The depth of the DTO field being walked whose own rules check its formats (`asField`). */
  private _fieldDepth = -1;

  /** Creates a context; use `cast`, `assertType` or `isType` instead of calling this directly. */
  constructor(mode: WalkMode, resolve: TypeResolver, options: WalkOptions = {}) {
    this.mode = mode;
    this.strict = options.strict === true;
    this._json = options.json;
    this._maxDepth = options.maxDepth ?? 64;
    this.maxItems = options.maxItems ?? Number.POSITIVE_INFINITY;
    this.maxKeys = options.maxKeys ?? Number.POSITIVE_INFINITY;
    this._maxIssues = Math.max(1, options.maxIssues ?? 100);
    this._issueLimit = this._maxIssues;
    this.extra = options.extra ?? 'strip';
    this.side = options.side ?? 'input';
    this.trusted = options.trusted === true;
    this._resolve = resolve;
    this._visitors = options.visitors ?? NO_VISITORS;
    this._fieldRunner = options.fieldRunner;
    this._path = [];
    this._root = rootOf(options.path);
  }

  /**
   * Whether the value being walked came as JSON (`WalkOptions.json`): lenient conversions into a
   * type JSON has itself are off then.
   */
  get isJson(): boolean {
    return this._json !== undefined && this._jsonField;
  }

  /**
   * Walks a field of a DTO (`visitField`); a top-level field of the input as JSON unless it is one
   * of `WalkOptions.json.except`, deeper fields as their top-level field is.
   * @internal
   */
  visitInputField(raw: unknown, field: FieldInfo): Visited {
    if (this._json === undefined || this._path.length > 0) {
      return this.visitField(raw, field);
    }
    const before = this._jsonField;
    this._jsonField = !this._json.except.has(field.name);
    try {
      return this.visitField(raw, field);
    } finally {
      this._jsonField = before;
    }
  }

  /** Lenient conversions are allowed: cast mode and not strict. */
  get isLenient(): boolean {
    return this.mode === 'cast' && !this.strict;
  }

  /** The current path, e.g. `$.user.tags[2]`. */
  get path(): string {
    return this._root + formatPath(this._path).slice(1);
  }

  /** Problems found so far. */
  get issues(): readonly TypeMismatchError[] {
    return this._issues;
  }

  /** Rule violations found so far (validators); type problems are in `issues`. */
  get violations(): readonly BaseError[] {
    return this._violations;
  }

  /**
   * Whether the walk found `maxIssues` problems and stopped: further visits fail at once, and
   * loops over items or fields may end early.
   */
  get isStopped(): boolean {
    return this._isStopped;
  }

  /** Records a rule violation (a failed validator). */
  violation(error: BaseError): void {
    if (this._isStopped) {
      return;
    }
    this._violations.push(error);
    this._limitIssues();
  }

  /** Runs `fn` with `segment` added to the path, e.g. to report a field's rule violations. */
  at<R>(segment: PathSegment, fn: () => R): R {
    this._path.push(segment);
    try {
      return fn();
    } finally {
      this._path.pop();
    }
  }

  /**
   * Runs `fn` as the walk of a DTO field's own value, at the current path: the field's rules check
   * the formats of its type (`impliedRules`), so a format type there only casts (`isFieldSelf`).
   * @internal
   */
  asField<R>(fn: () => R): R {
    const saved = this._fieldDepth;
    this._fieldDepth = this._path.length;
    try {
      return fn();
    } finally {
      this._fieldDepth = saved;
    }
  }

  /**
   * `at(segment, () => asField(() => visit(raw, node)))` without the two closures: the walk of a
   * DTO field's own value under its name (server-532).
   * @internal
   */
  visitAsField(segment: PathSegment, raw: unknown, node: TypeNode): Visited {
    this._path.push(segment);
    const saved = this._fieldDepth;
    this._fieldDepth = this._path.length;
    try {
      return this.visit(raw, node);
    } finally {
      this._fieldDepth = saved;
      this._path.pop();
    }
  }

  /**
   * Whether the value walked now is a DTO field's own value (also a member of its union), whose
   * formats the field's rules check; an item, key or value inside it, or a value outside a DTO,
   * is not, so its format type checks it.
   * @internal
   */
  get isFieldSelf(): boolean {
    return this._path.length === this._fieldDepth;
  }

  /**
   * Whether the fields of a DTO walked now are walked by their types alone: no field runner (an
   * output, a plain cast) and not the top-level fields of a JSON input, whose JSON flag
   * `visitInputField` sets. `visitField` then equals `visit(raw, field.node, field.name)`.
   * @internal
   */
  get isTypeOnly(): boolean {
    return this._fieldRunner === undefined && (this._json === undefined || this._path.length > 0);
  }

  /** Walks a DTO field: through the field runner when there is one, else only its type. */
  visitField(raw: unknown, field: FieldInfo): Visited {
    return this._fieldRunner === undefined
      ? this.visit(raw, field.node, field.name)
      : this._fieldRunner(raw, field, this);
  }

  /** Records a problem at the current path and returns `FAILED`; nothing once the walk stopped. */
  fail(expected: string | TypeNode, value: unknown, reason?: string): typeof FAILED {
    // A message that leaves the process never shows the registry's key of a class (`OrderDto$3`).
    if (this._isStopped) {
      return FAILED;
    }
    if (this._isTrial) {
      return this._failTrial();
    }
    const expectedText = contractNames.textOf(expected);
    this._issues.push(new TypeMismatchError(this.path, expectedText, kindOf(value), value, reason));
    this._limitIssues();
    return FAILED;
  }

  /**
   * Runs `fn`, the cast of a format type's primitive: a type problem it records names `expected`,
   * the format type, instead of the primitive (`leyyo.core.Port`, not `number`), and keeps its
   * reason, so a config key or a field says what it must be (nvl-1034).
   */
  failAs(expected: string, value: unknown, fn: () => Visited): Visited {
    const start = this._issues.length;
    const out = fn();
    if (out !== FAILED || this._isTrial) {
      return out;
    }
    const expectedText = contractNames.textOf(expected);
    for (let index = start; index < this._issues.length; index++) {
      const issue = this._issues[index];
      if (issue?.constructor === TypeMismatchError) {
        const reason = issue.params['reason'];
        this._issues[index] = new TypeMismatchError(
          issue.path,
          expectedText,
          String(issue.params['actual']),
          value,
          typeof reason === 'string' ? reason : undefined,
        );
      }
    }
    return out;
  }

  /** Records a value that is none of `allowed` (a literal or an enum) and returns `FAILED`. */
  failChoice(
    expected: string,
    value: unknown,
    allowed: readonly (string | number)[],
  ): typeof FAILED {
    if (this._isStopped) {
      return FAILED;
    }
    if (this._isTrial) {
      return this._failTrial();
    }
    this._issues.push(
      new ChoiceMismatchError(
        this.path,
        contractNames.textOf(expected),
        kindOf(value),
        value,
        allowed,
      ),
    );
    this._limitIssues();
    return FAILED;
  }

  /**
   * `value` as it came, for a type that keeps it without a walk (`unknown`, `any`, `object`, the
   * extras of `allow`), once it is inside the walk's `maxDepth`, `maxKeys` and `maxItems` and has
   * no key that sets a prototype (`__proto__`, `constructor` with an object; common-1459): the
   * limits of a caller's input reach into a `Record<string, unknown>` field too (nvl-t219). A
   * value of this service (output, `trusted`) is not measured.
   */
  opaque(value: unknown, node: string | TypeNode): Visited {
    if (this.side !== 'input' || this.trusted || typeof value !== 'object' || value === null) {
      return value;
    }
    // A value of the free object is at the path's length plus its depth less one; past
    // `maxDepth` it fails, as `visit` fails a typed value.
    const left = this._maxDepth - this._path.length + 1;
    const stack: OpaqueStep[] = [{ value, depth: 1, parent: undefined, segment: undefined }];
    const seen = new Set<object>();
    for (let step = stack.pop(); step !== undefined; step = stack.pop()) {
      const current = step.value;
      if (step.depth > left) {
        return this._failBelow(step, node, `deeper than ${String(this._maxDepth)} levels`);
      }
      if (seen.has(current)) {
        continue;
      }
      seen.add(current);
      // Bytes and streams are leaves: `Object.values` of an 8 MiB chunk made 8 million numbers
      // (64 ms and 65 MiB per tus chunk, vs-nestjs 2026-12-10).
      if (isOpaqueLeaf(current)) {
        continue;
      }
      const depth = step.depth + 1;
      if (Array.isArray(current)) {
        if (current.length > this.maxItems) {
          return this._failBelow(step, node, `more than ${String(this.maxItems)} items`);
        }
        for (const [index, child] of (current as unknown[]).entries()) {
          if (typeof child === 'object' && child !== null) {
            stack.push({ value: child, depth, parent: step, segment: index });
          }
        }
        continue;
      }
      const keys = Object.keys(current);
      if (keys.length > this.maxKeys) {
        return this._failBelow(step, node, `more than ${String(this.maxKeys)} keys`);
      }
      for (const key of keys) {
        const child = (current as Record<string, unknown>)[key];
        // `Object.assign` or a deep merge of the application would set a prototype through them
        // (common-1459): `__proto__` itself, and `constructor` with an object (`.prototype`).
        if (key === '__proto__' || (key === 'constructor' && typeof child === 'object')) {
          return this._failBelow(
            { value: current, depth, parent: step, segment: key },
            node,
            'a key that sets a prototype',
          );
        }
        if (typeof child === 'object' && child !== null) {
          stack.push({ value: child, depth, parent: step, segment: key });
        }
      }
    }
    return value;
  }

  /**
   * Records a problem of `opaque` (too deep, too many keys or items, a prototype key) at the value
   * where it is, not at the free value's own path (nvl-t219): `$.options.a.a.….a`, so the caller
   * sees where to cut.
   */
  private _failBelow(step: OpaqueStep, node: string | TypeNode, reason: string): typeof FAILED {
    const segments: PathSegment[] = [];
    for (let at: OpaqueStep | undefined = step; at?.segment !== undefined; at = at.parent) {
      segments.push(at.segment);
    }
    segments.reverse();
    this._path.push(...segments);
    try {
      return this.fail(node, step.value, reason);
    } finally {
      this._path.length -= segments.length;
    }
  }

  /** Visits `value` against `node`, below `segment` when given. */
  visit(value: unknown, node: TypeNode, segment?: PathSegment): Visited {
    if (segment !== undefined) {
      this._path.push(segment);
    }
    try {
      if (this._isStopped) {
        return FAILED;
      }
      // Only an object or array past the limit is too deep, as in `opaque`: an absent optional
      // field or a leaf at the next level adds no level (vs-nestjs, 2026-12-11: a typed field took
      // one level less than a free object).
      if (this._path.length > this._maxDepth && typeof value === 'object' && value !== null) {
        return this.fail(node, value, `deeper than ${String(this._maxDepth)} levels`);
      }
      const remembered = this._recall(value, node);
      if (remembered !== NOT_SEEN) {
        return remembered;
      }
      const result = this._dispatch(value, node);
      if (result !== FAILED) {
        for (const visitor of this._visitors) {
          visitor(result, node, this);
        }
      }
      return result;
    } finally {
      if (segment !== undefined) {
        this._path.pop();
      }
    }
  }

  /**
   * Remembers the result for an object before its children are walked, so a circular reference
   * gets the same (partially filled) result instead of looping. Containers call it.
   */
  remember(source: unknown, node: TypeNode, result: unknown): void {
    if (typeof source !== 'object' || source === null) {
      return;
    }
    this._seen ??= new Map();
    const first = this._seen.get(source);
    for (let entry = first; entry !== undefined; entry = entry.next) {
      if (entry.node === node) {
        entry.result = result;
        return;
      }
    }
    this._seen.set(source, { node, result, next: first });
  }

  /** Tags a container produced by a cast with its logical type (cast mode only). */
  tag(target: object, node: TypeNode): void {
    if (this.mode === 'cast') {
      tagType(target, node);
    }
  }

  /**
   * Runs `fn` with its own problem list: returns whether it succeeded. Problems of a failed trial
   * are dropped; used by unions to try the members one by one.
   */
  trial(fn: () => Visited): { readonly ok: boolean; readonly value: Visited } {
    const saved = this._issues;
    const savedViolations = this._violations;
    const savedMax = this._maxIssues;
    const wasStopped = this._isStopped;
    const wasTrial = this._isTrial;
    this._issues = [];
    this._isTrial = true;
    this._violations = [];
    // A trial fails on its first problem; the rest would be dropped anyway.
    this._maxIssues = 1;
    this._isStopped = false;
    try {
      const value = fn();
      const ok = value !== FAILED && this._issues.length === 0 && this._violations.length === 0;
      if (ok) {
        savedViolations.push(...this._violations);
      }
      return { ok, value };
    } finally {
      this._issues = saved;
      this._violations = savedViolations;
      this._maxIssues = savedMax;
      this._isStopped = wasStopped;
      this._isTrial = wasTrial;
    }
  }

  /**
   * The failure of a trial: one shared marker instead of an error with its path and stack (about
   * 6 µs each, for an absent optional field on every call), since a failed trial drops its
   * problems; the trial stops at its first one.
   */
  private _failTrial(): typeof FAILED {
    trialIssue ??= new TypeMismatchError('$', 'a member of the union', 'unknown', undefined);
    this._issues.push(trialIssue);
    this._isStopped = true;
    return FAILED;
  }

  /** Runs `fn` in another mode (e.g. a check inside a cast), sharing path and depth. */
  withMode(mode: WalkMode, fn: (ctx: WalkContext) => Visited): Visited {
    if (mode === this.mode) {
      return fn(this);
    }
    if (this._isStopped) {
      return FAILED;
    }
    const other = new WalkContext(mode, this._resolve, {
      strict: this.strict,
      maxDepth: this._maxDepth,
      maxItems: this.maxItems,
      maxKeys: this.maxKeys,
      // What is left of this walk's budget; the other walk's stop is this walk's stop.
      maxIssues: this._maxIssues - this._issues.length - this._violations.length,
      extra: this.extra,
      side: this.side,
      path: this._root,
      ...(this._fieldRunner === undefined ? {} : { fieldRunner: this._fieldRunner }),
    });
    other._path.push(...this._path);
    // The field's own value stays its own in the other mode: a format member of its union is
    // checked by the field's rules there too, not by the format alone without its options.
    other._fieldDepth = this._fieldDepth;
    other._issueLimit = this._issueLimit;
    other._isTrial = this._isTrial;
    const result = fn(other);
    this._issues.push(...other._issues);
    this._violations.push(...other._violations);
    this._isStopped ||= other._isStopped;
    return result;
  }

  /**
   * Stops the walk once it holds `maxIssues` problems, with one `TooManyIssuesError` at the end,
   * so one input cannot make the service build an error per wrong value of a huge body.
   */
  private _limitIssues(): void {
    if (this._isStopped || this._issues.length + this._violations.length < this._maxIssues) {
      return;
    }
    this._isStopped = true;
    this._issues.push(new TooManyIssuesError(this._root, this._issueLimit));
  }

  private _recall(value: unknown, node: TypeNode): unknown {
    if (typeof value !== 'object' || value === null) {
      return NOT_SEEN;
    }
    for (let entry = this._seen?.get(value); entry !== undefined; entry = entry.next) {
      if (entry.node === node) {
        return entry.result;
      }
    }
    return NOT_SEEN;
  }

  private _dispatch(value: unknown, node: TypeNode): Visited {
    switch (node.kind) {
      case 'ref':
        return this._visitRef(value, node);
      case 'array':
        return this._visitRef(value, arrayRef(node), node);
      case 'literal':
        return this._visitLiteral(value, node);
      case 'tuple':
        return this._visitTuple(value, node.items, node);
      case 'union':
        return this._visitUnion(value, node.items, node);
      case 'intersection': {
        // An intersection of DTOs is one DTO with the fields of all; walked member by member,
        // each DTO would drop the fields of the others.
        const merged = mergedIntersection(node);
        if (merged !== undefined) {
          return this._dispatch(value, merged);
        }
        let current = value;
        for (const item of node.items) {
          current = this.visit(current, item);
          if (current === FAILED) {
            return FAILED;
          }
        }
        return current;
      }
    }
  }

  private _visitRef(value: unknown, node: RefNode, original: TypeNode = node): Visited {
    // The defs of the walk by node: 100 000 DTOs of three fields resolve the same three nodes
    // 300 000 times (server-534). One walk sees one registry; a later walk resolves again.
    const def = this._defOf(node);
    const params = def.params ?? 0;
    if (node.args.length !== params) {
      const type = contractNames.labelOf(refType(node.name));
      throw new DeveloperError(
        'leyyo.core.type.arity',
        `${type} takes ${String(params)} type argument(s), got ${String(node.args.length)}`,
        {
          type,
          expected: params,
          actual: node.args.length,
          hint: 'A generic type fills each of its type parameters from the arguments of a use, so their count must match.',
          fix: `Give ${type} exactly ${String(params)} type argument(s), e.g. generic(${type}, ...) with ${String(params)} argument(s), or check @Dto({ params }) of ${type}.`,
        },
      );
    }
    const result = def.apply(value, node.args, this);
    // Containers remember themselves under the ref node; also under `T[]` when used that way.
    if (original !== node && typeof value === 'object' && value !== null) {
      this.remember(value, original, result);
    }
    return result;
  }

  /**
   * The def of a ref node, once per node and walk once the walk is large: a small walk resolves
   * each ref (a few map reads), cheaper than a map of its own (common-1892).
   */
  private _defOf(node: RefNode): TypeDef {
    if (this._defs === undefined) {
      if (++this._refVisits <= REFS_BEFORE_CACHE) {
        return this._resolve(node.name);
      }
      this._defs = new Map();
    }
    let def = this._defs.get(node);
    if (def === undefined) {
      def = this._resolve(node.name);
      this._defs.set(node, def);
    }
    return def;
  }

  private _visitLiteral(value: unknown, node: LiteralNode): Visited {
    const expected = node.value;
    if (Object.is(value, expected)) {
      return value;
    }
    if (this.isLenient && !this.isJson) {
      const raw = Array.isArray(value) && value.length === 1 ? (value[0] as unknown) : value;
      if (Object.is(raw, expected)) {
        return expected;
      }
      if (
        (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') &&
        expected !== null &&
        String(raw).trim().toLowerCase() === String(expected).toLowerCase()
      ) {
        return expected;
      }
    }
    return this.fail(node, value);
  }

  private _visitTuple(value: unknown, items: readonly TypeNode[], node: TypeNode): Visited {
    if (!Array.isArray(value)) {
      return this.fail(node, value);
    }
    if (value.length !== items.length) {
      return this.fail(
        node,
        value,
        `expected ${String(items.length)} items, got ${String(value.length)}`,
      );
    }
    const output: unknown[] = [];
    this.remember(value, node, this.mode === 'cast' ? output : value);
    let hasFailed = false;
    for (const [index, item] of items.entries()) {
      const result = this.visit((value as unknown[])[index], item, index);
      hasFailed ||= result === FAILED;
      output.push(result);
    }
    if (hasFailed) {
      return FAILED;
    }
    if (this.mode === 'check') {
      return value;
    }
    this.tag(output, node);
    return output;
  }

  private _visitUnion(value: unknown, items: readonly TypeNode[], node: TypeNode): Visited {
    // An optional object or list (`T | undefined`, `T | null`) that is there is a `T`: walked as
    // one, its problems keep their own paths (`$.order.lines[0].quantity`), not the union's. A
    // scalar keeps the trials below (a lenient `''` may mean `undefined`).
    const shape = unionShapeOf(items);
    const present = shape.present;
    // An absent value of a union that allows it is that member, without trying the others: a
    // failed trial per absent optional field cost about 12 µs a field on every call (server-532).
    if (value === undefined || value === null) {
      const absent = value === undefined ? shape.undefinedMember : shape.nullMember;
      if (absent !== undefined) {
        return this.mode === 'check' ? value : this.visit(value, absent);
      }
    }
    const [only] = present;
    if (present.length === 1 && only !== undefined && typeof value === 'object' && value !== null) {
      return this.visit(value, only);
    }
    // A present scalar of `T | undefined` that is a `T` as it is: the member the trials below would
    // pick, without a check walk of its own first (common-1892).
    if (
      present.length === 1 &&
      only?.kind === 'ref' &&
      only.args.length === 0 &&
      this._defOf(only).isValue?.(value) === true
    ) {
      return this.mode === 'check' ? value : this.visit(value, only);
    }
    // A union of object types picks its member by a field or a key (`docs/type-reflection.md`,
    // "Unions"), never by trying each member.
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const picked = unionPicker?.(value, node, present, this);
      if (picked !== undefined) {
        if (!('member' in picked)) {
          return picked.failed;
        }
        const result = this.visit(value, picked.member);
        // The member drops the field it does not declare; it tells the member, so it stays.
        if (
          picked.keep !== undefined &&
          this.mode === 'cast' &&
          typeof result === 'object' &&
          result !== null
        ) {
          (result as Record<string, unknown>)[picked.keep.field] = picked.keep.value;
        }
        return result;
      }
    }
    // A member the value already matches wins, so `string | number` keeps "12" a string.
    for (const item of items) {
      const checked = this.trial(() => this.withMode('check', (ctx) => ctx.visit(value, item)));
      if (checked.ok) {
        return this.mode === 'check' ? value : this.visit(value, item);
      }
    }
    if (this.isLenient) {
      for (const item of items) {
        const converted = this.trial(() => this.visit(value, item));
        if (converted.ok) {
          return converted.value;
        }
      }
    }
    // A value that is there failed every present member: `undefined` is not what it missed, so the
    // message names the field's own type (`Expected leyyo.core.Integer`, not
    // `leyyo.core.Integer | undefined`) (entity-628).
    const undefinedMember = shape.undefinedMember;
    if (value !== undefined && undefinedMember !== undefined) {
      const rest = items.filter((i) => i !== undefinedMember);
      const [first] = rest;
      if (rest.length === 1 && first !== undefined) {
        return this.fail(first, value);
      }
      return this.fail({ ...node, items: rest } as TypeNode, value);
    }
    return this.fail(node, value);
  }
}

const NOT_SEEN = Symbol('not-seen');

/** The refs a walk resolves one by one before it keeps their defs in a map. */
const REFS_BEFORE_CACHE = 64;

/** The members of a union read on every visit: made once per union (common-1892). */
interface UnionShape {
  /** The members other than `undefined` and `null`. */
  readonly present: readonly TypeNode[];
  readonly undefinedMember: TypeNode | undefined;
  readonly nullMember: TypeNode | undefined;
}

/** The shapes by the member list of a parsed union; parsed type nodes are kept and shared. */
const unionShapes = new WeakMap<readonly TypeNode[], UnionShape>();

/** The shape of a union's members, made at its first visit. */
function unionShapeOf(items: readonly TypeNode[]): UnionShape {
  let shape = unionShapes.get(items);
  if (shape === undefined) {
    const isUndefined = (i: TypeNode): boolean => i.kind === 'ref' && i.name === 'undefined';
    const isNull = (i: TypeNode): boolean => i.kind === 'literal' && i.value === null;
    shape = {
      present: items.filter((i) => !isUndefined(i) && !isNull(i)),
      undefinedMember: items.find(isUndefined),
      nullMember: items.find(isNull),
    };
    unionShapes.set(items, shape);
  }
  return shape;
}

/** The one problem every failed trial records (`_failTrial`); made on first use. */
let trialIssue: TypeMismatchError | undefined;

/** `T[]` is walked as `Array<T>`; the ref node is cached so it keeps its identity. */
const arrayRefs = new WeakMap<ArrayNode, RefNode>();

function arrayRef(node: ArrayNode): RefNode {
  let ref = arrayRefs.get(node);
  if (ref === undefined) {
    ref = refType('Array', node.item);
    arrayRefs.set(node, ref);
  }
  return ref;
}

/** Values `opaque` never walks into: bytes (typed arrays, `Buffer`, `ArrayBuffer`), blobs, streams. */
function isOpaqueLeaf(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    value instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer) ||
    (typeof Blob !== 'undefined' && value instanceof Blob) ||
    typeof (value as { pipe?: unknown }).pipe === 'function' ||
    typeof (value as { getReader?: unknown }).getReader === 'function'
  );
}

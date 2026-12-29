import { everyFieldVisible, fieldGuard } from '../auth/auth.ts';
import type { AnyClass } from '../registry/registry.ts';
import { substituteType, type TypeNode } from '../types/node.ts';
import { cast } from '../types/cast.ts';
import { resolveType } from '../types/type-registry.ts';
import { isSentInResponse, transformJson, type ViewOptions } from './output.ts';
import { runPipes } from './input.ts';
import { fieldsOf, isShape, REMOVE, type FieldSpec } from './rules.ts';
import { variantChanges, variants } from './variants.ts';

/** Whether `value` is a plain object: `JSON.stringify` writes its own keys and nothing else. */
function isPlainObject(value: object): boolean {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** The plain form of an exact value, as `serialize` writes it: a date as its ISO text. */
function plainOf(value: unknown): unknown {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  return value;
}

/** What a step gives when the plan cannot answer: the generic pipeline answers instead. */
const BAIL: unique symbol = Symbol('bail');

/** Deeper than this, the generic walk (and its `maxDepth` of 64) decides. */
const MAX_DEPTH = 60;

/** What one answer's steps share: its view options and what each class allows in it. */
interface PlanRun {
  readonly options: ViewOptions;
  /**
   * The fields of each class this answer leaves out; `null` for a class the plan gives up. Made at
   * the first class that is not kept resolved (common-1892).
   */
  hidden: Map<AnyClass, ReadonlySet<string> | null> | undefined;
  /**
   * The steps of the class the walk met last, resolved for this answer: the items of a list are
   * mostly of one class, so each item skips the plan and hidden lookups (server-534).
   */
  last?: RunClass | undefined;
  /**
   * The resolved steps of every class (or generic use) the answer met; `null` where it gives up.
   * Made at the second class: one class is `last` (common-1892).
   */
  classes: Map<AnyClass | TypeNode, readonly RunStep[] | null> | undefined;
}

/**
 * The steps of a plan resolved per view set and view, kept while no field guard decides per
 * caller and the variant rules stay as they were (`count`, common-1892).
 */
interface ResolvedSteps {
  readonly count: number;
  readonly byViewSet: Map<unknown, Map<string | undefined, readonly RunStep[] | null>>;
}

/** The resolved steps of one class (or one use of a generic class) in an answer. */
interface RunClass {
  readonly cls: AnyClass;
  readonly use: TypeNode | undefined;
  readonly steps: readonly RunStep[];
}

/** A field's step for one answer: the step to run, whether it is written, whether it has a default. */
interface RunStep {
  readonly name: string;
  readonly run: Step;
  readonly isWritten: boolean;
  readonly hasDefault: boolean;
}

/** One step: the plain form of `value`, or `BAIL`. */
type Step = (value: unknown, run: PlanRun, depth: number) => unknown;

/** A DTO class as a list of steps, one per field, in the order its plain form has its keys. */
interface ClassPlan {
  /** The fields the plan was made from; another list means the registry changed. */
  readonly fields: readonly FieldSpec[];
  /** `step` writes the field; `check` only checks it, for a field this answer leaves out. */
  readonly steps: readonly { readonly name: string; readonly step: Step; readonly check: Step }[];
  /** Fields whose class initializer gives a value: an absent one takes it, so the walk answers. */
  readonly defaults: ReadonlySet<string>;
}

/**
 * The output pipeline of a handler (cast to its `@Output`, `transform`, `serialize`) in one pass,
 * compiled once per type into a list of steps per DTO class (server-534): each step checks one
 * field without converting it and writes its plain value. An answer is cast without validators,
 * input pipes or record rules, so the plan has none to run; it runs the `response` pipes of scalar
 * fields and leaves out, per answer, the fields `transform` leaves out (excluded, secret, of
 * another view, hidden by the field guard). A value it cannot answer as the pipeline would — one
 * that needs a conversion (`'12'` for a number), an extra or a missing field with a default, a
 * pipe on an object or one that answers an object, a variant's wire field, a type it does not
 * compile, a mismatch, an error — makes it give up, and the pipeline runs from the start: the
 * answer, its key order and every error stay the pipeline's. The handler logs at `debug`, once,
 * when its answers take the pipeline (`leyyo.core.handler.output-pipeline`).
 * @internal
 */
export interface OutputPlan {
  /**
   * The plain body of `value` for `node`, or `NO_PLAN` when the generic pipeline must make it.
   */
  body(value: unknown, node: TypeNode, options: ViewOptions): unknown;
}

/**
 * `OutputPlan.body` could not make the body.
 * @internal
 */
export const NO_PLAN: unique symbol = Symbol('no-plan');

class OutputPlanImpl implements OutputPlan {
  /** The step of each type node; `null` for a node the plan does not compile. */
  private readonly _nodes = new WeakMap<TypeNode, Step | null>();
  /** The plan of each DTO class; `null` for one it does not compile. */
  private readonly _classes = new WeakMap<AnyClass, ClassPlan | null>();
  /** The plan of each use of a generic DTO class (`HttpList<BikeDto>`), by its type node. */
  private readonly _uses = new WeakMap<TypeNode, ClassPlan | null>();
  /** What each plan answers per view, made once instead of once per answer (common-1892). */
  private readonly _resolved = new WeakMap<ClassPlan, ResolvedSteps>();

  body(value: unknown, node: TypeNode, options: ViewOptions): unknown {
    const step = this._stepOf(node);
    if (step === null) {
      return NO_PLAN;
    }
    let result: unknown;
    try {
      const run: PlanRun = { options, hidden: undefined, last: undefined, classes: undefined };
      result = step(value, run, 0);
    } catch {
      // A developer error of a definition, a pipe that throws: the pipeline throws it again,
      // with the context it gives its errors.
      return NO_PLAN;
    }
    return result === BAIL ? NO_PLAN : result;
  }

  private _stepOf(node: TypeNode): Step | null {
    let step = this._nodes.get(node);
    if (step === undefined) {
      try {
        step = this._compile(node);
      } catch {
        // An unknown type: the generic walk reports it.
        step = null;
      }
      this._nodes.set(node, step);
    }
    return step;
  }

  private _compile(node: TypeNode): Step | null {
    switch (node.kind) {
      case 'ref': {
        const [only] = node.args;
        if ((node.name === 'Array' || node.name === 'List') && node.args.length === 1 && only) {
          // A list is an array on the wire (`serialize`); a `List` is one too.
          const item = this._stepOf(only);
          return item === null ? null : (value, run, depth) => this._items(item, value, run, depth);
        }
        const def = resolveType(node.name);
        const generic = def.genericClass;
        if (generic !== undefined) {
          // A generic DTO (`HttpList<BikeDto>`): its fields with the arguments of this use.
          const bindings = new Map(generic.bound);
          generic.params.forEach((param, index) => {
            const arg = node.args[index];
            if (arg !== undefined) {
              bindings.set(param, arg);
            }
          });
          if (generic.params.some((p) => !bindings.has(p))) {
            return null;
          }
          return (value, run, depth) =>
            this._object(generic.cls, value, run, depth, node, bindings);
        }
        if (node.args.length > 0) {
          return null;
        }
        const isExact = def.isExact;
        if (isExact !== undefined) {
          // `serialize` writes a date as its ISO text; an object goes as it is, but for the
          // fields of the DTOs in it that never leave (common-t2218).
          return (value, run) => {
            if (!isExact(value)) {
              return BAIL;
            }
            return typeof value === 'object' && value !== null && !(value instanceof Date)
              ? (transformJson(value, run.options) ?? BAIL)
              : plainOf(value);
          };
        }
        const cls = def.plainClass;
        if (cls !== undefined) {
          return (value, run, depth) => this._object(cls, value, run, depth);
        }
        return null;
      }
      case 'array': {
        const item = this._stepOf(node.item);
        if (item === null) {
          return null;
        }
        return (value, run, depth) => this._items(item, value, run, depth);
      }
      case 'union':
        return this._union(node);
      case 'literal': {
        // A value of a literal type is the literal itself, `===`: `'7'` for `7` is a conversion.
        const literal = node.value;
        return (value) => (value === literal ? value : BAIL);
      }
      case 'intersection':
      case 'tuple':
        return null;
    }
  }

  /** `T | undefined`, `T | null`, `T | null | undefined` of one compiled `T`; other unions not. */
  private _union(union: TypeNode & { readonly kind: 'union' }): Step | null {
    let hasUndefined = false;
    let hasNull = false;
    const others: TypeNode[] = [];
    for (const item of union.items) {
      if (item.kind === 'ref' && item.name === 'undefined' && item.args.length === 0) {
        hasUndefined = true;
      } else if (item.kind === 'literal' && item.value === null) {
        hasNull = true;
      } else {
        others.push(item);
      }
    }
    const [only] = others;
    // A union of literals (`'a' | 'b' | 7`): one of them, `===`; other unions of several members
    // are the walk's, which tries them in its own order.
    const values: unknown[] = others.flatMap((i) => (i.kind === 'literal' ? [i.value] : []));
    const literals = values.length === others.length ? new Set(values) : undefined;
    const inner =
      literals !== undefined && others.length > 1
        ? (value: unknown) => (literals.has(value) ? value : BAIL)
        : others.length === 1 && only !== undefined
          ? this._stepOf(only)
          : null;
    if (inner === null) {
      return null;
    }
    // What `null` becomes where `undefined` is allowed too, which takes it: asked of the walk at the
    // first `null` and the same ever after. A row of a database has one in every empty column, and a
    // list with a single one took the whole pipeline (common-1892).
    let ofNull: unknown;
    let isNullKnown = false;
    return (value, run, depth) => {
      if (value === undefined) {
        return hasUndefined ? undefined : BAIL;
      }
      if (value === null) {
        if (!hasUndefined) {
          return hasNull ? null : BAIL;
        }
        if (!isNullKnown) {
          ofNull = this._castNull(union);
          isNullKnown = true;
        }
        return ofNull;
      }
      // An empty text that is a `T` stays one; else the lenient `undefined` may take it, which is
      // the walk's to say.
      return inner(value, run, depth);
    };
  }

  /** What the walk makes of `null` for `union`; `BAIL` for anything but `undefined` and `null`. */
  private _castNull(union: TypeNode): unknown {
    try {
      const result = cast(null, union, { side: 'output' });
      return result === undefined || result === null ? result : BAIL;
    } catch {
      return BAIL;
    }
  }

  private _items(item: Step, value: unknown, run: PlanRun, depth: number): unknown {
    if (!Array.isArray(value) || depth > MAX_DEPTH) {
      return BAIL;
    }
    const items = value as unknown[];
    // A list whose items are their own plain form is answered as it is; the copy starts at the
    // first item that differs (server-534: 100 000 parts copied cost about 8 ms of the loop).
    let plain: unknown[] | undefined =
      Object.getPrototypeOf(items) === Array.prototype ? undefined : [];
    for (let index = 0; index < items.length; index++) {
      const raw = items[index];
      const result = item(raw, run, depth + 1);
      if (result === BAIL) {
        return BAIL;
      }
      // `serialize` writes an item with no plain form as `null`.
      const written = result ?? null;
      if (plain === undefined) {
        if (written === raw) {
          continue;
        }
        plain = items.slice(0, index);
      }
      plain[index] = written;
    }
    return plain ?? items;
  }

  private _object(
    cls: AnyClass,
    value: unknown,
    run: PlanRun,
    depth: number,
    use?: TypeNode,
    bindings?: ReadonlyMap<string, TypeNode>,
  ): unknown {
    if (typeof value !== 'object' || value === null || Array.isArray(value) || depth > MAX_DEPTH) {
      return BAIL;
    }
    const last = run.last;
    const steps =
      last?.cls === cls && last.use === use
        ? last.steps
        : this._runStepsOf(cls, run, use, bindings);
    if (steps === null) {
      return BAIL;
    }
    const input = value as Record<string, unknown>;
    const keys = Object.keys(input);
    // The plain form, made only once `input` is found not to be its own plain form: a plain
    // object whose keys are its fields in their order, each going out as it is. Until then
    // nothing is allocated, and a list of such objects is answered as it is (server-534).
    let plain: Record<string, unknown> | undefined = isPlainObject(input) ? undefined : {};
    let given = 0;
    let index = -1;
    for (const { name, run: step, isWritten, hasDefault } of steps) {
      index++;
      // The next key of `Object.keys` is own: `hasOwn` only for a field met out of order or
      // missing (common-1892: two lookups a field before).
      const isOwn = keys[given] === name || Object.hasOwn(input, name);
      const raw = isOwn ? input[name] : undefined;
      if (raw === undefined && hasDefault) {
        return BAIL;
      }
      // A field left out is still cast (and refused) by the pipeline before `transform` drops it.
      const result = step(raw, run, depth + 1);
      if (result === BAIL || (result === undefined && hasDefault)) {
        return BAIL;
      }
      if (
        plain === undefined &&
        (isOwn ? !isWritten || result !== raw || keys[given] !== name : result !== undefined)
      ) {
        plain = this._copyUntil(input, steps, index);
      }
      if (isOwn) {
        given++;
      }
      if (plain !== undefined && result !== undefined && isWritten) {
        plain[name] = result;
      }
    }
    // A key that is no field is dropped and logged by the walk.
    if (keys.length !== given) {
      return BAIL;
    }
    return plain ?? input;
  }

  /** The plain form of the fields before `end`, all of which went out as they are. */
  private _copyUntil(
    input: Record<string, unknown>,
    steps: readonly RunStep[],
    end: number,
  ): Record<string, unknown> {
    const plain: Record<string, unknown> = {};
    for (const { name } of steps.slice(0, end)) {
      const raw = input[name];
      if (raw !== undefined && Object.hasOwn(input, name)) {
        plain[name] = raw;
      }
    }
    return plain;
  }

  /** The steps of `cls` for this answer, kept as the run's last; `null` when the plan gives up. */
  private _runStepsOf(
    cls: AnyClass,
    run: PlanRun,
    use?: TypeNode,
    bindings?: ReadonlyMap<string, TypeNode>,
  ): readonly RunStep[] | null {
    const key = use ?? cls;
    const last = run.last;
    let steps = run.classes?.get(key);
    if (steps === undefined) {
      steps = this._resolve(cls, run, use, bindings);
      if (last !== undefined) {
        // The class met before is kept with the new one; the first class needs no map.
        run.classes ??= new Map([[last.use ?? last.cls, last.steps]]);
        run.classes.set(key, steps);
      } else if (steps === null) {
        (run.classes ??= new Map()).set(key, steps);
      }
    }
    if (steps !== null) {
      run.last = { cls, use, steps };
    }
    return steps;
  }

  /** The steps of `cls` with what this answer leaves out resolved; `null` when the plan gives up. */
  private _resolve(
    cls: AnyClass,
    run: PlanRun,
    use?: TypeNode,
    bindings?: ReadonlyMap<string, TypeNode>,
  ): readonly RunStep[] | null {
    const plan = this._planOf(cls, use, bindings);
    if (plan === null) {
      return null;
    }
    if (fieldGuard.hasHook && fieldGuard.viewerOf(cls, run.options.caller) !== everyFieldVisible) {
      // What the caller may see decides per answer.
      return this._stepsFor(cls, plan, run);
    }
    const { view, viewSet } = run.options;
    let resolved = this._resolved.get(plan);
    if (resolved?.count !== variantChanges.count) {
      resolved = { count: variantChanges.count, byViewSet: new Map() };
      this._resolved.set(plan, resolved);
    }
    let byView = resolved.byViewSet.get(viewSet);
    if (byView === undefined) {
      byView = new Map();
      resolved.byViewSet.set(viewSet, byView);
    }
    let steps = byView.get(view);
    if (steps === undefined) {
      steps = this._stepsFor(cls, plan, run);
      byView.set(view, steps);
    }
    return steps;
  }

  /** The steps of `plan` with what this answer leaves out; `null` when the plan gives up. */
  private _stepsFor(cls: AnyClass, plan: ClassPlan, run: PlanRun): readonly RunStep[] | null {
    const hidden = this._hiddenOf(cls, plan, run);
    if (hidden === null) {
      return null;
    }
    return plan.steps.map(({ name, step, check }) => {
      const isHidden = hidden.has(name);
      return {
        name,
        run: isHidden ? check : step,
        isWritten: !isHidden,
        hasDefault: plan.defaults.has(name),
      };
    });
  }

  /**
   * The plan of `cls`, made again when its fields changed (a registry change); of a generic class
   * one per use (`use`, the type node with its arguments), its fields bound to them.
   */
  private _planOf(
    cls: AnyClass,
    use?: TypeNode,
    bindings?: ReadonlyMap<string, TypeNode>,
  ): ClassPlan | null {
    const fields = fieldsOf(cls);
    const known = use === undefined ? this._classes.get(cls) : this._uses.get(use);
    if (known !== undefined && (known === null || known.fields === fields)) {
      return known;
    }
    const plan = this._makePlan(cls, fields, bindings);
    if (use === undefined) {
      this._classes.set(cls, plan);
    } else {
      this._uses.set(use, plan);
    }
    return plan;
  }

  private _makePlan(
    cls: AnyClass,
    fields: readonly FieldSpec[],
    bindings?: ReadonlyMap<string, TypeNode>,
  ): ClassPlan | null {
    // A handler's answer is cast without validators, input pipes or record rules (the output is
    // loose, 01b-02), so only `response` pipes change it: the plan runs those of a scalar field;
    // a pipe of an object or a list leaves the class to the pipeline.
    if (fields.some((f) => this._piped(f) && !this._isScalar(f.node))) {
      return null;
    }
    const isPlainShape = isShape(cls);
    if (!isPlainShape && cls.length > 0) {
      return null;
    }
    let made: Record<string, unknown>;
    try {
      made = isPlainShape ? {} : (new (cls as new () => object)() as Record<string, unknown>);
    } catch {
      return null;
    }
    const names = new Set(fields.map((f) => f.name));
    const madeKeys = Object.keys(made);
    // The cast object is made by the class, so a property it sets that is no field is sent too.
    if (madeKeys.some((k) => !names.has(k))) {
      return null;
    }
    // The keys in the order the cast object gets them: the initializers first, then the fields.
    const order = [...madeKeys, ...fields.map((f) => f.name).filter((n) => !madeKeys.includes(n))];
    const byName = new Map(fields.map((f) => [f.name, f]));
    const steps: { name: string; step: Step; check: Step }[] = [];
    for (const name of order) {
      const field = byName.get(name);
      if (field === undefined || name in Object.prototype) {
        return null;
      }
      const node = bindings === undefined ? field.node : substituteType(field.node, bindings);
      const step = this._stepOf(node);
      if (step === null) {
        return null;
      }
      steps.push({
        name,
        step: this._piped(field) ? this._withPipes(cls, field, node, step) : step,
        check: step,
      });
    }
    const defaults = new Set(madeKeys.filter((k) => made[k] !== undefined));
    return { fields, steps, defaults };
  }

  /** Whether a field has `response` pipes. */
  private _piped(field: FieldSpec): boolean {
    return (field.pipes.get('response')?.length ?? 0) > 0;
  }

  /** Whether a node takes only values given as they are: a scalar, or one with null/undefined. */
  private _isScalar(node: TypeNode): boolean {
    switch (node.kind) {
      case 'ref':
        try {
          return node.args.length === 0 && resolveType(node.name).isExact !== undefined;
        } catch {
          return false;
        }
      case 'union':
        return node.items.every(
          (i) =>
            (i.kind === 'literal' && i.value === null) ||
            (i.kind === 'ref' && i.name === 'undefined') ||
            this._isScalar(i),
        );
      case 'literal':
        return true;
      case 'array':
      case 'intersection':
      case 'tuple':
        return false;
    }
  }

  /**
   * The step of a field with `response` pipes: the pipes run on the checked value, as `transform`
   * runs them on the cast one (a scalar is the same value in both). A pipe that answers anything
   * but a JSON scalar leaves the body to the pipeline; one that removes the field drops it.
   */
  private _withPipes(cls: AnyClass, field: FieldSpec, node: TypeNode, step: Step): Step {
    const pipes = field.pipes.get('response') ?? [];
    const info = { owner: cls, name: field.name, node };
    return (value, run, depth) => {
      const checked = step(value, run, depth);
      if (checked === BAIL) {
        return BAIL;
      }
      // `transform` runs the pipes on the cast value: a date is still a `Date` there.
      const result = plainOf(
        runPipes(value instanceof Date ? value : checked, pipes, 'response', info),
      );
      if (result === REMOVE || result === undefined) {
        return undefined;
      }
      const kind = typeof result;
      return result === null ||
        kind === 'string' ||
        kind === 'boolean' ||
        (kind === 'number' && Number.isFinite(result))
        ? result
        : BAIL;
    };
  }

  /**
   * The fields of `cls` this answer leaves out, as `transform` decides them: excluded, secret, of
   * another view, hidden from the caller by the field guard. `null` when the class has a wire
   * field (`variants`), which `serialize` adds. Once per class per answer.
   */
  private _hiddenOf(cls: AnyClass, plan: ClassPlan, run: PlanRun): ReadonlySet<string> | null {
    let hidden = run.hidden?.get(cls);
    if (hidden === undefined) {
      if (variants.of(cls).some((r) => 'field' in r)) {
        hidden = null;
      } else {
        const isVisible: ((field: string) => unknown) | undefined = fieldGuard.hasHook
          ? fieldGuard.viewerOf(cls, run.options.caller)
          : undefined;
        const names = new Set<string>();
        for (const field of plan.fields) {
          if (
            !isSentInResponse(field, run.options) ||
            (isVisible !== undefined && isVisible(field.name) !== true)
          ) {
            names.add(field.name);
          }
        }
        hidden = names;
      }
      (run.hidden ??= new Map()).set(cls, hidden);
    }
    return hidden;
  }
}

/**
 * The compiled output plans.
 * @internal
 */
export const outputPlan: OutputPlan = new OutputPlanImpl();

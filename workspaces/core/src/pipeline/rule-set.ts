import { DeveloperError } from '../errors/base.error.ts';
import { isValidFqn, setFqn } from '../registry/fqn.ts';

/** What a rule set is for: output views (`@Expose`) or validation groups (`@Groups`). */
export type RuleSetKind = 'view' | 'group';

/**
 * A named set of keys, e.g. the views `public`, `self`, `admin` of users. The set has an FQN,
 * and so has every key (`com.yelmer.sales.UserView.admin`), for documents, i18n and SDKs.
 */
export class RuleSet<T extends string = string> {
  readonly kind: RuleSetKind;
  readonly fqn: string;
  readonly keys: readonly T[];
  readonly isDefault: boolean;

  /** Created by `defineView` and `defineGroup`. */
  constructor(kind: RuleSetKind, fqn: string, keys: readonly T[], isDefault: boolean) {
    this.kind = kind;
    this.fqn = fqn;
    this.keys = Object.freeze([...keys]);
    this.isDefault = isDefault;
    setFqn(this, fqn);
    Object.freeze(this);
  }

  /** Whether the set has the key. */
  has(key: string): key is T {
    return (this.keys as readonly string[]).includes(key);
  }

  /** The FQN of a key, e.g. `com.yelmer.sales.UserView.admin`. */
  keyFqn(key: T): string {
    return `${this.fqn}.${key}`;
  }

  /**
   * Checks keys against the set.
   * @throws {DeveloperError} `leyyo.core.rule-set.unknown-key`.
   */
  check(keys: readonly string[], where: string): void {
    const unknown = keys.filter((k) => !this.has(k));
    if (unknown.length > 0) {
      throw new DeveloperError(
        'leyyo.core.rule-set.unknown-key',
        `${unknown.join(', ')} not in ${this.fqn} (${this.keys.join(', ')}): ${where}`,
        {
          set: this.fqn,
          keys: unknown,
          target: where,
          hint: 'Keys bound to a set are checked against it, so a typo fails as the class is defined.',
          fix: `Use keys of ${this.fqn} (${this.keys.join(', ')}), or add the missing keys where ${this.fqn} is defined.`,
        },
      );
    }
  }
}

/** How a decorator refers to a rule set: the set, its FQN, the default (`true`) or none (`false`). */
export type RuleSetRef = RuleSet | string | boolean;

/**
 * The members of `RuleSetPool` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
interface RuleSetPoolLeyyo {
  /** Records a use with no set (`false`), shown in `unboundUses`. */
  noteUnbound(where: string): void;
}

/** Every view and group set of the process, and the default of each kind. */
class RuleSetPool {
  private _view: RuleSetPoolLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): RuleSetPoolLeyyo {
    this._view ??= {
      noteUnbound: (where) => {
        this._noteUnbound(where);
      },
    };
    return this._view;
  }

  private readonly _byFqn = new Map<string, RuleSet>();
  private readonly _defaults = new Map<RuleSetKind, RuleSet>();
  private readonly _unbound: string[] = [];

  /**
   * Defines a set.
   * @throws {DeveloperError} `leyyo.core.rule-set.invalid` (FQN, empty or invalid keys),
   * `leyyo.core.rule-set.duplicate`, `leyyo.core.rule-set.second-default`.
   */
  define<T extends string>(
    kind: RuleSetKind,
    isDefault: boolean,
    fqn: string,
    keys: readonly T[],
  ): RuleSet<T> {
    const badKeys = keys.filter((k) => !isValidFqn(`${fqn}.${k}`) || k.includes('.'));
    if (!isValidFqn(fqn) || keys.length === 0 || badKeys.length > 0) {
      throw new DeveloperError(
        'leyyo.core.rule-set.invalid',
        `A ${kind} set needs an FQN and at least one plain key: ${fqn}`,
        {
          set: fqn,
          keys: badKeys,
          hint: 'A set has a valid FQN and its keys become FQNs under it, so each key is a plain name without dots.',
          fix: `define${kind === 'view' ? 'View' : 'Group'}('com.example.sales.UserView', 'public', 'admin'): a dotted FQN, then one or more plain keys.`,
        },
      );
    }
    if (this._byFqn.has(fqn)) {
      throw new DeveloperError('leyyo.core.rule-set.duplicate', `${fqn} is already defined`, {
        set: fqn,
        hint: 'A set is found by its FQN, so each FQN is defined once in the process.',
        fix: `Define ${fqn} in one module and import the set where it is needed, or give the second set another FQN.`,
      });
    }
    const current = this._defaults.get(kind);
    if (isDefault && current !== undefined) {
      throw new DeveloperError(
        'leyyo.core.rule-set.second-default',
        `${current.fqn} is already the default ${kind} set; ${fqn} cannot be one too`,
        {
          set: fqn,
          current: current.fqn,
          hint: `@Expose(true, ...) and @Groups(true, ...) refer to the default ${kind} set, so there is only one.`,
          fix: `Define ${fqn} without true as the first argument and refer to it by the set or its FQN, or drop true from ${current.fqn}.`,
        },
      );
    }
    const set = new RuleSet<T>(kind, fqn, keys, isDefault);
    this._byFqn.set(fqn, set);
    if (isDefault) {
      this._defaults.set(kind, set);
    }
    return set;
  }

  /**
   * The set a reference points to; `undefined` for `false` (keys bound to no set).
   * @throws {DeveloperError} `leyyo.core.rule-set.unknown`, `leyyo.core.rule-set.no-default`,
   * `leyyo.core.rule-set.wrong-kind`.
   */
  resolve(kind: RuleSetKind, ref: RuleSetRef, where: string): RuleSet | undefined {
    if (ref === false) {
      return undefined;
    }
    const set = ref === true ? this._defaultOf(kind, where) : this._find(ref, where);
    if (set.kind !== kind) {
      throw new DeveloperError(
        'leyyo.core.rule-set.wrong-kind',
        `${set.fqn} is a ${set.kind} set, not a ${kind} set: ${where}`,
        {
          set: set.fqn,
          target: where,
          hint: '@Expose and @Output take view sets (defineView); @Groups and @Input take group sets (defineGroup).',
          fix: `Pass a ${kind} set at ${where}, or define ${set.fqn} with define${kind === 'view' ? 'View' : 'Group'}.`,
        },
      );
    }
    return set;
  }

  /**
   * Records a use with no set (`false`), shown in `unboundUses`.
   * @internal
   */
  private _noteUnbound(where: string): void {
    this._unbound.push(where);
  }

  /** Places that use keys bound to no set: nothing checks them, so they are worth a look. */
  get unboundUses(): readonly string[] {
    return this._unbound;
  }

  private _find(ref: RuleSet | string, where: string): RuleSet {
    if (typeof ref !== 'string') {
      return ref;
    }
    const set = this._byFqn.get(ref);
    if (set === undefined) {
      throw new DeveloperError('leyyo.core.rule-set.unknown', `Unknown rule set ${ref}: ${where}`, {
        set: ref,
        target: where,
        hint: 'A set named by its FQN must be defined (defineView or defineGroup) before a class uses it.',
        fix: `Check the spelling of ${ref}, or import the module that defines it before ${where}; passing the set object instead of its FQN avoids both.`,
      });
    }
    return set;
  }

  /**
   * The default set of a kind, or `undefined` when there is none: without the error that
   * `resolve(kind, true)` throws, which costs a stack per handler at start (server-533).
   */
  findDefault(kind: RuleSetKind): RuleSet | undefined {
    const explicit = this._defaults.get(kind);
    if (explicit !== undefined) {
      return explicit;
    }
    let found: RuleSet | undefined;
    for (const set of this._byFqn.values()) {
      if (set.kind === kind) {
        if (found !== undefined) {
          return undefined;
        }
        found = set;
      }
    }
    return found;
  }

  /** The explicit default; a single defined set of the kind counts as the default too. */
  private _defaultOf(kind: RuleSetKind, where: string): RuleSet {
    const found = this.findDefault(kind);
    if (found !== undefined) {
      return found;
    }
    throw new DeveloperError(
      'leyyo.core.rule-set.no-default',
      `No default ${kind} set (define one with true as the first argument): ${where}`,
      {
        kind,
        target: where,
        hint: `true refers to the default ${kind} set; none is marked and there is not exactly one ${kind} set to take instead.`,
        fix: `Mark one set as the default: define${kind === 'view' ? 'View' : 'Group'}(true, 'com.example.sales.UserView', 'public', 'admin'), or pass the set instead of true.`,
      },
    );
  }
}

const POOL_KEY = Symbol.for('leyyo.core.rule-sets');

/** The view and group sets of the process. */
export const ruleSets: RuleSetPool = ((globalThis as Record<symbol, RuleSetPool | undefined>)[
  POOL_KEY
] ??= new RuleSetPool());

/** Defines a set of output views, e.g. `defineView('com.yelmer.sales.UserView', 'public', 'admin')`. */
export function defineView<T extends string>(fqn: string, ...keys: T[]): RuleSet<T>;
/** Defines the default set of output views; `@Expose(true, ...)` and `@Output` use it. */
export function defineView<T extends string>(
  isDefault: true,
  fqn: string,
  ...keys: T[]
): RuleSet<T>;
export function defineView(first: string | true, ...rest: string[]): RuleSet {
  return first === true
    ? ruleSets.define('view', true, rest[0] ?? '', rest.slice(1))
    : ruleSets.define('view', false, first, rest);
}

/** Defines a set of validation groups, e.g. `defineGroup('com.yelmer.sales.Step', 'create', 'update')`. */
export function defineGroup<T extends string>(fqn: string, ...keys: T[]): RuleSet<T>;
/** Defines the default set of validation groups; `@Groups(true, ...)` and `@Input` use it. */
export function defineGroup<T extends string>(
  isDefault: true,
  fqn: string,
  ...keys: T[]
): RuleSet<T>;
export function defineGroup(first: string | true, ...rest: string[]): RuleSet {
  return first === true
    ? ruleSets.define('group', true, rest[0] ?? '', rest.slice(1))
    : ruleSets.define('group', false, first, rest);
}

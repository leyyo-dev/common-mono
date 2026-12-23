import { DeveloperError } from '../errors/base.error.ts';
import { isValidFqn, peekFqn } from './fqn.ts';
import { KEBAB_CASE } from '../constants.ts';

/**
 * The stereotypes known to the type system. A package adds its own by module augmentation, next to
 * its `stereotypes.define(...)` call:
 * ```ts
 * declare module '@leyyo/core' {
 *   interface StereotypeMap {
 *     cache: true;
 *   }
 * }
 * ```
 */
export interface StereotypeMap {
  service: true;
  dto: true;
  config: true;
  settings: true;
  error: true;
  enum: true;
  literal: true;
  type: true;
  decorator: true;
  validator: true;
  pipe: true;
  enricher: true;
  check: true;
  interceptor: true;
  host: true;
  rule: true;
  asl: true;
  unit: true;
  overrider: true;
  provider: true;
  command: true;
}

/** The name of a stereotype, e.g. `service`, `error`, `provider`. */
export type StereotypeKind = Extract<keyof StereotypeMap, string>;

/** What a stereotype is; given to `stereotypes.define`. */
export interface StereotypeInfo {
  /** One sentence for listings, e.g. `A class the container creates`. */
  readonly description: string;
  /** The dotted suffix of the file that holds one (`error` → `*.error.ts`), if there is one. */
  readonly suffix?: string;
  /** The folder its files live in, relative to `src` (`config`), if there is one. */
  readonly folder?: string;
  /** Whether each one has English texts in `assets/i18n` (the `txt` rule). */
  readonly hasTexts?: boolean;
  /**
   * The sub-kinds it allows (`dto`: `partial`, `pick`...); others add theirs with
   * `stereotypes.defineSub`. Left out, any sub-kind is allowed (`provider`: its areas).
   */
  readonly subs?: readonly string[];
  /**
   * Stereotypes this one wins over on the same target, whichever comes first: a `@Config` class
   * is a `config`, not a `dto`, although it has fields.
   */
  readonly overrides?: readonly StereotypeKind[];
}

/** What plays a role: a class, or a definition (a decorator, an enum, a rule set...). */
export type StereotypeTarget = object;

/** The role of one target. */
export interface StereotypeEntry {
  readonly kind: StereotypeKind;
  /** A finer kind, e.g. `partial` of a `dto` or the area of a provider (`http-server`). */
  readonly sub: string | undefined;
  readonly target: StereotypeTarget;
  /** The FQN of the target when it has one, otherwise its name. */
  readonly name: string;
}

/** Options of a mark. */
export interface StereotypeMarkOptions {
  readonly sub?: string;
}

/**
 * The members of the stereotype registry only leyyo packages use: `stereotypes.$leyyo`.
 * @internal
 */
export interface StereotypesLeyyo {
  /**
   * Gives `target` its role. The same role again is a no-op; another role replaces it only when it
   * overrides it, and is ignored when the current one overrides it.
   * @throws {DeveloperError} `leyyo.core.stereotype.unknown`, `leyyo.core.stereotype.conflict`.
   */
  mark(target: StereotypeTarget, kind: StereotypeKind, options?: StereotypeMarkOptions): void;
  /**
   * Checks that `kind` is defined; definers call it before they promise a role.
   * @throws {DeveloperError} `leyyo.core.stereotype.unknown`.
   */
  assertKnown(kind: string): void;
}

interface Mark {
  readonly kind: StereotypeKind;
  readonly sub: string | undefined;
}

const BUILTIN: readonly (readonly [StereotypeKind, StereotypeInfo])[] = [
  ['service', { description: 'A class the container creates', suffix: 'service' }],
  [
    'dto',
    {
      description: 'A class whose fields carry types and rules',
      suffix: 'dto',
      subs: ['partial', 'required', 'pick', 'omit', 'intersection', 'replace', 'shape'],
    },
  ],
  [
    'config',
    {
      description: 'A config section read from the environment and files',
      suffix: 'config',
      folder: 'config',
      overrides: ['dto'],
    },
  ],
  [
    'settings',
    {
      description: 'Tuning values with defaults in code, never from the environment',
      suffix: 'settings',
      overrides: ['dto'],
    },
  ],
  ['error', { description: 'An error class', suffix: 'error', hasTexts: true }],
  ['enum', { description: 'An enum with an FQN', hasTexts: true }],
  ['literal', { description: 'A list of allowed values with an FQN', hasTexts: true }],
  ['type', { description: 'A type usable in type expressions by its FQN' }],
  ['decorator', { description: 'A decorator definition' }],
  ['validator', { description: 'A validator of DTO fields', overrides: ['decorator'] }],
  ['pipe', { description: 'A pipe of DTO fields', overrides: ['decorator'] }],
  [
    'enricher',
    { description: 'Middleware that writes into the call context', overrides: ['decorator'] },
  ],
  ['check', { description: 'Middleware that answers yes or no', overrides: ['decorator'] }],
  ['interceptor', { description: 'Middleware that wraps the handler', overrides: ['decorator'] }],
  ['host', { description: 'A class that holds endpoints of one context', overrides: ['service'] }],
  ['rule', { description: 'A class rule that builds a base class' }],
  ['asl', { description: 'A set of call context fields', suffix: 'ctx' }],
  ['unit', { description: 'A unit of the catalog, loaded on demand' }],
  ['overrider', { description: 'A class that replaces another one', overrides: ['service'] }],
  ['provider', { description: 'A provider of an area; the area is its sub-kind' }],
  [
    'command',
    {
      description: "A command of the application's command line",
      suffix: 'command',
      overrides: ['service'],
    },
  ],
];

/**
 * The roles that classes and definitions play: services, DTOs, errors, providers... The decorator
 * or the definer gives the role (`@Injectable` makes a `service`, `defineEnum` an `enum`); the
 * developer never does. Other packages add their own (`stereotypes.define('cache', ...)`). Only
 * what has been imported is known: a lazy unit's classes come in when it is loaded.
 */
export class Stereotypes {
  private readonly _kinds = new Map<string, StereotypeInfo>(BUILTIN);
  /** The allowed sub-kinds of the kinds that list them. */
  private readonly _subs = new Map<string, Set<string>>(
    BUILTIN.flatMap(([kind, info]) =>
      info.subs === undefined ? [] : [[kind, new Set(info.subs)]],
    ),
  );
  /** Every marked target, in the order it got its first role. */
  private readonly _marks = new Map<StereotypeTarget, Mark>();
  private _view: StereotypesLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): StereotypesLeyyo {
    this._view ??= {
      mark: (target, kind, options) => {
        this._mark(target, kind, options);
      },
      assertKnown: (kind) => {
        this._assertKnown(kind);
      },
    };
    return this._view;
  }

  /**
   * Adds a stereotype, e.g. `cache` of a cache package; declare it in `StereotypeMap` too.
   * @throws {DeveloperError} `leyyo.core.stereotype.invalid-kind` (not kebab-case),
   * `leyyo.core.stereotype.duplicate`, `leyyo.core.stereotype.unknown` for an unknown `overrides`.
   */
  define(kind: StereotypeKind, info: StereotypeInfo): void {
    this._assertKind(kind);
    if (this._kinds.has(kind)) {
      throw new DeveloperError(
        'leyyo.core.stereotype.duplicate',
        `Stereotype "${kind}" is already defined`,
        {
          kind,
          hint: 'A stereotype is defined once per process; two packages (or two loads of one) defining it clash.',
          fix: `Define it only when it is missing:\nif (!stereotypes.has('${kind}')) {\n  stereotypes.define('${kind}', { ... });\n}`,
        },
      );
    }
    for (const other of info.overrides ?? []) {
      this._assertKnown(other);
    }
    for (const sub of info.subs ?? []) {
      this._assertKind(sub);
    }
    this._kinds.set(kind, Object.freeze({ ...info }));
    if (info.subs !== undefined) {
      this._subs.set(kind, new Set(info.subs));
    }
  }

  /**
   * Adds a sub-kind to a kind that lists them, e.g. `defineSub('dto', 'entity')` of an entity
   * package.
   * @throws {DeveloperError} `leyyo.core.stereotype.unknown`, `leyyo.core.stereotype.invalid-kind`,
   * `leyyo.core.stereotype.open-subs` for a kind that allows any sub-kind,
   * `leyyo.core.stereotype.duplicate`.
   */
  defineSub(kind: StereotypeKind, sub: string): void {
    this._assertKnown(kind);
    this._assertKind(sub);
    const subs = this._subs.get(kind);
    if (subs === undefined) {
      throw new DeveloperError(
        'leyyo.core.stereotype.open-subs',
        `Stereotype "${kind}" allows any sub-kind; there is nothing to define`,
        {
          kind,
          sub,
          hint: 'Only a stereotype defined with a subs list checks its sub-kinds; the others take any.',
          fix: `Remove stereotypes.defineSub('${kind}', '${sub}'); mark with { sub: '${sub}' } directly.`,
        },
      );
    }
    if (subs.has(sub)) {
      throw new DeveloperError(
        'leyyo.core.stereotype.duplicate',
        `Sub-kind "${kind}:${sub}" is already defined`,
        {
          kind,
          sub,
          hint: 'A sub-kind is defined once per process; two packages (or two loads of one) defining it clash.',
          fix: `Define it only when it is missing:\nif (!(stereotypes.subsOf('${kind}') ?? []).includes('${sub}')) {\n  stereotypes.defineSub('${kind}', '${sub}');\n}`,
        },
      );
    }
    subs.add(sub);
  }

  /** The defined sub-kinds of `kind`; `undefined` when it allows any. */
  subsOf(kind: StereotypeKind): readonly string[] | undefined {
    this._assertKnown(kind);
    const subs = this._subs.get(kind);
    return subs === undefined ? undefined : [...subs];
  }

  /** Whether `kind` is defined. */
  has(kind: string): boolean {
    return this._kinds.has(kind);
  }

  /**
   * What `kind` is.
   * @throws {DeveloperError} `leyyo.core.stereotype.unknown`.
   */
  info(kind: StereotypeKind): StereotypeInfo {
    return this._infoOf(kind);
  }

  /** Every defined stereotype, built-in ones first. */
  kinds(): readonly StereotypeKind[] {
    return [...this._kinds.keys()] as StereotypeKind[];
  }

  /** The role of `target` itself; a subclass of a marked class has none until it gets its own. */
  of(target: StereotypeTarget): StereotypeEntry | undefined {
    const mark = this._marks.get(target);
    return mark === undefined ? undefined : entryOf(target, mark);
  }

  /** Whether `target` plays `kind`. */
  is(target: StereotypeTarget, kind: StereotypeKind): boolean {
    return this._marks.get(target)?.kind === kind;
  }

  /** Every target of `kind` (every marked target without one), in the order they were marked. */
  list(kind?: StereotypeKind): readonly StereotypeEntry[] {
    const entries: StereotypeEntry[] = [];
    for (const [target, mark] of this._marks) {
      if (kind === undefined || mark.kind === kind) {
        entries.push(entryOf(target, mark));
      }
    }
    return entries;
  }

  /**
   * How many targets each stereotype has, e.g. `{ service: 4, error: 12, 'provider:http-server': 1 }`;
   * a sub-kind is counted under `kind:sub`. Stereotypes without targets are left out.
   */
  report(): Readonly<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const mark of this._marks.values()) {
      const key = mark.sub === undefined ? mark.kind : `${mark.kind}:${mark.sub}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }

  /** The info of a defined kind. */
  private _infoOf(kind: string): StereotypeInfo {
    const info = this._kinds.get(kind);
    if (info === undefined) {
      throw new DeveloperError(
        'leyyo.core.stereotype.unknown',
        `Unknown stereotype "${kind}"; define it with stereotypes.define first`,
        {
          kind,
          hint: 'Only defined stereotypes exist at runtime; declaring one in StereotypeMap only tells the type system.',
          fix: `Import the package that defines '${kind}', or define it before it is used:\nstereotypes.define('${kind}', { description: '...' });`,
        },
      );
    }
    return info;
  }

  /** @internal */
  private _assertKind(name: string): void {
    if (!KEBAB_CASE.test(name)) {
      throw new DeveloperError(
        'leyyo.core.stereotype.invalid-kind',
        `A stereotype and its sub-kinds are kebab-case, not "${name}"`,
        {
          kind: name,
          hint: 'Stereotype names are kebab-case so they read the same in listings, reports and kind:sub keys.',
          fix: "Use lowercase words joined by dashes, e.g. 'repository' or 'http-server'.",
        },
      );
    }
  }

  /** @internal */
  private _assertKnown(kind: string): void {
    this._infoOf(kind);
  }

  /** @internal */
  private _mark(
    target: StereotypeTarget,
    kind: StereotypeKind,
    options: StereotypeMarkOptions = {},
  ): void {
    this._assertKnown(kind);
    const allowed = this._subs.get(kind);
    if (options.sub !== undefined && allowed !== undefined && !allowed.has(options.sub)) {
      throw new DeveloperError(
        'leyyo.core.stereotype.unknown-sub',
        `Unknown sub-kind "${options.sub}" of "${kind}"; define it with stereotypes.defineSub first`,
        {
          kind,
          sub: options.sub,
          hint: `'${kind}' lists its sub-kinds, so a mark may only use one of them.`,
          fix: `Use a defined sub-kind (${[...allowed].join(', ')}), or define it first: stereotypes.defineSub('${kind}', '${options.sub}').`,
        },
      );
    }
    const mark: Mark = { kind, sub: options.sub };
    const current = this._marks.get(target);
    if (current === undefined) {
      this._marks.set(target, mark);
      return;
    }
    if (current.kind === kind) {
      if (mark.sub === undefined || current.sub === mark.sub) {
        return;
      }
      if (current.sub === undefined) {
        this._marks.set(target, mark);
        return;
      }
      const name = entryOf(target, current).name;
      throw new DeveloperError(
        'leyyo.core.stereotype.conflict',
        `${name} is a ${kind}:${current.sub} and cannot be a ${kind}:${mark.sub} too`,
        {
          target: name,
          current: `${kind}:${current.sub}`,
          kind: `${kind}:${mark.sub}`,
          hint: 'A target plays one role with one sub-kind; two definers gave it different sub-kinds.',
          fix: `Give ${name} one sub-kind: remove the definer or decorator that marks it ${kind}:${mark.sub}, or the one that marks it ${kind}:${current.sub}.`,
        },
      );
    }
    if (this._overrides(kind, current.kind)) {
      this._marks.set(target, mark);
      return;
    }
    if (this._overrides(current.kind, kind)) {
      return;
    }
    const name = entryOf(target, current).name;
    throw new DeveloperError(
      'leyyo.core.stereotype.conflict',
      `${name} is a ${current.kind} and cannot be a ${kind} too`,
      {
        target: name,
        current: current.kind,
        kind,
        hint: 'A target plays one role; another replaces it only when its stereotype lists the first in overrides.',
        fix: `Remove the decorator or definer that makes ${name} a ${kind} (or a ${current.kind}), or, for a stereotype you define, let it win with overrides: [...] in stereotypes.define.`,
      },
    );
  }

  /** Whether `kind` wins over `other`. */
  private _overrides(kind: string, other: string): boolean {
    return (this._kinds.get(kind)?.overrides ?? []).includes(other as StereotypeKind);
  }
}

/** The entry of a marked target; the name is read now, never cached (FQNs may come later). */
function entryOf(target: StereotypeTarget, mark: Mark): StereotypeEntry {
  return { kind: mark.kind, sub: mark.sub, target, name: nameOf(target) };
}

function nameOf(target: StereotypeTarget): string {
  const fqn = peekFqn(target);
  if (fqn !== undefined) {
    return fqn;
  }
  const own = (target as { readonly fqn?: unknown }).fqn;
  if (typeof own === 'string' && isValidFqn(own)) {
    return own;
  }
  const name = (target as { readonly name?: unknown }).name;
  return typeof name === 'string' && name !== '' ? name : '?';
}

const STEREOTYPES_KEY = Symbol.for('leyyo.core.stereotypes');

/**
 * The stereotypes of the process; kept on globalThis, so a module reloaded in a test finds it
 * again.
 */
export const stereotypes: Stereotypes = ((globalThis as Record<symbol, Stereotypes | undefined>)[
  STEREOTYPES_KEY
] ??= new Stereotypes());

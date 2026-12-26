import { DeveloperError } from '../errors/base.error.ts';
import { isCreatingInstance } from '../di/container.ts';
import { packageGuard } from '../registry/package-guard.ts';
import { fileFramesOf } from '../errors/developer-where.ts';
// The namespace, not the name: a runtime whose `node:util` has no `getCallSites` still loads the
// core, and the guard reads the stack text there.
import * as nodeUtil from 'node:util';

/** A frame in a file, as `fileFramesOf` takes them: a path or a `file:` URL, never `node:`. */
const IN_FILE = /^(file:|\/|[A-Za-z]:\\)/;
/** The most frames `util.getCallSites` gives. */
const MAX_CALL_SITES = 200;

/** What an attach is about: its kind, its name and the package whose setup attaches it. */
export interface AttachCheck {
  /** For errors: `provider`, `broker`, `SQL connection`. */
  readonly kind: string;
  readonly name: string;
  /** The package of the pool (`@leyyo/broker`); its own frames are not the caller. */
  readonly owner: string;
  /**
   * The check runs where a setup is created: the first package in the stack is the driver's or the
   * provider's `create` and its frames in a row are skipped, with the frames of its chain
   * (`packageGuard.chainOf`: a driver built on another driver, `buildsOn` of its guard), so the
   * caller is the one that called it.
   */
  readonly skipCreator?: boolean;
}

/**
 * Packages that attach for the application (`prv.6.5`): the test kit builds a test application and
 * attaches its in-memory providers (the HTTP server) as the application would. Their frames are
 * skipped like the core's, so the caller found is the test itself.
 */
const FOR_APPLICATION: ReadonlySet<string> = new Set(['@leyyo/test']);
/**
 * Keeps attaching to the application (`prv.6.5`, `prv.6.6`): every pool (providers, brokers, SQL
 * connections, caches, document stores) calls `check` in its `attach()`.
 */
export interface AttachGuard {
  /**
   * Refuses an attach made while the container creates an instance, or from the code of another
   * package.
   * @throws {DeveloperError} `leyyo.core.pool.attach-in-construction`,
   * `leyyo.core.pool.attach-from-package`.
   */
  check(spec: AttachCheck): void;
  /**
   * Members only leyyo packages use.
   * @internal
   */
  readonly $leyyo: AttachGuardLeyyo;
}

/**
 * The members of `AttachGuard` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface AttachGuardLeyyo {
  /**
   * Runs `run` with the checks off: a data-source pool attaches the setups left without
   * `.attach()`, which were checked where they were created (`skipCreator`), also when a read of
   * another package or an injectable under construction asks the pool first.
   */
  leftovers<T>(run: () => T): T;
  /**
   * Runs `run`, the work of an attach the application applied (`BaseAttach.apply()`): the attaches
   * of a library's `process()` pass, as the application chose that library with `use`. Nothing
   * else changes: an attach while the container creates an instance is still refused, and so is one
   * a package makes outside `run`.
   */
  applying<T>(run: () => T): T;
}

class AttachGuardImpl implements AttachGuard {
  private _view: AttachGuardLeyyo | undefined;
  /** How many `leftovers` runs are open; the checks are off while one is. */
  private _leftoverDepth = 0;
  /** How many attaches of the application are being applied; packages may attach while one is. */
  private _applyDepth = 0;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): AttachGuardLeyyo {
    this._view ??= {
      leftovers: (run) => this._leftovers(run),
      applying: (run) => this._applying(run),
    };
    return this._view;
  }

  check(spec: AttachCheck): void {
    if (this._leftoverDepth > 0) {
      return;
    }
    if (isCreatingInstance()) {
      throw new DeveloperError(
        'leyyo.core.pool.attach-in-construction',
        `The ${spec.kind} "${spec.name}" is attached while the container creates an instance; ` +
          'only the application attaches, injectables and forks use what it attached, by name',
        {
          kind: spec.kind,
          name: spec.name,
          hint: 'Only the application attaches; an attach inside a constructor, factory or fork would run again with every instance.',
          fix: `Attach the ${spec.kind} "${spec.name}" once in the application's startup code, and let the injectable read it by name (the pool's get('${spec.name}') or its inject decorator).`,
        },
      );
    }
    if (this._applyDepth > 0) {
      return;
    }
    const caller = this._callerPackage(spec.owner, spec.skipCreator === true);
    if (caller !== undefined) {
      throw new DeveloperError(
        'leyyo.core.pool.attach-from-package',
        `The ${spec.kind} "${spec.name}" is attached by ${caller}; only the application attaches`,
        {
          kind: spec.kind,
          name: spec.name,
          package: caller,
          hint: 'Only the application attaches, so it alone decides which connections and providers exist and with which options.',
          fix: `Move the attach of the ${spec.kind} "${spec.name}" out of ${caller} into the application's startup code; the package uses it by name. A library made to attach creates and adds it in process() of its own BaseAttach, which the application uses.`,
        },
      );
    }
  }

  /** Runs `run` with the checks off (`$leyyo.leftovers`). */
  private _leftovers<T>(run: () => T): T {
    this._leftoverDepth += 1;
    try {
      return run();
    } finally {
      this._leftoverDepth -= 1;
    }
  }

  /** Runs `run` with the package check off (`$leyyo.applying`). */
  private _applying<T>(run: () => T): T {
    this._applyDepth += 1;
    try {
      return run();
    } finally {
      this._applyDepth -= 1;
    }
  }

  /**
   * The package of the first frame outside the core, the pool's package, the packages that attach
   * for the application and the creating chain; none for the app. The creating chain is a run of
   * packages, each in the chain of one before it (`packageGuard.chainOf`); it starts with the first
   * package found when `skipCreator` is set, or else with a package that builds on the pool's
   * package (a driver's setup overriding `attach()`, `buildsOn` of its guard).
   */
  private _callerPackage(owner: string, skipCreator: boolean): string | undefined {
    // The packages of the creating chain met so far, in the order of the stack.
    const creators: string[] = [];
    // The frames of the core (this guard included) and of the pool are skipped below.
    for (const file of this._callerFiles()) {
      const name = packageGuard.packageOf(file);
      if (name === undefined) {
        return undefined;
      }
      if (name === '@leyyo/core' || name === owner || FOR_APPLICATION.has(name)) {
        continue;
      }
      if (this._isCreator(name, creators, owner, skipCreator)) {
        if (!creators.includes(name)) {
          creators.push(name);
        }
        continue;
      }
      return name;
    }
    return undefined;
  }

  /**
   * The files of the frames that called, top first, as many as a stack would hold
   * (`Error.stackTraceLimit`). Structured call sites (`util.getCallSites`, Node.js 22.9) where the
   * runtime has them: the text of a stack is formatted frame by frame, and with source maps on
   * (`--enable-source-maps`, a loader that keeps them) every frame is mapped through the source map
   * of its file, 17 to 30 ms for one setup at start (server-533). The call sites are the compiled
   * files; a package is found by the folder of either.
   */
  private _callerFiles(): string[] {
    const limit = Error.stackTraceLimit;
    const getCallSites = (nodeUtil as Partial<Pick<typeof nodeUtil, 'getCallSites'>>).getCallSites;
    if (typeof getCallSites !== 'function' || !Number.isFinite(limit)) {
      const holder: { stack?: string } = {};
      Error.captureStackTrace(holder);
      return fileFramesOf(holder.stack).map((f) => f.file);
    }
    const files: string[] = [];
    if (limit < 1) {
      return files;
    }
    const sites = getCallSites(Math.min(Math.floor(limit), MAX_CALL_SITES), { sourceMap: false });
    for (const site of sites) {
      const file = site.scriptName;
      if (file !== '' && IN_FILE.test(file)) {
        files.push(file);
      }
    }
    return files;
  }

  /** Whether the frames of `name` belong to the creating chain met so far (`_callerPackage`). */
  private _isCreator(
    name: string,
    creators: readonly string[],
    owner: string,
    skipCreator: boolean,
  ): boolean {
    if (creators.length === 0) {
      return skipCreator || (name !== owner && packageGuard.chainOf(name).has(owner));
    }
    return creators.some((creator) => packageGuard.chainOf(creator).has(name));
  }
}

/** Keeps attaching to the application: `attachGuard.check({ kind, name, owner })`. */
export const attachGuard: AttachGuard = new AttachGuardImpl();

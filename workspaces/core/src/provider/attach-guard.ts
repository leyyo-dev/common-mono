import { DeveloperError } from '../errors/base.error.ts';
import { isCreatingInstance } from '../di/container.ts';
import { packageGuard } from '../registry/package-guard.ts';

/** What an attach is about: its kind, its name and the package whose setup attaches it. */
export interface AttachCheck {
  /** For errors: `provider`, `broker`, `SQL connection`. */
  readonly kind: string;
  readonly name: string;
  /** The package of the pool (`@leyyo/broker`); its own frames are not the caller. */
  readonly owner: string;
  /**
   * The check runs where a setup is created: the first package in the stack is the driver's or the
   * provider's `create` and its frames in a row are skipped, so the caller is the one that called it.
   */
  readonly skipCreator?: boolean;
}

/**
 * Packages that attach for the application (`prv.6.5`): the test kit builds a test application and
 * attaches its in-memory providers (the HTTP server) as the application would. Their frames are
 * skipped like the core's, so the caller found is the test itself.
 */
const FOR_APPLICATION: ReadonlySet<string> = new Set(['@leyyo/test']);

/** A frame of the stack: `at fn (path:1:2)` or `at path:1:2`. */
const FRAME = /^\s*at (?:.*? \()?(.+?):\d+:\d+\)?$/;

/**
 * Keeps attaching to the application (`prv.6.5`, `prv.6.6`): every pool (providers, brokers, SQL
 * connections, caches, document stores) calls `check` in its `attach()`.
 */
export class AttachGuard {
  /**
   * Refuses an attach made while the container creates an instance, or from the code of another
   * package.
   * @throws {DeveloperError} `leyyo.core.pool.attach-in-construction`,
   * `leyyo.core.pool.attach-from-package`.
   */
  check(spec: AttachCheck): void {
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
          fix: `Move the attach of the ${spec.kind} "${spec.name}" out of ${caller} into the application's startup code; the package uses it by name.`,
        },
      );
    }
  }

  /**
   * The package of the first frame outside the core, the pool's package and the packages that
   * attach for the application; none for the app.
   */
  private _callerPackage(owner: string, skipCreator: boolean): string | undefined {
    // The package of the `create` that made the setup; its frames in a row are skipped.
    let creator: string | undefined;
    const holder: { stack?: string } = {};
    // The frames of the core (this guard included) and of the pool are skipped below.
    Error.captureStackTrace(holder);
    for (const line of (holder.stack ?? '').split('\n').slice(1)) {
      const file = FRAME.exec(line)?.[1];
      if (file === undefined || file.startsWith('node:') || !/^(file:|\/|[A-Za-z]:\\)/.test(file)) {
        continue;
      }
      const name = packageGuard.packageOf(file);
      if (
        name === '@leyyo/core' ||
        name === owner ||
        (name !== undefined && FOR_APPLICATION.has(name))
      ) {
        continue;
      }
      if (skipCreator && name !== undefined && (creator === undefined || creator === name)) {
        creator = name;
        continue;
      }
      return name;
    }
    return undefined;
  }
}

/** Keeps attaching to the application: `attachGuard.check({ kind, name, owner })`. */
export const attachGuard = new AttachGuard();

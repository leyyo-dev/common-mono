import { developerWhere } from '../errors/developer-where.ts';

const SOURCE = Symbol.for('leyyo.core.di.source');

/**
 * Where the classes of the container were defined, for the messages of the DI errors
 * (`leyyo.core.di.no-provider` names the file of the class that needs the key, common-1720). A
 * class keeps no file of its own, so `@Injectable` and `@Inject` record the line of the
 * application's code that decorates them, on a developer machine only: reading the stack at every
 * decoration costs, so a server records nothing.
 */
export interface ClassSources {
  /**
   * Plugs in whether the process runs on a developer machine (`IS_LOCAL`); the DI records plug it
   * in when they load, so this module imports no config (an import cycle through the container).
   * Without it nothing is recorded.
   */
  useProbe(isLocal: () => boolean): void;
  /**
   * Records the line of the application's code that runs the decorator, in the class's metadata,
   * when the probe says a developer machine. A class decorator replaces what a member decorator
   * of the same class recorded, so the line is the class's when it has one.
   */
  record(metadata: DecoratorMetadataObject, isClass: boolean): void;
  /** The recorded line of `cls` (`src/orders/order.service.ts:12`); `undefined` when none. */
  fileOf(cls: object): string | undefined;
}

class ClassSourcesImpl implements ClassSources {
  private _isLocal: (() => boolean) | undefined;

  useProbe(isLocal: () => boolean): void {
    this._isLocal = isLocal;
  }

  // A property, not a method: it is the frame `captureStackTrace` cuts at, passed unbound.
  readonly record = (metadata: DecoratorMetadataObject, isClass: boolean): void => {
    if (this._isLocal?.() !== true || (!isClass && Object.hasOwn(metadata, SOURCE))) {
      return;
    }
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 30;
    const holder: { stack?: string } = {};
    try {
      Error.captureStackTrace(holder, this.record);
    } finally {
      Error.stackTraceLimit = limit;
    }
    const where = developerWhere.find(holder.stack);
    if (where !== undefined) {
      metadata[SOURCE] = where;
    }
  };

  fileOf(cls: object): string | undefined {
    const md = (cls as Record<symbol, Record<symbol, unknown> | null | undefined>)[Symbol.metadata];
    // Only the class's own record: a subclass without a decorator of its own is not its parent.
    const own =
      md !== null && md !== undefined && Object.hasOwn(md, SOURCE) ? md[SOURCE] : undefined;
    return typeof own === 'string' ? own : undefined;
  }
}

/** Where the classes of the container were defined (developer machines only). */
export const classSources: ClassSources = new ClassSourcesImpl();

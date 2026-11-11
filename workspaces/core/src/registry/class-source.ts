import { developerWhere } from '../errors/developer-where.ts';

/** Any class; the same shape as `AnyClass` of the registry, which imports this file. */
type SourceClass = abstract new (...args: never[]) => unknown;

/**
 * Where a class with a role (a service, a controller, a listener...) is written in the
 * application's code, from the stack of its first class decorator. Checks that point at a class
 * (`DeveloperWarning`s at startup) use it; a class of a package has none.
 */
export interface ClassSource {
  /**
   * Keeps the stack of the definition of `cls`, once; the registry calls it for every class
   * decorator that gives a role.
   * @internal
   */
  capture(cls: SourceClass): void;
  /**
   * The file of the class in the application's code and a line of its definition, relative to
   * the working folder (`src/orders/order.controller.ts:12`); `undefined` for a class of a package
   * or one no decorator saw.
   */
  whereOf(cls: SourceClass): string | undefined;
}

class ClassSourceImpl implements ClassSource {
  private readonly _stacks = new WeakMap<SourceClass, { stack?: string }>();

  capture(cls: SourceClass): void {
    if (this._stacks.has(cls)) {
      return;
    }
    // The stack is formatted only when it is read, so an unread one costs little.
    const holder: { stack?: string } = {};
    Error.captureStackTrace(holder);
    this._stacks.set(cls, holder);
  }

  whereOf(cls: SourceClass): string | undefined {
    const holder = this._stacks.get(cls);
    return holder === undefined ? undefined : developerWhere.find(holder.stack);
  }
}

/** Where the classes with a role are written in the application's code. */
export const classSource: ClassSource = new ClassSourceImpl();

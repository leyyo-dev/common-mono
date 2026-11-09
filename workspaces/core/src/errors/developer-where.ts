import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A frame of the stack: `at fn (path:1:2)` or `at path:1:2`. */
const FRAME = /^\s*at (?:.*? \()?(.+?):(\d+):(\d+)\)?$/;

/**
 * Finds where a developer error points in the application's code: the first frame of the stack
 * outside the packages of leyyo (`@leyyo/*`) and Node.js, as `src/orders/order.controller.ts:42`.
 */
export interface DeveloperWhere {
  /**
   * Tells which package a file belongs to; the package guard plugs it in when it loads, so the
   * errors need no import of it.
   */
  usePackages(packageOf: (file: string) => string | undefined): void;
  /** The first frame of `stack` in the application's code, relative to the working folder. */
  find(stack: string | undefined): string | undefined;
}

class DeveloperWhereImpl implements DeveloperWhere {
  private _packageOf: ((file: string) => string | undefined) | undefined;

  usePackages(packageOf: (file: string) => string | undefined): void {
    this._packageOf = packageOf;
  }

  find(stack: string | undefined): string | undefined {
    for (const line of (stack ?? '').split('\n').slice(1)) {
      const match = FRAME.exec(line);
      const file = match?.[1];
      if (file === undefined || file.startsWith('node:') || !/^(file:|\/|[A-Za-z]:\\)/.test(file)) {
        continue;
      }
      const name = this._packageOf?.(file);
      const path = file.startsWith('file:') ? fileURLToPath(file) : file;
      if (name?.startsWith('@leyyo/') === true || /[\\/]node_modules[\\/]/.test(path)) {
        continue;
      }
      return `${relative(process.cwd(), path)}:${match?.[2] ?? ''}`;
    }
    return undefined;
  }
}

/** Where a developer error points in the application's code. */
export const developerWhere: DeveloperWhere = new DeveloperWhereImpl();

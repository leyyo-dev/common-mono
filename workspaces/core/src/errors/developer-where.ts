import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A frame of the stack: `at fn (path:1:2)` or `at path:1:2`. */
const FRAME = /^\s*at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/;

/**
 * The helpers a compiler writes into the application's own file to run decorators: tsc's
 * (`__esDecorate`, `__runInitializers`, `__decorate`, ...) and esbuild's
 * (`__decorateElement`, ...).
 * Their frames are in the application's file, but at the helper's line on top of it (common-1718).
 */
const HELPER =
  /(?:^|[.\s])(?:__esDecorate|__runInitializers|__setFunctionName|__propKey|__decorate|__param|__metadata|__decorateElement|__decoratorStart|__decoratorMetadata|__decorateClass|__decorateParam)$/;

/** The frame of a class body that tsc runs decorators in: `OrderDto.<static_initializer>`. */
const STATIC_BLOCK = /^(?:.*\s)?([A-Za-z_$][\w$]*)\.<static_initializer>$/;

/** A frame of a stack in a file: its path (or `file:` URL), line and function, when it has one. */
export interface FileFrame {
  readonly file: string;
  readonly line: string;
  /** The function of the frame as the stack names it (`OrderDto.<static_initializer>`). */
  readonly fn?: string;
}

/**
 * The frames of `stack` that are in files, top first; the first line (the message), frames of
 * Node.js (`node:`) and frames without a path (`<anonymous>`, `native`) are left out.
 */
export function fileFramesOf(stack: string | undefined): FileFrame[] {
  const frames: FileFrame[] = [];
  for (const text of (stack ?? '').split('\n').slice(1)) {
    const match = FRAME.exec(text);
    const file = match?.[2];
    if (file === undefined || file.startsWith('node:') || !/^(file:|\/|[A-Za-z]:\\)/.test(file)) {
      continue;
    }
    const fn = match?.[1];
    frames.push({ file, line: match?.[3] ?? '', ...(fn === undefined ? {} : { fn }) });
  }
  return frames;
}

/**
 * Finds where a developer error points in the application's code: the first frame of the stack
 * outside the packages of leyyo (`@leyyo/*`) and Node.js, as `src/orders/order.controller.ts:42`.
 * The decorator helpers a compiler writes into the application's file are skipped, so a mistake in
 * a decorator points at the class, not at the top of the file (common-1718). With source maps on
 * (`--enable-source-maps`, `process.sourceMapsEnabled`) Node maps the frames to the sources itself,
 * so `where` is the line of the `.ts` file; without them it is the line of the compiled file.
 */
export interface DeveloperWhere {
  /**
   * Tells which package a file belongs to; the package guard plugs it in when it loads, so the
   * errors need no import of it.
   */
  usePackages(packageOf: (file: string) => string | undefined): void;
  /** The first frame of `stack` in the application's code, relative to the working folder. */
  find(stack: string | undefined): string | undefined;
  /**
   * The class whose body runs the decorator of `stack`, when the stack names it: tsc runs member
   * decorators in a static block of the class (`OrderDto.<static_initializer>`); esbuild runs them
   * after the class, in a frame without a name, so there it is `undefined` (common-1748).
   */
  classOf(stack: string | undefined): string | undefined;
  /**
   * `OrderDto.name` for a member decorator that fails while its class is defined: the context of a
   * member decorator has no class, so the class comes from the caller's stack (`classOf`); without
   * it the member alone. Reads a stack, so only on the way to an error.
   */
  placeOf(member: string): string;
}

class DeveloperWhereImpl implements DeveloperWhere {
  private _packageOf: ((file: string) => string | undefined) | undefined;

  usePackages(packageOf: (file: string) => string | undefined): void {
    this._packageOf = packageOf;
  }

  find(stack: string | undefined): string | undefined {
    for (const { file, line, fn } of fileFramesOf(stack)) {
      if (fn !== undefined && HELPER.test(fn)) {
        continue;
      }
      const name = this._packageOf?.(file);
      const path = file.startsWith('file:') ? fileURLToPath(file) : file;
      if (name?.startsWith('@leyyo/') === true || /[\\/]node_modules[\\/]/.test(path)) {
        continue;
      }
      return `${relative(process.cwd(), path)}:${line}`;
    }
    return undefined;
  }

  classOf(stack: string | undefined): string | undefined {
    for (const { fn } of fileFramesOf(stack)) {
      const name = fn === undefined ? undefined : STATIC_BLOCK.exec(fn)?.[1];
      if (name !== undefined) {
        return name;
      }
    }
    return undefined;
  }

  placeOf(member: string): string {
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 50;
    const holder: { stack?: string } = {};
    try {
      Error.captureStackTrace(holder);
    } finally {
      Error.stackTraceLimit = limit;
    }
    const cls = this.classOf(holder.stack);
    return cls === undefined ? member : `${cls}.${member}`;
  }
}

/** Where a developer error points in the application's code. */
export const developerWhere: DeveloperWhere = new DeveloperWhereImpl();

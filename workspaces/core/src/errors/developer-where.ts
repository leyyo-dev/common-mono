import { readFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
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

/**
 * The same frame without the class (Node.js 24 writes `<static_initializer>` alone for the
 * `return class X { static { ... } }` of tsc): the class is read from the file before it.
 */
const BARE_STATIC_BLOCK = '<static_initializer>';

/** The last class declared before a static block: `class InvoicePrinter {` of tsc's output. */
const CLASS_BEFORE = /class\s+([A-Za-z_$][\w$]*)(?:\s+extends\s[^{]*)?\s*\{\s*$/;

/** A frame of a stack in a file: its path (or `file:` URL), line and function, when it has one. */
export interface FileFrame {
  readonly file: string;
  readonly line: string;
  /** The column of the frame, 1-based as the stack writes it. */
  readonly column?: string;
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
    const column = match?.[4];
    frames.push({
      file,
      line: match?.[3] ?? '',
      ...(column === undefined ? {} : { column }),
      ...(fn === undefined ? {} : { fn }),
    });
  }
  return frames;
}

/**
 * Finds where a developer error points in the application's code: the first frame of the stack
 * outside the packages of leyyo (`@leyyo/*`) and Node.js, as `src/orders/order.controller.ts:42`.
 * The decorator helpers a compiler writes into the application's file are skipped, so a mistake in
 * a decorator points at the class, not at the top of the file (common-1718). With source maps on
 * (`--enable-source-maps`, `process.sourceMapsEnabled`) Node maps the frames to the sources itself,
 * so `where` is the line of the `.ts` file; without them a compiled `.js` file with its map next
 * to it (`order.controller.js.map`, `sourceMap` of tsc, esbuild's `--sourcemap`) is mapped by
 * `where` itself (common-1871), else it is the line of the compiled file.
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
  /** The maps of the compiled files read so far; `null` for a file without one. */
  private readonly _maps = new Map<string, SourceMap | null>();

  usePackages(packageOf: (file: string) => string | undefined): void {
    this._packageOf = packageOf;
  }

  find(stack: string | undefined): string | undefined {
    for (const { file, line, column, fn } of fileFramesOf(stack)) {
      if (fn !== undefined && HELPER.test(fn)) {
        continue;
      }
      const name = this._packageOf?.(file);
      const path = file.startsWith('file:') ? fileURLToPath(file) : file;
      if (name?.startsWith('@leyyo/') === true || /[\\/]node_modules[\\/]/.test(path)) {
        continue;
      }
      const mapped = this._mapped(path, Number(line), Number(column ?? '1'));
      return mapped === undefined
        ? `${relative(process.cwd(), path)}:${line}`
        : `${relative(process.cwd(), mapped.file)}:${String(mapped.line)}`;
    }
    return undefined;
  }

  /**
   * The source line of a line of a compiled `.js` file, from the map next to it; `undefined`
   * without one, or when the map names no source there. Only on the way to an error or a warning.
   */
  private _mapped(
    path: string,
    line: number,
    column: number,
  ): { readonly file: string; readonly line: number } | undefined {
    if (!/\.[cm]?js$/.test(path) || !Number.isInteger(line)) {
      return undefined;
    }
    let map = this._maps.get(path);
    if (map === undefined) {
      try {
        map = new SourceMap(JSON.parse(readFileSync(`${path}.map`, 'utf8')) as never);
      } catch {
        map = null;
      }
      this._maps.set(path, map);
    }
    if (map === null) {
      return undefined;
    }
    const entry = map.findEntry(line - 1, Math.max(0, column - 1)) as {
      originalSource?: string;
      originalLine?: number;
    };
    if (entry.originalSource === undefined || entry.originalLine === undefined) {
      return undefined;
    }
    const source = entry.originalSource.startsWith('file:')
      ? fileURLToPath(entry.originalSource)
      : resolve(dirname(path), entry.originalSource);
    return { file: source, line: entry.originalLine + 1 };
  }

  classOf(stack: string | undefined): string | undefined {
    for (const { fn, file, line, column } of fileFramesOf(stack)) {
      const name =
        fn === BARE_STATIC_BLOCK
          ? this._classBefore(file, Number(line), Number(column ?? '1'))
          : fn === undefined
            ? undefined
            : STATIC_BLOCK.exec(fn)?.[1];
      if (name !== undefined) {
        return name;
      }
    }
    return undefined;
  }

  /**
   * The class whose static block holds the place `line:column` of `file`: the text before the
   * block's `static {` ends with `class X {` in tsc's output. Read only on the way to an error.
   */
  private _classBefore(file: string, line: number, column: number): string | undefined {
    try {
      const path = file.startsWith('file:') ? fileURLToPath(file) : file;
      const lines = readFileSync(path, 'utf8').split('\n');
      const before = [...lines.slice(0, line - 1), (lines[line - 1] ?? '').slice(0, column - 1)];
      const text = before.join('\n');
      const blocks = [...text.matchAll(/\bstatic\s*\{/g)];
      const block = blocks.at(-1)?.index;
      return block === undefined ? undefined : CLASS_BEFORE.exec(text.slice(0, block))?.[1];
    } catch {
      return undefined;
    }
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

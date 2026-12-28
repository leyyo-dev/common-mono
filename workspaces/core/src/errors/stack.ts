import { MAX_CAUSE_DEPTH, MAX_CAUSE_SCAN, MAX_SUPPRESSED } from './constants.ts';
import { ERROR_STATE, errorStateOf, type ErrorState, type StackHolder } from './error-state.ts';
import { kindTool } from './kind.ts';

/** The function or class whose frame and the frames above it are left out of a captured stack. */
export type StackBoundary =
  ((...args: never[]) => unknown) | (abstract new (...args: never[]) => unknown);

const CAUSED_BY = '\nCaused by: ';
const SUPPRESSED = 'Suppressed: ';
/** A frame of a section itself; frames of indented "Suppressed" sections have a deeper indent. */
const TOP_FRAME = /^ {4}at /;
const INDENT = '    ';
const FIRST_FRAME = /\n\s+at /;
const NODE_FRAME = /^\s+at (?:.*\()?node:/;
const OMITTED = /\n {4}\.\.\. (\d+) causes? omitted$/;
/**
 * The `node:` frames a cause keeps when it has no other frame (an error of `node:net` raised in
 * a callback of Node itself): where it failed, instead of a section without frames (common-1747).
 */
const MAX_NODE_FRAMES_KEPT = 3;
/** What was captured for an error without frames (`BaseError.hasFrames`), shared by all of them. */
const NO_FRAMES: StackHolder = Object.freeze({ name: '', message: '', stack: '' });
/** Builds the lazy stacks of errors, with their "Caused by" and "Suppressed" sections. */
export interface StackTool {
  /**
   * Defines `stack` as a lazy getter: the chain is joined, filtered, trimmed and cached the first
   * time the stack is read. The header is built from `name` and `message` at that moment, so
   * changes made after construction show up. A second call keeps the captured frames and only
   * gives the error its cause. Without a `boundary` no frames are captured: the stack is the header
   * and what the error wraps.
   */
  defineLazy(target: Error, boundary: StackBoundary | undefined, cause?: Error): void;
}

/**
 * The `stack` descriptor of every error with a lazy stack. One getter and one setter serve every
 * error, so an error makes no closures (the bundle would name two on every error, server-532).
 */
const LAZY_STACK: PropertyDescriptor = Object.freeze({
  get(this: Error): string | undefined {
    const lazy = errorStateOf(this);
    if (lazy === undefined) {
      return undefined;
    }
    lazy.stack ??= stackImpl.build(this, lazy.holder, lazy.cause);
    return lazy.stack;
  },
  set(this: Error, value: string): void {
    const lazy = errorStateOf(this);
    if (lazy === undefined) {
      // Another object that inherits the accessor gets a stack of its own.
      Object.defineProperty(this, 'stack', { value, writable: true, configurable: true });
      return;
    }
    lazy.stack = value;
  },
  enumerable: false,
  configurable: true,
});

class StackToolImpl implements StackTool {
  defineLazy(target: Error, boundary: StackBoundary | undefined, cause?: Error): void {
    const state = errorStateOf(target);
    if (state !== undefined) {
      // Captured when the error was created, below the same boundary: never a second time.
      state.cause = cause;
      state.stack = undefined;
      return;
    }
    let holder = NO_FRAMES;
    if (boundary !== undefined) {
      // captureStackTrace builds the header line from this object's name and message.
      holder = { name: target.name, message: target.message };
      Error.captureStackTrace(holder, boundary);
    }
    Object.defineProperty(target, ERROR_STATE, {
      value: {
        holder,
        cause,
        stack: undefined,
        masked: undefined,
        messageOf: undefined,
        isRevived: false,
        call: undefined,
        trace: undefined,
      } satisfies ErrorState,
      enumerable: false,
    });
    Object.defineProperty(target, 'stack', LAZY_STACK);
  }

  /**
   * Joins, filters and trims the stack of `target`; called once, the first time it is read.
   * @internal
   */
  build(target: Error, holder: StackHolder, cause?: Error): string {
    let ownStack = this._replaceHeader(
      this._filterNodeFrames(holder.stack) ?? '',
      this._formatHeader(target.name, target.message),
    );
    if (kindTool.isMultiple(target) && target.items.length > 0) {
      // The first few items only: the stacks of the others are never built.
      const itemStacks = target.items
        .slice(0, MAX_SUPPRESSED)
        .map((item) => item.stack ?? this._formatHeader(item.name, item.message));
      ownStack = this._appendSuppressed(ownStack, itemStacks);
      const omittedCount = target.items.length - itemStacks.length;
      if (omittedCount > 0) {
        ownStack += `\n${INDENT}... ${String(omittedCount)} more suppressed`;
      }
    }
    const causeStack = cause === undefined ? undefined : this._buildCauseStack(cause);
    return this._limitSections(this._chain(ownStack, causeStack));
  }

  /** The error's stack, with its native `cause` chain appended as "Caused by" sections. */
  private _buildCauseStack(error: Error, seenErrors = new Set<Error>()): string {
    // A BaseError's stack already contains its chain.
    if (kindTool.isBase(error)) {
      return error.stack ?? this._formatHeader(error.name, error.message);
    }
    seenErrors.add(error);
    // V8 writes "Error" for classes that never set `name`; use the class name like toJSON does.
    const header = this._formatHeader(kindTool.getName(error), error.message);
    const stack = this._causeFrames(error.stack);
    const ownStack =
      stack === undefined ? header : this._renameHeader(stack, error.name, kindTool.getName(error));
    const nextCause = error.cause;
    if (
      !(nextCause instanceof Error) ||
      seenErrors.has(nextCause) ||
      seenErrors.size >= MAX_CAUSE_SCAN
    ) {
      return ownStack;
    }
    return this._chain(ownStack, this._buildCauseStack(nextCause, seenErrors));
  }

  /** Builds a stack header the same way V8 does. */
  private _formatHeader(name: string, message: string): string {
    if (name === '') {
      return message;
    }
    if (message === '') {
      return name;
    }
    return `${name}: ${message}`;
  }

  /**
   * Replaces everything before the first frame with a new header. The old header is not matched,
   * because its format depends on `Error.prepareStackTrace` (source maps, test runners).
   */
  private _replaceHeader(stack: string, header: string): string {
    const framesStart = stack.search(FIRST_FRAME);
    return framesStart === -1 ? header : header + stack.slice(framesStart);
  }

  /** Replaces the error name at the start of a stack; returns a stack that starts otherwise unchanged. */
  private _renameHeader(stack: string, oldName: string, newName: string): string {
    if (oldName === newName || !stack.startsWith(oldName)) {
      return stack;
    }
    const nextChar = stack.charAt(oldName.length);
    if (nextChar !== '' && nextChar !== ':' && nextChar !== '\n') {
      return stack;
    }
    return newName + stack.slice(oldName.length);
  }

  /**
   * The stack of a cause without the frames of Node's own modules, unless they are all it has:
   * then its first `node:` frames stay, so the place it failed shows (common-1747).
   */
  private _causeFrames(stack?: string): string | undefined {
    const filtered = this._filterNodeFrames(stack);
    if (stack === undefined || filtered === undefined || FIRST_FRAME.test(filtered)) {
      return filtered;
    }
    const lines = stack.split('\n');
    const firstFrame = lines.findIndex((line) => NODE_FRAME.test(line));
    if (firstFrame === -1) {
      return filtered;
    }
    const kept = lines
      .slice(firstFrame)
      .filter((line) => NODE_FRAME.test(line))
      .slice(0, MAX_NODE_FRAMES_KEPT);
    return [...lines.slice(0, firstFrame), ...kept].join('\n');
  }

  /** Removes frames coming from Node's own modules (prefixed with `node:`). */
  private _filterNodeFrames(stack?: string): string | undefined {
    return stack
      ?.split('\n')
      .filter((line) => !NODE_FRAME.test(line))
      .join('\n');
  }

  /**
   * Drops the last frames of a section that also appear in the outer stack and replaces them with
   * a Java-style `... N more` line. Indented "Suppressed" sections are kept as they are.
   */
  private _trimCommonFrames(stack: string, outerStack?: string): string {
    if (outerStack === undefined || outerStack === '') {
      return stack;
    }
    const outerFrames = new Set(
      outerStack
        .split('\n')
        .filter((line) => TOP_FRAME.test(line))
        .map((line) => line.trim()),
    );
    const lines = stack.split('\n');
    const suppressedStart = lines.findIndex((line) => line.startsWith(INDENT + SUPPRESSED));
    const ownEnd = suppressedStart === -1 ? lines.length : suppressedStart;
    let end = ownEnd;
    for (let line = lines[end - 1]; end > 0 && line !== undefined; line = lines[end - 1]) {
      if (!TOP_FRAME.test(line) || !outerFrames.has(line.trim())) {
        break;
      }
      end--;
    }
    const removedCount = ownEnd - end;
    if (removedCount === 0) {
      return stack;
    }
    return [
      ...lines.slice(0, end),
      `    ... ${String(removedCount)} more`,
      ...lines.slice(ownEnd),
    ].join('\n');
  }

  /** Appends the cause's stack as a "Caused by" section; only its first section is trimmed. */
  private _chain(ownStack: string, causeStack?: string): string {
    if (causeStack === undefined || causeStack === '') {
      return ownStack;
    }
    const [head, rest] = this._splitFirstSection(causeStack);
    return `${ownStack}${CAUSED_BY}${this._trimCommonFrames(head, ownStack)}${rest}`;
  }

  /** Appends stacks as indented, Java-style "Suppressed" sections. */
  private _appendSuppressed(ownStack: string, suppressedStacks: readonly string[]): string {
    const sections = suppressedStacks.map((suppressedStack) => {
      const [head, rest] = this._splitFirstSection(suppressedStack);
      return this._indentLines(`${SUPPRESSED}${this._trimCommonFrames(head, ownStack)}${rest}`);
    });
    return [ownStack, ...sections].join('\n');
  }

  /** Splits a stack into its first section and the "Caused by" sections below it. */
  private _splitFirstSection(stack: string): [head: string, rest: string] {
    const index = stack.indexOf(CAUSED_BY);
    return index === -1 ? [stack, ''] : [stack.slice(0, index), stack.slice(index)];
  }

  private _indentLines(text: string): string {
    return text
      .split('\n')
      .map((line) => INDENT + line)
      .join('\n');
  }

  /** Keeps the first "Caused by" sections and the root cause; the ones in between are counted. */
  private _limitSections(stack: string): string {
    const parts = stack.split(CAUSED_BY);
    if (parts.length <= MAX_CAUSE_DEPTH + 1) {
      return stack;
    }
    let omittedCount = 0;
    for (const part of parts.slice(MAX_CAUSE_DEPTH, -1)) {
      omittedCount += 1;
      // Also count the marker left by an earlier limiting pass.
      const match = OMITTED.exec(part);
      if (match?.[1] !== undefined) {
        omittedCount += Number(match[1]);
      }
    }
    return (
      parts.slice(0, MAX_CAUSE_DEPTH).join(CAUSED_BY) +
      `\n    ... ${String(omittedCount)} ${omittedCount === 1 ? 'cause' : 'causes'} omitted` +
      CAUSED_BY +
      String(parts[parts.length - 1])
    );
  }
}

/** The instance itself, for the shared accessor of the lazy stacks. */
const stackImpl = new StackToolImpl();

/** Shared instance of the stack tool. */
export const stackTool: StackTool = stackImpl;

import { MAX_CAUSE_DEPTH, MAX_CAUSE_SCAN } from './constants.ts';
import { kindTool } from './kind.ts';

/** The function or class whose frame and the frames above it are left out of a captured stack. */
export type StackBoundary =
  ((...args: never[]) => unknown) | (abstract new (...args: never[]) => unknown);

interface StackHolder {
  name: string;
  message: string;
  stack?: string;
}

const CAUSED_BY = '\nCaused by: ';
const SUPPRESSED = 'Suppressed: ';
/** A frame of a section itself; frames of indented "Suppressed" sections have a deeper indent. */
const TOP_FRAME = /^ {4}at /;
const INDENT = '    ';
const FIRST_FRAME = /\n\s+at /;
const NODE_FRAME = /^\s+at (?:.*\()?node:/;
const OMITTED = /\n {4}\.\.\. (\d+) causes? omitted$/;

/** Builds the lazy stacks of errors, with their "Caused by" and "Suppressed" sections. */
class StackTool {
  /**
   * Defines `stack` as a lazy getter: the chain is joined, filtered, trimmed and cached the first
   * time the stack is read. The header is built from `name` and `message` at that moment, so
   * changes made after construction show up.
   */
  defineLazy(target: Error, boundary: StackBoundary, cause?: Error): void {
    // captureStackTrace builds the header line from this object's name and message.
    const holder: StackHolder = { name: target.name, message: target.message };
    Error.captureStackTrace(holder, boundary);
    let cached: string | undefined;
    Object.defineProperty(target, 'stack', {
      get: () => (cached ??= this.#build(target, holder, cause)),
      set: (value: string) => {
        cached = value;
      },
      enumerable: false,
      configurable: true,
    });
  }

  /** Joins, filters and trims the stack of `target`; called once, the first time it is read. */
  #build(target: Error, holder: StackHolder, cause?: Error): string {
    let ownStack = this.#replaceHeader(
      this.#filterNodeFrames(holder.stack) ?? '',
      this.#formatHeader(target.name, target.message),
    );
    if (kindTool.isMultiple(target) && target.items.length > 0) {
      const itemStacks = target.items.map(
        (item) => item.stack ?? this.#formatHeader(item.name, item.message),
      );
      ownStack = this.#appendSuppressed(ownStack, itemStacks);
    }
    const causeStack = cause === undefined ? undefined : this.#buildCauseStack(cause);
    return this.#limitSections(this.#chain(ownStack, causeStack));
  }

  /** The error's stack, with its native `cause` chain appended as "Caused by" sections. */
  #buildCauseStack(error: Error, seenErrors = new Set<Error>()): string {
    // A BaseError's stack already contains its chain.
    if (kindTool.isBase(error)) {
      return error.stack ?? this.#formatHeader(error.name, error.message);
    }
    seenErrors.add(error);
    // V8 writes "Error" for classes that never set `name`; use the class name like toJSON does.
    const header = this.#formatHeader(kindTool.getName(error), error.message);
    const stack = this.#filterNodeFrames(error.stack);
    const ownStack =
      stack === undefined ? header : this.#renameHeader(stack, error.name, kindTool.getName(error));
    const nextCause = error.cause;
    if (
      !(nextCause instanceof Error) ||
      seenErrors.has(nextCause) ||
      seenErrors.size >= MAX_CAUSE_SCAN
    ) {
      return ownStack;
    }
    return this.#chain(ownStack, this.#buildCauseStack(nextCause, seenErrors));
  }

  /** Builds a stack header the same way V8 does. */
  #formatHeader(name: string, message: string): string {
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
  #replaceHeader(stack: string, header: string): string {
    const framesStart = stack.search(FIRST_FRAME);
    return framesStart === -1 ? header : header + stack.slice(framesStart);
  }

  /** Replaces the error name at the start of a stack; returns a stack that starts otherwise unchanged. */
  #renameHeader(stack: string, oldName: string, newName: string): string {
    if (oldName === newName || !stack.startsWith(oldName)) {
      return stack;
    }
    const nextChar = stack.charAt(oldName.length);
    if (nextChar !== '' && nextChar !== ':' && nextChar !== '\n') {
      return stack;
    }
    return newName + stack.slice(oldName.length);
  }

  /** Removes frames coming from Node's own modules (prefixed with `node:`). */
  #filterNodeFrames(stack?: string): string | undefined {
    return stack
      ?.split('\n')
      .filter((line) => !NODE_FRAME.test(line))
      .join('\n');
  }

  /**
   * Drops the last frames of a section that also appear in the outer stack and replaces them with
   * a Java-style `... N more` line. Indented "Suppressed" sections are kept as they are.
   */
  #trimCommonFrames(stack: string, outerStack?: string): string {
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
  #chain(ownStack: string, causeStack?: string): string {
    if (causeStack === undefined || causeStack === '') {
      return ownStack;
    }
    const [head, rest] = this.#splitFirstSection(causeStack);
    return `${ownStack}${CAUSED_BY}${this.#trimCommonFrames(head, ownStack)}${rest}`;
  }

  /** Appends stacks as indented, Java-style "Suppressed" sections. */
  #appendSuppressed(ownStack: string, suppressedStacks: readonly string[]): string {
    const sections = suppressedStacks.map((suppressedStack) => {
      const [head, rest] = this.#splitFirstSection(suppressedStack);
      return this.#indentLines(`${SUPPRESSED}${this.#trimCommonFrames(head, ownStack)}${rest}`);
    });
    return [ownStack, ...sections].join('\n');
  }

  /** Splits a stack into its first section and the "Caused by" sections below it. */
  #splitFirstSection(stack: string): [head: string, rest: string] {
    const index = stack.indexOf(CAUSED_BY);
    return index === -1 ? [stack, ''] : [stack.slice(0, index), stack.slice(index)];
  }

  #indentLines(text: string): string {
    return text
      .split('\n')
      .map((line) => INDENT + line)
      .join('\n');
  }

  /** Keeps the first "Caused by" sections and the root cause; the ones in between are counted. */
  #limitSections(stack: string): string {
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

/** Shared instance of the stack tool. */
export const stackTool = new StackTool();

import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';

/** A mistake a developer fixes: a developer error or a developer warning. */
type DeveloperProblem = DeveloperError | DeveloperWarning;

/** How deep the native `cause` chain of a logged value is searched. */
const MAX_CAUSE_DEPTH = 8;

/**
 * Where the developer errors and warnings of the process meet (common-1719): every log line that
 * carries one (also as a cause of the logged error) and every warning of `developerWarnings` is
 * handed over here, and the developer's to-dos (`.TODO.md`) take them from here. This module
 * imports neither the log nor the to-dos, so the logger hands over without an import cycle.
 */
export interface DeveloperSink {
  /**
   * Sets the one listener that takes the problems (the developer's to-dos of `@leyyo/core`); a
   * later call replaces it.
   */
  onProblem(listener: (problem: DeveloperProblem) => void): void;
  /**
   * Hands over the developer error or warning that `value` is, or the nearest one among its
   * causes; nothing for other values or without a listener. Never throws: a listener that throws
   * is ignored, so a log line never fails because of it.
   */
  offer(value: unknown): void;
  /** The developer error or warning `value` is, or the nearest one among its causes. */
  find(value: unknown): DeveloperProblem | undefined;
}

class DeveloperSinkImpl implements DeveloperSink {
  private _listener: ((problem: DeveloperProblem) => void) | undefined;

  onProblem(listener: (problem: DeveloperProblem) => void): void {
    this._listener = listener;
  }

  offer(value: unknown): void {
    const listener = this._listener;
    if (listener === undefined) {
      return;
    }
    try {
      const problem = this.find(value);
      if (problem !== undefined) {
        listener(problem);
      }
    } catch {
      // A log line never fails because of its to-do.
    }
  }

  find(value: unknown): DeveloperProblem | undefined {
    let current = value;
    for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
      if (current instanceof DeveloperError || current instanceof DeveloperWarning) {
        return current;
      }
      if (current instanceof BaseError) {
        // A BaseError holds its whole chain, nearest first.
        return current.$causes.find((c): c is DeveloperError => c instanceof DeveloperError);
      }
      if (!(current instanceof Error)) {
        return undefined;
      }
      current = current.cause;
    }
    return undefined;
  }
}

/** The one place the developer errors and warnings of the process are handed over to. */
export const developerSink: DeveloperSink = new DeveloperSinkImpl();

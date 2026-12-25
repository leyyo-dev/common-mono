/** A set of characters as sorted, disjoint, inclusive ranges. */
export type Ranges = readonly (readonly [number, number])[];

/** A part of a regular expression, as `pattern-safety.ts` reads it. */
export type PatternNode =
  | {
      readonly kind: 'set';
      readonly ranges: Ranges;
      /** It may hold more characters than the expression takes (a property, cases beyond ASCII). */
      readonly isLoose?: true;
      /** The texts that may not start at this character: `(?!-->)` right before it, set by set. */
      readonly barred?: readonly (readonly Ranges[])[];
    }
  | { readonly kind: 'seq'; readonly items: readonly PatternNode[] }
  | { readonly kind: 'alt'; readonly options: readonly PatternNode[] }
  | {
      readonly kind: 'rep';
      readonly body: PatternNode;
      readonly min: number;
      readonly max: number;
    }
  /** `$` or `^` without the `m` flag: in a repeat no further turn can pass it. */
  | { readonly kind: 'edge'; readonly at: 'start' | 'end' }
  /** Another zero-width part: `\b`, a lookaround (its body is checked on its own). */
  | {
      readonly kind: 'empty';
      readonly inner?: PatternNode;
      /** A lookahead, positive or negative. */
      readonly look?: 'ahead' | 'not-ahead';
    };

/** What is left of the work one expression may cost, all of its repeats together. */
export interface SearchBudget {
  steps: number;
}

/**
 * How a repeated part reads texts: `clear` when every text splits into its iterations in one way,
 * `ambiguous` when some text splits in two, `unknown` when the budget ended before the answer.
 */
type LoopKind = 'clear' | 'ambiguous' | 'unknown';

/** The answer for a repeated part. */
interface LoopAnswer {
  readonly kind: LoopKind;
  /**
   * A text of the repeat: for `ambiguous` one that is read in two ways each time `turn` comes again,
   * for a part that can match nothing any one. As code points.
   */
  readonly text?: LoopText;
}

/** A text of a repeat: `lead` once, then `turn` again and again. */
export interface LoopText {
  readonly lead: readonly number[];
  readonly turn: readonly number[];
}

const UNKNOWN: LoopAnswer = { kind: 'unknown' };

/**
 * Finds a repeat that reads some text in two ways. Its part becomes an automaton with a state for
 * each of its characters (Glushkov), and its end leads back to its start. Two ways to read one text
 * are two different walks between two states over the same characters. Every state of a repeat
 * reaches every other, so that text can come again and again, and each time doubles the ways that a
 * backtracking engine tries one by one.
 */
export interface PatternAmbiguity {
  /** How the repeat of `body` reads texts, within what is left of `budget`. */
  ofLoop(body: PatternNode, budget: SearchBudget): LoopAnswer;
}

/** Whether two sets have a character in common. */
export function overlaps(one: Ranges, two: Ranges): boolean {
  return one.some(([low, high]) => two.some(([from, to]) => low <= to && from <= high));
}

/** The characters two sets have in common. */
function shared(one: Ranges, two: Ranges): Ranges {
  return one.flatMap(([low, high]) =>
    two
      .filter(([from, to]) => low <= to && from <= high)
      .map(([from, to]): readonly [number, number] => [Math.max(low, from), Math.min(high, to)]),
  );
}

/** Whether every character of one set is in another; the ranges of both are sorted and apart. */
function isInside(one: Ranges, two: Ranges): boolean {
  return one.every(([low, high]) => two.some(([from, to]) => from <= low && high <= to));
}

/** Two positions reached over the same text, and the step before, or where the walks parted. */
interface Step {
  readonly a: number;
  readonly b: number;
  readonly before: Step | number;
}

/** The positions a part of the expression starts and ends with. */
interface Part {
  readonly isNullable: boolean;
  readonly first: readonly number[];
  readonly last: readonly number[];
}

/** A part that no walk passes. */
const CLOSED: Part = { isNullable: false, first: [], last: [] };
const EMPTY: Part = { isNullable: true, first: [], last: [] };

/** The most copies of a counted repeat (`{64}`); fewer when the part is too large with them. */
const COPIES = [64, 4] as const;

class PatternAmbiguityImpl implements PatternAmbiguity {
  ofLoop(body: PatternNode, budget: SearchBudget): LoopAnswer {
    for (const copies of COPIES) {
      // Half of what is left each time, so a part too large with its copies leaves some for less.
      const share = { steps: Math.floor(budget.steps / 2) };
      budget.steps -= share.steps;
      const answer = new LoopAutomaton(copies, share).answerOf(body);
      budget.steps += Math.max(0, share.steps);
      if (answer.kind !== 'unknown') {
        return answer;
      }
    }
    return UNKNOWN;
  }
}

/** The automaton of one repeated part; made for one question. */
class LoopAutomaton {
  /** The characters of each position. */
  private readonly _sets: Ranges[] = [];
  /** The texts that may not start at a position, for those that have any. */
  private readonly _barred = new Map<number, readonly (readonly Ranges[])[]>();
  /** The groups of positions that may follow each position, a group for each reason they do. */
  private readonly _follow: (readonly number[])[][] = [];

  constructor(
    private readonly _copies: number,
    private readonly _budget: SearchBudget,
  ) {}

  answerOf(body: PatternNode): LoopAnswer {
    const part = this._part(body);
    this._link(part.last, part.first);
    if (this._isOver()) {
      return UNKNOWN;
    }
    /** The pairs found, each with the one before it, or with the position both came from. */
    const seen = new Map<number, Step>();
    const open: Step[] = [];
    const visitFrom =
      (before: Step | number) =>
      (a: number, b: number): void => {
        const key = Math.min(a, b) * this._sets.length + Math.max(a, b);
        if (!seen.has(key)) {
          const step = { a, b, before };
          seen.set(key, step);
          if (!this._isBarred(a, b) && !this._isBarred(b, a)) {
            open.push(step);
          }
        }
      };
    const twice = this._split(visitFrom);
    if (twice !== undefined) {
      return { kind: 'ambiguous', ...this._textOf(part.first, twice.origin, twice.at) };
    }
    for (let pair = open.pop(); pair !== undefined; pair = open.pop()) {
      if (this._isOver()) {
        return UNKNOWN;
      }
      const met = this._step(pair.a, pair.b, visitFrom(pair));
      if (met !== undefined) {
        return { kind: 'ambiguous', ...this._textOf(part.first, pair, met) };
      }
    }
    if (this._isOver()) {
      return UNKNOWN;
    }
    const [start] = part.first;
    return {
      kind: 'clear',
      ...(part.isNullable && start !== undefined ? this._textOf(part.first, start, undefined) : {}),
    };
  }

  /**
   * The text of two walks up to the position `met` they meet at, and on to where they parted; led in
   * from the start of the repeat. Without `met` any way from the position back to it.
   */
  private _textOf(
    first: readonly number[],
    last: Step | number,
    met: number | undefined,
  ): { readonly text?: LoopText } {
    const turn = met === undefined ? [] : [this._codeOf(met)];
    let origin = last;
    while (typeof origin !== 'number') {
      turn.unshift(this._sharedOf(origin.a, origin.b));
      origin = origin.before;
    }
    const lead = this._wayTo(origin, first);
    const back =
      met === origin ? [] : this._wayTo(origin, (this._follow[met ?? origin] ?? []).flat());
    return lead === undefined || back === undefined
      ? {}
      : { text: { lead, turn: [...turn, ...back] } };
  }

  /** The characters of the shortest way to a position, from one of `starts`, both included. */
  private _wayTo(to: number, starts: readonly number[]): readonly number[] | undefined {
    const before = new Map<number, number | undefined>(starts.map((at) => [at, undefined]));
    const open = [...before.keys()];
    for (let index = 0; index < open.length && !before.has(to); index++) {
      const at = open[index] ?? 0;
      for (const next of (this._follow[at] ?? []).flat()) {
        this._budget.steps--;
        if (!before.has(next)) {
          before.set(next, at);
          open.push(next);
        }
      }
      if (this._isOver()) {
        return undefined;
      }
    }
    const way: number[] = [];
    for (let at: number | undefined = to; at !== undefined; at = before.get(at)) {
      way.unshift(this._codeOf(at));
    }
    return way;
  }

  private _codeOf(at: number): number {
    return this._sets[at]?.[0]?.[0] ?? 0;
  }

  /** A character that two positions have in common. */
  private _sharedOf(one: number, two: number): number {
    return shared(this._sets[one] ?? [], this._sets[two] ?? [])[0]?.[0] ?? 0;
  }

  private _isOver(): boolean {
    return this._budget.steps < 0;
  }

  /**
   * The pairs of positions one character can lead to from the same position; answers a position
   * that follows another for two reasons (the inner and the outer repeat of `(a+)+`).
   */
  private _split(
    visitFrom: (origin: number) => (a: number, b: number) => void,
  ): { readonly origin: number; readonly at: number } | undefined {
    const done = new Set<string>();
    const names = new Map<readonly number[], number>();
    for (const [origin, groups] of this._follow.entries()) {
      const key = groups
        .map((group) => {
          const name = names.get(group) ?? names.size;
          names.set(group, name);
          return name;
        })
        .join(' ');
      if (done.has(key)) {
        continue;
      }
      done.add(key);
      const next = groups.flat();
      this._budget.steps -= next.length;
      if (new Set(next).size < next.length) {
        const known = new Set<number>();
        const at = next.find((n) => known.size === known.add(n).size);
        return { origin, at: at ?? origin };
      }
      if (!this._pairsOf(next, visitFrom(origin))) {
        return undefined;
      }
    }
    return undefined;
  }

  /**
   * Whether one position forbids every text that the other goes on with, as the `.` of
   * `(?:(?!-->).)*-->` does the end after it: no text is read by both.
   */
  private _isBarred(guarded: number, other: number): boolean {
    return (this._barred.get(guarded) ?? []).some((text) => {
      let positions: readonly number[] = [other];
      for (const [index, set] of text.entries()) {
        // Each makes new lists: about ten times the work of a step elsewhere.
        this._budget.steps -= 10 * positions.length;
        if (this._isOver() || positions.length === 0) {
          return false;
        }
        // Of the first character only what both positions take is asked.
        const own = index === 0 ? this._sets[guarded] : undefined;
        const isWhole = positions.every((at) => {
          const read = this._sets[at] ?? [];
          return isInside(own === undefined ? read : shared(own, read), set);
        });
        if (!isWhole) {
          return false;
        }
        if (index < text.length - 1) {
          positions = [...new Set(positions.flatMap((at) => (this._follow[at] ?? []).flat()))];
        }
      }
      return text.length > 0;
    });
  }

  /** Visits the pairs of positions that have a character in common; `false` when the budget ends. */
  private _pairsOf(positions: readonly number[], visit: (a: number, b: number) => void): boolean {
    const ranges = positions
      .flatMap((at) => (this._sets[at] ?? []).map(([low, high]) => ({ at, low, high })))
      .sort((a, b) => a.low - b.low);
    let active: typeof ranges = [];
    for (const range of ranges) {
      active = active.filter((a) => a.high >= range.low);
      this._budget.steps -= active.length + 1;
      if (this._isOver()) {
        return false;
      }
      for (const other of active) {
        if (other.at !== range.at) {
          visit(other.at, range.at);
        }
      }
      active.push(range);
    }
    return true;
  }

  /** Follows one more character from two positions; answers where both walks can meet again. */
  private _step(
    one: number,
    two: number,
    visit: (a: number, b: number) => void,
  ): number | undefined {
    const after = (this._follow[one] ?? []).flat();
    const others = (this._follow[two] ?? []).flat();
    const met = new Set(after);
    this._budget.steps -= after.length + others.length;
    const meeting = others.find((at) => met.has(at) && this._sets[at]?.length !== 0);
    if (meeting !== undefined) {
      return meeting;
    }
    for (const a of after) {
      this._budget.steps -= others.length;
      if (this._isOver()) {
        return undefined;
      }
      for (const b of others) {
        if (overlaps(this._sets[a] ?? [], this._sets[b] ?? [])) {
          visit(a, b);
        }
      }
    }
    return undefined;
  }

  private _link(from: readonly number[], to: readonly number[]): void {
    this._budget.steps -= from.length;
    if (to.length > 0) {
      for (const at of from) {
        this._follow[at]?.push(to);
      }
    }
  }

  private _part(node: PatternNode): Part {
    this._budget.steps--;
    if (this._isOver()) {
      return EMPTY;
    }
    switch (node.kind) {
      case 'empty':
        return EMPTY;
      case 'edge':
        return CLOSED;
      case 'set': {
        const at = this._sets.push(node.ranges) - 1;
        if (node.barred !== undefined) {
          this._barred.set(at, node.barred);
        }
        this._follow.push([]);
        return { isNullable: false, first: [at], last: [at] };
      }
      case 'seq':
        return node.items.reduce((part: Part, item) => this._then(part, this._part(item)), EMPTY);
      case 'alt': {
        const parts = node.options.map((option) => this._part(option));
        return {
          isNullable: parts.some((p) => p.isNullable),
          first: parts.flatMap((p) => p.first),
          last: parts.flatMap((p) => p.last),
        };
      }
      case 'rep':
        return this._repeat(node.body, node.min, node.max);
    }
  }

  private _then(one: Part, two: Part): Part {
    this._link(one.last, two.first);
    this._budget.steps -= one.first.length + one.last.length;
    return {
      isNullable: one.isNullable && two.isNullable,
      first: one.isNullable ? [...one.first, ...two.first] : one.first,
      last: two.isNullable ? [...one.last, ...two.last] : two.last,
    };
  }

  /** `min` copies, then the optional ones inside each other: `aa(a(a)?)?` for `a{2,4}`. */
  private _repeat(body: PatternNode, min: number, max: number): Part {
    if (max === 0) {
      return EMPTY;
    }
    const isEndless = max === Infinity;
    const most = isEndless ? Math.max(1, Math.min(min, this._copies)) : Math.min(max, this._copies);
    // A count that may vary still varies when it is cut.
    const least = isEndless ? most : Math.min(min, max === min ? most : most - 1);
    let part = EMPTY;
    for (let copy = most; copy > 0; copy--) {
      const one = this._part(body);
      if (isEndless && copy === most) {
        this._link(one.last, one.first);
      }
      part = this._then(one, part);
      if (copy > least) {
        part = { ...part, isNullable: true };
      }
    }
    return isEndless && min === 0 ? { ...part, isNullable: true } : part;
  }
}

/** The search for repeats that read a text in two ways. */
export const patternAmbiguity: PatternAmbiguity = new PatternAmbiguityImpl();

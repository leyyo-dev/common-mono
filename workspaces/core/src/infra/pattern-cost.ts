import type { LoopText, PatternNode, Ranges, SearchBudget } from './pattern-ambiguity.ts';

/** What of an expression is weighed. */
interface CostQuestion {
  /** The parts a text runs through, in order: a repeat and what follows it. */
  readonly parts: readonly PatternNode[];
  /** How many of `parts`, from the first, the texts are made for. */
  readonly made: number;
  /** Whether a match may start at every character, with nothing before it that must match. */
  readonly isFree: boolean;
  /** Only texts of one character or two, for a whole expression: its repeats were weighed alone. */
  readonly isBrief?: boolean;
  /** A text known to be read in several ways. */
  readonly text?: LoopText;
}

/** `slow`: some text takes a noticeable time; `unknown`: the budget ended before the answer. */
type CostAnswer = 'fast' | 'slow' | 'unknown';

/**
 * Weighs repeats with a count, whose tries are many but not without end: takes the texts that such
 * a part reads in the most ways (up to three characters or a run and one more, again and again, then one that fails) and
 * counts every step of a backtracking engine on them. The steps are summed by the place in the text
 * they start from, so millions of them are counted without being made.
 */
export interface PatternCost {
  weigh(question: CostQuestion, budget: SearchBudget): CostAnswer;
}

/** The steps an engine makes in about a tenth of a second. */
const SLOW_STEPS = 30_000_000;
/** The length of the texts for an endless repeat, which has no longest one. */
const ENDLESS_LENGTH = 100;
const MAX_LENGTH = 600;
/** How many characters are tried, and how many of them by twos and threes. */
const MOST_CODES = 8;
const MOST_JOINED = 4;
const LONG_RUNS = [5, 20] as const;
/** The most different sets that are told apart. */
const MOST_SETS = 64;

function has(ranges: Ranges, code: number): boolean {
  return ranges.some(([low, high]) => low <= code && code <= high);
}

/** The ways that lead to each place of the text, from `low` to `high`; none outside. */
interface Ways {
  readonly at: Float64Array;
  low: number;
  high: number;
}

/** One text run through an expression, every way of it at once. */
class TextRun {
  /** The steps so far. */
  private _steps = 0;

  constructor(
    private readonly _text: readonly number[],
    private readonly _budget: SearchBudget,
  ) {}

  /** The steps from the places 0 to `last` when none of them matches, else `undefined`. */
  stepsOf(parts: readonly PatternNode[], last: number): number | undefined {
    this._steps = 0;
    let ways = this._none();
    for (let at = 0; at <= last; at++) {
      this._add(ways, at, 1);
    }
    for (const part of parts) {
      if (this._isEmpty(ways)) {
        break;
      }
      ways = this._through(part, ways);
    }
    return this._isEmpty(ways) ? this._steps : undefined;
  }

  /**
   * The steps an engine makes until the first match, or to the end without one. A match that may
   * start anywhere (`isFree`) is tried from place to place, so the places before the first that
   * matches count: `(?:\d+,?){0,5}$` matches nothing at the end of any text, after all of them.
   */
  untilMatch(parts: readonly PatternNode[], isFree: boolean): number {
    const all = this.stepsOf(parts, isFree ? this._text.length : 0);
    if (all !== undefined || !isFree) {
      return all ?? 0;
    }
    let steps = this.stepsOf(parts, 0);
    if (steps === undefined) {
      return 0;
    }
    let failing = 0;
    for (let matching = this._text.length; matching - failing > 1;) {
      const middle = Math.floor((failing + matching) / 2);
      const found = this.stepsOf(parts, middle);
      if (found === undefined) {
        matching = middle;
      } else {
        failing = middle;
        steps = found;
      }
    }
    return steps;
  }

  private _none(): Ways {
    this._budget.steps -= 8;
    return { at: new Float64Array(this._text.length + 1), low: Infinity, high: -1 };
  }

  private _isEmpty(ways: Ways): boolean {
    return ways.high < ways.low || this._budget.steps < 0;
  }

  private _add(ways: Ways, at: number, count: number): void {
    if (count > 0) {
      ways.at[at] = (ways.at[at] ?? 0) + count;
      ways.low = Math.min(ways.low, at);
      ways.high = Math.max(ways.high, at);
    }
  }

  private _each(ways: Ways, visit: (at: number, count: number) => void): void {
    if (this._isEmpty(ways)) {
      return;
    }
    const { low, high } = ways;
    this._budget.steps -= high - low + 1;
    for (let at = low; at <= high; at++) {
      const count = ways.at[at] ?? 0;
      if (count > 0) {
        visit(at, count);
      }
    }
  }

  private _through(node: PatternNode, from: Ways): Ways {
    if (this._isEmpty(from)) {
      return from;
    }
    switch (node.kind) {
      case 'set': {
        const to = this._none();
        this._each(from, (at, count) => {
          this._steps += count;
          const code = this._text[at];
          if (code !== undefined && has(node.ranges, code) && !this._isBarred(node.barred, at)) {
            this._add(to, at + 1, count);
          }
        });
        return to;
      }
      case 'seq': {
        let ways = from;
        for (const item of node.items) {
          if (this._isEmpty(ways)) {
            break;
          }
          ways = this._through(item, ways);
        }
        return ways;
      }
      case 'alt': {
        const to = this._none();
        this._budget.steps -= node.options.length;
        for (const option of node.options) {
          this._each(this._through(option, from), (at, count) => {
            this._add(to, at, count);
          });
        }
        return to;
      }
      case 'edge': {
        const to = this._none();
        this._each(from, (_at, count) => {
          this._steps += count;
        });
        const place = node.at === 'start' ? 0 : this._text.length;
        this._add(to, place, from.at[place] ?? 0);
        return to;
      }
      case 'empty':
        return this._look(node, from);
      case 'rep':
        return this._repeat(node, from);
    }
  }

  private _look(node: PatternNode & { readonly kind: 'empty' }, from: Ways): Ways {
    const { inner, look } = node;
    if (inner === undefined || look === undefined) {
      return from;
    }
    const to = this._none();
    this._each(from, (at, count) => {
      const start = this._none();
      this._add(start, at, 1);
      const before = this._steps;
      const isMatch = !this._isEmpty(this._through(inner, start));
      this._steps = before + (this._steps - before) * count;
      if (isMatch === (look === 'ahead')) {
        this._add(to, at, count);
      }
    });
    return to;
  }

  private _repeat(node: PatternNode & { readonly kind: 'rep' }, from: Ways): Ways {
    const { body, min, max } = node;
    let ways = from;
    for (let turn = 0; turn < min && !this._isEmpty(ways); turn++) {
      const next = this._through(body, ways);
      if (turn > 0 && next.low === ways.low && next.high === ways.high && ways.low === ways.high) {
        // `(?:){1000}` and the like: the turns that are left change no place.
        ways = next;
        break;
      }
      ways = next;
    }
    const to = this._none();
    const add = (at: number, count: number): void => {
      this._add(to, at, count);
    };
    this._each(ways, add);
    for (let turn = min; turn < max && !this._isEmpty(ways); turn++) {
      const next = this._through(body, ways);
      const moved = this._none();
      // An engine drops an optional turn that read nothing.
      this._each(next, (at, count) => {
        const still = (ways.at[at] ?? 0) * this._emptyWays(body, at);
        this._steps += still;
        this._add(moved, at, count - still > count * 1e-9 ? count - still : 0);
      });
      this._each(moved, add);
      ways = moved;
    }
    return to;
  }

  /** In how many ways a part matches without reading anything. */
  private _emptyWays(node: PatternNode, at: number): number {
    switch (node.kind) {
      case 'set':
        return 0;
      case 'empty':
        return 1;
      case 'edge':
        return at === (node.at === 'start' ? 0 : this._text.length) ? 1 : 0;
      case 'seq': {
        let ways = 1;
        for (const item of node.items) {
          ways *= this._emptyWays(item, at);
          if (ways === 0) {
            break;
          }
        }
        return ways;
      }
      case 'alt':
        return node.options.reduce((sum, option) => sum + this._emptyWays(option, at), 0);
      case 'rep':
        return node.min === 0 ? 1 : this._emptyWays(node.body, at) ** node.min;
    }
  }

  private _isBarred(barred: readonly (readonly Ranges[])[] | undefined, at: number): boolean {
    return (barred ?? []).some((text) =>
      text.every((set, index) => {
        this._budget.steps--;
        const code = this._text[at + index];
        return code !== undefined && has(set, code);
      }),
    );
  }
}

class PatternCostImpl implements PatternCost {
  weigh(
    { parts, made, isFree, isBrief = false, text: known }: CostQuestion,
    budget: SearchBudget,
  ): CostAnswer {
    const own = parts.slice(0, made);
    const codes = this._codesOf(this._setsOf(own, true, budget));
    const joined = codes.slice(0, MOST_JOINED);
    const pairs = joined.flatMap((one) => joined.map((two) => [one, two]));
    const short = [...codes.map((c) => [c]), ...pairs.filter(([one, two]) => one !== two)];
    const long = isBrief
      ? []
      : [
          ...pairs
            .flatMap(([one = 0, two = 0]) => joined.map((three) => [one, two, three]))
            .filter(([one, two, three]) => one !== two || two !== three),
          // A repeat inside another reads many of one character before the other goes on.
          ...LONG_RUNS.flatMap((length) =>
            pairs
              .filter(([one, two]) => one !== two)
              .map(([one = 0, two = 0]) => [...Array.from({ length }, () => one), two]),
          ),
        ];
    const texts: LoopText[] = [
      ...(known === undefined ? [] : [known]),
      ...[...short, ...long].map((turn) => ({ lead: [], turn })),
    ];
    const longest = own.reduce((sum, part) => sum + this._longestOf(part), 0);
    const ends = this._endsOf(this._setsOf(parts, false, budget));
    for (const { lead, turn } of texts) {
      const length = Math.min(
        MAX_LENGTH,
        longest === Infinity ? Math.max(ENDLESS_LENGTH, lead.length + 4 * turn.length) : longest,
      );
      const body = Array.from(
        { length },
        (_, index) => lead[index] ?? turn[(index - lead.length) % turn.length] ?? 0,
      );
      for (const end of ends) {
        const steps = new TextRun([...body, ...end], budget).untilMatch(parts, isFree);
        if (budget.steps < 0) {
          return 'unknown';
        }
        if (steps > SLOW_STEPS) {
          return 'slow';
        }
        if (steps > 0) {
          break;
        }
      }
    }
    return 'fast';
  }

  /** The different sets of the parts, the first ones of many; `withBarred`: those of guards too. */
  private _setsOf(
    parts: readonly PatternNode[],
    withBarred: boolean,
    budget: SearchBudget,
  ): readonly Ranges[] {
    const sets = new Map<string, Ranges>();
    const open = [...parts].reverse();
    budget.steps -= open.length;
    for (let node = open.pop(); node !== undefined && sets.size < MOST_SETS; node = open.pop()) {
      budget.steps--;
      if (budget.steps < 0) {
        break;
      }
      if (node.kind === 'set') {
        for (const ranges of [
          node.ranges,
          ...(withBarred ? (node.barred ?? []) : [])
            .flatMap((b) => b.slice(0, MOST_SETS))
            .slice(0, MOST_SETS),
        ]) {
          sets.set(ranges.slice(0, 16).join(), ranges);
        }
      } else if (node.kind === 'seq') {
        open.push(...[...node.items.slice(0, 1_000)].reverse());
      } else if (node.kind === 'alt') {
        open.push(...[...node.options.slice(0, 1_000)].reverse());
      } else if (node.kind === 'rep') {
        open.push(node.body);
      }
    }
    return [...sets.values()];
  }

  /** One character of each group that the sets tell apart, those in the most sets first. */
  private _codesOf(sets: readonly Ranges[]): readonly number[] {
    const groups = new Map<string, { readonly code: number; readonly count: number }>();
    for (const code of this._boundsOf(sets)) {
      const inside = sets.map((s) => (has(s, code) ? 1 : 0));
      const key = inside.join('');
      if (!groups.has(key)) {
        groups.set(key, { code, count: inside.filter((i) => i === 1).length });
      }
    }
    return [...groups.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, MOST_CODES)
      .map((g) => g.code);
  }

  /**
   * The ends of a text that may make the match fail, the most likely first; two characters for an
   * expression that takes one of any kind after its repeat.
   */
  private _endsOf(sets: readonly Ranges[]): readonly (readonly number[])[] {
    const rare = [...this._boundsOf(sets), 0x21, 0x0a]
      .filter((c) => c <= 0xffff)
      .map((code) => ({ code, count: sets.filter((s) => has(s, code)).length }))
      .sort((a, b) => a.count - b.count)
      .slice(0, 2)
      .map((c) => c.code);
    return [...rare.map((c) => [c]), ...rare.map((c) => [c, c]), []];
  }

  /** The characters where a range of the sets starts, and those right after one. */
  private _boundsOf(sets: readonly Ranges[]): readonly number[] {
    const bounds = sets.flatMap((s) => s.slice(0, 16).flatMap(([low, high]) => [low, high + 1]));
    return [...new Set(bounds)].filter((c) => c <= 0x10ffff);
  }

  private _longestOf(node: PatternNode): number {
    switch (node.kind) {
      case 'set':
        return 1;
      case 'empty':
      case 'edge':
        return 0;
      case 'seq':
        return node.items.reduce((sum, item) => sum + this._longestOf(item), 0);
      case 'alt':
        return node.options.reduce((most, option) => Math.max(most, this._longestOf(option)), 0);
      case 'rep': {
        const longest = this._longestOf(node.body);
        return longest === 0 ? 0 : longest * node.max;
      }
    }
  }
}

/** The weight of repeats with a count. */
export const patternCost: PatternCost = new PatternCostImpl();

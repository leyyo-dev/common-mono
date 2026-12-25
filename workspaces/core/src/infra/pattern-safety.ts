import {
  overlaps,
  patternAmbiguity,
  type PatternNode,
  type Ranges,
  type SearchBudget,
} from './pattern-ambiguity.ts';
import { patternCase } from './pattern-case.ts';
import { patternCost } from './pattern-cost.ts';

/**
 * The checks of a regular expression the code gives (a rule's pattern, a field's format): whether
 * the backtracking engine of JavaScript can take a time exponential in the text it runs on
 * (catastrophic backtracking, ReDoS). A pattern of the code runs on the callers' text, so one such
 * pattern lets a short input block the event loop.
 *
 * The check reads the expression and looks for the shapes that make a backtracking engine try
 * exponentially many ways (rule-226):
 * - an endless repeat (`*`, `+`, `{n,}`) of something endless that can match nothing: `(a*)*`;
 * - a repeat whose part can end in a repeat that takes a character the part can also start with,
 *   so one text splits into the iterations in many ways: `(a+)+`, `(\w+\s?)*`, `((ab)+)+`;
 * - a repeat of alternatives that can start with the same character: `(a|ab)*`, `(\d|\w)+`;
 * - any other endless repeat that reads some text in two ways, wherever the characters stand:
 *   `(.*,)*` (the dot takes the comma too), `(\w+\d)+`;
 * - a repeat with a count, or repeats side by side, that take about a tenth of a second on the text
 *   they read in the most ways: `(a+){20}`, `(\d+,?){10}`, `(a{0,10}){10}`. The text is as long as
 *   the repeat can read, 100 characters when it holds an endless one (`patternCost`);
 * - a backreference (`\1`, `\k<name>`), which no bound keeps linear;
 * - an expression too large to tell within a fixed budget of work, longer than 20,000 characters, or
 *   nested too deep.
 *
 * Everything else passes, the patterns of everyday code included: `^[a-z]+(-[a-z]+)*$`,
 * `^\d{1,3}(\.\d{1,3}){3}$`, `^[^@\s]+@[^@\s]+$`, `^([^,]*,)*$`. Repeats next to each other that
 * take the same characters (`^\d+\d*$`), and a few by a count (`^(\d+,?){3}$`), are polynomial, not
 * exponential: they pass, and their time still grows with a power of the length of the text. So
 * bound the text: on a field a length rule (`MaxLength`) that fails stops the pattern rules, in
 * whatever order they are written; anywhere else check the length first. A repeat ends at a `$`
 * without the `m` flag, and a negative lookahead of plain characters right before or after a
 * character (`(?:(?!-->)[^])*-->`, `(?:[^*]|\*(?!\/))*\*\/`) is understood. Of a Unicode property
 * (`\p{L}`) and a class of the `v` flag only the ASCII characters are known; beyond ASCII they count
 * as every character, so a check with them refuses rather than passes.
 */
export interface PatternSafety {
  /**
   * What makes the pattern unsafe on a backtracking engine, as a sentence for the developer;
   * `undefined` for a safe pattern. A text that is no regular expression is not judged here
   * (`undefined`); compiling it reports that.
   */
  problemOf(pattern: string | RegExp): string | undefined;
}

/** A count up to this passes when the expression is too large to tell how the repeat reads. */
const LOOP_COUNT = 10;
/** The last code point without the `u` flag (UTF-16 code units) and with it. */
const MAX_UNIT = 0xffff;
const MAX_POINT = 0x10ffff;

/** The deepest nesting of groups that is read; no pattern of a person comes near it. */
const MAX_DEPTH = 100;
/** The work one expression may cost, a few milliseconds; a pattern of a person takes a fraction. */
const MAX_STEPS = 1_000_000;

/** The work that weighing its repeats with a count may cost besides. */
const MAX_COST_STEPS = 4_000_000;

/** The longest expression that is read; the longest known ones (RFC 5322 addresses) take 6,500. */
const MAX_SOURCE = 20_000;

/** The most different sets of one expression the engine is asked about; one costs half a millisecond. */
const MAX_ASKED = 200;
const LAST_ASCII = 0x7f;

const TOO_LARGE =
  'a repeat of it is too large to tell how it reads a text; split the pattern, or check the parts in code';

/** The texts a negative lookahead forbids, set by set; one it cannot tell so is left out. */
function textsOf(node: PatternNode): (readonly Ranges[])[] {
  if (node.kind === 'alt') {
    return node.options.flatMap((option) => textsOf(option));
  }
  const items = node.kind === 'seq' ? node.items : [node];
  const sets = items.flatMap((item) =>
    item.kind === 'set' && item.isLoose !== true ? [item.ranges] : [],
  );
  return sets.length === items.length && sets.length > 0 ? [sets] : [];
}

/** The part with the forbidden texts at the one character it starts with, where it is one. */
function guarded(node: PatternNode, barred: readonly (readonly Ranges[])[]): PatternNode {
  if (node.kind === 'set') {
    return { ...node, barred: [...(node.barred ?? []), ...barred] };
  }
  if (node.kind === 'alt') {
    return { ...node, options: node.options.map((option) => guarded(option, barred)) };
  }
  const [first, ...rest] = node.kind === 'seq' ? node.items : [];
  return first === undefined ? node : { kind: 'seq', items: [guarded(first, barred), ...rest] };
}

/** Reads the source of one expression into its parts. */
class PatternReader {
  private _at = 0;
  /** What the reader found that no check can bound (a backreference). */
  problem: string | undefined;
  private _depth = 0;
  private readonly _max: number;
  private readonly _isUnicode: boolean;
  private readonly _isSets: boolean;
  private _isIgnoreCase: boolean;
  private _isDotAll: boolean;
  private _isMultiline: boolean;
  /** Whether the set being read has characters only the engine knows (a property, a `v` class). */
  private _isOpen = false;
  /** The sets read so far, by their source and the flags that change them. */
  private readonly _known = new Map<string, Ranges>();

  constructor(
    private readonly _source: string,
    flags: string,
  ) {
    this._isSets = flags.includes('v');
    this._isUnicode = this._isSets || flags.includes('u');
    this._max = this._isUnicode ? MAX_POINT : MAX_UNIT;
    this._isIgnoreCase = flags.includes('i');
    this._isDotAll = flags.includes('s');
    this._isMultiline = flags.includes('m');
  }

  read(): PatternNode {
    const node = this._alternatives();
    return node;
  }

  private _peek(): string | undefined {
    return this._source[this._at];
  }

  private _alternatives(): PatternNode {
    const options = [this._sequence()];
    while (this._peek() === '|') {
      this._at++;
      options.push(this._sequence());
    }
    return options.length === 1 && options[0] !== undefined ? options[0] : { kind: 'alt', options };
  }

  private _sequence(): PatternNode {
    const items: PatternNode[] = [];
    let barred: (readonly Ranges[])[] = [];
    for (let char = this._peek(); char !== undefined && char !== '|' && char !== ')';) {
      const isGuard = this._source.startsWith('(?!', this._at);
      const item = this._repeatOf(this._atom());
      items.push(barred.length === 0 ? item : guarded(item, barred));
      if (isGuard && item.kind === 'empty' && item.inner !== undefined) {
        const texts = textsOf(item.inner);
        const before = items.at(-2);
        if (before?.kind === 'set') {
          // `\*(?!\/)`: the character before the guard starts no such text either.
          const any: Ranges = [[0, this._max]];
          items[items.length - 2] = guarded(
            before,
            texts.map((text) => [any, ...text]),
          );
        }
        barred = [...barred, ...texts];
      } else {
        barred = [];
      }
      char = this._peek();
    }
    return { kind: 'seq', items };
  }

  /** The atom with the repeat after it, if any. */
  private _repeatOf(atom: PatternNode): PatternNode {
    const char = this._peek();
    let min: number;
    let max: number;
    if (char === '*' || char === '+' || char === '?') {
      this._at++;
      min = char === '+' ? 1 : 0;
      max = char === '?' ? 1 : Infinity;
    } else if (char === '{') {
      const count = /^\{(\d+)(,(\d*))?\}/.exec(this._source.slice(this._at));
      if (count === null) {
        return atom;
      }
      this._at += count[0].length;
      min = Number(count[1]);
      max = count[2] === undefined ? min : count[3] === '' ? Infinity : Number(count[3]);
    } else {
      return atom;
    }
    // Lazy and possessive marks change the order of the tries, not their number.
    if (this._peek() === '?') {
      this._at++;
    }
    return { kind: 'rep', body: atom, min, max };
  }

  private _atom(): PatternNode {
    const start = this._at;
    const char = this._source[this._at++] ?? '';
    this._isOpen = false;
    switch (char) {
      case '^':
      case '$':
        return this._isMultiline
          ? { kind: 'empty' }
          : { kind: 'edge', at: char === '^' ? 'start' : 'end' };
      case '.':
        return this._set(
          this._isDotAll
            ? [[0, this._max]]
            : this._not([
                [10, 10],
                [13, 13],
                [0x2028, 0x2029],
              ]),
          start,
        );
      case '(':
        return this._group();
      case '[':
        return this._set(this._class(), start);
      case '\\':
        return this._escape(start);
      default: {
        const code = this._pointAt(this._at - 1);
        return this._set([[code, code]], start);
      }
    }
  }

  private _group(): PatternNode {
    if (this._depth >= MAX_DEPTH) {
      this.problem = 'its groups are nested too deep to tell how it reads a text';
      this._at = this._source.length;
      return { kind: 'empty' };
    }
    this._depth++;
    const outer = [this._isIgnoreCase, this._isDotAll, this._isMultiline] as const;
    let isLookaround = false;
    const look = this._source.startsWith('?=', this._at)
      ? 'ahead'
      : this._source.startsWith('?!', this._at)
        ? 'not-ahead'
        : undefined;
    if (this._source.startsWith('?', this._at)) {
      const head = /^\?(?:<?[=!]|:|<[^>]+>|[ims-]+:)/.exec(this._source.slice(this._at));
      isLookaround = head !== null && /^\?<?[=!]/.test(head[0]);
      const flags = /^\?([ims]*)(?:-([ims]*))?:/.exec(head?.[0] ?? '');
      const isOn = (flag: string, was: boolean): boolean =>
        flags?.[1]?.includes(flag) === true || (was && flags?.[2]?.includes(flag) !== true);
      this._isIgnoreCase = isOn('i', this._isIgnoreCase);
      this._isDotAll = isOn('s', this._isDotAll);
      this._isMultiline = isOn('m', this._isMultiline);
      this._at += head?.[0].length ?? 1;
    }
    const body = this._alternatives();
    this._at++; // `)`
    this._depth--;
    [this._isIgnoreCase, this._isDotAll, this._isMultiline] = outer;
    if (!isLookaround) {
      return body;
    }
    return look === undefined
      ? { kind: 'empty', inner: body }
      : { kind: 'empty', inner: body, look };
  }

  private _escape(start: number): PatternNode {
    const char = this._source[this._at] ?? '';
    if (char === 'b' || char === 'B') {
      this._at++;
      return { kind: 'empty' };
    }
    if (/[1-9]/.test(char) || (char === 'k' && this._source[this._at + 1] === '<')) {
      this.problem =
        'it has a backreference, which can take a time exponential in the text whatever its bounds';
    }
    return this._set(this._escapedSet(), start);
  }

  /** The characters of an escape, inside or outside a class; the backslash is read. */
  private _escapedSet(): Ranges {
    const char = this._source[this._at++] ?? '';
    const digit: Ranges = [[48, 57]];
    const word: Ranges = [
      [48, 57],
      [65, 90],
      [95, 95],
      [97, 122],
    ];
    const space: Ranges = [
      [9, 13],
      [32, 32],
      [0xa0, 0xa0],
      [0x1680, 0x1680],
      [0x2000, 0x200a],
      [0x2028, 0x2029],
      [0x202f, 0x202f],
      [0x205f, 0x205f],
      [0x3000, 0x3000],
      [0xfeff, 0xfeff],
    ];
    switch (char) {
      case 'd':
        return digit;
      case 'D':
        return this._not(digit);
      case 'w':
        return word;
      case 'W':
        return this._not(word);
      case 's':
        return space;
      case 'S':
        return this._not(space);
      case 'p':
      case 'P': {
        if (!this._isUnicode) {
          const code = this._pointAt(this._at - 1);
          return [[code, code]];
        }
        this._isOpen = true;
        const end = this._source.indexOf('}', this._at);
        this._at = end === -1 ? this._at : end + 1;
        return [[0, this._max]];
      }
      case 'n':
        return [[10, 10]];
      case 'r':
        return [[13, 13]];
      case 't':
        return [[9, 9]];
      case 'f':
        return [[12, 12]];
      case 'v':
        return [[11, 11]];
      case '0':
        return [[0, 0]];
      case 'c':
        return this._single((this._source.charCodeAt(this._at++) || 64) % 32);
      case 'x':
        return this._hex(2);
      case 'u':
        if (this._source[this._at] === '{') {
          const end = this._source.indexOf('}', this._at);
          const code = Number.parseInt(this._source.slice(this._at + 1, end), 16);
          this._at = end + 1;
          return this._single(code);
        }
        return this._hex(4);
      default: {
        const code = this._pointAt(this._at - 1);
        return [[code, code]];
      }
    }
  }

  private _hex(length: number): Ranges {
    const code = Number.parseInt(this._source.slice(this._at, this._at + length), 16);
    this._at += length;
    return this._single(Number.isNaN(code) ? 0 : code);
  }

  private _single(code: number): Ranges {
    return [[code, code]];
  }

  /** A class `[...]`; the `[` is read. */
  private _class(): Ranges {
    if (this._isSets) {
      // Its set operations are left to the engine (`_exact`).
      this._isOpen = true;
      let depth = 1;
      while (depth > 0 && this._at < this._source.length) {
        const char = this._source[this._at++];
        if (char === '\\') {
          this._at++;
        } else if (char === '[') {
          depth++;
        } else if (char === ']') {
          depth--;
        }
      }
      return [[0, this._max]];
    }
    const isNegated = this._peek() === '^';
    if (isNegated) {
      this._at++;
    }
    const parts: (readonly [number, number])[] = [];
    while (this._at < this._source.length && this._peek() !== ']') {
      const from = this._classAtom();
      if (
        from.length === 1 &&
        this._peek() === '-' &&
        this._source[this._at + 1] !== ']' &&
        this._at + 1 < this._source.length
      ) {
        this._at++;
        const to = this._classAtom();
        const low = from[0]?.[0] ?? 0;
        const high = to.length === 1 ? (to[0]?.[1] ?? low) : low;
        parts.push([low, Math.max(low, high)]);
        if (to.length !== 1) {
          parts.push(...to);
        }
        continue;
      }
      parts.push(...from);
    }
    this._at++; // `]`
    const set = this._normal(parts);
    return isNegated ? this._not(set) : set;
  }

  private _classAtom(): Ranges {
    const char = this._source[this._at++] ?? '';
    if (char !== '\\') {
      const code = this._pointAt(this._at - 1);
      return [[code, code]];
    }
    if (this._source[this._at] === 'b') {
      this._at++;
      return [[8, 8]];
    }
    return this._escapedSet();
  }

  /** The code point at `index`; with the `u` flag a surrogate pair is one character. */
  private _pointAt(index: number): number {
    if (!this._isUnicode) {
      return this._source.charCodeAt(index);
    }
    const point = this._source.codePointAt(index) ?? 0;
    if (point > MAX_UNIT) {
      this._at++;
    }
    return point;
  }

  /** The set of the atom read from `start` on, with the flags that hold there. */
  private _set(ranges: Ranges, start: number): PatternNode {
    if (!this._isIgnoreCase && !this._isOpen) {
      return { kind: 'set', ranges };
    }
    const source = this._source.slice(start, this._at);
    const key = `${this._isIgnoreCase ? 'i' : ''}${this._isDotAll ? 's' : ''}/${source}`;
    let known = this._known.get(key);
    if (known === undefined && this._known.size >= MAX_ASKED) {
      // Every character: a repeat with it is refused rather than passed.
      return { kind: 'set', ranges: [[0, this._max]], isLoose: true };
    }
    if (known === undefined) {
      known = this._exact(ranges, source);
      this._known.set(key, known);
    }
    const isLoose = this._isOpen || known.some(([, high]) => high > LAST_ASCII);
    return isLoose ? { kind: 'set', ranges: known, isLoose } : { kind: 'set', ranges: known };
  }

  /**
   * A set with its cases. What `ranges` cannot tell is asked of the engine for ASCII: a property, a
   * class of the `v` flag, the cases of a set that reaches beyond ASCII. Beyond ASCII a property and
   * such a class count as every character, so a check with them refuses rather than passes.
   */
  private _exact(ranges: Ranges, source: string): Ranges {
    const isAscii = !this._isOpen && ranges.every(([, high]) => high <= LAST_ASCII);
    const cased = this._isIgnoreCase
      ? this._normal([...ranges, ...patternCase.partnersOf(ranges, this._isUnicode)])
      : ranges;
    if (isAscii) {
      return cased;
    }
    const flags = `${this._isIgnoreCase ? 'i' : ''}${this._isDotAll ? 's' : ''}${this._isSets ? 'v' : this._isUnicode ? 'u' : ''}`;
    const beyond: Ranges = this._isOpen
      ? [[LAST_ASCII + 1, this._max]]
      : cased
          .filter(([, high]) => high > LAST_ASCII)
          .map(([low, high]) => [Math.max(low, LAST_ASCII + 1), high] as const);
    const own = new RegExp(`^(?:${source})$`, flags);
    const ascii: (readonly [number, number])[] = [];
    for (let code = 0; code <= LAST_ASCII; code++) {
      if (own.test(String.fromCharCode(code))) {
        ascii.push([code, code]);
      }
    }
    return this._normal([...ascii, ...beyond]);
  }

  private _not(ranges: Ranges): Ranges {
    const result: [number, number][] = [];
    let next = 0;
    for (const [low, high] of this._normal(ranges)) {
      if (low > next) {
        result.push([next, low - 1]);
      }
      next = Math.max(next, high + 1);
    }
    if (next <= this._max) {
      result.push([next, this._max]);
    }
    return result;
  }

  private _normal(ranges: Ranges): Ranges {
    const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
    const result: [number, number][] = [];
    for (const [low, high] of sorted) {
      const last = result.at(-1);
      if (last !== undefined && low <= last[1] + 1) {
        last[1] = Math.max(last[1], high);
      } else {
        result.push([low, high]);
      }
    }
    return result;
  }
}

/** Where a part stands in its expression. */
interface Place {
  /** What is left of the search for ambiguous repeats. */
  readonly budget: SearchBudget;
  /** What is left of the weighing of repeats with a count. */
  readonly cost: SearchBudget;
  /** Whether an endless repeat around it was checked with it. */
  readonly isInLoop: boolean;
  /** Whether nothing before it must match, so it is tried from every character of a text. */
  readonly isFree: boolean;
  /** What follows it. */
  readonly after?: Rest | undefined;
}

/** The items of a sequence from `from` on, then what follows the sequence. */
interface Rest {
  readonly items: readonly PatternNode[];
  readonly from: number;
  readonly after: Rest | undefined;
}

class PatternSafetyImpl implements PatternSafety {
  /** The answers of the last patterns; a pattern is checked once per process. */
  private readonly _answers = new Map<string, string | undefined>();

  problemOf(pattern: string | RegExp): string | undefined {
    const source = typeof pattern === 'string' ? pattern : pattern.source;
    const flags = typeof pattern === 'string' ? '' : pattern.flags;
    const key = `${flags}/${source}`;
    if (this._answers.has(key)) {
      return this._answers.get(key);
    }
    const answer = this._check(source, flags);
    if (this._answers.size >= 256) {
      this._answers.clear();
    }
    this._answers.set(key, answer);
    return answer;
  }

  private _check(source: string, flags: string): string | undefined {
    try {
      // A text that is no expression is reported by whoever compiles it.
      new RegExp(source, flags);
    } catch {
      return undefined;
    }
    if (source.length > MAX_SOURCE) {
      return TOO_LARGE;
    }
    const reader = new PatternReader(source, flags);
    const tree = reader.read();
    const budget = { steps: MAX_STEPS };
    const cost = { steps: MAX_COST_STEPS };
    return (
      reader.problem ??
      this._ambiguityOf(tree, { budget, cost, isInLoop: false, isFree: true }) ??
      this._costProblemOf(tree, cost)
    );
  }

  /** What the repeats of the whole expression cost together. */
  private _costProblemOf(tree: PatternNode, cost: SearchBudget): string | undefined {
    switch (patternCost.weigh({ parts: [tree], made: 1, isFree: true, isBrief: true }, cost)) {
      case 'fast':
        return undefined;
      case 'unknown':
        return TOO_LARGE;
      case 'slow':
        return 'its repeats side by side read one text in millions of ways (as in (a?){10}(a?){10}a{10})';
    }
  }

  /**
   * Looks for a repeat that reads a text in two ways though its shape shows none. An endless one is
   * refused then; one with a count is weighed on the texts it reads in the most ways. An endless
   * repeat inside another is part of that one's check (`isInLoop`).
   */
  private _ambiguityOf(node: PatternNode, place: Place): string | undefined {
    switch (node.kind) {
      case 'seq': {
        let { isFree } = place;
        for (const [index, item] of node.items.entries()) {
          const after = { items: node.items, from: index + 1, after: place.after };
          const problem = this._ambiguityOf(item, { ...place, isFree, after });
          if (problem !== undefined) {
            return problem;
          }
          isFree &&= this._isNullable(item);
        }
        return undefined;
      }
      case 'alt':
        for (const option of node.options) {
          const problem = this._ambiguityOf(option, place);
          if (problem !== undefined) {
            return problem;
          }
        }
        return undefined;
      case 'empty':
        return node.inner === undefined
          ? undefined
          : this._ambiguityOf(node.inner, { ...place, isInLoop: false, after: undefined });
      case 'set':
      case 'edge':
        return undefined;
      case 'rep':
        return this._repeatProblemOf(node, place);
    }
  }

  private _repeatProblemOf(
    node: PatternNode & { readonly kind: 'rep' },
    place: Place,
  ): string | undefined {
    const { body, min, max } = node;
    const isEndless = max === Infinity;
    // One set (`\w{64}`, `[a-z]*`) reads every text in one way.
    if (body.kind === 'set' || max <= 1 || (isEndless && place.isInLoop)) {
      return this._ambiguityOf(body, place);
    }
    const { kind, text } = patternAmbiguity.ofLoop(body, place.budget);
    if (isEndless && kind === 'ambiguous') {
      return (
        this._loopProblemOf(body, place.budget) ??
        'a repeat of it reads one text in two ways (as in (.*,)*, where the dot takes the comma too), so a longer text splits into the iterations in exponentially many ways'
      );
    }
    if (kind === 'unknown' && max > LOOP_COUNT) {
      return TOO_LARGE;
    }
    // An engine drops an optional turn that read nothing, but not one of the least count.
    if (kind !== 'clear' || (min > 1 && this._isNullable(body))) {
      const parts: PatternNode[] = [node];
      for (let { after } = place; after !== undefined; after = after.after) {
        for (let index = after.from; index < after.items.length; index++) {
          const item = after.items[index];
          if (item !== undefined) {
            parts.push(item);
          }
        }
      }
      place.cost.steps -= parts.length;
      const question = { parts, made: 1, isFree: place.isFree };
      const cost = patternCost.weigh(
        text === undefined ? question : { ...question, text },
        place.cost,
      );
      if (cost !== 'fast') {
        return cost === 'unknown'
          ? TOO_LARGE
          : 'a repeat of it by a count reads one text in millions of ways (as in (\\d+,?){10} or (a{0,10}){10})';
      }
    }
    return this._ambiguityOf(body, { ...place, isInLoop: isEndless || place.isInLoop });
  }

  /** What the shape of an ambiguous repeat shows of it, where it shows anything. */
  private _loopProblemOf(body: PatternNode, budget: SearchBudget): string | undefined {
    if (this._isNullable(body)) {
      return 'a repeat of it can match nothing, so a text splits into its iterations in many ways';
    }
    const first = this._firstOf(body);
    for (const tail of this._tailsOf(body)) {
      const start = this._firstOf(tail.body);
      budget.steps -= start.length * first.length + 1;
      if (budget.steps < 0) {
        return TOO_LARGE;
      }
      if (overlaps(start, first)) {
        return 'a repeat of it ends in a repeat of the same characters (nested repeats, as in (a+)+), so a text splits into the iterations in exponentially many ways';
      }
    }
    return this._areApart(this._optionsOf(body).map((option) => this._firstOf(option)))
      ? undefined
      : 'a repeat of it has alternatives that start with the same character (as in (a|ab)*), so a text splits into them in exponentially many ways';
  }

  /** Whether no two of the sets have a character in common, told in one pass over their ranges. */
  private _areApart(sets: readonly Ranges[]): boolean {
    const ranges = sets
      .flatMap((set, of) => set.map(([low, high]) => ({ of, low, high })))
      .sort((a, b) => a.low - b.low);
    // The two farthest ends so far, of two different sets.
    let far = { of: -1, high: -1 };
    let next = -1;
    for (const { of, low, high } of ranges) {
      if (low <= (of === far.of ? next : far.high)) {
        return false;
      }
      if (of === far.of) {
        far = { of, high: Math.max(far.high, high) };
      } else if (high > far.high) {
        next = far.high;
        far = { of, high };
      } else {
        next = Math.max(next, high);
      }
    }
    return true;
  }

  /** The alternatives a repeated part starts with: its own, or those of its first item. */
  private _optionsOf(node: PatternNode): readonly PatternNode[] {
    if (node.kind === 'alt') {
      return node.options;
    }
    if (node.kind === 'seq' && node.items.length === 1 && node.items[0] !== undefined) {
      return this._optionsOf(node.items[0]);
    }
    return [];
  }

  /** The repeats the part can end with: nothing that must match comes after them. */
  private _tailsOf(node: PatternNode): (PatternNode & { kind: 'rep' })[] {
    switch (node.kind) {
      case 'rep':
        return node.max === Infinity || node.max - node.min > LOOP_COUNT
          ? [node, ...this._tailsOf(node.body)]
          : this._tailsOf(node.body);
      case 'alt':
        return node.options.flatMap((i) => this._tailsOf(i));
      case 'seq': {
        const tails: (PatternNode & { kind: 'rep' })[] = [];
        for (let index = node.items.length - 1; index >= 0; index--) {
          const item = node.items[index];
          if (item === undefined) {
            continue;
          }
          tails.push(...this._tailsOf(item));
          if (!this._isNullable(item)) {
            break;
          }
        }
        return tails;
      }
      case 'set':
      case 'empty':
      case 'edge':
        return [];
    }
  }

  private _isNullable(node: PatternNode): boolean {
    switch (node.kind) {
      case 'set':
      case 'edge':
        return false;
      case 'empty':
        return true;
      case 'seq':
        return node.items.every((i) => this._isNullable(i));
      case 'alt':
        return node.options.some((i) => this._isNullable(i));
      case 'rep':
        return node.min === 0 || this._isNullable(node.body);
    }
  }

  /** The characters a match of the part can start with. */
  private _firstOf(node: PatternNode): Ranges {
    switch (node.kind) {
      case 'set':
        return node.ranges;
      case 'empty':
      case 'edge':
        return [];
      case 'rep':
        return this._firstOf(node.body);
      case 'alt':
        return node.options.flatMap((i) => this._firstOf(i));
      case 'seq': {
        const first: (readonly [number, number])[] = [];
        for (const item of node.items) {
          first.push(...this._firstOf(item));
          if (!this._isNullable(item)) {
            break;
          }
        }
        return first;
      }
    }
  }
}

/** The check of the patterns of the code (rule-226). */
export const patternSafety: PatternSafety = new PatternSafetyImpl();

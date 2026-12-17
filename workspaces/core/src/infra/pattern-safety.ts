/**
 * The checks of a regular expression the code gives (a rule's pattern, a field's format): whether
 * the backtracking engine of JavaScript can take a time exponential in the text it runs on
 * (catastrophic backtracking, ReDoS). A pattern of the code runs on the callers' text, so one such
 * pattern lets a short input block the event loop.
 *
 * The check reads the expression and looks for the shapes that make a backtracking engine try
 * exponentially many ways (rule-226):
 * - a repeat (`*`, `+`, `{n,}`, or a count above 10) of something that can match nothing: `(a*)*`;
 * - a repeat whose part can end in a repeat that takes a character the part can also start with,
 *   so one text splits into the iterations in many ways: `(a+)+`, `(\w+\s?)*`, `((ab)+)+`;
 * - a repeat of alternatives that can start with the same character: `(a|ab)*`, `(\d|\w)+`;
 * - a backreference (`\1`, `\k<name>`), which no bound keeps linear.
 *
 * Everything else passes, the patterns of everyday code included: `^[a-z]+(-[a-z]+)*$`,
 * `^\d{1,3}(\.\d{1,3}){3}$`, `^[^@\s]+@[^@\s]+$`. Repeats next to each other that take the same
 * characters (`^\d+\d*$`) are polynomial, not exponential: they pass, and a length limit before
 * the pattern (`MaxLength`) bounds them. A Unicode property (`\p{L}`) and a class of the `v` flag
 * count as every character, so a check with them refuses rather than passes.
 */
export interface PatternSafety {
  /**
   * What makes the pattern unsafe on a backtracking engine, as a sentence for the developer;
   * `undefined` for a safe pattern. A text that is no regular expression is not judged here
   * (`undefined`); compiling it reports that.
   */
  problemOf(pattern: string | RegExp): string | undefined;
}

/** A repeat whose count can vary more than this is checked like an unbounded one. */
const LOOP_COUNT = 10;
/** The last code point without the `u` flag (UTF-16 code units) and with it. */
const MAX_UNIT = 0xffff;
const MAX_POINT = 0x10ffff;

/** A set of characters as sorted, disjoint, inclusive ranges. */
type Ranges = readonly (readonly [number, number])[];

type PatternNode =
  | { readonly kind: 'set'; readonly ranges: Ranges }
  | { readonly kind: 'seq'; readonly items: readonly PatternNode[] }
  | { readonly kind: 'alt'; readonly options: readonly PatternNode[] }
  | {
      readonly kind: 'rep';
      readonly body: PatternNode;
      readonly min: number;
      readonly max: number;
    }
  /** A zero-width part: `^`, `$`, `\b`, a lookaround (its body is checked on its own). */
  | { readonly kind: 'empty'; readonly inner?: PatternNode };

/** Reads the source of one expression into its parts. */
class PatternReader {
  private _at = 0;
  /** What the reader found that no check can bound (a backreference). */
  problem: string | undefined;
  private readonly _max: number;
  private readonly _isUnicode: boolean;
  private readonly _isSets: boolean;
  private readonly _isIgnoreCase: boolean;
  private readonly _isDotAll: boolean;

  constructor(
    private readonly _source: string,
    flags: string,
  ) {
    this._isSets = flags.includes('v');
    this._isUnicode = this._isSets || flags.includes('u');
    this._max = this._isUnicode ? MAX_POINT : MAX_UNIT;
    this._isIgnoreCase = flags.includes('i');
    this._isDotAll = flags.includes('s');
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
    for (let char = this._peek(); char !== undefined && char !== '|' && char !== ')';) {
      items.push(this._repeatOf(this._atom()));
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
    const char = this._source[this._at++] ?? '';
    switch (char) {
      case '^':
      case '$':
        return { kind: 'empty' };
      case '.':
        return this._set(
          this._isDotAll
            ? [[0, this._max]]
            : this._not([
                [10, 10],
                [13, 13],
                [0x2028, 0x2029],
              ]),
        );
      case '(':
        return this._group();
      case '[':
        return this._set(this._class());
      case '\\':
        return this._escape();
      default: {
        const code = this._pointAt(this._at - 1);
        return this._set([[code, code]]);
      }
    }
  }

  private _group(): PatternNode {
    let isLookaround = false;
    if (this._source.startsWith('?', this._at)) {
      const head = /^\?(?:<?[=!]|:|<[^>]+>|[ims-]+:)/.exec(this._source.slice(this._at));
      isLookaround = head !== null && /^\?<?[=!]/.test(head[0]);
      this._at += head?.[0].length ?? 1;
    }
    const body = this._alternatives();
    this._at++; // `)`
    return isLookaround ? { kind: 'empty', inner: body } : body;
  }

  private _escape(): PatternNode {
    const char = this._source[this._at] ?? '';
    if (char === 'b' || char === 'B') {
      this._at++;
      return { kind: 'empty' };
    }
    if (/[1-9]/.test(char) || (char === 'k' && this._source[this._at + 1] === '<')) {
      this.problem =
        'it has a backreference, which can take a time exponential in the text whatever its bounds';
    }
    return this._set(this._escapedSet());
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
        // A Unicode property counts as every character: a check with it refuses, never passes.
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
      // The set operations of the `v` flag: every character, so a check with it refuses.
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
    let isFirst = true;
    while (this._at < this._source.length && (this._peek() !== ']' || isFirst)) {
      isFirst = false;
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

  private _set(ranges: Ranges): PatternNode {
    return { kind: 'set', ranges: this._isIgnoreCase ? this._folded(ranges) : ranges };
  }

  /** The set with the other case of every ASCII letter in it. */
  private _folded(ranges: Ranges): Ranges {
    const extra: [number, number][] = [];
    for (const [low, high] of ranges) {
      for (const [from, to, shift] of [
        [65, 90, 32],
        [97, 122, -32],
      ] as const) {
        const start = Math.max(low, from);
        const end = Math.min(high, to);
        if (start <= end) {
          extra.push([start + shift, end + shift]);
        }
      }
    }
    return this._normal([...ranges, ...extra]);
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
    const reader = new PatternReader(source, flags);
    const tree = reader.read();
    return reader.problem ?? this._walk(tree);
  }

  /** Checks every repeat of the tree; the first problem found. */
  private _walk(node: PatternNode): string | undefined {
    switch (node.kind) {
      case 'seq':
        return this._firstProblemOf(node.items);
      case 'alt':
        return this._firstProblemOf(node.options);
      case 'empty':
        return node.inner === undefined ? undefined : this._walk(node.inner);
      case 'rep':
        return (
          this._walk(node.body) ?? (this._isLoop(node) ? this._loopProblemOf(node.body) : undefined)
        );
      case 'set':
        return undefined;
    }
  }

  private _firstProblemOf(nodes: readonly PatternNode[]): string | undefined {
    for (const node of nodes) {
      const problem = this._walk(node);
      if (problem !== undefined) {
        return problem;
      }
    }
    return undefined;
  }

  private _isLoop(node: PatternNode & { kind: 'rep' }): boolean {
    return node.max === Infinity || node.max - node.min > LOOP_COUNT;
  }

  private _loopProblemOf(body: PatternNode): string | undefined {
    if (this._isNullable(body)) {
      return 'a repeat of it can match nothing, so a text splits into its iterations in many ways';
    }
    const first = this._firstOf(body);
    for (const tail of this._tailsOf(body)) {
      if (this._overlaps(this._firstOf(tail.body), first)) {
        return 'a repeat of it ends in a repeat of the same characters (nested repeats, as in (a+)+), so a text splits into the iterations in exponentially many ways';
      }
    }
    const options = this._optionsOf(body);
    for (let index = 0; index < options.length; index++) {
      for (let other = index + 1; other < options.length; other++) {
        const one = options[index];
        const two = options[other];
        if (
          one !== undefined &&
          two !== undefined &&
          this._overlaps(this._firstOf(one), this._firstOf(two))
        ) {
          return 'a repeat of it has alternatives that start with the same character (as in (a|ab)*), so a text splits into them in exponentially many ways';
        }
      }
    }
    return undefined;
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
        return this._isLoop(node) ? [node, ...this._tailsOf(node.body)] : this._tailsOf(node.body);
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
        return [];
    }
  }

  private _isNullable(node: PatternNode): boolean {
    switch (node.kind) {
      case 'set':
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

  private _overlaps(one: Ranges, two: Ranges): boolean {
    return one.some(([low, high]) => two.some(([from, to]) => low <= to && from <= high));
  }
}

/** The check of the patterns of the code (rule-226). */
export const patternSafety: PatternSafety = new PatternSafetyImpl();

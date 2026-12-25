import type { Ranges } from './pattern-ambiguity.ts';

/** The characters that the `i` flag of a regular expression takes for each other. */
export interface PatternCase {
  /**
   * The other cases of every character of `ranges`. Without the `u` flag (`isUnicode`) a character
   * beyond ASCII never equals one of ASCII; with it `k` equals the Kelvin sign.
   */
  partnersOf(ranges: Ranges, isUnicode: boolean): Ranges;
}

/** The last code point that has another case, a little above the Adlam letters. */
const LAST_CASED = 0x1e943;
const LAST_ASCII = 0x7f;
/** A range up to this size is asked character by character, a larger one through the table. */
const SMALL_RANGE = 256;

/** Pairs of Unicode's simple case folding that the case methods of a string do not give. */
const EXTRA: readonly (readonly [number, number])[] = [
  [0x390, 0x1fd3],
  [0x3b0, 0x1fe3],
  [0xfb05, 0xfb06],
];
/** The dotless i has a capital of its own in the case methods only. */
const DOTLESS_I = 0x131;

class PatternCaseImpl implements PatternCase {
  /** The characters with other cases, with them; made at the first question beyond ASCII. */
  private _others: ReadonlyMap<number, readonly number[]> | undefined;

  partnersOf(ranges: Ranges, isUnicode: boolean): Ranges {
    const found: [number, number][] = [];
    for (const [low, high] of ranges) {
      this._ascii(low, high, isUnicode, found);
      if (high > LAST_ASCII) {
        this._beyond(Math.max(low, LAST_ASCII + 1), high, isUnicode, found);
      }
    }
    return found;
  }

  private _ascii(low: number, high: number, isUnicode: boolean, found: [number, number][]): void {
    for (const [from, to, shift] of [
      [0x41, 0x5a, 0x20],
      [0x61, 0x7a, -0x20],
    ] as const) {
      const start = Math.max(low, from);
      const end = Math.min(high, to);
      if (start > end) {
        continue;
      }
      found.push([start + shift, end + shift]);
      if (isUnicode) {
        // The Kelvin sign and the long s.
        for (const [letter, other] of [
          [0x6b, 0x212a],
          [0x73, 0x17f],
        ] as const) {
          const same = from === 0x41 ? letter - 0x20 : letter;
          if (start <= same && same <= end) {
            found.push([other, other]);
          }
        }
      }
    }
  }

  private _beyond(low: number, high: number, isUnicode: boolean, found: [number, number][]): void {
    const others = (this._others ??= this._table());
    const add = (code: number): void => {
      for (const other of others.get(code) ?? []) {
        if (isUnicode || other > LAST_ASCII) {
          found.push([other, other]);
        }
      }
    };
    if (high - low < SMALL_RANGE) {
      for (let code = low; code <= high; code++) {
        add(code);
      }
      return;
    }
    for (const code of others.keys()) {
      if (low <= code && code <= high) {
        add(code);
      }
    }
  }

  private _table(): ReadonlyMap<number, readonly number[]> {
    const groups = new Map<number, number[]>();
    const join = (key: number, code: number): void => {
      const group = groups.get(key);
      if (group === undefined) {
        groups.set(key, [code]);
      } else if (!group.includes(code)) {
        group.push(code);
      }
    };
    for (let code = 0; code <= LAST_CASED; code++) {
      const key = code === DOTLESS_I ? code : this._lower(this._upper(code));
      if (key !== code) {
        join(key, key);
        join(key, code);
      }
    }
    for (const [one, two] of EXTRA) {
      join(one, one);
      join(one, two);
    }
    const others = new Map<number, readonly number[]>();
    for (const group of groups.values()) {
      for (const code of group) {
        others.set(
          code,
          group.filter((c) => c !== code),
        );
      }
    }
    return others;
  }

  private _upper(code: number): number {
    return this._single(String.fromCodePoint(code).toUpperCase(), code);
  }

  private _lower(code: number): number {
    return this._single(String.fromCodePoint(code).toLowerCase(), code);
  }

  /** The one character of `text`, or `code` when the case has several (`ß` → `SS`). */
  private _single(text: string, code: number): number {
    const point = text.codePointAt(0) ?? code;
    return text.length === (point > 0xffff ? 2 : 1) ? point : code;
  }
}

/** The other cases of characters, for the `i` flag. */
export const patternCase: PatternCase = new PatternCaseImpl();

/**
 * Matches names (logger names, error FQNs, ...) against patterns, one rule for every package
 * that picks by name (`LOG_LEVELS` of `@leyyo/log-levels`, the watched errors of `@leyyo/app-hub`,
 * `ERROR_INCLUDE` / `ERROR_EXCLUDE` of `@leyyo/error`). A pattern is one of:
 *
 * - a name: matches only that name (`velo.shop.Order`);
 * - a prefix ending with `.*`: matches the prefix itself and every name below it, over whole
 *   parts (`velo.shop.*` matches `velo.shop` and `velo.shop.Order`, never `velo.shopping`);
 * - `*`: matches every name.
 *
 * The most specific match decides: the name itself beats every prefix, a longer prefix a shorter
 * one, and `*` comes last.
 */
export interface NameMatcher {
  /**
   * How specific `pattern` is for `name`: the name itself `name.length + 1`, a `prefix.*` the
   * length of its prefix, `*` 0; -1 when it does not match. A larger rank is a more specific
   * match.
   */
  rank(pattern: string, name: string): number;
  /** Whether a pattern matches `name`. */
  matches(pattern: string, name: string): boolean;
  /** Whether one of the patterns matches `name`. */
  matchesAny(patterns: Iterable<string>, name: string): boolean;
  /**
   * The item whose pattern (`patternOf`) matches `name` most specifically; the first of the items
   * wins a tie. `undefined` when none matches.
   */
  best<T>(items: Iterable<T>, name: string, patternOf: (item: T) => string): T | undefined;
  /**
   * Whether `name` is chosen by an include and an exclude list: the most specific match decides,
   * an exclusion winning a tie (the same pattern in both lists); no match is not chosen.
   */
  isChosen(name: string, include: Iterable<string>, exclude: Iterable<string>): boolean;
}

class NameMatcherImpl implements NameMatcher {
  rank(pattern: string, name: string): number {
    if (pattern === name) {
      return name.length + 1;
    }
    if (pattern === '*') {
      return 0;
    }
    if (pattern.endsWith('.*')) {
      const base = pattern.slice(0, -2);
      if (base.length > 0 && (name === base || name.startsWith(`${base}.`))) {
        return base.length;
      }
    }
    return -1;
  }

  matches(pattern: string, name: string): boolean {
    return this.rank(pattern, name) >= 0;
  }

  matchesAny(patterns: Iterable<string>, name: string): boolean {
    for (const pattern of patterns) {
      if (this.rank(pattern, name) >= 0) {
        return true;
      }
    }
    return false;
  }

  best<T>(items: Iterable<T>, name: string, patternOf: (item: T) => string): T | undefined {
    let best: T | undefined;
    let bestRank = -1;
    for (const item of items) {
      const rank = this.rank(patternOf(item), name);
      if (rank > bestRank) {
        best = item;
        bestRank = rank;
      }
    }
    return best;
  }

  isChosen(name: string, include: Iterable<string>, exclude: Iterable<string>): boolean {
    let bestRank = -1;
    for (const pattern of include) {
      bestRank = Math.max(bestRank, this.rank(pattern, name));
    }
    if (bestRank < 0) {
      return false;
    }
    for (const pattern of exclude) {
      if (this.rank(pattern, name) >= bestRank) {
        return false;
      }
    }
    return true;
  }
}

/** The one name-pattern matcher of leyyo: a name, `prefix.*` or `*`, the most specific wins. */
export const nameMatcher: NameMatcher = new NameMatcherImpl();

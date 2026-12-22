/** One part of a route path, between two slashes. */
export type RoutePathPart =
  | {
      /** A fixed text: `orders`. */
      readonly kind: 'fixed';
      readonly text: string;
    }
  | {
      /** A parameter of one part: `:orderId`, or `:orderId(\d+)` with the pattern it must match. */
      readonly kind: 'param';
      readonly name: string;
      /** The source of the pattern, matched against the whole decoded value; without one any value. */
      readonly pattern?: string;
    }
  | {
      /** The rest of the path, one part or more: `*path`. Only the last part of a path is one. */
      readonly kind: 'wildcard';
      readonly name: string;
    }
  | {
      /** A part with a `:` that is no whole parameter (`:name.ext`); the server closes such a route. */
      readonly kind: 'partial';
      readonly text: string;
    };

/** Reads route paths: the one place that knows their syntax, for servers, clients and documents. */
export interface RoutePath {
  /**
   * The parts of a path, in order; empty parts (a leading, trailing or doubled slash) are left
   * out. A part that is no valid syntax comes back as `fixed`; `problemOf` says what is wrong.
   */
  parse(path: string): readonly RoutePathPart[];
  /** Why a path is not a route path, in a few words; `undefined` for a sound one. */
  problemOf(path: string): string | undefined;
  /**
   * The path without its patterns: `/orders/:orderId(\d+)` → `/orders/:orderId`. The form for
   * labels and logs, and the path of a route that has no pattern.
   */
  plain(path: string): string;
  /** The compiled pattern of a `param` part, anchored at both ends; `undefined` without one. */
  patternOf(part: RoutePathPart): RegExp | undefined;
}

const NAME = '[A-Za-z_][A-Za-z0-9_]*';
const FIXED = /^[A-Za-z0-9._~-]+$/;
const PLAIN_PARAM = new RegExp(`^:(${NAME})$`);
/** A parameter with a pattern: no slash, no group, no whitespace inside the parentheses. */
const PATTERN_PARAM = new RegExp(`^:(${NAME})\\(([^/()\\s]+)\\)$`);
const WILDCARD = new RegExp(`^\\*(${NAME})$`);
/** The characters a part may have at all, before its kind is read. */
const PART = /^[A-Za-z0-9._~:-]+$/;
const MAX_PATTERN_LENGTH = 100;

class RoutePathImpl implements RoutePath {
  private readonly _compiled = new Map<string, RegExp>();

  parse(path: string): readonly RoutePathPart[] {
    return path
      .split('/')
      .filter((i) => i !== '')
      .map((i) => this._partOf(i));
  }

  problemOf(path: string): string | undefined {
    if (path === '') {
      return undefined;
    }
    if (!path.startsWith('/')) {
      return 'it does not start with a slash';
    }
    const texts = path.split('/').slice(1);
    // One trailing slash is allowed.
    if (texts.at(-1) === '') {
      texts.pop();
    }
    for (const [index, text] of texts.entries()) {
      const problem = this._problemOfPart(text, index === texts.length - 1);
      if (problem !== undefined) {
        return problem;
      }
    }
    return undefined;
  }

  plain(path: string): string {
    return path
      .split('/')
      .map((i) => {
        const found = PATTERN_PARAM.exec(i);
        return found === null ? i : `:${found[1] ?? ''}`;
      })
      .join('/');
  }

  patternOf(part: RoutePathPart): RegExp | undefined {
    if (part.kind !== 'param' || part.pattern === undefined) {
      return undefined;
    }
    let compiled = this._compiled.get(part.pattern);
    if (compiled === undefined) {
      compiled = new RegExp(`^(?:${part.pattern})$`);
      this._compiled.set(part.pattern, compiled);
    }
    return compiled;
  }

  private _partOf(text: string): RoutePathPart {
    const plain = PLAIN_PARAM.exec(text);
    if (plain !== null) {
      return { kind: 'param', name: plain[1] ?? '' };
    }
    const withPattern = PATTERN_PARAM.exec(text);
    if (withPattern !== null) {
      return { kind: 'param', name: withPattern[1] ?? '', pattern: withPattern[2] ?? '' };
    }
    const wildcard = WILDCARD.exec(text);
    if (wildcard !== null) {
      return { kind: 'wildcard', name: wildcard[1] ?? '' };
    }
    return text.includes(':') ? { kind: 'partial', text } : { kind: 'fixed', text };
  }

  private _problemOfPart(text: string, isLast: boolean): string | undefined {
    if (text === '') {
      return 'it has an empty part';
    }
    if (WILDCARD.test(text)) {
      return isLast ? undefined : `the wildcard ${text} is not its last part`;
    }
    if (text.startsWith('*')) {
      return `the wildcard ${text} needs a name of letters, digits and _: *path`;
    }
    const withPattern = PATTERN_PARAM.exec(text);
    if (withPattern !== null) {
      return this._problemOfPattern(withPattern[2] ?? '');
    }
    if (text.includes('(') || text.includes(')')) {
      return `the part ${text} is no parameter with a pattern: :name(pattern), the pattern without slash, space or group`;
    }
    return PART.test(text) || FIXED.test(text)
      ? undefined
      : `the part ${text} has other characters than URL-safe ones`;
  }

  /** A pattern runs on what a client sends: short, no backreference, and it must compile. */
  private _problemOfPattern(pattern: string): string | undefined {
    if (pattern.length > MAX_PATTERN_LENGTH) {
      return `the pattern ${pattern} is longer than ${String(MAX_PATTERN_LENGTH)} characters`;
    }
    if (/\\[1-9]/.test(pattern) || pattern.includes('\\k')) {
      return `the pattern ${pattern} has a backreference`;
    }
    try {
      new RegExp(`^(?:${pattern})$`);
    } catch {
      return `the pattern ${pattern} is no regular expression`;
    }
    return undefined;
  }
}

/** Reads route paths. */
export const routePath: RoutePath = new RoutePathImpl();

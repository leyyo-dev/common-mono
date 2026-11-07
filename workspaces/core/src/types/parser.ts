import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import {
  arrayType,
  intersectionType,
  literalType,
  refType,
  tupleType,
  unionType,
  type TypeNode,
} from './node.ts';

/** A type expression could not be parsed. `column` is 1-based. */
@ErrorDef({
  status: 400,
  message: 'Invalid type expression at column {{column}}: {{reason}}',
})
export class TypeSyntaxError extends BaseError {
  /**
   * Creates the error.
   * @param expression The whole type expression.
   * @param column 1-based column of the problem.
   * @param reason What was expected or found.
   */
  constructor(expression: string, column: number, reason: string) {
    super({ expression, column, reason });
  }
}

type TokenKind = 'name' | 'string' | 'number' | 'punct' | 'end';

interface Token {
  readonly kind: TokenKind;
  readonly text: string;
  /** 0-based offset in the expression. */
  readonly start: number;
}

const PUNCTUATION = new Set(['<', '>', '[', ']', '(', ')', ',', '|', '&']);
const NAME_START = /[A-Za-z_$]/;
const NAME_PART = /[\w$]/;
const DIGIT = /\d/;

/** Splits a type expression into tokens. */
function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  const fail = (at: number, reason: string): never => {
    throw new TypeSyntaxError(expression, at + 1, reason);
  };
  while (index < expression.length) {
    const char = expression.charAt(index);
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    const start = index;
    if (PUNCTUATION.has(char)) {
      tokens.push({ kind: 'punct', text: char, start });
      index += 1;
    } else if (NAME_START.test(char)) {
      // Dotted names are FQNs, e.g. `com.yelmer.Language`.
      while (
        index < expression.length &&
        (NAME_PART.test(expression.charAt(index)) ||
          (expression.charAt(index) === '.' && NAME_START.test(expression.charAt(index + 1))))
      ) {
        index += 1;
      }
      tokens.push({ kind: 'name', text: expression.slice(start, index), start });
    } else if (char === '-' || DIGIT.test(char)) {
      index += 1;
      while (index < expression.length && /[\d.]/.test(expression.charAt(index))) {
        index += 1;
      }
      const text = expression.slice(start, index);
      if (!/^-?\d+(\.\d+)?$/.test(text)) {
        fail(start, `invalid number "${text}"`);
      }
      tokens.push({ kind: 'number', text, start });
    } else if (char === "'" || char === '"') {
      index += 1;
      let text = '';
      while (index < expression.length && expression.charAt(index) !== char) {
        if (expression.charAt(index) === '\\') {
          index += 1;
        }
        text += expression.charAt(index);
        index += 1;
      }
      if (index >= expression.length) {
        fail(start, 'unterminated string');
      }
      index += 1;
      tokens.push({ kind: 'string', text, start });
    } else {
      fail(start, `unexpected character "${char}"`);
    }
  }
  tokens.push({ kind: 'end', text: '', start: expression.length });
  return tokens;
}

/** Binding power of the infix operators; higher binds tighter (as in TypeScript). */
const INFIX_POWER: Readonly<Record<string, number>> = { '|': 1, '&': 2 };
/** `T[]` binds tighter than both. */
const POSTFIX_POWER = 3;

/** Pratt parser over the tokens of one expression. */
class Parser {
  private readonly _expression: string;
  private readonly _tokens: Token[];
  private readonly _end: Token;
  private _position = 0;

  constructor(expression: string) {
    this._expression = expression;
    this._tokens = tokenize(expression);
    this._end = { kind: 'end', text: '', start: expression.length };
  }

  parse(): TypeNode {
    if (this._peek().kind === 'end') {
      this._fail(this._peek(), 'empty type expression');
    }
    const node = this._parseExpression(0);
    const next = this._peek();
    if (next.kind !== 'end') {
      this._fail(next, `unexpected "${next.text}"`);
    }
    return node;
  }

  private _peek(): Token {
    return this._tokens[this._position] ?? this._end;
  }

  private _next(): Token {
    const token = this._peek();
    this._position += 1;
    return token;
  }

  private _isPunct(text: string): boolean {
    const token = this._peek();
    return token.kind === 'punct' && token.text === text;
  }

  private _expect(text: string): void {
    const token = this._peek();
    if (token.kind !== 'punct' || token.text !== text) {
      this._fail(token, `expected "${text}" but found ${describe(token)}`);
    }
    this._position += 1;
  }

  private _fail(token: Token, reason: string): never {
    throw new TypeSyntaxError(this._expression, token.start + 1, reason);
  }

  private _parseExpression(minPower: number): TypeNode {
    let left = this._parsePrefix();
    for (;;) {
      const token = this._peek();
      if (token.kind !== 'punct') {
        return left;
      }
      if (token.text === '[' && POSTFIX_POWER > minPower) {
        this._next();
        this._expect(']');
        left = arrayType(left);
        continue;
      }
      const power = INFIX_POWER[token.text];
      if (power === undefined || power <= minPower) {
        return left;
      }
      // Collect a whole run of the same operator into one flat node.
      const items = [left];
      while (this._isPunct(token.text)) {
        this._next();
        items.push(this._parseExpression(power));
      }
      left = token.text === '|' ? unionType(...items) : intersectionType(...items);
    }
  }

  private _parsePrefix(): TypeNode {
    const token = this._next();
    switch (token.kind) {
      case 'name':
        return this._parseName(token);
      case 'string':
        return literalType(token.text);
      case 'number':
        return literalType(Number(token.text));
      case 'punct':
        return this._parsePunct(token);
      case 'end':
        return this._fail(token, 'unexpected end of the expression');
    }
  }

  private _parseName(token: Token): TypeNode {
    switch (token.text) {
      case 'true':
        return literalType(true);
      case 'false':
        return literalType(false);
      case 'null':
        return literalType(null);
    }
    if (!this._isPunct('<')) {
      return refType(token.text);
    }
    this._next();
    const args = [this._parseExpression(0)];
    while (this._isPunct(',')) {
      this._next();
      args.push(this._parseExpression(0));
    }
    this._expect('>');
    return refType(token.text, ...args);
  }

  private _parsePunct(token: Token): TypeNode {
    switch (token.text) {
      case '(': {
        const inner = this._parseExpression(0);
        this._expect(')');
        return inner;
      }
      case '[': {
        const items: TypeNode[] = [];
        if (!this._isPunct(']')) {
          items.push(this._parseExpression(0));
          while (this._isPunct(',')) {
            this._next();
            items.push(this._parseExpression(0));
          }
        }
        this._expect(']');
        return tupleType(...items);
      }
      case '|':
      case '&':
        // A leading operator is allowed, as in TypeScript: `| 'a' | 'b'`.
        return this._parseExpression(INFIX_POWER[token.text] ?? 0);
      default:
        return this._fail(token, `unexpected "${token.text}"`);
    }
  }
}

function describe(token: Token): string {
  return token.kind === 'end' ? 'the end' : `"${token.text}"`;
}

const cache = new Map<string, TypeNode>();
const CACHE_LIMIT = 1000;

/**
 * Parses a type expression into a tree, e.g. `Map<Language, Record<string, number>>`.
 * Supports names (also dotted FQNs), generics, `T[]`, tuples, parentheses, `|`, `&` and literals
 * (`'a'`, `1`, `true`, `null`) with TypeScript's precedence. Results are cached and frozen.
 * @throws {TypeSyntaxError} With the 1-based column of the problem.
 */
export function parseType(expression: string): TypeNode {
  const cached = cache.get(expression);
  if (cached !== undefined) {
    return cached;
  }
  const node = new Parser(expression).parse();
  if (cache.size >= CACHE_LIMIT) {
    cache.clear();
  }
  cache.set(expression, node);
  return node;
}

import {
  arrayType,
  intersectionType,
  literalType,
  refType,
  tupleType,
  unionType,
  type TypeNode,
} from './node.ts';
import { TypeSyntaxError } from './type-syntax.error.ts';

type TokenKind = 'name' | 'string' | 'number' | 'punct' | 'end';

interface Token {
  readonly kind: TokenKind;
  readonly text: string;
  /** 0-based offset in the expression. */
  readonly start: number;
}

const PUNCTUATION = new Set(['<', '>', '[', ']', '(', ')', ',', '|', '&', '{', '}', ':']);
const NAME_START = /[A-Za-z_$]/;
/** A dash too, as in every FQN (`isValidFqn`): `velo.pay.cash-accounts.CashAccountRef`. */
const NAME_PART = /[\w$-]/;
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

/** A value of the options of a format, as JSON holds it. */
type OptionsValue =
  | string
  | number
  | boolean
  | null
  | readonly OptionsValue[]
  | { readonly [key: string]: OptionsValue };

/** The type of a field and the options of its format (`leyyo.core.Integer<{ default: 2 }>`). */
export interface FieldTypeExpression {
  /** The type, without the options: `leyyo.core.Integer`. */
  readonly node: TypeNode;
  /** The options of the format, as a type record of `leyyo extract` holds them; `undefined` without. */
  readonly options: Readonly<Record<string, OptionsValue>> | undefined;
}

/** Where an object argument was written: the named type that took it and its token. */
interface OptionsUse {
  readonly owner: TypeNode;
  readonly token: Token;
  readonly value: Readonly<Record<string, OptionsValue>>;
}

/** Most levels of an options value; deeper ones are refused. */
const MAX_OPTIONS_DEPTH = 16;

/** Pratt parser over the tokens of one expression. */
class Parser {
  private readonly _expression: string;
  private readonly _tokens: Token[];
  private readonly _end: Token;
  private _position = 0;
  /** The object arguments met, checked once the whole expression is read. */
  private readonly _options: OptionsUse[] = [];

  constructor(expression: string) {
    this._expression = expression;
    this._tokens = tokenize(expression);
    this._end = { kind: 'end', text: '', start: expression.length };
  }

  parse(): TypeNode {
    const node = this._parseWhole();
    const [use] = this._options;
    if (use !== undefined) {
      this._fail(
        use.token,
        'an object argument is the options of a format; only @Field and the type records take it',
      );
    }
    return node;
  }

  /** The expression with the options of its format: an object argument of the whole type only. */
  parseField(): FieldTypeExpression {
    const node = this._parseWhole();
    const misplaced = this._options.find((u) => u.owner !== node);
    if (misplaced !== undefined) {
      this._fail(
        misplaced.token,
        'an object argument is taken only as the options of the whole type, as in leyyo.core.Integer<{ default: 2 }>',
      );
    }
    return { node, options: this._options[0]?.value };
  }

  private _parseWhole(): TypeNode {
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
    if (this._isPunct('{')) {
      // The options of a format (`Integer<{ default: 2 }>`): its only argument, as JSON holds it.
      const start = this._peek();
      const value = this._parseObject(0);
      if (!this._isPunct('>')) {
        this._fail(this._peek(), 'the options of a format are its only argument');
      }
      this._next();
      const owner = refType(token.text);
      this._options.push({ owner, token: start, value });
      return owner;
    }
    const args = [this._parseExpression(0)];
    while (this._isPunct(',')) {
      this._next();
      args.push(this._parseExpression(0));
    }
    this._expect('>');
    return refType(token.text, ...args);
  }

  /** An options value: an object, an array, a string, a number, `true`, `false` or `null`. */
  private _parseValue(depth: number): OptionsValue {
    if (this._isPunct('{')) {
      return this._parseObject(depth + 1);
    }
    const token = this._next();
    if (token.kind === 'punct' && token.text === '[') {
      if (depth + 1 > MAX_OPTIONS_DEPTH) {
        this._fail(token, `options nested deeper than ${String(MAX_OPTIONS_DEPTH)} levels`);
      }
      const items: OptionsValue[] = [];
      while (!this._isPunct(']')) {
        items.push(this._parseValue(depth + 1));
        if (!this._isPunct(',')) {
          break;
        }
        this._next();
      }
      this._expect(']');
      return items;
    }
    switch (token.kind) {
      case 'string':
        return token.text;
      case 'number':
        return Number(token.text);
      case 'name':
        if (token.text === 'true' || token.text === 'false') {
          return token.text === 'true';
        }
        if (token.text === 'null') {
          return null;
        }
        return this._fail(
          token,
          `an option value is a string, a number, true, false, null, an object or an array, not "${token.text}"`,
        );
      case 'punct':
      case 'end':
        return this._fail(token, `expected an option value but found ${describe(token)}`);
    }
  }

  /** An object of options, `{ min: 1, 'max': 9, }`; its keys are names or strings, each once. */
  private _parseObject(depth: number): Readonly<Record<string, OptionsValue>> {
    const open = this._peek();
    this._expect('{');
    if (depth > MAX_OPTIONS_DEPTH) {
      this._fail(open, `options nested deeper than ${String(MAX_OPTIONS_DEPTH)} levels`);
    }
    const value: Record<string, OptionsValue> = {};
    while (!this._isPunct('}')) {
      const key = this._next();
      if ((key.kind !== 'name' || key.text.includes('.')) && key.kind !== 'string') {
        this._fail(key, `expected an option name but found ${describe(key)}`);
      }
      if (Object.hasOwn(value, key.text)) {
        this._fail(key, `the option "${key.text}" is written twice`);
      }
      this._expect(':');
      // An own property even for `__proto__`: an assignment would swap the prototype.
      Object.defineProperty(value, key.text, {
        value: this._parseValue(depth),
        enumerable: true,
        writable: true,
        configurable: true,
      });
      if (!this._isPunct(',')) {
        break;
      }
      this._next();
    }
    this._expect('}');
    return value;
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
 * The field expressions without options, as `cache` keeps the plain ones: a `@Field` is parsed as
 * its class is defined and again when the fields of the class are built, and the same few
 * expressions (`leyyo.core.PlainText`) are on most fields (server-533).
 */
const fieldCache = new Map<string, FieldTypeExpression>();

/**
 * Parses a type expression into a tree, e.g. `Map<Language, Record<string, number>>`.
 * Supports names (also dotted FQNs), generics, `T[]`, tuples, parentheses, `|`, `&` and literals
 * (`'a'`, `1`, `true`, `null`) with TypeScript's precedence. Results are cached and frozen. An
 * object argument (the options of a format) is refused here; `parseFieldType` takes it.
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

/**
 * Parses the type expression of a `@Field`: the type, and the options of its format when the
 * whole type is a named type with an object argument, `leyyo.core.Integer<{ min: 1, default: 2 }>`
 * gives `leyyo.core.Integer` and `{ min: 1, default: 2 }`, as a type record of `leyyo extract` holds
 * the interface form `Integer<{ min: 1, default: 2 }>`. The values are strings, numbers, `true`,
 * `false`, `null`, objects and arrays; the keys are names or strings.
 * @throws {TypeSyntaxError} With the 1-based column of the problem; also for an object argument
 * anywhere but the whole type (`List<Integer<{ min: 1 }>>`, `Integer<{ min: 1 }> | undefined`).
 * @internal
 */
export function parseFieldType(expression: string): FieldTypeExpression {
  const cached = fieldCache.get(expression);
  if (cached !== undefined) {
    return cached;
  }
  const parsed = new Parser(expression).parseField();
  if (parsed.options !== undefined) {
    // The options are an object of the caller's: parsed again each time.
    return parsed;
  }
  const kept = Object.freeze(parsed);
  if (fieldCache.size >= CACHE_LIMIT) {
    fieldCache.clear();
  }
  fieldCache.set(expression, kept);
  return kept;
}

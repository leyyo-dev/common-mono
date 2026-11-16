import { AssertionError } from 'node:assert';
import { Buffer } from 'node:buffer';

/** A value inside `expected` that matches by a rule instead of by equality (`testMatch.anyOf`, ...). */
export interface TestMatcher {
  /** Whether `actual` matches; `isPartial` inside `like`, where nested objects match partially. */
  matches(actual: unknown, isPartial: boolean): boolean;
  /** How the matcher reads in a failure message. */
  readonly description: string;
}

/**
 * Comparisons of `node:assert` style for what `node:assert` has no form of: equality that ignores
 * prototypes (Vitest's `toEqual`), a partial match that also reads errors by their fields (Vitest's
 * `toMatchObject`), and matchers used inside an expected value. Every check throws an
 * `AssertionError` with the path of the first difference, as `node:assert` does.
 */
export interface TestMatch {
  /**
   * Deep equality without prototypes: a class instance equals a plain object or array with the
   * same fields, keys holding `undefined` are left out, dates compare by time, maps and sets by
   * their entries in any order, errors by their name and message, typed arrays (a `Buffer` too)
   * by their elements and `DataView`s by their bytes. Matchers may stand anywhere in `expected`.
   */
  same(actual: unknown, expected: unknown, message?: string): void;
  /**
   * A partial match: every key of an object in `expected` must match the value at that key of
   * `actual` (read as a property, so getters and an error's `message`, `name`, `code`, `params`
   * count); arrays must have the same length and match item by item; anything else compares like
   * `same`. Matchers may stand anywhere in `expected`.
   */
  like(actual: unknown, expected: unknown, message?: string): void;
  /**
   * A check for `assert.throws(fn, check)` and `assert.rejects(p, check)`: it answers `true` when
   * the error matches `expected` as in `like`, and throws an `AssertionError` otherwise.
   */
  error(expected: object): (error: unknown) => true;
  /** A matcher of any value made by `type` (`instanceof`), or of that primitive type. */
  anyOf(type: abstract new (...args: never[]) => unknown): TestMatcher;
  /** A matcher of a string that matches `pattern`, or contains it when it is a string. */
  text(pattern: RegExp | string): TestMatcher;
  /**
   * A matcher of an array that has every one of `items`, in any order: each matched as in `same`,
   * or as in `like` when the matcher stands inside `like` (Vitest's `arrayContaining` of
   * `objectContaining`).
   */
  someOf(items: readonly unknown[]): TestMatcher;
}

const MATCHER: unique symbol = Symbol('leyyo.core.testing.matcher');

interface Marked extends TestMatcher {
  readonly [MATCHER]: true;
}

/** The most levels a comparison goes into before it gives up (cycles, very deep values). */
const MAX_DEPTH = 64;

class TestMatchImpl implements TestMatch {
  same(actual: unknown, expected: unknown, message?: string): void {
    const problem = this._compare(actual, expected, '', false, 0);
    if (problem !== undefined) {
      this._fail(actual, expected, problem, message, 'same');
    }
  }

  like(actual: unknown, expected: unknown, message?: string): void {
    const problem = this._compare(actual, expected, '', true, 0);
    if (problem !== undefined) {
      this._fail(actual, expected, problem, message, 'like');
    }
  }

  error(expected: object): (error: unknown) => true {
    return (error: unknown): true => {
      this.like(error, expected, 'the error does not match');
      return true;
    };
  }

  anyOf(type: abstract new (...args: never[]) => unknown): TestMatcher {
    const primitive = this._primitiveOf(type);
    return this._marker(`anyOf(${type.name})`, (actual) =>
      primitive === undefined
        ? actual instanceof type
        : typeof actual === primitive || actual instanceof type,
    );
  }

  text(pattern: RegExp | string): TestMatcher {
    return this._marker(
      `text(${String(pattern)})`,
      (actual) =>
        typeof actual === 'string' &&
        (typeof pattern === 'string' ? actual.includes(pattern) : new RegExp(pattern).test(actual)),
    );
  }

  someOf(items: readonly unknown[]): TestMatcher {
    return this._marker(`someOf(${String(items.length)} items)`, (actual, isPartial) =>
      Array.isArray(actual)
        ? items.every((item) =>
            actual.some((a) => this._compare(a, item, '', isPartial, 0) === undefined),
          )
        : false,
    );
  }

  private _marker(
    description: string,
    matches: (actual: unknown, isPartial: boolean) => boolean,
  ): TestMatcher {
    const marker: Marked = { [MATCHER]: true, description, matches };
    return marker;
  }

  private _isMarker(value: unknown): value is Marked {
    return typeof value === 'object' && value !== null && MATCHER in value;
  }

  private _primitiveOf(type: unknown): string | undefined {
    if (type === String) return 'string';
    if (type === Number) return 'number';
    if (type === Boolean) return 'boolean';
    if (type === BigInt) return 'bigint';
    if (type === Symbol) return 'symbol';
    if (type === Function) return 'function';
    return undefined;
  }

  /** The first difference as a path and a reason, or `undefined` when they match. */
  private _compare(
    actual: unknown,
    expected: unknown,
    path: string,
    isPartial: boolean,
    depth: number,
  ): string | undefined {
    const at = path === '' ? '(root)' : path;
    if (this._isMarker(expected)) {
      return expected.matches(actual, isPartial)
        ? undefined
        : `${at}: expected ${expected.description}`;
    }
    if (Object.is(actual, expected)) {
      return undefined;
    }
    if (depth > MAX_DEPTH) {
      return `${at}: deeper than ${String(MAX_DEPTH)} levels`;
    }
    if (typeof expected !== 'object' || expected === null) {
      return `${at}: ${this._show(actual)} is not ${this._show(expected)}`;
    }
    if (typeof actual !== 'object' || actual === null) {
      return `${at}: ${this._show(actual)} is not an object`;
    }
    if (expected instanceof Date) {
      return actual instanceof Date && actual.getTime() === expected.getTime()
        ? undefined
        : `${at}: ${this._show(actual)} is not the date ${expected.toISOString()}`;
    }
    if (expected instanceof RegExp) {
      return actual instanceof RegExp && String(actual) === String(expected)
        ? undefined
        : `${at}: ${this._show(actual)} is not ${String(expected)}`;
    }
    if (expected instanceof Map || expected instanceof Set) {
      return this._compareUnordered(actual, expected, at, depth);
    }
    if (ArrayBuffer.isView(expected) && ArrayBuffer.isView(actual)) {
      return this._compareViews(actual, expected, path, isPartial);
    }
    if (Array.isArray(expected)) {
      if (!Array.isArray(actual)) {
        return `${at}: ${this._show(actual)} is not an array`;
      }
      if (actual.length !== expected.length) {
        return `${at}: length ${String(actual.length)} is not ${String(expected.length)}`;
      }
      for (let index = 0; index < expected.length; index++) {
        const problem = this._compare(
          actual[index],
          expected[index],
          `${path}[${String(index)}]`,
          isPartial,
          depth + 1,
        );
        if (problem !== undefined) {
          return problem;
        }
      }
      return undefined;
    }
    const keys = this._keysOf(expected);
    if (!isPartial) {
      // A set, so a large object is checked in linear time.
      const known = new Set(keys);
      const extra = this._keysOf(actual).filter(
        (k) => !known.has(k) && this._read(actual, k) !== undefined,
      );
      if (extra.length > 0 && !(actual instanceof Error)) {
        return `${at}: has ${extra.map((k) => this._join(path, k)).join(', ')} not expected`;
      }
    }
    for (const key of keys) {
      const want = this._read(expected, key);
      if (!isPartial && want === undefined && this._read(actual, key) === undefined) {
        continue;
      }
      const problem = this._compare(
        this._read(actual, key),
        want,
        this._join(path, key),
        isPartial,
        depth + 1,
      );
      if (problem !== undefined) {
        return problem;
      }
    }
    if (!isPartial && actual instanceof Error && expected instanceof Error) {
      return this._compare(
        { name: actual.name, message: actual.message },
        { name: expected.name, message: expected.message },
        path,
        false,
        depth + 1,
      );
    }
    return undefined;
  }

  /**
   * A map or a set: the same size, and every entry of `expected` matched by one entry of `actual`
   * not taken yet, in any order (as Vitest's `toEqual`); map entries compare as `[key, value]`.
   */
  private _compareUnordered(
    actual: object,
    expected: Map<unknown, unknown> | Set<unknown>,
    at: string,
    depth: number,
  ): string | undefined {
    const isSameKind = expected instanceof Map ? actual instanceof Map : actual instanceof Set;
    if (!isSameKind) {
      return `${at}: ${this._show(actual)} is not a ${expected.constructor.name}`;
    }
    const entries = (v: Map<unknown, unknown> | Set<unknown>): unknown[] =>
      v instanceof Map ? [...v.entries()] : [...v.values()];
    const left = entries(actual as Map<unknown, unknown> | Set<unknown>);
    const want = entries(expected);
    if (left.length !== want.length) {
      return `${at}: size ${String(left.length)} is not ${String(want.length)}`;
    }
    for (const item of want) {
      const index = left.findIndex(
        (a) => this._compare(a, item, '', false, depth + 1) === undefined,
      );
      if (index < 0) {
        return `${at}: has no entry like ${this._show(item)}`;
      }
      left.splice(index, 1);
    }
    return undefined;
  }

  /**
   * Two typed arrays (a `Buffer` is a `Uint8Array`) or two `DataView`s, in linear time. Typed
   * arrays compare by their elements, as the keys `0`, `1`, ... did before: `same` asks for the
   * same length, `like` for at least the length of `expected`. Two arrays of the same element type
   * whose bytes are equal match at once; otherwise the elements are compared one by one with
   * `Object.is`, which also finds the first difference. `DataView`s compare by their bytes.
   */
  private _compareViews(
    actual: ArrayBufferView,
    expected: ArrayBufferView,
    path: string,
    isPartial: boolean,
  ): string | undefined {
    const at = path === '' ? '(root)' : path;
    if (expected instanceof DataView || actual instanceof DataView) {
      if (!(expected instanceof DataView && actual instanceof DataView)) {
        return `${at}: ${this._show(actual)} is not a ${expected.constructor.name}`;
      }
      return this._compareBytes(this._bytesOf(actual), this._bytesOf(expected), path, isPartial);
    }
    const left = actual as unknown as ArrayLike<unknown>;
    const want = expected as unknown as ArrayLike<unknown>;
    if (isPartial ? left.length < want.length : left.length !== want.length) {
      return `${at}: length ${String(left.length)} is not ${String(want.length)}`;
    }
    const isSameKind =
      Object.prototype.toString.call(actual) === Object.prototype.toString.call(expected);
    if (isSameKind) {
      const size =
        want.length * (expected as unknown as { BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT;
      const a = this._bytesOf(actual).subarray(0, size);
      if (Buffer.compare(a, this._bytesOf(expected)) === 0) {
        return undefined;
      }
    }
    for (let index = 0; index < want.length; index++) {
      if (!Object.is(left[index], want[index])) {
        return `${this._join(path, String(index))}: ${this._show(left[index])} is not ${this._show(want[index])}`;
      }
    }
    return undefined;
  }

  /** Two byte lists: the same length (`like`: at least that of `expected`), then byte by byte. */
  private _compareBytes(
    actual: Uint8Array,
    expected: Uint8Array,
    path: string,
    isPartial: boolean,
  ): string | undefined {
    const at = path === '' ? '(root)' : path;
    if (isPartial ? actual.length < expected.length : actual.length !== expected.length) {
      return `${at}: byte length ${String(actual.length)} is not ${String(expected.length)}`;
    }
    if (Buffer.compare(actual.subarray(0, expected.length), expected) === 0) {
      return undefined;
    }
    const index = expected.findIndex((b, i) => b !== actual[i]);
    return `${at}: byte ${String(index)} is ${String(actual[index])}, not ${String(expected[index])}`;
  }

  /** The bytes a view covers, without a copy. */
  private _bytesOf(view: ArrayBufferView): Uint8Array {
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }

  /** The keys an expected or actual value is compared by: its own enumerable string keys. */
  private _keysOf(value: object): string[] {
    return Object.keys(value);
  }

  /** A property of a value, read as a property so getters and an error's fields count. */
  private _read(value: object, key: string): unknown {
    return (value as Record<string, unknown>)[key];
  }

  private _join(path: string, key: string): string {
    return path === '' ? key : `${path}.${key}`;
  }

  private _show(value: unknown): string {
    if (typeof value === 'string') {
      return JSON.stringify(value);
    }
    if (typeof value === 'object' && value !== null) {
      return value.constructor === Object || Array.isArray(value)
        ? '[object]'
        : `[${value.constructor.name}]`;
    }
    return String(value);
  }

  private _fail(
    actual: unknown,
    expected: unknown,
    problem: string,
    message: string | undefined,
    operator: string,
  ): never {
    throw new AssertionError({
      message: message === undefined ? problem : `${message}: ${problem}`,
      actual,
      expected,
      operator,
    });
  }
}

/** The comparisons of `@leyyo/core/testing` that `node:assert` lacks. */
export const testMatch: TestMatch = new TestMatchImpl();

import type { Token } from '../di/token.ts';

/** Up to this many values are searched one by one; more are kept in a `Map`. */
const MAX_FLAT = 16;

/**
 * The values of one context by token, in the order they were first set. A call sets about ten of
 * them, for which a `Map` is made and grown twice (4, 8 and 16 places); two flat lists take about
 * a fifth of the memory and are searched as fast (common-1892). A context with more than
 * `MAX_FLAT` values moves to a `Map`, so a read never walks a long list.
 */
export class ContextValues {
  private readonly _keys: Token<unknown>[] = [];
  private readonly _values: unknown[] = [];
  /** Every value, once there are more than `MAX_FLAT`; the lists are empty then. */
  private _map: Map<Token<unknown>, unknown> | undefined;

  /** A copy of its own: what is set in one is not seen in the other. */
  static from(entries: Iterable<readonly [Token<unknown>, unknown]>): ContextValues {
    const copy = new ContextValues();
    for (const [key, value] of entries) {
      copy.set(key, value);
    }
    return copy;
  }

  /** Whether the key was set, also to `undefined`. */
  has(key: Token<unknown>): boolean {
    return this._map === undefined ? this._keys.includes(key) : this._map.has(key);
  }

  /** The value of the key; `undefined` when it was not set. */
  get(key: Token<unknown>): unknown {
    if (this._map !== undefined) {
      return this._map.get(key);
    }
    const index = this._keys.indexOf(key);
    return index < 0 ? undefined : this._values[index];
  }

  /** Sets the value of the key; a key set again keeps its place. */
  set(key: Token<unknown>, value: unknown): void {
    if (this._map !== undefined) {
      this._map.set(key, value);
      return;
    }
    const index = this._keys.indexOf(key);
    if (index >= 0) {
      this._values[index] = value;
      return;
    }
    if (this._keys.length === MAX_FLAT) {
      this._map = new Map(this);
      this._map.set(key, value);
      this._keys.length = 0;
      this._values.length = 0;
      return;
    }
    this._keys.push(key);
    this._values.push(value);
  }

  /** The keys with their values, in the order they were first set. */
  [Symbol.iterator](): IterableIterator<[Token<unknown>, unknown]> {
    return this._map === undefined
      ? this._keys
          .map((key, index): [Token<unknown>, unknown] => [key, this._values[index]])
          .values()
      : this._map.entries();
  }
}

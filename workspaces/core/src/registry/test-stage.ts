/**
 * A store for `$testStage` / `$testUnstage`: a test puts a record aside and brings it back later.
 * Each instance that stages records creates its own store, so keys of different instances never
 * collide and nothing is shared.
 */
export interface TestStage<K, V> {
  /** Keeps `value` under `key`; the owner removes it from itself. */
  stage(key: K, value: V): void;
  /** Takes the staged value of `key` out of the store; `undefined` when nothing is staged. */
  unstage(key: K): V | undefined;
  /** Whether a value of `key` is staged. */
  has(key: K): boolean;
}

class TestStageImpl<K, V> implements TestStage<K, V> {
  private readonly _staged = new Map<K, V>();

  stage(key: K, value: V): void {
    this._staged.set(key, value);
  }

  unstage(key: K): V | undefined {
    const value = this._staged.get(key);
    this._staged.delete(key);
    return value;
  }

  has(key: K): boolean {
    return this._staged.has(key);
  }
}

/** Creates a new, empty store for staged records; every caller gets its own. */
export function createTestStage<K, V>(): TestStage<K, V> {
  return new TestStageImpl<K, V>();
}

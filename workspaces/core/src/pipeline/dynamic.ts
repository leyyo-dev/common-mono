import { asl } from '../asl/asl.ts';
import { token, type Token } from '../di/token.ts';
import { isPlainObject } from '../constants.ts';

const READ = Symbol('leyyo.core.dynamic');

/** The value `dynamic` returns: a function read when the rule runs. */
interface DynamicValue {
  readonly [READ]: () => unknown;
}

/**
 * Makes an option of a validator or pipe a value read when the rule runs, not when the class is
 * defined: `@MaxLength(dynamic(() => config.get(OrderConfig).titleMax))`. Also inside an options
 * object: `@Length({ min: 1, max: dynamic(() => ...) })`. The function is synchronous; within a
 * call it runs once per field rule. Its type is the value's, so rules take it as they are.
 */
export function dynamic<T>(read: () => T): T {
  return Object.freeze({ [READ]: read }) as unknown as T;
}
/** Reads the dynamic values of rule options, once per call. */
export interface DynamicOptions {
  /** Whether `options` holds a dynamic value, at its top or in a plain object or array. */
  has(options: unknown): boolean;
  /**
   * A reader of `options` with their dynamic values in place. `check` runs on every new read
   * (the rule's `validate`); within an active context the values are read once and kept.
   */
  reader<O>(options: O, check: ((options: O) => void) | undefined): () => O;
  /** `options` with their dynamic values read now, checked with `check` when there were any. */
  read<O>(options: O, check: ((options: O) => void) | undefined): O;
}

class DynamicOptionsImpl implements DynamicOptions {
  private _count = 0;

  has(options: unknown): boolean {
    return this._has(options, new Set());
  }

  reader<O>(options: O, check: ((options: O) => void) | undefined): () => O {
    const key: Token<O> = token(`leyyo.core.dynamic.Option${String(++this._count)}`);
    const read = (): O => {
      const resolved = this._resolve(options) as O;
      check?.(resolved);
      return resolved;
    };
    return () => (asl.isActive ? asl.memo(key, read) : read());
  }

  read<O>(options: O, check: ((options: O) => void) | undefined): O {
    if (!this.has(options)) {
      return options;
    }
    const resolved = this._resolve(options) as O;
    check?.(resolved);
    return resolved;
  }

  /** `has` over the objects on the current path only, so a cycle ends the walk. */
  private _has(options: unknown, path: Set<object>): boolean {
    if (this._isDynamic(options)) {
      return true;
    }
    if (!Array.isArray(options) && !isPlainObject(options)) {
      return false;
    }
    if (path.has(options)) {
      return false;
    }
    path.add(options);
    const values: unknown[] = Array.isArray(options) ? options : Object.values(options);
    const found = values.some((v) => this._has(v, path));
    path.delete(options);
    return found;
  }

  /** `options` with their dynamic values read; an object met again on its own path is kept as it is. */
  private _resolve(options: unknown, path = new Set<object>()): unknown {
    if (this._isDynamic(options)) {
      return options[READ]();
    }
    if (!Array.isArray(options) && !isPlainObject(options)) {
      return options;
    }
    if (path.has(options)) {
      return options;
    }
    path.add(options);
    const resolved = Array.isArray(options)
      ? options.map((v) => this._resolve(v, path))
      : Object.fromEntries(
          Object.entries(options).map(([k, v]) => [k, this._resolve(v, path)] as const),
        );
    path.delete(options);
    return resolved;
  }

  private _isDynamic(value: unknown): value is DynamicValue {
    return typeof value === 'object' && value !== null && READ in value;
  }
}

/** @internal */
export const dynamicOptions: DynamicOptions = new DynamicOptionsImpl();

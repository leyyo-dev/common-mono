import { asl } from '../asl/asl.ts';
import { token, type Token } from '../di/token.ts';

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
class DynamicOptions {
  private _count = 0;

  /** Whether `options` holds a dynamic value, at its top or in a plain object or array. */
  has(options: unknown): boolean {
    if (this._isDynamic(options)) {
      return true;
    }
    if (Array.isArray(options)) {
      return options.some((v) => this.has(v));
    }
    return this._isPlain(options) && Object.values(options).some((v) => this.has(v));
  }

  /**
   * A reader of `options` with their dynamic values in place. `check` runs on every new read
   * (the rule's `validate`); within an active context the values are read once and kept.
   */
  reader<O>(options: O, check: ((options: O) => void) | undefined): () => O {
    const key: Token<O> = token(`leyyo.core.dynamic.Option${String(++this._count)}`);
    const read = (): O => {
      const resolved = this._resolve(options) as O;
      check?.(resolved);
      return resolved;
    };
    return () => (asl.isActive ? asl.memo(key, read) : read());
  }

  /** `options` with their dynamic values read now, checked with `check` when there were any. */
  read<O>(options: O, check: ((options: O) => void) | undefined): O {
    if (!this.has(options)) {
      return options;
    }
    const resolved = this._resolve(options) as O;
    check?.(resolved);
    return resolved;
  }

  private _resolve(options: unknown): unknown {
    if (this._isDynamic(options)) {
      return options[READ]();
    }
    if (Array.isArray(options)) {
      return options.map((v) => this._resolve(v));
    }
    if (this._isPlain(options)) {
      return Object.fromEntries(
        Object.entries(options).map(([k, v]) => [k, this._resolve(v)] as const),
      );
    }
    return options;
  }

  private _isDynamic(value: unknown): value is DynamicValue {
    return typeof value === 'object' && value !== null && READ in value;
  }

  private _isPlain(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const proto: unknown = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }
}

/** @internal */
export const dynamicOptions = new DynamicOptions();

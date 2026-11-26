import type { ErrorClass } from './kind.ts';
import type { ErrorParams } from './types.ts';
import { isPlainObject } from '../constants.ts';

/**
 * Sets an own, enumerable property. Unlike `target[key] = value`, a `__proto__` key (e.g. from
 * parsed JSON) stays a plain field instead of replacing the prototype of `target`.
 * @internal
 */
export function setOwn(target: object, key: PropertyKey, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}
/** Builds, flattens and merges the params and sensitive values of errors. */
export interface ParamTool {
  /** Resolves the `(message?, params?)` / `(params?)` overloads. */
  splitArgs(
    messageOrParams?: string | ErrorParams,
    params?: ErrorParams,
  ): [message: string | undefined, params: ErrorParams | undefined];
  /** Builds the params with the class defaults and splits off `$sensitive`. */
  build(ctor: ErrorClass, params?: ErrorParams): [params: ErrorParams, sensitive: ErrorParams];
  /** Explicit `$sensitive` values are the outer layer, the ones taken from the wrapped error the inner one. */
  mergeSensitive(explicitParams: ErrorParams, innerSensitive: ErrorParams): ErrorParams;
  /**
   * Flattens nested `params` fields into a single level.
   * - A `params` value that is not a plain object is moved under `$params`.
   * - Conflicting fields are combined into a deduplicated array, ordered from outer to inner.
   * - For `$`-prefixed fields, the outer level wins.
   * - A class instance (a DTO given as the params) gives an object of its class, so the log and
   *   the answer still mask it by the class (`@Pii`, masked types).
   */
  flatten(input: ErrorParams, seenParams?: unknown): ErrorParams;
  /** A copy of `params` with `fields` added, of the same class (a DTO keeps its masks). */
  withFields(params: ErrorParams, fields: ErrorParams): ErrorParams;
  /** Whether the value is a plain object (created by `{}` or `Object.create(null)`). */
  isPlainObject(value: unknown): value is ErrorParams;
}

class ParamToolImpl implements ParamTool {
  splitArgs(
    messageOrParams?: string | ErrorParams,
    params?: ErrorParams,
  ): [message: string | undefined, params: ErrorParams | undefined] {
    if (typeof messageOrParams === 'object') {
      return [undefined, messageOrParams];
    }
    return [messageOrParams, params];
  }

  build(ctor: ErrorClass, params?: ErrorParams): [params: ErrorParams, sensitive: ErrorParams] {
    const flatParams = this.flatten(params ?? {});
    const defParams = ctor.defParams;
    if (defParams !== undefined) {
      for (const key of Reflect.ownKeys(defParams)) {
        // Only a value passed explicitly when creating the error overrides the default.
        if (params === undefined || !Object.hasOwn(params, key)) {
          setOwn(flatParams, key, defParams[key]);
        }
      }
    }
    const sensitive = this._toSensitive(flatParams['$sensitive']);
    delete flatParams['$sensitive'];
    return [flatParams, sensitive];
  }

  mergeSensitive(explicitParams: ErrorParams, innerSensitive: ErrorParams): ErrorParams {
    return { ...this._toSensitive(explicitParams['$sensitive']), params: innerSensitive };
  }

  flatten(input: ErrorParams, seenParams = new Set<object>()): ErrorParams {
    if (seenParams.has(input)) {
      return {};
    }
    seenParams.add(input);
    const result = this._emptyOf(input);
    const nestedParams = input['params'];
    if (this.isPlainObject(nestedParams)) {
      const nested = this.flatten(nestedParams, seenParams);
      for (const key of Reflect.ownKeys(nested)) {
        setOwn(result, key, nested[key]);
      }
    } else if (nestedParams !== undefined) {
      result['$params'] = nestedParams;
    }
    for (const key of Reflect.ownKeys(input)) {
      if (key === 'params') {
        continue;
      }
      const value = input[key];
      if (Object.hasOwn(result, key) && !this._isReservedKey(key)) {
        setOwn(result, key, this._mergeValues(value, result[key]));
      } else {
        setOwn(result, key, value);
      }
    }
    return result;
  }

  withFields(params: ErrorParams, fields: ErrorParams): ErrorParams {
    const result = this._emptyOf(params);
    for (const source of [params, fields]) {
      for (const key of Reflect.ownKeys(source)) {
        setOwn(result, key, source[key]);
      }
    }
    return result;
  }

  isPlainObject(value: unknown): value is ErrorParams {
    return isPlainObject(value);
  }

  /** An empty object of the class of `input`: plain for a plain object or an array. */
  private _emptyOf(input: ErrorParams): ErrorParams {
    return isPlainObject(input) || Array.isArray(input)
      ? {}
      : (Object.create(Object.getPrototypeOf(input) as object | null) as ErrorParams);
  }

  /** Flattens a `$sensitive` value; one that is not a plain object is moved under `$value`. */
  private _toSensitive(value: unknown): ErrorParams {
    if (value === undefined) {
      return {};
    }
    return this.isPlainObject(value) ? this.flatten(value) : { $value: value };
  }

  /** Keys starting with `$` are reserved system fields: never merged, the outer level wins. */
  private _isReservedKey(key: PropertyKey): boolean {
    return typeof key === 'string' && key.startsWith('$');
  }

  /** Combines two values of the same key into a deduplicated array, ordered from outer to inner. */
  private _mergeValues(outerValue: unknown, innerValue: unknown): unknown {
    const uniqueValues = [...new Set([...this._toArray(outerValue), ...this._toArray(innerValue)])];
    if (uniqueValues.length === 1 && !Array.isArray(outerValue) && !Array.isArray(innerValue)) {
      return uniqueValues[0];
    }
    return uniqueValues;
  }

  private _toArray(value: unknown): unknown[] {
    return Array.isArray(value) ? (value as unknown[]) : [value];
  }
}

/** Shared instance of the param tool. */
export const paramTool: ParamTool = new ParamToolImpl();

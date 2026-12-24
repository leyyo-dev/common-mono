import type { BaseError } from './base.error.ts';
import type { MultipleError } from './multiple.error.ts';
import type { ErrorParams } from './types.ts';
import { peekFqn } from '../registry/fqn.ts';

/** An error class as the error utilities see it; its constructor signature does not matter. */
export type ErrorClass<T extends BaseError = BaseError> = (abstract new (...args: never[]) => T) & {
  /** Default message; a message given when creating the error overrides it. */
  readonly defMessage?: string;
  /** Default params; params given when creating the error override them key by key. */
  readonly defParams?: ErrorParams;
  /** Default group (`developer`, `validation`...); inherited, a subclass overrides it. */
  readonly defGroup?: string;
  readonly hasFrames?: boolean;
  /** Params only the service reads (`@ErrorDef({ internalParams })`); inherited and added to. */
  readonly internalParams?: readonly string[];
};
/**
 * Tells what kind an error is. The error classes register themselves when their modules load,
 * so the utilities never import them and there is no import cycle.
 */
export interface KindTool {
  /** The BaseError class; available once `base.error.ts` is loaded. */
  readonly baseErrorClass: ErrorClass;
  /** The MultipleError class, once it is registered. */
  readonly multipleErrorClass: ErrorClass<MultipleError> | undefined;
  /** Called once by `base.error.ts`. */
  registerBase(ctor: ErrorClass): void;
  /** Called once by `multiple.error.ts`, so wrapping can turn an AggregateError into a MultipleError. */
  registerMultiple(ctor: ErrorClass<MultipleError>): void;
  /** Whether `error` is a BaseError. */
  isBase(error: unknown): error is BaseError;
  /** Whether `error` is a MultipleError (once its class is registered). */
  isMultiple(error: unknown): error is MultipleError;
  /** Whether `ctor` is MultipleError or one of its subclasses. */
  isMultipleClass(ctor: ErrorClass): boolean;
  /** The name of `error`; the class name when the error never set `name`. */
  getName(error: Error): string;
  /**
   * The name an error goes by wherever it leaves the code (an answer, a hook reply, a log line,
   * the call fields and the span): the FQN of its class when it has one, else `getName`. A revived
   * error of an unknown class keeps the name it came with (common-154).
   */
  getPublicName(error: Error): string;
}

class KindToolImpl implements KindTool {
  private _baseErrorClass: ErrorClass | undefined;
  private _multipleErrorClass: ErrorClass<MultipleError> | undefined;

  get baseErrorClass(): ErrorClass {
    if (this._baseErrorClass === undefined) {
      // eslint-disable-next-line no-restricted-syntax -- BaseError and DeveloperError are not loaded yet here (they register through this tool)
      throw new Error('BaseError is not registered yet');
    }
    return this._baseErrorClass;
  }

  get multipleErrorClass(): ErrorClass<MultipleError> | undefined {
    return this._multipleErrorClass;
  }

  registerBase(ctor: ErrorClass): void {
    this._baseErrorClass = ctor;
  }

  registerMultiple(ctor: ErrorClass<MultipleError>): void {
    this._multipleErrorClass = ctor;
  }

  isBase(error: unknown): error is BaseError {
    return this._baseErrorClass !== undefined && error instanceof this._baseErrorClass;
  }

  isMultiple(error: unknown): error is MultipleError {
    return this._multipleErrorClass !== undefined && error instanceof this._multipleErrorClass;
  }

  isMultipleClass(ctor: ErrorClass): boolean {
    const multiple = this._multipleErrorClass;
    return (
      multiple !== undefined &&
      ((ctor as unknown) === multiple || ctor.prototype instanceof multiple)
    );
  }

  getName(error: Error): string {
    if (error.name !== '' && error.name !== 'Error') {
      return error.name;
    }
    const ctorName = (error.constructor as { name?: string } | undefined)?.name;
    return ctorName === undefined || ctorName === '' ? 'Error' : ctorName;
  }

  getPublicName(error: Error): string {
    const fqn = error.name === error.constructor.name ? peekFqn(error.constructor) : undefined;
    return fqn ?? this.getName(error);
  }
}

/** Shared instance of the kind tool. */
export const kindTool: KindTool = new KindToolImpl();

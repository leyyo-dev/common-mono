import { DeveloperError } from '../errors/base.error.ts';
import { registry } from '../registry/registry.ts';
import { parseType } from '../types/parser.ts';
import { checkRule } from './input.ts';
import { RuleViolationError } from './rule-violation.error.ts';
import {
  formatOf,
  ruleOf,
  type FormatPrimitive,
  type PipeSpec,
  type RuleContext,
  type RuleDecorator,
} from './rules.ts';
import { ValidationError } from './validation.error.ts';

/**
 * Makes values of a format in code, the way the pipeline makes them from input: the canonical pipe
 * first, then the validator. `T` is the format type of `@leyyo/rule-types` (`Iban`), `O` the
 * validator's options.
 */
export interface FormatTool<T, O = undefined> {
  /**
   * The value in its canonical form, checked: `iban.parse(' tr33 0006 ... ')` is `'TR330006...'`.
   * For values that come from outside (a file, a message, a database row).
   * @throws {ValidationError} (422) with the validator's violation when it does not pass.
   */
  parse(value: unknown, options?: O): T;
  /**
   * Like `parse`, for values written in code (tests, constants): `iban.of('TR33...')`.
   * @throws {DeveloperError} `leyyo.core.format.invalid-value` when it does not pass.
   */
  of(value: unknown, options?: O): T;
  /** Whether the value already is one of the format, in its canonical form; nothing changes it. */
  is(value: unknown, options?: O): value is T;
}

/** What a format is made of, for `defineFormat`. */
export interface FormatSpec<O> {
  /** The decorator factory of the validator (`IsIban`). */
  readonly validator: RuleDecorator<O>;
  /** The decorator factory of the canonical pipe (`ToIban`); none when the format has none. */
  readonly pipe?: RuleDecorator<undefined>;
  /** The type expression of the values; the validator's primitive by default. */
  readonly type?: string;
}

class FormatToolImpl<T, O> implements FormatTool<T, O> {
  private readonly _pipe: PipeSpec<unknown> | undefined;
  private readonly _primitive: FormatPrimitive;
  private _context: RuleContext | undefined;

  constructor(private readonly _spec: FormatSpec<O>) {
    const use = _spec.pipe === undefined ? undefined : ruleOf(_spec.pipe());
    this._pipe = use?.kind === 'pipe' ? use.spec : undefined;
    // A format names its primitive; there is no default (`leyyo.core.format.no-primitive`).
    const info = formatOf(this._fqn);
    if (info === undefined) {
      throw new DeveloperError(
        'leyyo.core.format.not-validator',
        'defineFormat needs the decorator factory of a validator',
        {
          format: this._fqn,
          hint: 'A format is made by its validator (and its canonical pipe); the given factory is no validator defined by defineValidator.',
          fix: 'defineFormat({ validator: IsIban, pipe: ToIban })',
        },
      );
    }
    this._primitive = info.primitive;
  }

  parse(value: unknown, options?: O): T {
    const canonical = this._canonical(value);
    const violations = this._violations(canonical, options);
    if (violations.length > 0) {
      throw ValidationError.of(violations);
    }
    return canonical as T;
  }

  of(value: unknown, options?: O): T {
    const canonical = this._canonical(value);
    if (this._violations(canonical, options).length > 0) {
      throw new DeveloperError(
        'leyyo.core.format.invalid-value',
        'The value is not of the format',
        {
          format: this._fqn,
          hint: 'of() makes a value written in code (a test, a constant); this one does not pass the validator of the format.',
          fix: 'Write a value of the format, or use parse() for a value that comes from outside.',
        },
      );
    }
    return canonical as T;
  }

  is(value: unknown, options?: O): value is T {
    return this._canonical(value) === value && this._violations(value, options).length === 0;
  }

  /** The FQN of the validator, for errors. */
  private get _fqn(): string {
    return registry.find<{ fqn: string }>(this._spec.validator as never)?.fqn ?? 'unknown';
  }

  /** The value after the canonical pipe; the value itself without one. */
  private _canonical(value: unknown): unknown {
    if (this._pipe === undefined) {
      return value;
    }
    this._context ??= {
      mode: this._pipe.mode,
      // Outside a DTO the pipe's owner is the format tool itself.
      owner: FormatToolImpl,
      field: '$',
      scope: 'self',
      node: parseType(this._spec.type ?? this._primitive),
    };
    return this._pipe.transform(value, undefined, this._context);
  }

  /**
   * The violations of the validator on the value. A missing value is no value of the format: it
   * breaks the validator too, though a validator lets empty values pass on a DTO field.
   */
  private _violations(value: unknown, options: O | undefined): readonly RuleViolationError[] {
    const decorator = this._spec.validator(
      ...([options] as unknown as Parameters<RuleDecorator<O>>),
    );
    if (value === undefined || value === null) {
      const fqn = this._fqn;
      return [new RuleViolationError('A value is required', { path: '$', rule: fqn })];
    }
    return checkRule(decorator, value);
  }
}

/**
 * Defines the way to make values of a format in code. The validator must name its `primitive`
 * (`leyyo.core.format.no-primitive` otherwise), as every format type does:
 * `export const iban: FormatTool<Iban, IbanOptions | undefined> = defineFormat({ validator: IsIban, pipe: ToIban })`.
 * A new object on every call, one per format.
 */
export function defineFormat<T, O = undefined>(spec: FormatSpec<O>): FormatTool<T, O> {
  return new FormatToolImpl<T, O>(spec);
}

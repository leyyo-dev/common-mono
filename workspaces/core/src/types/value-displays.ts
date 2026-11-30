import { DeveloperError } from '../errors/base.error.ts';
import { findByFqn } from '../registry/fqn.ts';

/**
 * What a menu, a combo or a badge shows next to the text of a value of a literal or an enum: the
 * display keys of a `DisplayLookup` (leyyo `nam.6.5`). Every field is optional.
 */
export interface ValueDisplay {
  /** An icon name or URL. */
  readonly icon?: string;
  /** The text color, e.g. `#d32f2f`. */
  readonly color?: string;
  /** The background color. */
  readonly bgColor?: string;
  /** A link about the value, e.g. its page. */
  readonly url?: string;
}

/**
 * The display fields of the values of literals and enums (`defineLiteral(items, fqn, { display
 * })`, `defineEnum` the same). A literal or an enum that gives them is shown with a
 * `DisplayLookup`, one that does not with a `BaseLookup`.
 */
export interface ValueDisplays {
  /**
   * Checks the `display` option of a definition and keeps it for `of` and `find`; called by
   * `defineLiteral` and `defineEnum` before they register anything.
   * @param fqn The FQN of the literal or the enum, for the messages.
   * @param values Its values.
   * @param display The option as given; `undefined` or `{}` gives none.
   * @returns The checked fields by the text of the value, `undefined` when none is given.
   * @throws {DeveloperError} `leyyo.core.display.unknown-value` for a key that is not a value,
   * `leyyo.core.display.unknown-field` for a field other than `icon`, `color`, `bgColor`, `url`,
   * `leyyo.core.display.invalid-field` for an entry that is not an object or a field that is not a
   * non-empty text.
   * @internal
   */
  check(
    fqn: string,
    values: readonly (string | number)[],
    display: unknown,
  ): ReadonlyMap<string, ValueDisplay> | undefined;
  /**
   * Keeps the checked display fields of a literal or an enum.
   * @param owner The list of the literal, or the enum object.
   * @internal
   */
  mark(owner: object, displays: ReadonlyMap<string, ValueDisplay> | undefined): void;
  /**
   * The display fields of every value of a literal or an enum that has some, by the text of the
   * value; `undefined` when its definition gives none (it is on `BaseLookup`).
   * @param target The list of the literal, the enum object, or its FQN.
   */
  of(target: object | string): ReadonlyMap<string, ValueDisplay> | undefined;
  /**
   * The display fields of one value; `undefined` when the value has none.
   * @param target The list of the literal, the enum object, or its FQN.
   * @param value The value, or its text for a number.
   */
  find(target: object | string, value: string | number): ValueDisplay | undefined;
}

class ValueDisplaysImpl implements ValueDisplays {
  private readonly _fields: ReadonlySet<string> = new Set(['icon', 'color', 'bgColor', 'url']);
  private readonly _byOwner = new WeakMap<object, ReadonlyMap<string, ValueDisplay>>();

  check(
    fqn: string,
    values: readonly (string | number)[],
    display: unknown,
  ): ReadonlyMap<string, ValueDisplay> | undefined {
    if (display === undefined) {
      return undefined;
    }
    if (!this._isRecord(display)) {
      throw this._invalid(fqn, undefined, undefined, display);
    }
    const out = new Map<string, ValueDisplay>();
    for (const [value, entry] of Object.entries(display)) {
      if (entry === undefined) {
        continue;
      }
      if (!values.some((item) => String(item) === value)) {
        throw new DeveloperError(
          'leyyo.core.display.unknown-value',
          `${fqn} gives display fields to ${value}, which is not one of its values`,
          {
            type: fqn,
            value,
            values: values.map(String),
            hint: 'The display fields are keyed by the values of the literal or the enum (their texts for numbers); a key that is not one is a typo or a removed value.',
            fix: `Key the display entry by one of ${values.map(String).join(', ')}, or remove ${value} from display.`,
          },
        );
      }
      out.set(value, this._entry(fqn, value, entry));
    }
    return out.size === 0 ? undefined : out;
  }

  mark(owner: object, displays: ReadonlyMap<string, ValueDisplay> | undefined): void {
    if (displays !== undefined) {
      this._byOwner.set(owner, displays);
    }
  }

  of(target: object | string): ReadonlyMap<string, ValueDisplay> | undefined {
    const owner = typeof target === 'string' ? findByFqn(target) : target;
    return typeof owner === 'object' || typeof owner === 'function'
      ? this._byOwner.get(owner)
      : undefined;
  }

  find(target: object | string, value: string | number): ValueDisplay | undefined {
    return this.of(target)?.get(String(value));
  }

  /** One entry of `display`, checked and frozen. */
  private _entry(fqn: string, value: string, entry: unknown): ValueDisplay {
    if (!this._isRecord(entry)) {
      throw this._invalid(fqn, value, undefined, entry);
    }
    const out: Record<string, string> = {};
    for (const [field, text] of Object.entries(entry)) {
      if (!this._fields.has(field)) {
        throw new DeveloperError(
          'leyyo.core.display.unknown-field',
          `${fqn} gives ${value} the display field ${field}, which is not one of icon, color, bgColor, url`,
          {
            type: fqn,
            value,
            field,
            hint: 'The display fields are the display keys of a lookup (DisplayLookup): icon, color, bgColor and url; nothing else reaches a menu or a combo.',
            fix: `Rename ${field} to one of icon, color, bgColor, url, or remove it.`,
          },
        );
      }
      if (text === undefined) {
        continue;
      }
      if (typeof text !== 'string' || text.trim() === '') {
        throw this._invalid(fqn, value, field, text);
      }
      out[field] = text;
    }
    return Object.freeze(out);
  }

  private _isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private _invalid(
    fqn: string,
    value: string | undefined,
    field: string | undefined,
    given: unknown,
  ): DeveloperError {
    const where =
      value === undefined
        ? 'display'
        : field === undefined
          ? `the display of ${value}`
          : `the display field ${field} of ${value}`;
    return new DeveloperError(
      'leyyo.core.display.invalid-field',
      `${where} in ${fqn} is not ${field === undefined ? 'an object' : 'a non-empty text'}`,
      {
        type: fqn,
        ...(value === undefined ? {} : { value }),
        ...(field === undefined ? {} : { field }),
        given: typeof given,
        hint: 'display maps each value to an object of texts: { TR: { icon: "flag-tr", color: "#d32f2f" } }.',
        fix: `Write ${where} of ${fqn} as ${field === undefined ? 'an object' : 'a non-empty text, or leave the field out'}.`,
      },
    );
  }
}

/** The display fields of the values of literals and enums (leyyo `nam.6.5`). */
export const valueDisplays: ValueDisplays = new ValueDisplaysImpl();

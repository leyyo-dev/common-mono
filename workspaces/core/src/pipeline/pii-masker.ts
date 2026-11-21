/** What a value masked as a whole becomes. */
const FULL = '***';

/**
 * The masks of personal data: what `@Pii` writes into logs and error params instead of a value.
 * Validators of personal data give one as their `mask` (`leyyo.core.Email` masks with `email`), so
 * a field of their format, or with them on it, is masked in a shape a reader still recognizes.
 * Every mask takes any value (a non-string is masked as its text) and never throws.
 * @see GDPR
 */
export class PiiMasker {
  /** What a value masked as a whole becomes: `***`. */
  full(): string {
    return FULL;
  }

  /**
   * Only the last `count` characters stay: `*********4567` for a phone. A value of `count`
   * characters or fewer shows nothing: `***`.
   */
  last(value: unknown, count = 4): string {
    return this.ends(value, 0, count);
  }

  /**
   * The first `start` and the last `end` characters stay: `GB****************5432` for an IBAN
   * with `ends(iban, 2, 4)`. A value of `start + end` characters or fewer shows nothing: `***`.
   */
  ends(value: unknown, start: number, end: number): string {
    const text = this._text(value);
    const kept = start + end;
    if (text.length <= kept) {
      return FULL;
    }
    return `${text.slice(0, start)}${'*'.repeat(text.length - kept)}${text.slice(text.length - end)}`;
  }

  /**
   * An email address with only the first character of its local part: `e***@mail.example`. The
   * domain stays: it names a provider or a company, rarely a person. Without `@`: `***`.
   */
  email(value: unknown): string {
    const text = this._text(value);
    const at = text.lastIndexOf('@');
    if (at < 1) {
      return FULL;
    }
    return `${text.slice(0, 1)}${FULL}${text.slice(at)}`;
  }

  /** The text of a value. */
  private _text(value: unknown): string {
    return typeof value === 'string' ? value : String(value);
  }
}

/** The masks of personal data. */
export const piiMasker: PiiMasker = new PiiMasker();

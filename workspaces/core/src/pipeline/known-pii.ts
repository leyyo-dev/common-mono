const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 10_000;
const MIN_LENGTH = 5;
/** Digits only (also with spaces and phone punctuation): PIN codes, years, ids; never cached. */
const NUMBERS_ONLY = /^[\d\s+\-().]+$/;

/**
 * Values recently seen as personal data (a `@Pii` or `@Secret` field, a context value marked
 * `pii`), so the log masks them also where they show up bare, e.g. `{ email: user.email }`
 * without a DTO. A safety net, not a guarantee: values stay 10 minutes, at most 10,000 of them
 * per process; only strings of 5 characters or more that are not just digits are kept, so short
 * or numeric values never mask unrelated fields.
 */
export class KnownPii {
  private readonly _values = new Map<string, number>();

  /** Remembers a value seen as personal data; values that could match by chance are skipped. */
  add(value: unknown): void {
    if (typeof value !== 'string' || value.length < MIN_LENGTH || NUMBERS_ONLY.test(value)) {
      return;
    }
    // Re-inserted, so the map stays in order of last sight and the oldest go first.
    this._values.delete(value);
    this._values.set(value, Date.now() + TTL_MS);
    if (this._values.size > MAX_ENTRIES) {
      const oldest = this._values.keys().next();
      if (oldest.done !== true) {
        this._values.delete(oldest.value);
      }
    }
  }

  /** Whether a value was seen as personal data in the last 10 minutes. */
  has(value: string): boolean {
    const expires = this._values.get(value);
    if (expires === undefined) {
      return false;
    }
    if (expires < Date.now()) {
      this._values.delete(value);
      return false;
    }
    return true;
  }

  /** Forgets every value. Only for tests. */
  $testReset(): void {
    this._values.clear();
  }
}

const KNOWN_PII_KEY = Symbol.for('leyyo.core.known-pii');

/** The known personal data values of the process; kept on globalThis, so a module reloaded in a test finds them again. */
export const knownPii: KnownPii = ((globalThis as Record<symbol, KnownPii | undefined>)[
  KNOWN_PII_KEY
] ??= new KnownPii());

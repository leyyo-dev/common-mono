const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 10_000;
const MIN_LENGTH = 5;
/** Longer values are never kept: personal data is short, and a huge value only costs memory. */
const MAX_LENGTH = 256;
/** The memory the values may take in all (UTF-16, 2 bytes a character); the oldest go first. */
const MAX_BYTES = 1_048_576;
/** One plain lower case word (`error`, `internal`): sent as `@Pii`, it would mask common text. */
const PLAIN_WORD = /^[a-z]+$/;
/** Digits only (also with spaces and phone punctuation): PIN codes, years, ids; never cached. */
const NUMBERS_ONLY = /^[\d\s+\-().]+$/;

/**
 * One store of values seen as personal data: values stay 10 minutes, at most 10,000 of them and
 * 1 MiB in all; only strings of 5 to 256 characters that are neither just digits nor one plain
 * lower case word are kept, so short, numeric or common values never mask unrelated fields, and a
 * caller who sends huge or common values as personal data neither fills the memory nor blinds the
 * logs. `knownPii` keeps one for the process and one per call.
 * @internal
 */
export class PiiValues {
  private readonly _values = new Map<string, number>();
  private _bytes = 0;

  /** How many values are kept now. */
  get size(): number {
    return this._values.size;
  }

  /** The memory the kept values take, in bytes (2 a character). */
  get bytes(): number {
    return this._bytes;
  }

  /** Remembers a value seen as personal data; values that could match by chance are skipped. */
  add(value: unknown): void {
    if (
      typeof value !== 'string' ||
      value.length < MIN_LENGTH ||
      value.length > MAX_LENGTH ||
      NUMBERS_ONLY.test(value) ||
      PLAIN_WORD.test(value)
    ) {
      return;
    }
    // Re-inserted, so the map stays in order of last sight and the oldest go first.
    this._forget(value);
    this._values.set(value, Date.now() + TTL_MS);
    this._bytes += value.length * 2;
    while (this._values.size > MAX_ENTRIES || this._bytes > MAX_BYTES) {
      const oldest = this._values.keys().next();
      if (oldest.done === true) {
        break;
      }
      this._forget(oldest.value);
    }
  }

  /** Whether a value was seen as personal data in the last 10 minutes. */
  has(value: string): boolean {
    const expires = this._values.get(value);
    if (expires === undefined) {
      return false;
    }
    if (expires < Date.now()) {
      this._forget(value);
      return false;
    }
    return true;
  }

  /** Forgets every value. */
  clear(): void {
    this._values.clear();
    this._bytes = 0;
  }

  private _forget(value: string): void {
    if (this._values.delete(value)) {
      this._bytes -= value.length * 2;
    }
  }
}

/**
 * Finds the store of the running call: `asl` plugs it in when it loads. `create` makes the store
 * when the call has none yet; `undefined` means no call runs (or a process-wide context, the
 * startup), so the value belongs to the process.
 */
type CallPiiFinder = (create: boolean) => PiiValues | undefined;

/**
 * Values recently seen as personal data (a `@Pii` or `@Secret` field, a context value marked
 * `pii`), so the log masks them also where they show up bare, e.g. `{ email: user.email }`
 * without a DTO. A safety net, not a guarantee (see `PiiValues` for what is kept and how long).
 *
 * A value seen inside a call (a handler call, an event, a job: an `asl` context other than the
 * startup's `app`) is kept in that call only: it masks the logs of that call and of the work it
 * forks, and it goes with the call. It never masks the logs of another call, so a caller cannot
 * blind the logs of others by sending their text as personal data, and the personal data of one
 * call does not stay in the memory of the process after it. A value seen outside a call (the
 * startup, the settings) belongs to the process and masks every log line.
 * @see GDPR
 */
export class KnownPii {
  private readonly _process = new PiiValues();
  private _findCall: CallPiiFinder | undefined;

  /** How many values the process keeps now; the values of the calls are not counted. */
  get size(): number {
    return this._process.size;
  }

  /** The memory the values of the process take, in bytes (2 a character). */
  get bytes(): number {
    return this._process.bytes;
  }

  /**
   * Remembers a value seen as personal data: in the running call, or in the process outside a
   * call. Values that could match by chance are skipped.
   */
  add(value: unknown): void {
    (this._findCall?.(true) ?? this._process).add(value);
  }

  /** Whether a value was seen as personal data in the running call or, in the last 10 minutes, in the process. */
  has(value: string): boolean {
    return this._process.has(value) || this._findCall?.(false)?.has(value) === true;
  }

  /**
   * Plugs in how the store of the running call is found; `asl` does it when it loads.
   * @internal
   */
  setCallFinder(find: CallPiiFinder | undefined): void {
    this._findCall = find;
  }

  /** Forgets every value of the process. Only for tests. */
  $testReset(): void {
    this._process.clear();
  }
}

const KNOWN_PII_KEY = Symbol.for('leyyo.core.known-pii');

/** The known personal data values; kept on globalThis, so a module reloaded in a test finds them again. */
export const knownPii: KnownPii = ((globalThis as Record<symbol, KnownPii | undefined>)[
  KNOWN_PII_KEY
] ??= new KnownPii());

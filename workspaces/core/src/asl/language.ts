import { DeveloperError, type BaseError } from '../errors/base.error.ts';
import { formatErrorText, localizeError, type ErrorTextSource } from '../errors/i18n.ts';
import { defineAslRules } from './rules.ts';

/** The context field of the call's language; its token is `leyyo.core.Call.language`. */
const call = defineAslRules<{ language: string }>('leyyo.core.Call', {
  language: { type: 'text', propagate: true },
});

/**
 * The language of the running call, e.g. found by a caller middleware from `Accept-Language`;
 * error texts and other translated texts are written in it.
 */
export interface CallLanguage {
  /** The language of the running call; the default when the call set none or outside a call. */
  readonly value: string;
  /** The language set by the running call, `undefined` when it set none. */
  readonly given: string | undefined;
  /** The language when a call sets none: `en` unless set in code at startup. */
  readonly default: string;
  /**
   * Sets the language of the running call, a BCP 47 tag (`tr`, `tr-TR`), written canonical.
   * @throws {DeveloperError} `leyyo.core.language.invalid` for a malformed tag,
   * `leyyo.core.asl.no-context` outside a call.
   */
  set(language: string): void;
  /**
   * Sets the default language, once at startup.
   * @throws {DeveloperError} `leyyo.core.language.invalid` for a malformed tag.
   */
  setDefault(language: string): void;
  /** Back to `en` as the default. Only for tests. */
  $testReset(): void;
}

class CallLanguageImpl implements CallLanguage {
  private _default = 'en';

  get value(): string {
    return call.language ?? this._default;
  }

  get given(): string | undefined {
    return call.language;
  }

  get default(): string {
    return this._default;
  }

  set(language: string): void {
    call.set('language', this._canonical(language));
  }

  setDefault(language: string): void {
    this._default = this._canonical(language);
  }

  $testReset(): void {
    this._default = 'en';
  }

  /** The canonical form of a BCP 47 tag (`tr-tr` → `tr-TR`). */
  private _canonical(language: string): string {
    let canonical: string | undefined;
    try {
      [canonical] = Intl.getCanonicalLocales(language);
    } catch {
      canonical = undefined;
    }
    if (canonical === undefined) {
      throw new DeveloperError('leyyo.core.language.invalid', `Not a language tag: ${language}`, {
        language,
        hint: 'The language is a BCP 47 tag, so texts and formats of every package can find it.',
        fix: "Pass a tag such as 'tr' or 'tr-TR': callLanguage.set('tr-TR'); a middleware that reads Accept-Language passes only a tag it parsed, or sets none.",
      });
    }
    return canonical;
  }
}

/** The language of the running call: `callLanguage.value`, set by a caller middleware. */
export const callLanguage: CallLanguage = new CallLanguageImpl();

/**
 * The error texts of the process: one text source set at startup, and the message of an error in
 * the language of the running call (`callLanguage`), for the error answers of the transports.
 */
export interface ErrorTexts {
  /** The text source; `undefined` until one is set. */
  readonly source: ErrorTextSource | undefined;
  /** Sets the text source of the process, e.g. a `MapErrorTextSource` filled from files. */
  use(source: ErrorTextSource): void;
  /**
   * The message of `error` in `language` (the language of the running call by default); its own
   * message when there is no source or no text.
   */
  localize(error: BaseError, language?: string): string;
  /** Drops the text source. Only for tests. */
  $testReset(): void;
}

class ErrorTextsImpl implements ErrorTexts {
  private _source: ErrorTextSource | undefined;

  get source(): ErrorTextSource | undefined {
    return this._source;
  }

  use(source: ErrorTextSource): void {
    this._source = source;
  }

  localize(error: BaseError, language: string = callLanguage.value): string {
    return this._source === undefined
      ? formatErrorText(error.message, error.params)
      : localizeError(error, language, this._source);
  }

  $testReset(): void {
    this._source = undefined;
  }
}

/** The error texts of the process: `errorTexts.use(source)` once, `errorTexts.localize(e)`. */
export const errorTexts: ErrorTexts = new ErrorTextsImpl();

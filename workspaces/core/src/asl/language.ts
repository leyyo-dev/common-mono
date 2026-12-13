import { DeveloperError, publicMessageOf, type BaseError } from '../errors/base.error.ts';
import { findErrorText, localizeError, type ErrorTextSource } from '../errors/error-text-source.ts';
import { languagePolicy } from './language-policy.ts';
import { aslInboundFilter, defineAslRules } from './rules.ts';
import { languageTags } from './language-tags.ts';

/**
 * The context fields of the call's language and locale; their tokens are
 * `leyyo.core.Call.language` and `leyyo.core.Call.locale`. Both are propagated, so both are
 * bounded: a language subtag has at most 8 letters, and a tag of 35 characters is the length
 * BCP 47 asks every implementation to take (a longer locale is refused when set).
 * @see BCP 47 (RFC 5646 2.1, 4.4.1)
 */
const call = defineAslRules<{ language: string; locale: string | undefined }>('leyyo.core.Call', {
  language: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 8 },
  locale: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 35 },
});

/** The accepted tag of a value from an incoming call; `undefined` drops it, as `set` refuses it. */
const acceptInbound = (value: unknown): string | undefined =>
  typeof value === 'string' ? languagePolicy.accept(value) : undefined;
aslInboundFilter(call.tokens.language, (value) => {
  const accepted = acceptInbound(value);
  return accepted === undefined ? undefined : languagePolicy.languageOf(accepted);
});
aslInboundFilter(call.tokens.locale, acceptInbound);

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
   * The default as the language policy accepted it (`en-GB`, `zh-Hant-TW` with
   * `@leyyo/i18n-locale`): the `locale` outside a call; `default` is its language subtag. The
   * fallback chains of texts end with it.
   */
  readonly defaultLocale: string;
  /**
   * The full locale of the running call as the language policy accepted it (`zh-Hant-TW`,
   * `pt-BR-x-legal` with `@leyyo/i18n-locale`; the language with the default policy); `value`
   * when the call set none. Texts, formats and `Content-Language` read it; everything else reads
   * `value`.
   */
  readonly locale: string;
  /**
   * Sets the language of the running call: the tag the language policy accepts for `tag`
   * (`languagePolicy.accept`) becomes `locale`, its language subtag `value` (`tr-TR` gives `tr`
   * with the default policy; `zh-Hant-TW` gives `zh` and `zh-Hant-TW` with `@leyyo/i18n-locale`).
   * @throws {DeveloperError} `leyyo.core.language.invalid` for a tag the policy does not accept,
   * `leyyo.core.asl.no-context` outside a call.
   */
  set(language: string): void;
  /**
   * Sets the language of the running call from a language that comes as data, not from code (the
   * stored preference of a user in a job, the header of a message): the tag the language policy
   * accepts for it, else the nearest one (`languagePolicy.negotiate`, which also reads a list
   * such as `tr-TR,en`), else none, and the call keeps its language. It never throws for the tag:
   * a job is not tried again and again for a language the service cannot take (i18n-140). Returns
   * the locale set, `undefined` when none was. `set` stays for code that passes a checked tag.
   * @throws {DeveloperError} `leyyo.core.asl.no-context` outside a call, when a tag is taken.
   */
  prefer(language: string): string | undefined;
  /**
   * Sets the default language, once at startup, through the language policy like `set`: the tag it
   * accepts is the `locale` outside a call, its language subtag the `default` and `value`
   * (`tr-TR` gives `tr` with the default policy).
   * @throws {DeveloperError} `leyyo.core.language.invalid` for a malformed tag or one the policy
   * does not accept.
   */
  setDefault(language: string): void;
  /** Back to `en` as the default. Only for tests. */
  $testReset(): void;
}

class CallLanguageImpl implements CallLanguage {
  private _default = 'en';
  /** The default as the policy accepted it (`zh-Hant-TW`), the locale outside a call. */
  private _defaultLocale = 'en';

  get value(): string {
    return call.language ?? this._default;
  }

  get given(): string | undefined {
    return call.language;
  }

  get default(): string {
    return this._default;
  }

  get defaultLocale(): string {
    return this._defaultLocale;
  }

  get locale(): string {
    return call.locale ?? call.language ?? this._defaultLocale;
  }

  set(language: string): void {
    const accepted = languagePolicy.accept(language);
    if (accepted === undefined) {
      throw new DeveloperError(
        'leyyo.core.language.invalid',
        `Not a language the service accepts: ${language}`,
        {
          language,
          hint: 'The language policy (languagePolicy) decides which tags a call can carry, so texts, formats and Content-Language agree; the default takes ISO 639-1 languages only.',
          fix: "Pass a tag the policy accepts, such as 'tr' or 'tr-TR'; a middleware that reads Accept-Language passes only what languagePolicy.negotiate answered, or sets none. Regions, scripts and custom locales need a locale package (locales.attach() of @leyyo/i18n-locale).",
        },
      );
    }
    call.setAll({ language: languagePolicy.languageOf(accepted), locale: accepted });
  }

  prefer(language: string): string | undefined {
    const accepted = languagePolicy.accept(language) ?? languagePolicy.negotiate(language);
    if (accepted !== undefined) {
      call.setAll({ language: languagePolicy.languageOf(accepted), locale: accepted });
    }
    return accepted;
  }

  setDefault(language: string): void {
    // Through the policy like a call's language, so the default is a language the service accepts
    // and `value` is its language subtag in and outside calls.
    this._canonical(language);
    const accepted = languagePolicy.accept(language);
    if (accepted === undefined) {
      throw new DeveloperError(
        'leyyo.core.language.invalid',
        `Not a language the service accepts: ${language}`,
        {
          language,
          hint: 'The default language is taken like the language of a call: the language policy (languagePolicy) decides which tags the service accepts; the default takes ISO 639-1 languages only.',
          fix: "Pass a tag the policy accepts: callLanguage.setDefault('tr'). For regions, scripts and custom locales attach a locale package (locales.attach() of @leyyo/i18n-locale) first.",
        },
      );
    }
    this._default = languagePolicy.languageOf(accepted);
    this._defaultLocale = accepted;
  }

  $testReset(): void {
    this._default = 'en';
    this._defaultLocale = 'en';
  }

  /**
   * The canonical form of a BCP 47 tag (`tr-tr` → `tr-TR`).
   * @see BCP 47
   */
  private _canonical(language: string): string {
    const canonical = languageTags.canonical(language);
    if (canonical === undefined) {
      throw new DeveloperError('leyyo.core.language.invalid', `Not a language tag: ${language}`, {
        language,
        hint: 'The language is a BCP 47 tag, so texts and formats of every package can find it.',
        fix: "Pass a tag such as 'tr' or 'tr-TR': callLanguage.setDefault('tr').",
      });
    }
    return canonical;
  }
}

/** The language of the messages written in code (`@ErrorDef({ message })`). */
const DEFAULT_MESSAGE_LANGUAGE = 'en';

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
   * The message of `error` in `language` (the locale of the running call by default,
   * `callLanguage.locale`); its own message when there is no source or no text.
   */
  localize(error: BaseError, language?: string): string;
  /**
   * The language the message of `error` is written in for `language` (the locale of the running
   * call by default): that language when the source has a text of the error, else `en`, the
   * language of the messages in code. An answer's `Content-Language` says it, so it never names a
   * language its message is not in.
   */
  languageOf(error: BaseError, language?: string): string;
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

  localize(error: BaseError, language: string = callLanguage.locale): string {
    // The text goes to the caller: a template is filled with the masked params.
    return this._source === undefined
      ? publicMessageOf(error)
      : localizeError(error, language, this._source);
  }

  languageOf(error: BaseError, language: string = callLanguage.locale): string {
    return this._source !== undefined && findErrorText(error, language, this._source) !== undefined
      ? language
      : DEFAULT_MESSAGE_LANGUAGE;
  }

  $testReset(): void {
    this._source = undefined;
  }
}

/** The error texts of the process: `errorTexts.use(source)` once, `errorTexts.localize(e)`. */
export const errorTexts: ErrorTexts = new ErrorTextsImpl();

import { DeveloperError } from '../errors/base.error.ts';
import { languageTags } from './language-tags.ts';

/**
 * Which language tags a service accepts and how it picks one for a caller. leyyo/core has a
 * default (ISO 639-1 languages only); a locale package such as `@leyyo/i18n-locale` puts its own
 * in place with `languagePolicy.use(...)`, so every transport and `callLanguage.set` agree.
 * @see ISO 639-1
 */
export interface LanguagePolicy {
  /**
   * The tag the service takes for `tag`, canonical (`tr-TR` → `tr` by default); `undefined` when
   * the service does not accept it or it is malformed.
   */
  accept(tag: string): string | undefined;
  /**
   * The best accepted tag for an `Accept-Language` value, by `q`, then by order; `undefined` when
   * the caller asks for nothing the service accepts.
   */
  negotiate(header: string): string | undefined;
  /** The language subtag of an accepted tag: `zh` of `zh-Hant-TW`. */
  languageOf(tag: string): string;
}

/**
 * The language policy of the process: the default until a locale package calls `use` once at
 * startup. It answers as the policy in use, so callers ask `languagePolicy.accept(tag)`.
 */
export interface LanguagePolicyHook extends LanguagePolicy {
  /** The policy in use: the default, or the one given to `use`. */
  readonly current: LanguagePolicy;
  /** Whether a policy was given to `use`. */
  readonly isUsed: boolean;
  /**
   * Puts a policy in place, once at startup.
   * @throws {DeveloperError} `leyyo.core.language-policy.repeated` for a second policy.
   */
  use(policy: LanguagePolicy): void;
  /** Back to the default policy. Only for tests. */
  $testReset(): void;
}

/**
 * A two-letter language subtag of ISO 639-1.
 * @see ISO 639-1
 */
const ISO_639_1 = /^[a-z]{2}$/;

/**
 * The default policy: ISO 639-1 languages only, a longer tag taken as its language.
 * @see ISO 639-1
 */
class IsoLanguagePolicyImpl implements LanguagePolicy {
  accept(tag: string): string | undefined {
    const language = languageTags.canonical(tag)?.split('-')[0];
    return language !== undefined && ISO_639_1.test(language) ? language : undefined;
  }

  negotiate(header: string): string | undefined {
    for (const range of languageTags.rangesOf(header)) {
      const tag = this.accept(range.tag);
      if (tag !== undefined) {
        return tag;
      }
    }
    return undefined;
  }

  languageOf(tag: string): string {
    return tag.split('-')[0] ?? tag;
  }
}

class LanguagePolicyHookImpl implements LanguagePolicyHook {
  private readonly _default: LanguagePolicy = new IsoLanguagePolicyImpl();
  private _used: LanguagePolicy | undefined;

  get current(): LanguagePolicy {
    return this._used ?? this._default;
  }

  get isUsed(): boolean {
    return this._used !== undefined;
  }

  use(policy: LanguagePolicy): void {
    if (this._used !== undefined) {
      throw new DeveloperError(
        'leyyo.core.language-policy.repeated',
        'A second language policy was given',
        {
          hint: 'One policy decides which languages the whole process accepts; a second one would make transports and texts disagree.',
          fix: 'Call languagePolicy.use(...) once at startup, through one locale package (e.g. locales.attach() of @leyyo/i18n-locale).',
        },
      );
    }
    this._used = policy;
  }

  accept(tag: string): string | undefined {
    return this.current.accept(tag);
  }

  negotiate(header: string): string | undefined {
    return this.current.negotiate(header);
  }

  languageOf(tag: string): string {
    return this.current.languageOf(tag);
  }

  $testReset(): void {
    this._used = undefined;
  }
}

/**
 * The language policy of the process: `languagePolicy.accept('tr-TR')` (`tr` by default),
 * `languagePolicy.negotiate('tr-TR,en;q=0.8')`; a locale package calls `languagePolicy.use(...)`.
 */
export const languagePolicy: LanguagePolicyHook = new LanguagePolicyHookImpl();

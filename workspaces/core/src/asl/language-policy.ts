import { DeveloperError } from '../errors/base.error.ts';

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
    const language = this._canonical(tag)?.split('-')[0];
    return language !== undefined && ISO_639_1.test(language) ? language : undefined;
  }

  negotiate(header: string): string | undefined {
    const tags: { tag: string; q: number; order: number }[] = [];
    header.split(',').forEach((part, order) => {
      const [raw = '', ...params] = part.split(';').map((p) => p.trim());
      const q = params.find((p) => p.startsWith('q='));
      const weight = q === undefined ? 1 : Number(q.slice(2));
      const tag = raw === '' || raw === '*' ? undefined : this.accept(raw);
      if (tag !== undefined && Number.isFinite(weight) && weight > 0) {
        tags.push({ tag, q: weight, order });
      }
    });
    return tags.sort((a, b) => b.q - a.q || a.order - b.order)[0]?.tag;
  }

  languageOf(tag: string): string {
    return tag.split('-')[0] ?? tag;
  }

  /**
   * The canonical form of a BCP 47 tag, lower case language first; `undefined` when malformed.
   * @see BCP 47
   */
  private _canonical(tag: string): string | undefined {
    try {
      return Intl.getCanonicalLocales(tag)[0];
    } catch {
      return undefined;
    }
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

/** One entry of an `Accept-Language` value: a tag as the caller wrote it, and its weight. */
export interface LanguageRange {
  /** The tag as written (`tr-TR`); never `*`. */
  readonly tag: string;
  /** Its weight, `0` exclusive to `1`. */
  readonly q: number;
}

/**
 * BCP 47 language tags and `Accept-Language` values, read the same way by the core, the rule
 * packages and the locales of leyyo/i18n-mono.
 * @see BCP 47
 * @see RFC 9110 12.5.4
 */
export interface LanguageTags {
  /**
   * The canonical form of a tag (`Intl.getCanonicalLocales`: `TR-tr` → `tr-TR`); `undefined`
   * when it is not a well-formed BCP 47 tag.
   */
  canonical(tag: string): string | undefined;
  /**
   * The entries of an `Accept-Language` value, best first (by `q`, then by order). `*`, empty
   * entries, `q=0` and weights that are no `qvalue` (`q=2`, `q=abc`, `q=`) are left out; the `q`
   * parameter is matched in any case. The tags are not checked here.
   */
  rangesOf(header: string): readonly LanguageRange[];
}

/** A `qvalue`: `0` to `1` with at most three decimals. */
const QVALUE = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/;

class LanguageTagsImpl implements LanguageTags {
  canonical(tag: string): string | undefined {
    try {
      return Intl.getCanonicalLocales(tag)[0];
    } catch {
      return undefined;
    }
  }

  rangesOf(header: string): readonly LanguageRange[] {
    const ranges: { tag: string; q: number; order: number }[] = [];
    header.split(',').forEach((part, order) => {
      const [tag = '', ...params] = part.split(';').map((p) => p.trim());
      const q = params.find((p) => /^q=/i.test(p));
      const weight = q === undefined ? 1 : this._weightOf(q.slice(2));
      if (tag !== '' && tag !== '*' && weight !== undefined && weight > 0) {
        ranges.push({ tag, q: weight, order });
      }
    });
    return ranges.sort((a, b) => b.q - a.q || a.order - b.order).map(({ tag, q }) => ({ tag, q }));
  }

  /** The weight of a `qvalue`; `undefined` when it is none. */
  private _weightOf(value: string): number | undefined {
    return QVALUE.test(value) ? Number(value) : undefined;
  }
}

/** Language tags and `Accept-Language` values. */
export const languageTags: LanguageTags = new LanguageTagsImpl();

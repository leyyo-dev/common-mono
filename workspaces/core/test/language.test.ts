import { afterEach, describe, expect, it } from 'vitest';
import {
  asl,
  callLanguage,
  ConflictError,
  DeveloperError,
  ErrorDef,
  errorTexts,
  languagePolicy,
  MapErrorTextSource,
  type LanguagePolicy,
} from '@leyyo/core';

@ErrorDef({ message: 'Order {{orderId}} is locked', fqn: 'language-test.OrderLockedError' })
class OrderLockedError extends ConflictError {}

/** A policy that takes every well-formed tag as it is, as a locale package would. */
const anyLocale: LanguagePolicy = {
  accept: (tag) => {
    try {
      return Intl.getCanonicalLocales(tag)[0];
    } catch {
      return undefined;
    }
  },
  negotiate: (header) => anyLocale.accept(header.split(',')[0] ?? ''),
  languageOf: (tag) => new Intl.Locale(tag).language,
};

afterEach(() => {
  callLanguage.$testReset();
  errorTexts.$testReset();
  languagePolicy.$testReset();
});

describe('[28.1] the language of the call', () => {
  it('[28.1.1] the call sets it; the default answers when it does not', () => {
    expect(callLanguage.value).toBe('en');
    expect(callLanguage.given).toBeUndefined();
    asl.$test({}, () => {
      expect(callLanguage.value).toBe('en');
      callLanguage.set('tr-tr');
      expect(callLanguage.value).toBe('tr');
      expect(callLanguage.given).toBe('tr');
    });
    expect(callLanguage.value).toBe('en');
    callLanguage.setDefault('de');
    expect(callLanguage.default).toBe('de');
    expect(callLanguage.value).toBe('de');
  });

  it('[28.1.2] a malformed tag and a set outside a call are developer errors', () => {
    expect(() => {
      callLanguage.setDefault('not a tag!');
    }).toThrow(DeveloperError);
    expect(() => {
      callLanguage.set('tr');
    }).toThrow(DeveloperError);
    asl.$test({}, () => {
      expect(() => {
        callLanguage.set('x y');
      }).toThrow(DeveloperError);
      expect(() => {
        callLanguage.set('en-Foo-Bar');
      }).toThrow(DeveloperError);
    });
  });

  it('[28.1.3] a locale keeps its language apart under a policy that accepts locales', () => {
    expect(callLanguage.locale).toBe('en');
    languagePolicy.use(anyLocale);
    asl.$test({}, () => {
      callLanguage.set('zh-hant-tw');
      expect(callLanguage.value).toBe('zh');
      expect(callLanguage.locale).toBe('zh-Hant-TW');
      callLanguage.set('pt-BR-X-Legal');
      expect(callLanguage.value).toBe('pt');
      expect(callLanguage.locale).toBe('pt-BR-x-legal');
      callLanguage.set('tr');
      expect(callLanguage.locale).toBe('tr');
    });
  });
});

describe('[28.2] error texts of the process', () => {
  it('[28.2.1] the error in the language of the call, its own message without a text', () => {
    const error = new OrderLockedError({ orderId: 7 });
    expect(errorTexts.localize(error)).toBe('Order 7 is locked');
    errorTexts.use(
      new MapErrorTextSource({
        tr: { 'language-test.OrderLockedError': '{{orderId}} numaralı sipariş kilitli' },
      }),
    );
    expect(errorTexts.source).toBeDefined();
    expect(errorTexts.localize(error)).toBe('Order 7 is locked');
    asl.$test({}, () => {
      callLanguage.set('tr-TR');
      expect(errorTexts.localize(error)).toBe('7 numaralı sipariş kilitli');
      expect(errorTexts.localize(error, 'en')).toBe('Order 7 is locked');
      // The default policy keeps the language of the tag only.
      expect(callLanguage.value).toBe('tr');
      expect(callLanguage.locale).toBe('tr');
      expect(errorTexts.localize(error)).toBe('7 numaralı sipariş kilitli');
    });
  });
});

describe('[28.3] the language policy', () => {
  it('[28.3.1] the default accepts ISO 639-1 languages only, a longer tag as its language', () => {
    expect(languagePolicy.isUsed).toBe(false);
    expect(languagePolicy.accept('tr-TR')).toBe('tr');
    expect(languagePolicy.accept('zh-Hant-TW')).toBe('zh');
    expect(languagePolicy.accept('EN')).toBe('en');
    expect(languagePolicy.accept('fil')).toBeUndefined();
    expect(languagePolicy.accept('x y')).toBeUndefined();
    expect(languagePolicy.languageOf('tr')).toBe('tr');
    asl.$test({}, () => {
      callLanguage.set('pt-BR');
      expect(callLanguage.value).toBe('pt');
      expect(callLanguage.locale).toBe('pt');
      expect(() => {
        callLanguage.set('fil');
      }).toThrow(DeveloperError);
    });
  });

  it('[28.3.2] the default negotiates Accept-Language by q, then by order', () => {
    expect(languagePolicy.negotiate('fil, en;q=0.5, tr-TR;q=0.8, *, de;q=0')).toBe('tr');
    expect(languagePolicy.negotiate('en;q=0.5, de')).toBe('de');
    expect(languagePolicy.negotiate('fil, *')).toBeUndefined();
    expect(languagePolicy.negotiate('')).toBeUndefined();
  });

  it('[28.3.3] use puts a policy in place once; a second one is a developer error', () => {
    languagePolicy.use(anyLocale);
    expect(languagePolicy.isUsed).toBe(true);
    expect(languagePolicy.current).toBe(anyLocale);
    expect(languagePolicy.accept('pt-br')).toBe('pt-BR');
    expect(() => {
      languagePolicy.use(anyLocale);
    }).toThrow(DeveloperError);
    languagePolicy.$testReset();
    expect(languagePolicy.accept('pt-br')).toBe('pt');
  });
});

import { afterEach, describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  callLanguage,
  ConflictError,
  DeveloperError,
  ErrorDef,
  errorI18n,
  languagePolicy,
  type LanguagePolicy,
  languageTags,
  defineNamespace,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

/** The FQN prefix of the errors of this test file. */
const FQN = defineNamespace('language-test');

@ErrorDef(FQN, { message: 'Order {{orderId}} is locked' })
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
  errorI18n.$testReset();
  languagePolicy.$testReset();
});

describe('the language of the call', () => {
  test('[common-t795] the call sets it; the default answers when it does not', () => {
    assert.equal(callLanguage.value, 'en');
    assert.equal(callLanguage.given, undefined);
    asl.$test({}, () => {
      assert.equal(callLanguage.value, 'en');
      callLanguage.set('tr-tr');
      assert.equal(callLanguage.value, 'tr');
      assert.equal(callLanguage.given, 'tr');
    });
    assert.equal(callLanguage.value, 'en');
    callLanguage.setDefault('de');
    assert.equal(callLanguage.default, 'de');
    assert.equal(callLanguage.value, 'de');
  });

  test('[common-t796] a malformed tag and a set outside a call are developer errors', () => {
    assert.throws(() => {
      callLanguage.setDefault('not a tag!');
    }, DeveloperError);
    assert.throws(() => {
      callLanguage.set('tr');
    }, DeveloperError);
    asl.$test({}, () => {
      assert.throws(() => {
        callLanguage.set('x y');
      }, DeveloperError);
      assert.throws(() => {
        callLanguage.set('en-Foo-Bar');
      }, DeveloperError);
    });
  });

  test('[common-t1913] prefer takes the accepted or nearest tag of data and never throws for it', () => {
    asl.$test({}, () => {
      assert.equal(callLanguage.prefer('x y'), undefined);
      assert.equal(callLanguage.value, 'en');
      assert.equal(callLanguage.given, undefined);
      assert.equal(callLanguage.prefer('tr-TR,en;q=0.8'), 'tr');
      assert.equal(callLanguage.value, 'tr');
      // A later tag the policy refuses keeps the language set before.
      assert.equal(callLanguage.prefer('en-Foo-Bar'), undefined);
      assert.equal(callLanguage.value, 'tr');
      assert.equal(callLanguage.prefer('de-AT'), 'de');
      assert.equal(callLanguage.locale, 'de');
    });
  });

  test('[common-t797] a locale keeps its language apart under a policy that accepts locales', () => {
    assert.equal(callLanguage.locale, 'en');
    languagePolicy.use(anyLocale);
    asl.$test({}, () => {
      callLanguage.set('zh-hant-tw');
      assert.equal(callLanguage.value, 'zh');
      assert.equal(callLanguage.locale, 'zh-Hant-TW');
      callLanguage.set('pt-BR-X-Legal');
      assert.equal(callLanguage.value, 'pt');
      assert.equal(callLanguage.locale, 'pt-BR-x-legal');
      callLanguage.set('tr');
      assert.equal(callLanguage.locale, 'tr');
    });
  });

  test('[common-t798] the default goes through the policy: its language as the value, refused tags refused', () => {
    callLanguage.setDefault('tr-TR');
    assert.equal(callLanguage.default, 'tr');
    assert.equal(callLanguage.value, 'tr');
    assert.equal(callLanguage.locale, 'tr');
    assert.throws(() => {
      callLanguage.setDefault('tlh');
    }, DeveloperError);
    assert.equal(callLanguage.default, 'tr');
    languagePolicy.use(anyLocale);
    callLanguage.setDefault('zh-hant-tw');
    assert.equal(callLanguage.default, 'zh');
    assert.equal(callLanguage.locale, 'zh-Hant-TW');
    asl.$test({}, () => {
      assert.equal(callLanguage.value, 'zh');
      callLanguage.set('pt-BR');
      assert.equal(callLanguage.locale, 'pt-BR');
    });
  });

  test('[common-t799] defaultLocale keeps the default as accepted, also inside a call', () => {
    assert.equal(callLanguage.defaultLocale, 'en');
    languagePolicy.use(anyLocale);
    callLanguage.setDefault('en-gb');
    assert.equal(callLanguage.default, 'en');
    assert.equal(callLanguage.defaultLocale, 'en-GB');
    asl.$test({}, () => {
      callLanguage.set('pt-BR');
      assert.equal(callLanguage.defaultLocale, 'en-GB');
    });
  });
});

describe('error texts of the process', () => {
  test('[common-t1359] a localized text is filled with the masked params, also without a text of its own', () => {
    const error = new ConflictError('User {{email}} is taken', { email: 'ada@example.com' });
    assert.ok(!errorI18n.localize(error).includes('ada@example.com'));
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: { 'leyyo.core.ConflictError': '{{email}} alınmış' },
    };
    errorI18n.use({ text: (key, locale) => translations[locale]?.[key] });
    assert.ok(!errorI18n.localize(error, 'tr').includes('ada@example.com'));
    assert.ok(errorI18n.localize(error, 'tr').endsWith(' alınmış'));
  });

  test('[common-t800] the error in the language of the call, its own message without a text', () => {
    const error = new OrderLockedError({ orderId: 7 });
    assert.equal(errorI18n.localize(error), 'Order 7 is locked');
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: { 'language-test.OrderLockedError': '{{orderId}} numaralı sipariş kilitli' },
    };
    errorI18n.use({ text: (key, locale) => translations[locale]?.[key] });
    assert.notEqual(errorI18n.source, undefined);
    assert.equal(errorI18n.localize(error), 'Order 7 is locked');
    asl.$test({}, () => {
      callLanguage.set('tr-TR');
      assert.equal(errorI18n.localize(error), '7 numaralı sipariş kilitli');
      assert.equal(errorI18n.localize(error, 'en'), 'Order 7 is locked');
      // The default policy keeps the language of the tag only.
      assert.equal(callLanguage.value, 'tr');
      assert.equal(callLanguage.locale, 'tr');
      assert.equal(errorI18n.localize(error), '7 numaralı sipariş kilitli');
    });
  });
});

describe('the language policy', () => {
  test('[common-t801] the default accepts ISO 639-1 languages only, a longer tag as its language', () => {
    assert.equal(languagePolicy.isUsed, false);
    assert.equal(languagePolicy.accept('tr-TR'), 'tr');
    assert.equal(languagePolicy.accept('zh-Hant-TW'), 'zh');
    assert.equal(languagePolicy.accept('EN'), 'en');
    assert.equal(languagePolicy.accept('fil'), undefined);
    assert.equal(languagePolicy.accept('x y'), undefined);
    assert.equal(languagePolicy.languageOf('tr'), 'tr');
    asl.$test({}, () => {
      callLanguage.set('pt-BR');
      assert.equal(callLanguage.value, 'pt');
      assert.equal(callLanguage.locale, 'pt');
      assert.throws(() => {
        callLanguage.set('fil');
      }, DeveloperError);
    });
  });

  test('[common-t802] the default negotiates Accept-Language by q, then by order', () => {
    assert.equal(languagePolicy.negotiate('fil, en;q=0.5, tr-TR;q=0.8, *, de;q=0'), 'tr');
    assert.equal(languagePolicy.negotiate('en;q=0.5, de'), 'de');
    assert.equal(languagePolicy.negotiate('fil, *'), undefined);
    assert.equal(languagePolicy.negotiate(''), undefined);
  });

  test('[common-t803] use puts a policy in place once; a second one is a developer error', () => {
    languagePolicy.use(anyLocale);
    assert.equal(languagePolicy.isUsed, true);
    assert.equal(languagePolicy.current, anyLocale);
    assert.equal(languagePolicy.accept('pt-br'), 'pt-BR');
    assert.throws(() => {
      languagePolicy.use(anyLocale);
    }, DeveloperError);
    languagePolicy.$testReset();
    assert.equal(languagePolicy.accept('pt-br'), 'pt');
  });
});

describe('a limit of the default policy', () => {
  test('[common-t2255] a caller of the default policy gets only the languages of its limit; a tag set by code, a policy given to use and no set are not limited (nvl-1033)', () => {
    onTestFinished(() => {
      languagePolicy.limitDefault(() => undefined);
    });
    const allowed = new Set(['en', 'tr']);
    let limit: ReadonlySet<string> | undefined = allowed;
    languagePolicy.limitDefault(() => limit);
    assert.equal(languagePolicy.negotiate('tr-TR'), 'tr');
    assert.equal(languagePolicy.negotiate('de-DE,tr;q=0.8'), 'tr');
    assert.equal(languagePolicy.negotiate('de-DE,fr;q=0.8'), undefined);
    assert.equal(languagePolicy.accept('de-DE'), 'de');
    limit = undefined;
    assert.equal(languagePolicy.negotiate('de-DE'), 'de');
    limit = allowed;
    languagePolicy.use({
      accept: (tag) => tag,
      negotiate: (header) => header,
      languageOf: (tag) => tag,
    });
    assert.equal(languagePolicy.negotiate('de'), 'de');
  });
});

describe('language tags', () => {
  test('[common-t804] canonical spells a tag the standard way and refuses a malformed one', () => {
    assert.equal(languageTags.canonical('TR-tr'), 'tr-TR');
    assert.equal(languageTags.canonical('en_US'), undefined);
    assert.equal(languageTags.canonical(''), undefined);
  });

  test('[common-t805] an Accept-Language value comes best first; *, q=0 and bad weights are left out', () => {
    testMatch.same(
      languageTags.rangesOf('tr-TR, en;Q=0.8, de;q=0.9, *;q=0.1, fr;q=0, nl;q=2, it;q='),
      [
        { tag: 'tr-TR', q: 1 },
        { tag: 'de', q: 0.9 },
        { tag: 'en', q: 0.8 },
      ],
    );
    testMatch.same(languageTags.rangesOf(''), []);
  });

  test('[common-t806] the default policy negotiates with them: Q in any case, a q above 1 refused', () => {
    assert.equal(languagePolicy.negotiate('nl;q=2, en;Q=0.5'), 'en');
  });
});

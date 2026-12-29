import { afterEach, beforeEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  callLanguage,
  ConflictError,
  defineNamespace,
  DeveloperError,
  errorI18n,
  ErrorDef,
  Fqn,
  languagePolicy,
  lifecycleExtensions,
  logger,
  NotFoundError,
  packageAssets,
  packageGuard,
  propagation,
  runInScope,
  testResets,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { i18n } from '@leyyo/common-i18n';

let root = '';

function write(where: 'package' | 'app', language: string, value: unknown): void {
  const dir = join(root, where, 'assets', 'i18n');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${language}.json`), JSON.stringify(value));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'leyyo-i18n-'));
  packageGuard.register('@test/shop', pathToFileURL(join(root, 'package', 'guard.js')).href);
  packageAssets.useAppDir(join(root, 'app', 'assets'));
  write('package', 'en', {
    'test.shop.OrderStatus': { open: 'Open', closed: 'Closed', 'open#hint': 'Not paid yet' },
    'test.shop.error': {
      OrderMissingError: 'Order {{id}} was not found',
      OrderGoneError: 'Order {{id}} is gone',
    },
  });
  write('package', 'tr', { 'test.shop.OrderStatus': { open: 'Açık' } });
});

afterEach(() => {
  languagePolicy.$testReset();
  i18n.$testReset();
  packageAssets.$testReset();
  packageGuard.$testReset('@test/shop');
  rmSync(root, { recursive: true, force: true });
});

describe('plurals', () => {
  test('[common-t2257] a number in count picks the plural form of the language, else other, else the key itself; without count nothing changes (nvl-1033)', () => {
    write('app', 'en', {
      'test.shop.Stock': {
        'left#one': '{{count}} bike left',
        'left#other': '{{count}} bikes left',
        title: 'Stock of {{count}}',
      },
    });
    write('app', 'tr', { 'test.shop.Stock': { 'left#other': '{{count}} bisiklet kaldı' } });
    write('app', 'pl', {
      'test.shop.Stock': {
        'left#one': 'Został {{count}} rower',
        'left#few': 'Zostały {{count}} rowery',
        'left#many': 'Zostało {{count}} rowerów',
        'left#other': 'Zostało {{count}} roweru',
      },
    });
    const left = (language: string, count: number): string | undefined =>
      i18n.find('test.shop.Stock', 'left', { language, params: { count } });
    assert.deepEqual(
      [left('en', 1), left('en', 5), left('en', 0)],
      ['1 bike left', '5 bikes left', '0 bikes left'],
    );
    // Turkish has no plural of nouns after a number: one form, `other`.
    assert.deepEqual([left('tr', 1), left('tr', 5)], ['1 bisiklet kaldı', '5 bisiklet kaldı']);
    assert.deepEqual(
      [left('pl', 1), left('pl', 3), left('pl', 5), left('pl', 1.5)],
      ['Został 1 rower', 'Zostały 3 rowery', 'Zostało 5 rowerów', 'Zostało 1.5 roweru'],
    );
    assert.equal(
      i18n.show('test.shop.Stock', 'left', { language: 'en', params: { count: 2 } }),
      '2 bikes left',
    );
    // A text without forms takes count as any param; without count there is no form to pick.
    assert.equal(
      i18n.find('test.shop.Stock', 'title', { language: 'en', params: { count: 3 } }),
      'Stock of 3',
    );
    assert.equal(i18n.find('test.shop.Stock', 'left', { language: 'en' }), undefined);
    assert.equal(
      i18n.find('test.shop.Stock', 'left#one', { language: 'en', params: { count: 7 } }),
      '7 bike left',
    );
  });
});

describe('the languages the application serves', () => {
  test("[common-t2256] with text files of its own a caller gets only their languages and the default; with only a package's files every language (nvl-1033)", () => {
    // The package has en and tr, the application nothing: a package says nothing of what the
    // application serves.
    assert.equal(languagePolicy.negotiate('de-DE'), 'de');
    write('app', 'en', { 'test.shop.Note': { hello: 'Hello' } });
    write('app', 'tr', { 'test.shop.Note': { hello: 'Merhaba' } });
    i18n.load();
    assert.equal(languagePolicy.negotiate('de-DE,de;q=0.9'), undefined);
    assert.equal(languagePolicy.negotiate('tr-TR'), 'tr');
    assert.equal(languagePolicy.negotiate('de-DE,tr;q=0.5'), 'tr');
    // A default set by config is taken, and served, without a file of its own.
    onTestFinished(() => {
      callLanguage.setDefault('en');
    });
    callLanguage.setDefault('fr');
    assert.equal(languagePolicy.negotiate('fr-FR'), 'fr');
    assert.equal(languagePolicy.negotiate('de'), undefined);
  });
});

describe('finding', () => {
  test("[common-t1912] show gives the key or another language's text and warns once per text and language", () => {
    const lines = logger.$testCapture();
    onTestFinished(() => {
      logger.$testReset();
    });
    assert.equal(i18n.show('test.shop.OrderStatus', 'open', { language: 'tr' }), 'Açık');
    assert.equal(i18n.show('test.shop.OrderStatus', 'gone', { language: 'tr' }), 'gone');
    assert.equal(i18n.show('test.shop.OrderStatus', 'gone', { language: 'tr-TR' }), 'gone');
    i18n.useFallback((language) => [language, 'en']);
    assert.equal(i18n.show('test.shop.OrderStatus', 'closed', { language: 'tr' }), 'Closed');
    assert.equal(i18n.show('test.shop.OrderStatus', 'closed', { language: 'en' }), 'Closed');
    testMatch.same(
      lines
        .filter((l) => l.message === 'a text is missing in the language of the call')
        .map((l) => [l.fields?.['key'], l.fields?.['language'], l.fields?.['shownIn']]),
      [
        ['gone', 'tr', undefined],
        ['closed', 'tr', 'en'],
      ],
    );
    // find stays quiet: a text that may be missing.
    assert.equal(i18n.find('test.shop.OrderStatus', 'other', { language: 'tr' }), undefined);
    assert.equal(lines.filter((l) => l.level === 'warn').length, 2);
  });

  test('[common-t2246] a placeholder without a value among the params is left out with one space and warned about once; without params the text is unfilled (nvl-1026)', () => {
    const lines = logger.$testCapture();
    onTestFinished(() => {
      logger.$testReset();
    });
    i18n.ota.apply(
      'en',
      { 'test.shop.Mail': { shipped: 'Order {{orderNo}} of {{name}} is on its way' } },
      { actor: 'test' },
    );
    const find = (params?: Record<string, unknown>): string | undefined =>
      i18n.find('test.shop.Mail', 'shipped', { language: 'en', ...(params ? { params } : {}) });
    assert.equal(find({ orderNo: 7, name: 'Ada' }), 'Order 7 of Ada is on its way');
    assert.equal(find({ name: 'Ada' }), 'Order of Ada is on its way');
    // Without params the text comes unfilled, for a later step (a template) to fill.
    assert.equal(find(), 'Order {{orderNo}} of {{name}} is on its way');
    assert.equal(find({}), 'Order of is on its way');
    // A value that reads like a placeholder stays as it is.
    assert.equal(find({ orderNo: '{{name}}' }), 'Order {{name}} of is on its way');
    testMatch.same(
      lines
        .filter((l) => l.message === 'a placeholder of a text has no value')
        .map((l) => l.fields?.['placeholder']),
      ['orderNo', 'name'],
    );
  });

  test("[common-t2247] show gives the default language's text for a language nobody translated, never its key, and warns once (nvl-1043)", () => {
    const lines = logger.$testCapture();
    onTestFinished(() => {
      logger.$testReset();
    });
    i18n.ota.apply('en', { 'test.shop.Mail': { footer: 'See you soon' } }, { actor: 'test' });
    assert.equal(i18n.show('test.shop.Mail', 'footer', { language: 'de' }), 'See you soon');
    assert.equal(i18n.show('test.shop.Mail', 'footer', { language: 'de-AT' }), 'See you soon');
    // find stays as it was: a text that may be missing.
    assert.equal(i18n.find('test.shop.Mail', 'footer', { language: 'de' }), undefined);
    // In no language at all: the key.
    assert.equal(i18n.show('test.shop.Mail', 'header', { language: 'de' }), 'header');
    testMatch.same(
      lines
        .filter((l) => l.message === 'a text is missing in the language of the call')
        .map((l) => [l.fields?.['key'], l.fields?.['language'], l.fields?.['shownIn']]),
      [
        ['footer', 'de', 'en'],
        ['header', 'de', undefined],
      ],
    );
  });

  test('[common-t1181] finds a text by root and key in a language, then in its base language', () => {
    testMatch.same(i18n.languages, ['en', 'tr']);
    assert.equal(i18n.find('test.shop.OrderStatus', 'open', { language: 'en' }), 'Open');
    assert.equal(i18n.find('test.shop.OrderStatus', 'open', { language: 'tr-TR' }), 'Açık');
    assert.equal(i18n.find('test.shop.OrderStatus', 'closed', { language: 'tr' }), undefined);
    assert.equal(i18n.find('test.shop.OrderStatus', 'open', { language: 'de' }), undefined);
  });

  test('[common-t1797] languageOf names the language whose text find gives, through the fallback', () => {
    assert.equal(i18n.languageOf('test.shop.OrderStatus', 'open', { language: 'tr-TR' }), 'tr');
    assert.equal(i18n.languageOf('test.shop.OrderStatus', 'closed', { language: 'tr' }), undefined);
    i18n.useFallback((language) => [language, 'en']);
    assert.equal(i18n.find('test.shop.OrderStatus', 'closed', { language: 'tr' }), 'Closed');
    assert.equal(i18n.languageOf('test.shop.OrderStatus', 'closed', { language: 'tr' }), 'en');
    i18n.useFallback(undefined);
  });

  test('[common-t1182] a variation is its own key and never falls back to the plain text', () => {
    assert.equal(
      i18n.find('test.shop.OrderStatus', 'open#hint', { language: 'en' }),
      'Not paid yet',
    );
    assert.equal(i18n.find('test.shop.OrderStatus', 'closed#hint', { language: 'en' }), undefined);
  });

  test('[common-t1183] fills params and takes the language of the call', async () => {
    await runInScope('test', () => {
      callLanguage.set('en-GB');
      assert.equal(
        i18n.find('test.shop.error', 'OrderMissingError', { params: { id: 7 } }),
        'Order 7 was not found',
      );
      return Promise.resolve();
    });
  });
});

describe('layers', () => {
  test('[common-t1184] the application, a text server and OTA win in that order', async () => {
    write('app', 'en', { 'test.shop.OrderStatus': { open: 'Opened', closed: 'Done' } });
    i18n.useRemote({
      name: 'server',
      load: () => Promise.resolve({ en: { 'test.shop.OrderStatus': { closed: 'Finished' } } }),
    });
    await i18n.loadRemote();
    assert.equal(i18n.find('test.shop.OrderStatus', 'open', { language: 'en' }), 'Opened');
    assert.equal(i18n.find('test.shop.OrderStatus', 'closed', { language: 'en' }), 'Finished');
    i18n.ota.apply('en', { 'test.shop.OrderStatus': { closed: 'Shut' } }, { actor: 'ops' });
    assert.equal(i18n.find('test.shop.OrderStatus', 'closed', { language: 'en' }), 'Shut');
  });

  test('[common-t1185] a file that is not roots of texts is a developer error', () => {
    write('app', 'en', { 'test.shop.OrderStatus': { open: 1 } });
    assert.throws(() => {
      i18n.load();
    }, DeveloperError);
  });

  test('[common-t1186] a changed file is read again while watching', async () => {
    i18n.load();
    onTestFinished(i18n.watch());
    // The file watcher needs a moment before it sees changes, more under a loaded test run.
    await testTool.settle(100);
    write('package', 'en', { 'test.shop.OrderStatus': { open: 'Ready' } });
    await vi.waitFor(
      () => {
        assert.equal(i18n.find('test.shop.OrderStatus', 'open', { language: 'en' }), 'Ready');
      },
      { timeout: 3000, interval: 50 },
    );
  });

  test('[common-t1187] a broken file stops the start, not the first lookup', async () => {
    write('app', 'en', { 'test.shop.OrderStatus': { open: 1 } });
    const extension = lifecycleExtensions.list().find((e) => e.name === 'leyyo.common-i18n.I18n');
    assert.ok(extension?.bootstrap !== undefined);
    await assert.rejects(extension.bootstrap(), DeveloperError);
  });
});

describe('errors', () => {
  test('[common-t1188] errors are written with the text of their class under <package>.error', () => {
    @ErrorDef({ fqn: 'test.shop.OrderMissingError', message: 'order missing' })
    class OrderMissingError extends NotFoundError {}
    assert.equal(errorI18n.source, i18n.errorSource);
    const error = new OrderMissingError({ id: 9 });
    assert.equal(errorI18n.localize(error, 'en'), 'Order 9 was not found');
    assert.equal(errorI18n.localize(error, 'tr'), 'order missing');
  });

  test('[common-t1189] the class is the key; the text is picked in the language of the call (site card error-language)', async () => {
    write('app', 'tr', {
      'velo.orders.error': { OrderLockedError: '{{orderId}} numaralı sipariş kilitli' },
    });
    const FQN = defineNamespace('velo.orders');

    // leyyo-sample-start: common#3
    @Fqn(FQN)
    @ErrorDef({ message: 'Order {{orderId}} is locked' })
    class OrderLockedError extends ConflictError {}
    // leyyo-sample-end

    const orderId = 'ord_7';
    const lock = (): never => {
      throw new OrderLockedError({ orderId });
    };
    const answers: string[] = [];
    const headers: Record<string, string> = {};
    for (const language of ['tr-TR', 'en']) {
      await runInScope('test', () => {
        callLanguage.set(language);
        const error = testTool.errorOf(lock);
        assert.ok(error instanceof OrderLockedError);
        assert.equal(error.params['$status'], 409);
        answers.push(errorI18n.localize(error));
        if (language === 'tr-TR') {
          propagation.toHeaders(headers);
        }
        return Promise.resolve();
      });
    }
    // The next hop: a service called with those headers answers in Turkish too.
    await runInScope('test', () => {
      propagation.fromHeaders(headers);
      answers.push(errorI18n.localize(testTool.errorOf(lock) as OrderLockedError));
      return Promise.resolve();
    });
    testMatch.same(answers, [
      'ord_7 numaralı sipariş kilitli',
      'Order ord_7 is locked',
      'ord_7 numaralı sipariş kilitli',
    ]);
  });
  test('[common-t2307] an error with a text in no file is warned about once per language the application serves, never in English', () => {
    @ErrorDef({ fqn: 'test.shop.OrderSlowError', message: 'order slow' })
    class OrderSlowError extends NotFoundError {}
    const lines = logger.$testCapture();
    onTestFinished(() => {
      logger.$testReset();
    });
    const warned = (): unknown[][] =>
      lines
        .filter((l) => l.message === 'a text is missing in the language of the call')
        .map((l) => [l.fields?.['root'], l.fields?.['key'], l.fields?.['language']]);
    // No texts of the application: nothing to forget.
    assert.equal(errorI18n.localize(new OrderSlowError(), 'tr'), 'order slow');
    testMatch.same(warned(), []);
    i18n.$testReset();
    write('app', 'tr', { 'test.shop.OrderStatus': { closed: 'Kapalı' } });
    for (const language of ['tr', 'tr-TR', 'en']) {
      assert.equal(errorI18n.localize(new OrderSlowError(), language), 'order slow');
    }
    testMatch.same(warned(), [['test.shop.error', 'OrderSlowError', 'tr']]);
    // The plain text of the class serves a variant without one, so nothing is missing.
    write('app', 'tr', { 'test.shop.error': { OrderSlowError: 'sipariş yavaş' } });
    i18n.$testReset();
    const variant = new OrderSlowError({ $variant: 'day' });
    assert.equal(errorI18n.localize(variant, 'tr'), 'sipariş yavaş');
    errorI18n.localize(new DeveloperError('test.shop.wrong-setup', 'wrong'), 'tr');
    assert.equal(warned().length, 1);
  });

  test('[common-t2133] an error told in another language than the call is warned about once per text and language; one with no text in any file is not', () => {
    @ErrorDef({ fqn: 'test.shop.OrderGoneError', message: 'order gone' })
    class OrderGoneError extends NotFoundError {}
    @ErrorDef({ fqn: 'test.shop.OrderLateError', message: 'order late' })
    class OrderLateError extends NotFoundError {}
    const lines = logger.$testCapture();
    onTestFinished(() => {
      logger.$testReset();
    });
    const warned = (): unknown[][] =>
      lines
        .filter((l) => l.message === 'a text is missing in the language of the call')
        .map((l) => [l.fields?.['key'], l.fields?.['language'], l.fields?.['shownIn']]);
    const missing = new OrderGoneError({ id: 9 });
    assert.equal(errorI18n.localize(missing, 'tr'), 'order gone');
    assert.equal(errorI18n.localize(missing, 'tr'), 'order gone');
    assert.equal(errorI18n.localize(missing, 'en'), 'Order 9 is gone');
    assert.equal(errorI18n.localize(new OrderLateError(), 'tr'), 'order late');
    testMatch.same(warned(), [['OrderGoneError', 'tr', undefined]]);
    i18n.useFallback((language) => [language, 'en']);
    assert.equal(errorI18n.localize(missing, 'de-DE'), 'Order 9 is gone');
    assert.equal(errorI18n.localize(missing, 'de'), 'Order 9 is gone');
    testMatch.same(warned(), [
      ['OrderGoneError', 'tr', undefined],
      ['OrderGoneError', 'de', 'en'],
    ]);
  });
});

describe('groups', () => {
  test('[common-t1190] objects below a root group keys, and entries lists a root over the base language', () => {
    write('package', 'en', {
      'test.shop.Order': {
        meta: { title: 'Order', 'title#plural': 'Orders' },
        property: { total: 'Total', number: 'Number' },
      },
    });
    write('app', 'en-GB', { 'test.shop.Order': { property: { total: 'Sum' } } });
    assert.equal(i18n.find('test.shop.Order', 'meta.title#plural', { language: 'en' }), 'Orders');
    testMatch.same(i18n.entries('test.shop.Order', { language: 'en-GB' }), {
      'meta.title': 'Order',
      'meta.title#plural': 'Orders',
      'property.total': 'Sum',
      'property.number': 'Number',
    });
    testMatch.same(i18n.entries('test.shop.Nothing', { language: 'en' }), {});
  });
});

describe('watched sources', () => {
  test('[common-t1191] a source that tells of a change is loaded again; reset stops watching', async () => {
    @ErrorDef({ fqn: 'test.live.LockedError', message: 'locked' })
    class LockedError extends NotFoundError {}
    let text = 'Locked';
    let changed: (() => void) | undefined;
    let isStopped = false;
    i18n.useRemote({
      name: 'server',
      load: () => Promise.resolve({ en: { 'test.live.error': { LockedError: text } } }),
      watch: (c) => {
        changed = c;
        return () => {
          isStopped = true;
        };
      },
    });
    await i18n.loadRemote();
    assert.equal(errorI18n.localize(new LockedError(), 'en'), 'Locked');
    text = 'Locked by another user';
    changed?.();
    await vi.waitFor(() => {
      assert.equal(errorI18n.localize(new LockedError(), 'en'), 'Locked by another user');
    });
    i18n.$testReset();
    assert.equal(isStopped, true);
  });
});

describe('fallback chain', () => {
  test('[common-t1192] a chain set at startup decides where a text is looked for', async () => {
    write('app', 'pt-BR-x-legal', { 'test.shop.OrderStatus': { open: 'Em aberto (jurídico)' } });
    write('app', 'pt', { 'test.shop.OrderStatus': { open: 'Aberto', closed: 'Fechado' } });
    i18n.useFallback((language) =>
      language === 'pt-BR-x-legal' ? [language, 'pt-BR', 'pt', 'en'] : [language, 'en'],
    );
    assert.equal(
      i18n.find('test.shop.OrderStatus', 'open', { language: 'pt-BR-x-legal' }),
      'Em aberto (jurídico)',
    );
    assert.equal(
      i18n.find('test.shop.OrderStatus', 'closed', { language: 'pt-BR-x-legal' }),
      'Fechado',
    );
    assert.equal(
      i18n.find('test.shop.OrderStatus', 'open#hint', { language: 'pt-BR-x-legal' }),
      'Not paid yet',
    );
    testMatch.same(i18n.entries('test.shop.OrderStatus', { language: 'pt-BR-x-legal' }), {
      open: 'Em aberto (jurídico)',
      closed: 'Fechado',
      'open#hint': 'Not paid yet',
    });
    // The locale of the call is the default language of a lookup; a locale package's policy
    // lets the call carry it.
    languagePolicy.use({
      accept: (tag) => tag,
      negotiate: (header) => header,
      languageOf: (tag) => new Intl.Locale(tag).language,
    });
    await runInScope('test', () => {
      callLanguage.set('pt-BR-x-legal');
      assert.equal(i18n.find('test.shop.OrderStatus', 'open'), 'Em aberto (jurídico)');
      return Promise.resolve();
    });
    i18n.useFallback(undefined);
    assert.equal(
      i18n.find('test.shop.OrderStatus', 'closed', { language: 'pt-BR-x-legal' }),
      'Fechado',
    );
    assert.equal(
      i18n.find('test.shop.OrderStatus', 'open#hint', { language: 'pt-BR-x-legal' }),
      undefined,
    );
  });
});

describe('test resets', () => {
  test('[common-t1193] the reset of every state keeps the texts of the files as the error source', async () => {
    await testResets.$testRun();
    assert.equal(errorI18n.source, i18n.errorSource);
  });
});

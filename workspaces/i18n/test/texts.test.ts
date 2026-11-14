import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  callLanguage,
  DeveloperError,
  errorTexts,
  ErrorDef,
  languagePolicy,
  NotFoundError,
  packageAssets,
  packageGuard,
  runInScope,
  testResets,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { texts } from '@leyyo/common-i18n';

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
    'test.shop.error': { OrderMissingError: 'Order {{id}} was not found' },
  });
  write('package', 'tr', { 'test.shop.OrderStatus': { open: 'Açık' } });
});

afterEach(() => {
  languagePolicy.$testReset();
  texts.$testReset();
  packageAssets.$testReset();
  packageGuard.$testReset('@test/shop');
  rmSync(root, { recursive: true, force: true });
});

describe('[1.1] finding', () => {
  it('[1.1.1] finds a text by root and key in a language, then in its base language', () => {
    expect(texts.languages).toEqual(['en', 'tr']);
    expect(texts.find('test.shop.OrderStatus', 'open', { language: 'en' })).toBe('Open');
    expect(texts.find('test.shop.OrderStatus', 'open', { language: 'tr-TR' })).toBe('Açık');
    expect(texts.find('test.shop.OrderStatus', 'closed', { language: 'tr' })).toBeUndefined();
    expect(texts.find('test.shop.OrderStatus', 'open', { language: 'de' })).toBeUndefined();
  });

  it('[1.1.2] a variation is its own key and never falls back to the plain text', () => {
    expect(texts.find('test.shop.OrderStatus', 'open#hint', { language: 'en' })).toBe(
      'Not paid yet',
    );
    expect(texts.find('test.shop.OrderStatus', 'closed#hint', { language: 'en' })).toBeUndefined();
  });

  it('[1.1.3] fills params and takes the language of the call', async () => {
    await runInScope('test', () => {
      callLanguage.set('en-GB');
      expect(texts.find('test.shop.error', 'OrderMissingError', { params: { id: 7 } })).toBe(
        'Order 7 was not found',
      );
      return Promise.resolve();
    });
  });
});

describe('[1.2] layers', () => {
  it('[1.2.1] the application, a text server and OTA win in that order', async () => {
    write('app', 'en', { 'test.shop.OrderStatus': { open: 'Opened', closed: 'Done' } });
    texts.useRemote({
      name: 'server',
      load: () => Promise.resolve({ en: { 'test.shop.OrderStatus': { closed: 'Finished' } } }),
    });
    await texts.loadRemote();
    expect(texts.find('test.shop.OrderStatus', 'open', { language: 'en' })).toBe('Opened');
    expect(texts.find('test.shop.OrderStatus', 'closed', { language: 'en' })).toBe('Finished');
    texts.ota.apply('en', { 'test.shop.OrderStatus': { closed: 'Shut' } }, { actor: 'ops' });
    expect(texts.find('test.shop.OrderStatus', 'closed', { language: 'en' })).toBe('Shut');
  });

  it('[1.2.2] a file that is not roots of texts is a developer error', () => {
    write('app', 'en', { 'test.shop.OrderStatus': { open: 1 } });
    expect(() => {
      texts.load();
    }).toThrow(DeveloperError);
  });

  it('[1.2.3] a changed file is read again while watching', async () => {
    texts.load();
    onTestFinished(texts.watch());
    // The file watcher needs a moment before it sees changes, more under a loaded test run.
    await testTool.settle(100);
    write('package', 'en', { 'test.shop.OrderStatus': { open: 'Ready' } });
    await vi.waitFor(
      () => {
        expect(texts.find('test.shop.OrderStatus', 'open', { language: 'en' })).toBe('Ready');
      },
      { timeout: 3000, interval: 50 },
    );
  });
});

describe('[1.3] errors', () => {
  it('[1.3.1] errors are written with the text of their class under <package>.error', () => {
    @ErrorDef({ fqn: 'test.shop.OrderMissingError', message: 'order missing' })
    class OrderMissingError extends NotFoundError {}
    expect(errorTexts.source).toBe(texts.errorSource);
    const error = new OrderMissingError({ id: 9 });
    expect(errorTexts.localize(error, 'en')).toBe('Order 9 was not found');
    expect(errorTexts.localize(error, 'tr')).toBe('order missing');
  });
});

describe('[1.4] groups', () => {
  it('[1.4.1] objects below a root group keys, and entries lists a root over the base language', () => {
    write('package', 'en', {
      'test.shop.Order': {
        meta: { title: 'Order', 'title#plural': 'Orders' },
        property: { total: 'Total', number: 'Number' },
      },
    });
    write('app', 'en-GB', { 'test.shop.Order': { property: { total: 'Sum' } } });
    expect(texts.find('test.shop.Order', 'meta.title#plural', { language: 'en' })).toBe('Orders');
    expect(texts.entries('test.shop.Order', { language: 'en-GB' })).toEqual({
      'meta.title': 'Order',
      'meta.title#plural': 'Orders',
      'property.total': 'Sum',
      'property.number': 'Number',
    });
    expect(texts.entries('test.shop.Nothing', { language: 'en' })).toEqual({});
  });
});

describe('[1.5] watched sources', () => {
  it('[1.5.1] a source that tells of a change is loaded again; reset stops watching', async () => {
    @ErrorDef({ fqn: 'test.live.LockedError', message: 'locked' })
    class LockedError extends NotFoundError {}
    let text = 'Locked';
    let changed: (() => void) | undefined;
    let isStopped = false;
    texts.useRemote({
      name: 'server',
      load: () => Promise.resolve({ en: { 'test.live.error': { LockedError: text } } }),
      watch: (c) => {
        changed = c;
        return () => {
          isStopped = true;
        };
      },
    });
    await texts.loadRemote();
    expect(errorTexts.localize(new LockedError(), 'en')).toBe('Locked');
    text = 'Locked by another user';
    changed?.();
    await vi.waitFor(() => {
      expect(errorTexts.localize(new LockedError(), 'en')).toBe('Locked by another user');
    });
    texts.$testReset();
    expect(isStopped).toBe(true);
  });
});

describe('[1.6] fallback chain', () => {
  it('[1.6.1] a chain set at startup decides where a text is looked for', async () => {
    write('app', 'pt-BR-x-legal', { 'test.shop.OrderStatus': { open: 'Em aberto (jurídico)' } });
    write('app', 'pt', { 'test.shop.OrderStatus': { open: 'Aberto', closed: 'Fechado' } });
    texts.useFallback((language) =>
      language === 'pt-BR-x-legal' ? [language, 'pt-BR', 'pt', 'en'] : [language, 'en'],
    );
    expect(texts.find('test.shop.OrderStatus', 'open', { language: 'pt-BR-x-legal' })).toBe(
      'Em aberto (jurídico)',
    );
    expect(texts.find('test.shop.OrderStatus', 'closed', { language: 'pt-BR-x-legal' })).toBe(
      'Fechado',
    );
    expect(texts.find('test.shop.OrderStatus', 'open#hint', { language: 'pt-BR-x-legal' })).toBe(
      'Not paid yet',
    );
    expect(texts.entries('test.shop.OrderStatus', { language: 'pt-BR-x-legal' })).toEqual({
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
      expect(texts.find('test.shop.OrderStatus', 'open')).toBe('Em aberto (jurídico)');
      return Promise.resolve();
    });
    texts.useFallback(undefined);
    expect(texts.find('test.shop.OrderStatus', 'closed', { language: 'pt-BR-x-legal' })).toBe(
      'Fechado',
    );
    expect(
      texts.find('test.shop.OrderStatus', 'open#hint', { language: 'pt-BR-x-legal' }),
    ).toBeUndefined();
  });
});

describe('[1.7] test resets', () => {
  it('[1.7.1] the reset of every state keeps the texts of the files as the error source', async () => {
    await testResets.$testRun();
    expect(errorTexts.source).toBe(texts.errorSource);
  });
});

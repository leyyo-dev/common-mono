import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Config, config, ConfigLoadError, Field, testResets } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** Two required keys, asked for only when read. */
@Config('envfile.test.Shop', { prefix: 'EFT_SHOP', onDemand: true })
class ShopConfig {
  @Field('leyyo.core.PlainText')
  supplierUrl!: string;
  @Field('leyyo.core.PlainText')
  mailFrom!: string;
  @Field('leyyo.core.Integer')
  pageSize = 20;
  @Field("'EUR' | 'TRY'")
  currency: 'EUR' | 'TRY' = 'EUR';
}

/** Keys typed by a format type of their own, one line each. */
@Config('envfile.test.Server', { prefix: 'EFT_SERVER', onDemand: true })
class ServerConfig {
  @Field('leyyo.core.Port')
  port = 7261;
  @Field('leyyo.core.Url')
  supplierUrl!: string;
}

const folders: string[] = [];
const folder = (): string => {
  const made = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-env-file-'));
  folders.push(made);
  return made;
};

const errorOf = (): ConfigLoadError => {
  try {
    config.get(ShopConfig);
  } catch (e) {
    if (e instanceof ConfigLoadError) {
      return e;
    }
    throw e;
  }
  assert.fail('the config loaded');
};

describe('a .env file the process did not read', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await testResets.$testRun();
    for (const made of folders.splice(0)) {
      fs.rmSync(made, { recursive: true, force: true });
    }
  });

  test('[common-t2251] the fix names the keys of .env that the process never read, and names no .env that was not there (nvl-1034)', async () => {
    const withFile = folder();
    fs.writeFileSync(
      path.join(withFile, '.env'),
      'EFT_SHOP_SUPPLIER_URL=https://supplier.test\nOTHER=1\n',
    );
    vi.spyOn(process, 'cwd').mockReturnValue(withFile);
    config.load({ sources: [testTool.source({}, 'env')] });
    const unread = errorOf();
    assert.deepEqual(unread.params['unreadEnvFileKeys'], ['EFT_SHOP_SUPPLIER_URL']);
    const fix = String(unread.params['fix']);
    assert.match(fix, /has EFT_SHOP_SUPPLIER_URL, but this process did not read the file/);
    assert.match(fix, /--env-file-if-exists=\.env/);
    // One line before the keys, one line per key: the shape every reader of the fix splits.
    const [first, ...keys] = fix.split('\n');
    assert.match(first ?? '', /did not read the file.*Correct these keys/);
    assert.equal(keys.length, 2);
    assert.match(fix, /EFT_SHOP_MAIL_FROM:/);

    await testResets.$testRun();
    vi.spyOn(process, 'cwd').mockReturnValue(folder());
    config.load({ sources: [testTool.source({}, 'env')] });
    const none = errorOf();
    assert.equal(none.params['unreadEnvFileKeys'], undefined);
    assert.doesNotMatch(String(none.params['fix']), /did not read/);
  });

  test('[common-t2252] a required key that was never set reads "required, not set"; a value set and wrong says what it must be (nvl-1034)', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(folder());
    config.load({ sources: [testTool.source({}, 'env')] });
    const unset = errorOf().items.map((i) => i.message);
    assert.ok(
      unset.includes('EFT_SHOP_SUPPLIER_URL: required, not set (a value of leyyo.core.PlainText)'),
      unset.join('; '),
    );
    await testResets.$testRun();
    vi.spyOn(process, 'cwd').mockReturnValue(folder());
    config.load({ sources: [testTool.source({ EFT_SHOP_PAGE_SIZE: 'abc' }, 'env')] });
    const wrong = errorOf().items.map((i) => i.message);
    const pageSize = wrong.find((m) => m.startsWith('EFT_SHOP_PAGE_SIZE:')) ?? '';
    assert.equal(pageSize, 'EFT_SHOP_PAGE_SIZE: must be a value of leyyo.core.Integer');
  });

  test('[common-t2284] a key typed by a format type names the format, not its primitive: leyyo.core.Port, not number (nvl-1034)', () => {
    vi.spyOn(process, 'cwd').mockReturnValue(folder());
    config.load({ sources: [testTool.source({ EFT_SERVER_PORT: 'abc' }, 'env')] });
    let messages: string[] = [];
    try {
      config.get(ServerConfig);
    } catch (e) {
      assert.ok(e instanceof ConfigLoadError);
      messages = e.items.map((i) => i.message);
    }
    testMatch.same(messages.sort(), [
      'EFT_SERVER_PORT: must be a value of leyyo.core.Port',
      'EFT_SERVER_SUPPLIER_URL: required, not set (a value of leyyo.core.Url)',
    ]);
  });

  test('[common-t2254] a value set outside a union of literals reads "must be one of", without the value (nvl-1034)', () => {
    vi.spyOn(process, 'cwd').mockReturnValue(folder());
    config.load({
      sources: [
        testTool.source(
          { EFT_SHOP_SUPPLIER_URL: 'u', EFT_SHOP_MAIL_FROM: 'm', EFT_SHOP_CURRENCY: 'USD-secret' },
          'env',
        ),
      ],
    });
    const messages = errorOf().items.map((i) => i.message);
    testMatch.same(messages, ["EFT_SHOP_CURRENCY: must be one of 'EUR' | 'TRY'"]);
  });
});

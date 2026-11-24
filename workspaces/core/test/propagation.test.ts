import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch, testTool } from '@leyyo/core/testing';
import {
  asl,
  aslInboundFilter,
  callLanguage,
  config,
  DeveloperError,
  defineAslRules,
  propagation,
  token,
} from '@leyyo/core';

interface TradeCtx {
  locale: string;
  tenantId: string;
  attempts: number;
  secret: string;
}

const trade = defineAslRules<TradeCtx>('test.propagation.Ctx', {
  locale: { type: 'leyyo.core.PlainText', propagate: true },
  tenantId: { type: 'leyyo.core.PlainText', propagate: true, setOnce: true },
  attempts: { type: 'leyyo.core.Integer', propagate: true },
  secret: 'leyyo.core.PlainText',
});

describe('propagation', () => {
  test('[common-t919] writes the propagated fields as baggage, after the entries already there', async () => {
    const headers: Record<string, string> = { Baggage: 'other=1' };
    await asl.$test({}, () => {
      trade.setAll({ locale: 'tr, en', tenantId: 't-1', secret: 'no' });
      propagation.toHeaders(headers);
      return Promise.resolve();
    });
    assert.equal(propagation.header, 'baggage');
    testMatch.same(headers, {
      baggage:
        'other=1,test.propagation.Ctx.locale=%22tr%2C%20en%22,test.propagation.Ctx.tenantId=%22t-1%22',
    });
  });

  test('[common-t920] reads them back through their rules; unknown and broken entries are skipped', async () => {
    const seen: Record<string, unknown> = {};
    await asl.$test({}, () => {
      propagation.fromHeaders({
        baggage: [
          'test.propagation.Ctx.locale=%22tr%22;prop=1, unknown=%221%22',
          'test.propagation.Ctx.attempts=%22many%22,test.propagation.Ctx.secret=%22x%22',
          'test.propagation.Ctx.tenantId=%7Bbroken',
        ],
      });
      Object.assign(seen, {
        locale: trade.locale,
        attempts: trade.attempts,
        secret: trade.secret,
        tenantId: trade.tenantId,
      });
      return Promise.resolve();
    });
    testMatch.same(seen, {
      locale: 'tr',
      attempts: undefined,
      secret: undefined,
      tenantId: undefined,
    });
  });

  test('[common-t921] nothing is written without values; reading needs a context', () => {
    const headers: Record<string, string> = {};
    propagation.toHeaders(headers);
    testMatch.same(headers, {});
    assert.throws(() => {
      propagation.fromHeaders({ baggage: 'test.propagation.Ctx.locale=%22tr%22' });
    }, DeveloperError);
  });

  test('[common-t922] an inbound value is a suggestion: the first local set of a setOnce field replaces it', () => {
    const headers: Record<string, string> = {};
    let late: string | undefined;
    asl.$test({}, () => {
      propagation.fromHeaders({ baggage: 'test.propagation.Ctx.tenantId=%22t-client%22' });
      assert.equal(trade.tenantId, 't-client');
      assert.equal(asl.has(trade.tokens.tenantId), true);
      const carried: Record<string, string> = {};
      propagation.toHeaders(carried);
      assert.equal(carried['baggage'], 'test.propagation.Ctx.tenantId=%22t-client%22');
      trade.set('tenantId', 't-auth');
      assert.equal(trade.tenantId, 't-auth');
      assert.throws(() => {
        trade.set('tenantId', 't-other');
      }, DeveloperError);
      propagation.fromHeaders({ baggage: 'test.propagation.Ctx.tenantId=%22t-late%22' });
      late = trade.tenantId;
      propagation.toHeaders(headers);
    });
    assert.equal(late, 't-auth');
    testMatch.same(headers, { baggage: 'test.propagation.Ctx.tenantId=%22t-auth%22' });
  });

  test('[common-t923] the language and locale from baggage go through the language policy', () => {
    const seen: (string | undefined)[] = [];
    asl.$test({}, () => {
      propagation.fromHeaders({
        baggage: 'leyyo.core.Call.language=%22xx_bad%22,leyyo.core.Call.locale=%22xx_bad%22',
      });
      seen.push(callLanguage.given, callLanguage.locale);
    });
    asl.$test({}, () => {
      propagation.fromHeaders({
        baggage: 'leyyo.core.Call.language=%22tr-TR%22,leyyo.core.Call.locale=%22tr-tr%22',
      });
      seen.push(callLanguage.given, callLanguage.locale);
      callLanguage.set('de');
      seen.push(callLanguage.given, callLanguage.locale);
    });
    testMatch.same(seen, [undefined, 'en', 'tr', 'tr', 'de', 'de']);
  });

  test('[common-t924] an inbound filter of a field keeps, changes or drops the values from baggage', () => {
    const shop = defineAslRules<{ region: string }>('test.propagation.Shop', {
      region: { type: 'leyyo.core.PlainText', propagate: true },
    });
    aslInboundFilter(shop.tokens.region, (value) =>
      value === 'eu' || value === 'us' ? value.toUpperCase() : undefined,
    );
    const seen: (string | undefined)[] = [];
    for (const region of ['eu', 'mars']) {
      asl.$test({}, () => {
        propagation.fromHeaders({ baggage: `test.propagation.Shop.region=%22${region}%22` });
        seen.push(shop.region);
      });
    }
    testMatch.same(seen, ['EU', undefined]);
  });

  test('[common-t925] setOnce refuses a second set, propagate rides baggage, pii never leaves (site card context-field-rules)', () => {
    interface CallerFields {
      branchId: string;
      userName: string;
    }
    const headers: Record<string, string> = {};
    let read: string | undefined;
    asl.$test({}, () => {
      // leyyo-sample-start: common#5
      const caller = defineAslRules<CallerFields>('velo.orders.Caller', {
        branchId: { type: 'leyyo.core.PlainText', setOnce: true, propagate: true },
        userName: { type: 'leyyo.core.PlainText', pii: true },
      });

      caller.set('branchId', 'velo-istanbul'); // in the authentication
      const branchId = caller.branchId; // anywhere in the call
      // leyyo-sample-end

      assert.equal(branchId, 'velo-istanbul');
      caller.set('userName', 'Jane Doe');
      assert.throws(() => {
        caller.set('branchId', 'velo-ankara');
      }, DeveloperError);
      propagation.toHeaders(headers);
      // A trusted caller's baggage is read on the other side; the pii field is not in it.
      asl.run('http', () => {
        propagation.fromHeaders(headers);
        read = caller.branchId;
        assert.equal(caller.userName, undefined);
      });
    });
    testMatch.same(headers, { baggage: 'velo.orders.Caller.branchId=%22velo-istanbul%22' });
    assert.equal(read, 'velo-istanbul');
  });
});

describe('trust of inbound baggage', () => {
  afterEach(() => {
    config.$testReset();
  });

  /** The locale an inbound call of `kind` ends up with, read by `fromInbound`. */
  const localeOf = (kind: string, trusted?: boolean): string | undefined =>
    asl.run(kind, () => {
      propagation.fromInbound(
        { baggage: 'test.propagation.Ctx.locale=%22tr%22' },
        trusted === undefined ? {} : { trusted },
      );
      return trade.locale;
    });

  test('[common-t926] nothing is trusted by default; the transport may say otherwise', () => {
    config.load({ sources: [testTool.source({}, 'env')] });
    assert.equal(localeOf('event'), undefined);
    assert.equal(localeOf('event', true), 'tr');
    assert.equal(propagation.isTrusted(), false);
  });

  test('[common-t927] PROPAGATION_TRUSTED_KINDS trusts the calls of its kinds; a transport that says no wins', () => {
    config.load({ sources: [testTool.source({ PROPAGATION_TRUSTED_KINDS: 'event;grpc' }, 'env')] });
    assert.equal(localeOf('event'), 'tr');
    assert.equal(localeOf('grpc'), 'tr');
    assert.equal(localeOf('http'), undefined);
    assert.equal(localeOf('event', false), undefined);
    assert.equal(localeOf('http', true), 'tr');
  });

  test('[common-t928] fromInbound needs the context of the call', () => {
    assert.throws(
      () => {
        propagation.fromInbound({});
      },
      (e: unknown) => e instanceof DeveloperError && e.code === 'leyyo.core.asl.no-context',
    );
  });

  test('[common-t1320] a context read outside a context has a fix: its own, or the default', () => {
    const own = testTool.errorOf(() => {
      propagation.fromHeaders({});
    });
    assert.ok(own instanceof DeveloperError);
    assert.match(String(own.params['fix']), /propagation\.fromHeaders\(headers\)/);
    const general = testTool.errorOf(() => asl.get(token<string>('propagation-test.Place')));
    assert.ok(general instanceof DeveloperError);
    assert.equal(general.code, 'leyyo.core.asl.no-context');
    assert.match(String(general.params['fix']), /inside a unit of work: asl\.run\('app'/);
  });
});

describe('one rule on the field (site card propagate)', () => {
  test('[common-t929] a propagated field reaches the service a call calls; personal data stays', () => {
    // leyyo-sample-start: common#13
    const shop = defineAslRules<{ tenant: string; userId: string }>('velo.shop.Context', {
      tenant: { type: 'leyyo.core.PlainText', propagate: true },
      userId: { type: 'leyyo.core.PlainText', pii: true },
    });

    // In the pricing service, called by the rentals service:
    const prices = (): string => `prices of ${shop.tenant ?? 'nobody'}`;
    // leyyo-sample-end
    const headers: Record<string, string> = {};
    asl.run('http', () => {
      shop.setAll({ tenant: 'izmir', userId: 'u-emma-clark' });
      propagation.toHeaders(headers);
    });
    testMatch.same(headers, { baggage: 'velo.shop.Context.tenant=%22izmir%22' });
    const answer = asl.run('http', () => {
      propagation.fromInbound(headers, { trusted: true });
      return prices();
    });
    assert.equal(answer, 'prices of izmir');
  });
});

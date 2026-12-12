import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch, testTool } from '@leyyo/core/testing';
import {
  asl,
  aslInboundFilter,
  callLanguage,
  config,
  DeveloperError,
  developerWarnings,
  registry,
  messaging,
  defineAslRules,
  baggageBudget,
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
  locale: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 64 },
  tenantId: { type: 'leyyo.core.PlainText', propagate: true, setOnce: true, maxLength: 64 },
  attempts: { type: 'leyyo.core.Integer', propagate: true },
  secret: 'leyyo.core.PlainText',
});

describe('propagation', () => {
  test('[common-t1853] runs the outbound callbacks first, so a field they set goes with the call', async () => {
    let isOutbound = false;
    propagation.onOutbound(() => {
      if (isOutbound && asl.isActive) {
        trade.set('locale', 'made on demand');
      }
    });
    const headers: Record<string, string> = {};
    await asl.$test({}, () => {
      isOutbound = true;
      propagation.toHeaders(headers);
      isOutbound = false;
      return Promise.resolve();
    });
    assert.ok(headers['baggage']?.includes('test.propagation.Ctx.locale=%22made%20on%20demand%22'));
  });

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
      region: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 8 },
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
        branchId: { type: 'leyyo.core.PlainText', setOnce: true, propagate: true, maxLength: 36 },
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

  test('[common-t1891] a job of a queue or of delayed jobs has its own kind, trusted apart from a broker event', () => {
    config.load({ sources: [testTool.source({ PROPAGATION_TRUSTED_KINDS: 'queue' }, 'env')] });
    assert.equal(localeOf('queue'), 'tr');
    assert.equal(localeOf('delayed'), undefined);
    assert.equal(localeOf('event'), undefined);
    for (const kind of ['queue', 'delayed']) {
      asl.run(kind, () => {
        messaging.setAll({ system: kind, destination: 'emails', attempt: 2 });
        assert.equal(messaging.destination, 'emails');
      });
    }
  });

  test('[common-t1901] a trusted kind no call has, and a job held while only event is trusted, are warned', () => {
    const warned = vi.spyOn(developerWarnings, 'warn');
    const keys = (): string[] => warned.mock.calls.map(([key]) => key);
    config.load({
      sources: [testTool.source({ PROPAGATION_TRUSTED_KINDS: 'event;queue-job;grpc' }, 'env')],
    });
    propagation.checkKinds((kind) => registry.isContext(kind));
    testMatch.same(keys(), ['leyyo.core.propagation.unknown.kind']);
    assert.equal(warned.mock.calls[0]?.[2]?.['kind'], 'queue-job');
    // A job whose baggage is held while event is trusted; not for an event, nor a trusting transport.
    warned.mockClear();
    assert.equal(localeOf('queue'), undefined);
    assert.equal(localeOf('event'), 'tr');
    assert.equal(localeOf('delayed', false), undefined);
    testMatch.same(keys(), ['leyyo.core.propagation.job.untrusted']);
    const [[, , held]] = warned.mock.calls;
    assert.match(String(held['fix']), /event;queue-job;grpc;queue/);
    // Trusted, no warning.
    warned.mockClear();
    config.$testReset();
    config.load({
      sources: [testTool.source({ PROPAGATION_TRUSTED_KINDS: 'event;queue' }, 'env')],
    });
    assert.equal(localeOf('queue'), 'tr');
    propagation.checkKinds((kind) => registry.isContext(kind));
    testMatch.same(keys(), []);
    warned.mockRestore();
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
      tenant: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 36 },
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

describe('trust of a service by its token (common-1777)', () => {
  afterEach(() => {
    config.$testReset();
  });

  test('[common-t1829] an untrusted call holds its baggage until trustCaller; then it is from the platform', () => {
    config.load({ sources: [testTool.source({}, 'env')] });
    const seen = asl.run('http', () => {
      propagation.fromInbound({ baggage: 'test.propagation.Ctx.locale=%22tr%22' });
      const before = [trade.locale, propagation.isFromPlatform] as const;
      propagation.trustCaller();
      return [...before, trade.locale, propagation.isFromPlatform];
    });
    testMatch.same(seen, [undefined, false, 'tr', true]);
  });

  test('[common-t1830] a call never trusted drops its baggage; trustCaller reads it once and is a no-op outside a call', () => {
    config.load({ sources: [testTool.source({}, 'env')] });
    const outgoing: Record<string, string> = {};
    const seen = asl.run('http', () => {
      propagation.fromInbound({ baggage: 'test.propagation.Ctx.locale=%22tr%22' });
      propagation.toHeaders(outgoing);
      return trade.locale;
    });
    assert.equal(seen, undefined);
    testMatch.same(outgoing, {});
    propagation.trustCaller();
    const twice = asl.run('http', () => {
      propagation.fromInbound({ baggage: 'test.propagation.Ctx.locale=%22tr%22' });
      propagation.trustCaller();
      trade.set('locale', 'de');
      propagation.trustCaller();
      return trade.locale;
    });
    assert.equal(twice, 'de');
  });
});

describe('bounded propagated fields (common-1790)', () => {
  afterEach(() => {
    config.$testReset();
  });

  test('[common-t1831] a value past maxLength or maxItems is refused when set and skipped from baggage', () => {
    const lab = defineAslRules<{ code: string; tags: string[] }>('test.propagation.Lab', {
      code: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 4 },
      tags: { type: 'List<leyyo.core.PlainText>', propagate: true, maxLength: 3, maxItems: 2 },
    });
    asl.$test({}, () => {
      for (const set of [
        () => {
          lab.set('code', 'abcde');
        },
        () => {
          lab.set('tags', ['a', 'b', 'c']);
        },
        () => {
          lab.set('tags', ['abcd']);
        },
      ]) {
        assert.equal(testTool.codeOf(set), 'leyyo.core.asl.over-limit');
      }
      lab.setAll({ code: 'abcd', tags: ['abc', 'de'] });
      propagation.fromHeaders({ baggage: 'test.propagation.Lab.code=%22toolong%22' });
      assert.equal(lab.code, 'abcd');
    });
    asl.$test({}, () => {
      propagation.fromHeaders({ baggage: 'test.propagation.Lab.code=%22toolong%22' });
      assert.equal(lab.code, undefined);
    });
    assert.equal(
      testTool.codeOf(() =>
        defineAslRules<{ x: string }>('test.propagation.BadLimit', {
          x: { type: 'leyyo.core.PlainText', maxLength: -1 },
        }),
      ),
      'leyyo.core.asl.invalid-limit',
    );
  });

  test('[common-t1832] the worst case counts JSON, then percent-encoding: 9 bytes a unit, plus key, = and ,', () => {
    defineAslRules<{ id: string; on: boolean; ids: string[] }>('test.propagation.Sized', {
      id: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 10 },
      on: { type: 'boolean', propagate: true },
      ids: { type: 'leyyo.core.PlainText[]', propagate: true, maxLength: 2, maxItems: 3 },
    });
    const sizes = new Map(baggageBudget.sizes().map((s) => [s.key, s.bytes]));
    const entry = (key: string, value: number): number => key.length + 1 + value + 1;
    assert.equal(
      sizes.get('test.propagation.Sized.id'),
      entry('test.propagation.Sized.id', 6 + 90),
    );
    assert.equal(sizes.get('test.propagation.Sized.on'), entry('test.propagation.Sized.on', 5));
    // [, three texts of 2 units, two commas, ]: 6 + 3 * 24 + 2 * 3.
    assert.equal(sizes.get('test.propagation.Sized.ids'), entry('test.propagation.Sized.ids', 84));
    // A real worst case never passes the count: a 3-byte character and a quote.
    const worst = encodeURIComponent(JSON.stringify('\u2028'.repeat(9) + '"')).length;
    assert.ok(worst <= 6 + 90);
  });

  test('[common-t1833] the start refuses an unbounded field and a sum past PROPAGATION_MAX_BYTES, naming each field', () => {
    const full = testTool.errorOf(() => {
      baggageBudget.check(10);
    });
    assert.ok(full instanceof DeveloperError);
    assert.equal(full.code, 'leyyo.core.propagation.over-budget');
    assert.match(String(full.params['fields']), /leyyo\.core\.Call\.locale: \d+/);
    baggageBudget.check(8192);
    defineAslRules<{ note: string }>('test.propagation.Loose', {
      note: { type: 'leyyo.core.PlainText', propagate: true },
    });
    const loose = testTool.errorOf(() => {
      baggageBudget.check();
    });
    assert.ok(loose instanceof DeveloperError);
    assert.equal(loose.code, 'leyyo.core.propagation.unbounded');
    assert.match(
      String(loose.params['fields']),
      /test\.propagation\.Loose\.note at \$: a text without maxLength/,
    );
  });
});

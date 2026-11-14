import { describe, expect, it } from 'vitest';
import { asl, callLanguage, DeveloperError, defineAslRules, propagation } from '@leyyo/core';

interface TradeCtx {
  locale: string;
  tenantId: string;
  attempts: number;
  secret: string;
}

const trade = defineAslRules<TradeCtx>('test.propagation.Ctx', {
  locale: { type: 'text', propagate: true },
  tenantId: { type: 'text', propagate: true, setOnce: true },
  attempts: { type: 'integer', propagate: true },
  secret: 'text',
});

describe('[33.1] propagation', () => {
  it('[33.1.1] writes the propagated fields as baggage, after the entries already there', async () => {
    const headers: Record<string, string> = { Baggage: 'other=1' };
    await asl.$test({}, () => {
      trade.setAll({ locale: 'tr, en', tenantId: 't-1', secret: 'no' });
      propagation.toHeaders(headers);
      return Promise.resolve();
    });
    expect(propagation.header).toBe('baggage');
    expect(headers).toEqual({
      baggage:
        'other=1,test.propagation.Ctx.locale=%22tr%2C%20en%22,test.propagation.Ctx.tenantId=%22t-1%22',
    });
  });

  it('[33.1.2] reads them back through their rules; unknown and broken entries are skipped', async () => {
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
    expect(seen).toEqual({
      locale: 'tr',
      attempts: undefined,
      secret: undefined,
      tenantId: undefined,
    });
  });

  it('[33.1.3] nothing is written without values; reading needs a context', () => {
    const headers: Record<string, string> = {};
    propagation.toHeaders(headers);
    expect(headers).toEqual({});
    expect(() => {
      propagation.fromHeaders({ baggage: 'test.propagation.Ctx.locale=%22tr%22' });
    }).toThrow(DeveloperError);
  });

  it('[33.1.4] an inbound value is a suggestion: the first local set of a setOnce field replaces it', () => {
    const headers: Record<string, string> = {};
    let late: string | undefined;
    asl.$test({}, () => {
      propagation.fromHeaders({ baggage: 'test.propagation.Ctx.tenantId=%22t-client%22' });
      expect(trade.tenantId).toBe('t-client');
      expect(asl.has(trade.tokens.tenantId)).toBe(true);
      const carried: Record<string, string> = {};
      propagation.toHeaders(carried);
      expect(carried['baggage']).toBe('test.propagation.Ctx.tenantId=%22t-client%22');
      trade.set('tenantId', 't-auth');
      expect(trade.tenantId).toBe('t-auth');
      expect(() => {
        trade.set('tenantId', 't-other');
      }).toThrow(DeveloperError);
      propagation.fromHeaders({ baggage: 'test.propagation.Ctx.tenantId=%22t-late%22' });
      late = trade.tenantId;
      propagation.toHeaders(headers);
    });
    expect(late).toBe('t-auth');
    expect(headers).toEqual({ baggage: 'test.propagation.Ctx.tenantId=%22t-auth%22' });
  });

  it('[33.1.5] the language and locale from baggage go through the language policy', () => {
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
    expect(seen).toEqual([undefined, 'en', 'tr', 'tr', 'de', 'de']);
  });
});

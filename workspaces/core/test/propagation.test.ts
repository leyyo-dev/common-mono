import { describe, expect, it } from 'vitest';
import { asl, DeveloperError, defineAslRules, propagation } from '@leyyo/core';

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
});

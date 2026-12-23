import { beforeAll, describe, test } from 'vitest';
import {
  asl,
  BaseError,
  callDeadline,
  callHandler,
  callLanguage,
  compileHandler,
  Container,
  correlation,
  headerAliases,
  propagation,
  type HandlerContext,
  type HandlerPlan,
} from '@leyyo/core';
import {
  BENCH_CALL_REQUEST,
  BENCH_REQUEST,
  BENCH_RESPONSE,
  benchCall,
  defineHosts,
} from './fixtures/shop.ts';

/** The headers of a request as a server keeps them: lower case, none of Leyyo's own. */
const HEADERS: Readonly<Record<string, string>> = {
  host: 'localhost:3000',
  connection: 'keep-alive',
  accept: 'application/json',
  'accept-encoding': 'gzip, deflate, br',
  'accept-language': 'en',
  'user-agent': 'bench',
};
const REQUEST = { method: 'GET', path: '/r1/7', headers: HEADERS };
const RESPONSE = {};
const ROUTE = '/r1/:id';
/** What the call left in its context, read once it ran. */
const after = (): string | undefined => callLanguage.given;

/** A refusal of the handler: a 404 made once, so the bench measures the call, not its stack. */
const NOT_FOUND = new BaseError('No such part', { $status: 404 });

describe('a later call of a compiled handler, the call context written as a server writes it (warm)', () => {
  let one: HandlerPlan;
  /** One call as `@leyyo/server` makes it: the context written in `prepare`, read after. */
  const call = async (plan: HandlerPlan, raw: unknown, refused?: BaseError): Promise<unknown> => {
    let inScope: (<R>(work: () => R) => R) | undefined;
    const out: Record<string, string> = {};
    const result = await plan.invoke(raw, (ctx: HandlerContext) => {
      inScope = asl.capture();
      const given = correlation.fromHeaders(HEADERS);
      if (given !== undefined) {
        asl.setCorrelationId(given);
      }
      correlation.toHeaders(out);
      propagation.fromInbound(HEADERS, { trusted: undefined });
      callDeadline.fromInbound(HEADERS);
      benchCall.setAll({ method: REQUEST.method, route: ROUTE, path: REQUEST.path });
      callHandler.set('source', ROUTE);
      ctx.setLocal(BENCH_REQUEST, REQUEST);
      ctx.setLocal(BENCH_CALL_REQUEST, REQUEST);
      ctx.setLocal(BENCH_RESPONSE, RESPONSE);
      if (refused !== undefined) {
        throw refused;
      }
    });
    inScope?.(after);
    return result;
  };
  /** The same call, reading what it left through `after` of `invoke`: no second entry. */
  const callWithAfter = (plan: HandlerPlan, raw: unknown): Promise<unknown> => {
    const out: Record<string, string> = {};
    return plan.invoke(
      raw,
      (ctx: HandlerContext) => {
        asl.capture();
        const given = correlation.fromHeaders(HEADERS);
        if (given !== undefined) {
          asl.setCorrelationId(given);
        }
        correlation.toHeaders(out);
        propagation.fromInbound(HEADERS, { trusted: undefined });
        callDeadline.fromInbound(HEADERS);
        benchCall.setAll({ method: REQUEST.method, route: ROUTE, path: REQUEST.path });
        callHandler.set('source', ROUTE);
        ctx.setLocal(BENCH_REQUEST, REQUEST);
        ctx.setLocal(BENCH_CALL_REQUEST, REQUEST);
        ctx.setLocal(BENCH_RESPONSE, RESPONSE);
      },
      after,
    );
  };

  beforeAll(async () => {
    const [host] = defineHosts(1);
    if (host === undefined) {
      return;
    }
    one = compileHandler(host, 'one', { container: new Container({ classes: [host] }) });
    // Past the first calls and the first tiers of the JIT.
    for (let index = 0; index < 20_000; index++) {
      await call(one, { id: '7' });
      await call(one, { id: '7' }, NOT_FOUND);
      await callWithAfter(one, { id: '7' });
    }
  });

  test('call', async ({ bench }) => {
    await bench.compare(
      bench('a call (a DTO of one field in, a DTO of six fields out)', () =>
        call(one, { id: '7' }),
      ),
      bench('a call, what it left read through after of invoke', () =>
        callWithAfter(one, { id: '7' }),
      ),
      bench('a refused call (a 404 thrown before the input is read)', () =>
        call(one, { id: '7' }, NOT_FOUND),
      ),
    );
  });

  test('parts of a call', async ({ bench }) => {
    await bench.compare(
      bench('asl.run of an empty call', () => {
        asl.run('http', () => undefined);
      }),
      bench('setAll of three fields and set of one, in a call', () => {
        asl.run('http', () => {
          benchCall.setAll({ method: 'GET', route: ROUTE, path: '/r1/7' });
          callHandler.set('source', ROUTE);
        });
      }),
      bench('capture, then one run in it, in a call', () => {
        asl.run('http', () => {
          asl.capture()(after);
        });
      }),
      bench('headerAliases.find of an absent header among six lower-case names', () => {
        headerAliases.find(HEADERS, 'Correlation-Id');
      }),
    );
  });
});

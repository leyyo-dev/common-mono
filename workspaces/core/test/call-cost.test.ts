import { afterEach, describe, test, vi } from 'vitest';
import { AsyncLocalStorage } from 'node:async_hooks';
import { strict as assert } from 'node:assert';
import {
  asl,
  BaseError,
  callSignal,
  compileHandler,
  Container,
  defineAslRules,
  defineCheck,
  defineEndpoint,
  defineHost,
  ForbiddenError,
  headerAliases,
  logger,
  packageGuard,
  PipelineSettings,
  propagation,
  Provider,
  provider,
  ProviderSetup,
  RawOutput,
  testResets,
  token,
  type HandlerContext,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

// An internal module of the sources: the bundled dist/ (`npm run test:dist`) does not export it,
// and a copy loaded beside the bundle defines the core's decorators a second time. So it is loaded
// only in the tests of the sources, never by a static import.
const IS_DIST = process.env['LEYYO_TEST_MODE'] === 'dist';

afterEach(async () => {
  logger.$testReset();
  provider.$testForgetPending();
  await testResets.$testRun();
});

interface CostFields {
  readonly method: string;
  readonly route: string;
  readonly tenant: string;
  readonly size: number;
}

const cost = defineAslRules<CostFields>('test.call-cost.Ctx', {
  method: { type: 'leyyo.core.PlainText', kinds: ['http'] },
  route: 'leyyo.core.PlainText',
  tenant: { type: 'leyyo.core.PlainText', setOnce: true, default: 'none' },
  size: 'leyyo.core.Integer',
});

const hostDef = defineHost({ fqn: 'test.call-cost.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const runDef = defineEndpoint<string>({ fqn: 'test.call-cost.Run', context: 'http' });
const Run = runDef.factory((path: string) => runDef.decorate(path));
const LEFT = token<string>('test.call-cost.Left');

@Host()
class CostHost {
  @Run('/ok')
  @RawOutput()
  ok(): string {
    asl.set(LEFT, 'by the handler');
    return 'fine';
  }

  @Run('/fails')
  @RawOutput()
  fails(): never {
    asl.set(LEFT, 'before the failure');
    throw new BaseError('Not here', { $status: 404 });
  }
}

const plan = (member: string) =>
  compileHandler(CostHost, member, { container: new Container({ classes: [CostHost] }) });

/** How many times `work` reads the storage of the call context. */
function readsOf(work: () => void): number {
  const spy = vi.spyOn(AsyncLocalStorage.prototype, 'getStore');
  try {
    work();
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

describe('what a call costs (server-532, server-533)', () => {
  test('[common-t2098] a rule set reads the context once per set and per setAll, and keeps its checks', () => {
    asl.run('http', () => {
      assert.equal(
        readsOf(() => {
          cost.setAll({ method: 'GET', route: '/parts/:id', size: 3 });
        }),
        1,
      );
      assert.equal(
        readsOf(() => {
          cost.set('tenant', 't1');
        }),
        1,
      );
      assert.equal(
        readsOf(() => {
          assert.equal(cost.route, '/parts/:id');
        }),
        1,
      );
      testMatch.same(
        [cost.method, cost.route, cost.tenant, cost.size],
        ['GET', '/parts/:id', 't1', 3],
      );
      // A frozen field refuses the whole setAll, and nothing of it is written.
      assert.throws(
        () => {
          cost.setAll({ route: '/other', tenant: 't2' });
        },
        testMatch.error({ code: 'leyyo.core.asl.set-once' }),
      );
      // So does a value that does not fit, after a field that does.
      assert.throws(
        () => {
          cost.setAll({ route: '/other', size: 'many' as unknown as number });
        },
        testMatch.error({ code: 'leyyo.core.asl.invalid-value' }),
      );
      assert.equal(cost.route, '/parts/:id');
      assert.equal(asl.$leyyo.isFrozen(cost.tokens.tenant), true);
    });
    asl.run('event', () => {
      assert.throws(
        () => {
          cost.setAll({ route: '/r', method: 'GET' });
        },
        testMatch.error({ code: 'leyyo.core.asl.wrong-kind' }),
      );
      assert.equal(cost.route, undefined);
      // The default of a field nobody set; a value the caller suggested is read before it.
      assert.equal(cost.tenant, 'none');
      asl.$leyyo.suggest(cost.tokens.tenant, 'suggested');
      assert.equal(cost.tenant, 'suggested');
      cost.set('tenant', 'local');
      assert.equal(cost.tenant, 'local');
    });
    // Outside a context: the unknown field first, then the missing context; reads give defaults.
    assert.throws(
      () => {
        cost.set('nothing' as 'route', 'x');
      },
      testMatch.error({ code: 'leyyo.core.asl.unknown-field' }),
    );
    assert.throws(
      () => {
        cost.setAll({ route: '/r' });
      },
      testMatch.error({ code: 'leyyo.core.asl.no-context' }),
    );
    assert.throws(
      () => {
        propagation.fromInbound({});
      },
      testMatch.error({ code: 'leyyo.core.asl.no-context' }),
    );
    assert.equal(cost.tenant, 'none');
    assert.equal(callSignal.signal, undefined);
    callSignal.set(new AbortController().signal);
    assert.equal(callSignal.signal, undefined);
  });

  test('[common-t2099] after of invoke reads what the call left, in its context, once; its failure is logged', async () => {
    const seen: (string | undefined)[] = [];
    const kinds: (string | undefined)[] = [];
    const after = (ctx: HandlerContext): void => {
      seen.push(asl.find(LEFT));
      kinds.push(`${String(asl.kind)} ${ctx.member}`);
    };
    testMatch.like(await plan('ok').invoke(undefined, undefined, after), {
      ok: true,
      body: 'fine',
    });
    testMatch.like(await plan('fails').invoke(undefined, undefined, after), {
      ok: false,
      status: 404,
    });
    testMatch.same(seen, ['by the handler', 'before the failure']);
    testMatch.same(kinds, ['http ok', 'http fails']);
    // Outside the call nothing of it is left.
    assert.equal(asl.find(LEFT), undefined);
    const lines = logger.$testCapture();
    const result = await plan('ok').invoke(undefined, undefined, () => {
      throw new BaseError('the read failed');
    });
    testMatch.like(result, { ok: true, body: 'fine' });
    testMatch.same(
      lines.filter((l) => l.level === 'error').map((l) => l.message),
      ['after of the call failed'],
    );
  });

  test('[common-t2100] find tells the names of a header by their length before it lowers them', () => {
    const headers = {
      'Content-Length': '12',
      'X-Correlation-ID': 'from-x',
      'x-request-timeoux': 'same length, another name',
      Accept: ['a', 'b'],
    };
    assert.equal(headerAliases.find(headers, 'Correlation-Id'), 'from-x');
    assert.equal(headerAliases.find(headers, 'accept'), 'a');
    assert.equal(headerAliases.find(headers, 'Request-Timeout'), undefined);
    // The plain name in another case wins over its X- form, wherever it stands.
    assert.equal(
      headerAliases.find({ 'X-Correlation-Id': 'x', 'CORRELATION-ID': 'plain' }, 'correlation-id'),
      'plain',
    );
    // A name without a value is no answer; the next spelling is.
    assert.equal(
      headerAliases.find(
        { 'Correlation-ID': undefined, 'x-correlation-id': 'x' },
        'correlation-id',
      ),
      'x',
    );
    // A rename is of any length.
    headerAliases.rename('X-Acme-Tenant', 'Tenant-Id');
    assert.equal(headerAliases.find({ 'x-ACME-tenant': 't1', other: 'o' }, 'Tenant-Id'), 't1');
    assert.equal(headerAliases.find({ 'X-Tenant-Id': 't2', other: 'o' }, 'Tenant-Id'), 't2');
  });

  test('[common-t2102] a handler without middleware of its context has an empty plan', () => {
    assert.deepEqual(plan('ok').middleware, []);
    const audit = defineCheck({
      fqn: 'test.call-cost.EventOnly',
      contexts: ['event'],
      failure: ForbiddenError,
    });
    const settings = new PipelineSettings();
    settings.use(audit);
    // Middleware of the application for another context plans nothing here.
    const planned = compileHandler(CostHost, 'ok', {
      container: new Container({ classes: [CostHost] }),
      pipeline: settings,
    });
    assert.deepEqual(planned.middleware, []);
  });

  test.skipIf(IS_DIST)(
    '[common-t2103] a field expression is parsed once; one with options gives its own object each time',
    async () => {
      const { parseFieldType } = await import('../src/types/parser.ts');
      const first = parseFieldType('leyyo.core.PlainText | undefined');
      assert.equal(parseFieldType('leyyo.core.PlainText | undefined'), first);
      assert.equal(first.options, undefined);
      assert.equal(Object.isFrozen(first), true);
      const withOptions = parseFieldType('leyyo.core.Integer<{ min: 1 }>');
      const again = parseFieldType('leyyo.core.Integer<{ min: 1 }>');
      testMatch.same(withOptions.options, { min: 1 });
      assert.notEqual(again.options, withOptions.options);
      assert.throws(() => parseFieldType('List<'));
      assert.throws(() => parseFieldType('List<'));
    },
  );
});

abstract class CostAreaProvider extends Provider<undefined> {
  readonly area = 'test-call-cost';
}

class CostProvider extends CostAreaProvider {
  readonly native = undefined;

  static create(name?: string): ProviderSetup<CostProvider> {
    return new ProviderSetup(name, (_o, n) => new CostProvider(n));
  }

  protected constructor(name?: string) {
    super('cost', name);
  }
}

describe('the caller of an attach (server-533)', () => {
  const REFUSED = testMatch.error({
    code: 'leyyo.core.pool.attach-from-package',
    params: { package: '@test/attacher' },
  });

  test('[common-t2104] a package is found by call sites and by the stack text, as deep as a stack goes', async () => {
    const { attachHere } = await import('./fixtures/attacher/attach.ts');
    packageGuard.register(
      '@test/attacher',
      new URL('./fixtures/attacher/attach.ts', import.meta.url).href,
    );
    const limit = Error.stackTraceLimit;
    try {
      // Structured call sites.
      assert.throws(() => attachHere(CostProvider.create('sites')), REFUSED);
      // No limit a call-site read takes: the text of the stack.
      Error.stackTraceLimit = Infinity;
      assert.throws(() => attachHere(CostProvider.create('text')), REFUSED);
      // No stack, no caller, as a stack without frames answered before: the guard lets the
      // attach through to the pool, which knows no such area.
      Error.stackTraceLimit = 0;
      assert.throws(
        () => attachHere(CostProvider.create('none')),
        testMatch.error({ code: 'leyyo.core.provider.unknown-area' }),
      );
    } finally {
      Error.stackTraceLimit = limit;
      packageGuard.$testReset('@test/attacher');
    }
  });
});

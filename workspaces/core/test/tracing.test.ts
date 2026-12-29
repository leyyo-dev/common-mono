import { AsyncLocalStorage } from 'node:async_hooks';
import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  asl,
  BaseError,
  compileHandler,
  Container,
  defineAslRules,
  defineEndpoint,
  defineHost,
  DeveloperError,
  callAttributes,
  callHandler,
  LogSchemaProvider,
  LogSchemaSetup,
  logger,
  propagation,
  testResets,
  tracing,
  type CallTracer,
  type HeaderBag,
  type LogRecord,
  type LogSchemaOptions,
  type TraceAttribute,
  type TraceIds,
  type TraceSpan,
  RawOutput,
} from '@leyyo/core';

interface FakeSpan {
  readonly name: string;
  readonly kind: string;
  readonly parent: unknown;
  readonly ids: TraceIds;
  attributes?: Readonly<Record<string, TraceAttribute>>;
  error?: BaseError;
  isEnded: boolean;
}

/** A tracer that keeps its spans in memory and its active span in its own storage. */
class FakeTracer implements CallTracer {
  readonly spans: FakeSpan[] = [];
  private readonly _active = new AsyncLocalStorage<FakeSpan>();

  start(name: string, kind: string, parent: unknown): TraceSpan {
    const active = this._active.getStore();
    const span: FakeSpan = {
      name,
      kind,
      parent: parent ?? active?.name,
      ids: { traceId: 't'.repeat(32), spanId: String(this.spans.length + 1).padStart(16, '0') },
      isEnded: false,
    };
    this.spans.push(span);
    return {
      within: (fn) => this._active.run(span, fn),
      end: (attributes, error) => {
        if (span.isEnded) {
          return;
        }
        span.isEnded = true;
        span.attributes = attributes;
        if (error !== undefined) {
          span.error = error;
        }
      },
    };
  }

  inject(headers: Record<string, string>): void {
    const active = this._active.getStore();
    if (active !== undefined) {
      headers['traceparent'] = `00-${active.ids.traceId}-${active.ids.spanId}-01`;
    }
  }

  extract(headers: HeaderBag): unknown {
    const value = headers['traceparent'];
    return typeof value === 'string' ? `remote:${value}` : undefined;
  }

  activeIds(): TraceIds | undefined {
    return this._active.getStore()?.ids;
  }

  idsOf(headers: HeaderBag): TraceIds | undefined {
    const value = headers['traceparent'];
    if (typeof value !== 'string') {
      return undefined;
    }
    const [, traceId, spanId] = value.split('-');
    if (traceId === undefined || spanId === undefined) {
      throw new TypeError('a malformed traceparent');
    }
    return { traceId, spanId };
  }
}

const hostDef = defineHost({ fqn: 'tracing-test.Controller', context: 'http' });
const Controller = hostDef.factory(() => hostDef.decorate());
const routeDef = defineEndpoint<string>({ fqn: 'tracing-test.Route', context: 'http' });
const Route = routeDef.factory((path: string) => routeDef.decorate(path));

const shop = defineAslRules<{ route: string; userId: string; note: string }>('tracing-test.Shop', {
  route: { type: 'leyyo.core.PlainText', attribute: 'http.route' },
  userId: { type: 'leyyo.core.PlainText', pii: true },
  note: 'leyyo.core.PlainText',
});

const seenIds: (TraceIds | undefined)[] = [];
const outgoing: Record<string, string>[] = [];

@Controller()
class ShopController {
  @Route('/ok')
  @RawOutput()
  ok(): string {
    shop.setAll({ route: '/ok', userId: 'u-1', note: 'not an attribute' });
    seenIds.push(tracing.activeIds());
    const headers: Record<string, string> = {};
    propagation.toHeaders(headers);
    outgoing.push(headers);
    return 'done';
  }

  @Route('/fail')
  fail(): never {
    throw new BaseError('Locked', { $status: 409 });
  }
}

function plan(member: string) {
  return compileHandler(ShopController, member, {
    container: new Container({ classes: [ShopController] }),
  });
}

afterEach(async () => {
  await testResets.$testRun();
  seenIds.length = 0;
  outgoing.length = 0;
});

describe('tracing', () => {
  test('[common-t1080] does nothing without a tracer', async () => {
    const result = await plan('ok').invoke({});
    assert.equal(result.ok, true);
    assert.equal(tracing.isOn, false);
    testMatch.same(seenIds, [undefined]);
    testMatch.same(outgoing, [{}]);
  });

  test('[common-t1081] a handler call gets a span with the call fields that name an attribute', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    const result = await plan('ok').invoke({});
    assert.equal(result.ok, true);
    assert.equal(tracer.spans.length, 1);
    const [span] = tracer.spans;
    assert.equal(span?.name.endsWith('ShopController.ok'), true);
    assert.equal(span.kind, 'http');
    assert.equal(span.isEnded, true);
    assert.equal(span.attributes?.['http.route'], '/ok');
    assert.equal(span.attributes['user.id'], undefined);
    assert.equal(span.attributes['code.function.name'], span.name);
    assert.equal(span.attributes['ctx.kind'], 'http');
    assert.equal(typeof span.attributes['ctx.correlationId'], 'string');
    assert.ok(!Object.values(span.attributes ?? {}).includes('not an attribute'));
  });

  test('[common-t1082] the span is active in the handler: log ids and the outgoing traceparent', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    await plan('ok').invoke({});
    testMatch.same(seenIds, [tracer.spans[0]?.ids]);
    assert.equal(outgoing[0]?.['traceparent'], `00-${'t'.repeat(32)}-${'0'.repeat(15)}1-01`);
  });

  test('[common-t1083] the traceparent read by propagation.fromHeaders is the parent of the first span only', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    await plan('ok').invoke({}, () => {
      propagation.fromHeaders({ traceparent: 'from-caller' });
    });
    assert.equal(tracer.spans[0]?.parent, 'remote:from-caller');
    await asl.$test({}, async () => {
      propagation.fromHeaders({ traceparent: 'outer' });
      const outer = tracing.start('outer');
      await outer?.within(async () => {
        const inner = tracing.start('inner');
        tracing.end(inner);
        return Promise.resolve();
      });
      tracing.end(outer);
    });
    testMatch.same(
      tracer.spans.map((s) => [s.name, s.parent]),
      [
        [tracer.spans[0].name, 'remote:from-caller'],
        ['outer', 'remote:outer'],
        ['inner', 'outer'],
      ],
    );
  });

  test('[common-t1691] fromInbound reads the trace context of an untrusted caller too', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    await plan('ok').invoke({}, () => {
      propagation.fromInbound({ traceparent: 'from-caller' }, { trusted: false });
    });
    assert.equal(tracer.spans[0]?.parent, 'remote:from-caller');
  });

  test('[common-t1357] a tracer that throws on a traceparent or on writing one never fails the call', async () => {
    const tracer = new FakeTracer();
    tracer.extract = () => {
      throw new TypeError('malformed traceparent');
    };
    tracer.inject = () => {
      throw new TypeError('no trace');
    };
    tracing.use(tracer);
    const result = await plan('ok').invoke({}, () => {
      propagation.fromHeaders({ traceparent: 'garbage' });
    });
    assert.equal(result.ok, true);
    assert.equal(tracer.spans[0]?.parent, undefined);
    const headers: Record<string, string> = {};
    await asl.$test({}, () => {
      tracing.inject(headers);
      return Promise.resolve();
    });
    testMatch.same(headers, {});
  });

  test('[common-t1084] a failed call ends its span with the error', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    const result = await plan('fail').invoke({});
    assert.equal(result.ok, false);
    const [span] = tracer.spans;
    assert.equal(span?.error?.message, 'Locked');
    assert.equal(span.attributes?.['error.type'], 'leyyo.core.BaseError');
  });

  test('[common-t1085] a second tracer is refused; the reset unplugs it', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    tracing.use(tracer);
    assert.throws(() => {
      tracing.use(new FakeTracer());
    }, DeveloperError);
    await testResets.$testRun();
    assert.equal(tracing.isOn, false);
    assert.equal(tracing.start('outside'), undefined);
  });

  test('[common-t1086] log lines written in a span carry its ids', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    const lines = logger.$testCapture();
    const log = logger.named('tracing-test');
    await asl.$test({}, async () => {
      const span = tracing.start('logged');
      await span?.within(() => {
        log.info('inside');
        return Promise.resolve();
      });
      log.info('outside');
      tracing.end(span);
    });
    testMatch.like(lines[0]?.context, {
      traceId: 't'.repeat(32),
      spanId: '0'.repeat(15) + '1',
    });
    assert.equal(lines[1]?.context?.traceId, undefined);
  });

  test('[common-t1087] a tracer that throws never fails the call nor replaces its error; warned once', async () => {
    const lines = logger.$testCapture();
    const broken: CallTracer = {
      start: () => ({
        within: (fn) => fn(),
        end: () => {
          throw new BaseError('exporter is gone');
        },
      }),
      inject: () => undefined,
      extract: () => undefined,
      activeIds: () => undefined,
    };
    tracing.use(broken);
    const ok = await plan('ok').invoke({});
    assert.equal(ok.ok, true);
    const failed = await plan('fail').invoke({});
    assert.ok(!failed.ok);
    assert.equal(failed.error.message, 'Locked');
    await vi.waitFor(() => {
      assert.ok(lines.some((l) => l.message === 'a span could not be ended'));
    });
    assert.equal(lines.filter((l) => l.message === 'a span could not be ended').length, 1);
  });

  test('[common-t1088] a tracer whose start throws lets the call run without a span', async () => {
    const lines = logger.$testCapture();
    tracing.use({
      start: () => {
        throw new BaseError('no tracer provider');
      },
      inject: () => undefined,
      extract: () => undefined,
      activeIds: () => undefined,
    });
    const result = await plan('ok').invoke({});
    assert.equal(result.ok, true);
    await vi.waitFor(() => {
      assert.ok(
        lines.some((l) => l.message === 'a span could not be started; the call runs without it'),
      );
    });
  });
});

/** A schema of these tests: its mapping writes plain values. */
class PlainSchemaProvider extends LogSchemaProvider<{ value(name: string, value: unknown): void }> {
  static create(options: LogSchemaOptions<{ value(name: string, value: unknown): void }>) {
    return new LogSchemaSetup<PlainSchemaProvider, { value(name: string, value: unknown): void }>(
      undefined,
      (_o, n) => new PlainSchemaProvider(n, options),
    );
  }

  protected constructor(
    name: string | undefined,
    options: LogSchemaOptions<{ value(name: string, value: unknown): void }>,
  ) {
    super('plain', name, options);
  }

  toObject(record: LogRecord): Record<string, unknown> {
    return { message: record.message };
  }

  protected createTarget(out: Record<string, unknown>): {
    value(name: string, value: unknown): void;
  } {
    return {
      value: (name, value) => {
        out[name] = value;
      },
    };
  }
}

describe('call attributes, one name for logs and traces', () => {
  test('[common-t1089] a log line carries the call attributes; personal data never', async () => {
    const lines = logger.$testCapture();
    await asl.$test({}, () => {
      shop.setAll({ route: '/ok', userId: 'u-1', note: 'plain' });
      logger.named('tracing-test').info('in a call');
      return Promise.resolve();
    });
    testMatch.like(lines[0]?.attributes, { 'http.route': '/ok' });
    assert.ok(!Object.hasOwn(lines[0]?.attributes ?? {}, 'user.id'));
    testMatch.same(
      callAttributes.fields(),
      testMatch.someOf([{ attribute: 'http.route', type: 'leyyo.core.PlainText' }]),
    );
    assert.equal(callAttributes.attributeOf(shop.tokens.route), 'http.route');
    assert.equal(callAttributes.attributeOf(shop.tokens.note), undefined);
  });

  test('[common-t1090] mapping a field that names an attribute again is refused on the line', async () => {
    PlainSchemaProvider.create({
      context: (read, to) => {
        to.value('route', read(shop.tokens.route));
      },
    }).attach();
    const lines = logger.$testCapture();
    await asl.$test({}, () => {
      shop.set('route', '/ok');
      logger.named('tracing-test').info('mapped twice');
      return Promise.resolve();
    });
    assert.ok(lines[0]?.problems?.[0]?.includes('written to every line as "http.route"'));
    testMatch.like(lines[0]?.attributes, { 'http.route': '/ok' });
  });
});

describe('the status of an HTTP answer as an attribute (log-109)', () => {
  test('[common-t2305] a failed call carries its status in an http context only', async () => {
    const lines = logger.$testCapture();
    for (const kind of ['http', 'cron']) {
      await asl.$test({ kind }, () => {
        callHandler.set('errorStatus', 404);
        logger.named('tracing-test').info(kind);
        return Promise.resolve();
      });
    }
    assert.equal(lines[0]?.attributes?.['http.response.status_code'], 404);
    assert.equal(lines[1]?.attributes, undefined);
  });

  test('[common-t2306] a line outside a context gives an attribute itself; other fields stay fields', () => {
    const lines = logger.$testCapture();
    logger.named('tracing-test').info('http request', {
      status: 201,
      'http.response.status_code': 201,
      'shop.own': 'x',
    });
    assert.deepEqual(lines[0]?.attributes, { 'http.response.status_code': 201 });
    assert.deepEqual(lines[0].fields, { status: 201, 'shop.own': 'x' });
  });
});

describe('tracing.run', () => {
  test('[common-t1940] runs in a span, a child of the caller, active for what it sends; ends it on settle, with the error of a failure', async () => {
    // Without a tracer it only runs.
    assert.equal(
      tracing.run('x', () => 7),
      7,
    );
    const tracer = new FakeTracer();
    tracing.use(tracer);
    const headers: Record<string, string> = {};
    const answer = await asl.$test({}, () => {
      propagation.fromHeaders({ traceparent: 'from-worker' });
      return tracing.run('relay leyyo.broker.publish', async () => {
        await Promise.resolve();
        propagation.toHeaders(headers);
        return 'sent';
      });
    });
    assert.equal(answer, 'sent');
    const [relay] = tracer.spans;
    testMatch.like(relay, {
      name: 'relay leyyo.broker.publish',
      parent: 'remote:from-worker',
      isEnded: true,
    });
    assert.equal(
      headers['traceparent'],
      `00-${relay?.ids.traceId ?? ''}-${relay?.ids.spanId ?? ''}-01`,
    );
    const failed = await asl
      .$test({}, () =>
        tracing.run('fails', () => Promise.reject(new DeveloperError('test.down', 'down'))),
      )
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    assert.ok(failed instanceof DeveloperError);
    testMatch.like(tracer.spans[1], { name: 'fails', isEnded: true });
    assert.equal(tracer.spans[1]?.error?.message, 'down');
    assert.throws(() =>
      asl.$test({}, () =>
        tracing.run('throws', () => {
          throw new DeveloperError('test.at-once', 'at once');
        }),
      ),
    );
    assert.equal(tracer.spans[2]?.error?.message, 'at once');
  });
});

describe('tracing.idsOf', () => {
  const traceId = '0af7651916cd43dd8448eb211c80319c';
  const headers = { traceparent: `00-${traceId}-b7ad6b7169203331-01` };

  test('[common-t2026] names the ids of the trace in incoming headers, outside a context too', () => {
    assert.equal(tracing.idsOf(headers), undefined);
    tracing.use(new FakeTracer());
    testMatch.same(tracing.idsOf(headers), { traceId, spanId: 'b7ad6b7169203331' });
    assert.equal(tracing.idsOf({ 'x-other': '1' }), undefined);
  });

  test('[common-t2027] a tracer without idsOf, or one that throws, answers no ids', () => {
    const fake = new FakeTracer();
    const plain: CallTracer = {
      start: (name, kind, parent) => fake.start(name, kind, parent),
      inject: () => undefined,
      extract: () => undefined,
      activeIds: () => undefined,
    };
    tracing.use(plain);
    assert.equal(tracing.idsOf(headers), undefined);
    tracing.$testReset();
    tracing.use(fake);
    assert.equal(tracing.idsOf({ traceparent: 'broken' }), undefined);
    testMatch.same(tracing.idsOf(headers)?.traceId, traceId);
  });
});

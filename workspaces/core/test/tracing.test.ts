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

describe('[39.1] tracing', () => {
  test('[39.1.1] does nothing without a tracer', async () => {
    const result = await plan('ok').invoke({});
    assert.equal(result.ok, true);
    assert.equal(tracing.isOn, false);
    testMatch.same(seenIds, [undefined]);
    testMatch.same(outgoing, [{}]);
  });

  test('[39.1.2] a handler call gets a span with the call fields that name an attribute', async () => {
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

  test('[39.1.3] the span is active in the handler: log ids and the outgoing traceparent', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    await plan('ok').invoke({});
    testMatch.same(seenIds, [tracer.spans[0]?.ids]);
    assert.equal(outgoing[0]?.['traceparent'], `00-${'t'.repeat(32)}-${'0'.repeat(15)}1-01`);
  });

  test('[39.1.4] the traceparent read by propagation.fromHeaders is the parent of the first span only', async () => {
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

  test('[39.1.5] a failed call ends its span with the error', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    const result = await plan('fail').invoke({});
    assert.equal(result.ok, false);
    const [span] = tracer.spans;
    assert.equal(span?.error?.message, 'Locked');
    assert.equal(span.attributes?.['error.type'], 'BaseError');
  });

  test('[39.1.6] a second tracer is refused; the reset unplugs it', async () => {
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

  test('[39.1.7] log lines written in a span carry its ids', async () => {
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

  test('[39.1.8] a tracer that throws never fails the call nor replaces its error; warned once', async () => {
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

  test('[39.1.9] a tracer whose start throws lets the call run without a span', async () => {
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

describe('[39.2] call attributes, one name for logs and traces', () => {
  test('[39.2.1] a log line carries the call attributes; personal data never', async () => {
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

  test('[39.2.2] mapping a field that names an attribute again is refused on the line', async () => {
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

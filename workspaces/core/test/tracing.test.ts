import { AsyncLocalStorage } from 'node:async_hooks';
import { afterEach, describe, expect, it } from 'vitest';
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
  route: { type: 'text', attribute: 'http.route' },
  userId: { type: 'text', attribute: 'user.id', pii: true },
  note: 'text',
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
  it('[39.1.1] does nothing without a tracer', async () => {
    const result = await plan('ok').invoke({});
    expect(result.ok).toBe(true);
    expect(tracing.isOn).toBe(false);
    expect(seenIds).toEqual([undefined]);
    expect(outgoing).toEqual([{}]);
  });

  it('[39.1.2] a handler call gets a span with the call fields that name an attribute', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    const result = await plan('ok').invoke({});
    expect(result.ok).toBe(true);
    expect(tracer.spans).toHaveLength(1);
    const [span] = tracer.spans;
    expect(span?.name.endsWith('ShopController.ok')).toBe(true);
    expect(span?.kind).toBe('http');
    expect(span?.isEnded).toBe(true);
    expect(span?.attributes?.['http.route']).toBe('/ok');
    expect(span?.attributes?.['user.id']).toBeUndefined();
    expect(span?.attributes?.['code.function.name']).toBe(span?.name);
    expect(span?.attributes?.['ctx.kind']).toBe('http');
    expect(typeof span?.attributes?.['ctx.correlationId']).toBe('string');
    expect(Object.values(span?.attributes ?? {})).not.toContain('not an attribute');
  });

  it('[39.1.3] the span is active in the handler: log ids and the outgoing traceparent', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    await plan('ok').invoke({});
    expect(seenIds).toEqual([tracer.spans[0]?.ids]);
    expect(outgoing[0]?.['traceparent']).toBe(`00-${'t'.repeat(32)}-${'0'.repeat(15)}1-01`);
  });

  it('[39.1.4] the traceparent read by propagation.fromHeaders is the parent of the first span only', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    await plan('ok').invoke({}, () => {
      propagation.fromHeaders({ traceparent: 'from-caller' });
    });
    expect(tracer.spans[0]?.parent).toBe('remote:from-caller');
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
    expect(tracer.spans.map((s) => [s.name, s.parent])).toEqual([
      [tracer.spans[0]?.name, 'remote:from-caller'],
      ['outer', 'remote:outer'],
      ['inner', 'outer'],
    ]);
  });

  it('[39.1.5] a failed call ends its span with the error', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    const result = await plan('fail').invoke({});
    expect(result.ok).toBe(false);
    const [span] = tracer.spans;
    expect(span?.error?.message).toBe('Locked');
    expect(span?.attributes?.['error.type']).toBe('BaseError');
  });

  it('[39.1.6] a second tracer is refused; the reset unplugs it', async () => {
    const tracer = new FakeTracer();
    tracing.use(tracer);
    tracing.use(tracer);
    expect(() => {
      tracing.use(new FakeTracer());
    }).toThrow(DeveloperError);
    await testResets.$testRun();
    expect(tracing.isOn).toBe(false);
    expect(tracing.start('outside')).toBeUndefined();
  });

  it('[39.1.7] log lines written in a span carry its ids', async () => {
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
    expect(lines[0]?.context).toMatchObject({
      traceId: 't'.repeat(32),
      spanId: '0'.repeat(15) + '1',
    });
    expect(lines[1]?.context?.traceId).toBeUndefined();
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
  it('[39.2.1] a log line carries the call attributes; personal data never', async () => {
    const lines = logger.$testCapture();
    await asl.$test({}, () => {
      shop.setAll({ route: '/ok', userId: 'u-1', note: 'plain' });
      logger.named('tracing-test').info('in a call');
      return Promise.resolve();
    });
    expect(lines[0]?.attributes).toMatchObject({ 'http.route': '/ok' });
    expect(lines[0]?.attributes).not.toHaveProperty('user.id');
    expect(callAttributes.fields()).toContainEqual({ attribute: 'http.route', type: 'text' });
    expect(callAttributes.attributeOf(shop.tokens.route)).toBe('http.route');
    expect(callAttributes.attributeOf(shop.tokens.note)).toBeUndefined();
  });

  it('[39.2.2] mapping a field that names an attribute again is refused on the line', async () => {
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
    expect(lines[0]?.problems?.[0]).toContain('written to every line as "http.route"');
    expect(lines[0]?.attributes).toMatchObject({ 'http.route': '/ok' });
  });
});

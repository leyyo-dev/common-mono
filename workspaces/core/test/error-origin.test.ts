import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'vitest';
import {
  asl,
  BaseError,
  errorOrigin,
  logger,
  MultipleError,
  reviveError,
  tracing,
  type CallTracer,
} from '@leyyo/core';

class OrderError extends BaseError {}

/** An error made in a call that has ended, with what the call knew of itself. */
function made(correlationId?: string): {
  error: BaseError;
  contextId: string | number | undefined;
} {
  return asl.run(
    'http',
    () => ({ error: new BaseError('db down'), contextId: asl.contextId }),
    correlationId === undefined ? {} : { correlationId },
  );
}

describe('errorOrigin', () => {
  afterEach(() => {
    asl.$testReset();
    tracing.$testReset();
  });

  test('[common-t2292] an error tells the call it was created in, after the call and in another one', () => {
    const { error, contextId } = made('flow-1');
    const expected = { kind: 'http', contextId, correlationId: 'flow-1' };
    assert.deepEqual(errorOrigin.find(error), expected);
    asl.run('event', () => {
      assert.deepEqual(errorOrigin.find(error), expected);
    });
  });

  test('[common-t2293] no correlation id is made for an error; one made or set later is told', () => {
    let count = 0;
    asl.setCorrelationIdGenerator(() => `made-${String(++count)}`);
    const { error } = made();
    assert.equal(count, 0);
    assert.equal(errorOrigin.find(error)?.correlationId, undefined);
    asl.run('http', () => {
      const own = new BaseError('refused');
      assert.equal(asl.correlationId, 'made-1');
      assert.equal(errorOrigin.find(own)?.correlationId, 'made-1');
      asl.setCorrelationId('given');
      asl.setContextId('job-7');
      assert.deepEqual(errorOrigin.find(own), {
        kind: 'http',
        contextId: 'job-7',
        correlationId: 'given',
      });
    });
  });

  test('[common-t2294] from keeps the origin of the error it wraps, cast of a library error takes the active call', () => {
    const { error } = made('flow-1');
    asl.run(
      'event',
      () => {
        assert.equal(errorOrigin.find(OrderError.from(error))?.correlationId, 'flow-1');
        assert.equal(BaseError.cast(error), error);
        assert.equal(errorOrigin.find(BaseError.cast(new TypeError('x')))?.correlationId, 'flow-2');
      },
      { correlationId: 'flow-2' },
    );
  });

  test('[common-t2295] a multiple error and its items keep their own origins', () => {
    const first = made('flow-1').error;
    const second = made('flow-2').error;
    asl.run(
      'app',
      () => {
        const multiple = MultipleError.of([first, second]);
        assert.equal(errorOrigin.find(multiple)?.correlationId, 'flow-3');
        assert.deepEqual(
          multiple.items.map((i) => errorOrigin.find(i)?.correlationId),
          ['flow-1', 'flow-2'],
        );
      },
      { correlationId: 'flow-3' },
    );
  });

  test('[common-t2296] none for an error made outside a call, a revived one and a native one', () => {
    assert.equal(errorOrigin.find(new BaseError('x')), undefined);
    assert.equal(errorOrigin.find(new Error('x')), undefined);
    assert.equal(errorOrigin.find('x'), undefined);
    asl.run('http', () => {
      const revived = reviveError({ name: 'remote.Error', message: 'x', params: {} });
      assert.equal(errorOrigin.find(revived), undefined);
    });
  });

  test('[common-t2297] the origin is in no JSON, spread or key of the error and holds no value of the call', () => {
    const { error } = made('flow-1');
    const text = JSON.stringify([error, error.toPublicJSON(), Object.assign({}, error)]);
    assert.ok(!text.includes('flow-1'));
    assert.deepEqual(Object.keys(errorOrigin.find(error) ?? {}).sort(), [
      'contextId',
      'correlationId',
      'kind',
    ]);
  });

  test('[common-t2298] the span active at the creation is told; a tracer that throws never replaces the error', () => {
    let isBroken = false;
    const ids = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16) };
    const tracer: CallTracer = {
      start: () => undefined,
      extract: () => undefined,
      inject: () => undefined,
      activeIds: () => {
        if (isBroken) {
          throw new TypeError('tracer is broken');
        }
        return ids;
      },
    } as unknown as CallTracer;
    tracing.use(tracer);
    const { traceId, spanId } = errorOrigin.find(made('flow-1').error) ?? {};
    assert.deepEqual({ traceId, spanId }, ids);
    isBroken = true;
    const { error } = made('flow-2');
    assert.equal(error.message, 'db down');
    assert.equal(errorOrigin.find(error)?.traceId, undefined);
  });

  test('[common-t2299] a log line tells the origin only when it is written in another flow or outside a call', () => {
    const lines = logger.$testCapture();
    const log = logger.named('test.Origin');
    const outside = made('flow-1');
    log.error('outside', outside.error);
    const elsewhere = made('flow-1');
    asl.run(
      'event',
      () => {
        log.error('elsewhere', elsewhere.error);
        log.error('same', new BaseError('x'));
        const forked = asl.fork('query', () => new BaseError('y'));
        log.error('forked', forked);
      },
      { correlationId: 'flow-2' },
    );
    assert.deepEqual(
      lines.map((l) => l.error?.origin),
      [
        { kind: 'http', contextId: outside.contextId, correlationId: 'flow-1' },
        { kind: 'http', contextId: elsewhere.contextId, correlationId: 'flow-1' },
        undefined,
        undefined,
      ],
    );
  });

  test('[common-t2300] a forked context tells its path', () => {
    asl.run('http', () => {
      const parent = asl.contextId;
      const [error, own] = asl.fork('query', () => [new BaseError('x'), asl.contextId] as const);
      assert.deepEqual(errorOrigin.find(error)?.contextPath, [parent, own]);
    });
  });
});

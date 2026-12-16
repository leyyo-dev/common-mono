import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  $leyyoUncaughtHandler,
  BaseError,
  compileHandler,
  ConflictError,
  Container,
  defineEndpoint,
  defineEnricher,
  defineHost,
  defineInterceptor,
  errorReportHook,
  Injectable,
  Lifecycle,
  logger,
  OnBootstrap,
  OnShutdown,
  PipelineSettings,
  RawInput,
  RawOutput,
  Registry,
  type ErrorReportEvent,
  type ErrorReportListener,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const hostDef = defineHost({ fqn: 'report-test.Controller', context: 'http' });
const Controller = hostDef.factory(() => hostDef.decorate());
const postDef = defineEndpoint<string>({ fqn: 'report-test.Post', context: 'http' });
const Post = postDef.factory((path: string) => postDef.decorate(path));

/** An enricher that fails when the raw input asks for it. */
const breakDef = defineEnricher({ fqn: 'report-test.Break', contexts: ['http'] });
const Break = breakDef.factory(() => breakDef.decorate());
breakDef.setCallback((ctx) => {
  if ((ctx.raw as { where?: string } | undefined)?.where === 'enricher') {
    throw new UniqueViolation({ field: 'enricher' });
  }
});

/** An interceptor that swallows nothing and fails when asked. */
const guardDef = defineInterceptor({ fqn: 'report-test.Guard', contexts: ['http'] });
const Guard = guardDef.factory(() => guardDef.decorate());
guardDef.setCallback(async (ctx, _options, call) => {
  if ((ctx.raw as { where?: string } | undefined)?.where === 'interceptor') {
    throw new UniqueViolation({ field: 'interceptor' });
  }
  return call();
});

class UniqueViolation extends BaseError {
  static override readonly defMessage: string = 'Unique violation';
}

@Controller()
@Break()
@Guard()
class OrderController {
  @Post('/orders')
  @RawInput()
  @RawOutput()
  add(raw: unknown): string {
    if ((raw as { where?: string } | undefined)?.where === 'handler') {
      throw new UniqueViolation({ field: 'handler' });
    }
    return 'ok';
  }
}

/** A listener that keeps what it gets. */
function recorder(name = 'recorder'): ErrorReportListener & { events: ErrorReportEvent[] } {
  const events: ErrorReportEvent[] = [];
  return {
    name,
    events,
    report(event) {
      events.push(event);
    },
  };
}

afterEach(() => {
  errorReportHook.$testReset();
  logger.$testReset();
});

describe('errorReportHook', () => {
  test('[common-t1968] every error that ends a call is handed over: of an enricher, an interceptor and the handler, before and after the error mappers', async () => {
    const listener = recorder();
    errorReportHook.listen(listener);
    const settings = new PipelineSettings().mapError(
      UniqueViolation,
      (e) => new ConflictError('Already exists', { field: e.params['field'] }),
    );
    const plan = compileHandler(OrderController, 'add', {
      container: new Container({ classes: [OrderController] }),
      pipeline: settings,
    });
    testMatch.like(await plan.invoke({ where: 'none' }), { ok: true });
    assert.equal(listener.events.length, 0);
    for (const where of ['enricher', 'interceptor', 'handler']) {
      testMatch.like(await plan.invoke({ where }), { ok: false, status: 409 });
    }
    assert.equal(listener.events.length, 3);
    for (const [index, where] of ['enricher', 'interceptor', 'handler'].entries()) {
      const event = listener.events[index];
      assert.ok(event?.error instanceof UniqueViolation);
      assert.equal(event.error.params['field'], where);
      assert.ok(event.answered instanceof ConflictError);
      testMatch.like(event, {
        source: 'call',
        status: 409,
        context: 'http',
        target: 'OrderController.add',
      });
    }
  });

  test('[common-t1969] a failing listener is logged once and swallowed, the others still get the error; listen once, stop, flush', async () => {
    const lines = logger.$testCapture();
    const broken: ErrorReportListener = {
      name: 'broken',
      report() {
        throw new Error('reporter broke');
      },
      flush() {
        return Promise.reject(new Error('flush broke'));
      },
    };
    const kept = recorder('kept');
    let flushed = 0;
    const slow: ErrorReportListener = {
      name: 'slow',
      report: () => undefined,
      flush: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        flushed++;
      },
    };
    errorReportHook.listen(broken);
    errorReportHook.listen(kept);
    const stop = errorReportHook.listen(kept);
    errorReportHook.listen(slow);
    assert.equal(errorReportHook.isOn, true);
    const event: ErrorReportEvent = { source: 'start', error: new Error('a'), status: 500 };
    errorReportHook.report(event);
    errorReportHook.report(event);
    assert.equal(kept.events.length, 2);
    await errorReportHook.flush(1000);
    assert.equal(flushed, 1);
    const failures = lines.filter((l) => l.message === 'an error reporter failed');
    assert.equal(failures.length, 1);
    testMatch.like(failures[0], { level: 'warn', fields: { listener: 'broken' } });
    stop();
    errorReportHook.report(event);
    assert.equal(kept.events.length, 2);
  });

  test('[common-t1970] an uncaught error is handed over and the reporters are flushed before the process ends', async () => {
    logger.$testCapture();
    const listener = recorder();
    let flushed = false;
    errorReportHook.listen({
      ...listener,
      report: (e) => {
        listener.report(e);
      },
      flush: () => {
        flushed = true;
        return Promise.resolve();
      },
    });
    const codes: number[] = [];
    const handle = $leyyoUncaughtHandler({ exit: (code) => codes.push(code) });
    const error = new Error('lost promise');
    await handle('rejection', error);
    testMatch.same(codes, [1]);
    assert.equal(flushed, true);
    assert.equal(listener.events.length, 1);
    testMatch.like(listener.events[0], { source: 'unhandled-rejection', status: 500 });
    assert.equal(listener.events[0]?.error, error);
  });

  test('[common-t1971] a failed start is handed over before the shutdown hooks let the reporters go', async () => {
    logger.$testCapture();
    const order: string[] = [];
    errorReportHook.listen({
      name: 'order',
      report: (e) => {
        order.push(`report ${e.source}`);
      },
    });
    @Injectable()
    class Reporter {
      @OnShutdown()
      close(): void {
        order.push('shutdown');
      }
    }
    @Injectable()
    class Broken {
      @OnBootstrap()
      open(): void {
        throw new Error('cannot open');
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Reporter, Broken] }),
      registry: new Registry(),
    });
    await testTool.rejectionOf(lifecycle.start());
    assert.equal(order[0], 'report start');
    assert.ok(order.includes('shutdown'));
  });
});

import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import type { List } from '@leyyo/core';
import {
  timeLimits,
  asl,
  BaseError,
  config,
  logger,
  StreamStoppedError,
  callHandler,
  ForbiddenError,
  HandlerTimeoutError,
  compileHandler,
  Container,
  defineCheck,
  defineEnricher,
  defineInterceptor,
  Duration,
  durationLimits,
  PipelineSettings,
  registry,
  Timeout,
  type DurationReport,
  definePipe,
  defineEndpoint,
  defineHost,
  defineValidator,
  Field,
  HandlerContext,
  Input,
  Output,
  serialize,
  token,
  type AnyClass,
  type PublicError,
  Fqn as FqnOfSignature,
  packageAssets,
  typeRecords,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const controllerDef = defineHost({ fqn: 'handler-test.Controller', context: 'http' });
const Controller = controllerDef.factory(() => controllerDef.decorate());
const postDef = defineEndpoint<string>({ fqn: 'handler-test.Post', context: 'http' });
const Post = postDef.factory((path: string) => postDef.decorate(path));
const listenerDef = defineHost({ fqn: 'handler-test.Listener', context: 'event' });
const Listener = listenerDef.factory(() => listenerDef.decorate());

const NotEmpty = defineValidator({
  fqn: 'handler-test.NotEmpty',
  message: 'Must not be empty',
  check: (value) => (String(value).length > 0 ? undefined : {}),
});
const Upper = definePipe({
  fqn: 'handler-test.Upper',
  mode: 'beforeValidate',
  transform: (value) => (typeof value === 'string' ? value.toUpperCase() : value),
});
const Masked = definePipe({
  fqn: 'handler-test.Masked',
  mode: 'response',
  transform: () => '***',
});

class CreateOrderDto {
  @Field('leyyo.core.PlainText') @Upper() @NotEmpty() code!: string;
  @Field('leyyo.core.Integer') quantity!: number;
}

class OrderDto {
  @Field('leyyo.core.PlainText') code!: string;
  @Field('date') createdAt!: Date;
  @Field('List<leyyo.core.PlainText>') tags!: List<string>;
  @Field('leyyo.core.PlainText') @Masked() note!: string;
}

const TRACE = token<string>('handler-test.Trace');

@Controller()
class OrderController {
  @Post('/orders')
  @Input(CreateOrderDto)
  @Output(OrderDto)
  create(input: CreateOrderDto, ctx: HandlerContext): unknown {
    return {
      code: `${input.code}-${String(input.quantity)}-${ctx.find(TRACE) ?? 'none'}`,
      createdAt: new Date(Date.UTC(2026, 9, 25)),
      tags: ['a'],
      note: 'secret',
      password: 'never leaves',
    };
  }

  @Post('/raw')
  raw(input: unknown): unknown {
    return { echo: input };
  }

  @Post('/conflict')
  conflict(): never {
    throw new BaseError('Order is locked', { $code: 'handler-test.locked', $status: 409 });
  }

  @Post('/crash')
  crash(): never {
    throw new Error('db password is hunter2');
  }

  @Post('/wrong-output')
  @Output(OrderDto)
  wrongOutput(): unknown {
    return { code: 5 };
  }

  plain(): string {
    return 'not an endpoint';
  }
}

function plan(member: string, cls: AnyClass = OrderController) {
  return compileHandler(cls, member, { container: new Container({ classes: [cls] }) });
}

afterEach(() => {
  config.$testReset();
  logger.$testReset();
});

describe('[10.1] compiled handlers', () => {
  test('[10.1.1] runs input pipeline, handler, output whitelist, response pipes and serialization', async () => {
    const create = plan('create');
    assert.equal(create.context, 'http');
    testMatch.same(
      create.endpoints.map((e) => e.options),
      ['/orders'],
    );
    const result = await create.invoke({ code: 'ab', quantity: '3' }, (ctx) => {
      ctx.set(TRACE, 't1');
    });
    testMatch.like(result, {
      ok: true,
      durationKind: 'expected',
      body: {
        code: 'AB-3-t1',
        createdAt: '2026-10-25T00:00:00.000Z',
        tags: ['a'],
        note: '***',
      },
    });
  });

  test('[10.1.2] answers invalid input with a 422 that lists every problem', async () => {
    const result = await plan('create').invoke({ code: '', quantity: 'x' });
    assert.equal(result.ok, false);
    assert.equal(result.status, 422);
    assert.equal(result.body.name, 'leyyo.core.ValidationError');
    assert.equal(result.body.params['$code'], undefined);
    testMatch.same(
      result.body.items?.map((item: PublicError) => item.params['path']),
      ['$.code', '$.quantity'],
    );
  });

  test('[10.1.3] keeps 4xx errors and hides 5xx ones', async () => {
    const conflict = await plan('conflict').invoke(undefined);
    testMatch.like(conflict, {
      ok: false,
      status: 409,
      body: { message: 'Order is locked', params: { $code: 'handler-test.locked' } },
    });
    const crash = await plan('crash').invoke(undefined);
    testMatch.like(crash, { ok: false, status: 500, body: { message: 'Internal error' } });
    assert.ok(!JSON.stringify(crash.ok ? undefined : crash.body).includes('hunter2'));
  });

  test('[10.1.4] a result that does not fit @Output is a 500', async () => {
    const result = await plan('wrongOutput').invoke(undefined);
    testMatch.like(result, {
      ok: false,
      status: 500,
      body: { name: 'InternalError', params: {} },
    });
  });

  test('[10.1.5] without @Input the handler gets the raw input', async () => {
    testMatch.like(await plan('raw').invoke({ a: 1 }), {
      ok: true,
      body: { echo: { a: 1 } },
    });
  });

  test('[10.1.6] refuses what is not an endpoint of a matching host', () => {
    @Listener()
    class Mixed {
      @Post('/x') run(): void {
        // never called
      }
    }
    class NoHost {
      @Post('/y') run(): void {
        // never called
      }
    }
    assert.equal(
      testTool.codeOf(() => plan('missing')),
      'leyyo.core.handler.not-a-method',
    );
    assert.equal(
      testTool.codeOf(() => plan('plain')),
      'leyyo.core.handler.no-endpoint',
    );
    assert.equal(
      testTool.codeOf(() => plan('run', NoHost)),
      'leyyo.core.handler.no-host',
    );
    assert.equal(
      testTool.codeOf(() => plan('run', Mixed)),
      'leyyo.core.handler.wrong-host',
    );
  });

  test('[10.1.7] a dropped answer field is logged as output, a wrong answer names its @Output', async () => {
    const records = logger.$testCapture();
    class ReceiptDto {
      @Field('leyyo.core.Integer') total!: number;
    }
    @Controller()
    class ReceiptController {
      @Post('/receipts')
      @Output(ReceiptDto)
      create(): unknown {
        return { total: 3, secret: 'x' };
      }

      @Post('/wrong-receipts')
      @Output(ReceiptDto)
      wrong(): unknown {
        return { total: 'many' };
      }
    }
    testMatch.like(await plan('create', ReceiptController).invoke(undefined), {
      ok: true,
      body: { total: 3 },
    });
    const dropped = records.filter((r) => r.message.startsWith('undeclared '));
    testMatch.same(
      dropped.map((r) => [r.message, r.fields?.['keys']]),
      [['undeclared output fields were dropped', ['secret']]],
    );
    testMatch.like(await plan('wrong', ReceiptController).invoke(undefined), {
      ok: false,
      status: 500,
    });
    const failed = records.find((r) => r.error?.code === 'leyyo.core.handler.invalid-output');
    assert.equal(
      failed?.error?.message,
      'ReceiptController.wrong returned a value that does not match its @Output',
    );
  });
});

describe('[10.2] context and serialization', () => {
  test('[10.2.1] keeps typed values and tells when one is missing', () => {
    const ctx = new HandlerContext({ context: 'http', host: OrderController, member: 'x', raw: 1 });
    assert.equal(ctx.find(TRACE), undefined);
    assert.equal(
      testTool.codeOf(() => ctx.get(TRACE)),
      'leyyo.core.handler.missing-value',
    );
    ctx.set(TRACE, 'abc');
    assert.equal(ctx.get(TRACE), 'abc');
    assert.ok(ctx.elapsedMs >= 0);
  });

  test('[10.2.2] turns values into plain JSON-ready data and refuses cycles', () => {
    testMatch.same(
      serialize({
        big: 10n,
        map: new Map([['k', new Set([1, 2])]]),
        skip: undefined,
        when: new Date(Number.NaN),
        list: [undefined, () => 1],
      }),
      { big: '10', map: { k: [1, 2] }, when: null, list: [null, null] },
    );
    const loop: Record<string, unknown> = {};
    loop['self'] = loop;
    assert.throws(() => serialize(loop), { message: /Output has a circular reference/ });
  });
});

const USER = token<string>('handler-test.User');
const ROLES = token<readonly string[]>('handler-test.Roles');
const calls: string[] = [];

const identifyDef = defineEnricher({ fqn: 'handler-test.Identify', contexts: ['http'] });
const Identify = identifyDef.factory(() => identifyDef.decorate());
identifyDef.setCallback((ctx) => {
  const raw = ctx.raw as { user?: string; roles?: string[] } | undefined;
  calls.push('identify');
  ctx.set(USER, raw?.user ?? 'nobody');
  ctx.set(ROLES, raw?.roles ?? []);
});

const roleDef = defineCheck<readonly string[]>({
  fqn: 'handler-test.Role',
  contexts: ['http'],
  repeat: 'multiple',
  after: [Identify],
  failure: ForbiddenError,
});
const Role = roleDef.factory((...roles: string[]) => roleDef.decorate(roles));
roleDef.setCallback((ctx, roles) => {
  calls.push(`role ${roles.join('|')}`);
  return roles.some((r) => ctx.get(ROLES).includes(r));
});

/** The failure of `@OwnCode`: a 403 with its own message, set as a static default. */
class NotYoursError extends ForbiddenError {
  static override readonly defMessage: string = 'Not yours';
}

const ownCodeDef = defineCheck({
  fqn: 'handler-test.OwnCode',
  contexts: ['http'],
  stage: 'input',
  failure: NotYoursError,
});
const OwnCode = ownCodeDef.factory(() => ownCodeDef.decorate());
ownCodeDef.setCallback((ctx) => (ctx.input as CreateOrderDto).code === ctx.get(USER));

const traceDef = defineInterceptor<string>({
  fqn: 'handler-test.Trace',
  contexts: ['http', 'event'],
  repeat: 'multiple',
});
const Trace = traceDef.factory((label: string) => traceDef.decorate(label));
traceDef.setCallback(async (_ctx, label, call) => {
  calls.push(`> ${label}`);
  const result = await call();
  calls.push(`< ${label}`);
  return result;
});

const cronOnlyDef = defineCheck({
  fqn: 'handler-test.CronOnly',
  contexts: ['cron'],
  failure: ForbiddenError,
});
cronOnlyDef.setCallback(() => false);

@Controller()
@Identify()
@Trace('class')
class SecureController {
  @Post('/secure')
  @Role('admin', 'editor')
  @Role('active')
  @Trace('method')
  secure(_input: unknown, ctx: HandlerContext): unknown {
    calls.push('handler');
    return { user: ctx.get(USER) };
  }

  @Post('/own')
  @Input(CreateOrderDto)
  @OwnCode()
  own(input: CreateOrderDto): unknown {
    return { code: input.code };
  }

  @Post('/slow')
  @Timeout(20)
  slow(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 500).unref());
  }

  @Post('/measured')
  @Duration({ expectedMs: 1 })
  async measured(): Promise<string> {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return 'done';
  }
}

function securePlan(member: string, settings = new PipelineSettings()) {
  return compileHandler(SecureController, member, {
    container: new Container({ classes: [SecureController] }),
    pipeline: settings,
  });
}

describe('[10.3] middleware', () => {
  test('[10.3.1] runs app, class and method middleware in order, each kind at its stage', async () => {
    const settings = new PipelineSettings().use(traceDef, 'app').use(cronOnlyDef);
    const secure = securePlan('secure', settings);
    testMatch.same(
      secure.middleware.map((m) => `${m.scope} ${m.def.fqn}`),
      [
        'app handler-test.Trace',
        'class handler-test.Identify',
        'class handler-test.Trace',
        'method handler-test.Role',
        'method handler-test.Role',
        'method handler-test.Trace',
      ],
    );
    calls.length = 0;
    const result = await secure.invoke({ user: 'ann', roles: ['editor', 'active'] });
    testMatch.like(result, { ok: true, body: { user: 'ann' } });
    testMatch.same(calls, [
      'identify',
      'role admin|editor',
      'role active',
      '> app',
      '> class',
      '> method',
      'handler',
      '< method',
      '< class',
      '< app',
    ]);
  });

  test('[10.3.2] values of one check are or-ed, stacked checks are and-ed', async () => {
    const secure = securePlan('secure');
    assert.equal((await secure.invoke({ roles: ['admin', 'active'] })).ok, true);
    testMatch.like(await secure.invoke({ roles: ['admin'] }), {
      ok: false,
      status: 403,
      body: { name: 'leyyo.core.ForbiddenError', message: 'Forbidden' },
    });
    assert.equal((await secure.invoke({ roles: ['active'] })).ok, false);
  });

  test('[10.3.3] an input-stage check sees the validated DTO', async () => {
    const own = securePlan('own');
    assert.equal((await own.invoke({ user: 'AB', code: 'ab', quantity: 1 })).ok, true);
    testMatch.like(await own.invoke({ user: 'CD', code: 'ab', quantity: 1 }), {
      status: 403,
      body: { name: 'NotYoursError', message: 'Not yours' },
    });
    // Invalid input stops before the input-stage check.
    testMatch.like(await own.invoke({ user: 'AB', code: 'ab', quantity: 'x' }), {
      status: 422,
    });
  });

  test('[10.3.4] @Timeout ends a slow call with a 504', async () => {
    const slow = await securePlan('slow').invoke(undefined);
    testMatch.like(slow, { ok: false, status: 504 });
    assert.ok((slow.ok ? undefined : slow.error) instanceof HandlerTimeoutError);
  });

  test('[10.3.5] merges time limits and reports every call', async () => {
    const reports: DurationReport[] = [];
    const settings = new PipelineSettings().configure({
      durationLimits: { warnMs: 1000, errorMs: 5000 },
      onDuration: (report) => reports.push(report),
    });
    const measured = securePlan('measured', settings);
    testMatch.same(measured.durationLimits, { expectedMs: 1, warnMs: 1000, errorMs: 5000 });
    const result = await measured.invoke(undefined);
    assert.equal(result.durationKind, 'info');
    assert.equal(reports.length, 1);
    testMatch.like(reports[0], { context: 'http', target: 'SecureController.measured' });
    assert.equal(reports[0]?.kind, 'info');
  });

  test('[10.3.6] refuses middleware without a callback or of another context', () => {
    const noCallbackDef = defineCheck({
      fqn: 'handler-test.NoCallback',
      contexts: ['http'],
      failure: ForbiddenError,
    });
    const NoCallback = noCallbackDef.factory(() => noCallbackDef.decorate());
    const CronOnly = cronOnlyDef.factory(() => cronOnlyDef.decorate());
    @Controller()
    class Broken {
      @Post('/a') @NoCallback() a(): void {
        // never called
      }
      @Post('/b') @CronOnly() b(): void {
        // never called
      }
    }
    assert.equal(
      testTool.codeOf(() => plan('a', Broken)),
      'leyyo.core.middleware.no-callback',
    );
    assert.equal(
      testTool.codeOf(() => plan('b', Broken)),
      'leyyo.core.middleware.wrong-context',
    );
    assert.equal(
      testTool.codeOf(() => {
        roleDef.setCallback(() => true);
      }),
      'leyyo.core.middleware.callback-set',
    );
  });

  test('[10.3.7] a check can be called directly, as an if', async () => {
    const ctx = new HandlerContext({
      context: 'http',
      host: SecureController,
      member: 'x',
      raw: 1,
    });
    ctx.set(ROLES, ['admin']);
    assert.equal(await registry.get(Role).invoke(ctx, ['admin']), true);
    assert.equal(await registry.get(Role).invoke(ctx, ['root']), false);
  });

  test('[10.3.8] duration limits classify and must be ascending', () => {
    const limits = { expectedMs: 100, warnMs: 200, errorMs: 1000 };
    assert.equal(durationLimits.classify(50, limits), 'expected');
    assert.equal(durationLimits.classify(150, limits), 'info');
    assert.equal(durationLimits.classify(500, limits), 'warn');
    assert.equal(durationLimits.classify(1500, limits), 'error');
    assert.equal(durationLimits.classify(1500, {}), 'expected');
    assert.throws(
      () => {
        durationLimits.validate({ warnMs: 200, errorMs: 100 });
      },
      { message: /Duration limits must be positive and ascending/ },
    );
  });

  test('[10.3.9] tests can swap callbacks; a middleware without one cannot run', async () => {
    const swapDef = defineEnricher({ fqn: 'handler-test.Swap', contexts: ['http'] });
    const ctx = new HandlerContext({
      context: 'http',
      host: SecureController,
      member: 'x',
      raw: 1,
    });
    await assert.rejects(swapDef.invoke(ctx, undefined), { message: /has no callback/ });
    swapDef.$testSetCallback((c) => {
      c.set(USER, 'swapped');
    });
    await swapDef.invoke(ctx, undefined);
    assert.equal(ctx.get(USER), 'swapped');
    const settings = new PipelineSettings()
      .use(swapDef)
      .configure({ durationLimits: { warnMs: 5 } });
    settings.$testReset();
    testMatch.same(settings.middleware, []);
    testMatch.same(settings.durationLimits, {});
    assert.equal(settings.onDuration, undefined);
  });

  test('[10.3.10] @Timeout refuses a time Node cannot wait (above 2^31-1 ms)', () => {
    const decorate = (ms: number) => () => {
      class Slow {
        @Timeout(ms) run(): void {
          // never called
        }
      }
      return Slow;
    };
    assert.equal(testTool.codeOf(decorate(2_147_483_648)), 'leyyo.core.timeout.invalid');
    assert.equal(testTool.codeOf(decorate(1e12)), 'leyyo.core.timeout.invalid');
    assert.equal(testTool.codeOf(decorate(Number.POSITIVE_INFINITY)), 'leyyo.core.timeout.invalid');
    assert.equal(typeof decorate(2_147_483_647)(), 'function');
  });
});

describe('[10.4] streams', () => {
  const LINE = token<string>('handler-test.StreamLine');

  class LineDto {
    @Field('leyyo.core.PlainText') @Masked() secret!: string;
    @Field('leyyo.core.Integer') n!: number;
  }

  @Controller()
  class StreamController {
    @Post('/lines')
    @Output(LineDto)
    async *lines(): AsyncGenerator<LineDto> {
      for (let n = 1; n <= 3; n++) {
        await Promise.resolve();
        yield Object.assign(new LineDto(), { secret: `s${String(n)}`, n, extra: asl.find(LINE) });
      }
    }

    @Post('/context')
    async *context(): AsyncGenerator {
      for (let n = 0; n < 2; n++) {
        await Promise.resolve();
        yield { line: asl.find(LINE), name: callHandler.name };
      }
    }

    @Post('/broken')
    async *broken(): AsyncGenerator<{ readonly n: number }> {
      await Promise.resolve();
      yield { n: 1 };
      throw new ForbiddenError();
    }
  }

  const planOf = (member: string) =>
    compileHandler(StreamController, member, {
      container: new Container({ classes: [StreamController] }),
      pipeline: new PipelineSettings(),
    });
  const read = async (stream: AsyncIterable<unknown> | undefined): Promise<unknown[]> => {
    const items: unknown[] = [];
    for await (const item of stream ?? []) {
      items.push(item);
    }
    return items;
  };

  test('[10.4.1] an async iterable becomes a stream of items, each through the output pipeline', async () => {
    const result = await planOf('lines').invoke(undefined, (ctx) => {
      ctx.set(LINE, 'from-call');
    });
    testMatch.like(result, { ok: true, body: undefined });
    const items = await read(result.ok ? result.stream : undefined);
    testMatch.same(items, [
      { secret: '***', n: 1 },
      { secret: '***', n: 2 },
      { secret: '***', n: 3 },
    ]);
  });

  test('[10.4.2] each step runs in the call context; the call ends with its stream', async () => {
    const reports: DurationReport[] = [];
    const pipeline = new PipelineSettings();
    pipeline.configure({ onDuration: (report) => reports.push(report) });
    const plan = compileHandler(StreamController, 'context', {
      container: new Container({ classes: [StreamController] }),
      pipeline,
    });
    const result = await plan.invoke(undefined, (ctx) => {
      ctx.set(LINE, 'kept');
    });
    assert.equal(reports.length, 0);
    const items = await read(result.ok ? result.stream : undefined);
    testMatch.same(items, [
      { line: 'kept', name: 'StreamController.context' },
      { line: 'kept', name: 'StreamController.context' },
    ]);
    assert.equal(reports.length, 1);
  });

  test('[10.4.3] a failing item ends the stream with a BaseError', async () => {
    const result = await planOf('broken').invoke(undefined);
    const items: unknown[] = [];
    let error: unknown;
    try {
      for await (const item of (result.ok ? result.stream : undefined) ?? []) {
        items.push(item);
      }
    } catch (e) {
      error = e;
    }
    testMatch.same(items, [{ n: 1 }]);
    assert.ok(error instanceof ForbiddenError);
  });

  test('[10.4.4] a throwing onDuration is logged; the call still answers and releases', async () => {
    const pipeline = new PipelineSettings();
    pipeline.configure({
      onDuration: () => {
        throw new BaseError('report broke');
      },
    });
    @Controller()
    class Plain {
      @Post('/plain')
      plain(): string {
        return 'answer';
      }
    }
    const records = logger.$testCapture();
    const plan = compileHandler(Plain, 'plain', {
      container: new Container({ classes: [Plain] }),
      pipeline,
    });
    testMatch.like(await plan.invoke(undefined), { ok: true, body: 'answer' });
    const result = await compileHandler(StreamController, 'lines', {
      container: new Container({ classes: [StreamController] }),
      pipeline,
    }).invoke(undefined);
    assert.equal((await read(result.ok ? result.stream : undefined)).length, 3);
    assert.equal(records.filter((r) => r.message === 'onDuration failed').length, 2);
    assert.equal(
      records.some((r) => r.message === 'onDuration failed'),
      true,
    );
  });

  test('[10.4.5] a reader that stops early stops the source first', async () => {
    let isClosed = false;
    @Controller()
    class Closing {
      @Post('/closing')
      async *closing(): AsyncGenerator<number> {
        try {
          await Promise.resolve();
          yield 1;
          yield 2;
        } finally {
          isClosed = true;
        }
      }
    }
    const result = await compileHandler(Closing, 'closing', {
      container: new Container({ classes: [Closing] }),
      pipeline: new PipelineSettings(),
    }).invoke(undefined);
    for await (const item of (result.ok ? result.stream : undefined) ?? []) {
      assert.equal(item, 1);
      break;
    }
    assert.equal(isClosed, true);
    // Never answered (the reader is gone), so it carries no status.
    assert.equal(new StreamStoppedError().params['$status'], undefined);
  });

  test('[10.4.6] a reader that stops early is logged at debug, never as a failure of the service', async () => {
    const records = logger.$testCapture();
    config.load({
      sources: [
        {
          name: 'env',
          keys: () => ['LOG_LEVEL'],
          get: (key) => (key === 'LOG_LEVEL' ? 'debug' : undefined),
        },
      ],
    });
    const result = await planOf('lines').invoke(undefined);
    for await (const item of (result.ok ? result.stream : undefined) ?? []) {
      testMatch.like(item, { n: 1 });
      break;
    }
    const ends = records.filter(
      (r) => r.message === 'handler failed' || r.message === 'handler refused the call',
    );
    testMatch.same(
      ends.map((r) => `${r.level} ${r.message} ${r.error?.name ?? ''}`),
      ['debug handler refused the call StreamStoppedError'],
    );
  });

  test('[10.4.7] a source that does not stop when the reader stops is left after a second; the stream ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const records = logger.$testCapture();
      let isAsked = false;
      @Controller()
      class Stuck {
        @Post('/stuck')
        stuck(): AsyncIterable<number> {
          return {
            [Symbol.asyncIterator]: (): AsyncIterator<number> => ({
              next: () => Promise.resolve({ done: false, value: 1 }),
              // Ignores the stop: busy in an await that never ends.
              return: () => {
                isAsked = true;
                return new Promise<IteratorResult<number>>(() => undefined);
              },
            }),
          };
        }
      }
      const result = await compileHandler(Stuck, 'stuck', {
        container: new Container({ classes: [Stuck] }),
        pipeline: new PipelineSettings(),
      }).invoke(undefined);
      const read = (async () => {
        for await (const item of (result.ok ? result.stream : undefined) ?? []) {
          assert.equal(item, 1);
          break;
        }
      })();
      await vi.advanceTimersByTimeAsync(1000);
      await read;
      assert.equal(isAsked, true);
      assert.ok(
        records.some(
          (r) =>
            r.level === 'warn' &&
            r.message === 'a stream source did not stop in time; the stream ended without it',
        ),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('[10.5] bytes in the output', () => {
  test('[10.5.1] serialize keeps a Uint8Array and a Buffer as they are, also inside an object', () => {
    const bytes = new Uint8Array([1, 2, 3]);
    assert.equal(serialize(bytes), bytes);
    const buffer = Buffer.from('pdf');
    testMatch.same(serialize({ file: buffer }), { file: buffer });
  });
});

describe('[10.6] signatures from types.json', () => {
  test('[10.6.1] a handler without @Input takes its input type from its recorded signature', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-signature-'));
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: { 'handlertest.CreateLine': { fields: { quantity: { type: 'number' } } } },
        handlers: { 'handler-test.LineController.create': { input: 'handlertest.CreateLine' } },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    try {
      @Controller()
      @FqnOfSignature('handler-test.LineController')
      class LineController {
        @Post('/lines')
        create(input: { quantity: number }): number {
          return input.quantity * 2;
        }
      }
      const handler = plan('create', LineController);
      testMatch.like(await handler.invoke({ quantity: '4', other: 1 }), { ok: true, body: 8 });
      assert.equal(handler.input?.kind, 'ref');
    } finally {
      packageAssets.$testReset();
      typeRecords.$testReset();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('[10.6.2] a controller that overrides a recorded method finds the signature of its parent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-signature-'));
    onTestFinished(() => {
      packageAssets.$testReset();
      typeRecords.$testReset();
      rmSync(dir, { recursive: true, force: true });
    });
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: {
          'handlertest.CountLine': { fields: { quantity: { type: 'leyyo.core.Integer' } } },
        },
        handlers: { 'handler-test.CountApi.count': { input: 'handlertest.CountLine' } },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    @FqnOfSignature('handler-test.CountApi')
    class CountApi {
      @Post('/counts')
      count(input: { quantity: number }): number {
        return input.quantity;
      }
    }
    @Controller()
    @FqnOfSignature('handler-test.CountController')
    class CountController extends CountApi {
      override count(input: { quantity: number }): number {
        return input.quantity + 1;
      }
    }
    const handler = plan('count', CountController);
    testMatch.like(await handler.invoke({ quantity: '4' }), { ok: true, body: 5 });
    testMatch.like(handler.input, { kind: 'ref', name: 'handlertest.CountLine' });
  });

  test('[10.6.3] an answer typed by the recorded signature names its return type, not an @Output', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-signature-'));
    onTestFinished(() => {
      packageAssets.$testReset();
      typeRecords.$testReset();
      rmSync(dir, { recursive: true, force: true });
    });
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: {
          'handlertest.Stock': { fields: { quantity: { type: 'leyyo.core.Integer' } } },
        },
        handlers: {
          'handler-test.StockController.get': { output: 'handlertest.Stock' },
          'handler-test.StockController.wrong': { output: 'handlertest.Stock' },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    @Controller()
    @FqnOfSignature('handler-test.StockController')
    class StockController {
      @Post('/stock')
      get(): { quantity: number } {
        return { quantity: 2 };
      }

      @Post('/wrong-stock')
      wrong(): { quantity: number } {
        return { quantity: -2.5 };
      }
    }
    const records = logger.$testCapture();
    testMatch.like(await plan('get', StockController).invoke(undefined), {
      ok: true,
      body: { quantity: 2 },
    });
    testMatch.like(await plan('wrong', StockController).invoke(undefined), {
      ok: false,
      status: 500,
    });
    const failed = records.find((r) => r.error?.code === 'leyyo.core.handler.invalid-output');
    assert.equal(
      failed?.error?.message,
      'handler-test.StockController.wrong returned a value that does not match its return type',
    );
    testMatch.like(failed.error.params, {
      hint: "The handler's return value is cast to the return type of its signature (types.json); fields not in it are dropped and a field of another type is refused.",
    });
  });
});

describe('[10.7] time limits of the messaging areas', () => {
  test('[10.7.1] the grace is 5 % of the timeout, at least a second', () => {
    testMatch.same(
      [timeLimits.graceOf(0), timeLimits.graceOf(10_000), timeLimits.graceOf(60_000)],
      [1000, 1000, 3000],
    );
  });

  test('[10.7.2] outlasts tells whether the work was still running when the time ran out', async () => {
    assert.equal(await timeLimits.outlasts(Promise.resolve('done'), 50), false);
    assert.equal(await timeLimits.outlasts(Promise.reject(new TypeError('failed')), 50), false);
    assert.equal(await timeLimits.outlasts(new Promise(() => undefined), 5), true);
  });
});

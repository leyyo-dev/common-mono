import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import type { List } from '@leyyo/core';
import {
  Exclude,
  transform,
  callSignal,
  ErrorDef,
  ServiceUnavailableError,
  HIDDEN_ERROR_NAME,
  timeLimits,
  asl,
  BaseError,
  DeveloperError,
  lazyRef,
  config,
  logger,
  StreamStoppedError,
  callHandler,
  ForbiddenError,
  UnauthorizedError,
  ConflictError,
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
  generic,
  HandlerContext,
  Input,
  Output,
  NoInput,
  ServerSet,
  RawInput,
  RawOutput,
  TYPED_BY_SCHEMA_TAG,
  ANSWERS_RESULT_TAG,
  ANSWERS_STEPS_TAG,
  serialize,
  token,
  type AnyClass,
  type PublicError,
  Fqn as FqnOfSignature,
  packageAssets,
  typeRecords,
  Inject,
  Injectable,
  type CallScoped,
  fieldGuard,
  Fqn,
  inputWriteMarks,
  FIELD_ISSUES,
  FieldIssueList,
  developerWarnings,
  UnprocessableContentError,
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
  @Field('leyyo.core.PlainText')
  @Upper()
  @NotEmpty()
  code!: string;
  @Field('leyyo.core.Integer')
  quantity!: number;
}

@FqnOfSignature('handlertest.BasketLineDto')
class BasketLineDto {
  @Field('leyyo.core.PlainText')
  code!: string;
  @Field('leyyo.core.Integer')
  quantity!: number;
}

class BasketDto {
  @Field('List<handlertest.BasketLineDto>')
  lines!: BasketLineDto[];
  @Field('leyyo.core.PlainText')
  coupon!: string;
}

@ErrorDef({ fqn: 'handler-test.OutOfStockError', message: 'Not enough {{code}} in stock' })
class OutOfStockError extends UnprocessableContentError {}

@ErrorDef({ fqn: 'handler-test.ExpiredCouponError', message: 'The coupon has expired' })
class ExpiredCouponError extends UnprocessableContentError {}

class OrderDto {
  @Field('leyyo.core.PlainText')
  code!: string;
  @Field('date')
  createdAt!: Date;
  @Field('List<leyyo.core.PlainText>')
  tags!: List<string>;
  @Field('leyyo.core.PlainText')
  @Masked()
  note!: string;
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
  @RawInput()
  @RawOutput()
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

describe('compiled handlers', () => {
  test('[common-t625] runs input pipeline, handler, output whitelist, response pipes and serialization', async () => {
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

  test('[common-t1951] a call that only checks runs the input pipeline and never the handler', async () => {
    const only = (ctx: HandlerContext): void => {
      ctx.$leyyo.validateOnly();
    };
    const valid = await plan('create').invoke({ code: 'ab', quantity: '3' }, only);
    testMatch.like(valid, { ok: true, body: undefined });
    // The handler of `crash` throws; a call that only checks never reaches it.
    assert.equal((await plan('crash').invoke(undefined, only)).ok, true);
    const invalid = await plan('create').invoke({ code: '', quantity: 'x' }, only);
    assert.equal(invalid.ok, false);
    assert.equal(invalid.status, 422);
    testMatch.same(
      invalid.body.items?.map((item: PublicError) => item.params['path']),
      ['$.code', '$.quantity'],
    );
  });

  test('[common-t626] answers invalid input with a 422 that lists every problem', async () => {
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

  test('[common-t627] keeps 4xx errors and hides 5xx ones', async () => {
    const conflict = await plan('conflict').invoke(undefined);
    testMatch.like(conflict, {
      ok: false,
      status: 409,
      body: { message: 'Order is locked' },
    });
    assert.equal(conflict.ok ? undefined : conflict.body.params['$code'], undefined);
    const crash = await plan('crash').invoke(undefined);
    testMatch.like(crash, { ok: false, status: 500, body: { message: 'Internal error' } });
    assert.ok(!JSON.stringify(crash.ok ? undefined : crash.body).includes('hunter2'));
  });

  test('[common-t628] a result that does not fit @Output is a 500', async () => {
    const result = await plan('wrongOutput').invoke(undefined);
    testMatch.like(result, {
      ok: false,
      status: 500,
      body: { name: HIDDEN_ERROR_NAME, params: {} },
    });
  });

  test('[common-t629] with @RawInput the handler gets the raw input', async () => {
    testMatch.like(await plan('raw').invoke({ a: 1 }), {
      ok: true,
      body: { echo: { a: 1 } },
    });
  });

  test('[common-t630] refuses what is not an endpoint of a matching host', () => {
    @Listener()
    class Mixed {
      @Post('/x')
      run(): void {
        // never called
      }
    }
    class NoHost {
      @Post('/y')
      run(): void {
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

  test('[common-t631] a dropped answer field is logged as output, a wrong answer names its @Output', async () => {
    const records = logger.$testCapture();
    class ReceiptDto {
      @Field('leyyo.core.Integer')
      total!: number;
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
      dropped.map((r) => [r.message, r.fields?.['keys'], r.fields?.['key']]),
      [['undeclared output fields were dropped', ['secret'], 'leyyo.core.dto.output.dropped']],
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

  test('[common-t1877] the fix of a wrong answer says why a value failed, not only its kind', async () => {
    const records = logger.$testCapture();
    // Lists nested past the depth limit (64): the kind alone ("got array") hides why.
    const levels = 70;
    let nested: unknown = 1;
    for (let level = 0; level < levels; level++) {
      nested = [nested];
    }
    class TallyDto {
      @Field(`leyyo.core.Integer${'[]'.repeat(levels)}`)
      total!: unknown;
    }
    @Controller()
    class TallyController {
      @Post('/tallies')
      @Output(TallyDto)
      wrong(): unknown {
        return { total: nested };
      }
    }
    testMatch.like(await plan('wrong', TallyController).invoke(undefined), {
      ok: false,
      status: 500,
    });
    const failed = records.find((r) => r.error?.code === 'leyyo.core.handler.invalid-output');
    const params = failed?.error?.params ?? {};
    const mismatches = params['mismatches'] as string[] | undefined;
    assert.equal(mismatches?.length, 1);
    assert.match(mismatches[0] ?? '', /got array \(deeper than 64 levels\)$/);
    assert.match(String(params['fix']), /\(deeper than 64 levels\)/);
  });

  test('[common-t1885] a typed output that meets a circular value names the cycle, not a type mismatch', async () => {
    class ShopDto {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field(lazyRef(() => BikeDto))
      bike!: unknown;
    }
    class BikeDto {
      @Field(lazyRef(() => ShopDto))
      shop!: unknown;
    }
    @Controller()
    class ShopController {
      @Post('/shops')
      @Output(ShopDto)
      loop(): unknown {
        const shop: Record<string, unknown> = { name: 'Moda' };
        shop['bike'] = { shop };
        return shop;
      }
    }
    const result = await plan('loop', ShopController).invoke(undefined);
    testMatch.like(result, { ok: false, status: 500 });
    const error = (result as { error?: unknown }).error;
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.handler.circular-output');
    testMatch.like(error.params, { path: '$.bike.shop', target: '$' });
  });

  test('[common-t1655] an answer keeps the server-set fields, also nested in a list; an input drops them', async () => {
    class TicketDto {
      @Field('leyyo.core.PlainText | undefined')
      @ServerSet()
      id: string | undefined;
      @Field('leyyo.core.PlainText')
      title!: string;
    }
    class BoardDto {
      @Field('leyyo.core.PlainText | undefined')
      @ServerSet()
      id: string | undefined;
      @Field(generic('List', TicketDto))
      tickets!: TicketDto[];
    }
    let received: unknown;
    @Controller()
    class BoardController {
      @Post('/boards')
      @Input(BoardDto)
      @Output(BoardDto)
      create(board: BoardDto): unknown {
        received = board;
        return { id: 'b-1', tickets: [{ id: 't-1', title: board.tickets[0]?.title }] };
      }
    }
    const result = await plan('create', BoardController).invoke({
      id: 'forged',
      tickets: [{ id: 'forged', title: 'first' }],
    });
    testMatch.like(result, {
      ok: true,
      body: { id: 'b-1', tickets: [{ id: 't-1', title: 'first' }] },
    });
    // The caller's ids never reach the handler.
    assert.equal((received as BoardDto).id, undefined);
    assert.equal((received as BoardDto).tickets[0]?.id, undefined);
  });
});

describe('context and serialization', () => {
  test('[common-t632] keeps typed values and tells when one is missing', () => {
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

  test('[common-t633] turns values into plain JSON-ready data and refuses cycles', () => {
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
    // The error names both ends of the circle.
    const shop: Record<string, unknown> = { bikes: [] };
    (shop['bikes'] as unknown[]).push({ name: 'gravel', shop });
    assert.throws(
      () => serialize({ shop }),
      (e: unknown) =>
        e instanceof DeveloperError &&
        e.params['path'] === '$.shop.bikes[0].shop' &&
        e.params['target'] === '$.shop',
    );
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
  @RawInput()
  @RawOutput()
  secure(_input: unknown, ctx: HandlerContext): unknown {
    calls.push('handler');
    return { user: ctx.get(USER) };
  }

  @Post('/own')
  @Input(CreateOrderDto)
  @OwnCode()
  @RawOutput()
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
  @RawOutput()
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

describe('middleware', () => {
  test('[common-t634] runs app, class and method middleware in order, each kind at its stage', async () => {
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

  test('[common-t635] values of one check are or-ed, stacked checks are and-ed', async () => {
    const secure = securePlan('secure');
    assert.equal((await secure.invoke({ roles: ['admin', 'active'] })).ok, true);
    testMatch.like(await secure.invoke({ roles: ['admin'] }), {
      ok: false,
      status: 403,
      body: { name: 'leyyo.core.ForbiddenError', message: 'Forbidden' },
    });
    assert.equal((await secure.invoke({ roles: ['active'] })).ok, false);
  });

  test('[common-t636] an input-stage check sees the validated DTO', async () => {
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

  test('[common-t1931] an input-stage enricher fetches by the DTO once; input checks report field errors as one 422', async () => {
    const fetched: string[][] = [];
    const STOCK = token<ReadonlyMap<string, number>>('handler-test.Stock');
    const stockDef = defineEnricher({
      fqn: 'handler-test.Stock',
      contexts: ['http'],
      stage: 'input',
    });
    const Stock = stockDef.factory(() => stockDef.decorate());
    stockDef.setCallback((ctx) => {
      const lines = (ctx.input as BasketDto).lines;
      fetched.push(lines.map((l) => l.code));
      ctx.set(STOCK, new Map(lines.map((l) => [l.code, l.code === 'GONE' ? 0 : 9])));
    });
    const inStockDef = defineCheck({
      fqn: 'handler-test.InStock',
      contexts: ['http'],
      stage: 'input',
      after: [Stock],
      failure: ForbiddenError,
    });
    const InStock = inStockDef.factory(() => inStockDef.decorate());
    inStockDef.setCallback((ctx) => {
      const issues = ctx.get(FIELD_ISSUES);
      (ctx.input as BasketDto).lines.forEach((line, index) => {
        if ((ctx.get(STOCK).get(line.code) ?? 0) < line.quantity) {
          issues.add(
            `$.lines[${String(index)}].quantity`,
            new OutOfStockError({ code: line.code }),
          );
        }
      });
      return true;
    });
    const couponDef = defineCheck({
      fqn: 'handler-test.Coupon',
      contexts: ['http'],
      stage: 'input',
      failure: ForbiddenError,
    });
    const Coupon = couponDef.factory(() => couponDef.decorate());
    couponDef.setCallback((ctx) => {
      if ((ctx.input as BasketDto).coupon === 'OLD') {
        ctx.get(FIELD_ISSUES).add('coupon', new ExpiredCouponError());
      }
      return true;
    });
    @Controller()
    class BasketController {
      @Post('/basket')
      @Input(BasketDto)
      @Stock()
      @InStock()
      @Coupon()
      @RawOutput()
      order(): unknown {
        calls.push('order');
        return { ok: true };
      }
    }
    const plan = compileHandler(BasketController, 'order', {
      container: new Container({ classes: [BasketController] }),
    });
    calls.length = 0;
    const lines = [
      { code: 'PEN', quantity: 2 },
      { code: 'GONE', quantity: 1 },
    ];
    const answer = await plan.invoke({ lines, coupon: 'OLD' });
    testMatch.like(answer, { ok: false, status: 422 });
    const error = answer.ok ? undefined : answer.error;
    assert.equal(error?.name, 'ValidationError');
    testMatch.same(
      (error as unknown as { leaves: BaseError[] }).leaves.map((e) => [e.name, e.params['path']]),
      [
        ['OutOfStockError', '$.lines[1].quantity'],
        ['ExpiredCouponError', '$.coupon'],
      ],
    );
    testMatch.same(fetched, [['PEN', 'GONE']]);
    testMatch.same(calls, []);
    assert.equal((await plan.invoke({ lines: [lines[0]], coupon: 'NEW' })).ok, true);
    testMatch.same(calls, ['order']);
  });

  test('[common-t1932] FieldIssueList takes field names and JSON paths, sees fields below a path and refuses other paths', () => {
    const issues = new FieldIssueList();
    assert.ok(issues.isEmpty);
    issues.add('coupon', new ExpiredCouponError());
    issues.add('$.lines[0].quantity', new OutOfStockError({ code: 'PEN' }));
    assert.ok(!issues.isEmpty);
    assert.ok(issues.has('$.coupon'));
    assert.ok(issues.has('lines'));
    assert.ok(!issues.has('$.line'));
    assert.throws(
      () => {
        issues.add('$coupon', new ExpiredCouponError());
      },
      testMatch.error({ code: 'leyyo.core.issues.invalid-path' }),
    );
    assert.throws(
      () => {
        issues.throwIfAny(() => ({ type: 'BasketDto' }));
      },
      (e: unknown) =>
        e instanceof BaseError && e.name === 'ValidationError' && e.params['type'] === 'BasketDto',
    );
  });

  test('[common-t1933] a route without input-stage middleware sets no field issues', async () => {
    const seen: boolean[] = [];
    @Controller()
    class PlainController {
      @Post('/plain')
      @RawInput()
      @RawOutput()
      plain(_input: unknown, ctx: HandlerContext): unknown {
        seen.push(ctx.find(FIELD_ISSUES) !== undefined);
        return 1;
      }
    }
    const plan = compileHandler(PlainController, 'plain', {
      container: new Container({ classes: [PlainController] }),
    });
    assert.equal((await plan.invoke(undefined)).ok, true);
    testMatch.same(seen, [false]);
  });

  test('[common-t637] @Timeout ends a slow call with a 504', async () => {
    const slow = await securePlan('slow').invoke(undefined);
    testMatch.like(slow, { ok: false, status: 504 });
    assert.ok((slow.ok ? undefined : slow.error) instanceof HandlerTimeoutError);
  });

  test('[common-t638] merges time limits and reports every call', async () => {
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

  test('[common-t639] refuses middleware without a callback or of another context', () => {
    const noCallbackDef = defineCheck({
      fqn: 'handler-test.NoCallback',
      contexts: ['http'],
      failure: ForbiddenError,
    });
    const NoCallback = noCallbackDef.factory(() => noCallbackDef.decorate());
    const CronOnly = cronOnlyDef.factory(() => cronOnlyDef.decorate());
    @Controller()
    class Broken {
      @Post('/a')
      @NoCallback()
      a(): void {
        // never called
      }
      @Post('/b')
      @CronOnly()
      b(): void {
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

  test('[common-t640] a check can be called directly, as an if', async () => {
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

  test('[common-t641] duration limits classify and must be ascending', () => {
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

  test('[common-t642] tests can swap callbacks; a middleware without one cannot run', async () => {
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

  test('[common-t643] @Timeout refuses a time Node cannot wait (above 2^31-1 ms)', () => {
    const decorate = (ms: number) => () => {
      class Slow {
        @Timeout(ms)
        run(): void {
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

  test("[common-t644] class middleware of a parent wraps its subclass's; assigned ones run after the written ones, in assign order (common-148)", async () => {
    @Trace('parent 1')
    @Trace('parent 2')
    class BaseController {}
    @Controller()
    @Trace('child 1')
    @Trace('child 2')
    class ChildController extends BaseController {
      @Post('/child')
      @Output('undefined')
      run(): void {
        calls.push('handler');
      }
    }
    registry.assign(ChildController, traceDef, 'assigned 1');
    registry.assign(ChildController, traceDef, 'assigned 2');
    const child = plan('run', ChildController);
    testMatch.same(
      child.middleware.map((m) => m.options),
      ['parent 1', 'parent 2', 'child 1', 'child 2', 'assigned 1', 'assigned 2'],
    );
    calls.length = 0;
    await child.invoke(undefined);
    testMatch.same(calls.slice(0, 7), [
      '> parent 1',
      '> parent 2',
      '> child 1',
      '> child 2',
      '> assigned 1',
      '> assigned 2',
      'handler',
    ]);
  });

  test('[common-t2015] the middleware read of a class is kept per class but read again after the registry changed (server-533)', () => {
    @Controller()
    @Trace('class')
    class KeptController {
      @Post('/one')
      @Output('undefined')
      one(): void {
        calls.push('one');
      }
      @Post('/two')
      @Output('undefined')
      @Trace('two')
      two(): void {
        calls.push('two');
      }
    }
    testMatch.same(
      plan('one', KeptController).middleware.map((m) => m.options),
      ['class'],
    );
    testMatch.same(
      plan('two', KeptController).middleware.map((m) => m.options),
      ['class', 'two'],
    );
    registry.assign(KeptController, traceDef, 'assigned');
    testMatch.same(
      plan('one', KeptController).middleware.map((m) => m.options),
      ['class', 'assigned'],
    );
  });

  test('[common-t2018] without call interceptors the handler runs directly: its result and its error reach the caller', async () => {
    @Controller()
    class DirectController {
      @Post('/ok')
      @Output('leyyo.core.Integer')
      ok(): number {
        return 7;
      }
      @Post('/fail')
      @Output('undefined')
      fail(): void {
        throw new OutOfStockError('direct');
      }
    }
    const ok = plan('ok', DirectController);
    assert.equal(ok.middleware.length, 0);
    testMatch.like(await ok.invoke(undefined), { ok: true, body: 7 });
    testMatch.like(await plan('fail', DirectController).invoke(undefined), {
      ok: false,
      status: 422,
      body: { name: 'handler-test.OutOfStockError', message: 'direct' },
    });
  });
});

describe('streams', () => {
  const LINE = token<string>('handler-test.StreamLine');

  class LineDto {
    @Field('leyyo.core.PlainText')
    @Masked()
    secret!: string;
    @Field('leyyo.core.Integer')
    n!: number;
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
    @RawOutput()
    async *context(): AsyncGenerator {
      for (let n = 0; n < 2; n++) {
        await Promise.resolve();
        yield { line: asl.find(LINE), name: callHandler.name };
      }
    }

    @Post('/broken')
    @RawOutput()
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

  test('[common-t645] an async iterable becomes a stream of items, each through the output pipeline', async () => {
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

  test('[common-t646] each step runs in the call context; the call ends with its stream', async () => {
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

  test('[common-t647] a failing item ends the stream with a BaseError', async () => {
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

  test('[common-t648] a throwing onDuration is logged; the call still answers and releases', async () => {
    const pipeline = new PipelineSettings();
    pipeline.configure({
      onDuration: () => {
        throw new BaseError('report broke');
      },
    });
    @Controller()
    class Plain {
      @Post('/plain')
      @RawOutput()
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

  test('[common-t649] a reader that stops early stops the source first', async () => {
    let isClosed = false;
    @Controller()
    class Closing {
      @Post('/closing')
      @RawOutput()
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

  test('[common-t2179] a reader that leaves before its first read closes the source', async () => {
    const file = Readable.from(['a', 'b']);
    const web = { isCanceled: false };
    const body = new ReadableStream({
      cancel: () => {
        web.isCanceled = true;
      },
    });
    @Controller()
    class Files {
      @Post('/node')
      @RawOutput()
      node(): AsyncIterable<unknown> {
        return file;
      }
      @Post('/web')
      @RawOutput()
      web(): AsyncIterable<unknown> {
        return body;
      }
    }
    for (const member of ['node', 'web']) {
      const result = await compileHandler(Files, member, {
        container: new Container({ classes: [Files] }),
        pipeline: new PipelineSettings(),
      }).invoke(undefined);
      assert.ok(result.ok && result.stream !== undefined);
      await result.stream[Symbol.asyncIterator]().return?.();
    }
    assert.equal(file.destroyed, true);
    assert.equal(web.isCanceled, true);
  });

  test('[common-t650] a reader that stops early is logged at debug, never as a failure of the service', async () => {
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
      ['debug handler refused the call leyyo.core.StreamStoppedError'],
    );
  });

  test('[common-t1915] a refusal made on purpose is logged at warn without its stack; another 503 stays a failure', async () => {
    const records = logger.$testCapture();
    @ErrorDef({ fqn: 'velo.shop.ShopClosedError', isRefusal: true })
    class ShopClosedError extends ServiceUnavailableError {}
    class StockGoneError extends ServiceUnavailableError {}
    @Controller()
    class Shop {
      @Post('/closed')
      @RawOutput()
      closed(): void {
        throw new ShopClosedError('the shop is closed');
      }
      @Post('/gone')
      @RawOutput()
      gone(): void {
        throw new StockGoneError('the stock service is gone');
      }
    }
    const options = {
      container: new Container({ classes: [Shop] }),
      pipeline: new PipelineSettings(),
    };
    assert.equal((await compileHandler(Shop, 'closed', options).invoke(undefined)).ok, false);
    assert.equal((await compileHandler(Shop, 'gone', options).invoke(undefined)).ok, false);
    const ends = records.filter(
      (r) => r.message === 'handler failed' || r.message === 'handler refused the call',
    );
    testMatch.same(
      ends.map((r) => [r.level, r.message, r.error === undefined]),
      [
        ['warn', 'handler refused the call', true],
        ['error', 'handler failed', false],
      ],
    );
    testMatch.like(ends[0]?.fields, {
      status: 503,
      error: 'velo.shop.ShopClosedError',
      reason: 'the shop is closed',
    });
    // A subclass keeps the mark.
    class ShopClosedForStockError extends ShopClosedError {}
    assert.equal(ShopClosedForStockError.isRefusal, true);
    assert.equal(StockGoneError.isRefusal, undefined);
  });

  test('[common-t651] a source that does not stop when the reader stops is left after a second; the stream ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const records = logger.$testCapture();
      let isAsked = false;
      @Controller()
      class Stuck {
        @Post('/stuck')
        @RawOutput()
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

describe('bytes in the output', () => {
  test('[common-t652] serialize keeps a Uint8Array and a Buffer as they are, also inside an object', () => {
    const bytes = new Uint8Array([1, 2, 3]);
    assert.equal(serialize(bytes), bytes);
    const buffer = Buffer.from('pdf');
    testMatch.same(serialize({ file: buffer }), { file: buffer });
  });

  test('[common-t1461] a stream of a route that answers its result passes its bytes as they are; others take the pipeline', async () => {
    // A file streamed by a download decorator: its chunks are bytes, never items to shape.
    const fileDef = defineInterceptor({
      fqn: 'handler-test.StreamedFile',
      contexts: ['http'],
      tags: [ANSWERS_RESULT_TAG],
    });
    const StreamedFile = fileDef.factory(() => fileDef.decorate());
    fileDef.setCallback((_ctx, _options, call) => call());
    const chunk = Buffer.from('chunk');
    @Controller()
    class ChunkController {
      @Post('/file')
      @StreamedFile()
      @Output(CreateOrderDto)
      async *file(): AsyncGenerator {
        await Promise.resolve();
        yield chunk;
        yield { code: 'A', quantity: 1, extra: 'dropped' };
      }

      @Post('/plain')
      @Output(CreateOrderDto)
      async *plain(): AsyncGenerator {
        await Promise.resolve();
        yield chunk;
      }
    }
    const items: unknown[] = [];
    const file = await plan('file', ChunkController).invoke(undefined);
    for await (const item of (file.ok ? file.stream : undefined) ?? []) {
      items.push(item);
    }
    assert.equal(items[0], chunk);
    testMatch.same(items[1], { code: 'A', quantity: 1 });
    // Without the tag the bytes take the pipeline like any item: they are no CreateOrderDto.
    const plain = await plan('plain', ChunkController).invoke(undefined);
    await assert.rejects(async () => {
      for await (const item of (plain.ok ? plain.stream : undefined) ?? []) {
        items.push(item);
      }
    });
  });
});

describe('steps a middleware answers', () => {
  test('[common-t1657] an undefined result of a middleware that answers steps is not shaped; a value still is', async () => {
    // A protocol (tus) answers its steps with headers and a status; only the last one has a body.
    const stepsDef = defineInterceptor<{ readonly isStep: boolean }>({
      fqn: 'handler-test.Steps',
      contexts: ['http'],
      tags: [ANSWERS_STEPS_TAG],
    });
    const Steps = stepsDef.factory((isStep: boolean) => stepsDef.decorate({ isStep }));
    stepsDef.setCallback((_ctx, options, call) =>
      options.isStep ? Promise.resolve(undefined) : call(),
    );
    @Controller()
    class StepController {
      @Post('/step')
      @Steps(true)
      @Output(CreateOrderDto)
      step(): CreateOrderDto {
        return { code: 'A', quantity: 1 };
      }

      @Post('/last')
      @Steps(false)
      @Output(CreateOrderDto)
      last(): unknown {
        return { code: 'A', quantity: 1, extra: 'dropped' };
      }

      @Post('/wrong')
      @Steps(false)
      @Output(CreateOrderDto)
      wrong(): unknown {
        return { code: 'A', quantity: 'many' };
      }

      @Post('/plain')
      @Output(CreateOrderDto)
      plain(): undefined {
        return undefined;
      }
    }
    const step = await plan('step', StepController).invoke(undefined);
    assert.ok(step.ok);
    assert.equal(step.body, undefined);
    const last = await plan('last', StepController).invoke(undefined);
    testMatch.same(last.ok ? last.body : undefined, { code: 'A', quantity: 1 });
    assert.equal((await plan('wrong', StepController).invoke(undefined)).ok, false);
    // Without the tag an undefined result is checked like any other: it is no CreateOrderDto.
    assert.equal((await plan('plain', StepController).invoke(undefined)).ok, false);
  });
});

describe('signatures from types.json', () => {
  test('[common-t653] a handler without @Input takes its input type from its recorded signature', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-signature-'));
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: { 'handlertest.CreateLine': { fields: { quantity: { type: 'number' } } } },
        handlers: {
          'handler-test.LineController.create': {
            input: 'handlertest.CreateLine',
            output: 'number',
          },
        },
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

  test('[common-t654] a controller that overrides a recorded method finds the signature of its parent', async () => {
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
        handlers: {
          'handler-test.CountApi.count': { input: 'handlertest.CountLine', output: 'number' },
        },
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

  test('[common-t1937] an override that takes another input than its contract is warned about; the same input is not', () => {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-signature-'));
    onTestFinished(() => {
      packageAssets.$testReset();
      typeRecords.$testReset();
      developerWarnings.$testReset();
      rmSync(dir, { recursive: true, force: true });
    });
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: {
          'handlertest.Line': { fields: { quantity: { type: 'leyyo.core.Integer' } } },
          'handlertest.GiftLine': {
            fields: {
              quantity: { type: 'leyyo.core.Integer' },
              note: { type: 'leyyo.core.PlainText' },
            },
          },
        },
        handlers: {
          'handler-test.LineApi.add': { input: 'handlertest.Line', output: 'number' },
          'handler-test.LineApi.keep': { input: 'handlertest.Line', output: 'number' },
          'handler-test.GiftController.add': { input: 'handlertest.GiftLine', output: 'number' },
          'handler-test.GiftController.keep': { input: 'handlertest.Line', output: 'number' },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    developerWarnings.$testReset();
    @FqnOfSignature('handler-test.LineApi')
    class LineApi {
      @Post('/lines')
      add(input: { quantity: number }): number {
        return input.quantity;
      }
      @Post('/kept')
      keep(input: { quantity: number }): number {
        return input.quantity;
      }
    }
    @Controller()
    @FqnOfSignature('handler-test.GiftController')
    class GiftController extends LineApi {
      override add(input: { quantity: number; note: string }): number {
        return input.note.length;
      }
      override keep(input: { quantity: number }): number {
        return input.quantity;
      }
    }
    const records = logger.$testCapture();
    plan('add', GiftController);
    plan('keep', GiftController);
    const warned = records.filter((r) => r.message === 'developer warning');
    assert.equal(warned.length, 1);
    testMatch.like(warned[0]?.error, { code: 'leyyo.core.handler.input.narrowed' });
  });

  test('[common-t655] an answer typed by the recorded signature names its return type, not an @Output', async () => {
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
        // A text for a number: an answer takes a number that breaks Integer, never another type.
        return { quantity: 'many' as unknown as number };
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

describe('time limits of the messaging areas', () => {
  test('[common-t656] the grace is 5 % of the timeout, at least a second', () => {
    testMatch.same(
      [timeLimits.graceOf(0), timeLimits.graceOf(10_000), timeLimits.graceOf(60_000)],
      [1000, 1000, 3000],
    );
  });

  test('[common-t657] outlasts tells whether the work was still running when the time ran out', async () => {
    assert.equal(await timeLimits.outlasts(Promise.resolve('done'), 50), false);
    assert.equal(await timeLimits.outlasts(Promise.reject(new TypeError('failed')), 50), false);
    assert.equal(await timeLimits.outlasts(new Promise(() => undefined), 5), true);
  });
});

describe('handlers that would fail open (common-145)', () => {
  class UserDto {
    @Field('leyyo.core.PlainText')
    name!: string;
  }

  test('[common-t658] refuses at startup a handler whose input has no type', () => {
    // Don't do it: a handler that takes the request with no @Input and no signature in types.json.
    @Controller()
    class SignupController {
      @Post('/signup')
      signup(input: { name: string; isAdmin?: boolean }): void {
        assert.ok(input);
      }
    }
    assert.throws(
      () => plan('signup', SignupController),
      testMatch.error({
        code: 'leyyo.core.handler.untyped-input',
        message: 'The input of SignupController.signup is unknown; nothing would check it',
      }),
    );
  });

  test('[common-t659] refuses at startup a handler with a typed input but no output type', () => {
    // Don't do it: an @Input without an @Output sends every field of the result (a passwordHash).
    @Controller()
    class ProfileController {
      @Post('/profile')
      @Input(UserDto)
      update(input: UserDto): unknown {
        return { name: input.name, passwordHash: 'x' };
      }
    }
    assert.throws(
      () => plan('update', ProfileController),
      testMatch.error({ code: 'leyyo.core.handler.untyped-output' }),
    );
  });

  test('[common-t660] a handler without input may run untyped, but a value it returns fails the call', async () => {
    @Controller()
    class HealthController {
      @Post('/ping')
      ping(): void {
        // answers nothing
      }

      @Post('/leak')
      leak(): unknown {
        return { passwordHash: 'x' };
      }
    }
    testMatch.like(await plan('ping', HealthController).invoke({ any: 1 }), {
      ok: true,
      body: undefined,
    });
    const records = logger.$testCapture();
    const leak = await plan('leak', HealthController).invoke(undefined);
    testMatch.like(leak, { ok: false, status: 500, body: { message: 'Internal error' } });
    assert.ok(!JSON.stringify(leak.ok ? undefined : leak.body).includes('passwordHash'));
    assert.equal(
      records.find((r) => r.error?.code === 'leyyo.core.handler.untyped-output')?.error?.message,
      'HealthController.leak returned a value, but its output is unknown; nothing would whitelist it',
    );
  });

  test('[common-t661] @RawInput and @RawOutput take the raw request and send the result as it is', async () => {
    @Controller()
    class WebhookController {
      @Post('/webhook')
      @RawInput()
      @RawOutput()
      receive(input: unknown): unknown {
        return { received: input };
      }
    }
    testMatch.like(await plan('receive', WebhookController).invoke({ event: 'paid' }), {
      ok: true,
      body: { received: { event: 'paid' } },
    });
  });

  test('[common-t662] a raw part that also has a type is refused', () => {
    @Controller()
    class MixedController {
      @Post('/mixed')
      @Input(UserDto)
      @RawInput()
      @Output(UserDto)
      mixed(input: UserDto): UserDto {
        return input;
      }
    }
    assert.throws(
      () => plan('mixed', MixedController),
      testMatch.error({ code: 'leyyo.core.handler.raw-and-typed' }),
    );
  });

  test('[common-t663] a recorded signature without a return type is a void handler', async () => {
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
        types: { 'handlertest.Paid': { fields: { orderId: { type: 'leyyo.core.PlainText' } } } },
        handlers: {
          'handler-test.PaidListener.onPaid': { input: 'handlertest.Paid' },
          'handler-test.PaidListener.leak': { input: 'handlertest.Paid' },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    @Controller()
    @FqnOfSignature('handler-test.PaidListener')
    class PaidListener {
      @Post('/paid')
      onPaid(input: { orderId: string }): void {
        assert.ok(input);
      }

      @Post('/paid-leak')
      leak(input: { orderId: string }): unknown {
        return input;
      }
    }
    testMatch.like(await plan('onPaid', PaidListener).invoke({ orderId: 'o1' }), { ok: true });
    testMatch.like(await plan('leak', PaidListener).invoke({ orderId: 'o1' }), {
      ok: false,
      status: 500,
    });
  });

  test('[common-t1287] a middleware that answers with the result itself counts as a known output', async () => {
    // A file download: the handler's result is written as the file, never sent as it is.
    const fileDef = defineInterceptor({
      fqn: 'handler-test.AsFile',
      contexts: ['http'],
      tags: [ANSWERS_RESULT_TAG],
    });
    const AsFile = fileDef.factory(() => fileDef.decorate());
    fileDef.setCallback(async (_ctx, _options, call) => {
      const result = (await call()) as { pdf: string };
      return `file:${result.pdf}`;
    });
    @Controller()
    class ReceiptController {
      @Post('/receipt')
      @Input(UserDto)
      @AsFile()
      receipt(input: UserDto): { no: number; pdf: string } {
        return { no: 7, pdf: input.name };
      }
    }
    testMatch.like(await plan('receipt', ReceiptController).invoke({ name: 'a' }), {
      ok: true,
      body: 'file:a',
    });
  });
});

describe('a void input (common-145)', () => {
  test('[common-t664] a recorded void or undefined input is no input: not refused, nothing passed or checked', async () => {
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
        types: {},
        handlers: {
          'handler-test.ProbeController.live': { input: 'undefined', output: 'string' },
          'handler-test.ProbeController.ping': { input: 'void', output: 'void' },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    let seen: unknown = 'not called';
    @Controller()
    @FqnOfSignature('handler-test.ProbeController')
    class ProbeController {
      @Post('/live')
      live(input: undefined, ctx: HandlerContext): string {
        seen = input;
        return ctx.member;
      }

      @Post('/ping')
      ping(_input: undefined, ctx: HandlerContext): unknown {
        return ctx.member;
      }
    }
    testMatch.like(await plan('live', ProbeController).invoke({ id: 'x' }), {
      ok: true,
      body: 'live',
    });
    assert.equal(seen, undefined);
    // A void return type takes no value either.
    testMatch.like(await plan('ping', ProbeController).invoke(undefined), {
      ok: false,
      status: 500,
    });
  });

  test('[common-t665] without a record an undefined parameter is still a parameter of unknown type', () => {
    // Don't do it: `_input: undefined` is erased at run time; only types.json (leyyo extract) tells it.
    @Controller()
    class BareController {
      @Post('/bare')
      bare(_input: undefined, ctx: HandlerContext): void {
        assert.ok(ctx);
      }
    }
    assert.equal(
      testTool.codeOf(() => plan('bare', BareController)),
      'leyyo.core.handler.untyped-input',
    );
  });
});

describe('@NoInput (common-145)', () => {
  test('[common-t666] a handler marked @NoInput is not refused and gets undefined, whatever was sent', async () => {
    let seen: unknown = 'not called';
    @Controller()
    class LiveController {
      @Post('/live')
      @NoInput()
      @Output('leyyo.core.PlainText')
      live(input: undefined, ctx: HandlerContext): string {
        seen = input;
        return ctx.member;
      }
    }
    testMatch.like(await plan('live', LiveController).invoke({ isAdmin: true }), {
      ok: true,
      body: 'live',
    });
    assert.equal(seen, undefined);
  });

  test('[common-t2218] a field that never leaves stays out of an answer of type object too, whatever holds the DTO', async () => {
    class Account {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field('leyyo.core.PlainText')
      @Exclude()
      hash!: string;
    }
    /** A wrapper that is no DTO. */
    class Holder {
      constructor(readonly held: unknown) {}
    }
    /** Writes itself; what it holds beside is its own business. */
    class Price {
      readonly parts = [7, 50];
      toJSON(): string {
        return this.parts.join('.');
      }
    }
    const account = Object.assign(new Account(), { name: 'Ann', hash: 'h' });
    const price = new Price();
    const answers: Record<string, unknown> = {
      alone: account,
      nested: { account, list: [account], price },
      held: new Holder([account]),
      plain: { price, at: new Date(0) },
    };
    @Controller()
    class AccountController {
      @Post('/account')
      @NoInput()
      @Output('object')
      account(_input: undefined, ctx: HandlerContext): object {
        return answers[String(ctx.raw)] as object;
      }

      @Post('/any')
      @NoInput()
      @Output('unknown')
      any(_input: undefined, ctx: HandlerContext): unknown {
        return answers[String(ctx.raw)];
      }
    }
    const bodyOf = async (member: string, name: string): Promise<unknown> => {
      const answer = await plan(member, AccountController).invoke(name);
      assert.ok(answer.ok);
      return JSON.parse(JSON.stringify(answer.body)) as unknown;
    };
    testMatch.same(await bodyOf('account', 'alone'), { name: 'Ann' });
    testMatch.same(await bodyOf('account', 'nested'), {
      account: { name: 'Ann' },
      list: [{ name: 'Ann' }],
      price: '7.50',
    });
    testMatch.same(await bodyOf('account', 'held'), { held: [{ name: 'Ann' }] });
    testMatch.same(await bodyOf('account', 'plain'), {
      price: '7.50',
      at: '1970-01-01T00:00:00.000Z',
    });
    testMatch.same(await bodyOf('any', 'alone'), { name: 'Ann' });
    testMatch.same(await bodyOf('any', 'held'), { held: [{ name: 'Ann' }] });
    // A stream is handed on, never copied.
    const stream = Readable.from(['a']);
    answers['stream'] = { stream };
    const streamed = await plan('account', AccountController).invoke('stream');
    assert.ok(streamed.ok);
    assert.equal((streamed.body as { stream: unknown }).stream, stream);
    // The handler's own objects keep what they had.
    assert.equal(account.hash, 'h');
  });

  test('[common-t2219] a value that writes itself keeps its answer, and hides nothing where its own fields are sent', async () => {
    class Account {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field('leyyo.core.PlainText')
      @Exclude()
      hash!: string;
    }
    /** Its `toJSON` is asked by `JSON.stringify` only; `serialize` sends its own fields. */
    class Row {
      constructor(readonly account: Account) {}
      toJSON(): string {
        return 'row';
      }
    }
    /** Works only as the instance the handler made. */
    class Money {
      readonly #cents: number;
      readonly currency = 'EUR';
      constructor(cents: number) {
        this.#cents = cents;
      }
      text(): string {
        return `${String(this.#cents)} ${this.currency}`;
      }
    }
    const account = Object.assign(new Account(), { name: 'Ann', hash: 'h' });
    const tags = Object.assign(new Set(['a']), { toJSON: () => ['a!'] });
    const prices = Object.assign(new Map([['a', 1]]), { toJSON: () => ({ a: 1 }) });
    const rows = Object.assign([account], { toJSON: () => ['rows'] });
    @Controller()
    class WrittenController {
      @Post('/object')
      @NoInput()
      @Output('object')
      object(): object {
        return { tags, prices, rows, row: new Row(account) };
      }

      @Post('/any')
      @NoInput()
      @Output('unknown')
      any(): unknown {
        return { row: new Row(account) };
      }
    }
    const bodyOf = async (member: string): Promise<unknown> => {
      const answer = await plan(member, WrittenController).invoke(undefined);
      assert.ok(answer.ok);
      return JSON.parse(JSON.stringify(answer.body)) as unknown;
    };
    testMatch.same(await bodyOf('object'), {
      tags: ['a!'],
      prices: { a: 1 },
      rows: ['rows'],
      row: 'row',
    });
    testMatch.same(await bodyOf('any'), { row: { account: { name: 'Ann' } } });
    // A response copy hands an instance on as it is unless something in it may not leave.
    const sent = transform({ price: new Money(750) }, 'response') as { price: Money };
    assert.equal(sent.price.text(), '750 EUR');
  });

  test('[common-t2220] what a toJSON answers loses the fields that never leave, and is asked of the object itself', async () => {
    class Account {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field('leyyo.core.PlainText')
      @Exclude()
      hash!: string;
    }
    /** Its `toJSON` needs the excluded field and the instance. */
    class Login {
      readonly #tries = 7;
      @Field('leyyo.core.PlainText')
      name = 'Ann';
      @Field('leyyo.core.PlainText')
      @Exclude()
      hash = 'h';
      toJSON(): object {
        return Object.assign({}, this, {
          hasPassword: this.hash === 'h',
          tries: this.#tries,
        });
      }
    }
    /** A document of an ORM: it answers what it holds. */
    class Doc {
      readonly #held: unknown;
      constructor(held: unknown) {
        this.#held = held;
      }
      toJSON(): unknown {
        return this.#held;
      }
    }
    class Amount {
      readonly #cents = 750;
      constructor(readonly by: unknown) {}
      toJSON(): string {
        return `${String(this.#cents)} EUR`;
      }
    }
    class Child {
      constructor(readonly parent: object) {}
      toJSON(): string {
        return 'child';
      }
    }
    const account = Object.assign(new Account(), { name: 'Ann', hash: 'h' });
    const safe = { name: 'Ann' };
    const parent: Record<string, unknown> = {};
    parent['child'] = new Child(parent);
    const itself = Object.assign({ account }, { toJSON: (): unknown => itself });
    const looped: Record<string, unknown> = { account };
    looped['self'] = looped;
    const answers: Record<string, unknown> = {
      doc: new Doc([account, new Doc({ account })]),
      plain: { toJSON: () => ({ account }) },
      list: { list: Object.assign([1], { toJSON: () => [account] }) },
      itself,
      login: { login: new Login() },
      tree: {
        parent,
        amount: new Amount(account),
        map: Object.assign(new Map(), { toJSON: () => ({ a: 1 }) }),
        account,
      },
      looped,
    };
    @Controller()
    class AnswerController {
      @Post('/answer')
      @NoInput()
      @Output('object')
      answer(_input: undefined, ctx: HandlerContext): object {
        return answers[String(ctx.raw)] as object;
      }
    }
    const bodyOf = async (name: string): Promise<unknown> => {
      const answer = await plan('answer', AnswerController).invoke(name);
      assert.ok(answer.ok);
      return JSON.parse(JSON.stringify(answer.body)) as unknown;
    };
    testMatch.same(await bodyOf('doc'), [safe, { account: safe }]);
    testMatch.same(await bodyOf('plain'), { account: safe });
    testMatch.same(await bodyOf('list'), { list: [safe] });
    testMatch.same(await bodyOf('itself'), { account: safe });
    testMatch.same(await bodyOf('login'), {
      login: { name: 'Ann', hasPassword: true, tries: 7 },
    });
    testMatch.same(await bodyOf('tree'), {
      parent: { child: 'child' },
      amount: '750 EUR',
      map: { a: 1 },
      account: safe,
    });
    // A real circle has no JSON: the call fails, nothing of it leaves.
    testMatch.like(await plan('answer', AnswerController).invoke('looped'), {
      ok: false,
      status: 500,
    });
  });

  test('[common-t667] a @NoInput handler without an output type may run; a value it returns fails the call', async () => {
    @Controller()
    class PingController {
      @Post('/ping')
      @NoInput()
      ping(_input: undefined, ctx: HandlerContext): void {
        assert.ok(ctx);
      }

      @Post('/leak')
      @NoInput()
      leak(_input: undefined, ctx: HandlerContext): unknown {
        return { member: ctx.member };
      }
    }
    testMatch.like(await plan('ping', PingController).invoke(undefined), { ok: true });
    testMatch.like(await plan('leak', PingController).invoke(undefined), {
      ok: false,
      status: 500,
    });
  });

  test('[common-t668] @NoInput with @Input or @RawInput is refused at startup', () => {
    class NoteDto {
      @Field('leyyo.core.PlainText')
      text!: string;
    }
    // Don't do it: a handler that says it takes no input and gives its input a type.
    @Controller()
    class MixedController {
      @Post('/typed')
      @NoInput()
      @Input(NoteDto)
      @Output('undefined')
      typed(_input: undefined, ctx: HandlerContext): void {
        assert.ok(ctx);
      }

      @Post('/raw')
      @NoInput()
      @RawInput()
      @Output('undefined')
      raw(_input: undefined, ctx: HandlerContext): void {
        assert.ok(ctx);
      }
    }
    assert.equal(
      testTool.codeOf(() => plan('typed', MixedController)),
      'leyyo.core.handler.no-input-conflict',
    );
    assert.equal(
      testTool.codeOf(() => plan('raw', MixedController)),
      'leyyo.core.handler.no-input-conflict',
    );
  });
});

describe('I/O typed by the schema of the transport (common-145)', () => {
  test('[common-t1285] an endpoint typedBySchema is not refused; input and output pass as the transport gives them', async () => {
    const rpcDef = defineEndpoint<string>({
      fqn: 'handler-test.SchemaRpc',
      context: 'http',
      typedBySchema: true,
    });
    const Rpc = rpcDef.factory((name: string) => rpcDef.decorate(name));
    assert.ok(rpcDef.tags.includes(TYPED_BY_SCHEMA_TAG));
    @Controller()
    class OrderService {
      @Rpc('getOrder')
      getOrder(input: { id: string }): { id: string; total: number } {
        return { id: input.id, total: 3 };
      }
    }
    testMatch.like(await plan('getOrder', OrderService).invoke({ id: 'o1' }), {
      ok: true,
      body: { id: 'o1', total: 3 },
    });
  });

  test('[common-t1286] a transport decides it per handler with the typedBySchema option of compileHandler', async () => {
    @Controller()
    class FieldResolver {
      @Post('/field')
      label(input: { name: string }): string {
        return input.name.toUpperCase();
      }
    }
    // Without the option the same handler is refused (code-first, no types).
    assert.equal(
      testTool.codeOf(() => plan('label', FieldResolver)),
      'leyyo.core.handler.untyped-input',
    );
    const typed = compileHandler(FieldResolver, 'label', {
      container: new Container({ classes: [FieldResolver] }),
      typedBySchema: true,
    });
    testMatch.like(await typed.invoke({ name: 'ada' }), { ok: true, body: 'ADA' });
  });
});

describe('stopping a call (common-146)', () => {
  test('[common-t669] @Timeout aborts ctx.signal with the 504, so a handler that passes it on stops', async () => {
    let seen: AbortSignal | undefined;
    @Controller()
    class ExportController {
      @Post('/export')
      @Timeout(20)
      @RawInput()
      @Output('undefined')
      export(_input: undefined, ctx: HandlerContext): Promise<void> {
        seen = ctx.signal;
        return new Promise((resolve) => {
          ctx.signal.addEventListener('abort', () => {
            resolve();
          });
        });
      }
    }
    const result = await plan('export', ExportController).invoke(undefined);
    testMatch.like(result, { ok: false, status: 504 });
    assert.equal(seen?.aborted, true);
    assert.ok(seen.reason instanceof HandlerTimeoutError);
  });

  test('[common-t1813] the call signal of the context is the handler signal, also in work the handler starts', async () => {
    let own: AbortSignal | undefined;
    let forked: AbortSignal | undefined;
    @Controller()
    class SlowController {
      @Post('/slow')
      @Timeout(20)
      @RawInput()
      @Output('undefined')
      async slow(_input: undefined, ctx: HandlerContext): Promise<void> {
        own = ctx.signal;
        forked = await Promise.resolve().then(() => callSignal.signal);
        await new Promise((resolve) => {
          ctx.signal.addEventListener('abort', resolve);
        });
      }
    }
    assert.equal(callSignal.signal, undefined);
    testMatch.like(await plan('slow', SlowController).invoke(undefined), { status: 504 });
    assert.ok(own !== undefined);
    assert.equal(forked, own);
    assert.equal(forked.aborted, true);
  });

  test('[common-t1745] a failure after the caller went away (a 4xx abort) is logged at debug, a timeout still at error', async () => {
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
    @Controller()
    class QuotesController {
      @Post('/quotes')
      @Timeout(20)
      @RawInput()
      @Output('undefined')
      quotes(_input: undefined, ctx: HandlerContext): Promise<void> {
        // An outgoing call canceled through ctx.signal rejects with an error without a status.
        return new Promise((_resolve, reject) => {
          ctx.signal.addEventListener('abort', () => {
            reject(new BaseError('the outgoing call was canceled'));
          });
        });
      }
    }
    const handler = plan('quotes', QuotesController);
    const gone = await handler.invoke(undefined, (ctx) => {
      // The transport aborts the call when the reader went away (ClientGoneError, a 400).
      setTimeout(() => {
        ctx.$leyyo.abort(new ConflictError('reader gone'));
      }, 1);
    });
    testMatch.like(gone, { ok: false, status: 500 });
    const timedOut = await handler.invoke(undefined);
    testMatch.like(timedOut, { ok: false, status: 504 });
    const ends = records.filter(
      (r) => r.message === 'handler failed' || r.message === 'handler refused the call',
    );
    testMatch.same(
      ends.map((r) => `${r.level} ${r.message}`),
      ['debug handler refused the call', 'error handler failed'],
    );
    // The failure is recorded as the caller's leaving, its 4xx, not as a 500 (nvl-t549); the line
    // keeps the failure itself, the canceled outgoing call.
    const line = JSON.stringify(ends[0]);
    assert.ok(line.includes('"status":409'));
    assert.ok(line.includes('the outgoing call was canceled'));
    // Named as error.type names it: the full name, never the bare class name.
    assert.ok(line.includes('"recordedAs":"leyyo.core.ConflictError"'), line);
  });

  test('[common-t2096] a call whose caller went away writes no finished line at info on the defaults', async () => {
    const records = logger.$testCapture();
    config.load({
      sources: [
        {
          name: 'env',
          keys: () => ['LOG_LEVEL'],
          get: (key) => (key === 'LOG_LEVEL' ? 'info' : undefined),
        },
      ],
    });
    @Controller()
    class LeftController {
      @Post('/rethrows')
      @RawInput()
      @Output('undefined')
      rethrows(_input: undefined, ctx: HandlerContext): Promise<void> {
        // The handler passes the leaving on as it is: the reason of its signal.
        return new Promise((_resolve, reject) => {
          ctx.signal.addEventListener('abort', () => {
            reject(ctx.signal.reason as BaseError);
          });
        });
      }

      @Post('/fails')
      @RawInput()
      @Output('undefined')
      fails(_input: undefined, ctx: HandlerContext): Promise<void> {
        // An outgoing call canceled with the caller: an error without a status.
        return new Promise((_resolve, reject) => {
          ctx.signal.addEventListener('abort', () => {
            reject(new BaseError('the outgoing call was canceled'));
          });
        });
      }
    }
    // The transport aborts the call when the client went away (a 400, as `ClientGoneError` is).
    const leave = (ctx: HandlerContext): void => {
      setTimeout(() => {
        ctx.$leyyo.abort(new BaseError('client gone', { $status: 400 }));
      }, 1);
    };
    testMatch.like(await plan('rethrows', LeftController).invoke(undefined, leave), {
      ok: false,
      status: 400,
    });
    testMatch.like(await plan('fails', LeftController).invoke(undefined, leave), {
      ok: false,
      status: 500,
    });
    testMatch.same(records, []);
  });

  test('[common-t670] after a timeout the call-scoped instances are released only once the handler ended', async () => {
    const events: string[] = [];
    @Injectable({ scope: 'call' })
    class Transaction implements CallScoped {
      query(): void {
        events.push('query');
      }
      complete(): void {
        events.push('commit');
      }
      fail(): void {
        events.push('rollback');
      }
      release(): void {
        events.push('release');
      }
    }
    @Controller()
    class SaveController {
      @Inject(Transaction)
      accessor tx!: Transaction;

      @Post('/save')
      @Timeout(20)
      @RawInput()
      @Output('undefined')
      async save(_input: undefined, ctx: HandlerContext): Promise<void> {
        this.tx.query();
        // Don't do it: a handler that ignores ctx.signal; it still runs after the 504.
        await new Promise((resolve) => setTimeout(resolve, 60));
        events.push(ctx.signal.aborted ? 'late work, signal aborted' : 'late work');
        this.tx.query();
      }
    }
    const result = await asl.run('http', () =>
      compileHandler(SaveController, 'save', {
        container: new Container({ classes: [SaveController, Transaction] }),
      }).invoke(undefined),
    );
    testMatch.like(result, { ok: false, status: 504 });
    testMatch.same(events, ['query', 'late work, signal aborted', 'query', 'rollback', 'release']);
  });

  test('[common-t671] the signal of the transport aborts the call when its client goes away', async () => {
    const client = new AbortController();
    let seen: AbortSignal | undefined;
    @Controller()
    class FeedController {
      @Post('/feed')
      @RawInput()
      @Output('undefined')
      feed(_input: undefined, ctx: HandlerContext): Promise<void> {
        seen = ctx.signal;
        client.abort(new ForbiddenError());
        return Promise.resolve();
      }
    }
    await plan('feed', FeedController).invoke(undefined, (ctx) => {
      ctx.$leyyo.follow(client.signal);
    });
    assert.equal(seen?.aborted, true);
    assert.ok(seen.reason instanceof ForbiddenError);
  });

  test('[common-t1858] a source aborted after a failed call leaves the reason of the call as it was', async () => {
    const client = new AbortController();
    let seen: AbortSignal | undefined;
    @Controller()
    class LateController {
      @Post('/late')
      @RawInput()
      @Output('undefined')
      late(_input: undefined, ctx: HandlerContext): Promise<void> {
        seen = ctx.signal;
        return Promise.reject(new ForbiddenError());
      }
    }
    await plan('late', LateController).invoke(undefined, (ctx) => {
      ctx.$leyyo.follow(client.signal);
    });
    assert.ok(seen?.reason instanceof ForbiddenError);
    client.abort(new ConflictError());
    assert.ok(seen.reason instanceof ForbiddenError);
  });

  test('[common-t2121] a followed source that aborts before the signal is first read is found aborted then, with its reason', () => {
    const ctx = new HandlerContext({ context: 'http', host: OrderController, member: 'x', raw: 1 });
    const first = new AbortController();
    const second = new AbortController();
    ctx.$leyyo.follow(first.signal);
    ctx.$leyyo.follow(second.signal);
    second.abort(new ForbiddenError());
    const seen = ctx.signal;
    assert.equal(seen.aborted, true);
    assert.ok(seen.reason instanceof ForbiddenError);
    assert.equal(ctx.signal, seen);
    first.abort(new ConflictError());
    assert.ok(seen.reason instanceof ForbiddenError);
  });

  test('[common-t2123] a source followed before the signal is read aborts it after the read, as one followed after it', () => {
    const ctx = new HandlerContext({ context: 'http', host: OrderController, member: 'x', raw: 1 });
    const before = new AbortController();
    ctx.$leyyo.follow(before.signal);
    const seen = ctx.signal;
    assert.equal(seen.aborted, false);
    const after = new AbortController();
    ctx.$leyyo.follow(after.signal);
    before.abort(new ConflictError());
    assert.equal(seen.aborted, true);
    assert.ok(seen.reason instanceof ConflictError);
    after.abort(new ForbiddenError());
    assert.ok(seen.reason instanceof ConflictError);
  });

  test('[common-t2122] an abort before the signal is read gives an aborted signal, and a source followed later leaves its reason', () => {
    const ctx = new HandlerContext({ context: 'http', host: OrderController, member: 'x', raw: 1 });
    const source = new AbortController();
    ctx.$leyyo.follow(source.signal);
    ctx.$leyyo.abort(new ConflictError('reader gone'));
    source.abort(new ForbiddenError());
    const late = new AbortController();
    late.abort(new ForbiddenError());
    ctx.$leyyo.follow(late.signal);
    assert.equal(ctx.signal.aborted, true);
    assert.ok(ctx.signal.reason instanceof ConflictError);
  });
});

describe('errors mapped per class and interceptors around the whole call (common-149)', () => {
  class LineDto {
    @Field('leyyo.core.Integer')
    quantity!: number;
  }
  /** Stands in for the error of a driver: no status, a field the answer may name. */
  class UniqueViolation extends BaseError {
    get field(): string {
      return this.params['field'] as string;
    }
  }
  const auditDef = defineInterceptor({
    fqn: 'handler-test.Audit',
    contexts: ['http'],
    wraps: 'call',
  });
  const Audit = auditDef.factory(() => auditDef.decorate());
  const seen: string[] = [];
  auditDef.setCallback(async (_ctx, _options, call) => {
    try {
      return await call();
    } catch (e) {
      seen.push(BaseError.cast(e).name);
      throw e;
    }
  });

  @Controller()
  class LineController {
    @Post('/lines')
    @Audit()
    @Input(LineDto)
    @Output('undefined')
    add(input: LineDto): void {
      if (input.quantity > 1) {
        throw new UniqueViolation({ field: 'sku' });
      }
    }
  }

  const planWith = (settings: PipelineSettings) =>
    compileHandler(LineController, 'add', {
      container: new Container({ classes: [LineController] }),
      pipeline: settings,
    });

  test('[common-t672] a mapper turns an error of a class into the error the call answers with', async () => {
    const settings = new PipelineSettings().mapError(
      UniqueViolation,
      (e) => new ConflictError('Already exists', { field: e.field }),
    );
    testMatch.like(await planWith(settings).invoke({ quantity: 2 }), {
      ok: false,
      status: 409,
      body: { message: 'Already exists', params: { field: 'sku' } },
    });
  });

  test('[common-t673] the nearest class wins; a mapper that throws keeps the error', async () => {
    const records = logger.$testCapture();
    const settings = new PipelineSettings()
      .mapError(BaseError, () => new ForbiddenError())
      .mapError(UniqueViolation, () => {
        throw new Error('mapper broke');
      });
    testMatch.like(await planWith(settings).invoke({ quantity: 2 }), { ok: false, status: 500 });
    assert.ok(records.some((r) => r.message === 'error mapper failed'));
    testMatch.like(await planWith(settings).invoke({ quantity: 'x' }), {
      ok: false,
      status: 403,
    });
  });

  test('[common-t674] an interceptor that wraps the call sees the validation error of the input', async () => {
    seen.length = 0;
    testMatch.like(await planWith(new PipelineSettings()).invoke({ quantity: 'x' }), {
      ok: false,
      status: 422,
    });
    testMatch.same(seen, ['ValidationError']);
  });
});

describe('interceptors and a refused check (common-1392)', () => {
  const signedInDef = defineCheck({
    fqn: 'handler-test.SignedIn',
    contexts: ['http'],
    failure: UnauthorizedError,
  });
  const SignedIn = signedInDef.factory(() => signedInDef.decorate());
  signedInDef.setCallback(() => false);
  const seen: string[] = [];
  const watch = (fqn: string, wraps: 'handler' | 'call') => {
    const def = defineInterceptor({ fqn, contexts: ['http'], wraps });
    def.setCallback(async (_ctx, _options, call) => {
      try {
        return await call();
      } catch (e) {
        seen.push(`${wraps} ${BaseError.cast(e).name}`);
        throw e;
      }
    });
    return def.factory(() => def.decorate());
  };
  const AroundHandler = watch('handler-test.AroundHandler', 'handler');
  const AroundCall = watch('handler-test.AroundCall', 'call');

  @Controller()
  class GuardedController {
    @Post('/guarded')
    @AroundHandler()
    @AroundCall()
    @SignedIn()
    @NoInput()
    @Output('undefined')
    add(): void {
      seen.push('handler ran');
    }
  }

  test('[common-t1925] a 401 of a check reaches an interceptor of wraps: call, never one of the default wraps: handler', async () => {
    seen.length = 0;
    const plan = compileHandler(GuardedController, 'add', {
      container: new Container({ classes: [GuardedController] }),
      pipeline: new PipelineSettings(),
    });
    testMatch.like(await plan.invoke(undefined), { ok: false, status: 401 });
    testMatch.same(seen, ['call UnauthorizedError']);
  });
});

describe('streamed inputs', () => {
  @Controller()
  class UploadController {
    @Post('/orders/upload')
    @Input(CreateOrderDto)
    @RawOutput()
    async upload(orders: AsyncIterable<CreateOrderDto>): Promise<unknown> {
      const seen: unknown[] = [];
      for await (const order of orders) {
        seen.push({ isDto: order instanceof CreateOrderDto, code: order.code, n: order.quantity });
      }
      return seen;
    }

    @Post('/orders/chat')
    @Input(CreateOrderDto)
    @Output(OrderDto)
    async *chat(orders: AsyncIterable<CreateOrderDto>): AsyncGenerator {
      for await (const order of orders) {
        yield { code: order.code, createdAt: new Date(0), tags: [], note: 'n', extra: 1 };
      }
    }
  }

  const planOf = (member: string, streamInput = true) =>
    compileHandler(UploadController, member, {
      container: new Container({ classes: [UploadController] }),
      pipeline: new PipelineSettings(),
      streamInput,
    });
  async function* source(items: readonly unknown[], reads: string[] = []): AsyncGenerator {
    for (const [index, item] of items.entries()) {
      await Promise.resolve();
      reads.push(`sent ${String(index)}`);
      yield item;
    }
  }

  test('[common-t1324] streamInput checks and converts each item of the input as it is read', async () => {
    const reads: string[] = [];
    const result = await planOf('upload').invoke(
      source(
        [
          { code: 'ab', quantity: '3' },
          { code: 'cd', quantity: 4 },
        ],
        reads,
      ),
    );
    testMatch.like(result, {
      ok: true,
      body: [
        { isDto: true, code: 'AB', n: 3 },
        { isDto: true, code: 'CD', n: 4 },
      ],
    });
    testMatch.same(reads, ['sent 0', 'sent 1']);
  });

  test('[common-t1325] a bad item fails the call with the error a unary input gets', async () => {
    const reads: string[] = [];
    const result = await planOf('upload').invoke(
      source(
        [
          { code: 'ab', quantity: 1 },
          { code: '', quantity: 2 },
          { code: 'ef', quantity: 3 },
        ],
        reads,
      ),
    );
    const unary = await plan('create').invoke({ code: '', quantity: 2 });
    assert.equal(result.ok, false);
    assert.equal(unary.ok, false);
    assert.equal(result.status, unary.status);
    assert.equal(result.body.name, 'leyyo.core.ValidationError');
    assert.equal(result.body.name, unary.body.name);
    testMatch.same(reads, ['sent 0', 'sent 1']);
  });

  test('[common-t1326] a stream in and a stream out: each input item is checked, each output item shaped', async () => {
    const result = await planOf('chat').invoke(
      source([
        { code: 'ab', quantity: 1 },
        { code: '', quantity: 2 },
      ]),
    );
    assert.ok(result.ok);
    const items: unknown[] = [];
    let error: unknown;
    try {
      for await (const item of result.stream ?? []) {
        items.push(item);
      }
    } catch (e) {
      error = e;
    }
    testMatch.same(items, [
      { code: 'AB', createdAt: '1970-01-01T00:00:00.000Z', tags: [], note: '***' },
    ]);
    assert.ok(error instanceof BaseError);
    assert.equal(error.name, 'ValidationError');
  });

  test('[common-t1530] with streamInput a recorded stream input is read as its item', async () => {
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
          'handlertest.StreamLine': { fields: { quantity: { type: 'leyyo.core.Integer' } } },
        },
        handlers: {
          // As an older leyyo extract records it: the whole stream, not its item.
          'handler-test.StreamController.count': {
            input: 'AsyncIterable<handlertest.StreamLine>',
            output: 'number',
          },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    @Controller()
    @FqnOfSignature('handler-test.StreamController')
    class StreamController {
      @Post('/lines/count')
      async count(lines: AsyncIterable<{ quantity: number }>): Promise<number> {
        let total = 0;
        for await (const line of lines) {
          total += line.quantity;
        }
        return total;
      }
    }
    const handler = compileHandler(StreamController, 'count', {
      container: new Container({ classes: [StreamController] }),
      pipeline: new PipelineSettings(),
      streamInput: true,
    });
    testMatch.like(handler.input, { kind: 'ref', name: 'handlertest.StreamLine' });
    testMatch.like(await handler.invoke(source([{ quantity: '2' }, { quantity: 3 }])), {
      ok: true,
      body: 5,
    });
    const bad = await handler.invoke(source([{ quantity: 1 }, { quantity: 'x' }]));
    assert.equal(bad.ok, false);
    assert.equal(bad.body.name, 'leyyo.core.ValidationError');
  });

  test('[common-t1327] without streamInput an iterable input is refused as a whole', async () => {
    const result = await planOf('upload', false).invoke(source([{ code: 'ab', quantity: 1 }]));
    assert.equal(result.ok, false);
    assert.equal(result.body.name, 'leyyo.core.ValidationError');
  });

  test('[common-t1328] with streamInput a raw input that is not a stream fails the call', async () => {
    const records = logger.$testCapture();
    const result = await planOf('upload').invoke({ code: 'ab', quantity: 1 });
    assert.equal(result.ok, false);
    assert.equal(result.status, 500);
    assert.ok(records.some((r) => r.error?.code === 'leyyo.core.handler.not-a-stream'));
  });
});

class RoleDto {
  @Field('string')
  name!: string;
  @Field('string | null | undefined')
  role?: string | null;
}

@Fqn('test.handler.BulkRole')
class BulkRole extends RoleDto {}

@Controller()
class AccountController {
  @Post('/accounts')
  @Input(RoleDto)
  @Output('unknown')
  save(input: RoleDto): unknown {
    return { name: input.name, role: input.role };
  }
}

describe('the write rules of a handler input', () => {
  const asked: string[] = [];
  const plan = () =>
    compileHandler(AccountController, 'save', {
      container: new Container({ classes: [AccountController] }),
      pipeline: new PipelineSettings(),
    });

  afterEach(() => {
    asked.length = 0;
    fieldGuard.$testReset();
  });

  test('[common-t1741] a marked input is checked before the handler, by the write its transport names', async () => {
    fieldGuard.use({
      viewerOf: () => () => true,
      mayHide: () => false,
      authorizeInput: (cls, input, write) => {
        asked.push(`${cls.name} ${write} ${JSON.stringify(input)}`);
        if (write === 'change' && (input as RoleDto).role === 'admin') {
          throw new ForbiddenError();
        }
      },
    });
    const created = { name: 'Ada', role: 'admin' };
    inputWriteMarks.mark(created, 'create');
    testMatch.like(await asl.run('http', () => plan().invoke(created)), { ok: true });
    const changed = { name: 'Ada', role: 'admin' };
    inputWriteMarks.mark(changed, 'change');
    testMatch.like(await asl.run('http', () => plan().invoke(changed)), {
      ok: false,
      status: 403,
    });
    testMatch.same(asked, [
      'RoleDto create {"name":"Ada","role":"admin"}',
      'RoleDto change {"name":"Ada","role":"admin"}',
    ]);
  });

  test('[common-t2153] every item of an input that is a list, a set or a record is checked too', async () => {
    fieldGuard.use({
      viewerOf: () => () => true,
      mayHide: () => false,
      authorizeInput: (cls, input) => {
        asked.push(cls.name);
        if ((input as RoleDto).role === 'admin') {
          throw new ForbiddenError();
        }
      },
    });
    @Controller()
    class BulkController {
      @Post('/list')
      @Input('test.handler.BulkRole[]')
      @Output('unknown')
      list(input: unknown): unknown {
        return input;
      }
      @Post('/record')
      @Input('Record<string, test.handler.BulkRole>')
      @Output('unknown')
      record(input: unknown): unknown {
        return input;
      }
    }
    const invoke = async (member: 'list' | 'record', input: object): Promise<unknown> => {
      const bulk = compileHandler(BulkController, member, {
        container: new Container({ classes: [BulkController] }),
        pipeline: new PipelineSettings(),
      });
      inputWriteMarks.mark(input, 'create');
      return asl.run('http', () => bulk.invoke(input));
    };
    const ada = { name: 'Ada' };
    const eve = { name: 'Eve', role: 'admin' };
    testMatch.like(await invoke('list', [ada, ada]), { ok: true });
    testMatch.same(asked, [BulkRole.name, BulkRole.name]);
    testMatch.like(await invoke('list', [ada, eve]), { ok: false, status: 403 });
    testMatch.like(await invoke('record', { ada }), { ok: true });
    testMatch.like(await invoke('record', { ada, eve }), { ok: false, status: 403 });
    // A key a client names `constructor` does not hide the items.
    const named = JSON.parse(
      '{"eve":{"name":"Eve","role":"admin"},"constructor":{"name":"x"}}',
    ) as object;
    testMatch.like(await invoke('record', named), { ok: false, status: 403 });
  });

  test('[common-t1742] an input not marked is not checked there', async () => {
    fieldGuard.use({
      viewerOf: () => () => true,
      mayHide: () => false,
      authorizeInput: () => {
        asked.push('asked');
      },
    });
    testMatch.like(await asl.run('http', () => plan().invoke({ name: 'Ada', role: 'admin' })), {
      ok: true,
    });
    testMatch.same(asked, []);
  });
});

describe('warming a handler (server-537)', () => {
  test('[common-t1907] warm makes a singleton host once, as the first call would; a call-scoped host is made per call', async () => {
    let made = 0;
    @Controller()
    class Warmed {
      constructor() {
        made++;
      }
      @Post('/warmed')
      @RawOutput()
      warmed(): string {
        return 'answer';
      }
    }
    const plan = compileHandler(Warmed, 'warmed', {
      container: new Container({ classes: [Warmed] }),
    });
    assert.equal(made, 0);
    plan.warm();
    assert.equal(made, 1);
    testMatch.like(await plan.invoke(undefined), { ok: true, body: 'answer' });
    assert.equal(made, 1);

    let perCall = 0;
    @Controller()
    @Injectable({ scope: 'call' })
    class PerCall {
      constructor() {
        perCall++;
      }
      @Post('/per-call')
      @RawOutput()
      perCall(): string {
        return 'answer';
      }
    }
    compileHandler(PerCall, 'perCall', {
      container: new Container({ classes: [PerCall] }),
    }).warm();
    assert.equal(perCall, 0);
  });
});
